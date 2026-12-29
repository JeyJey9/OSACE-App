import React, { useMemo } from 'react';
import { G, Path, Text as SvgText } from 'react-native-svg';
import { floorWalls, floorOutlines, demisolUnfinishedAreas, demisolHatchPath } from '../../data/floorWalls';
import { useTranslation } from '../../../../i18n/LanguageContext';

const WING_WATERMARKS = {
  B: [
    { key: 'Corp G', x: 290, y: 798 },
    { key: 'Corp I', x: 820, y: 1142 },
  ],
  P: [
    { key: 'Corp G', x: 310, y: 58 },
    { key: 'Corp I', x: 835, y: 1106 },
    { key: 'Corp K', x: 1145, y: 908 },
  ],
  E1: [
    { key: 'Corp G', x: 415, y: 58 },
    { key: 'Corp K', x: 1145, y: 908 },
  ],
  E2: [{ key: 'Corp K', x: 1145, y: 908 }],
  E3: [{ key: 'Corp K', x: 1145, y: 908 }],
};

/**
 * FloorBaseLayer renders architectural outlines, ghost underlays from lower floors,
 * Demisol slab fills, and interior walls.
 */
const FloorBaseLayer = ({
  buildingId = 'ghijk',
  floorId,
  underlyingFloors = [],
  customOutlines = null,
  customWallsPath = null,
  customWatermarks = null,
  customOutlineMap = null,
  showWalls = true,
  showUnderlay = true,
  isNavigating = false,
  isDark = false,
}) => {
  const { t } = useTranslation();
  const isDefaultBuilding = buildingId === 'ghijk';
  const outlines = useMemo(
    () => (isDefaultBuilding ? floorOutlines[floorId] || [] : customOutlines || []),
    [isDefaultBuilding, floorId, customOutlines]
  );
  const wallsPathData = useMemo(
    () => (showWalls ? (isDefaultBuilding ? floorWalls[floorId] || null : customWallsPath || null) : null),
    [isDefaultBuilding, floorId, showWalls, customWallsPath]
  );
  const watermarks = useMemo(
    () => (isDefaultBuilding ? WING_WATERMARKS[floorId] || [] : customWatermarks || []),
    [isDefaultBuilding, floorId, customWatermarks]
  );

  const outlineFill = isDark ? '#161f30' : '#ffffff';
  const outlineStroke = isDark ? '#334155' : '#1e293b';
  const watermarkColor = isDark ? '#64748b' : '#475569';

  return (
    <>
      {/* 0. Strat Ghost Underlays */}
      {!isNavigating && showUnderlay && underlyingFloors.length > 0 && (
        <G id="Ghost_Underlays" pointerEvents="none">
          {underlyingFloors.map((underFloorId) => {
            const underPaths = isDefaultBuilding
              ? floorOutlines[underFloorId] || []
              : (customOutlineMap && customOutlineMap[underFloorId]) || [];
            return underPaths.map((d, i) => (
              <Path
                key={`ghost-${underFloorId}-${i}`}
                d={d}
                fill={isDark ? 'rgba(30, 41, 59, 0.22)' : 'rgba(226, 232, 240, 0.4)'}
                stroke={isDark ? '#64748b' : '#94a3b8'}
                strokeWidth={1.8}
                strokeDasharray="6 4"
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity={0.45}
              />
            ));
          })}
        </G>
      )}

      {/* 1. Strat Outline Clădire */}
      <G id="Building_Outline">
        {outlines.map((d, index) => (
          <Path
            key={`outline-${index}`}
            d={d}
            fill={outlineFill}
            stroke={outlineStroke}
            strokeWidth={4.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
      </G>

      {/* 1.1 Strat Demisol Foundation Slab */}
      {isDefaultBuilding && floorId === 'B' && demisolUnfinishedAreas && (
        <G id="Demisol_Base">
          {demisolUnfinishedAreas.map((d, index) => (
            <Path
              key={`demisol-unfinished-${index}`}
              d={d}
              fill={isDark ? '#1e293b' : '#e2e8f0'}
              fillOpacity={0.65}
              stroke={isDark ? '#334155' : '#94a3b8'}
              strokeWidth={1.2}
            />
          ))}
          {demisolHatchPath && (
            <Path
              d={demisolHatchPath}
              stroke={isDark ? '#475569' : '#94a3b8'}
              strokeWidth={0.9}
              strokeOpacity={0.7}
            />
          )}
        </G>
      )}

      {/* 4. Strat Pereți Interiori */}
      {showWalls && wallsPathData && (
        <G id="Walls">
          <Path
            d={wallsPathData}
            fill="none"
            stroke={isDark ? '#64748b' : '#3f4652'}
            strokeWidth={2.2}
            strokeLinecap="square"
          />
        </G>
      )}

      {/* 5. Etichete discrete (watermark) pentru corpurile clădirii */}
      {watermarks.length > 0 && (
        <G id="Wing_Watermarks" pointerEvents="none">
          {watermarks.map((wm) => {
            const label = t(`map.wings.${wm.key}`);
            const text = (label !== `map.wings.${wm.key}` ? label : wm.key).toUpperCase();
            return (
              <SvgText
                key={`wm-${floorId}-${wm.key}`}
                x={wm.x}
                y={wm.y}
                fill={watermarkColor}
                opacity={isDark ? 0.42 : 0.36}
                fontSize={20}
                fontWeight="800"
                letterSpacing={6}
                textAnchor="middle"
              >
                {text}
              </SvgText>
            );
          })}
        </G>
      )}
    </>
  );
};

export default React.memo(FloorBaseLayer);
