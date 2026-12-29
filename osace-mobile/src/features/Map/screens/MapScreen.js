import React, { useState, useEffect, useRef, useLayoutEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  Alert,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { useAuth } from '../../Auth/AuthContext';
import { useResponsiveLayout, MAX_UI_FONT_SCALE } from '../../../utils/responsive';
import InteractiveMap from '../components/InteractiveMap';
import CampusOverviewMap from '../components/CampusOverviewMap';
import CampusBuildingSheet from '../components/CampusBuildingSheet';
import BuildingSelectorBar from '../components/BuildingSelectorBar';
import FloorSelector, { getFloorLabel } from '../components/FloorSelector';
import RoomSearchBar, { localizeRoomName } from '../components/RoomSearchBar';
import RoomDetailsSheet from '../components/RoomDetailsSheet';
import StairDetailsSheet from '../components/StairDetailsSheet';
import NavigationBanner from '../components/NavigationBanner';
import useSavedRooms from '../hooks/useSavedRooms';
import { findPath } from '../data/navigationGraph';
import { getRoomById, getRoomByCode } from '../data/buildingData';
import { getBuildingById, getBuildingFloorData } from '../data/campusBuildingsData';

const MapScreen = ({ navigation, route }) => {
  const { colors, isDark } = useThemeColor();
  const { t, language } = useTranslation();
  const { user } = useAuth();
  const { isSmallPhone } = useResponsiveLayout();
  const isAdmin = user?.role === 'admin';
  const [viewMode, setViewMode] = useState('indoor');
  const [activeBuildingId, setActiveBuildingId] = useState('ghijk');
  const [selectedCampusSelection, setSelectedCampusSelection] = useState(null);
  const [activeFloor, setActiveFloor] = useState('B');
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [selectedStair, setSelectedStair] = useState(null);
  const [activeRoute, setActiveRoute] = useState(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [startPoint, setStartPoint] = useState(null);
  const [showWalls, setShowWalls] = useState(true);
  const [showUnderlay, setShowUnderlay] = useState(true);
  const [showDebugGraph, setShowDebugGraph] = useState(false);
  const [showDebugNodes, setShowDebugNodes] = useState(true);
  const [debugTapCoords, setDebugTapCoords] = useState(null);
  const [selectedDebugNode, setSelectedDebugNode] = useState(null);
  const mapRef = useRef(null);
  const campusMapRef = useRef(null);
  const focusTimerRef = useRef(null);

  const {
    favoriteRooms,
    recentRooms,
    isFavorite,
    toggleFavorite,
    addRecentRoom,
    clearRecentRooms,
  } = useSavedRooms(user?.id);

  const activeBuilding = useMemo(() => getBuildingById(activeBuildingId), [activeBuildingId]);
  const isDefaultBuilding = activeBuildingId === 'ghijk';

  const scheduleFocus = useCallback((fn, delayMs) => {
    if (focusTimerRef.current) {
      clearTimeout(focusTimerRef.current);
    }
    focusTimerRef.current = setTimeout(fn, delayMs);
  }, []);

  useEffect(() => {
    return () => {
      if (focusTimerRef.current) {
        clearTimeout(focusTimerRef.current);
      }
    };
  }, []);

  // Configurare Header și dezactivare swipe drawer pentru pan fără interferențe
  useLayoutEffect(() => {
    if (navigation) {
      navigation.setOptions({
        swipeEnabled: false,
      });
    }
  }, [navigation]);

  // La prima intrare pe ecranul de hartă, focalizăm camera pe Intrarea Principală (Demisol, zoomed in)
  // (cu excepția cazului în care venim dintr-o activitate cu focusRoomCode / focusRoomId)
  useEffect(() => {
    if (route?.params?.focusRoomCode || route?.params?.focusRoomId) return;
    scheduleFocus(() => {
      mapRef.current?.focusOnPoint({ x: 389.0, y: 1010.0 }, 1.15);
    }, 200);
  }, [scheduleFocus]);

  // Deschidere directă pe o sală venind din ecranul unei activități
  const focusRoomCode = route?.params?.focusRoomCode;
  const focusRoomId = route?.params?.focusRoomId;
  const focusTs = route?.params?._ts;
  useEffect(() => {
    if (!focusRoomCode && !focusRoomId) return;
    const room = (focusRoomId && getRoomById(focusRoomId)) || (focusRoomCode && getRoomByCode(focusRoomCode));
    if (!room) return;
    setViewMode('indoor');
    setActiveBuildingId('ghijk');
    setSelectedCampusSelection(null);
    setIsNavigating(false);
    setActiveRoute(null);
    setSelectedStair(null);
    if (room.floor) {
      setActiveFloor(room.floor);
    }
    scheduleFocus(() => {
      setSelectedRoom(room);
      mapRef.current?.focusOnRoom(room, 1.4);
    }, 220);
  }, [focusRoomCode, focusRoomId, focusTs, scheduleFocus]);

  // Comutare la modul Campus General
  const handleSelectCampusMode = useCallback(() => {
    setIsNavigating(false);
    setActiveRoute(null);
    setSelectedRoom(null);
    setSelectedStair(null);
    setShowDebugGraph(false);
    setViewMode('campus');
    scheduleFocus(() => {
      campusMapRef.current?.resetView();
    }, 120);
  }, [scheduleFocus]);

  // Comutare la un corp (G·I·K sau schematic: F, D, E, A·B·C)
  const handleEnterBuilding = useCallback(
    (buildingOrId, subWing = null) => {
      const building =
        typeof buildingOrId === 'string' ? getBuildingById(buildingOrId) : buildingOrId;
      if (!building || !building.hasIndoorMap) {
        if (building) {
          setViewMode('campus');
          setSelectedCampusSelection({ building, subWing: null });
          scheduleFocus(() => {
            campusMapRef.current?.focusOnBuilding(building.id);
          }, 120);
        }
        return;
      }

      setIsNavigating(false);
      setActiveRoute(null);
      setSelectedRoom(null);
      setSelectedStair(null);
      setSelectedCampusSelection(null);
      setViewMode('indoor');
      setActiveBuildingId(building.id);

      const targetFloor = subWing?.targetFloor || building.defaultFloor || building.floors[0];
      setActiveFloor(targetFloor);

      if (building.id !== 'ghijk') {
        setShowDebugGraph(false);
      }

      scheduleFocus(() => {
        if (subWing?.focusPoint) {
          mapRef.current?.focusOnPoint(subWing.focusPoint, 0.95);
        } else if (building.id === 'ghijk') {
          mapRef.current?.focusOnPoint({ x: 389.0, y: 1010.0 }, 1.15);
        } else {
          const fd = getBuildingFloorData(building.id, targetFloor);
          if (fd?.boundsPoints?.length === 2) {
            mapRef.current?.focusOnPoints(fd.boundsPoints, { topInset: 130, bottomInset: 95 });
          } else {
            mapRef.current?.resetView();
          }
        }
      }, 180);
    },
    [scheduleFocus]
  );

  // Selectare corp din harta Campus General
  const handleCampusBuildingSelect = useCallback((building, subWing = null) => {
    Keyboard.dismiss();
    if (!building) {
      setSelectedCampusSelection(null);
      return;
    }
    setSelectedCampusSelection({ building, subWing });
  }, []);

  // Selectare sală din hartă
  const handleRoomSelect = useCallback((room) => {
    Keyboard.dismiss();
    setSelectedStair(null);
    if (selectedRoom?.id === room?.id) {
      setSelectedRoom(null);
    } else {
      setSelectedRoom(room);
    }
  }, [selectedRoom]);

  // Selectare scară din hartă
  const handleStairSelect = useCallback((stair) => {
    Keyboard.dismiss();
    if (selectedStair?.id === stair?.id) {
      setSelectedStair(null);
    } else {
      setSelectedRoom(null);
      setSelectedStair(stair);
    }
  }, [selectedStair]);

  // Schimbare etaj din fișa detaliilor scării
  const handleStairSwitchFloor = useCallback((stair, targetFloor) => {
    setSelectedStair(null);
    setActiveFloor(targetFloor);
    // Recentrare cameră pe scara respectivă de pe noul etaj
    scheduleFocus(() => {
      mapRef.current?.focusOnPoint({ x: stair.x, y: stair.y }, 1.35);
    }, 200);
  }, [scheduleFocus]);

  // Deschidere fișă de sală din fișa detaliilor scării / POI-ului (ex: Aula Constantin Belea)
  const handleOpenRoomFromStair = useCallback((roomId) => {
    setSelectedStair(null);
    const room = getRoomById(roomId) || getRoomByCode(roomId);
    if (room) {
      if (room.floor && room.floor !== activeFloor) {
        setActiveFloor(room.floor);
      }
      scheduleFocus(() => {
        setSelectedRoom(room);
        mapRef.current?.focusOnRoom(room);
      }, 150);
    }
  }, [activeFloor, scheduleFocus]);

  // Selectare sală din bara de căutare
  const handleSearchSelect = useCallback((room) => {
    if (!room) return;
    setViewMode('indoor');
    setActiveBuildingId('ghijk');
    setSelectedCampusSelection(null);
    setSelectedStair(null);
    if (room.floor && room.floor !== activeFloor) {
      setActiveFloor(room.floor);
    }
    addRecentRoom(room);
    setSelectedRoom(room);
    scheduleFocus(() => {
      mapRef.current?.focusOnRoom(room, 1.35);
    }, 180);
  }, [activeFloor, addRecentRoom, scheduleFocus]);

  // Comutare etaj manuală din selector
  const handleFloorChange = useCallback((floorId) => {
    setActiveFloor(floorId);
    setSelectedStair(null);
    if (selectedRoom && selectedRoom.floor !== floorId && !isNavigating) {
      setSelectedRoom(null);
    }
  }, [selectedRoom, isNavigating]);

  // Închidere Bottom Sheet detalii
  const handleCloseDetails = useCallback(() => {
    setSelectedRoom(null);
  }, []);

  // Setare punct de plecare (ales de utilizator sau Intrarea Principală)
  const handleSetStartPoint = useCallback((room) => {
    setStartPoint(room);
    setSelectedRoom(null);
    // Dacă utilizatorul navighează deja, recalculăm traseul de la noul punct de plecare la destinația actuală
    if (isNavigating && activeRoute?.targetRoom) {
      const result = findPath(room, activeRoute.targetRoom);
      if (result && result.nodes && result.nodes.length > 0) {
        setActiveRoute({
          nodes: result.nodes,
          floors: result.floors,
          totalDistanceMeters: result.totalDistanceMeters,
          targetRoom: activeRoute.targetRoom,
          startPoint: room,
        });
        const startFloor = result.floors[0] || room.floor || 'B';
        if (startFloor !== activeFloor) {
          setActiveFloor(startFloor);
        }
        const floorNodes = result.nodes.filter((n) => n.floor === startFloor);
        scheduleFocus(() => {
          mapRef.current?.focusOnPoints(floorNodes.length > 0 ? floorNodes : result.nodes);
        }, 200);
      }
    }
  }, [isNavigating, activeRoute, activeFloor, scheduleFocus]);

  // Resetare punct de plecare la Intrarea Principală
  const handleResetStartPoint = useCallback(() => {
    setStartPoint(null);
    if (isNavigating && activeRoute?.targetRoom) {
      const result = findPath('GD04', activeRoute.targetRoom);
      if (result && result.nodes && result.nodes.length > 0) {
        setActiveRoute({
          nodes: result.nodes,
          floors: result.floors,
          totalDistanceMeters: result.totalDistanceMeters,
          targetRoom: activeRoute.targetRoom,
          startPoint: { id: 'room-GD04', code: 'GD04', name: t('map.mainEntrance'), floor: 'B' },
        });
        const startFloor = result.floors[0] || 'B';
        if (startFloor !== activeFloor) {
          setActiveFloor(startFloor);
        }
      }
    }
  }, [isNavigating, activeRoute, activeFloor, t]);

  // Inversare sens de mers (Schimbă plecarea cu destinația)
  const handleSwapEndpoints = useCallback(() => {
    if (!activeRoute?.targetRoom || !activeRoute?.startPoint) return;
    const oldStart = activeRoute.startPoint;
    const oldDest = activeRoute.targetRoom;

    const result = findPath(oldDest, oldStart);
    if (result && result.nodes && result.nodes.length > 0) {
      setStartPoint(oldDest);
      setActiveRoute({
        nodes: result.nodes,
        floors: result.floors,
        totalDistanceMeters: result.totalDistanceMeters,
        targetRoom: oldStart,
        startPoint: oldDest,
      });
      const newStartFloor = result.floors[0] || oldDest.floor || 'B';
      if (newStartFloor !== activeFloor) {
        setActiveFloor(newStartFloor);
      }
      const floorNodes = result.nodes.filter((n) => n.floor === newStartFloor);
      scheduleFocus(() => {
        mapRef.current?.focusOnPoints(floorNodes.length > 0 ? floorNodes : result.nodes);
      }, 200);
    }
  }, [activeRoute, activeFloor, scheduleFocus]);

  // Pornire/oprire navigație către sală
  const handleToggleNavigation = useCallback((room) => {
    if (isNavigating) {
      setIsNavigating(false);
      setActiveRoute(null);
      return;
    }

    if (!room) return;

    // Punctul de plecare este cel setat de utilizator sau Intrarea Principală (Demisol GD04)
    const effectiveStartPoint = startPoint || {
      id: 'room-GD04',
      code: 'GD04',
      name: t('map.mainEntrance'),
      floor: 'B',
    };
    const startId = startPoint || 'GD04';
    const result = findPath(startId, room);

    if (result && result.nodes && result.nodes.length > 0) {
      const fullRoute = {
        nodes: result.nodes,
        floors: result.floors,
        totalDistanceMeters: result.totalDistanceMeters,
        targetRoom: room,
        startPoint: effectiveStartPoint,
      };

      setActiveRoute(fullRoute);
      setIsNavigating(true);
      addRecentRoom(room);
      // Închidem fișa de detalii pentru a oferi vizibilitate maximă hărții
      setSelectedRoom(null);

      // Dacă traseul începe pe alt etaj decât cel curent, comutăm pe etajul de start
      const startFloor = result.floors[0] || effectiveStartPoint.floor || 'B';
      if (startFloor !== activeFloor) {
        setActiveFloor(startFloor);
      }

      // Încadrăm automat tot segmentul de traseu de pe etajul de start
      const floorNodes = result.nodes.filter((n) => n.floor === startFloor);
      scheduleFocus(() => {
        mapRef.current?.focusOnPoints(floorNodes.length > 0 ? floorNodes : result.nodes);
      }, 220);
    } else {
      Alert.alert(
        t('map.routing.unavailableTitle'),
        t('map.routing.unavailableMessage', { code: room.code })
      );
    }
  }, [isNavigating, activeFloor, startPoint, scheduleFocus, t]);

  // Navigare rapidă (1-tap) din Favorite / Recente către o sală din G·I·K
  const handleQuickNavigateRoom = useCallback(
    (room) => {
      if (!room || room.isSchematic) return;
      const effectiveStartPoint = startPoint || {
        id: 'room-GD04',
        code: 'GD04',
        name: t('map.mainEntrance'),
        floor: 'B',
      };
      const result = findPath(startPoint || 'GD04', room);
      if (result && result.nodes && result.nodes.length > 0) {
        setViewMode('indoor');
        setActiveBuildingId('ghijk');
        setSelectedCampusSelection(null);
        setSelectedStair(null);
        setSelectedRoom(null);
        setActiveRoute({
          nodes: result.nodes,
          floors: result.floors,
          totalDistanceMeters: result.totalDistanceMeters,
          targetRoom: room,
          startPoint: effectiveStartPoint,
        });
        setIsNavigating(true);
        addRecentRoom(room);

        const startFloor = result.floors[0] || effectiveStartPoint.floor || 'B';
        setActiveFloor(startFloor);
        const floorNodes = result.nodes.filter((n) => n.floor === startFloor);
        scheduleFocus(() => {
          mapRef.current?.focusOnPoints(floorNodes.length > 0 ? floorNodes : result.nodes);
        }, 220);
      } else {
        Alert.alert(
          t('map.routing.unavailableTitle'),
          t('map.routing.unavailableMessage', { code: room.code })
        );
      }
    },
    [startPoint, addRecentRoom, scheduleFocus, t]
  );

  // Oprire navigație din banner
  const handleStopNavigation = useCallback(() => {
    setIsNavigating(false);
    setActiveRoute(null);
  }, []);

  // Comutare etaj din banner-ul de navigație (la scări)
  const handleNavSwitchFloor = useCallback((nextFloor) => {
    setActiveFloor(nextFloor);
    // Încadrăm tot segmentul de traseu de pe noul etaj
    if (activeRoute && activeRoute.nodes) {
      const floorNodes = activeRoute.nodes.filter((n) => n.floor === nextFloor);
      if (floorNodes.length > 0) {
        scheduleFocus(() => {
          mapRef.current?.focusOnPoints(floorNodes);
        }, 180);
      }
    }
  }, [activeRoute, scheduleFocus]);

  // Handlere debug graf memoizate
  const handleDebugTap = useCallback((coords) => {
    setDebugTapCoords(coords);
    setSelectedDebugNode(null);
    setSelectedRoom(null);
  }, []);

  const handleDebugNodeSelect = useCallback((node) => {
    setSelectedDebugNode(node);
    setDebugTapCoords(null);
  }, []);

  const styles = useMemo(() => createStyles(colors, isDark, isSmallPhone), [colors, isDark, isSmallPhone]);

  return (
    <GestureHandlerRootView style={styles.rootGesture}>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <StatusBar
          barStyle={isDark ? 'light-content' : 'dark-content'}
          backgroundColor={colors.background}
        />
        <View style={styles.container}>
          {/* 1. Harta Interactivă (Interior sau Campus General) */}
          {viewMode === 'campus' ? (
            <CampusOverviewMap
              ref={campusMapRef}
              selectedBuildingId={selectedCampusSelection?.building?.id || null}
              onBuildingSelect={handleCampusBuildingSelect}
            />
          ) : (
            <InteractiveMap
              ref={mapRef}
              buildingId={activeBuildingId}
              floorId={activeFloor}
              selectedRoomId={selectedRoom?.id || null}
              onRoomSelect={handleRoomSelect}
              onStairSelect={handleStairSelect}
              routePoints={isDefaultBuilding ? activeRoute?.nodes || null : null}
              isNavigating={isDefaultBuilding && isNavigating}
              targetRoom={isDefaultBuilding ? activeRoute?.targetRoom || null : null}
              showWalls={showWalls}
              showUnderlay={showUnderlay}
              showDebugGraph={isDefaultBuilding && isAdmin && showDebugGraph}
              showDebugNodes={showDebugNodes}
              onDebugTap={isDefaultBuilding && isAdmin ? handleDebugTap : undefined}
              onDebugNodeSelect={isDefaultBuilding && isAdmin ? handleDebugNodeSelect : undefined}
            />
          )}

          {/* 2. Top Header Overlay: Căutare + Selector Corpuri sau Banner Navigație Activă */}
          {isNavigating && activeRoute ? (
            <NavigationBanner
              route={activeRoute}
              currentFloor={activeFloor}
              onSwitchFloor={handleNavSwitchFloor}
              onStopNavigation={handleStopNavigation}
              onSwapEndpoints={handleSwapEndpoints}
              style={styles.topOverlayPosition}
            />
          ) : (
            <View style={styles.topOverlayPosition} pointerEvents="box-none">
              <RoomSearchBar
                currentFloor={activeFloor}
                onSelectRoom={handleSearchSelect}
                onQuickNavigateRoom={handleQuickNavigateRoom}
                onSelectBuilding={(b) => handleEnterBuilding(b, null)}
                favoriteRooms={favoriteRooms}
                recentRooms={recentRooms}
                isFavorite={isFavorite}
                onToggleFavorite={toggleFavorite}
                onClearRecents={clearRecentRooms}
              />
              <BuildingSelectorBar
                viewMode={viewMode}
                activeBuildingId={activeBuildingId}
                onSelectCampus={handleSelectCampusMode}
                onSelectBuilding={(bId) => handleEnterBuilding(bId, null)}
              />
              {viewMode === 'indoor' && isDefaultBuilding && startPoint && (
                <View style={styles.startPointChip}>
                  <Ionicons name="flag" size={14} color="#10b981" style={{ marginRight: 6 }} />
                  <Text style={styles.startPointChipText} numberOfLines={1} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                    {t('map.startChip.prefix')}{' '}
                    <Text style={{ fontWeight: '700' }}>
                      {startPoint.name ? localizeRoomName(startPoint, language, t) : startPoint.code}
                    </Text>{' '}
                    ({getFloorLabel(startPoint.floor, t)})
                  </Text>
                  <TouchableOpacity
                    onPress={handleResetStartPoint}
                    style={styles.startPointChipClear}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="close" size={16} color={isDark ? '#94a3b8' : '#64748b'} />
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}

          {/* 3. Controale Flotante Hartă (Stânga ecranului) - Recentrare pentru toți, Debug doar Admin */}
          <View
            style={[
              styles.floatingControls,
              isNavigating && styles.controlsNavOffset,
              viewMode === 'indoor' &&
                isDefaultBuilding &&
                startPoint &&
                !isNavigating &&
                styles.controlsWithStartChipOffset,
            ]}
          >
            {viewMode === 'indoor' && isAdmin && (
              <>
                {/* Buton Toggle Debug Graf (doar pentru G·I·K) */}
                {isDefaultBuilding && (
                  <>
                    <TouchableOpacity
                      style={[
                        styles.floatingControlBtn,
                        showDebugGraph && styles.floatingControlBtnActive,
                      ]}
                      onPress={() => {
                        setShowDebugGraph((prev) => !prev);
                        setSelectedDebugNode(null);
                        setDebugTapCoords(null);
                      }}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityLabel={showDebugGraph ? t('map.a11y.hideDebugGraph') : t('map.a11y.showDebugGraph')}
                    >
                      <Ionicons
                        name={showDebugGraph ? 'git-network' : 'git-network-outline'}
                        size={20}
                        color={showDebugGraph ? '#ffffff' : isDark ? '#94a3b8' : '#64748b'}
                      />
                    </TouchableOpacity>

                    {/* Buton Toggle Vizibilitate Noduri (vizibil când Debug Graf e activ) */}
                    {showDebugGraph && (
                      <TouchableOpacity
                        style={[
                          styles.floatingControlBtn,
                          showDebugNodes ? styles.floatingControlBtnActiveEmerald : styles.floatingControlBtnInactive,
                        ]}
                        onPress={() => {
                          setShowDebugNodes((prev) => !prev);
                          if (showDebugNodes) {
                            setSelectedDebugNode(null);
                          }
                        }}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        accessibilityLabel={showDebugNodes ? t('map.a11y.hideDebugNodes') : t('map.a11y.showDebugNodes')}
                      >
                        <Ionicons
                          name={showDebugNodes ? 'eye' : 'eye-off'}
                          size={20}
                          color={showDebugNodes ? '#ffffff' : '#f59e0b'}
                        />
                      </TouchableOpacity>
                    )}
                  </>
                )}

                {/* Buton Pereți */}
                <TouchableOpacity
                  style={styles.floatingControlBtn}
                  onPress={() => setShowWalls((prev) => !prev)}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityLabel={showWalls ? t('map.a11y.hideWalls') : t('map.a11y.showWalls')}
                >
                  <Ionicons
                    name={showWalls ? 'grid' : 'grid-outline'}
                    size={20}
                    color={showWalls ? colors.primary : isDark ? '#94a3b8' : '#64748b'}
                  />
                </TouchableOpacity>

                {/* Buton Etaje Inferioare (Underlay) */}
                <TouchableOpacity
                  style={styles.floatingControlBtn}
                  onPress={() => setShowUnderlay((prev) => !prev)}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityLabel={showUnderlay ? t('map.a11y.hideUnderlay') : t('map.a11y.showUnderlay')}
                >
                  <Ionicons
                    name={showUnderlay ? 'layers' : 'layers-outline'}
                    size={20}
                    color={showUnderlay ? colors.primary : isDark ? '#94a3b8' : '#64748b'}
                  />
                </TouchableOpacity>
              </>
            )}

            {/* Buton Recentrare / Încadrare traseu (disponibil tuturor utilizatorilor) */}
            <TouchableOpacity
              style={styles.floatingControlBtn}
              onPress={() => {
                if (viewMode === 'campus') {
                  campusMapRef.current?.resetView();
                } else if (isNavigating && activeRoute?.nodes?.length) {
                  const floorNodes = activeRoute.nodes.filter((n) => n.floor === activeFloor);
                  mapRef.current?.focusOnPoints(floorNodes.length > 0 ? floorNodes : activeRoute.nodes);
                } else {
                  mapRef.current?.resetView();
                }
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityLabel={
                isNavigating ? t('map.navigation.recenterRouteA11y') : t('map.a11y.recenterMap')
              }
            >
              <Ionicons
                name={isNavigating ? 'locate-outline' : 'scan-outline'}
                size={20}
                color={colors.primary}
              />
            </TouchableOpacity>
          </View>

          {/* 4. Selector Flotant de Etaje (dreapta ecranului, ascuns în modul Campus) */}
          {viewMode === 'indoor' && (
            <FloorSelector
              activeFloor={activeFloor}
              floors={activeBuilding?.floors}
              onFloorChange={handleFloorChange}
              style={[styles.floorSelectorPosition, isNavigating && styles.controlsNavOffset]}
            />
          )}

          {/* 4.0.1. Indicator discret de orientare pentru hărțile interioare aliniate cu planul CAD */}
          {viewMode === 'indoor' &&
            !isNavigating &&
            !selectedRoom &&
            !selectedStair &&
            !(isDefaultBuilding && isAdmin && showDebugGraph) &&
            (activeBuildingId === 'ghijk' || activeBuildingId === 'abc') && (
              <View
                style={[
                  styles.orientationPill,
                  !isDefaultBuilding && styles.orientationPillAboveBanner,
                ]}
                pointerEvents="none"
              >
                <Ionicons
                  name="compass-outline"
                  size={14}
                  color={colors.primary}
                  style={{ marginRight: 5 }}
                />
                <Text
                  style={styles.orientationPillText}
                  numberOfLines={1}
                  maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                >
                  {t('map.campus.indoorOrientationHint')}
                </Text>
              </View>
            )}

          {/* 4.1. Banner informativ pentru corpurile cu layout schematic */}
          {viewMode === 'indoor' && !isDefaultBuilding && !selectedRoom && !selectedStair && (
            <View
              style={[
                styles.schematicBanner,
                activeBuilding?.status === 'renovation'
                  ? styles.schematicBannerRenovation
                  : styles.schematicBannerGeneral,
              ]}
            >
              <Ionicons
                name={
                  activeBuilding?.status === 'renovation'
                    ? 'construct-outline'
                    : 'information-circle-outline'
                }
                size={18}
                color={activeBuilding?.status === 'renovation' ? '#f59e0b' : colors.primary}
                style={{ marginRight: 8, flexShrink: 0 }}
              />
              <Text
                style={[
                  styles.schematicBannerText,
                  {
                    color:
                      activeBuilding?.status === 'renovation'
                        ? isDark
                          ? '#fde68a'
                          : '#92400e'
                        : colors.textPrimary,
                  },
                ]}
                numberOfLines={2}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {t(
                  activeBuilding?.status === 'renovation'
                    ? 'map.campus.schematicBannerRenovation'
                    : 'map.campus.schematicBannerGeneral',
                  { building: activeBuilding?.shortLabel || '' }
                )}
              </Text>
              <TouchableOpacity
                style={styles.schematicBannerBtn}
                activeOpacity={0.8}
                onPress={handleSelectCampusMode}
              >
                <Text
                  style={styles.schematicBannerBtnText}
                  numberOfLines={1}
                  maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                >
                  {t('map.campus.campusChip')}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* 4.2. Bottom Sheet Detalii Corp (în modul Campus) */}
          {viewMode === 'campus' && selectedCampusSelection?.building && (
            <CampusBuildingSheet
              building={selectedCampusSelection.building}
              selectedSubWing={selectedCampusSelection.subWing}
              onClose={() => setSelectedCampusSelection(null)}
              onEnterBuilding={handleEnterBuilding}
            />
          )}

          {/* 4.3. Bottom Sheet Detalii Sală (când o sală este selectată) */}
          {viewMode === 'indoor' && selectedRoom && !isNavigating && (
            <RoomDetailsSheet
              room={selectedRoom}
              onClose={handleCloseDetails}
              onNavigateHere={handleToggleNavigation}
              onSetStartPoint={handleSetStartPoint}
              isNavigating={isNavigating}
              isFavorite={isFavorite(selectedRoom.id)}
              onToggleFavorite={toggleFavorite}
            />
          )}

          {/* 5. Bottom Sheet Detalii Scară (când o scară este selectată) */}
          {viewMode === 'indoor' && selectedStair && !isNavigating && (
            <StairDetailsSheet
              stair={selectedStair}
              currentFloor={activeFloor}
              onClose={() => setSelectedStair(null)}
              onSwitchFloor={handleStairSwitchFloor}
              onOpenRoom={handleOpenRoomFromStair}
            />
          )}

          {/* 6. Banner Coordonate & Noduri Mod Debug (Doar pentru Admini pe G·I·K) */}
          {viewMode === 'indoor' && isDefaultBuilding && isAdmin && showDebugGraph && (
            <View style={styles.debugCoordsBanner}>
              <View style={styles.debugHeaderRow}>
                <View style={styles.debugBadge}>
                  <Ionicons name="bug" size={12} color="#ffffff" style={{ marginRight: 4 }} />
                  <Text style={styles.debugBadgeText}>{t('map.debug.badge')}</Text>
                </View>

                {/* Buton Toggle Noduri vs Doar Coordonate */}
                <TouchableOpacity
                  style={[
                    styles.debugNodesTogglePill,
                    showDebugNodes ? styles.debugNodesTogglePillActive : styles.debugNodesTogglePillInactive,
                  ]}
                  onPress={() => {
                    setShowDebugNodes((prev) => !prev);
                    if (showDebugNodes) {
                      setSelectedDebugNode(null);
                    }
                  }}
                  activeOpacity={0.7}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Ionicons
                    name={showDebugNodes ? 'eye' : 'eye-off'}
                    size={13}
                    color={showDebugNodes ? '#10b981' : '#f59e0b'}
                    style={{ marginRight: 4 }}
                  />
                  <Text
                    style={[
                      styles.debugNodesToggleText,
                      { color: showDebugNodes ? '#10b981' : '#f59e0b' },
                    ]}
                  >
                    {showDebugNodes ? t('map.debug.nodesOn') : t('map.debug.nodesOff')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setShowDebugGraph(false);
                    setSelectedDebugNode(null);
                    setDebugTapCoords(null);
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close-circle" size={20} color={isDark ? '#94a3b8' : '#64748b'} />
                </TouchableOpacity>
              </View>

              {selectedDebugNode ? (
                <View style={styles.debugContent}>
                  <Text style={styles.debugNodeTitle}>
                    {t('map.debug.nodeLabel')}{' '}
                    <Text style={{ color: '#06b6d4', fontWeight: '800' }}>{selectedDebugNode.id}</Text>
                  </Text>
                  <Text style={styles.debugNodeCoords}>
                    {t('map.debug.coordsLabel')}{' '}
                    <Text style={{ fontWeight: '800', color: colors.textPrimary }}>
                      X: {Math.round(selectedDebugNode.x)}, Y: {Math.round(selectedDebugNode.y)}
                    </Text>{' '}
                    • {t('map.debug.typeLabel')} {selectedDebugNode.type}
                  </Text>
                  {selectedDebugNode.roomCode && (
                    <Text style={styles.debugNodeSub}>
                      {t('map.debug.linkedRoom', { code: selectedDebugNode.roomCode })}
                    </Text>
                  )}
                </View>
              ) : debugTapCoords ? (
                <View style={styles.debugContent}>
                  <Text style={styles.debugNodeTitle}>
                    {t('map.debug.tappedPoint')}
                  </Text>
                  <Text style={styles.debugNodeCoords}>
                    {t('map.debug.svgCoords')}{' '}
                    <Text style={{ fontWeight: '800', color: '#10b981' }}>
                      X: {debugTapCoords.x}, Y: {debugTapCoords.y}
                    </Text>
                  </Text>
                </View>
              ) : (
                <Text style={styles.debugHint}>
                  {showDebugNodes ? t('map.debug.hintNodesOn') : t('map.debug.hintNodesOff')}
                </Text>
              )}
            </View>
          )}
        </View>
      </SafeAreaView>
    </GestureHandlerRootView>
  );
};

const createStyles = (colors, isDark, isSmallPhone = false) =>
  StyleSheet.create({
    rootGesture: {
      flex: 1,
    },
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    container: {
      flex: 1,
      position: 'relative',
    },
    headerResetButton: {
      marginRight: 16,
      padding: 4,
    },
    topOverlayPosition: {
      position: 'absolute',
      top: 12,
      left: isSmallPhone ? 12 : 16,
      right: isSmallPhone ? 12 : 16,
      zIndex: 25,
    },
    startPointChip: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: isDark ? 'rgba(30, 41, 59, 0.95)' : 'rgba(255, 255, 255, 0.95)',
      marginTop: 8,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(16, 185, 129, 0.3)' : 'rgba(16, 185, 129, 0.4)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
    },
    startPointChipText: {
      fontSize: 12,
      color: colors.textPrimary,
      maxWidth: 240,
    },
    startPointChipClear: {
      marginLeft: 6,
      padding: 2,
    },
    floorSelectorPosition: {
      position: 'absolute',
      right: isSmallPhone ? 10 : 16,
      top: 112,
      zIndex: 15,
    },
    controlsNavOffset: {
      top: isSmallPhone ? 168 : 160,
    },
    controlsWithStartChipOffset: {
      top: 148,
    },
    orientationPill: {
      position: 'absolute',
      bottom: 18,
      left: isSmallPhone ? 12 : 16,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.92)',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(15, 23, 42, 0.08)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
      zIndex: 14,
    },
    orientationPillText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    orientationPillAboveBanner: {
      bottom: 76,
    },
    floatingControls: {
      position: 'absolute',
      left: isSmallPhone ? 10 : 16,
      top: 112,
      zIndex: 15,
      backgroundColor: isDark ? 'rgba(30, 41, 59, 0.95)' : 'rgba(255, 255, 255, 0.95)',
      borderRadius: 16,
      padding: 4,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.15,
      shadowRadius: 6,
      elevation: 5,
    },
    floatingControlBtn: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      marginVertical: 2,
    },
    floatingControlBtnActive: {
      backgroundColor: '#0891b2',
      shadowColor: '#0891b2',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.35,
      shadowRadius: 4,
      elevation: 3,
    },
    floatingControlBtnActiveEmerald: {
      backgroundColor: '#059669',
      shadowColor: '#059669',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.35,
      shadowRadius: 4,
      elevation: 3,
    },
    floatingControlBtnInactive: {
      backgroundColor: isDark ? 'rgba(51, 65, 85, 0.6)' : 'rgba(241, 245, 249, 0.8)',
    },
    debugNodesTogglePill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 12,
      borderWidth: 1,
    },
    debugNodesTogglePillActive: {
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : 'rgba(16, 185, 129, 0.1)',
      borderColor: '#10b981',
    },
    debugNodesTogglePillInactive: {
      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.15)' : 'rgba(245, 158, 11, 0.1)',
      borderColor: '#f59e0b',
    },
    debugNodesToggleText: {
      fontSize: 10,
      fontWeight: '700',
    },
    schematicBanner: {
      position: 'absolute',
      bottom: 18,
      left: isSmallPhone ? 12 : 16,
      right: isSmallPhone ? 12 : 16,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 14,
      borderWidth: 1,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.14,
      shadowRadius: 6,
      elevation: 5,
      zIndex: 20,
    },
    schematicBannerRenovation: {
      backgroundColor: isDark ? 'rgba(30, 41, 59, 0.96)' : 'rgba(255, 251, 235, 0.97)',
      borderColor: isDark ? 'rgba(245, 158, 11, 0.45)' : '#fcd34d',
    },
    schematicBannerGeneral: {
      backgroundColor: isDark ? 'rgba(30, 41, 59, 0.96)' : 'rgba(240, 249, 255, 0.97)',
      borderColor: isDark ? 'rgba(56, 189, 248, 0.35)' : '#bae6fd',
    },
    schematicBannerText: {
      flex: 1,
      fontSize: isSmallPhone ? 11.5 : 12.5,
      lineHeight: 16,
      fontWeight: '600',
      marginRight: 8,
    },
    schematicBannerBtn: {
      backgroundColor: colors.primary,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 10,
      flexShrink: 0,
    },
    schematicBannerBtnText: {
      color: '#ffffff',
      fontSize: 11.5,
      fontWeight: '700',
    },
    debugCoordsBanner: {
      position: 'absolute',
      bottom: 24,
      left: 16,
      right: 16,
      backgroundColor: isDark ? 'rgba(15, 23, 42, 0.95)' : 'rgba(255, 255, 255, 0.95)',
      borderRadius: 14,
      padding: 12,
      borderWidth: 1.5,
      borderColor: '#06b6d4',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.2,
      shadowRadius: 8,
      elevation: 8,
      zIndex: 40,
    },
    debugHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    debugBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#0891b2',
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 6,
    },
    debugBadgeText: {
      color: '#ffffff',
      fontSize: 10,
      fontWeight: '800',
    },
    debugContent: {
      marginTop: 2,
    },
    debugNodeTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    debugNodeCoords: {
      fontSize: 13,
      color: colors.textSecondary,
      marginTop: 2,
    },
    debugNodeSub: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 1,
    },
    debugHint: {
      fontSize: 12,
      color: colors.textSecondary,
      fontStyle: 'italic',
    },
  });

export default MapScreen;