import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { MAX_UI_FONT_SCALE } from '../../../utils/responsive';

const ALL_FLOORS = [
  { id: 'E4', label: 'E4', titleKey: 'map.floors.E4' },
  { id: 'E3', label: 'E3', titleKey: 'map.floors.E3' },
  { id: 'E2', label: 'E2', titleKey: 'map.floors.E2' },
  { id: 'E1', label: 'E1', titleKey: 'map.floors.E1' },
  { id: 'P', label: 'P', titleKey: 'map.floors.P' },
  { id: 'B', label: 'B', titleKey: 'map.floors.B' },
];

const DEFAULT_FLOOR_IDS = ['E3', 'E2', 'E1', 'P', 'B'];

export function getFloorLabel(floorId, t) {
  if (!floorId) return '';
  const key = `map.floors.${floorId}`;
  const translated = t(key);
  if (translated !== key) return translated;
  return floorId;
}

const FloorSelector = ({ activeFloor, onFloorChange, floors, style }) => {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();

  const floorList = React.useMemo(() => {
    const allowedIds = Array.isArray(floors) && floors.length > 0 ? floors : DEFAULT_FLOOR_IDS;
    return ALL_FLOORS.filter((f) => allowedIds.includes(f.id));
  }, [floors]);

  const handlePress = (floorId) => {
    if (floorId !== activeFloor) {
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
      onFloorChange(floorId);
    }
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: isDark ? 'rgba(30, 41, 59, 0.92)' : 'rgba(255, 255, 255, 0.92)',
          borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)',
        },
        style,
      ]}
    >
      {floorList.map((floor) => {
        const isActive = floor.id === activeFloor;
        return (
          <TouchableOpacity
            key={floor.id}
            accessibilityRole="button"
            accessibilityLabel={t(floor.titleKey)}
            accessibilityState={{ selected: isActive }}
            activeOpacity={0.7}
            onPress={() => handlePress(floor.id)}
            style={[
              styles.floorButton,
              isActive && {
                backgroundColor: colors.primary,
                shadowColor: colors.primary,
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.35,
                shadowRadius: 4,
                elevation: 3,
              },
            ]}
          >
            <Text
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              style={[
                styles.floorText,
                {
                  color: isActive
                    ? '#ffffff'
                    : isDark
                    ? '#94a3b8'
                    : '#475569',
                },
                isActive && styles.activeFloorText,
              ]}
            >
              {floor.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 4,
    borderRadius: 24,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 5,
    alignItems: 'center',
    gap: 4,
  },
  floorButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  floorText: {
    fontSize: 13,
    fontWeight: '700',
  },
  activeFloorText: {
    fontWeight: '800',
  },
});

export default React.memo(FloorSelector);
