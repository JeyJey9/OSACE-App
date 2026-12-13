// src/features/Profile/components/BadgeList.js
import React, { useState, useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Modal, StyleSheet, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';

const formatCompactPeriod = (raw) => {
  if (!raw || typeof raw !== 'string') return '';
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length <= 1) return parts[0] || '';
  return `${parts[parts.length - 1]} (×${parts.length})`;
};

function BadgeList({ badges, isOwnProfile = true }) {
  const { colors, isDark, isProfileThemed } = useThemeColor();
  const { t, translateBadge } = useTranslation();
  const STANDARD_BLUE = isDark ? '#4A90E2' : '#1566B9';
  const styles = useMemo(() => createStyles(colors, isDark, STANDARD_BLUE, isProfileThemed), [colors, isDark, STANDARD_BLUE, isProfileThemed]);

  const [selectedBadge, setSelectedBadge] = useState(null);
  const translatedSelected = selectedBadge ? translateBadge(selectedBadge) : null;

  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>{t('badges.sectionTitle', { count: badges?.length || 0 })}</Text>
      <View style={styles.badgesContainer}>
        {(!badges || badges.length === 0) ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="ribbon-outline" size={32} color={colors.textSecondary} style={{ marginBottom: 8, opacity: 0.5 }} />
            <Text style={styles.emptyBadgesText}>
              {isOwnProfile ? t('badges.emptyOwn') : t('badges.emptyOther')}
            </Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.badgeListContent}
          >
            {badges.map((item) => {
              const translated = translateBadge(item);
              return (
                <TouchableOpacity
                  key={item.id.toString()}
                  style={styles.badgeItem}
                  onPress={() => setSelectedBadge(item)}
                >
                  <View style={styles.badgeIconContainer}>
                    <Ionicons name={item.icon_name} size={32} color={colors.primary} />
                  </View>
                  <Text style={styles.badgeName} numberOfLines={2}>{translated.name}</Text>
                  {!!item.period_label && (
                    <Text style={styles.badgePeriodTag} numberOfLines={1}>
                      {formatCompactPeriod(item.period_label)}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* Custom Glass Modal pentru Badge-uri */}
      <Modal
        visible={selectedBadge !== null}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setSelectedBadge(null)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setSelectedBadge(null)}>
          <Pressable style={styles.modalContent} onPress={(e) => e.stopPropagation()}>
            {selectedBadge && (
              <>
                <View style={styles.modalIconBox}>
                  <Ionicons name={selectedBadge.icon_name} size={60} color={STANDARD_BLUE} />
                </View>
                <Text style={styles.modalTitle}>{translatedSelected.name}</Text>
                <Text style={styles.modalDescription}>{translatedSelected.description}</Text>

                {!!selectedBadge.period_label && (
                  <View style={styles.modalPeriodBox}>
                    <Ionicons name="calendar-outline" size={15} color="#d97706" />
                    <Text style={styles.modalPeriodText}>
                      {t('badges.earnedPeriod', { period: selectedBadge.period_label })}
                    </Text>
                  </View>
                )}

                <TouchableOpacity 
                  style={styles.modalButton} 
                  onPress={() => setSelectedBadge(null)}
                >
                  <Text style={styles.modalButtonText}>{t('common.ok')}</Text>
                </TouchableOpacity>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

export default React.memo(BadgeList);

const createStyles = (colors, isDark, STANDARD_BLUE, isProfileThemed = false) => StyleSheet.create({
  card: {
    paddingHorizontal: 20,
    marginTop: 10,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 1.5,
    marginBottom: 12,
    marginLeft: 4,
  },
  badgesContainer: {
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: isProfileThemed ? colors.border : isDark ? 'rgba(255,255,255,0.05)' : colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: isDark ? 0.2 : 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  badgeListContent: {
    padding: 16,
    paddingVertical: 20,
  },
  badgeItem: {
    alignItems: 'center',
    width: 85, 
    marginRight: 10,
  },
  badgeIconContainer: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f5f6fa',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#e1e5eb',
  },
  badgeName: {
    fontSize: 11,
    color: colors.textPrimary,
    textAlign: 'center',
    fontWeight: '700',
    lineHeight: 14,
  },
  badgePeriodTag: {
    fontSize: 9.5,
    fontWeight: '700',
    color: isDark ? '#fbbf24' : '#d97706',
    marginTop: 3,
    textAlign: 'center',
    maxWidth: 82,
  },
  modalPeriodBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: isDark ? 'rgba(245, 158, 11, 0.14)' : '#fffbeb',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : '#fde68a',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    marginBottom: 22,
  },
  modalPeriodText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: isDark ? '#fbbf24' : '#b45309',
  },
  emptyContainer: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 28,
    paddingHorizontal: 20,
  },
  emptyBadgesText: {
    fontSize: 13,
    color: colors.textSecondary,
    fontWeight: '600',
    textAlign: 'center',
  },

  /* Modal Styles */
  modalOverlay: {
    flex: 1,
    backgroundColor: isDark ? 'rgba(0,0,0,0.85)' : 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    width: '80%',
    backgroundColor: colors.card,
    borderRadius: 28,
    padding: 30,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 10,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'transparent',
  },
  modalIconBox: {
    width: 90,
    height: 90,
    borderRadius: 30,
    backgroundColor: STANDARD_BLUE + '15',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
    borderWidth: 2,
    borderColor: STANDARD_BLUE + '30',
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: 10,
  },
  modalDescription: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 30,
    fontWeight: '500',
  },
  modalButton: {
    backgroundColor: STANDARD_BLUE,
    paddingVertical: 14,
    paddingHorizontal: 35,
    borderRadius: 16,
    width: '100%',
    alignItems: 'center',
    shadowColor: STANDARD_BLUE,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  modalButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 1,
  },
});