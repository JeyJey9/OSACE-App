import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColor } from '../../../constants/useThemeColor';

/**
 * Bară segmentată reutilizabilă pentru hub-urile din meniul Admin/Coordonare.
 */
export default function AdminHubTabBar({ tabs, activeKey, onSelect }) {
  const { colors, isDark } = useThemeColor();

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: colors.card,
          borderBottomColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
        },
      ]}
    >
      <View
        style={[
          styles.track,
          { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9' },
        ]}
      >
        {tabs.map((tab) => {
          const isActive = tab.key === activeKey;
          const badgeCount = tab.badgeCount || 0;

          return (
            <TouchableOpacity
              key={tab.key}
              activeOpacity={0.75}
              onPress={() => onSelect(tab.key)}
              style={[
                styles.tabBtn,
                isActive && [
                  styles.tabBtnActive,
                  {
                    backgroundColor: isDark ? `${colors.primary}26` : colors.card,
                    borderColor: isDark ? `${colors.primary}55` : `${colors.primary}30`,
                  },
                ],
              ]}
            >
              {!!tab.icon && (
                <Ionicons
                  name={tab.icon}
                  size={15}
                  color={isActive ? colors.primary : colors.textSecondary}
                />
              )}
              <Text
                style={[
                  styles.tabLabel,
                  { color: isActive ? colors.primary : colors.textSecondary },
                  isActive && styles.tabLabelActive,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {tab.label}
              </Text>
              {badgeCount > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  track: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabBtnActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  tabLabelActive: {
    fontWeight: '800',
  },
  badge: {
    backgroundColor: '#e74c3c',
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },
});
