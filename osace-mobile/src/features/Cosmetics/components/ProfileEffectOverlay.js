// src/features/Cosmetics/components/ProfileEffectOverlay.js
import React, { useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withDelay,
  cancelAnimation,
  Easing,
} from 'react-native-reanimated';
import { resolveCosmeticObject } from '../cosmeticPresets';
import { FluentCherryBlossom, SrCherryPetal, SrSnowflake } from '../cosmeticVectors';

const MONO_FONT = Platform.OS === 'ios' ? 'Menlo' : 'monospace';
const MATRIX_GLYPHS = ['0', '1', 'O', 'S', 'A', 'C', 'E', '{', '}', '/', '0', '1'];
const OSACE_WORD = ['O', 'S', 'A', 'C', 'E'];

// ─── 1. SAKURA DRIFT (Petals + every 4th is full Cherry Blossom) ────────────
function SakuraDriftParticle({ idx, compact, animated, containerWidth, containerHeight }) {
  const prog = useSharedValue(0);
  const leftPct = 4 + ((idx * 23 + (idx % 3) * 9) % 90);
  const delay = Math.round((idx * 410) % 3200);
  const dur = Math.round(3000 + ((idx * 370) % 2100));
  const sz = compact ? 12 + (idx % 3) * 3 : 15 + (idx % 4) * 3;
  const isFlower = idx % 4 === 0;

  useEffect(() => {
    if (!animated) {
      cancelAnimation(prog);
      return undefined;
    }
    prog.value = 0;
    prog.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: dur, easing: Easing.linear }), -1, false)
    );
    return () => cancelAnimation(prog);
  }, [animated, delay, dur]);

  const animStyle = useAnimatedStyle(() => {
    const p = prog.value;
    const opacity = p < 0.15 ? p / 0.15 : p > 0.85 ? (1 - p) / 0.15 : 0.92;
    const tx = Math.sin(p * Math.PI) * 18 - 6;
    return {
      opacity,
      transform: [
        { translateY: -22 + p * (containerHeight + 40) },
        { translateX: tx },
        { rotate: `${Math.round(p * 290)}deg` },
        { scale: 0.85 + Math.sin(p * Math.PI) * 0.15 },
      ],
    };
  }, [containerHeight]);

  if (!animated) {
    const topPct = 12 + ((idx * 37) % 72);
    return (
      <View
        style={{
          position: 'absolute',
          left: (leftPct / 100) * containerWidth,
          top: (topPct / 100) * containerHeight,
          opacity: 0.88,
          transform: [{ rotate: `${(idx * 47) % 360}deg` }],
        }}
      >
        {isFlower ? (
          <FluentCherryBlossom size={sz} />
        ) : (
          <SrCherryPetal size={sz} color="#F9A8D4" />
        )}
      </View>
    );
  }

  return (
    <Animated.View
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
      style={[
        { position: 'absolute', left: (leftPct / 100) * containerWidth, top: 0 },
        animStyle,
      ]}
    >
      {isFlower ? (
        <FluentCherryBlossom size={sz} />
      ) : (
        <SrCherryPetal size={sz} color="#F9A8D4" />
      )}
    </Animated.View>
  );
}

// ─── 2. ARCTIC SNOWFALL (Mix of Crisp Snowflakes + Ice Bokeh Orbs) ──────────
function ArcticSnowParticle({ idx, compact, animated, containerWidth, containerHeight }) {
  const prog = useSharedValue(0);
  const leftPct = 4 + ((idx * 21 + (idx % 4) * 7) % 90);
  const delay = Math.round((idx * 440) % 3500);
  const dur = Math.round(3400 + ((idx * 420) % 2500));
  const isFlake = idx % 2 === 0;
  const sz = isFlake
    ? compact
      ? 11 + (idx % 3) * 3
      : 13 + (idx % 3) * 4
    : 4 + (idx % 3) * 2;

  useEffect(() => {
    if (!animated) {
      cancelAnimation(prog);
      return undefined;
    }
    prog.value = 0;
    prog.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: dur, easing: Easing.linear }), -1, false)
    );
    return () => cancelAnimation(prog);
  }, [animated, delay, dur]);

  const animStyle = useAnimatedStyle(() => {
    const p = prog.value;
    const opacity = p < 0.15 ? p / 0.15 : p > 0.85 ? (1 - p) / 0.15 : 0.86;
    const tx = Math.sin(p * Math.PI) * 14 - 5;
    return {
      opacity,
      transform: [
        { translateY: -20 + p * (containerHeight + 36) },
        { translateX: tx },
        { rotate: `${Math.round(p * 240)}deg` },
      ],
    };
  }, [containerHeight]);

  if (!animated) {
    const topPct = 10 + ((idx * 41) % 76);
    return (
      <View
        style={{
          position: 'absolute',
          left: (leftPct / 100) * containerWidth,
          top: (topPct / 100) * containerHeight,
          opacity: 0.85,
        }}
      >
        {isFlake ? (
          <SrSnowflake size={sz} color="#E0F2FE" />
        ) : (
          <View
            style={{
              width: sz,
              height: sz,
              borderRadius: sz / 2,
              backgroundColor: 'rgba(224, 242, 254, 0.85)',
            }}
          />
        )}
      </View>
    );
  }

  return (
    <Animated.View
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
      style={[
        { position: 'absolute', left: (leftPct / 100) * containerWidth, top: 0 },
        animStyle,
      ]}
    >
      {isFlake ? (
        <SrSnowflake size={sz} color="#E0F2FE" />
      ) : (
        <View
          style={{
            width: sz,
            height: sz,
            borderRadius: sz / 2,
            backgroundColor: 'rgba(224, 242, 254, 0.85)',
          }}
        />
      )}
    </Animated.View>
  );
}

// ─── 3. NEON RAIN (Diagonal Cyan/Violet Streaks + Expanding Bottom Ripples) ─
function CyberRainStreak({ idx, compact, animated, containerWidth, containerHeight }) {
  const prog = useSharedValue(0);
  const leftPct = 5 + ((idx * 19 + (idx % 3) * 11) % 92);
  const delay = Math.round((idx * 230) % 1900);
  const dur = Math.round(1100 + ((idx * 190) % 900));
  const len = compact ? 16 + (idx % 3) * 6 : 22 + (idx % 4) * 8;
  const col = idx % 3 === 0 ? '#C084FC' : '#22D3EE';

  useEffect(() => {
    if (!animated) {
      cancelAnimation(prog);
      return undefined;
    }
    prog.value = 0;
    prog.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: dur, easing: Easing.linear }), -1, false)
    );
    return () => cancelAnimation(prog);
  }, [animated, delay, dur]);

  const animStyle = useAnimatedStyle(() => {
    const p = prog.value;
    const opacity = p < 0.12 ? p / 0.12 : p > 0.85 ? (1 - p) / 0.15 : 0.8;
    return {
      opacity,
      transform: [
        { translateY: -40 + p * (containerHeight + 56) },
        { translateX: 20 - p * 54 },
        { rotate: '14deg' },
      ],
    };
  }, [containerHeight]);

  if (!animated) {
    const topPct = 8 + ((idx * 33) % 72);
    return (
      <View
        style={{
          position: 'absolute',
          left: (leftPct / 100) * containerWidth,
          top: (topPct / 100) * containerHeight,
          width: 1.8,
          height: len,
          borderRadius: 2,
          backgroundColor: col,
          opacity: 0.78,
          transform: [{ rotate: '14deg' }],
        }}
      />
    );
  }

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: (leftPct / 100) * containerWidth,
          top: 0,
          width: 1.8,
          height: len,
          borderRadius: 2,
          backgroundColor: col,
        },
        animStyle,
      ]}
    />
  );
}

function RainRipple({ idx, animated, containerWidth }) {
  const prog = useSharedValue(0);
  const rx = 14 + idx * 18;
  const delay = idx * 550;

  useEffect(() => {
    if (!animated) {
      cancelAnimation(prog);
      return undefined;
    }
    prog.value = 0;
    prog.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1, false)
    );
    return () => cancelAnimation(prog);
  }, [animated, delay]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: (1 - prog.value) * 0.78,
    transform: [{ scale: 0.25 + prog.value * 1.45 }],
  }));

  if (!animated) {
    return (
      <View
        style={{
          position: 'absolute',
          left: (rx / 100) * containerWidth,
          bottom: 8,
          width: 18,
          height: 6,
          borderRadius: 9,
          borderWidth: 1,
          borderColor: 'rgba(34, 211, 238, 0.55)',
        }}
      />
    );
  }

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: (rx / 100) * containerWidth,
          bottom: 8,
          width: 18,
          height: 6,
          borderRadius: 9,
          borderWidth: 1,
          borderColor: 'rgba(34, 211, 238, 0.7)',
        },
        animStyle,
      ]}
    />
  );
}

// ─── 4. MATRIX CODE RAIN (Single-Char Vertical O-S-A-C-E + 0/1 Streams) ─────
function MatrixColumn({ idx, totalCols, compact, animated, containerWidth, containerHeight }) {
  const prog = useSharedValue(0);
  const leftPct = 3 + idx * (94 / totalCols);
  const delay = Math.round((idx * 390) % 2600);
  const dur = Math.round(2100 + ((idx * 310) % 1900));
  const rows = compact ? 5 : 7;

  const stream = useMemo(() => {
    if (idx % 3 === 1) {
      return Array.from({ length: rows }, (_, j) =>
        j < OSACE_WORD.length ? OSACE_WORD[j] : MATRIX_GLYPHS[(idx + j) % 2]
      );
    }
    return Array.from({ length: rows }, (_, j) => MATRIX_GLYPHS[(idx + j * 3) % MATRIX_GLYPHS.length]);
  }, [idx, rows]);

  useEffect(() => {
    if (!animated) {
      cancelAnimation(prog);
      return undefined;
    }
    prog.value = 0;
    prog.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: dur, easing: Easing.linear }), -1, false)
    );
    return () => cancelAnimation(prog);
  }, [animated, delay, dur]);

  const animStyle = useAnimatedStyle(() => {
    const p = prog.value;
    const opacity = p < 0.14 ? p / 0.14 : p > 0.84 ? (1 - p) / 0.16 : 0.92;
    const colH = rows * (compact ? 11 : 14);
    return {
      opacity,
      transform: [{ translateY: -colH + p * (containerHeight + colH + 24) }],
    };
  }, [containerHeight, rows, compact]);

  const renderGlyphs = () =>
    stream.map((ch, r) => {
      const isHead = r === stream.length - 1;
      const op = isHead ? 0.98 : 0.2 + (r / stream.length) * 0.58;
      return (
        <Text
          key={r}
          allowFontScaling={false}
          style={{
            fontFamily: MONO_FONT,
            fontSize: compact ? 10 : 12,
            lineHeight: compact ? 11.5 : 13.8,
            fontWeight: isHead ? '900' : '700',
            color: isHead ? '#A7F3D0' : '#10B981',
            opacity: op,
          }}
        >
          {ch}
        </Text>
      );
    });

  if (!animated) {
    const topPct = 6 + ((idx * 29) % 44);
    return (
      <View
        style={{
          position: 'absolute',
          left: (leftPct / 100) * containerWidth,
          top: (topPct / 100) * containerHeight,
          alignItems: 'center',
        }}
      >
        {renderGlyphs()}
      </View>
    );
  }

  return (
    <Animated.View
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
      style={[
        {
          position: 'absolute',
          left: (leftPct / 100) * containerWidth,
          top: 0,
          alignItems: 'center',
        },
        animStyle,
      ]}
    >
      {renderGlyphs()}
    </Animated.View>
  );
}

// ─── 5. OSCILLOSCOPE PULSE (100% GPU-Cached UI-Thread Dual-Channel Scope) ───
function OscilloscopeOverlay({ width, height, compact, animated }) {
  const w = Math.max(100, width);
  const h = Math.max(80, height);
  const periodPx = Math.max(96, Math.round(w * 0.4));
  const waveW = w + periodPx;

  const shift1 = useSharedValue(0);
  const shift2 = useSharedValue(0);
  const scanX = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(shift1);
    cancelAnimation(shift2);
    cancelAnimation(scanX);
    if (!animated) {
      shift1.value = 0;
      shift2.value = 0;
      scanX.value = w * 0.4;
      return undefined;
    }
    shift1.value = 0;
    shift1.value = withRepeat(withTiming(-periodPx, { duration: 2400, easing: Easing.linear }), -1, false);
    shift2.value = 0;
    shift2.value = withRepeat(withTiming(-periodPx, { duration: 3400, easing: Easing.linear }), -1, false);
    scanX.value = 0;
    scanX.value = withRepeat(withTiming(w, { duration: 3800, easing: Easing.linear }), -1, false);
    return () => {
      cancelAnimation(shift1);
      cancelAnimation(shift2);
      cancelAnimation(scanX);
    };
  }, [animated, periodPx, w]);

  const s1Style = useAnimatedStyle(() => ({ transform: [{ translateX: shift1.value }] }));
  const s2Style = useAnimatedStyle(() => ({ transform: [{ translateX: shift2.value }] }));
  const baseY1 = compact ? h * 0.36 : h * 0.72;
  const baseY2 = compact ? h * 0.68 : h * 0.84;
  // Tight vertical bands for GPU textures (~88% less VRAM & pixel overdraw vs full-height textures)
  const stripH1 = 36;
  const stripH2 = 42;
  const stripTop1 = Math.round(baseY1 - stripH1 / 2);
  const stripTop2 = Math.round(baseY2 - stripH2 / 2);
  const centerY2 = stripTop2 + stripH2 / 2;

  const dotStyle = useAnimatedStyle(() => {
    const x = scanX.value;
    // Account for horizontal wave scroll (shift2) + exact strip center & amplitude (12)
    const svgX = x - shift2.value;
    const y = centerY2 + Math.sin((svgX / periodPx) * Math.PI * 4) * 12;
    return { transform: [{ translateX: x - 5 }, { translateY: y - 5 }] };
  }, [centerY2, periodPx]);

  const { ch1, ch2 } = useMemo(() => {
    const localY1 = stripH1 / 2;
    const localY2 = stripH2 / 2;
    const amp1 = 10;
    const amp2 = 12;
    let p1 = '';
    let p2 = '';
    const cycles = Math.ceil(waveW / periodPx) + 1;
    const step = periodPx / 2;
    for (let i = 0; i < cycles * 2; i++) {
      const x0 = i * step;
      const xMid = x0 + step * 0.42;
      const xEnd = x0 + step;
      const hi = localY1 - amp1;
      const lo = localY1 + amp1 * 0.5;
      p1 += `${i === 0 ? `M 0 ${lo.toFixed(1)}` : ''} L ${x0.toFixed(1)} ${hi.toFixed(1)} L ${xMid.toFixed(1)} ${hi.toFixed(1)} L ${xMid.toFixed(1)} ${lo.toFixed(1)} L ${xEnd.toFixed(1)} ${lo.toFixed(1)}`;
    }
    const pts = 56;
    for (let i = 0; i <= pts; i++) {
      const x = (i / pts) * waveW;
      const y = localY2 + Math.sin((x / periodPx) * Math.PI * 4) * amp2;
      p2 += i === 0 ? `M 0 ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return { ch1: p1, ch2: p2 };
  }, [waveW, periodPx]);

  return (
    <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
      <Animated.View
        renderToHardwareTextureAndroid={animated}
        shouldRasterizeIOS={animated}
        style={[{ position: 'absolute', left: 0, top: stripTop1, width: waveW, height: stripH1 }, s1Style]}
      >
        <Svg width={waveW} height={stripH1}>
          <Path d={ch1} stroke="#22D3EE" strokeOpacity="0.22" strokeWidth="5" fill="none" />
          <Path d={ch1} stroke="#22D3EE" strokeOpacity="0.82" strokeWidth="1.7" fill="none" />
        </Svg>
      </Animated.View>
      <Animated.View
        renderToHardwareTextureAndroid={animated}
        shouldRasterizeIOS={animated}
        style={[{ position: 'absolute', left: 0, top: stripTop2, width: waveW, height: stripH2 }, s2Style]}
      >
        <Svg width={waveW} height={stripH2}>
          <Path d={ch2} stroke="#10B981" strokeOpacity="0.22" strokeWidth="5.5" fill="none" />
          <Path d={ch2} stroke="#34D399" strokeOpacity="0.88" strokeWidth="1.9" fill="none" />
        </Svg>
      </Animated.View>
      <Animated.View
        style={[
          {
            position: 'absolute',
            top: 0,
            left: 0,
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: 'rgba(52, 211, 153, 0.3)',
            justifyContent: 'center',
            alignItems: 'center',
          },
          dotStyle,
        ]}
      >
        <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#A7F3D0' }} />
      </Animated.View>
    </View>
  );
}

function ProfileEffectOverlay({
  effect = null,
  width = 360,
  height = 290,
  compact = false,
  animated = true,
}) {
  const resolved = useMemo(() => resolveCosmeticObject(effect), [effect]);
  const cfg = resolved?.style_config || null;
  const rawType = cfg?.particleType || null;
  const particleType =
    rawType === 'petals' ? 'sakura_drift' : rawType === 'rain' ? 'cyber_rain' : rawType;

  if (!particleType) return null;

  const petalCount = compact ? 7 : 11;
  const matrixCols = compact ? 7 : 10;
  const rainDrops = compact ? 9 : 14;
  const ripples = compact ? 3 : 4;

  return (
    <View style={[StyleSheet.absoluteFillObject, styles.overlay]} pointerEvents="none">
      {particleType === 'oscilloscope' ? (
        <OscilloscopeOverlay width={width} height={height} compact={compact} animated={animated} />
      ) : particleType === 'sakura_drift' ? (
        Array.from({ length: petalCount }).map((_, idx) => (
          <SakuraDriftParticle
            key={`sk-${idx}`}
            idx={idx}
            compact={compact}
            animated={animated}
            containerWidth={width}
            containerHeight={height}
          />
        ))
      ) : particleType === 'arctic_snow' ? (
        Array.from({ length: petalCount }).map((_, idx) => (
          <ArcticSnowParticle
            key={`sn-${idx}`}
            idx={idx}
            compact={compact}
            animated={animated}
            containerWidth={width}
            containerHeight={height}
          />
        ))
      ) : particleType === 'matrix_rain' ? (
        Array.from({ length: matrixCols }).map((_, idx) => (
          <MatrixColumn
            key={`mx-${idx}`}
            idx={idx}
            totalCols={matrixCols}
            compact={compact}
            animated={animated}
            containerWidth={width}
            containerHeight={height}
          />
        ))
      ) : particleType === 'cyber_rain' ? (
        <>
          {Array.from({ length: rainDrops }).map((_, idx) => (
            <CyberRainStreak
              key={`cr-${idx}`}
              idx={idx}
              compact={compact}
              animated={animated}
              containerWidth={width}
              containerHeight={height}
            />
          ))}
          {Array.from({ length: ripples }).map((_, idx) => (
            <RainRipple key={`rp-${idx}`} idx={idx} animated={animated} containerWidth={width} />
          ))}
        </>
      ) : null}
    </View>
  );
}

export default React.memo(ProfileEffectOverlay);

const styles = StyleSheet.create({
  overlay: {
    overflow: 'hidden',
  },
});
