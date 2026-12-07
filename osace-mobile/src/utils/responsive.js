import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const MAX_UI_FONT_SCALE = 1.15;

export function useResponsiveLayout() {
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  return useMemo(() => {
    const isSmallPhone = width < 375;
    const isCompact = width < 395 || fontScale > 1.15;
    const isTablet = width >= 720;
    const horizontalPadding = isSmallPhone ? 14 : isCompact ? 16 : 20;
    return {
      width,
      height,
      fontScale,
      insets,
      isSmallPhone,
      isCompact,
      isTablet,
      horizontalPadding,
      maxFontScale: MAX_UI_FONT_SCALE,
    };
  }, [width, height, fontScale, insets]);
}
