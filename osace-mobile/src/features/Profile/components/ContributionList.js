import React, { useState, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';

const INITIAL_VISIBLE = 8;

function ContributionList({ contributions }) {
  const { colors, isDark } = useThemeColor();
  const { t, intlLocale, language } = useTranslation();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [expanded, setExpanded] = useState(false);
  const isEn = language === 'en';

  if (!contributions || contributions.length === 0) {
    return null;
  }

  const visibleItems = expanded || contributions.length <= INITIAL_VISIBLE
    ? contributions
    : contributions.slice(0, INITIAL_VISIBLE);
  const hasMore = contributions.length > INITIAL_VISIBLE;

  return (
    <View style={styles.container}>
      <Text style={styles.sectionTitle}>{t('profile.contributions.sectionTitle')}</Text>
      
      {visibleItems.map((item, index) => (
        <View key={item.id} style={styles.card}>
          <View style={styles.timelineLine} />
          
          <View style={styles.iconContainer}>
            <Ionicons name="star" size={16} color="#fff" />
          </View>
          
          <View style={styles.content}>
            <View style={styles.headerRow}>
              <Text style={styles.title}>{item.title}</Text>
              <View style={styles.hoursBadge}>
                <Text style={styles.hoursText}>+{item.awarded_hours}{t('common.hoursShort')}</Text>
              </View>
            </View>
            
            <Text style={styles.description}>{item.description}</Text>
            
            <View style={styles.metaRow}>
              <Ionicons name="calendar-outline" size={14} color={colors.textSecondary} />
              <Text style={styles.dateText} maxFontSizeMultiplier={1}>
                {new Date(item.created_at.replace(' ', 'T')).toLocaleDateString(intlLocale)}
              </Text>
            </View>
          </View>
        </View>
      ))}

      {hasMore && (
        <TouchableOpacity
          style={styles.expandBtn}
          onPress={() => setExpanded((prev) => !prev)}
          activeOpacity={0.8}
        >
          <Text style={styles.expandBtnText}>
            {expanded
              ? isEn
                ? 'Show fewer'
                : 'Arată mai puține'
              : isEn
                ? `Show all ${contributions.length}`
                : `Arată toate cele ${contributions.length}`}
          </Text>
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={colors.primary}
          />
        </TouchableOpacity>
      )}
    </View>
  );
}

export default React.memo(ContributionList);

const createStyles = (colors, isDark) => StyleSheet.create({
  expandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(21,102,185,0.08)',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(21,102,185,0.18)',
    marginTop: 4,
  },
  expandBtnText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  container: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    marginTop: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginBottom: 16,
  },
  card: {
    flexDirection: 'row',
    marginBottom: 16,
    position: 'relative',
  },
  timelineLine: {
    position: 'absolute',
    left: 15,
    top: 32,
    bottom: -16,
    width: 2,
    backgroundColor: colors.border,
    zIndex: 0,
  },
  iconContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f59e0b', // amber
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    zIndex: 1,
  },
  content: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.textPrimary,
    paddingRight: 8,
  },
  hoursBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)', // light green
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  hoursText: {
    color: '#10b981',
    fontWeight: 'bold',
    fontSize: 12,
  },
  description: {
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: 8,
    lineHeight: 20,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  dateText: {
    fontSize: 12,
    color: colors.textSecondary,
    marginLeft: 4,
    flexShrink: 0,
    minWidth: 100,
  },
});
