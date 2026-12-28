// src/features/Cosmetics/components/ProfileBackgroundLayer.js
import React, { useEffect, useId, useMemo, useState, useCallback } from 'react';
import { View, Text, StyleSheet, Image, Platform } from 'react-native';
import Svg, {
  Defs,
  LinearGradient,
  RadialGradient,
  Pattern,
  Stop,
  Rect,
  Circle,
  Ellipse,
  Line,
  Path,
  G,
  Text as SvgText,
} from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  useAnimatedReaction,
  withTiming,
  withRepeat,
  withSequence,
  withDelay,
  Easing,
  cancelAnimation,
  runOnJS,
} from 'react-native-reanimated';
import { resolveBackgroundCosmetic, resolveAssetUrl } from '../cosmeticPresets';
import api from '../../../services/api';

let dvdCornerSecretClaimed = false;

const OSACE_LOGO = require('../../../assets/osace.png');
const MONO_FONT = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

const DVD_HALO_COLORS = ['#38BDF8', '#10B981', '#F472B6', '#FBBF24', '#A855F7', '#22D3EE'];
// 4 continuous quarters that hit ALL 4 corners in sequence and wrap seamlessly at t=1->0 (zero JS / zero lag!)
const DVD_FULL_SX = [0, 1, 1, 0];
const DVD_FULL_SY = [0, 0, 1, 1];
const DVD_FULL_NX = [3, 2, 3, 2];
const DVD_FULL_NY = [2, 3, 2, 3];
const DVD_FULL_CB = [0, 5, 4, 3];

const DVD_COMPACT_SX = [0, 0, 1, 1];
const DVD_COMPACT_SY = [0, 1, 1, 0];
const DVD_COMPACT_NX = [2, 1, 2, 1];
const DVD_COMPACT_NY = [1, 2, 1, 2];
const DVD_COMPACT_CB = [0, 3, 0, 3];

function foldAxisWorklet(u, maxVal) {
  'worklet';
  if (maxVal <= 0) return 0;
  const period = maxVal * 2;
  const m = ((u % period) + period) % period;
  return m <= maxVal ? m : period - m;
}

/**
 * Maps a point from the 640×360 viewBox into actual container pixels
 * matching preserveAspectRatio="xMidYMid slice".
 */
function mapSliceCoords(pts, width, height) {
  const scale = Math.max(width / 640, height / 360);
  const ox = (width - 640 * scale) / 2;
  const oy = (height - 360 * scale) / 2;
  const mapped = pts.map(([vx, vy]) => [ox + vx * scale, oy + vy * scale]);
  const segLens = [];
  let total = 0;
  for (let i = 0; i < mapped.length - 1; i++) {
    const dx = mapped[i + 1][0] - mapped[i][0];
    const dy = mapped[i + 1][1] - mapped[i][1];
    const len = Math.hypot(dx, dy);
    segLens.push(len);
    total += len;
  }
  return { mapped, segLens, total: total || 1 };
}

/**
 * Pure UI-thread Reanimated glowing signal packet traveling along an exact
 * multi-segment PCB / circuit trace at 60 FPS with ZERO JS thread / ZERO SVG redraws.
 */
const TracePulsePacket = React.memo(
  ({ waypoints, width, height, color, duration = 3400, delay = 0, animated = true }) => {
    const prog = useSharedValue(0.35);

    const pathData = useMemo(
      () => mapSliceCoords(waypoints, width, height),
      [waypoints, width, height]
    );

    useEffect(() => {
      cancelAnimation(prog);
      if (!animated) {
        prog.value = 0.45;
        return undefined;
      }
      prog.value = 0;
      prog.value = withDelay(
        delay,
        withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false)
      );
      return () => cancelAnimation(prog);
    }, [animated, duration, delay]);

    const xs = useMemo(() => pathData.mapped.map((p) => p[0]), [pathData]);
    const ys = useMemo(() => pathData.mapped.map((p) => p[1]), [pathData]);
    const cumT = useMemo(() => {
      const out = [0];
      let acc = 0;
      for (let i = 0; i < pathData.segLens.length; i++) {
        acc += pathData.segLens[i];
        out.push(acc / pathData.total);
      }
      return out;
    }, [pathData]);

    const animStyle = useAnimatedStyle(() => {
      const p = prog.value;
      const n = cumT.length - 1;
      let idx = 0;
      for (let i = 0; i < n; i++) {
        if (p >= cumT[i]) idx = i;
      }
      const t0 = cumT[idx];
      const t1 = cumT[idx + 1] || 1;
      const local = t1 > t0 ? (p - t0) / (t1 - t0) : 0;
      const x = xs[idx] + (xs[idx + 1] - xs[idx]) * local;
      const y = ys[idx] + (ys[idx + 1] - ys[idx]) * local;
      const fade = p < 0.08 ? p / 0.08 : p > 0.9 ? (1 - p) / 0.1 : 1;

      return {
        opacity: fade * 0.95,
        transform: [{ translateX: x - 6 }, { translateY: y - 6 }],
      };
    }, [xs, ys, cumT]);

    if (!animated) {
      const midIdx = Math.min(xs.length - 1, Math.floor(xs.length / 2));
      return (
        <View
          pointerEvents="none"
          style={[
            styles.pulseDotOuter,
            {
              backgroundColor: `${color}44`,
              left: xs[midIdx] - 6,
              top: ys[midIdx] - 6,
            },
          ]}
        >
          <View style={[styles.pulseDotCore, { backgroundColor: color }]} />
        </View>
      );
    }

    return (
      <Animated.View
        pointerEvents="none"
        style={[
          styles.pulseDotOuter,
          { backgroundColor: `${color}44` },
          animStyle,
        ]}
      >
        <View style={[styles.pulseDotCore, { backgroundColor: color }]} />
      </Animated.View>
    );
  }
);

const BlinkingSmdLed = React.memo(({ vx, vy, width, height, color, delay = 0, animated = true }) => {
  const op = useSharedValue(1);

  useEffect(() => {
    cancelAnimation(op);
    if (!animated) {
      op.value = 1;
      return undefined;
    }
    op.value = 1;
    op.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(0.28, { duration: 700, easing: Easing.inOut(Easing.sin) }),
          withTiming(1, { duration: 700, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        false
      )
    );
    return () => cancelAnimation(op);
  }, [animated, delay]);

  const animStyle = useAnimatedStyle(() => ({ opacity: op.value }));

  const scale = Math.max(width / 640, height / 360);
  const ox = (width - 640 * scale) / 2;
  const oy = (height - 360 * scale) / 2;
  const left = ox + vx * scale;
  const top = oy + vy * scale;
  const w = Math.max(5, 10 * scale);
  const h = Math.max(3, 6 * scale);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left,
          top,
          width: w,
          height: h,
          borderRadius: 1.5,
          backgroundColor: color,
        },
        animStyle,
      ]}
    />
  );
});

// ─── 1. O.S.A.C.E. DVD BOUNCE (100% Pure UI-Thread Corner Hits — ZERO JS/Lag!) ─
const DvdStaticBackdrop = React.memo(({ width, height, cache = true }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View
      style={StyleSheet.absoluteFill}
      renderToHardwareTextureAndroid={cache}
      shouldRasterizeIOS={cache}
    >
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={`${uid}_dvdBg`} cx="50%" cy="45%" r="68%">
            <Stop offset="0%" stopColor="#0C1326" />
            <Stop offset="100%" stopColor="#050811" />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} fill={`url(#${uid}_dvdBg)`} />
        {Array.from({ length: Math.min(28, Math.floor(height / 8)) }).map((_, i) => (
          <Line
            key={i}
            x1={0}
            y1={i * 8 + 2}
            x2={width}
            y2={i * 8 + 2}
            stroke="#FFFFFF"
            strokeOpacity="0.04"
            strokeWidth="1"
          />
        ))}
      </Svg>
    </View>
  );
});

/**
 * Isolated corner-hit counter pill:
 * - Visibility & pop animation run 100% on the UI thread (ZERO JS work on the corner hit frame!).
 * - Counter text (`×1`, `×2`, `×3`...) silently increments ONLY 200ms AFTER the pill has faded to opacity 0,
 *   inside this tiny leaf component (never re-renders the DVD scene or SVG backdrop).
 */
const DvdCornerHitPill = React.memo(({ clock, startOffset, cycleDur, compact }) => {
  const [nextHit, setNextHit] = useState(1);

  const incrementNextHit = useCallback(() => {
    setNextHit((c) => {
      if (!compact && c === 10 && !dvdCornerSecretClaimed) {
        dvdCornerSecretClaimed = true;
        api
          .post('/api/badges/claim-easter-egg', { key: 'SECRET_DVD_CORNER' })
          .catch(() => {
            dvdCornerSecretClaimed = false;
          });
      }
      return c + 1;
    });
  }, [compact]);

  useAnimatedReaction(
    () => {
      const raw = clock.value + startOffset;
      const u = raw >= 1 ? raw - 1 : raw;
      const q = Math.min(3, Math.floor(u * 4));
      const p = u * 4 - q;
      return p * cycleDur >= 2000;
    },
    (pastFade, prevPastFade) => {
      // Transition false -> true happens once per hit, 200ms AFTER pill is 100% invisible
      if (pastFade && prevPastFade === false) {
        runOnJS(incrementNextHit)();
      }
    },
    [cycleDur, startOffset]
  );

  const cornerPillAnimStyle = useAnimatedStyle(() => {
    const raw = clock.value + startOffset;
    const u = raw >= 1 ? raw - 1 : raw;
    const q = Math.min(3, Math.floor(u * 4));
    const p = u * 4 - q;
    const msSinceHit = p * cycleDur;

    if (msSinceHit >= 1800) {
      return {
        opacity: 0,
        transform: [{ scale: 0.9 }],
      };
    }

    let op = 1;
    let sc = 1;
    if (msSinceHit < 160) {
      const t = msSinceHit / 160;
      op = t;
      sc = 0.85 + t * 0.18;
    } else if (msSinceHit < 280) {
      const t = (msSinceHit - 160) / 120;
      sc = 1.03 - t * 0.03;
    } else if (msSinceHit > 1420) {
      const t = (msSinceHit - 1420) / 380;
      op = 1 - t;
      sc = 1 - t * 0.06;
    }

    return {
      opacity: op,
      transform: [{ scale: sc }],
    };
  }, [cycleDur, startOffset]);

  return (
    <Animated.View
      style={[styles.cornerHitPill, compact && styles.cornerHitPillCompact, cornerPillAnimStyle]}
    >
      <Text style={[styles.cornerHitText, compact && styles.cornerHitTextCompact]}>
        CORNER HIT! ×{nextHit}
      </Text>
    </Animated.View>
  );
});

const DvdBounceScene = React.memo(({ width, height, compact, animated }) => {
  const minDim = Math.min(width, height);
  const logoSize = Math.round(
    compact
      ? Math.max(24, Math.min(36, minDim * 0.34))
      : Math.max(36, Math.min(56, minDim * 0.21))
  );
  const maxX = Math.max(12, width - logoSize - 4);
  const maxY = Math.max(12, height - logoSize - 4);
  const cycleDur = compact ? 5400 : 8800;
  const totalDur = cycleDur * 4;
  // Start 10% into loop so logo launches mid-flight and hits Corner #1 smoothly without initial flash
  const startOffset = 0.1;

  const sxArr = compact ? DVD_COMPACT_SX : DVD_FULL_SX;
  const syArr = compact ? DVD_COMPACT_SY : DVD_FULL_SY;
  const nxArr = compact ? DVD_COMPACT_NX : DVD_FULL_NX;
  const nyArr = compact ? DVD_COMPACT_NY : DVD_FULL_NY;
  const cbArr = compact ? DVD_COMPACT_CB : DVD_FULL_CB;

  const clock = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(clock);
    if (!animated) {
      clock.value = 0;
      return undefined;
    }
    clock.value = 0;
    clock.value = withRepeat(
      withTiming(1, { duration: totalDur, easing: Easing.linear }),
      -1,
      false
    );
    return () => cancelAnimation(clock);
  }, [animated, totalDur]);

  const logoAnimStyle = useAnimatedStyle(() => {
    const raw = clock.value + startOffset;
    const u = raw >= 1 ? raw - 1 : raw;
    const q = Math.min(3, Math.floor(u * 4));
    const p = u * 4 - q;

    const ux = sxArr[q] * maxX + p * nxArr[q] * maxX;
    const uy = syArr[q] * maxY + p * nyArr[q] * maxY;
    const x = 2 + foldAxisWorklet(ux, maxX);
    const y = 2 + foldAxisWorklet(uy, maxY);

    const msSinceHit = p * cycleDur;
    const pop = msSinceHit < 360 ? 1 + Math.sin((msSinceHit / 360) * Math.PI) * 0.24 : 1;

    return {
      transform: [{ translateX: x }, { translateY: y }, { scale: pop }],
    };
  }, [maxX, maxY, cycleDur, compact]);

  const haloTintStyle = useAnimatedStyle(() => {
    const raw = clock.value + startOffset;
    const u = raw >= 1 ? raw - 1 : raw;
    const q = Math.min(3, Math.floor(u * 4));
    const p = u * 4 - q;
    const wallHits = Math.floor(p * nxArr[q]) + Math.floor(p * nyArr[q]);
    const colorIdx = (cbArr[q] + wallHits) % DVD_HALO_COLORS.length;
    return {
      backgroundColor: DVD_HALO_COLORS[colorIdx],
    };
  }, [compact]);

  const shockAnimStyle = useAnimatedStyle(() => {
    const raw = clock.value + startOffset;
    const u = raw >= 1 ? raw - 1 : raw;
    const q = Math.min(3, Math.floor(u * 4));
    const p = u * 4 - q;
    const msSinceHit = p * cycleDur;

    if (msSinceHit >= 850) {
      return {
        opacity: 0,
        transform: [{ translateX: -100 }, { translateY: -100 }, { scale: 0.25 }],
      };
    }

    const t = msSinceHit / 850;
    const easeOut = 1 - (1 - t) * (1 - t) * (1 - t);
    const cx = 2 + sxArr[q] * maxX + logoSize / 2;
    const cy = 2 + syArr[q] * maxY + logoSize / 2;

    return {
      opacity: (1 - t) * (1 - t) * 0.95,
      transform: [
        { translateX: cx - 28 },
        { translateY: cy - 28 },
        { scale: 0.25 + easeOut * 2.95 },
      ],
    };
  }, [maxX, maxY, logoSize, cycleDur, compact]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <DvdStaticBackdrop width={width} height={height} cache={!compact || animated} />

      {animated && <Animated.View style={[styles.dvdShockwave, shockAnimStyle]} />}

      {animated ? (
        <Animated.View
          style={[
            styles.dvdLogoWrap,
            { width: logoSize, height: logoSize },
            logoAnimStyle,
          ]}
        >
          <Animated.View
            style={[
              {
                position: 'absolute',
                width: logoSize * 0.88,
                height: logoSize * 0.88,
                borderRadius: logoSize * 0.44,
                opacity: 0.34,
              },
              haloTintStyle,
            ]}
          />
          <Image
            source={OSACE_LOGO}
            style={{ width: logoSize, height: logoSize }}
            resizeMode="contain"
          />
        </Animated.View>
      ) : (
        <View
          style={[
            styles.dvdLogoWrap,
            {
              width: logoSize,
              height: logoSize,
              left: Math.round((width - logoSize) * 0.56),
              top: Math.round((height - logoSize) * 0.46),
            },
          ]}
        >
          <View
            style={{
              position: 'absolute',
              width: logoSize * 0.88,
              height: logoSize * 0.88,
              borderRadius: logoSize * 0.44,
              backgroundColor: '#38BDF8',
              opacity: 0.36,
            }}
          />
          <Image
            source={OSACE_LOGO}
            style={{ width: logoSize, height: logoSize }}
            resizeMode="contain"
          />
        </View>
      )}

      {animated && (
        <DvdCornerHitPill
          clock={clock}
          startOffset={startOffset}
          cycleDur={cycleDur}
          compact={compact}
        />
      )}
    </View>
  );
});

// ─── 2. KICAD PCB SCHEMATIC (100% GPU Texture + Pure UI-Thread Trace Pulses) ─
const QFP_TOP_X = [64, 74, 84, 94, 104, 114, 124];
const QFP_SIDE_Y = [136, 146, 156, 166, 176, 186, 196];

const PCB_TRACE_GOLD_1 = [[150, 138], [186, 138], [212, 112], [212, 42], [265, 42]];
const PCB_TRACE_GOLD_2 = [[640, 86], [555, 86], [520, 121], [462, 121]];
const PCB_TRACE_GOLD_3 = [[640, 214], [532, 214], [495, 251], [442, 251]];
const PCB_TRACE_EM_1 = [[150, 188], [188, 188], [218, 218], [218, 295], [155, 295]];
const PCB_TRACE_EM_2 = [[640, 104], [562, 104], [528, 138], [468, 138]];

const PcbKicadStatic = React.memo(({ width, height, cache = true }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={StyleSheet.absoluteFill} renderToHardwareTextureAndroid={cache} shouldRasterizeIOS={cache}>
      <Svg
        width={width}
        height={height}
        viewBox="0 0 640 360"
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        <Defs>
          <LinearGradient id={`${uid}_pcbMask`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#03110D" />
            <Stop offset="50%" stopColor="#061D17" />
            <Stop offset="100%" stopColor="#030D0B" />
          </LinearGradient>
          <Pattern id={`${uid}_pcbDots`} width="20" height="20" patternUnits="userSpaceOnUse">
            <Circle cx="2" cy="2" r="0.8" fill="#10B981" fillOpacity="0.2" />
          </Pattern>
        </Defs>

        <Rect width="640" height="360" fill={`url(#${uid}_pcbMask)`} />
        <Rect width="640" height="360" fill={`url(#${uid}_pcbDots)`} />

        {/* QFP-28 MCU (U1) */}
        <G opacity="0.94">
          {QFP_TOP_X.map((x) => (
            <React.Fragment key={`qt${x}`}>
              <Rect x={x} y="114" width="4" height="14" rx="1" fill="#F59E0B" />
              <Rect x={x} y="206" width="4" height="14" rx="1" fill="#F59E0B" />
            </React.Fragment>
          ))}
          {QFP_SIDE_Y.map((y) => (
            <React.Fragment key={`qs${y}`}>
              <Rect x="42" y={y} width="14" height="4" rx="1" fill="#F59E0B" />
              <Rect x="136" y={y} width="14" height="4" rx="1" fill="#F59E0B" />
            </React.Fragment>
          ))}
          <Rect x="56" y="128" width="80" height="78" rx="4" fill="#0B1315" stroke="#34D399" strokeOpacity="0.55" strokeWidth="1.4" />
          <Circle cx="66" cy="138" r="3" fill="#FBBF24" />
          <SvgText x="96" y="164" textAnchor="middle" fill="#A7F3D0" fontFamily={MONO_FONT} fontSize="9.5" fontWeight="700">
            OSACE
          </SvgText>
          <SvgText x="96" y="177" textAnchor="middle" fill="#34D399" fillOpacity="0.75" fontFamily={MONO_FONT} fontSize="8">
            ATm328P
          </SvgText>
          <SvgText x="56" y="108" fill="#6EE7B7" fillOpacity="0.68" fontFamily={MONO_FONT} fontSize="9">
            U1 // MCU
          </SvgText>
        </G>

        {/* SMD Components & Labels */}
        <G>
          <Rect x="40" y="252" width="22" height="10" rx="1.5" fill="#111827" stroke="#F59E0B" strokeWidth="1.4" />
          <SvgText x="42" y="274" fill="#6EE7B7" fillOpacity="0.62" fontFamily={MONO_FONT} fontSize="8">
            R12 10K
          </SvgText>
          <Rect x="92" y="252" width="18" height="10" rx="1.5" fill="#78350F" stroke="#FBBF24" strokeWidth="1.2" />
          <SvgText x="92" y="274" fill="#6EE7B7" fillOpacity="0.62" fontFamily={MONO_FONT} fontSize="8">
            C4 100n
          </SvgText>
          <SvgText x="484" y="48" fill="#A7F3D0" fontFamily={MONO_FONT} fontSize="8">
            PWR
          </SvgText>
          <SvgText x="542" y="48" fill="#67E8F9" fontFamily={MONO_FONT} fontSize="8">
            TX/RX
          </SvgText>
        </G>

        {/* Base PCB Traces */}
        <G stroke="#10B981" strokeOpacity="0.34" strokeWidth="2" fill="none" strokeLinecap="round">
          <Path d="M150,138 H186 L212,112 V42 H265" />
          <Path d="M150,158 H194 L224,128 V60" />
          <Path d="M150,188 H188 L218,218 V295 H155" />
          <Path d="M42,148 H18 L0,130" />
          <Path d="M42,178 H14 L0,192" />
          <Path d="M640,86 H555 L520,121 H462" />
          <Path d="M640,104 H562 L528,138 H468" />
          <Path d="M640,188 H542 L505,151 H455" />
          <Path d="M640,214 H532 L495,251 H442" />
          <Path d="M640,268 H548 L516,300 H425" />
        </G>

        {/* Gold Vias */}
        <G fill="#04120E" stroke="#F59E0B" strokeWidth="2">
          <Circle cx="265" cy="42" r="4" />
          <Circle cx="224" cy="60" r="3.5" />
          <Circle cx="155" cy="295" r="4" />
          <Circle cx="462" cy="121" r="4" />
          <Circle cx="468" cy="138" r="3.5" />
          <Circle cx="455" cy="151" r="4" />
          <Circle cx="442" cy="251" r="4" />
          <Circle cx="425" cy="300" r="4" />
        </G>

        {/* Right J1 UART Header */}
        <G>
          <Rect x="572" y="138" width="44" height="84" rx="4" fill="#071612" stroke="#34D399" strokeOpacity="0.45" strokeWidth="1.2" />
          <SvgText x="594" y="132" textAnchor="middle" fill="#6EE7B7" fillOpacity="0.72" fontFamily={MONO_FONT} fontSize="8.5">
            J1 UART
          </SvgText>
          <G fill="#03110D" stroke="#FBBF24" strokeWidth="2">
            <Rect x="580" y="147" width="9" height="9" rx="1" />
            <Circle cx="584.5" cy="168" r="4.5" />
            <Circle cx="584.5" cy="186" r="4.5" />
            <Circle cx="584.5" cy="204" r="4.5" />
          </G>
          <G fill="#A7F3D0" fillOpacity="0.78" fontFamily={MONO_FONT} fontSize="7.5">
            <SvgText x="595" y="154">3V3</SvgText>
            <SvgText x="595" y="171">TX</SvgText>
            <SvgText x="595" y="189">RX</SvgText>
            <SvgText x="595" y="207">GND</SvgText>
          </G>
        </G>

        <SvgText x="16" y="344" fill="#34D399" fillOpacity="0.46" fontFamily={MONO_FONT} fontSize="10">
          REV 2.6 // OSACE-ACE-PCB // KiCad
        </SvgText>
      </Svg>
    </View>
  );
});

const PcbKicadScene = React.memo(({ width, height, compact, animated }) => (
  <View style={StyleSheet.absoluteFill} pointerEvents="none">
    <PcbKicadStatic width={width} height={height} cache={!compact || animated} />
    <BlinkingSmdLed vx={468} vy={42} width={width} height={height} color="#34D399" delay={0} animated={animated} />
    <BlinkingSmdLed vx={526} vy={42} width={width} height={height} color="#22D3EE" delay={650} animated={animated} />
    <TracePulsePacket waypoints={PCB_TRACE_GOLD_1} width={width} height={height} color="#FBBF24" duration={3400} delay={0} animated={animated} />
    <TracePulsePacket waypoints={PCB_TRACE_GOLD_2} width={width} height={height} color="#FBBF24" duration={3000} delay={400} animated={animated} />
    <TracePulsePacket waypoints={PCB_TRACE_GOLD_3} width={width} height={height} color="#FBBF24" duration={3900} delay={1100} animated={animated} />
    <TracePulsePacket waypoints={PCB_TRACE_EM_1} width={width} height={height} color="#34D399" duration={4100} delay={700} animated={animated} />
    <TracePulsePacket waypoints={PCB_TRACE_EM_2} width={width} height={height} color="#34D399" duration={3400} delay={1300} animated={animated} />
  </View>
));

// ─── 3. DEVBOARD // GPIO & SCOPE (100% GPU Texture + UI-Thread Scrolling Waves) ─
const LEFT_GPIO_LABELS = ['3V3', 'SDA', 'SCL', 'GP4', 'GND', 'GP17', 'PWM0', 'MOSI'];
const RIGHT_GPIO_LABELS = ['5V', 'GND', 'TXD', 'RXD', 'GP18', 'CLK', 'CS0', 'GND'];

const DevBoardGpioStatic = React.memo(({ width, height, cache = true }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={StyleSheet.absoluteFill} renderToHardwareTextureAndroid={cache} shouldRasterizeIOS={cache}>
      <Svg
        width={width}
        height={height}
        viewBox="0 0 640 360"
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        <Defs>
          <Pattern id={`${uid}_dbGrid`} width="24" height="24" patternUnits="userSpaceOnUse">
            <Path d="M 24 0 L 0 0 0 24" fill="none" stroke="#38BDF8" strokeOpacity="0.1" strokeWidth="1" />
          </Pattern>
        </Defs>

        <Rect width="640" height="360" fill="#060D1A" />
        <Rect width="640" height="360" fill={`url(#${uid}_dbGrid)`} />

        <G fill="#030712" stroke="#F59E0B" strokeWidth="2" strokeOpacity="0.72">
          <Circle cx="22" cy="22" r="7" />
          <Circle cx="618" cy="22" r="7" />
          <Circle cx="22" cy="338" r="7" />
          <Circle cx="618" cy="338" r="7" />
        </G>

        <Rect x="14" y="50" width="66" height="204" rx="6" fill="#0A1428" stroke="#38BDF8" strokeOpacity="0.3" />
        <Rect x="560" y="50" width="66" height="204" rx="6" fill="#0A1428" stroke="#10B981" strokeOpacity="0.3" />

        {LEFT_GPIO_LABELS.map((lbl, i) => {
          const y = 66 + i * 24;
          const col = lbl === '3V3' ? '#F59E0B' : lbl === 'GND' ? '#94A3B8' : '#38BDF8';
          return (
            <G key={`lp${lbl}${i}`}>
              <Circle cx="26" cy={y} r="4.5" fill="#060D1A" stroke="#FBBF24" strokeWidth="2" />
              <SvgText x="38" y={y + 3} fill={col} fillOpacity="0.86" fontFamily={MONO_FONT} fontSize="8.5">
                {lbl}
              </SvgText>
            </G>
          );
        })}

        {RIGHT_GPIO_LABELS.map((lbl, i) => {
          const y = 66 + i * 24;
          const col = lbl === '5V' ? '#FB7185' : lbl === 'GND' ? '#94A3B8' : '#34D399';
          return (
            <G key={`rp${lbl}${i}`}>
              <Circle cx="614" cy={y} r="4.5" fill="#060D1A" stroke="#FBBF24" strokeWidth="2" />
              <SvgText x="602" y={y + 3} textAnchor="end" fill={col} fillOpacity="0.86" fontFamily={MONO_FONT} fontSize="8.5">
                {lbl}
              </SvgText>
            </G>
          );
        })}

        <SvgText x="42" y="26" fill="#38BDF8" fillOpacity="0.65" fontFamily={MONO_FONT} fontSize="10">
          ESP32 / RPi // GPIO PINOUT
        </SvgText>
        <SvgText x="598" y="26" textAnchor="end" fill="#34D399" fillOpacity="0.65" fontFamily={MONO_FONT} fontSize="10">
          CH1:PWM CH2:SIN
        </SvgText>
      </Svg>
    </View>
  );
});

const DevBoardGpioScene = React.memo(({ width, height, compact, animated }) => {
  const waveShift1 = useSharedValue(0);
  const waveShift2 = useSharedValue(0);
  const periodPx = Math.max(80, Math.round(width * 0.25));

  useEffect(() => {
    cancelAnimation(waveShift1);
    cancelAnimation(waveShift2);
    if (!animated) {
      waveShift1.value = 0;
      waveShift2.value = 0;
      return undefined;
    }
    waveShift1.value = 0;
    waveShift1.value = withRepeat(
      withTiming(-periodPx, { duration: 3200, easing: Easing.linear }),
      -1,
      false
    );
    waveShift2.value = 0;
    waveShift2.value = withRepeat(
      withTiming(-periodPx, { duration: 4600, easing: Easing.linear }),
      -1,
      false
    );
    return () => {
      cancelAnimation(waveShift1);
      cancelAnimation(waveShift2);
    };
  }, [animated, periodPx]);

  const s1Style = useAnimatedStyle(() => ({ transform: [{ translateX: waveShift1.value }] }));
  const s2Style = useAnimatedStyle(() => ({ transform: [{ translateX: waveShift2.value }] }));
  const waveW = width + periodPx;
  // Tight vertical bands instead of full-header textures -> saves ~85% GPU VRAM & overdraw!
  const pwmTop = Math.round(height * 0.74);
  const pwmH = Math.max(22, Math.round(height * 0.11));
  const sinTop = Math.round(height * 0.81);
  const sinH = Math.max(28, Math.round(height * 0.16));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <DevBoardGpioStatic width={width} height={height} cache={!compact || animated} />
      <Animated.View
        renderToHardwareTextureAndroid={animated}
        shouldRasterizeIOS={animated}
        style={[{ position: 'absolute', left: 0, top: pwmTop, width: waveW, height: pwmH }, s1Style]}
      >
        <Svg width={waveW} height={pwmH} viewBox="0 266 800 40" preserveAspectRatio="none">
          <Path
            d="M0,296 H24 V276 H52 V296 H80 V276 H108 V296 H136 V276 H160 H184 V276 H212 V296 H240 V276 H268 V296 H296 V276 H320 H344 V276 H372 V296 H400 V276 H428 V296 H456 V276 H480 H504 V276 H532 V296 H560 V276 H588 V296 H616 V276 H640 H664 V276 H692 V296 H720 V276 H748 V296 H776 V276 H800"
            fill="none"
            stroke="#22D3EE"
            strokeOpacity="0.78"
            strokeWidth="2.1"
          />
        </Svg>
      </Animated.View>
      <Animated.View
        renderToHardwareTextureAndroid={animated}
        shouldRasterizeIOS={animated}
        style={[{ position: 'absolute', left: 0, top: sinTop, width: waveW, height: sinH }, s2Style]}
      >
        <Svg width={waveW} height={sinH} viewBox="0 292 800 58" preserveAspectRatio="none">
          <Path
            d="M0,322 Q40,296 80,322 T160,322 T240,322 T320,322 T400,322 T480,322 T560,322 T640,322 T720,322 T800,322"
            fill="none"
            stroke="#34D399"
            strokeOpacity="0.82"
            strokeWidth="2.2"
          />
        </Svg>
      </Animated.View>
    </View>
  );
});

// ─── 4. EMERALD CIRCUIT PULSE (100% GPU Texture + Pure UI-Thread Trace Pulses) ─
const EC_TRACE_1 = [[0, 65], [110, 65], [145, 100], [220, 100]];
const EC_TRACE_2 = [[0, 265], [125, 265], [165, 225], [215, 225]];
const EC_TRACE_3 = [[640, 75], [525, 75], [485, 115], [425, 115]];
const EC_TRACE_4 = [[640, 285], [510, 285], [470, 245], [415, 245]];

const EmeraldCircuitStatic = React.memo(({ width, height, cache = true }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={StyleSheet.absoluteFill} renderToHardwareTextureAndroid={cache} shouldRasterizeIOS={cache}>
      <Svg
        width={width}
        height={height}
        viewBox="0 0 640 360"
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        <Defs>
          <LinearGradient id={`${uid}_ecBg`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#040D0B" />
            <Stop offset="50%" stopColor="#071915" />
            <Stop offset="100%" stopColor="#030B09" />
          </LinearGradient>
        </Defs>

        <Rect width="640" height="360" fill={`url(#${uid}_ecBg)`} />

        <G stroke="#10B981" strokeOpacity="0.26" strokeWidth="2" fill="none">
          <Path d="M0,65 H110 L145,100 H220" />
          <Path d="M0,155 H78 L112,189 H175" />
          <Path d="M0,265 H125 L165,225 H215" />
          <Path d="M640,75 H525 L485,115 H425" />
          <Path d="M640,185 H545 L505,145 H455" />
          <Path d="M640,285 H510 L470,245 H415" />
        </G>

        <G fill="#6EE7B7">
          <Circle cx="220" cy="100" r="3.6" />
          <Circle cx="175" cy="189" r="3.2" />
          <Circle cx="215" cy="225" r="3.6" />
          <Circle cx="425" cy="115" r="3.6" />
          <Circle cx="455" cy="145" r="3.2" />
          <Circle cx="415" cy="245" r="3.6" />
        </G>
      </Svg>
    </View>
  );
});

const EmeraldCircuitScene = React.memo(({ width, height, compact, animated }) => (
  <View style={StyleSheet.absoluteFill} pointerEvents="none">
    <EmeraldCircuitStatic width={width} height={height} cache={!compact || animated} />
    <TracePulsePacket waypoints={EC_TRACE_1} width={width} height={height} color="#34D399" duration={3200} delay={0} animated={animated} />
    <TracePulsePacket waypoints={EC_TRACE_2} width={width} height={height} color="#34D399" duration={3900} delay={800} animated={animated} />
    <TracePulsePacket waypoints={EC_TRACE_3} width={width} height={height} color="#6EE7B7" duration={3600} delay={400} animated={animated} />
    <TracePulsePacket waypoints={EC_TRACE_4} width={width} height={height} color="#34D399" duration={4200} delay={1200} animated={animated} />
  </View>
));

// ─── 5. SAKURA MIDNIGHT MOON (GPU-Cached Rich Moonlit Sakura Tree & Lake) ────
const SAKURA_CLUSTERS = [
  // Left canopy & trunk fork (visible on wide banners)
  { cx: 52, cy: 84, s: 1.05, fill: '#EC4899', hi: '#FBCFE8' },
  { cx: 78, cy: 70, s: 0.9, fill: '#F472B6', hi: '#FFF1F2' },
  // Main sweeping bough & upper canopy (inside safe portrait band x=90..315)
  { cx: 112, cy: 116, s: 1.2, fill: '#DB2777', hi: '#FBCFE8' },
  { cx: 136, cy: 96, s: 1.1, fill: '#F472B6', hi: '#FFF1F2' },
  { cx: 158, cy: 72, s: 1.0, fill: '#EC4899', hi: '#FCE7F3' },
  { cx: 184, cy: 60, s: 1.25, fill: '#F472B6', hi: '#FFF1F2' },
  { cx: 214, cy: 56, s: 0.95, fill: '#F9A8D4', hi: '#FFF1F2' },
  { cx: 244, cy: 52, s: 1.1, fill: '#F472B6', hi: '#FCE7F3' },
  { cx: 274, cy: 62, s: 0.85, fill: '#FBCFE8', hi: '#FFF1F2' },
  { cx: 174, cy: 102, s: 1.15, fill: '#DB2777', hi: '#F9A8D4' },
  { cx: 204, cy: 94, s: 1.2, fill: '#F472B6', hi: '#FFF1F2' },
  { cx: 236, cy: 96, s: 1.05, fill: '#EC4899', hi: '#FCE7F3' },
  { cx: 266, cy: 106, s: 1.15, fill: '#F472B6', hi: '#FFF1F2' },
  { cx: 294, cy: 118, s: 0.85, fill: '#F9A8D4', hi: '#FFF1F2' },
  // Hanging lower twig blossoms
  { cx: 214, cy: 132, s: 0.95, fill: '#EC4899', hi: '#FBCFE8' },
  { cx: 242, cy: 146, s: 1.05, fill: '#F472B6', hi: '#FFF1F2' },
  { cx: 266, cy: 152, s: 0.8, fill: '#FBCFE8', hi: '#FFF1F2' },
  { cx: 128, cy: 148, s: 0.9, fill: '#F472B6', hi: '#FCE7F3' },
];

const SAKURA_PETAL_ANGLES = [0, 72, 144, 216, 288];

const SakuraMoonScene = React.memo(({ width, height, cache = true }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={StyleSheet.absoluteFill} renderToHardwareTextureAndroid={cache} shouldRasterizeIOS={cache} pointerEvents="none">
      <Svg
        width={width}
        height={height}
        viewBox="0 0 640 360"
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id={`${uid}_skSky`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="#09071B" />
            <Stop offset="48%" stopColor="#1F1038" />
            <Stop offset="82%" stopColor="#3B1545" />
            <Stop offset="100%" stopColor="#4C194B" />
          </LinearGradient>
          <RadialGradient id={`${uid}_skMoon`} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FFF1F2" stopOpacity="0.98" />
            <Stop offset="46%" stopColor="#FBCFE8" stopOpacity="0.58" />
            <Stop offset="78%" stopColor="#F472B6" stopOpacity="0.16" />
            <Stop offset="100%" stopColor="#F472B6" stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id={`${uid}_skLake`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="#140926" />
            <Stop offset="100%" stopColor="#070411" />
          </LinearGradient>
        </Defs>

        {/* Twilight indigo-plum sky */}
        <Rect width="640" height="360" fill={`url(#${uid}_skSky)`} />

        {/* Night stars */}
        <G fill="#FBCFE8" opacity="0.72">
          <Circle cx="140" cy="34" r="1.4" />
          <Circle cx="268" cy="28" r="1.5" />
          <Circle cx="342" cy="44" r="1.3" />
          <Circle cx="384" cy="24" r="1.6" />
          <Circle cx="548" cy="46" r="1.4" />
          <Circle cx="592" cy="78" r="1.3" />
          <Circle cx="322" cy="88" r="1.1" />
        </G>

        {/* Luminous Full Moon positioned cleanly in safe portrait + wide frame */}
        <Circle cx="464" cy="108" r="106" fill={`url(#${uid}_skMoon)`} />
        <Circle cx="464" cy="108" r="42" fill="#FFF1F2" opacity="0.95" />
        <Circle cx="452" cy="98" r="9" fill="#FBCFE8" opacity="0.28" />
        <Circle cx="478" cy="116" r="12" fill="#FBCFE8" opacity="0.2" />

        {/* Distant moonlit hills */}
        <Path
          d="M 0 272 Q 110 232 230 258 T 470 252 Q 560 236 640 264 L 640 280 L 0 280 Z"
          fill="#1B0C2E"
          opacity="0.88"
        />

        {/* Midnight lake & moon reflection ripples */}
        <Rect x="0" y="270" width="640" height="90" fill={`url(#${uid}_skLake)`} opacity="0.94" />
        <Line x1="0" y1="270" x2="640" y2="270" stroke="#F472B6" strokeOpacity="0.28" strokeWidth="1" />
        <Ellipse cx="464" cy="284" rx="58" ry="6" fill="#FCE7F3" opacity="0.28" />
        <Ellipse cx="464" cy="299" rx="44" ry="5" fill="#FBCFE8" opacity="0.22" />
        <Ellipse cx="464" cy="314" rx="30" ry="3.8" fill="#F472B6" opacity="0.18" />
        <Ellipse cx="464" cy="328" rx="18" ry="2.5" fill="#F472B6" opacity="0.14" />

        {/* Gnarled Sakura Tree Trunk & Sweeping Boughs (moonlit rim + rich dark bark) */}
        <G fill="none" stroke="#E879F9" strokeOpacity="0.34" strokeLinecap="round" strokeLinejoin="round">
          <Path d="M 92 284 C 96 226 104 176 118 128" strokeWidth="15" />
          <Path d="M 110 144 C 156 102 222 86 298 118" strokeWidth="8.5" />
          <Path d="M 134 114 C 174 68 228 50 284 62" strokeWidth="6.5" />
          <Path d="M 186 98 C 216 126 242 142 268 152" strokeWidth="4.8" />
          <Path d="M 112 132 C 82 96 42 78 -8 82" strokeWidth="6.5" />
        </G>
        <G fill="none" stroke="#180822" strokeLinecap="round" strokeLinejoin="round">
          <Path d="M 88 286 C 92 228 100 176 116 128" strokeWidth="16" />
          <Path d="M 82 288 C 90 250 118 224 138 206" strokeWidth="6.5" />
          <Path d="M 108 146 C 154 104 220 88 296 120" strokeWidth="8.5" />
          <Path d="M 132 116 C 172 70 226 52 282 64" strokeWidth="6.2" />
          <Path d="M 184 100 C 214 128 240 144 266 154" strokeWidth="4.5" />
          <Path d="M 104 152 C 122 152 138 148 152 140" strokeWidth="4.2" />
          <Path d="M 110 134 C 80 98 40 80 -10 84" strokeWidth="6.5" />
        </G>
        <G fill="none" stroke="#F9A8D4" strokeOpacity="0.42" strokeLinecap="round">
          <Path d="M 112 142 C 158 100 224 84 294 115" strokeWidth="1.6" />
          <Path d="M 136 112 C 176 66 230 48 280 60" strokeWidth="1.4" />
          <Path d="M 96 240 C 99 198 106 164 118 130" strokeWidth="1.8" />
        </G>

        {/* Soft blossom canopy glow halos behind flowers */}
        <G fill="#F472B6" opacity="0.22">
          <Circle cx="152" cy="96" r="36" />
          <Circle cx="218" cy="74" r="38" />
          <Circle cx="262" cy="112" r="30" />
          <Circle cx="240" cy="144" r="22" />
        </G>

        {/* 5-Petal Cherry Blossom Flowers attached directly along the boughs */}
        {SAKURA_CLUSTERS.map((fl, idx) => (
          <G key={idx} x={fl.cx} y={fl.cy} scale={fl.s}>
            {SAKURA_PETAL_ANGLES.map((deg) => (
              <Ellipse
                key={deg}
                cx="0"
                cy="-5.2"
                rx="3.4"
                ry="5.2"
                fill={fl.fill}
                fillOpacity="0.92"
                rotation={deg}
                originX="0"
                originY="0"
              />
            ))}
            {SAKURA_PETAL_ANGLES.map((deg) => (
              <Ellipse
                key={`hi-${deg}`}
                cx="0"
                cy="-3.6"
                rx="1.6"
                ry="2.8"
                fill={fl.hi}
                fillOpacity="0.72"
                rotation={deg + 10}
                originX="0"
                originY="0"
              />
            ))}
            <Circle cx="0" cy="0" r="2.1" fill="#FDE68A" />
          </G>
        ))}

        {/* Small drifting petals near the tree */}
        <G fill="#FBCFE8" opacity="0.82">
          <Ellipse cx="312" cy="136" rx="3.2" ry="1.8" rotation={28} originX="312" originY="136" />
          <Ellipse cx="288" cy="178" rx="2.8" ry="1.6" rotation={-22} originX="288" originY="178" />
          <Ellipse cx="348" cy="162" rx="2.6" ry="1.5" rotation={42} originX="348" originY="162" />
          <Ellipse cx="196" cy="186" rx="2.8" ry="1.5" rotation={-35} originX="196" originY="186" />
          <Ellipse cx="326" cy="214" rx="2.4" ry="1.4" rotation={18} originX="326" originY="214" />
        </G>
      </Svg>
    </View>
  );
});

// ─── 6. ACE BLUEPRINT GRID (GPU-Cached Grid + Pure UI-Thread Rotating Radar) ─
const BlueprintStatic = React.memo(({ width, height, cache = true }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={StyleSheet.absoluteFill} renderToHardwareTextureAndroid={cache} shouldRasterizeIOS={cache}>
      <Svg
        width={width}
        height={height}
        viewBox="0 0 640 360"
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        <Defs>
          <Pattern id={`${uid}_bpGrid`} width="32" height="32" patternUnits="userSpaceOnUse">
            <Path d="M 32 0 L 0 0 0 32" fill="none" stroke="#38BDF8" strokeOpacity="0.16" strokeWidth="1" />
          </Pattern>
        </Defs>
        <Rect width="640" height="360" fill="#071224" />
        <Rect width="640" height="360" fill={`url(#${uid}_bpGrid)`} />
        <Circle cx="115" cy="255" r="46" fill="none" stroke="#22D3EE" strokeOpacity="0.22" strokeWidth="1" />
        <G stroke="#38BDF8" strokeOpacity="0.48" strokeWidth="1">
          <Line x1="508" y1="110" x2="532" y2="110" />
          <Line x1="520" y1="98" x2="520" y2="122" />
        </G>
        <SvgText x="16" y="24" fill="#38BDF8" fillOpacity="0.48" fontFamily={MONO_FONT} fontSize="11">
          SYS::O.S.A.C.E. // ACE.CRAIOVA
        </SvgText>
      </Svg>
    </View>
  );
});

const BlueprintScene = React.memo(({ width, height, compact, animated }) => {
  const rot = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(rot);
    if (!animated) {
      rot.value = 0;
      return undefined;
    }
    rot.value = 0;
    rot.value = withRepeat(withTiming(360, { duration: 22000, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(rot);
  }, [animated]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rot.value}deg` }],
  }));

  const scale = Math.max(width / 640, height / 360);
  const ox = (width - 640 * scale) / 2;
  const oy = (height - 360 * scale) / 2;
  const cx = ox + 520 * scale;
  const cy = oy + 110 * scale;
  const r = 68 * scale;
  const box = Math.ceil(r * 2 + 8);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <BlueprintStatic width={width} height={height} cache={!compact || animated} />
      <Animated.View
        renderToHardwareTextureAndroid={animated}
        shouldRasterizeIOS={animated}
        style={[
          {
            position: 'absolute',
            left: cx - box / 2,
            top: cy - box / 2,
            width: box,
            height: box,
          },
          spinStyle,
        ]}
      >
        <Svg width={box} height={box}>
          <Circle
            cx={box / 2}
            cy={box / 2}
            r={r}
            fill="none"
            stroke="#38BDF8"
            strokeOpacity="0.32"
            strokeWidth="1.4"
            strokeDasharray="6 6"
          />
        </Svg>
      </Animated.View>
    </View>
  );
});

// ─── 7. MINIMAL DOT GRID (GPU-Cached) ───────────────────────────────────────
const SlateDotsScene = React.memo(({ width, height, cache = true }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={StyleSheet.absoluteFill} renderToHardwareTextureAndroid={cache} shouldRasterizeIOS={cache} pointerEvents="none">
      <Svg
        width={width}
        height={height}
        viewBox="0 0 640 360"
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <Pattern id={`${uid}_dotPat`} width="22" height="22" patternUnits="userSpaceOnUse">
            <Circle cx="4" cy="4" r="1.25" fill="#94A3B8" fillOpacity="0.32" />
          </Pattern>
          <RadialGradient id={`${uid}_dotGlow`} cx="50%" cy="25%" r="65%">
            <Stop offset="0%" stopColor="#334155" stopOpacity="0.45" />
            <Stop offset="100%" stopColor="#0B101B" stopOpacity="1" />
          </RadialGradient>
        </Defs>
        <Rect width="640" height="360" fill="#0B101B" />
        <Rect width="640" height="360" fill={`url(#${uid}_dotGlow)`} />
        <Rect width="640" height="360" fill={`url(#${uid}_dotPat)`} />
      </Svg>
    </View>
  );
});

// ─── 8. OSACE MIDNIGHT (GPU-Cached) ─────────────────────────────────────────
const OsaceMidnightScene = React.memo(({ width, height, cache = true }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={StyleSheet.absoluteFill} renderToHardwareTextureAndroid={cache} shouldRasterizeIOS={cache} pointerEvents="none">
      <Svg
        width={width}
        height={height}
        viewBox="0 0 640 360"
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id={`${uid}_osMid`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#071426" />
            <Stop offset="52%" stopColor="#0F2A4D" />
            <Stop offset="100%" stopColor="#070B14" />
          </LinearGradient>
          <Pattern
            id={`${uid}_osDiag`}
            width="28"
            height="28"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(35)"
          >
            <Line x1="0" y1="0" x2="0" y2="28" stroke="#38BDF8" strokeOpacity="0.12" strokeWidth="1" />
          </Pattern>
        </Defs>
        <Rect width="640" height="360" fill={`url(#${uid}_osMid)`} />
        <Rect width="640" height="360" fill={`url(#${uid}_osDiag)`} />
      </Svg>
    </View>
  );
});

const ProfileBackgroundLayer = ({
  background,
  backgroundKey,
  imageUrl,
  width: explicitWidth = 0,
  height: explicitHeight = 0,
  compact = false,
  animated = true,
  style,
}) => {
  const [measured, setMeasured] = useState({ width: 0, height: 0 });
  const isAnim = Boolean(animated);
  const hasExplicitSize = explicitWidth > 0 && explicitHeight > 0;
  const size = hasExplicitSize ? { width: explicitWidth, height: explicitHeight } : measured;

  const resolved = useMemo(() => {
    const bg = resolveBackgroundCosmetic(background, backgroundKey);
    if (bg) return bg;
    if (imageUrl && String(imageUrl).trim()) {
      return { key: backgroundKey || 'raster', asset_url: imageUrl, style_config: {} };
    }
    return null;
  }, [background, backgroundKey, imageUrl]);

  const onLayout = useCallback((e) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setMeasured((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    }
  }, []);

  if (!resolved) return null;

  const sceneType = resolved.style_config?.sceneType;
  const fullRasterUrl = resolveAssetUrl(resolved.asset_url || imageUrl);

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.clip, style]}
      onLayout={hasExplicitSize ? undefined : onLayout}
      pointerEvents="none"
    >
      {sceneType && size.width > 0 && size.height > 0 ? (
        sceneType === 'osace_dvd' ? (
          <DvdBounceScene width={size.width} height={size.height} compact={compact} animated={isAnim} />
        ) : sceneType === 'pcb_kicad' ? (
          <PcbKicadScene width={size.width} height={size.height} compact={compact} animated={isAnim} />
        ) : sceneType === 'devboard_gpio' ? (
          <DevBoardGpioScene width={size.width} height={size.height} compact={compact} animated={isAnim} />
        ) : sceneType === 'emerald_circuit' ? (
          <EmeraldCircuitScene width={size.width} height={size.height} compact={compact} animated={isAnim} />
        ) : sceneType === 'sakura_moon' ? (
          <SakuraMoonScene width={size.width} height={size.height} cache={!compact || isAnim} />
        ) : sceneType === 'blueprint_grid' ? (
          <BlueprintScene width={size.width} height={size.height} compact={compact} animated={isAnim} />
        ) : sceneType === 'slate_dots' ? (
          <SlateDotsScene width={size.width} height={size.height} cache={!compact || isAnim} />
        ) : sceneType === 'osace_midnight' ? (
          <OsaceMidnightScene width={size.width} height={size.height} cache={!compact || isAnim} />
        ) : null
      ) : fullRasterUrl ? (
        <Image source={{ uri: fullRasterUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  pulseDotOuter: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pulseDotCore: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  dvdLogoWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dvdShockwave: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: '#FDE047',
    backgroundColor: 'rgba(244, 114, 182, 0.14)',
  },
  cornerHitPill: {
    position: 'absolute',
    right: 10,
    bottom: 8,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1,
    borderColor: '#FDE047',
  },
  cornerHitPillCompact: {
    right: 6,
    bottom: 5,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  cornerHitText: {
    color: '#FDE047',
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  cornerHitTextCompact: {
    fontSize: 8.5,
    letterSpacing: 0.5,
  },
});

export default React.memo(ProfileBackgroundLayer);
