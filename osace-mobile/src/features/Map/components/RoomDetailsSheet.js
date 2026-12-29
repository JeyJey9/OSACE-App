import React, { useMemo, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import BottomSheet, { BottomSheetView } from '@gorhom/bottom-sheet';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { useResponsiveLayout, MAX_UI_FONT_SCALE } from '../../../utils/responsive';
import { getRoomCategory } from '../data/buildingData';
import { getFloorLabel } from './FloorSelector';
import {
  localizeRoomName,
  localizeWing,
  localizeBadge,
  localizeTagLabel,
} from './RoomSearchBar';

const RoomDetailsSheet = ({
  room,
  onClose,
  onNavigateHere,
  onSetStartPoint,
  isNavigating = false,
  isFavorite = false,
  onToggleFavorite,
}) => {
  const { colors, isDark } = useThemeColor();
  const { t, language } = useTranslation();
  const { insets, isSmallPhone } = useResponsiveLayout();
  const bottomSheetRef = useRef(null);

  const snapPoints = useMemo(() => (isSmallPhone ? ['30%', '48%'] : ['26%', '42%']), [isSmallPhone]);
  const styles = useMemo(
    () => createStyles(colors, isDark, insets, isSmallPhone),
    [colors, isDark, insets, isSmallPhone]
  );

  useEffect(() => {
    if (room) {
      bottomSheetRef.current?.snapToIndex(0);
    } else {
      bottomSheetRef.current?.close();
    }
  }, [room]);

  if (!room) return null;

  const floorLabel = getFloorLabel(room.floor, t);

  const categoryInfo = getRoomCategory(room);

  const isEntrance = room.type === 'entrance' || room.code === 'GD04';
  const isSchematic = Boolean(room.isSchematic);
  const isRenovationRoom = isSchematic && room.buildingStatus === 'renovation';
  const badgeBg = categoryInfo.color || colors.primary;
  const badgeLabel = localizeBadge(categoryInfo.badge, t);

  return (
    <BottomSheet
      ref={bottomSheetRef}
      index={0}
      snapPoints={snapPoints}
      enablePanDownToClose={true}
      onClose={onClose}
      backgroundStyle={{
        backgroundColor: isDark ? '#1e293b' : '#ffffff',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        borderWidth: 1,
        borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)',
      }}
      handleIndicatorStyle={{
        backgroundColor: isDark ? '#475569' : '#cbd5e1',
        width: 40,
      }}
    >
      <BottomSheetView style={styles.contentContainer}>
        {/* Antet Sală */}
        <View style={styles.header}>
          <View style={[styles.codeBadge, { backgroundColor: badgeBg }]}>
            <Text style={styles.codeBadgeText} numberOfLines={1} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {badgeLabel}
            </Text>
          </View>
          <View style={styles.titleContainer}>
            <Text style={styles.roomName} numberOfLines={2} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {localizeRoomName(room, language, t)}
            </Text>
            <Text style={styles.roomSub} numberOfLines={2} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {isEntrance
                ? t('map.roomSheet.entranceSub')
                : `${localizeWing(room.wing, t)} • ${floorLabel}`}
            </Text>
          </View>
          {!isSchematic && onToggleFavorite && (
            <TouchableOpacity
              onPress={() => onToggleFavorite(room)}
              style={styles.favoriteBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityLabel={t('map.search.favoriteA11y')}
            >
              <Ionicons
                name={isFavorite ? 'star' : 'star-outline'}
                size={22}
                color={isFavorite ? '#f59e0b' : isDark ? '#94a3b8' : '#64748b'}
              />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={onClose}
            style={styles.closeBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons
              name="close-circle-outline"
              size={24}
              color={isDark ? '#94a3b8' : '#64748b'}
            />
          </TouchableOpacity>
        </View>

        {/* Tag-uri Sală (Categorii, Servicii & Facilități) */}
        <View style={styles.tagsContainer}>
          {categoryInfo.tagsList.map((tagItem, idx) => (
            <View
              key={`tag-${idx}`}
              style={[
                styles.tagChip,
                tagItem.isPrimary && {
                  backgroundColor: isDark ? 'rgba(14, 165, 233, 0.15)' : 'rgba(14, 165, 233, 0.1)',
                  borderColor: isDark ? 'rgba(14, 165, 233, 0.35)' : 'rgba(14, 165, 233, 0.3)',
                },
              ]}
            >
              <Ionicons
                name={tagItem.icon}
                size={13}
                color={tagItem.isPrimary ? colors.primary : isDark ? '#94a3b8' : '#64748b'}
                style={{ marginRight: 5 }}
              />
              <Text
                style={[
                  styles.tagChipText,
                  tagItem.isPrimary && { color: colors.primary, fontWeight: '700' },
                ]}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {localizeTagLabel(tagItem.label, t)}
              </Text>
            </View>
          ))}
        </View>

        {/* Butoane de Navigare sau Aviso Layout Orientativ */}
        {isSchematic ? (
          <View
            style={[
              styles.schematicNotice,
              isRenovationRoom ? styles.schematicNoticeRenovation : styles.schematicNoticeGeneral,
            ]}
          >
            <Ionicons
              name={isRenovationRoom ? 'construct-outline' : 'information-circle-outline'}
              size={18}
              color={isRenovationRoom ? '#f59e0b' : colors.primary}
              style={{ marginRight: 8, marginTop: 1 }}
            />
            <Text
              style={[
                styles.schematicNoticeText,
                { color: isRenovationRoom ? (isDark ? '#fde68a' : '#92400e') : colors.textSecondary },
              ]}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {t(
                isRenovationRoom
                  ? 'map.roomSheet.schematicNoticeRenovation'
                  : 'map.roomSheet.schematicNoticeGeneral'
              )}
            </Text>
          </View>
        ) : (
          <View style={styles.actionButtonsRow}>
            <TouchableOpacity
              style={[styles.actionBtn, styles.startBtn]}
              activeOpacity={0.8}
              onPress={() => onSetStartPoint && onSetStartPoint(room)}
            >
              <Ionicons
                name="flag-outline"
                size={18}
                color={colors.primary}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[styles.actionBtnText, { color: colors.primary }]}
                numberOfLines={1}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {t('map.roomSheet.setStart')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.actionBtn,
                styles.destBtn,
                isNavigating && { backgroundColor: '#ef4444' },
              ]}
              activeOpacity={0.8}
              onPress={() => onNavigateHere && onNavigateHere(room)}
            >
              <Ionicons
                name={isNavigating ? 'stop-circle-outline' : 'navigate-outline'}
                size={18}
                color="#ffffff"
                style={{ marginRight: 6 }}
              />
              <Text
                style={[styles.actionBtnText, { color: '#ffffff' }]}
                numberOfLines={1}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {isNavigating ? t('map.roomSheet.stopNavigation') : t('map.roomSheet.navigateHere')}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </BottomSheetView>
    </BottomSheet>
  );
};

const createStyles = (colors, isDark, insets, isSmallPhone = false) =>
  StyleSheet.create({
    contentContainer: {
      paddingHorizontal: isSmallPhone ? 16 : 20,
      paddingTop: 8,
      paddingBottom: Math.max(insets?.bottom || 0, 16) + 8,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 12,
    },
    codeBadge: {
      backgroundColor: colors.primary,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 12,
      marginRight: 12,
      minWidth: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    codeBadgeText: {
      color: '#ffffff',
      fontSize: 15,
      fontWeight: '800',
    },
    titleContainer: {
      flex: 1,
      minWidth: 0,
    },
    roomName: {
      fontSize: isSmallPhone ? 15.5 : 17,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 2,
      paddingRight: 2,
    },
    roomSub: {
      fontSize: 13,
      color: colors.textSecondary,
    },
    favoriteBtn: {
      padding: 4,
      marginRight: 4,
    },
    closeBtn: {
      padding: 4,
    },
    schematicNotice: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      padding: 12,
      borderRadius: 12,
      borderWidth: 1,
    },
    schematicNoticeRenovation: {
      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.14)' : '#fffbeb',
      borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : '#fcd34d',
    },
    schematicNoticeGeneral: {
      backgroundColor: isDark ? 'rgba(2, 132, 199, 0.12)' : '#f0f9ff',
      borderColor: isDark ? 'rgba(56, 189, 248, 0.3)' : '#bae6fd',
    },
    schematicNoticeText: {
      flex: 1,
      fontSize: 12.5,
      lineHeight: 17,
      fontWeight: '500',
    },
    tagsContainer: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 16,
    },
    tagChip: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : '#f1f5f9',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
    },
    tagChipText: {
      fontSize: 12,
      color: colors.textPrimary,
      fontWeight: '500',
    },
    actionButtonsRow: {
      flexDirection: 'row',
      gap: 12,
      alignItems: 'center',
    },
    actionBtn: {
      flexDirection: 'row',
      borderRadius: 14,
      paddingVertical: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    startBtn: {
      flex: 1,
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#f1f5f9',
      borderWidth: 1.5,
      borderColor: colors.primary,
    },
    destBtn: {
      flex: 1.4,
      backgroundColor: colors.primary,
      shadowColor: colors.primary,
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.3,
      shadowRadius: 6,
      elevation: 4,
    },
    actionBtnText: {
      fontSize: 14,
      fontWeight: '700',
    },
  });

export default RoomDetailsSheet;
