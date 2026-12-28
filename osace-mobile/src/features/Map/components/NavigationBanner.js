import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { useResponsiveLayout, MAX_UI_FONT_SCALE } from '../../../utils/responsive';
import { getFloorLabel } from './FloorSelector';
import { localizeRoomName } from './RoomSearchBar';

const NavigationBanner = ({
  route,
  currentFloor,
  onSwitchFloor,
  onStopNavigation,
  onSwapEndpoints,
  style,
}) => {
  const { colors, isDark } = useThemeColor();
  const { t, language } = useTranslation();
  const { isSmallPhone, isCompact } = useResponsiveLayout();

  const navState = useMemo(() => {
    if (!route || !route.nodes || route.nodes.length === 0) return null;

    const allNodes = route.nodes;
    const targetRoom = route.targetRoom;
    const startPoint = route.startPoint || {
      code: 'GD04',
      name: t('map.mainEntrance'),
      floor: 'B',
    };
    const floors = route.floors || [];

    const nodesOnCurrentFloor = allNodes.filter((n) => n.floor === currentFloor);
    const floorOrder = ['B', 'P', 'E1', 'E2', 'E3'];

    let isDestinationFloor = false;
    let nextFloor = null;
    let isClimbing = false;

    if (nodesOnCurrentFloor.length === 0) {
      nextFloor = allNodes[0]?.floor || floors[0];
      if (nextFloor) {
        isClimbing = floorOrder.indexOf(nextFloor) > floorOrder.indexOf(currentFloor);
      }
    } else {
      const firstIdx = allNodes.findIndex((n) => n.floor === currentFloor);
      let exitIdx = firstIdx;
      while (exitIdx < allNodes.length && allNodes[exitIdx].floor === currentFloor) {
        exitIdx++;
      }

      if (exitIdx < allNodes.length) {
        nextFloor = allNodes[exitIdx].floor;
        isClimbing = floorOrder.indexOf(nextFloor) > floorOrder.indexOf(currentFloor);
        isDestinationFloor = false;
      } else {
        isDestinationFloor = Boolean(targetRoom && targetRoom.floor === currentFloor);
      }
    }

    return {
      hasNodesOnFloor: nodesOnCurrentFloor.length > 0,
      isDestinationFloor,
      nextFloor,
      isClimbing,
      targetRoom,
      startPoint,
      totalDistanceMeters: route.totalDistanceMeters || 0,
    };
  }, [route, currentFloor, t]);

  const styles = useMemo(
    () => createStyles(colors, isDark, isSmallPhone, isCompact),
    [colors, isDark, isSmallPhone, isCompact]
  );

  if (!navState) return null;

  const startPointName = navState.startPoint?.name
    ? localizeRoomName(navState.startPoint, language, t)
    : '';

  return (
    <View style={[styles.container, style]}>
      {/* Rând superior: Traseu (Plecare ➔ Destinație) & Acțiuni */}
      <View style={styles.topRow}>
        <View style={styles.badge}>
          <Ionicons name="navigate" size={12} color="#ffffff" style={{ marginRight: 4 }} />
          <Text
            style={styles.badgeText}
            numberOfLines={1}
            maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
          >
            {t('map.navigation.badge')}
          </Text>
        </View>

        <View style={styles.targetInfo}>
          <View style={styles.routePointsRow}>
            <Text
              style={styles.routeStartPoint}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {navState.startPoint?.code || t('map.navigation.startFallback')}
            </Text>
            <Ionicons
              name="arrow-forward"
              size={12}
              color={colors.primary}
              style={{ marginHorizontal: 4, flexShrink: 0 }}
            />
            <Text
              style={styles.targetTitle}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {navState.targetRoom?.code || t('map.navigation.destFallback')}
            </Text>
          </View>
          <Text
            style={styles.targetSub}
            numberOfLines={2}
            maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
          >
            {startPointName ? `${t('map.navigation.fromPrefix', { name: startPointName })} • ` : ''}
            {t('map.navigation.distance', { meters: navState.totalDistanceMeters })}
          </Text>
        </View>

        {onSwapEndpoints && (
          <TouchableOpacity
            onPress={onSwapEndpoints}
            style={styles.swapButton}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel={t('map.navigation.swapA11y')}
          >
            <Ionicons name="swap-horizontal" size={18} color={colors.primary} />
          </TouchableOpacity>
        )}

        <TouchableOpacity
          onPress={onStopNavigation}
          style={styles.stopButton}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel={t('map.navigation.stopA11y')}
        >
          <Ionicons name="close-circle" size={24} color={isDark ? '#ef4444' : '#dc2626'} />
        </TouchableOpacity>
      </View>

      {/* Rând instrucțiuni scurte (fără timp estimat, wrapping curat fără tăiere) */}
      <View style={styles.instructionBox}>
        {navState.isDestinationFloor ? (
          <View style={styles.instructionContent}>
            <Ionicons
              name="checkmark-circle"
              size={18}
              color="#10b981"
              style={styles.instructionIcon}
            />
            <Text style={styles.instructionText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {t('map.navigation.arrivedFloor', { floor: getFloorLabel(currentFloor, t) })}
            </Text>
          </View>
        ) : navState.nextFloor ? (
          <View style={styles.instructionWithAction}>
            <View style={styles.instructionContent}>
              <Ionicons
                name={navState.isClimbing ? 'arrow-up-circle' : 'arrow-down-circle'}
                size={18}
                color="#0284c7"
                style={styles.instructionIcon}
              />
              <Text style={styles.instructionText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                {t(
                  navState.isClimbing
                    ? 'map.navigation.takeStairsUp'
                    : 'map.navigation.takeStairsDown',
                  { floor: getFloorLabel(navState.nextFloor, t) }
                )}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.switchFloorBtn}
              activeOpacity={0.75}
              onPress={() => onSwitchFloor && onSwitchFloor(navState.nextFloor)}
            >
              <Text
                style={styles.switchFloorBtnText}
                numberOfLines={1}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {t('map.navigation.switchToFloor', { floor: navState.nextFloor })}
              </Text>
              <Ionicons name="chevron-forward" size={14} color="#ffffff" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.instructionContent}>
            <Ionicons
              name="information-circle"
              size={18}
              color="#f59e0b"
              style={styles.instructionIcon}
            />
            <Text style={styles.instructionText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {t('map.navigation.otherFloorHint', { floor: getFloorLabel(route.floors[0], t) })}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
};

const createStyles = (colors, isDark, isSmallPhone, isCompact) =>
  StyleSheet.create({
    container: {
      backgroundColor: isDark ? 'rgba(30, 41, 59, 0.96)' : 'rgba(255, 255, 255, 0.96)',
      borderRadius: 16,
      padding: isSmallPhone ? 10 : 12,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.16,
      shadowRadius: 8,
      elevation: 6,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 8,
      gap: isSmallPhone ? 6 : 8,
    },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.primary,
      paddingHorizontal: isSmallPhone ? 7 : 8,
      paddingVertical: 4,
      borderRadius: 8,
      flexShrink: 0,
    },
    badgeText: {
      color: '#ffffff',
      fontSize: isSmallPhone ? 10 : 11,
      fontWeight: '800',
      textTransform: 'uppercase',
      paddingRight: 1,
    },
    targetInfo: {
      flex: 1,
      minWidth: 0,
    },
    routePointsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minWidth: 0,
    },
    routeStartPoint: {
      fontSize: isSmallPhone ? 13 : 14,
      fontWeight: '600',
      color: colors.primary,
      flexShrink: 1,
    },
    targetTitle: {
      fontSize: isSmallPhone ? 13.5 : 15,
      fontWeight: '700',
      color: colors.textPrimary,
      flexShrink: 1,
    },
    targetSub: {
      fontSize: isSmallPhone ? 11.5 : 12,
      color: colors.textSecondary,
      lineHeight: 15,
      marginTop: 1,
    },
    swapButton: {
      padding: 6,
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.04)',
      borderRadius: 8,
      flexShrink: 0,
    },
    stopButton: {
      padding: 2,
      flexShrink: 0,
    },
    instructionBox: {
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : '#f8fafc',
      borderRadius: 10,
      paddingVertical: 8,
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.05)' : '#e2e8f0',
    },
    instructionContent: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      flex: 1,
      minWidth: 0,
    },
    instructionIcon: {
      marginRight: 8,
      marginTop: 1,
      flexShrink: 0,
    },
    instructionText: {
      fontSize: isSmallPhone ? 12 : 12.5,
      color: colors.textPrimary,
      flex: 1,
      minWidth: 0,
      lineHeight: 17,
      fontWeight: '500',
      paddingRight: 2,
    },
    instructionWithAction: {
      flexDirection: isCompact ? 'column' : 'row',
      alignItems: isCompact ? 'stretch' : 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    switchFloorBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: isCompact ? 'flex-end' : 'auto',
      backgroundColor: colors.primary,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      flexShrink: 0,
    },
    switchFloorBtnText: {
      color: '#ffffff',
      fontSize: 11.5,
      fontWeight: '700',
      marginRight: 3,
      paddingRight: 1,
    },
  });

export default React.memo(NavigationBanner);
