// src/features/Cosmetics/components/ProfileTitlePill.js
import React, { useEffect, useId, useMemo, useState, useCallback } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  cancelAnimation,
  Easing,
} from 'react-native-reanimated';
import { useTranslation } from '../../../i18n/LanguageContext';
import { resolveCosmeticObject } from '../cosmeticPresets';
import { useSafeIsFocused } from '../useSafeIsFocused';
import { FluentCherryBlossom, FourPointGlint } from '../cosmeticVectors';
import { MAX_UI_FONT_SCALE } from '../../../utils/responsive';

const MONO_FONT = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

function ProfileTitlePill({
  title = null,
  size = 'md',
  animated,
  style,
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const { language } = useTranslation();
  const isEn = language === 'en';
  const resolved = useMemo(() => resolveCosmeticObject(title), [title]);
  const cfg = resolved?.style_config || null;
  const variant = cfg?.variant || null;
  const [pillWidth, setPillWidth] = useState(size === 'xs' ? 96 : 156);

  const handlePillLayout = useCallback((e) => {
    const w = Math.round(e?.nativeEvent?.layout?.width || 0);
    if (w > 24) {
      setPillWidth((prev) => (Math.abs(prev - w) > 2 ? w : prev));
    }
  }, []);

  const isVoluntarOg = variant === 'voluntar_og' || Boolean(cfg?.foil);
  const isHex0xAce = variant === 'hex_0xace';
  const isEst2001 = variant === 'est_2001';
  const isSakura = variant === 'sakura_icon' || Boolean(cfg?.iconOnly);
  const isRootOsace = variant === 'root_osace' || Boolean(cfg?.cursor);

  const isXs = size === 'xs';
  const isFocused = useSafeIsFocused();
  const shouldAnimate = animated !== undefined ? Boolean(animated) : !isXs;
  const canAnim = Boolean(shouldAnimate && isFocused);
  const shouldShimmer = Boolean((cfg?.shimmer || isVoluntarOg || isHex0xAce) && canAnim);
  const hasLed = Boolean((cfg?.ledColor || isHex0xAce) && canAnim);
  const hasCursor = Boolean(isRootOsace && canAnim);
  const shouldBob = Boolean(isSakura && canAnim);

  const sweepProg = useSharedValue(0);
  const blink = useSharedValue(1);
  const bob = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(sweepProg);
    if (!shouldShimmer) {
      sweepProg.value = 0;
      return undefined;
    }

    sweepProg.value = 0;
    // Continuous 3.6s cycle: active soft foil glide in [0..0.38], invisible rest in [0.38..1]
    sweepProg.value = withRepeat(
      withTiming(1, { duration: 3600, easing: Easing.linear }),
      -1,
      false
    );

    return () => cancelAnimation(sweepProg);
  }, [shouldShimmer]);

  useEffect(() => {
    cancelAnimation(blink);
    if (!hasCursor && !hasLed) {
      blink.value = 1;
      return undefined;
    }

    blink.value = 1;
    blink.value = withRepeat(
      withSequence(
        withTiming(hasCursor ? 0 : 0.25, { duration: hasCursor ? 520 : 900 }),
        withTiming(1, { duration: hasCursor ? 520 : 900 })
      ),
      -1,
      false
    );

    return () => cancelAnimation(blink);
  }, [hasCursor, hasLed]);

  useEffect(() => {
    cancelAnimation(bob);
    if (!shouldBob) {
      bob.value = 0;
      return undefined;
    }
    bob.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1500, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    return () => cancelAnimation(bob);
  }, [shouldBob]);

  const shimmerStyle = useAnimatedStyle(() => {
    const p = sweepProg.value;
    const sweepEnd = 0.38;
    if (p >= sweepEnd) {
      return {
        opacity: 0,
        transform: [{ translateX: -56 }, { rotate: '22deg' }],
      };
    }
    // Smooth sine-in-out glide from completely off-left (-54) to completely off-right (pillWidth + 54)
    const u = p / sweepEnd;
    const eased = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    const x = -54 + eased * (pillWidth + 108);
    // Natural soft fade-in and fade-out bell curve so beam never snaps or lingers visibly
    const alpha = Math.sin(u * Math.PI);
    return {
      opacity: alpha * 0.92,
      transform: [{ translateX: x }, { rotate: '22deg' }],
    };
  }, [pillWidth]);

  const blinkStyle = useAnimatedStyle(() => ({
    opacity: blink.value,
  }));

  const bobStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -bob.value * 2.4 },
      { rotate: `${-3 + bob.value * 6}deg` },
    ],
  }));

  if (!resolved) return null;

  const isSm = size === 'sm';
  const fontSize = isXs ? 9.5 : isSm ? 11.5 : 12.5;
  const padH = isXs ? 7 : isSm ? 11 : 13;
  const padV = isXs ? 2.5 : isSm ? 3.5 : 4.5;

  // 1. SAKURA (Icon-only circular frosted rose badge — ZERO text)
  if (isSakura) {
    const dim = isXs ? 22 : isSm ? 26 : 29;
    const fl = isXs ? 14 : isSm ? 16 : 18;
    return (
      <View
        accessibilityLabel={resolved.name || 'Sakura'}
        style={[
          {
            width: dim,
            height: dim,
            borderRadius: dim / 2,
            backgroundColor: 'rgba(45, 14, 34, 0.82)',
            borderWidth: 1.2,
            borderColor: 'rgba(244, 114, 182, 0.68)',
            justifyContent: 'center',
            alignItems: 'center',
            alignSelf: 'center',
          },
          style,
        ]}
      >
        <Animated.View style={bobStyle}>
          <FluentCherryBlossom size={fl} />
        </Animated.View>
      </View>
    );
  }

  // 2. VOLUNTAR OG (Holographic Rainbow Rim + Jet-Black #09090B Core + Glint + Shimmer)
  // NOTE: outer View MUST have padding: 0 and inner pill uses margin: 1.8 so <Svg 100%> fills all 4 edges!
  if (isVoluntarOg) {
    return (
      <View
        style={[
          {
            alignSelf: 'center',
            maxWidth: '100%',
            borderRadius: 999,
            overflow: 'hidden',
            position: 'relative',
          },
          style,
        ]}
      >
        {/* Holographic 5-stop rainbow border spanning full outer capsule (GPU cached) */}
        <View
          style={StyleSheet.absoluteFillObject}
          renderToHardwareTextureAndroid
          shouldRasterizeIOS
          pointerEvents="none"
        >
          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <Defs>
              <LinearGradient id={`${uid}_ogRim`} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0%" stopColor="#22D3EE" />
                <Stop offset="26%" stopColor="#A855F7" />
                <Stop offset="54%" stopColor="#F472B6" />
                <Stop offset="80%" stopColor="#FBBF24" />
                <Stop offset="100%" stopColor="#22D3EE" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100" height="100" fill={`url(#${uid}_ogRim)`} />
          </Svg>
        </View>

        {/* Jet-black inner capsule inset via margin so top/bottom/left/right rim is uniform */}
        <View
          onLayout={handlePillLayout}
          style={{
            margin: isXs ? 1.5 : 1.8,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: isXs ? 3.5 : 6,
            paddingHorizontal: padH,
            paddingVertical: padV,
            borderRadius: 999,
            backgroundColor: '#09090B',
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          {shouldShimmer && (
            <Animated.View pointerEvents="none" style={[styles.shimmerWrap, shimmerStyle]}>
              <View style={[styles.shimmerOuter, { backgroundColor: 'rgba(254, 243, 199, 0.08)' }]} />
              <View style={[styles.shimmerMid, { backgroundColor: 'rgba(254, 243, 199, 0.16)' }]} />
              <View style={[styles.shimmerCore, { backgroundColor: 'rgba(255, 255, 255, 0.28)' }]} />
            </Animated.View>
          )}
          <FourPointGlint size={isXs ? 8.5 : 11} color="#FDE68A" />
          <Text
            style={{
              color: '#FEF3C7',
              fontSize,
              fontWeight: '900',
              letterSpacing: isXs ? 0.6 : 1.3,
              flexShrink: 1,
            }}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.68}
            maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
          >
            VOLUNTAR OG
          </Text>
        </View>
      </View>
    );
  }

  // 3. 0xACE (Dark Emerald-Obsidian PCB + Warm Amber-Gold Border + Blinking Emerald LED + Gold Shimmer)
  if (isHex0xAce) {
    return (
      <View
        onLayout={handlePillLayout}
        style={[
          styles.pill,
          {
            backgroundColor: '#071410',
            borderColor: 'rgba(245, 158, 11, 0.72)',
            borderWidth: 1.1,
            borderRadius: 7,
          },
          style,
        ]}
      >
        <View
          style={StyleSheet.absoluteFillObject}
          renderToHardwareTextureAndroid
          shouldRasterizeIOS
          pointerEvents="none"
        >
          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <Defs>
              <LinearGradient id={`${uid}_aceBg`} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#071410" />
                <Stop offset="100%" stopColor="#0D1318" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100" height="100" fill={`url(#${uid}_aceBg)`} />
          </Svg>
        </View>
        {shouldShimmer && (
          <Animated.View pointerEvents="none" style={[styles.shimmerWrap, shimmerStyle]}>
            <View style={[styles.shimmerOuter, { backgroundColor: 'rgba(253, 224, 71, 0.08)' }]} />
            <View style={[styles.shimmerMid, { backgroundColor: 'rgba(253, 224, 71, 0.16)' }]} />
            <View style={[styles.shimmerCore, { backgroundColor: 'rgba(254, 249, 195, 0.28)' }]} />
          </Animated.View>
        )}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: isXs ? 4.5 : 7,
            paddingHorizontal: padH,
            paddingVertical: padV,
          }}
        >
          <Animated.View
            style={[
              {
                width: isXs ? 5 : 6,
                height: isXs ? 5 : 6,
                borderRadius: 3,
                backgroundColor: '#34D399',
              },
              blinkStyle,
            ]}
          />
          <Text
            style={{
              color: '#FDE68A',
              fontSize,
              fontWeight: '800',
              fontFamily: MONO_FONT,
              letterSpacing: isXs ? 0.6 : 1.1,
              flexShrink: 1,
            }}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.68}
            maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
          >
            0xACE
          </Text>
        </View>
      </View>
    );
  }

  // 4. EST. 2001 (Rounded-full Champagne Heritage Badge)
  if (isEst2001) {
    return (
      <View
        style={[
          styles.pill,
          {
            backgroundColor: 'rgba(15, 23, 42, 0.9)',
            borderColor: 'rgba(226, 200, 152, 0.56)',
            paddingHorizontal: padH,
            paddingVertical: padV,
            borderRadius: 999,
            gap: isXs ? 3.5 : 5,
          },
          style,
        ]}
      >
        <Text
          style={{
            color: '#F3E8D2',
            opacity: 0.65,
            fontSize,
            fontWeight: '800',
            letterSpacing: isXs ? 1 : 1.8,
          }}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.72}
          maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
        >
          EST.
        </Text>
        <Text
          style={{
            color: '#F3E8D2',
            fontSize,
            fontWeight: '800',
            letterSpacing: isXs ? 1 : 1.8,
          }}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.72}
          maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
        >
          2001
        </Text>
      </View>
    );
  }

  // 5. root@osace:~# (Linux Terminal Prompt + Blinking Block Cursor)
  if (isRootOsace) {
    return (
      <View
        style={[
          styles.pill,
          {
            backgroundColor: 'rgba(4, 12, 10, 0.92)',
            borderColor: 'rgba(52, 211, 153, 0.65)',
            paddingHorizontal: padH,
            paddingVertical: padV,
            borderRadius: 8,
            gap: isXs ? 3.5 : 5,
          },
          style,
        ]}
      >
        <Text
          style={{
            color: '#34D399',
            fontSize,
            fontWeight: '700',
            fontFamily: MONO_FONT,
            flexShrink: 1,
          }}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.65}
          maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
        >
          root@osace:~#
        </Text>
        <Animated.View
          style={[
            {
              width: isXs ? 4.5 : 6,
              height: isXs ? 9 : 12,
              borderRadius: 1,
              backgroundColor: '#34D399',
            },
            blinkStyle,
          ]}
        />
      </View>
    );
  }

  // 6. Code Glyphs ({ }, </>, 0xFF) & Generic Fallback
  const label = isEn
    ? cfg?.label_en || resolved.name_en || resolved.name
    : cfg?.label_ro || resolved.name;
  const bg = cfg?.bg || 'rgba(9, 16, 28, 0.9)';
  const border = cfg?.border || 'rgba(56, 189, 248, 0.52)';
  const textColor = cfg?.text || '#7DD3FC';

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: bg,
          borderColor: border,
          paddingHorizontal: isXs ? 7 : 11,
          paddingVertical: isXs ? 2.5 : 3.5,
          borderRadius: 8,
          gap: 5,
        },
        style,
      ]}
    >
      <Text
        style={{
          color: textColor,
          fontSize,
          fontWeight: '800',
          fontFamily: MONO_FONT,
          letterSpacing: 0.4,
          flexShrink: 1,
        }}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.68}
        maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
      >
        {label}
      </Text>
    </View>
  );
}

export default React.memo(ProfileTitlePill);

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    alignSelf: 'center',
    maxWidth: '100%',
  },
  shimmerWrap: {
    position: 'absolute',
    left: 0,
    top: -16,
    bottom: -16,
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shimmerOuter: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 40,
  },
  shimmerMid: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 20,
  },
  shimmerCore: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 6,
  },
});
