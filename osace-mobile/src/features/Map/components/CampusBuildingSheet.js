import React, { useMemo, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import BottomSheet, { BottomSheetView } from '@gorhom/bottom-sheet';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { useResponsiveLayout, MAX_UI_FONT_SCALE } from '../../../utils/responsive';

const CampusBuildingSheet = ({
  building,
  selectedSubWing = null,
  onClose,
  onEnterBuilding,
}) => {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const { insets, isSmallPhone } = useResponsiveLayout();
  const bottomSheetRef = useRef(null);

  const snapPoints = useMemo(() => (isSmallPhone ? ['30%', '46%'] : ['26%', '40%']), [isSmallPhone]);
  const styles = useMemo(
    () => createStyles(colors, isDark, insets, isSmallPhone),
    [colors, isDark, insets, isSmallPhone]
  );

  useEffect(() => {
    if (building) {
      bottomSheetRef.current?.snapToIndex(0);
    } else {
      bottomSheetRef.current?.close();
    }
  }, [building]);

  if (!building) return null;

  const isOpen = building.status === 'open';
  const isRenovation = building.status === 'renovation';
  const isSchematic = building.status === 'schematic';

  const statusConfig = isOpen
    ? {
        bg: isDark ? 'rgba(16, 185, 129, 0.18)' : '#ecfdf5',
        border: isDark ? 'rgba(16, 185, 129, 0.45)' : '#6ee7b7',
        color: isDark ? '#6ee7b7' : '#047857',
        icon: 'checkmark-circle',
        label: t('map.campus.statusOpen'),
      }
    : isRenovation
      ? {
          bg: isDark ? 'rgba(245, 158, 11, 0.16)' : '#fffbeb',
          border: isDark ? 'rgba(245, 158, 11, 0.4)' : '#fcd34d',
          color: isDark ? '#fcd34d' : '#b45309',
          icon: 'construct-outline',
          label: t('map.campus.statusRenovation'),
        }
      : isSchematic
        ? {
            bg: isDark ? 'rgba(99, 102, 241, 0.18)' : '#eef2ff',
            border: isDark ? 'rgba(129, 140, 248, 0.4)' : '#a5b4fc',
            color: isDark ? '#a5b4fc' : '#4338ca',
            icon: 'layers-outline',
            label: t('map.campus.statusSchematic'),
          }
        : {
            bg: isDark ? 'rgba(100, 116, 139, 0.2)' : '#f1f5f9',
            border: isDark ? 'rgba(148, 163, 184, 0.35)' : '#cbd5e1',
            color: isDark ? '#cbd5e1' : '#334155',
            icon: 'business-outline',
            label: t('map.campus.statusLandmark'),
          };

  const badgeBg = isOpen ? '#0284c7' : isRenovation ? '#d97706' : isSchematic ? '#4f46e5' : '#64748b';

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
        <View style={styles.header}>
          <View style={[styles.codeBadge, { backgroundColor: badgeBg }]}>
            <Text style={styles.codeBadgeText} numberOfLines={1} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {building.shortLabel}
            </Text>
          </View>
          <View style={styles.titleContainer}>
            <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {t(building.nameKey)}
            </Text>
            <Text style={styles.subtitle} numberOfLines={2} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {selectedSubWing
                ? `${selectedSubWing.label} • ${building.code}`
                : `${t(building.subtitleKey)} • ${building.code}`}
            </Text>
          </View>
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

        <View style={styles.chipsRow}>
          <View
            style={[
              styles.statusChip,
              { backgroundColor: statusConfig.bg, borderColor: statusConfig.border },
            ]}
          >
            <Ionicons name={statusConfig.icon} size={14} color={statusConfig.color} style={{ marginRight: 5 }} />
            <Text
              style={[styles.statusChipText, { color: statusConfig.color }]}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {statusConfig.label}
            </Text>
          </View>

          <View style={styles.metaChip}>
            <Ionicons name="layers-outline" size={13} color={colors.textSecondary} style={{ marginRight: 4 }} />
            <Text style={styles.metaChipText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {t(building.metaKey)}
            </Text>
          </View>
        </View>

        {building.hasIndoorMap ? (
          <TouchableOpacity
            style={[styles.ctaButton, { backgroundColor: badgeBg }]}
            activeOpacity={0.82}
            onPress={() => onEnterBuilding && onEnterBuilding(building, selectedSubWing)}
          >
            <Ionicons
              name={building.isDetailed ? 'navigate-outline' : 'map-outline'}
              size={18}
              color="#ffffff"
              style={{ marginRight: 8 }}
            />
            <Text style={styles.ctaText} numberOfLines={1} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {building.isDetailed
                ? t('map.campus.openDetailedMap')
                : t('map.campus.openSchematicMap')}
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.infoBox}>
            <Ionicons name="information-circle-outline" size={18} color={colors.textSecondary} style={{ marginRight: 8 }} />
            <Text style={styles.infoText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {t('map.campus.noIndoorHint')}
            </Text>
          </View>
        )}
      </BottomSheetView>
    </BottomSheet>
  );
};

const createStyles = (colors, isDark, insets, isSmallPhone) =>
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
      paddingHorizontal: 11,
      paddingVertical: 8,
      borderRadius: 12,
      marginRight: 12,
      minWidth: 56,
      alignItems: 'center',
      justifyContent: 'center',
    },
    codeBadgeText: {
      color: '#ffffff',
      fontSize: 13.5,
      fontWeight: '800',
    },
    titleContainer: {
      flex: 1,
      minWidth: 0,
    },
    title: {
      fontSize: isSmallPhone ? 15.5 : 17,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 2,
    },
    subtitle: {
      fontSize: 12.5,
      color: colors.textSecondary,
    },
    closeBtn: {
      padding: 4,
    },
    chipsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 16,
    },
    statusChip: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 10,
      borderWidth: 1,
    },
    statusChipText: {
      fontSize: 12,
      fontWeight: '700',
    },
    metaChip: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : '#f1f5f9',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
    },
    metaChipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    ctaButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      paddingVertical: 13,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.22,
      shadowRadius: 6,
      elevation: 4,
    },
    ctaText: {
      color: '#ffffff',
      fontSize: 14,
      fontWeight: '700',
    },
    infoBox: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 11,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
    },
    infoText: {
      flex: 1,
      fontSize: 12.5,
      color: colors.textSecondary,
      lineHeight: 17,
    },
  });

export default CampusBuildingSheet;
