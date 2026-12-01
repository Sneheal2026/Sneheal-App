import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, Dimensions } from 'react-native';
import { Image, type ImageLoadEventData } from 'expo-image';
import { useHomeScreenImages } from '@/context/HomeScreenImagesContext';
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

const DiwaliBanner = () => {
  const { getImage } = useHomeScreenImages();
  const remote = getImage('festive_banner');
  const [measuredAspect, setMeasuredAspect] = useState<number | null>(null);

  const source = useMemo(
    () => resolveHomeScreenImageSource('festive_banner', remote),
    [remote],
  );
  const recyclingKey =
    typeof source === 'object' && 'uri' in source ? source.uri : 'festive_banner_local';

  useEffect(() => {
    setMeasuredAspect(null);
  }, [recyclingKey]);

  const handleLoad = useCallback((event: ImageLoadEventData) => {
    const { width, height } = event.source;
    if (width > 0 && height > 0) {
      const ratio = width / height;
      const clamped = Math.min(Math.max(ratio, MIN_BANNER_ASPECT), MAX_BANNER_ASPECT);
      setMeasuredAspect(clamped);
    }
  }, []);

  const aspectRatio = useMemo(() => {
    if (typeof remote?.aspectRatio === 'number' && remote.aspectRatio > 0) {
      return remote.aspectRatio;
    }
    return (
      measuredAspect ??
      resolveHomeScreenAspectRatio('festive_banner', remote) ??
      DEFAULT_BANNER_ASPECT
    );
  }, [remote, measuredAspect]);

  const accessibilityLabel = useMemo(
    () =>
      resolveHomeScreenAltText(
        'festive_banner',
        remote,
        'Diwali Health Fest — flat 25 percent off on medicines',
      ),
    [remote],
  );

  return (
    <View style={styles.container}>
      <View style={[styles.bannerFrame, { aspectRatio }]}>
        <Image
          source={source}
          style={styles.image}
          contentFit="cover"
          onLoad={handleLoad}
          recyclingKey={recyclingKey}
          accessibilityRole="image"
          accessibilityLabel={accessibilityLabel}
        />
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
  image: {
    width: '100%',
    height: '100%',
  },
});

export default React.memo(DiwaliBanner);
