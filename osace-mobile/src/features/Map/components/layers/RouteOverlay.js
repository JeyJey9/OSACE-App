import React, { useEffect, useMemo } from 'react';
import Svg, { G, Polyline, Circle, Path } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedProps,
  withRepeat,
  withTiming,
  cancelAnimation,
  Easing,
} from 'react-native-reanimated';
import { useSafeIsFocused } from '../../../Cosmetics/useSafeIsFocused';
import { MAP_DIMENSIONS } from '../../data/buildingData';

const AnimatedPolyline = Animated.createAnimatedComponent(Polyline);
const DASH_ARRAY = [8, 6];
const DASH_PERIOD = 14;
const BOUNDS_PAD = 28;

/**
 * Computes evenly spaced directional chevron markers along a route polyline segment.
 */
function buildRouteChevrons(segment, spacing = 68, endClearance = 28) {
  if (!Array.isArray(segment) || segment.length < 2) return [];

  const segLengths = [];
  let totalLength = 0;
  for (let i = 0; i < segment.length - 1; i++) {
    const a = segment[i];
    const b = segment[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    segLengths.push(len);
    totalLength += len;
  }

  if (totalLength < endClearance * 2 + 12) return [];

  const chevrons = [];
  let targetDist = Math.max(endClearance, Math.min(spacing * 0.65, totalLength / 2));

  // Ensure at least 1 chevron on medium segments
  if (targetDist > totalLength - endClearance) {
    targetDist = totalLength / 2;
  }

  let accDist = 0;
  let segIdx = 0;
  while (targetDist <= totalLength - endClearance && segIdx < segLengths.length) {
    while (segIdx < segLengths.length - 1 && accDist + segLengths[segIdx] < targetDist) {
      accDist += segLengths[segIdx];
      segIdx += 1;
    }
    const curLen = segLengths[segIdx];
    if (curLen <= 0.001) break;
    const a = segment[segIdx];
    const b = segment[segIdx + 1];
    const t = Math.max(0, Math.min(1, (targetDist - accDist) / curLen));
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    chevrons.push({ x, y, angle });
    targetDist += spacing;
  }

  return chevrons;
}

/**
 * RouteOverlay renders active multi-layer navigation paths with directional chevrons,
 * animated center flow, and start/end pins.
 */
const RouteOverlay = ({ currentFloorSegments, routePoints }) => {
  const isFocused = useSafeIsFocused();
  const dashOffset = useSharedValue(DASH_PERIOD);
  const hasAnyRouteLine =
    Array.isArray(currentFloorSegments) &&
    currentFloorSegments.some((seg) => Array.isArray(seg) && seg.length >= 2);

  useEffect(() => {
    cancelAnimation(dashOffset);
    if (!hasAnyRouteLine || !isFocused) {
      dashOffset.value = 0;
      return undefined;
    }
    dashOffset.value = DASH_PERIOD;
    dashOffset.value = withRepeat(
      withTiming(0, { duration: 700, easing: Easing.linear }),
      -1,
      false
    );
    return () => cancelAnimation(dashOffset);
  }, [hasAnyRouteLine, isFocused, dashOffset]);

  const animatedDashProps = useAnimatedProps(() => ({
    strokeDashoffset: dashOffset.value,
  }));

  const bounds = useMemo(() => {
    if (!Array.isArray(currentFloorSegments) || currentFloorSegments.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const seg of currentFloorSegments) {
      if (!Array.isArray(seg)) continue;
      for (const pt of seg) {
        if (typeof pt?.x !== 'number' || typeof pt?.y !== 'number') continue;
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
    const x = Math.max(0, minX - BOUNDS_PAD);
    const y = Math.max(0, minY - BOUNDS_PAD);
    const maxClampedX = Math.min(MAP_DIMENSIONS.width, maxX + BOUNDS_PAD);
    const maxClampedY = Math.min(MAP_DIMENSIONS.height, maxY + BOUNDS_PAD);
    const w = Math.max(1, maxClampedX - x);
    const h = Math.max(1, maxClampedY - y);
    return { x, y, w, h, viewBox: `${x} ${y} ${w} ${h}` };
  }, [currentFloorSegments]);

  const chevronsBySegment = useMemo(() => {
    if (!Array.isArray(currentFloorSegments)) return [];
    return currentFloorSegments.map((seg) => buildRouteChevrons(seg));
  }, [currentFloorSegments]);

  if (!bounds || !currentFloorSegments || currentFloorSegments.length === 0) return null;

  return (
    <Svg
      style={{ position: 'absolute', left: bounds.x, top: bounds.y }}
      width={bounds.w}
      height={bounds.h}
      viewBox={bounds.viewBox}
      pointerEvents="none"
    >
      <G id="Navigation_Route">
      {currentFloorSegments.map((segment, segIdx) => {
        if (segment.length === 0) return null;
        const pointsString = segment.map((p) => `${p.x},${p.y}`).join(' ');
        const firstNode = segment[0];
        const lastNode = segment[segment.length - 1];
        const chevrons = chevronsBySegment[segIdx] || [];

        const isStartNodeOfTotal = routePoints && routePoints[0]?.id === firstNode?.id;
        const isEndNodeOfTotal = routePoints && routePoints[routePoints.length - 1]?.id === lastNode?.id;

        return (
          <G key={`route-segment-${segIdx}`}>
            {/* Linia de traseu este randată dacă segmentul conține cel puțin 2 noduri */}
            {segment.length >= 2 && (
              <>
                {/* Layer 1: Glow exterior / Halo de fundal pentru vizibilitate maximă */}
                <Polyline
                  points={pointsString}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth={11}
                  strokeOpacity={0.24}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Layer 2: Traseu principal vibrant */}
                <Polyline
                  points={pointsString}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth={5.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Layer 3: Ghidaj central punctat animat (curgere lină spre destinație) */}
                <AnimatedPolyline
                  points={pointsString}
                  fill="none"
                  stroke="#e0f2fe"
                  strokeWidth={2}
                  strokeDasharray={DASH_ARRAY}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  animatedProps={animatedDashProps}
                />

                {/* Layer 4: Săgeți de direcție pe traseu */}
                {chevrons.map((ch, cIdx) => (
                  <G
                    key={`chev-${segIdx}-${cIdx}`}
                    transform={`translate(${ch.x.toFixed(1)}, ${ch.y.toFixed(1)}) rotate(${ch.angle.toFixed(1)})`}
                  >
                    <Circle r={7} fill="#0369a1" opacity={0.92} />
                    <Path
                      d="M -2.6 -3.2 L 2.8 0 L -2.6 3.2"
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth={1.9}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </G>
                ))}
              </>
            )}

            {/* Pin Start pe acest segment de etaj */}
            <G key={`start-marker-${segIdx}`}>
              <Circle
                cx={firstNode.x}
                cy={firstNode.y}
                r={13}
                fill={isStartNodeOfTotal ? '#10b981' : '#0284c7'}
                opacity={0.25}
              />
              <Circle
                cx={firstNode.x}
                cy={firstNode.y}
                r={7.5}
                fill={isStartNodeOfTotal ? '#10b981' : '#0284c7'}
                stroke="#ffffff"
                strokeWidth={2.5}
              />
              <Circle
                cx={firstNode.x}
                cy={firstNode.y}
                r={3}
                fill="#ffffff"
              />
            </G>

            {/* Pin Sosire / Schimbare etaj pe acest segment */}
            {segment.length >= 2 && (
              <G key={`end-marker-${segIdx}`}>
                <Circle
                  cx={lastNode.x}
                  cy={lastNode.y}
                  r={13}
                  fill={isEndNodeOfTotal ? '#ef4444' : '#f59e0b'}
                  opacity={0.25}
                />
                <Circle
                  cx={lastNode.x}
                  cy={lastNode.y}
                  r={7.5}
                  fill={isEndNodeOfTotal ? '#ef4444' : '#f59e0b'}
                  stroke="#ffffff"
                  strokeWidth={2.5}
                />
                <Circle
                  cx={lastNode.x}
                  cy={lastNode.y}
                  r={3}
                  fill="#ffffff"
                />
              </G>
            )}
          </G>
        );
      })}
      </G>
    </Svg>
  );
};

export default React.memo(RouteOverlay);
