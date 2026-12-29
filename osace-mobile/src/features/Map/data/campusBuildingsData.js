/**
 * Multi-corp Campus Masterplan & schematic floor-by-floor data for OSACE Indoor Map.
 * Layout verified against Google Maps satellite/vector views (B-dul Decebal nr. 107)
 * and CAD sheets (Plan GHIJK, A_B_C, D, E, F).
 *
 * Orientation on Campus Masterplan: North = UP, Bulevardul Decebal = WEST (left).
 */

export const CAMPUS_DIMENSIONS = {
  width: 920,
  height: 1120,
  viewBox: '0 0 920 1120',
};

export const CAMPUS_GROUNDS = {
  // Campus parcel east of B-dul Decebal (angled slightly like real plot)
  perimeterPath: 'M 140 55 L 870 55 L 870 980 L 790 1095 L 140 1095 Z',
  boulevard: {
    x: 18,
    width: 98,
    y: 20,
    height: 1080,
    centerX: 67,
  },
  // Single student-relevant main entrance (auto INCESA gate & central pedestrian gate removed)
  gates: [
    {
      id: 'gate-ped-south',
      x: 140,
      y: 845,
      type: 'pedestrian',
      isMain: true,
      labelKey: 'map.campus.gates.pedSouth',
    },
  ],
  // Straight main access alley from Acces Principal directly into Intrarea Principală (GD04) of G·H·I·K
  walkwaysPaths: [
    'M 140 845 L 345 845',
    // Oval courtyard loop east of Corp F (matching campus plan)
    'M 450 618 C 450 580, 685 580, 685 618 C 685 655, 450 655, 450 618 Z',
    // Connector paths from Oval courtyard to Corp D / C (north) & Corp G (south)
    'M 568 588 L 568 465',
    'M 568 648 L 568 705',
    // East service path behind Corp D
    'M 685 618 L 765 618 L 765 495',
    // Subtle front walk linking lawn to Corp F west arched entrance
    'M 285 632 L 330 632',
  ],
  greenZones: [
    // Front green park lawn around the iconic airplane monument
    'M 162 435 L 295 435 L 295 660 L 162 660 Z',
    // Oval courtyard park east of Corp F
    'M 464 618 C 464 590, 671 590, 671 618 C 671 645, 464 645, 464 618 Z',
    // North courtyard strip west of Corp E
    'M 325 208 L 412 208 L 412 272 L 325 272 Z',
    // South garden strip west of Corp G & north of main straight alley
    'M 162 695 L 285 695 L 285 812 L 162 812 Z',
    // Courtyard inside E/U complex between G, H, K
    'M 456 802 L 534 802 L 534 940 L 456 940 Z',
    // East greenery behind Corp G & K
    'M 755 710 L 855 710 L 855 950 L 755 950 Z',
  ],
  airplaneLandmark: {
    x: 228,
    y: 505,
    rotation: -135,
    labelKey: 'map.campus.airplaneLandmark',
  },
  ovalParkCenter: { x: 568, y: 618 },
};

function pointsToPath(points) {
  return (
    points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`)
      .join(' ') + ' Z'
  );
}

function makeRectRoom({
  id,
  code,
  name,
  floor,
  wing,
  type = 'default',
  isCorridor = false,
  buildingId,
  buildingStatus,
  x,
  y,
  w,
  h,
  labelX,
  labelY,
  restroomType,
}) {
  const minX = x;
  const minY = y;
  const maxX = x + w;
  const maxY = y + h;
  return {
    id,
    code,
    name,
    floor,
    wing,
    type,
    isCorridor,
    isSchematic: true,
    buildingId,
    buildingStatus,
    ...(restroomType ? { restroomType } : {}),
    pathData: `M ${minX} ${minY} L ${maxX} ${minY} L ${maxX} ${maxY} L ${minX} ${maxY} Z`,
    bounds: { minX, minY, maxX, maxY },
    center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
    labelPos: {
      x: labelX !== undefined ? labelX : (minX + maxX) / 2,
      y: labelY !== undefined ? labelY : (minY + maxY) / 2,
    },
  };
}

function makePolyRoom({
  id,
  code,
  name,
  floor,
  wing,
  type = 'default',
  isCorridor = false,
  buildingId,
  buildingStatus,
  points,
  labelPos,
}) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let sumX = 0;
  let sumY = 0;
  for (const [px, py] of points) {
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
    sumX += px;
    sumY += py;
  }
  const cx = sumX / points.length;
  const cy = sumY / points.length;
  return {
    id,
    code,
    name,
    floor,
    wing,
    type,
    isCorridor,
    isSchematic: true,
    buildingId,
    buildingStatus,
    pathData: pointsToPath(points),
    bounds: { minX, minY, maxX, maxY },
    center: { x: cx, y: cy },
    labelPos: labelPos || { x: cx, y: cy },
  };
}

function rectPath(x, y, w, h) {
  return `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
}

function makeStair({ id, floor, x, y, label, direction, targetFloors, name, description }) {
  return {
    id,
    floor,
    x,
    y,
    label,
    direction,
    targetFloors,
    name,
    fullDescription: description,
  };
}

function computeOutlineBoundsPoints(outlines) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const numPairRe = /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g;
  for (const d of outlines || []) {
    let m;
    while ((m = numPairRe.exec(d)) !== null) {
      const x = parseFloat(m[1]);
      const y = parseFloat(m[2]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return [];
  return [
    { x: minX, y: minY },
    { x: maxX, y: maxY },
  ];
}

export const CAMPUS_BUILDINGS = [
  {
    id: 'ghijk',
    shortLabel: 'G · I · K',
    code: 'C12–C16',
    status: 'open',
    hasIndoorMap: true,
    isDetailed: true,
    floors: ['E3', 'E2', 'E1', 'P', 'B'],
    defaultFloor: 'B',
    nameKey: 'map.campus.buildings.ghijk.name',
    subtitleKey: 'map.campus.buildings.ghijk.subtitle',
    metaKey: 'map.campus.buildings.ghijk.meta',
    searchKeywords: [
      'g', 'i', 'h', 'j', 'k', 'ghijk', 'aula', 'constantin belea',
      'automatica', 'calculatoare', 'osace', 'c12', 'c13', 'c14', 'c15', 'c16',
    ],
    labelPos: { x: 560, y: 748 },
    center: { x: 525, y: 880 },
    // PDF-faithful G·H·I·K complex (y: 705..1045):
    // Corp G west front block (x:295..385, y:705..835) + north wing (x:385..735, y:705..790)
    // Main Entrance pin at (345, 845) straight east of Acces Principal (140, 845)
    // Corp I spine (x:345..445, y:835..950) + Aula Constantin Belea SW block (x:315..465, y:950..1045)
    // Corp H / AK1 inner courtyard amphitheatre (x:545..635, y:870..950)
    // Corp K south-east wing (x:465..795, y:950..1040)
    vertices: [
      { x: 295, y: 705 },
      { x: 735, y: 705 },
      { x: 735, y: 790 },
      { x: 445, y: 790 },
      { x: 445, y: 950 },
      { x: 545, y: 950 },
      { x: 545, y: 870 },
      { x: 635, y: 870 },
      { x: 635, y: 950 },
      { x: 795, y: 950 },
      { x: 795, y: 1040 },
      { x: 465, y: 1040 },
      { x: 465, y: 1045 },
      { x: 315, y: 1045 },
      { x: 315, y: 950 },
      { x: 345, y: 950 },
      { x: 345, y: 835 },
      { x: 295, y: 835 },
    ],
    pathData:
      'M 295 705 L 735 705 L 735 790 L 445 790 L 445 950 L 545 950 L 545 870 L 635 870 L 635 950 L 795 950 L 795 1040 L 465 1040 L 465 1045 L 315 1045 L 315 950 L 345 950 L 345 835 L 295 835 Z',
    interiorLinesPath:
      'M 340 705 L 340 835 M 340 748 L 730 748 M 395 790 L 395 950 M 320 995 L 790 995 M 545 950 L 635 950',
    pergolaPath:
      'M 660 962 L 782 962 L 782 1028 L 660 1028 Z M 690 962 L 690 1028 M 721 962 L 721 1028 M 752 962 L 752 1028 M 660 995 L 782 995',
    subWings: [
      { id: 'G', label: 'CORP G', x: 540, y: 748, targetFloor: 'P', focusPoint: { x: 420, y: 480 } },
      { id: 'H', label: 'CORP H', x: 590, y: 910, targetFloor: 'P', focusPoint: { x: 928, y: 447 } },
      { id: 'I', label: 'CORP I', x: 395, y: 892, targetFloor: 'B', focusPoint: { x: 660, y: 1080 } },
      { id: 'AULA', label: 'AULA', x: 390, y: 998, targetFloor: 'B', focusPoint: { x: 660, y: 1080 } },
      { id: 'K', label: 'CORP K', x: 575, y: 996, targetFloor: 'P', focusPoint: { x: 1140, y: 450 } },
    ],
    mainEntrancePin: { x: 345, y: 845 },
  },
  {
    id: 'f',
    shortLabel: 'Corp F',
    code: 'C11',
    status: 'renovation',
    hasIndoorMap: true,
    isDetailed: false,
    floors: ['E1', 'P', 'B'],
    defaultFloor: 'P',
    nameKey: 'map.campus.buildings.f.name',
    subtitleKey: 'map.campus.buildings.f.subtitle',
    metaKey: 'map.campus.buildings.f.meta',
    searchKeywords: ['f', 'corp f', 'wing f', 'c11', 'bolta', 'boltă'],
    labelPos: { x: 390, y: 602 },
    center: { x: 390, y: 635 },
    renovationBadgePos: { x: 390, y: 656 },
    // PDF-faithful vertical N–S wing directly between Corp C and Corp G
    vertices: [
      { x: 345, y: 565 },
      { x: 435, y: 565 },
      { x: 435, y: 705 },
      { x: 345, y: 705 },
      { x: 345, y: 655 },
      { x: 330, y: 655 },
      { x: 330, y: 610 },
      { x: 345, y: 610 },
    ],
    pathData:
      'M 345 565 L 435 565 L 435 705 L 345 705 L 345 655 L 330 655 L 330 610 L 345 610 Z',
    interiorLinesPath: 'M 390 568 L 390 702 M 345 610 L 435 610 M 345 655 L 435 655',
    barrelVaultRect: { x: 336, y: 612, width: 94, height: 41 },
  },
  {
    id: 'd',
    shortLabel: 'Corp D',
    code: 'C5–C6',
    status: 'renovation',
    hasIndoorMap: true,
    isDetailed: false,
    floors: ['E4', 'E3', 'E2', 'E1', 'P'],
    defaultFloor: 'P',
    nameKey: 'map.campus.buildings.d.name',
    subtitleKey: 'map.campus.buildings.d.subtitle',
    metaKey: 'map.campus.buildings.d.meta',
    searchKeywords: ['d', 'corp d', 'wing d', 'c5', 'c6'],
    labelPos: { x: 640, y: 378 },
    center: { x: 640, y: 402 },
    renovationBadgePos: { x: 640, y: 432 },
    // PDF-faithful vertical N–S bar attached to East end of Corp C + C6 east stub
    vertices: [
      { x: 585, y: 310 },
      { x: 695, y: 310 },
      { x: 695, y: 375 },
      { x: 740, y: 375 },
      { x: 740, y: 435 },
      { x: 695, y: 435 },
      { x: 695, y: 495 },
      { x: 585, y: 495 },
    ],
    pathData:
      'M 585 310 L 695 310 L 695 375 L 740 375 L 740 435 L 695 435 L 695 495 L 585 495 Z',
    interiorLinesPath:
      'M 640 315 L 640 490 M 585 375 L 695 375 M 585 435 L 695 435',
  },
  {
    id: 'e',
    shortLabel: 'Corp E',
    code: 'C4',
    status: 'renovation',
    hasIndoorMap: true,
    isDetailed: false,
    floors: ['E1', 'P'],
    defaultFloor: 'P',
    nameKey: 'map.campus.buildings.e.name',
    subtitleKey: 'map.campus.buildings.e.subtitle',
    metaKey: 'map.campus.buildings.e.meta',
    searchKeywords: ['e', 'corp e', 'wing e', 'c4', 'hala', 'stand probe'],
    labelPos: { x: 632, y: 196 },
    center: { x: 632, y: 222 },
    renovationBadgePos: { x: 632, y: 245 },
    // PDF-faithful wide 3-bay NE industrial lab block
    vertices: [
      { x: 430, y: 135 },
      { x: 835, y: 135 },
      { x: 835, y: 310 },
      { x: 430, y: 310 },
    ],
    pathData: 'M 430 135 L 835 135 L 835 310 L 430 310 Z',
    interiorLinesPath:
      'M 565 135 L 565 268 M 700 135 L 700 268 M 430 268 L 835 268',
  },
  {
    id: 'abc',
    shortLabel: 'A · B · C',
    code: 'C8–C10',
    status: 'renovation',
    hasIndoorMap: true,
    isDetailed: false,
    floors: ['E2', 'E1', 'P', 'B'],
    defaultFloor: 'P',
    nameKey: 'map.campus.buildings.abc.name',
    subtitleKey: 'map.campus.buildings.abc.subtitle',
    metaKey: 'map.campus.buildings.abc.meta',
    searchKeywords: [
      'a', 'b', 'c', 'abc', 'corp a', 'corp b', 'corp c',
      'decanat', 'secretariat', 'electrotehnica', 'c8', 'c9', 'c10',
    ],
    labelPos: { x: 480, y: 416 },
    center: { x: 435, y: 410 },
    renovationBadgePos: { x: 480, y: 432 },
    // PDF-faithful A·B·C footprint (now marked in renovation alongside D, E, F):
    // Corp A square tower (x:315..420, y:285..385)
    // Corp B 45° SW wedge ((315,350)->(355,385)->(295,445)->(250,405))
    // Corp C horizontal W–E wing (x:345..585, y:385..465) + vertical south link wing (x:345..420, y:465..565)
    vertices: [
      { x: 315, y: 285 },
      { x: 420, y: 285 },
      { x: 420, y: 385 },
      { x: 585, y: 385 },
      { x: 585, y: 465 },
      { x: 420, y: 465 },
      { x: 420, y: 565 },
      { x: 345, y: 565 },
      { x: 345, y: 395 },
      { x: 295, y: 445 },
      { x: 250, y: 405 },
      { x: 315, y: 350 },
    ],
    pathData:
      'M 315 285 L 420 285 L 420 385 L 585 385 L 585 465 L 420 465 L 420 565 L 345 565 L 345 395 L 295 445 L 250 405 L 315 350 Z',
    interiorLinesPath:
      'M 315 338 L 420 338 M 368 285 L 368 385 M 345 425 L 585 425 M 382 465 L 382 565',
    subLabels: [
      { text: 'CORP A', x: 368, y: 338, size: 14.5 },
      { text: 'CORP B', x: 306, y: 398, size: 11.5 },
      { text: 'CORP C • DECANAT', x: 486, y: 410, size: 12.5 },
    ],
  },
  {
    id: 'incesa',
    shortLabel: 'INCESA',
    code: 'C17',
    status: 'landmark',
    hasIndoorMap: false,
    isDetailed: false,
    floors: ['E3', 'E2', 'E1', 'P', 'B'],
    defaultFloor: 'P',
    nameKey: 'map.campus.buildings.incesa.name',
    subtitleKey: 'map.campus.buildings.incesa.subtitle',
    metaKey: 'map.campus.buildings.incesa.meta',
    searchKeywords: ['incesa', 'cercetare', 'c17'],
    labelPos: { x: 278, y: 136 },
    center: { x: 270, y: 138 },
    // PDF-faithful wide NW block along B-dul Decebal
    vertices: [
      { x: 175, y: 80 },
      { x: 365, y: 80 },
      { x: 365, y: 195 },
      { x: 175, y: 195 },
    ],
    pathData: 'M 175 80 L 365 80 L 365 195 L 175 195 Z',
    interiorLinesPath: 'M 225 112 L 320 112 L 320 164 L 225 164 Z',
    solarPanelsRect: { x: 184, y: 92, width: 16, height: 92 },
  },
];

/* -------------------------------------------------------------------------- */
/*                      Schematic floor builders (1346.8×1392)                */
/* -------------------------------------------------------------------------- */

function buildCorpFFloor(floorId) {
  const isB = floorId === 'B';
  const isP = floorId === 'P';
  const prefix = floorId === 'B' ? 'FD' : floorId === 'P' ? 'F0' : 'F1';
  const hasSouthLink = isB || isP;

  const outlines = [
    hasSouthLink
      ? 'M 450 200 L 890 200 L 890 1120 L 725 1120 L 725 1210 L 615 1210 L 615 1120 L 450 1120 Z'
      : 'M 450 200 L 890 200 L 890 1120 L 450 1120 Z',
  ];

  // Arched west entrance projection on Parter (distinct barrel-vault hall visible on satellite)
  if (isP) {
    outlines.push('M 375 560 L 450 560 L 450 740 L 375 740 Z');
  }

  const corridorYEnd = hasSouthLink ? 1205 : 1110;
  const rooms = [
    makeRectRoom({
      id: `sch-f-${floorId}-corr`,
      code: `${prefix}-H`,
      name: isB ? 'Coridor Demisol Corp F' : isP ? 'Coridor Principal Corp F' : 'Coridor Etaj 1 Corp F',
      floor: floorId,
      wing: 'Corp F',
      type: 'corridor',
      isCorridor: true,
      buildingId: 'f',
      buildingStatus: 'renovation',
      x: 635,
      y: 210,
      w: 70,
      h: corridorYEnd - 210,
    }),
    // West bays (4)
    makeRectRoom({
      id: `sch-f-${floorId}-w1`,
      code: `${prefix}01`,
      name: isB ? `Spațiu Tehnic ${prefix}01` : `Laborator ${prefix}01`,
      floor: floorId,
      wing: 'Corp F',
      type: isB ? 'technical' : 'laboratory',
      buildingId: 'f',
      buildingStatus: 'renovation',
      x: 458,
      y: 208,
      w: 173,
      h: 218,
    }),
    makeRectRoom({
      id: `sch-f-${floorId}-w2`,
      code: `${prefix}02`,
      name: `Laborator ${prefix}02`,
      floor: floorId,
      wing: 'Corp F',
      type: 'laboratory',
      buildingId: 'f',
      buildingStatus: 'renovation',
      x: 458,
      y: 432,
      w: 173,
      h: 222,
    }),
    makeRectRoom({
      id: `sch-f-${floorId}-w3`,
      code: `${prefix}03`,
      name: isB ? `Spațiu Tehnic ${prefix}03` : `Laborator ${prefix}03`,
      floor: floorId,
      wing: 'Corp F',
      type: isB ? 'technical' : 'laboratory',
      buildingId: 'f',
      buildingStatus: 'renovation',
      x: 458,
      y: 660,
      w: 173,
      h: 222,
    }),
    makeRectRoom({
      id: `sch-f-${floorId}-w4`,
      code: `${prefix}04`,
      name: isB ? `Spațiu Tehnic ${prefix}04` : `Sală de Curs ${prefix}04`,
      floor: floorId,
      wing: 'Corp F',
      type: isB ? 'technical' : 'classroom',
      buildingId: 'f',
      buildingStatus: 'renovation',
      x: 458,
      y: 888,
      w: 173,
      h: 224,
    }),
    // East bays (4)
    makeRectRoom({
      id: `sch-f-${floorId}-e1`,
      code: `${prefix}05`,
      name: isB ? `Spațiu Tehnic ${prefix}05` : `Sală de Curs ${prefix}05`,
      floor: floorId,
      wing: 'Corp F',
      type: isB ? 'technical' : 'classroom',
      buildingId: 'f',
      buildingStatus: 'renovation',
      x: 709,
      y: 208,
      w: 173,
      h: 218,
    }),
    makeRectRoom({
      id: `sch-f-${floorId}-e2`,
      code: `${prefix}06`,
      name: isB ? `Spațiu Tehnic ${prefix}06` : `Birou / Cabinet ${prefix}06`,
      floor: floorId,
      wing: 'Corp F',
      type: isB ? 'technical' : 'office',
      buildingId: 'f',
      buildingStatus: 'renovation',
      x: 709,
      y: 432,
      w: 173,
      h: 222,
    }),
    makeRectRoom({
      id: `sch-f-${floorId}-e3`,
      code: 'WC',
      name: `Grup Sanitar Corp F (${floorId})`,
      floor: floorId,
      wing: 'Corp F',
      type: 'service',
      buildingId: 'f',
      buildingStatus: 'renovation',
      x: 709,
      y: 660,
      w: 173,
      h: 132,
    }),
    makeRectRoom({
      id: `sch-f-${floorId}-e4`,
      code: `${prefix}07`,
      name: isB ? `Spațiu Tehnic ${prefix}07` : `Sală de Seminar ${prefix}07`,
      floor: floorId,
      wing: 'Corp F',
      type: isB ? 'technical' : 'classroom',
      buildingId: 'f',
      buildingStatus: 'renovation',
      x: 709,
      y: 798,
      w: 173,
      h: 314,
    }),
  ];

  // Signature vaulted entrance hall on Corp F Parter
  if (isP) {
    rooms.push(
      makeRectRoom({
        id: 'sch-f-P-f000',
        code: 'F000',
        name: 'Hol Intrare cu Boltă',
        floor: 'P',
        wing: 'Corp F',
        type: 'entrance',
        buildingId: 'f',
        buildingStatus: 'renovation',
        x: 381,
        y: 568,
        w: 72,
        h: 164,
      })
    );
  }

  const wallsPath = [
    'M 635 200 L 635 1120',
    'M 705 200 L 705 1120',
    'M 450 429 L 635 429 M 705 429 L 890 429',
    'M 450 657 L 635 657 M 705 657 L 890 657',
    'M 450 885 L 635 885',
    'M 705 795 L 890 795',
    hasSouthLink ? 'M 615 1120 L 615 1210 M 725 1120 L 725 1210' : '',
    isP ? 'M 375 560 L 450 560 M 375 740 L 450 740' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const targetFloors = ['B', 'P', 'E1'].filter((f) => f !== floorId);
  const direction = floorId === 'B' ? 'up' : floorId === 'E1' ? 'down' : 'both';
  const stairs = [
    makeStair({
      id: `stair-F-${floorId}-N`,
      floor: floorId,
      x: 670,
      y: 268,
      label: 'SC-N',
      direction,
      targetFloors,
      name: 'Scară Corp F Nord',
      description: 'Acces între Demisol, Parter și Etaj 1 (schematic)',
    }),
    makeStair({
      id: `stair-F-${floorId}-S`,
      floor: floorId,
      x: 670,
      y: 1055,
      label: 'SC-S',
      direction,
      targetFloors,
      name: 'Scară Corp F Sud',
      description: 'Acces spre legătura cu Corp G (schematic)',
    }),
  ];

  const watermarks = [
    { key: 'Corp C', x: 670, y: 122 },
    { key: 'Corp F', x: 670, y: 162 },
  ];
  if (hasSouthLink) {
    watermarks.push({ key: 'Corp G', x: 670, y: 1255 });
  }

  return { outlines, wallsPath, rooms, stairs, watermarks };
}

function buildCorpDFloor(floorId) {
  const floorIdx = ['P', 'E1', 'E2', 'E3', 'E4'].indexOf(floorId);
  const isP = floorId === 'P';
  const isE1 = floorId === 'E1';
  const prefix = isP ? 'D0' : `D${floorIdx}`;

  const outlines = [
    isP
      ? 'M 75 645 L 140 645 L 140 480 L 1030 480 L 1030 370 L 1200 370 L 1200 880 L 140 880 L 140 715 L 75 715 Z'
      : isE1
        ? 'M 75 645 L 140 645 L 140 480 L 1200 480 L 1200 880 L 140 880 L 140 715 L 75 715 Z'
        : 'M 140 480 L 1200 480 L 1200 880 L 140 880 Z',
  ];

  const rooms = [
    makeRectRoom({
      id: `sch-d-${floorId}-corr`,
      code: `${prefix}-H`,
      name: `Coridor Central Corp D (${floorId})`,
      floor: floorId,
      wing: 'Corp D',
      type: 'corridor',
      isCorridor: true,
      buildingId: 'd',
      buildingStatus: 'renovation',
      x: isP || isE1 ? 82 : 148,
      y: 645,
      w: isP || isE1 ? 1110 : 1044,
      h: 70,
    }),
  ];

  const bayStarts = [148, 356, 566, 776, 986];
  const bayWidths = [202, 204, 204, 204, 206];
  bayStarts.forEach((bx, i) => {
    const num = String(i + 1).padStart(2, '0');
    rooms.push(
      makeRectRoom({
        id: `sch-d-${floorId}-n${i + 1}`,
        code: `${prefix}${num}`,
        name: i === 2 ? `Sală de Curs ${prefix}${num}` : `Laborator ${prefix}${num}`,
        floor: floorId,
        wing: 'Corp D',
        type: i === 2 ? 'classroom' : 'laboratory',
        buildingId: 'd',
        buildingStatus: 'renovation',
        x: bx,
        y: 488,
        w: bayWidths[i],
        h: 152,
      })
    );
  });

  bayStarts.forEach((bx, i) => {
    const num = String(i + 6).padStart(2, '0');
    if (i === 4) {
      rooms.push(
        makeRectRoom({
          id: `sch-d-${floorId}-wc`,
          code: 'WC',
          name: `Grup Sanitar Corp D (${floorId})`,
          floor: floorId,
          wing: 'Corp D',
          type: 'service',
          buildingId: 'd',
          buildingStatus: 'renovation',
          x: bx,
          y: 720,
          w: bayWidths[i],
          h: 152,
        })
      );
    } else {
      rooms.push(
        makeRectRoom({
          id: `sch-d-${floorId}-s${i + 1}`,
          code: `${prefix}${num}`,
          name: i % 2 === 0 ? `Sală de Seminar ${prefix}${num}` : `Laborator ${prefix}${num}`,
          floor: floorId,
          wing: 'Corp D',
          type: i % 2 === 0 ? 'classroom' : 'laboratory',
          buildingId: 'd',
          buildingStatus: 'renovation',
          x: bx,
          y: 720,
          w: bayWidths[i],
          h: 152,
        })
      );
    }
  });

  if (isP) {
    rooms.push(
      makeRectRoom({
        id: 'sch-d-P-c6',
        code: 'C6',
        name: 'Anexă Tehnică C6 (Corp D)',
        floor: 'P',
        wing: 'Corp D',
        type: 'technical',
        buildingId: 'd',
        buildingStatus: 'renovation',
        x: 1038,
        y: 378,
        w: 154,
        h: 102,
      })
    );
  }

  const wallsPath = [
    'M 140 645 L 1200 645 M 140 715 L 1200 715',
    'M 353 480 L 353 645 M 563 480 L 563 645 M 773 480 L 773 645 M 983 480 L 983 645',
    'M 353 715 L 353 880 M 563 715 L 563 880 M 773 715 L 773 880 M 983 715 L 983 880',
    isP ? 'M 1030 370 L 1030 480 L 1200 480' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const targetFloors = ['P', 'E1', 'E2', 'E3', 'E4'].filter((f) => f !== floorId);
  const direction = floorId === 'P' ? 'up' : floorId === 'E4' ? 'down' : 'both';
  const stairs = [
    makeStair({
      id: `stair-D-${floorId}-W`,
      floor: floorId,
      x: 205,
      y: 680,
      label: 'SC-V',
      direction,
      targetFloors,
      name: 'Scară Corp D Vest',
      description: 'Acces între Parter și Etajele 1–4 (schematic)',
    }),
    makeStair({
      id: `stair-D-${floorId}-E`,
      floor: floorId,
      x: 1120,
      y: 680,
      label: 'SC-E',
      direction,
      targetFloors,
      name: 'Scară Corp D Est',
      description: 'Acces între Parter și Etajele 1–4 (schematic)',
    }),
  ];

  const watermarks = [
    { key: 'Corp D', x: 670, y: 425 },
    { key: 'Corp E', x: 1120, y: 315 },
  ];
  if (isP || isE1) {
    watermarks.push({ key: 'Corp C', x: 100, y: 610 });
  }

  return { outlines, wallsPath, rooms, stairs, watermarks };
}

function buildCorpEFloor(floorId) {
  const isP = floorId === 'P';
  if (isP) {
    const outlines = [rectPath(180, 270, 980, 800)];
    const rooms = [
      makeRectRoom({
        id: 'sch-e-P-corr',
        code: 'E0-H',
        name: 'Coridor Distribuție Corp E',
        floor: 'P',
        wing: 'Corp E',
        type: 'corridor',
        isCorridor: true,
        buildingId: 'e',
        buildingStatus: 'renovation',
        x: 370,
        y: 830,
        w: 780,
        h: 65,
      }),
      makeRectRoom({
        id: 'sch-e-P-h1',
        code: 'E-H1',
        name: 'Hală Laborator / Stand Probe 1',
        floor: 'P',
        wing: 'Corp E',
        type: 'laboratory',
        buildingId: 'e',
        buildingStatus: 'renovation',
        x: 378,
        y: 280,
        w: 248,
        h: 540,
      }),
      makeRectRoom({
        id: 'sch-e-P-h2',
        code: 'E-H2',
        name: 'Hală Laborator / Stand Probe 2',
        floor: 'P',
        wing: 'Corp E',
        type: 'laboratory',
        buildingId: 'e',
        buildingStatus: 'renovation',
        x: 636,
        y: 280,
        w: 248,
        h: 540,
      }),
      makeRectRoom({
        id: 'sch-e-P-h3',
        code: 'E-H3',
        name: 'Hală Laborator / Stand Probe 3',
        floor: 'P',
        wing: 'Corp E',
        type: 'laboratory',
        buildingId: 'e',
        buildingStatus: 'renovation',
        x: 894,
        y: 280,
        w: 256,
        h: 540,
      }),
      makeRectRoom({
        id: 'sch-e-P-w1',
        code: 'E001',
        name: 'Laborator E001',
        floor: 'P',
        wing: 'Corp E',
        type: 'laboratory',
        buildingId: 'e',
        buildingStatus: 'renovation',
        x: 190,
        y: 280,
        w: 175,
        h: 250,
      }),
      makeRectRoom({
        id: 'sch-e-P-w2',
        code: 'E002',
        name: 'Birou / Atelier E002',
        floor: 'P',
        wing: 'Corp E',
        type: 'office',
        buildingId: 'e',
        buildingStatus: 'renovation',
        x: 190,
        y: 540,
        w: 175,
        h: 280,
      }),
      makeRectRoom({
        id: 'sch-e-P-s1',
        code: 'E003',
        name: 'Laborator E003',
        floor: 'P',
        wing: 'Corp E',
        type: 'laboratory',
        buildingId: 'e',
        buildingStatus: 'renovation',
        x: 190,
        y: 902,
        w: 290,
        h: 158,
      }),
      makeRectRoom({
        id: 'sch-e-P-s2',
        code: 'E004',
        name: 'Birou E004',
        floor: 'P',
        wing: 'Corp E',
        type: 'office',
        buildingId: 'e',
        buildingStatus: 'renovation',
        x: 490,
        y: 902,
        w: 260,
        h: 158,
      }),
      makeRectRoom({
        id: 'sch-e-P-s3',
        code: 'E005',
        name: 'Sală Seminar E005',
        floor: 'P',
        wing: 'Corp E',
        type: 'classroom',
        buildingId: 'e',
        buildingStatus: 'renovation',
        x: 760,
        y: 902,
        w: 220,
        h: 158,
      }),
      makeRectRoom({
        id: 'sch-e-P-wc',
        code: 'WC',
        name: 'Grup Sanitar Corp E (P)',
        floor: 'P',
        wing: 'Corp E',
        type: 'service',
        buildingId: 'e',
        buildingStatus: 'renovation',
        x: 990,
        y: 902,
        w: 160,
        h: 158,
      }),
    ];

    const wallsPath =
      'M 370 270 L 370 895 M 631 270 L 631 825 M 889 270 L 889 825 M 370 828 L 1160 828 M 180 898 L 1160 898 M 180 535 L 370 535 M 485 898 L 485 1070 M 755 898 L 755 1070 M 985 898 L 985 1070';

    const stairs = [
      makeStair({
        id: 'stair-E-P-W',
        floor: 'P',
        x: 370,
        y: 862,
        label: 'SC-V',
        direction: 'up',
        targetFloors: ['E1'],
        name: 'Scară Corp E Vest',
        description: 'Urcare spre mezaninul Etaj 1 (schematic)',
      }),
      makeStair({
        id: 'stair-E-P-E',
        floor: 'P',
        x: 1090,
        y: 862,
        label: 'SC-E',
        direction: 'up',
        targetFloors: ['E1'],
        name: 'Scară Corp E Est',
        description: 'Urcare spre Etaj 1 (schematic)',
      }),
    ];

    return {
      outlines,
      wallsPath,
      rooms,
      stairs,
      watermarks: [{ key: 'Corp E', x: 670, y: 222 }],
    };
  }

  // E1: L-shaped mezzanine (west strip + south strip), leaving double-height halls visible as ghost underlay
  const outlines = [
    'M 180 270 L 460 270 L 460 830 L 1160 830 L 1160 1070 L 180 1070 Z',
  ];
  const rooms = [
    makeRectRoom({
      id: 'sch-e-E1-corr',
      code: 'E1-H',
      name: 'Coridor Mezanin Etaj 1 Corp E',
      floor: 'E1',
      wing: 'Corp E',
      type: 'corridor',
      isCorridor: true,
      buildingId: 'e',
      buildingStatus: 'renovation',
      x: 370,
      y: 836,
      w: 780,
      h: 62,
    }),
    makeRectRoom({
      id: 'sch-e-E1-w1',
      code: 'E101',
      name: 'Laborator E101',
      floor: 'E1',
      wing: 'Corp E',
      type: 'laboratory',
      buildingId: 'e',
      buildingStatus: 'renovation',
      x: 190,
      y: 280,
      w: 262,
      h: 260,
    }),
    makeRectRoom({
      id: 'sch-e-E1-w2',
      code: 'E102',
      name: 'Birou / Laborator E102',
      floor: 'E1',
      wing: 'Corp E',
      type: 'office',
      buildingId: 'e',
      buildingStatus: 'renovation',
      x: 190,
      y: 550,
      w: 262,
      h: 274,
    }),
    makeRectRoom({
      id: 'sch-e-E1-s1',
      code: 'E103',
      name: 'Sală Curs E103',
      floor: 'E1',
      wing: 'Corp E',
      type: 'classroom',
      buildingId: 'e',
      buildingStatus: 'renovation',
      x: 190,
      y: 904,
      w: 290,
      h: 156,
    }),
    makeRectRoom({
      id: 'sch-e-E1-s2',
      code: 'E104',
      name: 'Laborator E104',
      floor: 'E1',
      wing: 'Corp E',
      type: 'laboratory',
      buildingId: 'e',
      buildingStatus: 'renovation',
      x: 490,
      y: 904,
      w: 260,
      h: 156,
    }),
    makeRectRoom({
      id: 'sch-e-E1-s3',
      code: 'E105',
      name: 'Cabinet E105',
      floor: 'E1',
      wing: 'Corp E',
      type: 'cabinet',
      buildingId: 'e',
      buildingStatus: 'renovation',
      x: 760,
      y: 904,
      w: 220,
      h: 156,
    }),
    makeRectRoom({
      id: 'sch-e-E1-wc',
      code: 'WC',
      name: 'Grup Sanitar Corp E (E1)',
      floor: 'E1',
      wing: 'Corp E',
      type: 'service',
      buildingId: 'e',
      buildingStatus: 'renovation',
      x: 990,
      y: 904,
      w: 160,
      h: 156,
    }),
  ];

  const wallsPath =
    'M 180 545 L 460 545 M 180 900 L 1160 900 M 485 900 L 485 1070 M 755 900 L 755 1070 M 985 900 L 985 1070';

  const stairs = [
    makeStair({
      id: 'stair-E-E1-W',
      floor: 'E1',
      x: 370,
      y: 866,
      label: 'SC-V',
      direction: 'down',
      targetFloors: ['P'],
      name: 'Scară Corp E Vest',
      description: 'Coborâre la Parter (schematic)',
    }),
    makeStair({
      id: 'stair-E-E1-E',
      floor: 'E1',
      x: 1090,
      y: 866,
      label: 'SC-E',
      direction: 'down',
      targetFloors: ['P'],
      name: 'Scară Corp E Est',
      description: 'Coborâre la Parter (schematic)',
    }),
  ];

  return {
    outlines,
    wallsPath,
    rooms,
    stairs,
    watermarks: [{ key: 'Corp E', x: 670, y: 222 }],
  };
}

function buildABCFloor(floorId) {
  const bPoly = [
    [270, 900],
    [420, 900],
    [575, 1055],
    [455, 1175],
    [270, 990],
  ];

  if (floorId === 'E2') {
    const outlines = [rectPath(240, 580, 340, 320)];
    const rooms = [
      makeRectRoom({
        id: 'sch-abc-E2-hall',
        code: 'A2-H',
        name: 'Hol Etaj 2 Corp A',
        floor: 'E2',
        wing: 'Corp A',
        type: 'corridor',
        isCorridor: true,
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 335,
        y: 675,
        w: 155,
        h: 120,
      }),
      makeRectRoom({
        id: 'sch-abc-E2-a201',
        code: 'A201',
        name: 'Laborator A201',
        floor: 'E2',
        wing: 'Corp A',
        type: 'laboratory',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 248,
        y: 802,
        w: 162,
        h: 90,
      }),
      makeRectRoom({
        id: 'sch-abc-E2-a202',
        code: 'A202',
        name: 'Laborator A202',
        floor: 'E2',
        wing: 'Corp A',
        type: 'laboratory',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 416,
        y: 802,
        w: 156,
        h: 90,
      }),
      makeRectRoom({
        id: 'sch-abc-E2-a203',
        code: 'A203',
        name: 'Sală Curs A203',
        floor: 'E2',
        wing: 'Corp A',
        type: 'classroom',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 248,
        y: 588,
        w: 224,
        h: 82,
      }),
      makeRectRoom({
        id: 'sch-abc-E2-wc',
        code: 'WC',
        name: 'Grup Sanitar Corp A (E2)',
        floor: 'E2',
        wing: 'Corp A',
        type: 'service',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 478,
        y: 588,
        w: 94,
        h: 207,
      }),
    ];
    const wallsPath = 'M 240 673 L 475 673 M 240 798 L 580 798 M 475 580 L 475 798 M 413 798 L 413 900';
    const stairs = [
      makeStair({
        id: 'stair-ABC-E2-A1',
        floor: 'E2',
        x: 288,
        y: 735,
        label: 'A-SC1',
        direction: 'down',
        targetFloors: ['B', 'P', 'E1'],
        name: 'Scară Corp A',
        description: 'Coborâre către Etaj 1, Parter și Demisol (schematic)',
      }),
      makeStair({
        id: 'stair-ABC-E2-A2',
        floor: 'E2',
        x: 412,
        y: 735,
        label: 'A-SC2',
        direction: 'down',
        targetFloors: ['B', 'P', 'E1'],
        name: 'Scară Centrală Corp A',
        description: 'Coborâre către Etaj 1, Parter și Demisol (schematic)',
      }),
    ];
    return {
      outlines,
      wallsPath,
      rooms,
      stairs,
      watermarks: [{ key: 'Corp A', x: 410, y: 540 }],
    };
  }

  const isB = floorId === 'B';
  const isP = floorId === 'P';

  const outlines = [
    'M 580 150 L 860 150 L 860 740 L 1140 740 L 1140 920 L 580 920 L 580 900 L 240 900 L 240 580 L 580 580 Z',
    pointsToPath(bPoly),
  ];

  const rooms = [
    makeRectRoom({
      id: `sch-abc-${floorId}-ahall`,
      code: isB ? 'AD-H' : isP ? 'A0-H' : 'A1-H',
      name: `Hol Corp A (${floorId})`,
      floor: floorId,
      wing: 'Corp A',
      type: 'corridor',
      isCorridor: true,
      buildingId: 'abc',
      buildingStatus: 'renovation',
      x: 330,
      y: 676,
      w: 155,
      h: 120,
    }),
    makeRectRoom({
      id: `sch-abc-${floorId}-ccorr`,
      code: isB ? 'CD-H' : isP ? 'C0-H' : 'C1-H',
      name: `Coridor Corp C (${floorId})`,
      floor: floorId,
      wing: 'Corp C',
      type: 'corridor',
      isCorridor: true,
      buildingId: 'abc',
      buildingStatus: 'renovation',
      x: 700,
      y: 160,
      w: 56,
      h: 590,
    }),
    makeRectRoom({
      id: `sch-abc-${floorId}-ecorr`,
      code: isB ? 'CE-H' : isP ? 'C0-E' : 'C1-E',
      name: `Hol Aripa Est (${floorId})`,
      floor: floorId,
      wing: 'Corp C',
      type: 'corridor',
      isCorridor: true,
      buildingId: 'abc',
      buildingStatus: 'renovation',
      x: 586,
      y: 748,
      w: 546,
      h: 58,
    }),
    makePolyRoom({
      id: `sch-abc-${floorId}-amf`,
      code: 'AMF-B',
      name: 'Amfiteatrul Corp B',
      floor: floorId,
      wing: 'Corp B',
      type: 'amphitheatre',
      buildingId: 'abc',
      buildingStatus: 'renovation',
      points: bPoly,
      labelPos: { x: 416, y: 1030 },
    }),
    makeRectRoom({
      id: `sch-abc-${floorId}-awc`,
      code: 'WC',
      name: `Grup Sanitar Corp A (${floorId})`,
      floor: floorId,
      wing: 'Corp A',
      type: 'service',
      buildingId: 'abc',
      buildingStatus: 'renovation',
      x: 492,
      y: 588,
      w: 82,
      h: 204,
    }),
  ];

  if (isB) {
    rooms.push(
      makeRectRoom({
        id: 'sch-abc-B-a1',
        code: 'AD01',
        name: 'Laborator AD01',
        floor: 'B',
        wing: 'Corp A',
        type: 'laboratory',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 248,
        y: 588,
        w: 236,
        h: 82,
      }),
      makeRectRoom({
        id: 'sch-abc-B-a2',
        code: 'AD02',
        name: 'Laborator AD02',
        floor: 'B',
        wing: 'Corp A',
        type: 'laboratory',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 248,
        y: 802,
        w: 326,
        h: 90,
      }),
      makeRectRoom({
        id: 'sch-abc-B-c1',
        code: 'CD01',
        name: 'Subsol Tehnic & Laboratoare Corp C',
        floor: 'B',
        wing: 'Corp C',
        type: 'technical',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 588,
        y: 158,
        w: 106,
        h: 582,
      }),
      makeRectRoom({
        id: 'sch-abc-B-c2',
        code: 'CD02',
        name: 'Spațiu Tehnic Corp C',
        floor: 'B',
        wing: 'Corp C',
        type: 'technical',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 762,
        y: 158,
        w: 90,
        h: 582,
      }),
      makeRectRoom({
        id: 'sch-abc-B-c3',
        code: 'CD03',
        name: 'Laborator Subsol Est',
        floor: 'B',
        wing: 'Corp C',
        type: 'laboratory',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 588,
        y: 812,
        w: 544,
        h: 100,
      })
    );
  } else if (isP) {
    rooms.push(
      makeRectRoom({
        id: 'sch-abc-P-a006',
        code: 'A006',
        name: 'Sală Curs A006',
        floor: 'P',
        wing: 'Corp A',
        type: 'classroom',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 248,
        y: 588,
        w: 236,
        h: 82,
      }),
      makeRectRoom({
        id: 'sch-abc-P-a002',
        code: 'A002',
        name: 'Sală / Hol A002',
        floor: 'P',
        wing: 'Corp A',
        type: 'classroom',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 248,
        y: 802,
        w: 326,
        h: 90,
      }),
      makeRectRoom({
        id: 'sch-abc-P-c018',
        code: 'C018',
        name: 'Laborator C018',
        floor: 'P',
        wing: 'Corp C',
        type: 'laboratory',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 588,
        y: 158,
        w: 106,
        h: 185,
      }),
      makeRectRoom({
        id: 'sch-abc-P-c017',
        code: 'C017',
        name: 'Laborator C017',
        floor: 'P',
        wing: 'Corp C',
        type: 'laboratory',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 588,
        y: 350,
        w: 106,
        h: 190,
      }),
      makeRectRoom({
        id: 'sch-abc-P-c016',
        code: 'C016',
        name: 'Laborator C016',
        floor: 'P',
        wing: 'Corp C',
        type: 'laboratory',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 588,
        y: 547,
        w: 106,
        h: 193,
      }),
      makeRectRoom({
        id: 'sch-abc-P-c024',
        code: 'C024',
        name: 'Cabinet C024',
        floor: 'P',
        wing: 'Corp C',
        type: 'cabinet',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 762,
        y: 158,
        w: 90,
        h: 185,
      }),
      makeRectRoom({
        id: 'sch-abc-P-c022',
        code: 'C022',
        name: 'Cabinet C022',
        floor: 'P',
        wing: 'Corp C',
        type: 'cabinet',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 762,
        y: 350,
        w: 90,
        h: 190,
      }),
      makeRectRoom({
        id: 'sch-abc-P-c020',
        code: 'C020',
        name: 'Cabinet C020',
        floor: 'P',
        wing: 'Corp C',
        type: 'cabinet',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 762,
        y: 547,
        w: 90,
        h: 193,
      }),
      makeRectRoom({
        id: 'sch-abc-P-sec',
        code: 'C008',
        name: 'Secretariat',
        floor: 'P',
        wing: 'Corp C',
        type: 'office',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 588,
        y: 812,
        w: 220,
        h: 100,
      }),
      makeRectRoom({
        id: 'sch-abc-P-prod',
        code: 'C007',
        name: 'Prodecani',
        floor: 'P',
        wing: 'Corp C',
        type: 'office',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 814,
        y: 812,
        w: 154,
        h: 100,
      }),
      makeRectRoom({
        id: 'sch-abc-P-dec',
        code: 'C004',
        name: 'Decanat',
        floor: 'P',
        wing: 'Corp C',
        type: 'office',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 974,
        y: 812,
        w: 158,
        h: 100,
      })
    );
  } else {
    rooms.push(
      makeRectRoom({
        id: 'sch-abc-E1-a102',
        code: 'A102',
        name: 'Laborator A102',
        floor: 'E1',
        wing: 'Corp A',
        type: 'laboratory',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 248,
        y: 588,
        w: 236,
        h: 82,
      }),
      makeRectRoom({
        id: 'sch-abc-E1-a101',
        code: 'A101',
        name: 'Sală Curs A101',
        floor: 'E1',
        wing: 'Corp A',
        type: 'classroom',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 248,
        y: 802,
        w: 326,
        h: 90,
      }),
      makeRectRoom({
        id: 'sch-abc-E1-c106',
        code: 'C106',
        name: 'Laborator C106',
        floor: 'E1',
        wing: 'Corp C',
        type: 'laboratory',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 588,
        y: 158,
        w: 106,
        h: 195,
      }),
      makeRectRoom({
        id: 'sch-abc-E1-c105',
        code: 'C105',
        name: 'Sală Curs C105',
        floor: 'E1',
        wing: 'Corp C',
        type: 'classroom',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 588,
        y: 360,
        w: 106,
        h: 185,
      }),
      makeRectRoom({
        id: 'sch-abc-E1-c104',
        code: 'C104',
        name: 'Laborator C104',
        floor: 'E1',
        wing: 'Corp C',
        type: 'laboratory',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 588,
        y: 552,
        w: 106,
        h: 188,
      }),
      makeRectRoom({
        id: 'sch-abc-E1-c112',
        code: 'C112',
        name: 'Cabinet C112',
        floor: 'E1',
        wing: 'Corp C',
        type: 'cabinet',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 762,
        y: 158,
        w: 90,
        h: 195,
      }),
      makeRectRoom({
        id: 'sch-abc-E1-c110',
        code: 'C110',
        name: 'Cabinet C110',
        floor: 'E1',
        wing: 'Corp C',
        type: 'cabinet',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 762,
        y: 360,
        w: 90,
        h: 185,
      }),
      makeRectRoom({
        id: 'sch-abc-E1-c108',
        code: 'C108',
        name: 'Cabinet C108',
        floor: 'E1',
        wing: 'Corp C',
        type: 'cabinet',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 762,
        y: 552,
        w: 90,
        h: 188,
      }),
      makeRectRoom({
        id: 'sch-abc-E1-c103',
        code: 'C103',
        name: 'Laborator C103',
        floor: 'E1',
        wing: 'Corp C',
        type: 'laboratory',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 588,
        y: 812,
        w: 270,
        h: 100,
      }),
      makeRectRoom({
        id: 'sch-abc-E1-c102',
        code: 'C102',
        name: 'Laborator C102',
        floor: 'E1',
        wing: 'Corp C',
        type: 'laboratory',
        buildingId: 'abc',
        buildingStatus: 'renovation',
        x: 864,
        y: 812,
        w: 268,
        h: 100,
      })
    );
  }

  const wallsPath = [
    'M 240 673 L 490 673 M 240 798 L 580 798 M 488 580 L 488 798',
    'M 697 150 L 697 745 M 759 150 L 759 745',
    'M 580 347 L 697 347 M 580 544 L 697 544',
    'M 759 347 L 860 347 M 759 544 L 860 544',
    'M 580 809 L 1140 809',
  ].join(' ');

  const allFloorsABC = ['B', 'P', 'E1', 'E2'];
  const stairTargetsA = allFloorsABC.filter((f) => f !== floorId);
  const stairTargetsC = ['B', 'P', 'E1'].filter((f) => f !== floorId);
  const dirA = floorId === 'B' ? 'up' : 'both';
  const dirC = floorId === 'B' ? 'up' : floorId === 'E1' ? 'down' : 'both';

  const stairs = [
    makeStair({
      id: `stair-ABC-${floorId}-A1`,
      floor: floorId,
      x: 288,
      y: 735,
      label: 'A-SC1',
      direction: dirA,
      targetFloors: stairTargetsA,
      name: 'Scară Corp A',
      description: 'Acces între Demisol, Parter, Etaj 1 și Etaj 2 (schematic)',
    }),
    makeStair({
      id: `stair-ABC-${floorId}-A2`,
      floor: floorId,
      x: 412,
      y: 735,
      label: 'A-SC2',
      direction: dirA,
      targetFloors: stairTargetsA,
      name: 'Scară Centrală Corp A',
      description: 'Acces între Demisol, Parter, Etaj 1 și Etaj 2 (schematic)',
    }),
    makeStair({
      id: `stair-ABC-${floorId}-C1`,
      floor: floorId,
      x: 728,
      y: 235,
      label: 'C-SC1',
      direction: dirC,
      targetFloors: stairTargetsC,
      name: 'Scară Corp C Nord',
      description: 'Acces între Demisol, Parter și Etaj 1 (schematic)',
    }),
  ];

  const watermarks = [
    { key: 'Corp A', x: 410, y: 540 },
    { key: 'Corp B', x: 245, y: 1120 },
    { key: 'Corp C', x: 720, y: 115 },
    { key: 'Corp D', x: 720, y: 65 },
    { key: 'Corp F', x: 1135, y: 695 },
  ];

  return { outlines, wallsPath, rooms, stairs, watermarks };
}

export const BUILDING_SCHEMATIC_FLOORS = {
  f: {
    floorOrder: ['B', 'P', 'E1'],
    floors: {
      B: buildCorpFFloor('B'),
      P: buildCorpFFloor('P'),
      E1: buildCorpFFloor('E1'),
    },
  },
  d: {
    floorOrder: ['P', 'E1', 'E2', 'E3', 'E4'],
    floors: {
      P: buildCorpDFloor('P'),
      E1: buildCorpDFloor('E1'),
      E2: buildCorpDFloor('E2'),
      E3: buildCorpDFloor('E3'),
      E4: buildCorpDFloor('E4'),
    },
  },
  e: {
    floorOrder: ['P', 'E1'],
    floors: {
      P: buildCorpEFloor('P'),
      E1: buildCorpEFloor('E1'),
    },
  },
  abc: {
    floorOrder: ['B', 'P', 'E1', 'E2'],
    floors: {
      B: buildABCFloor('B'),
      P: buildABCFloor('P'),
      E1: buildABCFloor('E1'),
      E2: buildABCFloor('E2'),
    },
  },
};

const SCHEMATIC_OUTLINE_MAPS = {};
for (const [bId, config] of Object.entries(BUILDING_SCHEMATIC_FLOORS)) {
  const map = {};
  for (const [fId, fData] of Object.entries(config.floors)) {
    map[fId] = fData.outlines;
  }
  SCHEMATIC_OUTLINE_MAPS[bId] = map;
}

export function getBuildingById(buildingId) {
  return CAMPUS_BUILDINGS.find((b) => b.id === buildingId) || null;
}

export function getBuildingFloorData(buildingId, floorId) {
  const config = BUILDING_SCHEMATIC_FLOORS[buildingId];
  if (!config) return null;
  const targetFloor = config.floors[floorId] ? floorId : config.floorOrder[0];
  const floorData = config.floors[targetFloor];
  if (!floorData) return null;
  const outlines = floorData.outlines || [];
  return {
    floorOrder: config.floorOrder,
    floorId: targetFloor,
    outlineMap: SCHEMATIC_OUTLINE_MAPS[buildingId] || {},
    outlines,
    boundsPoints: computeOutlineBoundsPoints(outlines),
    wallsPath: floorData.wallsPath || null,
    watermarks: floorData.watermarks || [],
    rooms: floorData.rooms || [],
    stairs: floorData.stairs || [],
  };
}

export function searchCampusBuildings(query, t) {
  if (!query || !query.trim()) return [];
  const q = query.trim().toLowerCase();
  const tr = typeof t === 'function' ? t : (k) => k;
  const matches = [];
  for (const b of CAMPUS_BUILDINGS) {
    const localizedName = tr(b.nameKey).toLowerCase();
    const localizedSub = tr(b.subtitleKey).toLowerCase();
    const haystack = [
      b.id,
      b.shortLabel.toLowerCase(),
      b.code.toLowerCase(),
      localizedName,
      localizedSub,
      ...(b.searchKeywords || []),
    ];
    if (haystack.some((token) => token.includes(q))) {
      matches.push(b);
    }
  }
  return matches.slice(0, 2);
}

export default {
  CAMPUS_DIMENSIONS,
  CAMPUS_GROUNDS,
  CAMPUS_BUILDINGS,
  BUILDING_SCHEMATIC_FLOORS,
  getBuildingById,
  getBuildingFloorData,
  searchCampusBuildings,
};
