import React, { useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { MAX_UI_FONT_SCALE } from '../../../utils/responsive';
import { CAMPUS_BUILDINGS } from '../data/campusBuildingsData';

const INDOOR_BUILDINGS = CAMPUS_BUILDINGS.filter((b) => b.hasIndoorMap);

const BuildingSelectorBar = ({
  viewMode,
  activeBuildingId,
  onSelectCampus,
  onSelectBuilding,
  style,
}) => {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const handleCampusPress = () => {
    if (viewMode !== 'campus') {
      if (Platform.OS !== 'web') {
        Haptics.selectionAsync().catch(() => {});
      }
      onSelectCampus && onSelectCampus();
    }
  };

  const handleBuildingPress = (buildingId) => {
    if (viewMode !== 'indoor' || activeBuildingId !== buildingId) {
      if (Platform.OS !== 'web') {
        Haptics.selectionAsync().catch(() => {});
      }
      onSelectBuilding && onSelectBuilding(buildingId);
    }
  };

  const isCampusActive = viewMode === 'campus';

  const getStatusDotColor = (status, isActive) => {
    if (isActive) return '#ffffff';
    if (status === 'open') return '#10b981';
    if (status === 'renovation') return '#f59e0b';
    return '#64748b';
  };

  return (
    <View style={[styles.wrapper, style]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
      >
        <TouchableOpacity
          activeOpacity={0.78}
          onPress={handleCampusPress}
          style={[
            styles.chip,
            isCampusActive ? styles.chipActive : styles.chipInactive,
          ]}
          accessibilityRole="button"
          accessibilityState={{ selected: isCampusActive }}
          accessibilityLabel={t('map.campus.campusChip')}
        >
          <Ionicons
            name="map-outline"
            size={14}
            color={isCampusActive ? '#ffffff' : colors.primary}
            style={styles.chipIcon}
          />
          <Text
            style={[
              styles.chipText,
              isCampusActive ? styles.chipTextActive : styles.chipTextInactive,
            ]}
            numberOfLines={1}
            maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
          >
            {t('map.campus.campusChip')}
          </Text>
        </TouchableOpacity>

        <View style={styles.divider} />

        {INDOOR_BUILDINGS.map((building) => {
          const isActive = viewMode === 'indoor' && activeBuildingId === building.id;
          const dotColor = getStatusDotColor(building.status, isActive);
          return (
            <TouchableOpacity
              key={building.id}
              activeOpacity={0.78}
              onPress={() => handleBuildingPress(building.id)}
              style={[
                styles.chip,
                isActive ? styles.chipActive : styles.chipInactive,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={t(building.nameKey)}
            >
              <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
              <Text
                style={[
                  styles.chipText,
                  isActive ? styles.chipTextActive : styles.chipTextInactive,
                ]}
                numberOfLines={1}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {building.shortLabel}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const createStyles = (colors, isDark) =>
  StyleSheet.create({
    wrapper: {
      marginTop: 8,
    },
    scrollContent: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingRight: 16,
      gap: 6,
    },
    divider: {
      width: 1,
      height: 20,
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.14)',
      marginHorizontal: 2,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 32,
      paddingHorizontal: 11,
      borderRadius: 16,
      borderWidth: 1,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
    },
    chipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    chipInactive: {
      backgroundColor: isDark ? 'rgba(30, 41, 59, 0.94)' : 'rgba(255, 255, 255, 0.94)',
      borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.09)',
    },
    chipIcon: {
      marginRight: 5,
    },
    statusDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      marginRight: 6,
    },
    chipText: {
      fontSize: 12,
      fontWeight: '700',
      paddingRight: 1,
    },
    chipTextActive: {
      color: '#ffffff',
    },
    chipTextInactive: {
      color: colors.textPrimary,
    },
  });

export default React.memo(BuildingSelectorBar);
