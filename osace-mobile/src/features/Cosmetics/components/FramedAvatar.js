// src/features/Cosmetics/components/FramedAvatar.js
import React, { useEffect, useMemo } from 'react';
import { View, Image, Text, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Rect, Circle, Path, G } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  withDelay,
  cancelAnimation,
  Easing,
} from 'react-native-reanimated';
import { resolveAssetUrl, resolveCosmeticObject } from '../cosmeticPresets';
import { useSafeIsFocused } from '../useSafeIsFocused';
import {
  CyberEl2,
  CyberEl13,
  CyberEl15,
  CyberEl25,
  CyberEl30,
  CyberEl35,
  CyberEl39,
  CyberEl43,
  FluentCherryBlossom,
  FluentHibiscus,
  FluentGemStone,
  SrCherryPetal,
} from '../cosmeticVectors';

const HOLO_STOPS = [
  [34, 211, 238],  // #22D3EE
  [129, 140, 248], // #818CF8
  [244, 114, 182], // #F472B6
  [251, 191, 36],  // #FBBF24
  [52, 211, 153],  // #34D399
  [34, 211, 238],  // #22D3EE
];

function lerpHoloColor(t) {
  const segs = HOLO_STOPS.length - 1;
  const scaled = Math.min(segs - 0.0001, Math.max(0, t * segs));
  const idx = Math.floor(scaled);
  const f = scaled - idx;
  const a = HOLO_STOPS[idx];
  const b = HOLO_STOPS[idx + 1];
  const r = Math.round(a[0] + (b[0] - a[0]) * f);
  const g = Math.round(a[1] + (b[1] - a[1]) * f);
  const bl = Math.round(a[2] + (b[2] - a[2]) * f);
  return `rgb(${r},${g},${bl})`;
}

/**
 * True 360° rainbow conic wheel rendered via 30 overlapping SVG wedges.
 * Matches CSS conic-gradient(from 0deg, #22D3EE, #818CF8, #F472B6, #FBBF24, #34D399, #22D3EE).
 */
const ConicRainbowWheel = React.memo(({ size }) => {
  const wedges = useMemo(() => {
    const r = size / 2;
    const steps = 18;
    const stepDeg = 360 / steps;
    const list = [];
    for (let i = 0; i < steps; i++) {
      const a1 = ((i * stepDeg - 90) * Math.PI) / 180;
      const a2 = (((i + 1) * stepDeg + 2.0 - 90) * Math.PI) / 180;
      const x1 = r + r * Math.cos(a1);
      const y1 = r + r * Math.sin(a1);
      const x2 = r + r * Math.cos(a2);
      const y2 = r + r * Math.sin(a2);
      list.push({
        key: i,
        fill: lerpHoloColor(i / steps),
        d: `M ${r.toFixed(1)} ${r.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} Z`,
      });
    }
    return list;
  }, [size]);

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {wedges.map((w) => (
        <Path key={w.key} d={w.d} fill={w.fill} />
      ))}
    </Svg>
  );
});

/**
 * Cross-platform SVG neon glow border (works identically on Android & iOS,
 * unlike RN shadowColor/shadowRadius which Android ignores).
 */
const NeonGlowShell = React.memo(
  ({ shellSize, shellRadius, isCircle, color, secondaryColor, strokeWidth = 2.6, glowPad = 10 }) => {
    const svgSize = shellSize + glowPad * 2;
    const c = svgSize / 2;
    const r = shellSize / 2;
    const outerColor = secondaryColor || color;

    if (isCircle) {
      return (
        <Svg
          width={svgSize}
          height={svgSize}
          viewBox={`0 0 ${svgSize} ${svgSize}`}
          pointerEvents="none"
        >
          <Circle cx={c} cy={c} r={r} fill="none" stroke={outerColor} strokeWidth={strokeWidth + 9} strokeOpacity="0.16" />
          <Circle cx={c} cy={c} r={r} fill="none" stroke={color} strokeWidth={strokeWidth + 4.5} strokeOpacity="0.32" />
          <Circle cx={c} cy={c} r={r} fill="none" stroke={color} strokeWidth={strokeWidth} strokeOpacity="0.96" />
        </Svg>
      );
    }

    const inset = glowPad;
    const rx = Math.max(4, shellRadius);
    return (
      <Svg
        width={svgSize}
        height={svgSize}
        viewBox={`0 0 ${svgSize} ${svgSize}`}
        pointerEvents="none"
      >
        <Rect
          x={inset}
          y={inset}
          width={shellSize}
          height={shellSize}
          rx={rx}
          ry={rx}
          fill="none"
          stroke={outerColor}
          strokeWidth={strokeWidth + 9}
          strokeOpacity="0.16"
        />
        <Rect
          x={inset}
          y={inset}
          width={shellSize}
          height={shellSize}
          rx={rx}
          ry={rx}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth + 4.5}
          strokeOpacity="0.32"
        />
        <Rect
          x={inset}
          y={inset}
          width={shellSize}
          height={shellSize}
          rx={rx}
          ry={rx}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeOpacity="0.96"
        />
      </Svg>
    );
  }
);

/**
 * Exact 1-to-1 port of the approved PCB Copper Gold SVG (viewBox 0 0 120 120)
 * with thick soldermask, dashed gold bus, corner bevels, 4 gold vias, and 2 blinking SMD LEDs.
 */
const PcbCopperOverlay = React.memo(({ size, isCircle, led1Style, led2Style }) => {
  const scale = size / 120;

  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        width: size,
        height: size,
        zIndex: 6,
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 120 120">
        {isCircle ? (
          <>
            <Circle cx="60" cy="60" r="53" fill="none" stroke="#064E3B" strokeWidth="6" />
            <Circle cx="60" cy="60" r="53" fill="none" stroke="#F59E0B" strokeWidth="1.8" strokeDasharray="16 6 8 6" />
            <Circle cx="60" cy="60" r="47.5" fill="none" stroke="#10B981" strokeWidth="1.1" strokeOpacity="0.75" />
            <G fill="#04120E" stroke="#FBBF24" strokeWidth="2.3">
              <Circle cx="60" cy="7" r="4.3" />
              <Circle cx="113" cy="60" r="4.3" />
              <Circle cx="60" cy="113" r="4.3" />
              <Circle cx="7" cy="60" r="4.3" />
            </G>
            <G stroke="#FBBF24" strokeWidth="1.6" fill="none" strokeLinecap="round">
              <Path d="M 21 21 L 29 29" />
              <Path d="M 99 21 L 91 29" />
              <Path d="M 21 99 L 29 91" />
              <Path d="M 99 99 L 91 91" />
            </G>
          </>
        ) : (
          <>
            <Rect x="8" y="8" width="104" height="104" rx="31" fill="none" stroke="#064E3B" strokeWidth="6.2" />
            <Rect x="8" y="8" width="104" height="104" rx="31" fill="none" stroke="#F59E0B" strokeWidth="1.8" strokeDasharray="22 8 10 8" />
            <Rect x="13" y="13" width="94" height="94" rx="27" fill="none" stroke="#10B981" strokeWidth="1.1" strokeOpacity="0.78" />
            <G stroke="#FBBF24" strokeWidth="1.7" fill="none" strokeLinecap="round">
              <Path d="M 13 30 L 13 19 L 19 13 L 30 13" />
              <Path d="M 90 13 L 101 13 L 107 19 L 107 30" />
              <Path d="M 13 90 L 13 101 L 19 107 L 30 107" />
              <Path d="M 90 107 L 101 107 L 107 101 L 107 90" />
            </G>
            <G fill="#04120E" stroke="#FBBF24" strokeWidth="2.3">
              <Circle cx="15" cy="15" r="4.1" />
              <Circle cx="105" cy="15" r="4.1" />
              <Circle cx="15" cy="105" r="4.1" />
              <Circle cx="105" cy="105" r="4.1" />
            </G>
          </>
        )}
      </Svg>

      {/* Live blinking SMD LEDs */}
      {isCircle ? (
        <>
          <Animated.View
            style={[
              {
                position: 'absolute',
                left: 18.4 * scale,
                top: 18.4 * scale,
                width: Math.max(4, 5.4 * scale),
                height: Math.max(4, 5.4 * scale),
                borderRadius: 99,
                backgroundColor: '#34D399',
              },
              led1Style,
            ]}
          />
          <Animated.View
            style={[
              {
                position: 'absolute',
                left: 96.4 * scale,
                top: 96.4 * scale,
                width: Math.max(4, 5.4 * scale),
                height: Math.max(4, 5.4 * scale),
                borderRadius: 99,
                backgroundColor: '#22D3EE',
              },
              led2Style,
            ]}
          />
        </>
      ) : (
        <>
          <Animated.View
            style={[
              {
                position: 'absolute',
                left: 52.5 * scale,
                top: 4 * scale,
                width: Math.max(4.5, 6.2 * scale),
                height: Math.max(2.6, 3.6 * scale),
                borderRadius: 1.5,
                backgroundColor: '#34D399',
              },
              led1Style,
            ]}
          />
          <Animated.View
            style={[
              {
                position: 'absolute',
                left: 61 * scale,
                top: 4 * scale,
                width: Math.max(4.5, 6.2 * scale),
                height: Math.max(2.6, 3.6 * scale),
                borderRadius: 1.5,
                backgroundColor: '#22D3EE',
              },
              led2Style,
            ]}
          />
        </>
      )}
    </View>
  );
});

const FramedAvatarWithFrame = React.memo(function FramedAvatarWithFrame({
  uri,
  size,
  radius,
  cfg,
  fallbackIcon,
  fallbackIconSize,
  fallbackInitial,
  fallbackColor,
  fallbackBg,
  fallbackBorderColor,
  avatarBorderWidth,
  avatarBorderColor,
  innerBg,
  animated,
  showFrameBadge,
  style,
}) {
  const variant = cfg?.variant || null;
  const isCircle = radius >= size * 0.45;
  const isMini = size < 52;
  const isBasic = variant === 'osace_blue' || variant === 'carbon_wire';
  const isFocused = useSafeIsFocused();
  const shouldAnimate = Boolean(animated && isFocused && !isMini);

  const overflowScale = isBasic ? 1.16 : isMini ? 1.26 : 1.36;
  const wrapSize = Math.round(size * overflowScale);
  const ringPad = isMini ? 2.5 : 4;
  const shellSize = size + ringPad * 2;
  const shellRadius = isCircle ? shellSize / 2 : Math.round(shellSize * 0.31);

  const rotation = useSharedValue(0);
  const counterRotation = useSharedValue(360);
  const pulse = useSharedValue(0);
  const bob = useSharedValue(0);
  const glitch = useSharedValue(0);
  const led1 = useSharedValue(1);
  const led2 = useSharedValue(1);

  useEffect(() => {
    cancelAnimation(rotation);
    cancelAnimation(counterRotation);
    cancelAnimation(pulse);
    cancelAnimation(bob);
    cancelAnimation(glitch);
    cancelAnimation(led1);
    cancelAnimation(led2);

    if (!cfg || !shouldAnimate) {
      rotation.value = 0;
      counterRotation.value = 360;
      pulse.value = 0;
      bob.value = 0;
      glitch.value = 0;
      led1.value = 1;
      led2.value = 1;
      return undefined;
    }

    if (
      variant === 'holo_prism' ||
      (isCircle && (variant === 'arcane_emerald' || variant === 'plasma_arc' || variant === 'cyber_glitch'))
    ) {
      const spinDur = variant === 'holo_prism' ? 4200 : 8000;
      rotation.value = 0;
      rotation.value = withRepeat(
        withTiming(360, { duration: spinDur, easing: Easing.linear }),
        -1,
        false
      );
    }

    if (isCircle && !isMini && (variant === 'arcane_emerald' || variant === 'plasma_arc')) {
      counterRotation.value = 360;
      counterRotation.value = withRepeat(
        withTiming(0, { duration: 11000, easing: Easing.linear }),
        -1,
        false
      );
    }

    if (
      variant === 'osace_blue' ||
      variant === 'sakura_blossom' ||
      variant === 'arcane_emerald' ||
      variant === 'plasma_arc'
    ) {
      pulse.value = 0;
      pulse.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.ease) }),
          withTiming(0, { duration: 1300, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        false
      );
    }

    if (variant === 'sakura_blossom' || variant === 'arcane_emerald') {
      bob.value = 0;
      bob.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 1500, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        false
      );
    }

    if (variant === 'cyber_glitch') {
      glitch.value = 0;
      glitch.value = withRepeat(
        withSequence(
          withTiming(0, { duration: 2400 }),
          withTiming(1, { duration: 85 }),
          withTiming(-1, { duration: 85 }),
          withTiming(0.6, { duration: 75 }),
          withTiming(0, { duration: 90 })
        ),
        -1,
        false
      );
    }

    if (variant === 'pcb_copper') {
      led1.value = 1;
      led1.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 900 }),
          withTiming(0.22, { duration: 220 }),
          withTiming(1, { duration: 500 })
        ),
        -1,
        false
      );
      led2.value = 1;
      led2.value = withDelay(
        800,
        withRepeat(
          withSequence(
            withTiming(1, { duration: 900 }),
            withTiming(0.22, { duration: 220 }),
            withTiming(1, { duration: 500 })
          ),
          -1,
          false
        )
      );
    }

    return () => {
      cancelAnimation(rotation);
      cancelAnimation(counterRotation);
      cancelAnimation(pulse);
      cancelAnimation(bob);
      cancelAnimation(glitch);
      cancelAnimation(led1);
      cancelAnimation(led2);
    };
  }, [cfg, variant, isCircle, isMini, shouldAnimate]);

  const spinCWStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  const spinCCWStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${counterRotation.value}deg` }],
  }));

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: 0.64 + pulse.value * 0.36,
    transform: [{ scale: 0.985 + pulse.value * 0.035 }],
  }));

  const bobStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -bob.value * 3.2 },
      { rotate: `${-3 + bob.value * 6}deg` },
    ],
  }));

  const bobReverseStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -(1 - bob.value) * 3.2 },
      { rotate: `${3 - bob.value * 6}deg` },
    ],
  }));

  const glitchCyanStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -1.6 - glitch.value * 2.2 },
      { translateY: -1 + glitch.value * 1.1 },
    ],
  }));

  const glitchMagentaStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: 1.6 + glitch.value * 2.2 },
      { translateY: 1 - glitch.value * 1.1 },
    ],
  }));

  const led1Style = useAnimatedStyle(() => ({
    opacity: led1.value,
  }));

  const led2Style = useAnimatedStyle(() => ({
    opacity: led2.value,
  }));

  const resolvedUri = uri ? resolveAssetUrl(uri) : null;
  const iconDim = fallbackIconSize || Math.max(14, Math.round(size * 0.48));
  const initialFontSize = Math.max(13, Math.round(size * 0.42));

  const renderInner = () => {
    if (resolvedUri) {
      return (
        <Image
          source={{ uri: resolvedUri }}
          style={{
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: innerBg,
            ...(cfg
              ? {}
              : {
                  borderWidth: avatarBorderWidth,
                  borderColor: avatarBorderColor,
                }),
          }}
        />
      );
    }

    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: fallbackBg,
          justifyContent: 'center',
          alignItems: 'center',
          ...(cfg
            ? {}
            : {
                borderWidth: avatarBorderWidth || 1,
                borderColor:
                  avatarBorderColor !== 'transparent'
                    ? avatarBorderColor
                    : fallbackBorderColor,
              }),
        }}
      >
        {fallbackInitial ? (
          <Text
            style={{
              fontSize: initialFontSize,
              fontWeight: '800',
              color: fallbackColor,
            }}
            allowFontScaling={false}
          >
            {fallbackInitial}
          </Text>
        ) : (
          <Ionicons name={fallbackIcon} size={iconDim} color={fallbackColor} />
        )}
      </View>
    );
  };

  if (!cfg) {
    return (
      <View style={[{ width: size, height: size, position: 'relative' }, style]}>
        {renderInner()}
      </View>
    );
  }

  const holoShellSize = shellSize + 2;
  const holoShellRadius = isCircle ? holoShellSize / 2 : Math.round(holoShellSize * 0.31);
  const holoWheelSize = Math.ceil(holoShellSize * 1.56);

  const flDim = Math.max(14, Math.round(size * 0.34));
  const ptDim = Math.max(11, Math.round(size * 0.22));
  const gemDim = Math.max(12, Math.round(size * 0.28));

  return (
    <View
      style={[
        {
          width: wrapSize,
          height: wrapSize,
          justifyContent: 'center',
          alignItems: 'center',
          position: 'relative',
        },
        style,
      ]}
    >
      {/* 1. OSACE BLUE (Common) */}
      {variant === 'osace_blue' && (
        <Animated.View
          renderToHardwareTextureAndroid={shouldAnimate}
          shouldRasterizeIOS={shouldAnimate}
          style={[styles.centeredAbs, pulseStyle]}
          pointerEvents="none"
        >
          <NeonGlowShell
            shellSize={shellSize}
            shellRadius={shellRadius}
            isCircle={isCircle}
            color="#38BDF8"
            secondaryColor="#2563EB"
            strokeWidth={isMini ? 2.2 : 3}
            glowPad={isMini ? 6 : 9}
          />
        </Animated.View>
      )}

      {/* 2. CARBON WIRE (Common) */}
      {variant === 'carbon_wire' && (
        <>
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: shellSize + 3,
              height: shellSize + 3,
              borderRadius: isCircle ? (shellSize + 3) / 2 : Math.round((shellSize + 3) * 0.31),
              borderWidth: 1.5,
              borderColor: 'rgba(148, 163, 184, 0.78)',
            }}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: shellSize - 2,
              height: shellSize - 2,
              borderRadius: isCircle ? (shellSize - 2) / 2 : Math.round((shellSize - 2) * 0.31),
              borderWidth: 1,
              borderColor: 'rgba(226, 232, 240, 0.48)',
            }}
          />
        </>
      )}

      {/* 3. CHROMATIC GLITCH (Rare) */}
      {variant === 'cyber_glitch' && (
        <>
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                width: shellSize,
                height: shellSize,
                borderRadius: shellRadius,
                borderWidth: isMini ? 2 : 3,
                borderColor: '#00F0FF',
              },
              glitchCyanStyle,
            ]}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                width: shellSize,
                height: shellSize,
                borderRadius: shellRadius,
                borderWidth: isMini ? 2 : 3,
                borderColor: '#FF0055',
              },
              glitchMagentaStyle,
            ]}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: shellSize,
              height: shellSize,
              borderRadius: shellRadius,
              borderWidth: 1.5,
              borderColor: 'rgba(255, 255, 255, 0.86)',
            }}
          />
          {!isMini &&
            (isCircle ? (
              <Animated.View
                renderToHardwareTextureAndroid={shouldAnimate}
                shouldRasterizeIOS={shouldAnimate}
                style={[styles.centeredAbs, spinCWStyle]}
                pointerEvents="none"
              >
                <CyberEl15 size={wrapSize - 2} color="#00F0FF" opacity={0.68} />
              </Animated.View>
            ) : (
              <View style={styles.centeredAbs} pointerEvents="none">
                <CyberEl35 width={wrapSize} height={wrapSize} color="#00F0FF" opacity={0.8} />
              </View>
            ))}
        </>
      )}

      {/* 4. SAKURA SPIRIT (Epic) */}
      {variant === 'sakura_blossom' && (
        <>
          <Animated.View
            renderToHardwareTextureAndroid={shouldAnimate}
            shouldRasterizeIOS={shouldAnimate}
            style={[styles.centeredAbs, pulseStyle]}
            pointerEvents="none"
          >
            <NeonGlowShell
              shellSize={shellSize}
              shellRadius={shellRadius}
              isCircle={isCircle}
              color="#F472B6"
              secondaryColor="#FB7185"
              strokeWidth={isMini ? 2.4 : 3.2}
              glowPad={isMini ? 6 : 10}
            />
          </Animated.View>
          {showFrameBadge && (
            <>
              <Animated.View
                renderToHardwareTextureAndroid={shouldAnimate}
                shouldRasterizeIOS={shouldAnimate}
                pointerEvents="none"
                style={[
                  {
                    position: 'absolute',
                    top: isMini ? -1 : 0,
                    left: isMini ? -1 : 0,
                    zIndex: 8,
                  },
                  bobStyle,
                ]}
              >
                <FluentCherryBlossom size={flDim} />
              </Animated.View>
              <Animated.View
                renderToHardwareTextureAndroid={shouldAnimate}
                shouldRasterizeIOS={shouldAnimate}
                pointerEvents="none"
                style={[
                  {
                    position: 'absolute',
                    bottom: isMini ? -1 : 0,
                    right: isMini ? -1 : 0,
                    zIndex: 8,
                  },
                  bobReverseStyle,
                ]}
              >
                <FluentHibiscus size={Math.round(flDim * 0.92)} />
              </Animated.View>
              {!isMini && (
                <>
                  <Animated.View
                    renderToHardwareTextureAndroid={shouldAnimate}
                    shouldRasterizeIOS={shouldAnimate}
                    pointerEvents="none"
                    style={[
                      {
                        position: 'absolute',
                        top: 4,
                        right: 4,
                        zIndex: 8,
                      },
                      pulseStyle,
                    ]}
                  >
                    <View style={{ transform: [{ rotate: '25deg' }] }}>
                      <SrCherryPetal size={ptDim} color="#FBCFE8" />
                    </View>
                  </Animated.View>
                  <Animated.View
                    renderToHardwareTextureAndroid={shouldAnimate}
                    shouldRasterizeIOS={shouldAnimate}
                    pointerEvents="none"
                    style={[
                      {
                        position: 'absolute',
                        bottom: 5,
                        left: 4,
                        zIndex: 8,
                      },
                      pulseStyle,
                    ]}
                  >
                    <View style={{ transform: [{ rotate: '-35deg' }] }}>
                      <SrCherryPetal size={ptDim} color="#F9A8D4" />
                    </View>
                  </Animated.View>
                </>
              )}
            </>
          )}
        </>
      )}

      {/* 5. EMERALD MATRIX (Epic) — 1-to-1 CyberEl43/39 (squircle) & CyberEl13/30 (circle) + Top Gem */}
      {variant === 'arcane_emerald' && (
        <>
          <Animated.View
            renderToHardwareTextureAndroid={shouldAnimate}
            shouldRasterizeIOS={shouldAnimate}
            style={[styles.centeredAbs, pulseStyle]}
            pointerEvents="none"
          >
            <NeonGlowShell
              shellSize={shellSize}
              shellRadius={shellRadius}
              isCircle={isCircle}
              color={isCircle ? '#34D399' : '#10B981'}
              secondaryColor="#059669"
              strokeWidth={isMini ? 2.2 : 3}
              glowPad={isMini ? 6 : 10}
            />
          </Animated.View>
          {isCircle ? (
            <>
              <Animated.View
                renderToHardwareTextureAndroid={shouldAnimate}
                shouldRasterizeIOS={shouldAnimate}
                style={[styles.centeredAbs, spinCWStyle]}
                pointerEvents="none"
              >
                <CyberEl13 size={wrapSize} color="#34D399" opacity={0.95} />
              </Animated.View>
              {!isMini && (
                <Animated.View
                  renderToHardwareTextureAndroid={shouldAnimate}
                  shouldRasterizeIOS={shouldAnimate}
                  style={[styles.centeredAbs, spinCCWStyle]}
                  pointerEvents="none"
                >
                  <CyberEl30 size={wrapSize - 10} color="#6EE7B7" opacity={0.72} />
                </Animated.View>
              )}
            </>
          ) : (
            <>
              <View
                renderToHardwareTextureAndroid={shouldAnimate}
                shouldRasterizeIOS={shouldAnimate}
                style={styles.centeredAbs}
                pointerEvents="none"
              >
                <CyberEl43 width={wrapSize} height={wrapSize} color="#34D399" opacity={0.95} />
              </View>
              {!isMini && (
                <Animated.View
                  renderToHardwareTextureAndroid={shouldAnimate}
                  shouldRasterizeIOS={shouldAnimate}
                  style={[styles.centeredAbs, pulseStyle]}
                  pointerEvents="none"
                >
                  <CyberEl39 width={wrapSize - 6} height={wrapSize - 6} color="#6EE7B7" opacity={0.68} />
                </Animated.View>
              )}
            </>
          )}
          {showFrameBadge && (
            <Animated.View
              renderToHardwareTextureAndroid={shouldAnimate}
              shouldRasterizeIOS={shouldAnimate}
              pointerEvents="none"
              style={[
                {
                  position: 'absolute',
                  top: isMini ? -3 : -6,
                  zIndex: 8,
                },
                bobStyle,
              ]}
            >
              <FluentGemStone size={gemDim} />
            </Animated.View>
          )}
        </>
      )}

      {/* 6. PCB COPPER GOLD (Epic) — Exact 120x120 PCB Soldermask, Gold Bus, Vias & Blinking SMD LEDs */}
      {variant === 'pcb_copper' && (
        <>
          <View style={styles.centeredAbs} pointerEvents="none">
            <NeonGlowShell
              shellSize={shellSize + 2}
              shellRadius={isCircle ? (shellSize + 2) / 2 : Math.round((shellSize + 2) * 0.31)}
              isCircle={isCircle}
              color="#F59E0B"
              secondaryColor="#10B981"
              strokeWidth={2}
              glowPad={isMini ? 6 : 10}
            />
          </View>
          <PcbCopperOverlay
            size={Math.round(size * (isMini ? 1.2 : 1.24))}
            isCircle={isCircle}
            led1Style={led1Style}
            led2Style={led2Style}
          />
        </>
      )}

      {/* 7. PLASMA ARC (Legendary) — 1-to-1 CyberEl25/35 (squircle) & CyberEl15/2 (circle) */}
      {variant === 'plasma_arc' && (
        <>
          <Animated.View
            renderToHardwareTextureAndroid={shouldAnimate}
            shouldRasterizeIOS={shouldAnimate}
            style={[styles.centeredAbs, pulseStyle]}
            pointerEvents="none"
          >
            <NeonGlowShell
              shellSize={shellSize + 2}
              shellRadius={isCircle ? (shellSize + 2) / 2 : Math.round((shellSize + 2) * 0.31)}
              isCircle={isCircle}
              color="#38BDF8"
              secondaryColor="#818CF8"
              strokeWidth={isMini ? 2.2 : 3}
              glowPad={isMini ? 7 : 11}
            />
          </Animated.View>
          {isCircle ? (
            <>
              <Animated.View
                renderToHardwareTextureAndroid={shouldAnimate}
                shouldRasterizeIOS={shouldAnimate}
                style={[styles.centeredAbs, spinCWStyle]}
                pointerEvents="none"
              >
                <CyberEl15 size={wrapSize} color="#22D3EE" opacity={0.94} />
              </Animated.View>
              {!isMini && (
                <Animated.View
                  renderToHardwareTextureAndroid={shouldAnimate}
                  shouldRasterizeIOS={shouldAnimate}
                  style={[styles.centeredAbs, spinCCWStyle]}
                  pointerEvents="none"
                >
                  <CyberEl2 size={wrapSize - 8} color="#818CF8" opacity={0.86} />
                </Animated.View>
              )}
            </>
          ) : (
            <>
              <View
                renderToHardwareTextureAndroid={shouldAnimate}
                shouldRasterizeIOS={shouldAnimate}
                style={styles.centeredAbs}
                pointerEvents="none"
              >
                <CyberEl25 width={wrapSize + 2} height={wrapSize + 2} color="#22D3EE" opacity={0.94} />
              </View>
              {!isMini && (
                <Animated.View
                  renderToHardwareTextureAndroid={shouldAnimate}
                  shouldRasterizeIOS={shouldAnimate}
                  style={[styles.centeredAbs, pulseStyle]}
                  pointerEvents="none"
                >
                  <CyberEl35 width={wrapSize - 4} height={wrapSize - 4} color="#818CF8" opacity={0.82} />
                </Animated.View>
              )}
            </>
          )}
        </>
      )}

      {/* 8. HOLO PRISM (Legendary) — Single GPU-Cached 360° Spinning Conic Rainbow Ring + Dual Glow */}
      {variant === 'holo_prism' && (
        <>
          <View
            renderToHardwareTextureAndroid={shouldAnimate}
            shouldRasterizeIOS={shouldAnimate}
            style={styles.centeredAbs}
            pointerEvents="none"
          >
            <NeonGlowShell
              shellSize={holoShellSize + 2}
              shellRadius={isCircle ? (holoShellSize + 2) / 2 : Math.round((holoShellSize + 2) * 0.31)}
              isCircle={isCircle}
              color="#A855F7"
              secondaryColor="#22D3EE"
              strokeWidth={isMini ? 2 : 3}
              glowPad={isMini ? 7 : 12}
            />
          </View>
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: holoShellSize,
              height: holoShellSize,
              borderRadius: holoShellRadius,
              overflow: 'hidden',
              justifyContent: 'center',
              alignItems: 'center',
              zIndex: 3,
            }}
          >
            <Animated.View
              renderToHardwareTextureAndroid={shouldAnimate}
              shouldRasterizeIOS={shouldAnimate}
              style={[
                {
                  width: holoWheelSize,
                  height: holoWheelSize,
                  justifyContent: 'center',
                  alignItems: 'center',
                },
                spinCWStyle,
              ]}
            >
              <ConicRainbowWheel size={holoWheelSize} />
            </Animated.View>
          </View>
        </>
      )}

      {/* Avatar Core sitting cleanly at zIndex 4 */}
      <View
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          overflow: 'hidden',
          backgroundColor: innerBg,
          zIndex: 4,
        }}
      >
        {renderInner()}
      </View>
    </View>
  );
});

/**
 * Zero-Reanimated-hook fast path for unframed avatars (most list/comment/feed rows).
 * Only mounts FramedAvatarWithFrame (and its Reanimated worklets) when a frame is equipped.
 */
function FramedAvatar({
  uri = null,
  size = 44,
  borderRadius,
  frame = null,
  fallbackIcon = 'person',
  fallbackIconSize,
  fallbackInitial = null,
  fallbackColor = '#38BDF8',
  fallbackBg = 'rgba(56, 189, 248, 0.16)',
  fallbackBorderColor = 'rgba(56, 189, 248, 0.35)',
  avatarBorderWidth = 0,
  avatarBorderColor = 'transparent',
  innerBg = '#0F172A',
  animated = true,
  showFrameBadge = true,
  style,
}) {
  const resolvedFrame = useMemo(() => resolveCosmeticObject(frame), [frame]);
  const cfg = resolvedFrame?.style_config || null;
  const radius = borderRadius !== undefined ? borderRadius : size / 2;

  if (!cfg) {
    const resolvedUri = uri ? resolveAssetUrl(uri) : null;
    const iconDim = fallbackIconSize || Math.max(14, Math.round(size * 0.48));
    const initialFontSize = Math.max(13, Math.round(size * 0.42));

    return (
      <View style={[{ width: size, height: size, position: 'relative' }, style]}>
        {resolvedUri ? (
          <Image
            source={{ uri: resolvedUri }}
            style={{
              width: size,
              height: size,
              borderRadius: radius,
              backgroundColor: innerBg,
              borderWidth: avatarBorderWidth,
              borderColor: avatarBorderColor,
            }}
          />
        ) : (
          <View
            style={{
              width: size,
              height: size,
              borderRadius: radius,
              backgroundColor: fallbackBg,
              justifyContent: 'center',
              alignItems: 'center',
              borderWidth: avatarBorderWidth || 1,
              borderColor:
                avatarBorderColor !== 'transparent'
                  ? avatarBorderColor
                  : fallbackBorderColor,
            }}
          >
            {fallbackInitial ? (
              <Text
                style={{
                  fontSize: initialFontSize,
                  fontWeight: '800',
                  color: fallbackColor,
                }}
                allowFontScaling={false}
              >
                {fallbackInitial}
              </Text>
            ) : (
              <Ionicons name={fallbackIcon} size={iconDim} color={fallbackColor} />
            )}
          </View>
        )}
      </View>
    );
  }

  return (
    <FramedAvatarWithFrame
      uri={uri}
      size={size}
      radius={radius}
      cfg={cfg}
      fallbackIcon={fallbackIcon}
      fallbackIconSize={fallbackIconSize}
      fallbackInitial={fallbackInitial}
      fallbackColor={fallbackColor}
      fallbackBg={fallbackBg}
      fallbackBorderColor={fallbackBorderColor}
      avatarBorderWidth={avatarBorderWidth}
      avatarBorderColor={avatarBorderColor}
      innerBg={innerBg}
      animated={animated}
      showFrameBadge={showFrameBadge}
      style={style}
    />
  );
}

export default React.memo(FramedAvatar);

const styles = StyleSheet.create({
  centeredAbs: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
});
