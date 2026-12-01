import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Dimensions,
  Pressable,
  type ImageSourcePropType,
} from 'react-native';
import { Image, type ImageLoadEventData } from 'expo-image';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  cancelAnimation,
  Easing,
  runOnJS,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useHomeScreenImages } from '@/context/HomeScreenImagesContext';
import { useTheme } from '@/hooks/useTheme';
import {
  resolveHomeScreenAltText,
  resolveHomeScreenAspectRatio,
  resolveHomeScreenImageSource,
} from '@/utils/homeScreenImage';
import theme from '@/styles/theme';

const { spacing, borderRadius } = theme;
const { width: SCREEN_WIDTH } = Dimensions.get('window');

const HORIZONTAL_PADDING = spacing.xl;
const BANNER_WIDTH = SCREEN_WIDTH - HORIZONTAL_PADDING * 2;
const DEFAULT_BANNER_ASPECT = 2.15;
const MIN_BANNER_ASPECT = 1.2;
const MAX_BANNER_ASPECT = 4;

const AUTO_PLAY_MS = 3800;
const SCROLL_DURATION = 850;
const SMOOTH_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const VELOCITY_THRESHOLD = 450;
const DEFAULT_BANNER_ALT = 'Diwali Health Fest — flat 25 percent off on medicines';

type ResolvedBannerSlide = {
  key: string;
  source: ImageSourcePropType;
  aspectRatio: number | null;
  altText: string;
  recyclingKey: string;
};

interface DiwaliBannerProps {
  isScrolling?: boolean;
}

const DiwaliBanner = ({ isScrolling = false }: DiwaliBannerProps) => {
  const { colors } = useTheme();
  const { banners, getImage } = useHomeScreenImages();
  const remote = getImage('festive_banner');
  const [measuredAspect, setMeasuredAspect] = useState<number | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const visualIndexRef = useRef(0);
  const isAnimatingRef = useRef(false);
  const isScrollingRef = useRef(isScrolling);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const advanceForwardRef = useRef<() => void>(() => {});
  const translateX = useSharedValue(0);
  const dragStartX = useSharedValue(0);

  isScrollingRef.current = isScrolling;

  const slides = useMemo<ResolvedBannerSlide[]>(() => {
    if (banners.length > 0) {
      return banners.map((banner, idx) => {
        const uri = banner.imageUrl.trim();
        return {
          key: `banner-${String(banner.id)}-${idx}`,
          source: { uri },
          aspectRatio: banner.aspectRatio,
          altText: banner.altText?.trim() || DEFAULT_BANNER_ALT,
          recyclingKey: uri,
        };
      });
    }

    const fallbackSource = resolveHomeScreenImageSource('festive_banner', remote);
    const recyclingKey =
      typeof fallbackSource === 'object' && 'uri' in fallbackSource && fallbackSource.uri
        ? fallbackSource.uri
        : 'festive_banner_local';

    return [
      {
        key: 'festive_banner_fallback',
        source: fallbackSource,
        aspectRatio: remote?.aspectRatio ?? null,
        altText: resolveHomeScreenAltText('festive_banner', remote, DEFAULT_BANNER_ALT),
        recyclingKey,
      },
    ];
  }, [banners, remote]);

  const slideCount = slides.length;
  const isCarousel = slideCount > 1;
  const loopSlides = useMemo(
    () => (isCarousel ? [...slides, slides[0]] : slides),
    [isCarousel, slides],
  );
  const slidesSignature = useMemo(
    () => slides.map((s) => `${s.key}:${s.recyclingKey}`).join('|'),
    [slides],
  );
  const firstRecyclingKey = slides[0]?.recyclingKey ?? 'festive_banner_local';

  useEffect(() => {
    setMeasuredAspect(null);
  }, [firstRecyclingKey]);

  const handleFirstLoad = useCallback((event: ImageLoadEventData) => {
    const { width, height } = event.source;
    if (width > 0 && height > 0) {
      const ratio = width / height;
      const clamped = Math.min(Math.max(ratio, MIN_BANNER_ASPECT), MAX_BANNER_ASPECT);
      setMeasuredAspect(clamped);
    }
  }, []);

  const aspectRatio = useMemo(() => {
    const primaryAspect = slides[0]?.aspectRatio;
    if (typeof primaryAspect === 'number' && primaryAspect > 0) {
      return Math.min(Math.max(primaryAspect, MIN_BANNER_ASPECT), MAX_BANNER_ASPECT);
    }
    return (
      measuredAspect ??
      resolveHomeScreenAspectRatio('festive_banner', remote) ??
      DEFAULT_BANNER_ASPECT
    );
  }, [slides, measuredAspect, remote]);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleAutoPlay = useCallback(() => {
    if (!isCarousel || isScrollingRef.current) return;

    clearTimer();
    timerRef.current = setTimeout(() => {
      advanceForwardRef.current();
    }, AUTO_PLAY_MS);
  }, [isCarousel, clearTimer]);

  const handleSettled = useCallback(
    (index: number) => {
      visualIndexRef.current = index;
      isAnimatingRef.current = false;
      setActiveIndex(index);
      scheduleAutoPlay();
    },
    [scheduleAutoPlay],
  );

  const handleSettledRef = useRef(handleSettled);
  handleSettledRef.current = handleSettled;

  const settleSlide = useCallback((index: number) => {
    handleSettledRef.current(index);
  }, []);

  const snapToIndex = useCallback(
    (targetIndex: number) => {
      const clamped = Math.max(0, Math.min(slideCount - 1, targetIndex));
      const fromIndex = visualIndexRef.current;

      isAnimatingRef.current = true;
      clearTimer();
      setActiveIndex(clamped);

      translateX.value = withTiming(
        -clamped * BANNER_WIDTH,
        {
          duration: SCROLL_DURATION,
          easing: SMOOTH_EASING,
        },
        (finished) => {
          'worklet';
          runOnJS(settleSlide)(finished ? clamped : fromIndex);
        },
      );
    },
    [slideCount, translateX, clearTimer, settleSlide],
  );

  const snapToIndexRef = useRef(snapToIndex);
  snapToIndexRef.current = snapToIndex;

  const onDragStart = useCallback(() => {
    clearTimer();
    isAnimatingRef.current = true;
  }, [clearTimer]);

  const handlePanEnd = useCallback((currentX: number, velocityX: number) => {
    const rawIndex = -currentX / BANNER_WIDTH;
    let targetIndex: number;

    if (Math.abs(velocityX) > VELOCITY_THRESHOLD) {
      targetIndex =
        velocityX < 0 ? Math.ceil(rawIndex - 0.12) : Math.floor(rawIndex + 0.12);
    } else {
      targetIndex = Math.round(rawIndex);
    }

    snapToIndexRef.current(targetIndex);
  }, []);

  const panGesture = useMemo(() => {
    const maxTranslate = -(slideCount - 1) * BANNER_WIDTH;
    return Gesture.Pan()
      .enabled(isCarousel)
      .activeOffsetX([-14, 14])
      .failOffsetY([-12, 12])
      .onStart(() => {
        'worklet';
        cancelAnimation(translateX);
        dragStartX.value = translateX.value;
        runOnJS(onDragStart)();
      })
      .onUpdate((event) => {
        'worklet';
        const next = dragStartX.value + event.translationX;
        translateX.value = Math.min(0, Math.max(maxTranslate, next));
      })
      .onEnd((event) => {
        'worklet';
        runOnJS(handlePanEnd)(translateX.value, event.velocityX);
      })
      .onFinalize((_event, success) => {
        'worklet';
        if (!success) {
          runOnJS(handlePanEnd)(translateX.value, 0);
        }
      });
  }, [isCarousel, slideCount, onDragStart, handlePanEnd, translateX, dragStartX]);

  const advanceForward = useCallback(() => {
    if (!isCarousel || isAnimatingRef.current) return;

    isAnimatingRef.current = true;
    clearTimer();

    const fromIndex = visualIndexRef.current;
    const nextVisual = fromIndex + 1;
    const previewIndex = nextVisual >= slideCount ? 0 : nextVisual;

    setActiveIndex(previewIndex);

    translateX.value = withTiming(
      -nextVisual * BANNER_WIDTH,
      {
        duration: SCROLL_DURATION,
        easing: SMOOTH_EASING,
      },
      (finished) => {
        'worklet';
        if (!finished) {
          runOnJS(settleSlide)(fromIndex);
          return;
        }

        if (nextVisual >= slideCount) {
          translateX.value = 0;
          runOnJS(settleSlide)(0);
        } else {
          runOnJS(settleSlide)(nextVisual);
        }
      },
    );
  }, [isCarousel, slideCount, translateX, clearTimer, settleSlide]);

  advanceForwardRef.current = advanceForward;

  const goToSlide = useCallback(
    (targetIndex: number) => {
      if (!isCarousel || isAnimatingRef.current || targetIndex === visualIndexRef.current) {
        return;
      }
      snapToIndex(targetIndex);
    },
    [isCarousel, snapToIndex],
  );

  // Reset carousel position cleanly whenever remote banner list changes
  useEffect(() => {
    clearTimer();
    cancelAnimation(translateX);
    translateX.value = 0;
    visualIndexRef.current = 0;
    isAnimatingRef.current = false;
    setActiveIndex(0);
  }, [slidesSignature, clearTimer, translateX]);

  useEffect(() => {
    if (!isCarousel || isScrolling) {
      clearTimer();
      return;
    }

    if (!isAnimatingRef.current) {
      scheduleAutoPlay();
    }

    return () => clearTimer();
  }, [isCarousel, isScrolling, slidesSignature, clearTimer, scheduleAutoPlay]);

  const trackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  if (!isCarousel) {
    const single = slides[0];
    return (
      <View style={styles.container}>
        <View style={[styles.bannerFrame, { aspectRatio }]}>
          <Image
            source={single.source}
            style={styles.image}
            contentFit="cover"
            onLoad={handleFirstLoad}
            recyclingKey={single.recyclingKey}
            accessibilityRole="image"
            accessibilityLabel={single.altText}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <GestureDetector gesture={panGesture}>
        <View style={[styles.bannerFrame, { aspectRatio }]}>
          <Animated.View
            style={[
              styles.track,
              { width: loopSlides.length * BANNER_WIDTH },
              trackStyle,
            ]}
          >
            {loopSlides.map((slide, index) => (
              <View key={`${slide.key}-${index}`} style={styles.slide}>
                <Image
                  source={slide.source}
                  style={styles.image}
                  contentFit="cover"
                  onLoad={index === 0 ? handleFirstLoad : undefined}
                  recyclingKey={slide.recyclingKey}
                  accessibilityRole="image"
                  accessibilityLabel={slide.altText}
                />
              </View>
            ))}
          </Animated.View>
        </View>
      </GestureDetector>

      <View style={styles.dotsRow}>
        {slides.map((slide, index) => {
          const isActive = index === activeIndex;
          return (
            <Pressable
              key={slide.key}
              onPress={() => goToSlide(index)}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={`Show banner ${index + 1} of ${slideCount}`}
            >
              <View
                style={[
                  styles.dot,
                  { backgroundColor: colors.border },
                  isActive && [styles.dotActive, { backgroundColor: colors.primary }],
                ]}
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: HORIZONTAL_PADDING,
    marginTop: spacing.xxs,
    marginBottom: spacing.xxs,
  },
  bannerFrame: {
    width: BANNER_WIDTH,
    alignSelf: 'center',
    borderRadius: borderRadius.xl,
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  track: {
    flexDirection: 'row',
    height: '100%',
  },
  slide: {
    width: BANNER_WIDTH,
    height: '100%',
    flexShrink: 0,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: spacing.xs,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 1.5,
  },
  dotActive: {
    width: 18,
  },
});

export default React.memo(DiwaliBanner);
