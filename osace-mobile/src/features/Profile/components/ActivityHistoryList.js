import React, { useState, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';

const CATEGORY_STYLE_MAP = {
  sedinta: { color: '#3498db', icon: 'briefcase' },
  social: { color: '#27ae60', icon: 'people' },
  proiect: { color: '#f59e0b', icon: 'bulb' },
  default: { color: '#6366f1', icon: 'calendar' },
};

const INITIAL_VISIBLE = 10;

function ActivityHistoryList({ events = [], title }) {
  const { colors, isDark } = useThemeColor();
  const { t, intlLocale, language } = useTranslation();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [expanded, setExpanded] = useState(false);
  const resolvedTitle = title || t('profile.history.sectionTitle');
  const isEn = language === 'en';

  if (!events || events.length === 0) {
    return (
      <View style={styles.container}>
        <Text style={styles.sectionTitle}>{resolvedTitle}</Text>
        <View style={styles.emptyCard}>
          <Ionicons name="calendar-outline" size={28} color={colors.textSecondary} />
          <Text style={styles.emptyText}>{t('profile.history.empty')}</Text>
        </View>
      </View>
    );
  }

  const formatEventDate = (dateStr) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr.replace(' ', 'T'));
      return d.toLocaleDateString(intlLocale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch (e) {
      return dateStr;
    }
  };

  const visibleEvents = expanded || events.length <= INITIAL_VISIBLE
    ? events
    : events.slice(0, INITIAL_VISIBLE);
  const hasMore = events.length > INITIAL_VISIBLE;

  return (
    <View style={styles.container}>
      <Text style={styles.sectionTitle}>{resolvedTitle} ({events.length})</Text>

      {visibleEvents.map((event, index) => {
        const catMeta = CATEGORY_STYLE_MAP[event.category] || CATEGORY_STYLE_MAP.default;
        const catLabel = CATEGORY_STYLE_MAP[event.category]
          ? t(`common.categories.${event.category}`)
          : t('profile.history.categoryDefault');
        const rawMult = Number(event.hours_multiplier || 1);
        const hasBonusMultiplier = Number.isFinite(rawMult) && rawMult > 1;
        const multLabel = hasBonusMultiplier
          ? (Number.isInteger(rawMult) ? String(rawMult) : String(Math.round(rawMult * 100) / 100))
          : '';
        const fallbackHrs = (parseFloat(event.duration_hours) || 0) * (hasBonusMultiplier ? rawMult : 1);
        const hoursNum = parseFloat(event.awarded_hours ?? fallbackHrs) || 0;
        const hoursUnit = t('common.hoursShort');
        const hoursFormatted = Number.isInteger(hoursNum) ? `${hoursNum}${hoursUnit}` : `${hoursNum.toFixed(1)}${hoursUnit}`;
        const locationText = event.location?.trim() || t('profile.history.defaultLocation');

        return (
          <View key={event.id || index} style={styles.card}>
            {index < visibleEvents.length - 1 && <View style={styles.timelineLine} />}

            <View style={[styles.iconContainer, { backgroundColor: catMeta.color }]}>
              <Ionicons name={catMeta.icon} size={16} color="#fff" />
            </View>

            <View style={styles.content}>
              {/* Header: Titlu + Ore Acordate */}
              <View style={styles.headerRow}>
                <Text style={styles.title} numberOfLines={2}>
                  {event.title}
                </Text>
                <View style={styles.hoursBadge}>
                  <Text style={styles.hoursText}>+{hoursFormatted}</Text>
                </View>
              </View>

              {/* Tag Categorie + Multiplicator */}
              <View style={styles.categoryRow}>
                <View style={[styles.categoryChip, { backgroundColor: `${catMeta.color}20` }]}>
                  <Text style={[styles.categoryText, { color: catMeta.color }]}>
                    {catLabel}
                  </Text>
                </View>
                {hasBonusMultiplier && (
                  <View style={styles.multiplierChip}>
                    <Text style={styles.multiplierText}>
                      {t('events.home.multiplierBadge', { mult: multLabel })}
                    </Text>
                  </View>
                )}
              </View>

              {/* Informații Metadate: Dată + Locație vizibilă */}
              <View style={styles.metaBlock}>
                <View style={styles.metaRow}>
                  <Ionicons name="calendar-outline" size={14} color={colors.textSecondary} />
                  <Text style={styles.metaDateText} maxFontSizeMultiplier={1}>
                    {formatEventDate(event.start_time)}
                  </Text>
                </View>

                <View style={styles.locationRow}>
                  <View style={styles.locationIconWrap}>
                    <Ionicons name="location-sharp" size={14} color="#e74c3c" />
                  </View>
                  <Text style={styles.locationText} numberOfLines={2}>
                    {locationText}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        );
      })}

      {hasMore && (
        <TouchableOpacity
          style={styles.expandBtn}
          onPress={() => setExpanded((prev) => !prev)}
          activeOpacity={0.8}
        >
          <Text style={styles.expandBtnText}>
            {expanded
              ? isEn
                ? 'Show fewer activities'
                : 'Arată mai puține activități'
              : isEn
                ? `Show all ${events.length} activities`
                : `Arată toate cele ${events.length} activități`}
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

export default React.memo(ActivityHistoryList);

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
    marginBottom: 14,
    position: 'relative',
  },
  timelineLine: {
    position: 'absolute',
    left: 17,
    top: 36,
    bottom: -14,
    width: 2,
    backgroundColor: colors.border,
    zIndex: 0,
  },
  iconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    zIndex: 1,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
  },
  content: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 6,
  },
  title: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
    lineHeight: 21,
  },
  hoursBadge: {
    backgroundColor: isDark ? 'rgba(39, 174, 96, 0.25)' : 'rgba(39, 174, 96, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(39, 174, 96, 0.4)' : 'rgba(39, 174, 96, 0.25)',
  },
  hoursText: {
    color: '#27ae60',
    fontWeight: 'bold',
    fontSize: 13,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  multiplierChip: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
    backgroundColor: isDark ? 'rgba(245, 158, 11, 0.22)' : '#FEF3C7',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(245, 158, 11, 0.5)' : '#F59E0B',
  },
  multiplierText: {
    fontSize: 10,
    fontWeight: '900',
    color: isDark ? '#FBBF24' : '#B45309',
  },
  categoryChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  categoryText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  metaBlock: {
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
    paddingTop: 8,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaDateText: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  locationIconWrap: {
    width: 16,
    alignItems: 'center',
  },
  locationText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: isDark ? '#e2e8f0' : '#334155',
    lineHeight: 17,
  },
  emptyCard: {
    backgroundColor: colors.card,
    borderRadius: 14,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
    width: '100%',
  },
  emptyText: {
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    flexWrap: 'wrap',
    maxWidth: '90%',
  },
});
