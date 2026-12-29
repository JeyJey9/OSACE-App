import React, { useRef, useImperativeHandle, forwardRef, useMemo } from 'react';
import { View, StyleSheet, useWindowDimensions, Animated, Easing } from 'react-native';
import Svg, { G, Path, Rect, Circle, Line, Text as SvgText, Defs, Pattern } from 'react-native-svg';
import { ReactNativeZoomableView } from '@openspacelabs/react-native-zoomable-view';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import {
  CAMPUS_DIMENSIONS,
  CAMPUS_GROUNDS,
  CAMPUS_BUILDINGS,
} from '../data/campusBuildingsData';

function isPointInPolygon(px, py, vertices) {
  if (!vertices || vertices.length < 3) return false;
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const xi = vertices[i].x;
    const yi = vertices[i].y;
    const xj = vertices[j].x;
    const yj = vertices[j].y;
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

const CampusOverviewMap = forwardRef(({
  selectedBuildingId = null,
  onBuildingSelect,
  style,
}, ref) => {
  const zoomableViewRef = useRef(null);
  const lastTapRef = useRef(0);
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();

  const initialZoom = useMemo(() => {
    const fitW = (viewportWidth - 16) / CAMPUS_DIMENSIONS.width;
    const fitH = (viewportHeight - 180) / CAMPUS_DIMENSIONS.height;
    return Math.max(0.45, Math.min(0.72, Math.min(fitW, fitH)));
  }, [viewportWidth, viewportHeight]);

  const animateCamera = (targetOffsetX, targetOffsetY, zoomLevel) => {
    const zoomable = zoomableViewRef.current;
    if (!zoomable) return;
    zoomable.zoomTo(zoomLevel);
    if (zoomable.panAnim) {
      Animated.timing(zoomable.panAnim, {
        toValue: { x: targetOffsetX, y: targetOffsetY },
        duration: 360,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        zoomable.offsetX = targetOffsetX;
        zoomable.offsetY = targetOffsetY;
      });
    } else if (typeof zoomable._setNewOffsetPosition === 'function') {
      zoomable._setNewOffsetPosition(targetOffsetX, targetOffsetY);
    }
  };

  const resetView = () => {
    animateCamera(0, 0, initialZoom);
  };

  const focusOnBuilding = (buildingId) => {
    const building = CAMPUS_BUILDINGS.find((b) => b.id === buildingId);
    if (!building?.center) return;
    const targetOffsetX = CAMPUS_DIMENSIONS.width / 2 - building.center.x;
    const targetOffsetY = CAMPUS_DIMENSIONS.height / 2 - building.center.y - 45;
    animateCamera(targetOffsetX, targetOffsetY, Math.max(initialZoom * 1.45, 0.72));
  };

  useImperativeHandle(ref, () => ({
    resetView,
    focusOnBuilding,
    zoomableViewRef,
  }));

  const handleSingleTap = (event, zoomObj) => {
    if (!zoomObj || !onBuildingSelect) return;

    const {
      zoomLevel = initialZoom,
      offsetX = 0,
      offsetY = 0,
      originalWidth,
      originalHeight,
      originalPageX = 0,
      originalPageY = 0,
    } = zoomObj;

    const containerWidth = originalWidth || viewportWidth;
    const containerHeight = originalHeight || viewportHeight;
    const containerCenterX = containerWidth / 2;
    const containerCenterY = containerHeight / 2;

    const svgCenterX = CAMPUS_DIMENSIONS.width / 2;
    const svgCenterY = CAMPUS_DIMENSIONS.height / 2;

    let screenX = 0;
    let screenY = 0;
    if (
      event?.nativeEvent?.pageX !== undefined &&
      event?.nativeEvent?.pageY !== undefined &&
      originalPageX !== undefined
    ) {
      screenX = event.nativeEvent.pageX - originalPageX;
      screenY = event.nativeEvent.pageY - originalPageY;
    } else if (
      event?.nativeEvent?.locationX !== undefined &&
      event?.nativeEvent?.locationY !== undefined
    ) {
      screenX = event.nativeEvent.locationX;
      screenY = event.nativeEvent.locationY;
    }

    const svgX = (screenX - containerCenterX) / zoomLevel + svgCenterX - offsetX;
    const svgY = (screenY - containerCenterY) / zoomLevel + svgCenterY - offsetY;

    const now = Date.now();
    if (now - lastTapRef.current < 220) return;

    for (const building of CAMPUS_BUILDINGS) {
      if (isPointInPolygon(svgX, svgY, building.vertices)) {
        lastTapRef.current = now;
        let tappedSubWing = null;
        if (building.subWings && building.subWings.length > 0) {
          let bestDist = Infinity;
          for (const sw of building.subWings) {
            const d = Math.hypot(svgX - sw.x, svgY - sw.y);
            if (d < bestDist) {
              bestDist = d;
              tappedSubWing = sw;
            }
          }
        }
        onBuildingSelect(building, tappedSubWing);
        return;
      }
    }

    lastTapRef.current = now;
    onBuildingSelect(null, null);
  };

  const mapBg = isDark ? '#0b0f19' : '#e8eef5';
  const groundsFill = isDark ? '#111827' : '#f8fafc';
  const groundsStroke = isDark ? '#334155' : '#cbd5e1';
  const roadFill = isDark ? '#1e293b' : '#cbd5e1';
  const roadDivider = isDark ? '#475569' : '#f8fafc';
  const tramTrackColor = isDark ? '#64748b' : '#94a3b8';
  const walkwayColor = isDark ? '#1f2937' : '#e2e8f0';
  const walkwayStroke = isDark ? '#334155' : '#cbd5e1';
  const greenFill = isDark ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.16)';
  const greenStroke = isDark ? 'rgba(16, 185, 129, 0.28)' : 'rgba(16, 185, 129, 0.3)';

  const getBuildingColors = (status) => {
    if (status === 'open') {
      return {
        fill: isDark ? 'rgba(2, 132, 199, 0.34)' : '#dbeafe',
        stroke: isDark ? '#38bdf8' : '#0284c7',
        innerStroke: isDark ? 'rgba(125, 211, 252, 0.38)' : 'rgba(2, 132, 199, 0.32)',
        textColor: isDark ? '#e0f2fe' : '#0c4a6e',
        subTextColor: isDark ? '#7dd3fc' : '#0369a1',
      };
    }
    if (status === 'renovation') {
      return {
        fill: isDark ? 'rgba(245, 158, 11, 0.18)' : '#fef3c7',
        stroke: isDark ? '#f59e0b' : '#d97706',
        innerStroke: isDark ? 'rgba(245, 158, 11, 0.3)' : 'rgba(217, 119, 6, 0.26)',
        textColor: isDark ? '#fde68a' : '#78350f',
        subTextColor: isDark ? '#fbbf24' : '#92400e',
      };
    }
    if (status === 'schematic') {
      return {
        fill: isDark ? 'rgba(99, 102, 241, 0.2)' : '#e0e7ff',
        stroke: isDark ? '#818cf8' : '#4f46e5',
        innerStroke: isDark ? 'rgba(129, 140, 248, 0.32)' : 'rgba(79, 70, 229, 0.26)',
        textColor: isDark ? '#e0e7ff' : '#312e81',
        subTextColor: isDark ? '#a5b4fc' : '#4338ca',
      };
    }
    return {
      fill: isDark ? 'rgba(100, 116, 139, 0.26)' : '#e2e8f0',
      stroke: isDark ? '#94a3b8' : '#64748b',
      innerStroke: isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(100, 116, 139, 0.26)',
      textColor: isDark ? '#e2e8f0' : '#1e293b',
      subTextColor: isDark ? '#94a3b8' : '#475569',
    };
  };

  const { airplaneLandmark } = CAMPUS_GROUNDS;

  return (
    <View style={[styles.container, { backgroundColor: mapBg }, style]}>
      <ReactNativeZoomableView
        ref={zoomableViewRef}
        maxZoom={2.8}
        minZoom={0.35}
        initialZoom={initialZoom}
        initialOffsetX={0}
        initialOffsetY={0}
        bindToBorders={false}
        contentWidth={CAMPUS_DIMENSIONS.width}
        contentHeight={CAMPUS_DIMENSIONS.height}
        onSingleTap={handleSingleTap}
        doubleTapDelay={150}
        onMoveShouldSetPanResponderCapture={(evt, gestureState) =>
          Math.abs(gestureState.dx) > 4 || Math.abs(gestureState.dy) > 4
        }
      >
        <Svg
          width={CAMPUS_DIMENSIONS.width}
          height={CAMPUS_DIMENSIONS.height}
          viewBox={CAMPUS_DIMENSIONS.viewBox}
          pointerEvents="none"
        >
          <Defs>
            <Pattern
              id="renovationHatch"
              width="16"
              height="16"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <Line
                x1="0"
                y1="0"
                x2="0"
                y2="16"
                stroke={isDark ? '#f59e0b' : '#d97706'}
                strokeWidth="2"
                strokeOpacity={isDark ? 0.2 : 0.18}
              />
            </Pattern>
          </Defs>

          {/* 1. Campus Parcel Grounds */}
          <Path
            d={CAMPUS_GROUNDS.perimeterPath}
            fill={groundsFill}
            stroke={groundsStroke}
            strokeWidth={4}
            strokeLinejoin="round"
          />

          {/* 2. Green Park Zones (front lawn with airplane, oval courtyard, south garden) */}
          <G id="Campus_Green_Zones">
            {CAMPUS_GROUNDS.greenZones.map((d, idx) => (
              <Path
                key={`green-${idx}`}
                d={d}
                fill={greenFill}
                stroke={greenStroke}
                strokeWidth={1.6}
              />
            ))}
          </G>

          {/* 3. Internal Walkways & Oval Courtyard Loop */}
          <G id="Campus_Walkways">
            {CAMPUS_GROUNDS.walkwaysPaths.map((d, idx) => (
              <G key={`walk-${idx}`}>
                <Path
                  d={d}
                  fill="none"
                  stroke={walkwayStroke}
                  strokeWidth={idx === 0 ? 28 : 18}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <Path
                  d={d}
                  fill="none"
                  stroke={walkwayColor}
                  strokeWidth={idx === 0 ? 24 : 14}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </G>
            ))}
          </G>

          {/* 4. B-dul Decebal (West Avenue with tramway tracks & crosswalk) */}
          <G id="Campus_Boulevard">
            <Rect
              x={CAMPUS_GROUNDS.boulevard.x}
              y={CAMPUS_GROUNDS.boulevard.y}
              width={CAMPUS_GROUNDS.boulevard.width}
              height={CAMPUS_GROUNDS.boulevard.height}
              rx={10}
              fill={roadFill}
            />
            {/* Tramway rails in the median */}
            <Line
              x1={CAMPUS_GROUNDS.boulevard.centerX - 6}
              y1={35}
              x2={CAMPUS_GROUNDS.boulevard.centerX - 6}
              y2={1085}
              stroke={tramTrackColor}
              strokeWidth={1.8}
            />
            <Line
              x1={CAMPUS_GROUNDS.boulevard.centerX + 6}
              y1={35}
              x2={CAMPUS_GROUNDS.boulevard.centerX + 6}
              y2={1085}
              stroke={tramTrackColor}
              strokeWidth={1.8}
            />
            {/* Lane dashes */}
            <Line
              x1={CAMPUS_GROUNDS.boulevard.centerX - 28}
              y1={45}
              x2={CAMPUS_GROUNDS.boulevard.centerX - 28}
              y2={1075}
              stroke={roadDivider}
              strokeWidth={2}
              strokeDasharray="16 14"
              strokeOpacity={0.7}
            />
            <Line
              x1={CAMPUS_GROUNDS.boulevard.centerX + 28}
              y1={45}
              x2={CAMPUS_GROUNDS.boulevard.centerX + 28}
              y2={1075}
              stroke={roadDivider}
              strokeWidth={2}
              strokeDasharray="16 14"
              strokeOpacity={0.7}
            />
            {/* Crosswalk near front lawn / airplane */}
            {[0, 1, 2, 3, 4, 5].map((stripe) => (
              <Rect
                key={`cw-${stripe}`}
                x={26 + stripe * 14}
                y={532}
                width={9}
                height={20}
                rx={1.5}
                fill={roadDivider}
                opacity={0.72}
              />
            ))}
            <SvgText
              x={CAMPUS_GROUNDS.boulevard.centerX}
              y={340}
              fill={isDark ? '#cbd5e1' : '#334155'}
              fontSize="20"
              fontWeight="800"
              letterSpacing={5}
              textAnchor="middle"
              transform={`rotate(-90 ${CAMPUS_GROUNDS.boulevard.centerX} 340)`}
            >
              {t('map.campus.boulevardLabel')}
            </SvgText>
          </G>

          {/* 5. Iconic White Straight-Wing Twin-Turboprop Airplane (An-24), nose pointing SW toward B-dul Decebal */}
          <G
            id="Campus_Airplane_Landmark"
            transform={`translate(${airplaneLandmark.x}, ${airplaneLandmark.y}) rotate(${airplaneLandmark.rotation})`}
          >
            {/* Subtle ground shadow */}
            <Path
              d="M 0 -36 L 5 -22 L 5 -6 L 42 -6 L 42 4 L 5 4 L 4 28 L 17 29 L 17 36 L 3 34 L 0 40 L -3 34 L -17 36 L -17 29 L -4 28 L -5 4 L -42 4 L -42 -6 L -5 -6 L -5 -22 Z"
              fill="#000000"
              fillOpacity={isDark ? 0.35 : 0.14}
              transform="translate(3, 4)"
            />
            {/* Straight-wing twin-turboprop silhouette (nose at -Y, tail at +Y) */}
            <Path
              d="M 0 -36 L 5 -22 L 5 -6 L 42 -6 L 42 4 L 5 4 L 4 28 L 17 29 L 17 36 L 3 34 L 0 40 L -3 34 L -17 36 L -17 29 L -4 28 L -5 4 L -42 4 L -42 -6 L -5 -6 L -5 -22 Z"
              fill={isDark ? '#e2e8f0' : '#ffffff'}
              stroke={isDark ? '#475569' : '#64748b'}
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {/* Forward-projecting engine nacelles */}
            <Rect x={-20} y={-14} width={6} height={15} rx={3} fill={isDark ? '#94a3b8' : '#cbd5e1'} />
            <Rect x={14} y={-14} width={6} height={15} rx={3} fill={isDark ? '#94a3b8' : '#cbd5e1'} />
            {/* Cockpit windshield arc near the nose */}
            <Path
              d="M -3.2 -26 Q 0 -30 3.2 -26"
              fill="none"
              stroke={isDark ? '#334155' : '#475569'}
              strokeWidth={2.2}
              strokeLinecap="round"
            />
          </G>
          <SvgText
            x={airplaneLandmark.x}
            y={airplaneLandmark.y + 56}
            fill={isDark ? '#6ee7b7' : '#047857'}
            fontSize="12"
            fontWeight="800"
            letterSpacing={1.5}
            textAnchor="middle"
          >
            {t(airplaneLandmark.labelKey)}
          </SvgText>

          {/* 6. Title Watermark & North Compass Rose */}
          <SvgText
            x={645}
            y={42}
            fill={isDark ? '#64748b' : '#475569'}
            fontSize="17"
            fontWeight="800"
            letterSpacing={3}
            textAnchor="middle"
          >
            {t('map.campus.titleWatermark')}
          </SvgText>

          <G id="Campus_Compass" transform="translate(822, 108)">
            <Circle
              cx={0}
              cy={0}
              r={30}
              fill={isDark ? 'rgba(30, 41, 59, 0.92)' : 'rgba(255, 255, 255, 0.95)'}
              stroke={isDark ? '#475569' : '#94a3b8'}
              strokeWidth={2.5}
            />
            <Path d="M 0 -20 L 8 6 L 0 0 L -8 6 Z" fill={colors.primary} />
            <Path d="M 0 20 L 8 6 L 0 0 L -8 6 Z" fill={isDark ? '#475569' : '#cbd5e1'} />
            <SvgText
              x={0}
              y={-24}
              fill={isDark ? '#f8fafc' : '#0f172a'}
              fontSize="13.5"
              fontWeight="900"
              textAnchor="middle"
            >
              N
            </SvgText>
          </G>

          {/* 7. Building Footprints */}
          <G id="Campus_Buildings">
            {CAMPUS_BUILDINGS.map((b) => {
              const palette = getBuildingColors(b.status);
              const isSelected = selectedBuildingId === b.id;
              const isRenovation = b.status === 'renovation';

              return (
                <G key={b.id}>
                  {/* Subtle drop shadow */}
                  <Path
                    d={b.pathData}
                    fill="#000000"
                    fillOpacity={isDark ? 0.38 : 0.1}
                    transform="translate(4, 6)"
                  />

                  {/* Main building footprint */}
                  <Path
                    d={b.pathData}
                    fill={palette.fill}
                    stroke={isSelected ? colors.primary : palette.stroke}
                    strokeWidth={isSelected ? 6 : b.status === 'open' ? 4 : 3}
                    strokeDasharray={isRenovation && !isSelected ? '11 6' : undefined}
                    strokeLinejoin="round"
                  />

                  {/* Renovation diagonal hatch */}
                  {isRenovation && (
                    <Path d={b.pathData} fill="url(#renovationHatch)" />
                  )}

                  {/* Interior schematic walls/corridors */}
                  {b.interiorLinesPath && (
                    <Path
                      d={b.interiorLinesPath}
                      fill="none"
                      stroke={palette.innerStroke}
                      strokeWidth={2}
                    />
                  )}

                  {/* Corp K rooftop pergola accent (visible on satellite) */}
                  {b.pergolaPath && (
                    <Path
                      d={b.pergolaPath}
                      fill="none"
                      stroke={palette.innerStroke}
                      strokeWidth={2.5}
                    />
                  )}

                  {/* Corp F arched barrel-vault hall accent */}
                  {b.barrelVaultRect && (
                    <Rect
                      x={b.barrelVaultRect.x}
                      y={b.barrelVaultRect.y}
                      width={b.barrelVaultRect.width}
                      height={b.barrelVaultRect.height}
                      rx={14}
                      fill={isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.55)'}
                      stroke={palette.stroke}
                      strokeWidth={1.8}
                    />
                  )}

                  {/* INCESA west solar panels strip */}
                  {b.solarPanelsRect && (
                    <Rect
                      x={b.solarPanelsRect.x}
                      y={b.solarPanelsRect.y}
                      width={b.solarPanelsRect.width}
                      height={b.solarPanelsRect.height}
                      rx={3}
                      fill={isDark ? 'rgba(56, 189, 248, 0.35)' : 'rgba(14, 165, 233, 0.25)'}
                      stroke={isDark ? '#38bdf8' : '#0284c7'}
                      strokeWidth={1.2}
                    />
                  )}

                  {/* Sub-wings for G·I·K */}
                  {b.subWings &&
                    b.subWings.map((sw) => (
                      <SvgText
                        key={`${b.id}-${sw.id}`}
                        x={sw.x}
                        y={sw.y + 4}
                        fill={palette.textColor}
                        fontSize={sw.id === 'H' || sw.id === 'AULA' ? '12.5' : '15.5'}
                        fontWeight="900"
                        textAnchor="middle"
                      >
                        {sw.label}
                      </SvgText>
                    ))}

                  {/* Sub-labels for A·B·C */}
                  {b.subLabels &&
                    b.subLabels.map((sl, i) => (
                      <SvgText
                        key={`${b.id}-sl-${i}`}
                        x={sl.x}
                        y={sl.y + 4}
                        fill={palette.textColor}
                        fontSize={sl.size || 14}
                        fontWeight="800"
                        textAnchor="middle"
                      >
                        {sl.text}
                      </SvgText>
                    ))}

                  {/* Center labels for single-volume buildings (F, D, E, INCESA) */}
                  {!b.subWings && !b.subLabels && (
                    <G>
                      <SvgText
                        x={b.labelPos.x}
                        y={b.labelPos.y - 4}
                        fill={palette.textColor}
                        fontSize={b.id === 'f' ? '18' : b.id === 'd' ? '18' : '21'}
                        fontWeight="900"
                        textAnchor="middle"
                      >
                        {b.shortLabel.toUpperCase()}
                      </SvgText>
                      <SvgText
                        x={b.labelPos.x}
                        y={b.labelPos.y + 18}
                        fill={palette.subTextColor}
                        fontSize="13"
                        fontWeight="700"
                        textAnchor="middle"
                      >
                        {b.code}
                      </SvgText>
                    </G>
                  )}

                  {/* Status Pill on G·I·K */}
                  {b.status === 'open' && (
                    <G>
                      <Rect
                        x={670}
                        y={732}
                        width={92}
                        height={24}
                        rx={12}
                        fill="#10b981"
                      />
                      <SvgText
                        x={716}
                        y={748.5}
                        fill="#ffffff"
                        fontSize="11.5"
                        fontWeight="900"
                        textAnchor="middle"
                      >
                        {t('map.campus.badgeOpen')}
                      </SvgText>
                    </G>
                  )}

                  {/* Status Pill on Renovation buildings (A·B·C, D, E, F) */}
                  {b.status === 'renovation' && (() => {
                    const bx = b.renovationBadgePos?.x ?? b.center.x;
                    const by = b.renovationBadgePos?.y ?? b.center.y + 28;
                    return (
                      <G>
                        <Rect
                          x={bx - 50}
                          y={by}
                          width={100}
                          height={21}
                          rx={10.5}
                          fill={isDark ? '#78350f' : '#fef3c7'}
                          stroke="#f59e0b"
                          strokeWidth={1.8}
                        />
                        <SvgText
                          x={bx}
                          y={by + 14.5}
                          fill={isDark ? '#fde68a' : '#92400e'}
                          fontSize="10"
                          fontWeight="800"
                          textAnchor="middle"
                        >
                          {t('map.campus.badgeRenovation')}
                        </SvgText>
                      </G>
                    );
                  })()}

                  {/* Main Entrance Pin on Corp G·I·K */}
                  {b.mainEntrancePin && (
                    <G>
                      <Circle
                        cx={b.mainEntrancePin.x}
                        cy={b.mainEntrancePin.y}
                        r={12}
                        fill="#10b981"
                        opacity={0.32}
                      />
                      <Circle
                        cx={b.mainEntrancePin.x}
                        cy={b.mainEntrancePin.y}
                        r={6.5}
                        fill="#10b981"
                        stroke="#ffffff"
                        strokeWidth={2}
                      />
                    </G>
                  )}
                </G>
              );
            })}
          </G>

          {/* 8. Single Main Access Gate (Acces Principal) */}
          <G id="Campus_Gates">
            {CAMPUS_GROUNDS.gates.map((gate) => (
              <G key={gate.id}>
                <Line
                  x1={CAMPUS_GROUNDS.boulevard.x + CAMPUS_GROUNDS.boulevard.width}
                  y1={gate.y}
                  x2={gate.x + 12}
                  y2={gate.y}
                  stroke={walkwayColor}
                  strokeWidth={28}
                />
                <Circle
                  cx={gate.x}
                  cy={gate.y}
                  r={15}
                  fill="#10b981"
                  stroke="#ffffff"
                  strokeWidth={3}
                />
                <Rect
                  x={gate.x - 14}
                  y={gate.y + 22}
                  width={166}
                  height={28}
                  rx={14}
                  fill={isDark ? '#0f172a' : '#ffffff'}
                  stroke="#10b981"
                  strokeWidth={2.2}
                />
                <SvgText
                  x={gate.x + 69}
                  y={gate.y + 40.5}
                  fill={isDark ? '#6ee7b7' : '#047857'}
                  fontSize="13"
                  fontWeight="800"
                  textAnchor="middle"
                >
                  {t(gate.labelKey)}
                </SvgText>
              </G>
            ))}
          </G>

          {/* 9. Bottom Legend Strip */}
          <G id="Campus_Legend" transform="translate(158, 1068)">
            <Circle cx={8} cy={10} r={6.5} fill="#0284c7" />
            <SvgText x={21} y={14.5} fill={isDark ? '#cbd5e1' : '#334155'} fontSize="13" fontWeight="700">
              {t('map.campus.legendOpen')}
            </SvgText>

            <Rect x={200} y={3.5} width={13} height={13} rx={3} fill="#fef3c7" stroke="#d97706" strokeWidth={2} strokeDasharray="3 2" />
            <SvgText x={220} y={14.5} fill={isDark ? '#cbd5e1' : '#334155'} fontSize="13" fontWeight="700">
              {t('map.campus.legendRenovation')}
            </SvgText>

            <Rect x={425} y={3.5} width={13} height={13} rx={3} fill="#e2e8f0" stroke="#64748b" strokeWidth={2} />
            <SvgText x={445} y={14.5} fill={isDark ? '#cbd5e1' : '#334155'} fontSize="13" fontWeight="700">
              {t('map.campus.legendSchematic')}
            </SvgText>
          </G>
        </Svg>
      </ReactNativeZoomableView>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
});

export default React.memo(CampusOverviewMap);
