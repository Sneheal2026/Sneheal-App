import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { Image } from 'expo-image';
import { fetchHomeScreenImages } from '@/services/homeScreenImageService';
import type {
  HomeScreenBannerEntry,
  HomeScreenImageType,
  HomeScreenImagesMap,
} from '@/types/homeScreenImages.types';

type HomeScreenImagesContextValue = {
  images: HomeScreenImagesMap;
  banners: HomeScreenBannerEntry[];
  getImage: (type: HomeScreenImageType) => HomeScreenImagesMap[HomeScreenImageType];
};

const HomeScreenImagesContext = createContext<HomeScreenImagesContextValue | null>(
  null,
);

const STALE_AFTER_MS = 60 * 60 * 1000;
const ERROR_BACKOFF_MS = 15 * 60 * 1000;

const isValidRemoteUrl = (url?: string | null): url is string => {
  const trimmed = typeof url === 'string' ? url.trim() : '';
  return trimmed.length > 0 && /^https:\/\//i.test(trimmed);
};

const resolveBannersFromPayload = (
  images: HomeScreenImagesMap,
  rawBanners?: HomeScreenBannerEntry[],
): HomeScreenBannerEntry[] => {
  if (Array.isArray(rawBanners) && rawBanners.length > 0) {
    const valid = rawBanners.filter((b) => isValidRemoteUrl(b?.imageUrl));
    if (valid.length > 0) {
      return valid;
    }
  }

  const legacy = images.festive_banner;
  if (legacy && isValidRemoteUrl(legacy.imageUrl)) {
    return [{ id: 'festive_banner', ...legacy, actionUrl: null }];
  }

  return [];
};

export const HomeScreenImagesProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const [images, setImages] = useState<HomeScreenImagesMap>({});
  const [banners, setBanners] = useState<HomeScreenBannerEntry[]>([]);
  const lastFetchedAt = useRef(0);
  const backoffUntil = useRef(0);
  const fetchInFlight = useRef<Promise<void> | null>(null);
  const hasLoadedOnce = useRef(false);
  const appState = useRef<AppStateStatus>(AppState.currentState);

  const prefetchRemoteImages = useCallback(
    (nextImages: HomeScreenImagesMap, nextBanners: HomeScreenBannerEntry[]) => {
      const urlSet = new Set<string>();
      for (const entry of Object.values(nextImages)) {
        if (isValidRemoteUrl(entry?.imageUrl)) {
          urlSet.add(entry.imageUrl.trim());
        }
      }
      for (const banner of nextBanners) {
        if (isValidRemoteUrl(banner?.imageUrl)) {
          urlSet.add(banner.imageUrl.trim());
        }
      }

      if (urlSet.size === 0) {
        return;
      }

      void Promise.all(Array.from(urlSet).map((uri) => Image.prefetch(uri))).catch(
        () => {},
      );
    },
    [],
  );

  const loadImages = useCallback(async (reason: 'mount' | 'resume') => {
    const now = Date.now();

    if (now < backoffUntil.current) {
      return;
    }

    if (reason === 'resume') {
      if (
        hasLoadedOnce.current &&
        now - lastFetchedAt.current < STALE_AFTER_MS
      ) {
        return;
      }
    }

    if (fetchInFlight.current) {
      await fetchInFlight.current;
      return;
    }

    const run = (async () => {
      try {
        const payload = await fetchHomeScreenImages();
        const nextImages = payload.images ?? {};
        const nextBanners = resolveBannersFromPayload(nextImages, payload.banners);
        setImages(nextImages);
        setBanners(nextBanners);
        lastFetchedAt.current = Date.now();
        backoffUntil.current = 0;
        hasLoadedOnce.current = true;
        prefetchRemoteImages(nextImages, nextBanners);
      } catch {
        backoffUntil.current = Date.now() + ERROR_BACKOFF_MS;
      }
    })();

    fetchInFlight.current = run;
    try {
      await run;
    } finally {
      fetchInFlight.current = null;
    }
  }, [prefetchRemoteImages]);

  useEffect(() => {
    void loadImages('mount');
  }, [loadImages]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (
        appState.current.match(/inactive|background/) &&
        nextState === 'active'
      ) {
        void loadImages('resume');
      }
      appState.current = nextState;
    });

    return () => subscription.remove();
  }, [loadImages]);

  const value = useMemo<HomeScreenImagesContextValue>(
    () => ({
      images,
      banners,
      getImage: (type) => images[type],
    }),
    [images, banners],
  );

  return (
    <HomeScreenImagesContext.Provider value={value}>
      {children}
    </HomeScreenImagesContext.Provider>
  );
};

export const useHomeScreenImages = (): HomeScreenImagesContextValue => {
  const ctx = useContext(HomeScreenImagesContext);
  if (!ctx) {
    throw new Error('useHomeScreenImages must be used within HomeScreenImagesProvider');
  }
  return ctx;
};
