import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Alert,
  TouchableOpacity,
  RefreshControl,
  ScrollView,
  Platform,
} from 'react-native';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import api from '../../../services/api';
import screenCache from '../../../services/screenCache';
import Ionicons from '@expo/vector-icons/Ionicons';
import HistorySkeleton from '../components/HistorySkeleton';
import EmptyState from '../../../components/EmptyState';
import { useThemeColor } from '../../../constants/useThemeColor';
import DropdownPicker from '../../../components/DropdownPicker';
import { getDefaultAcademicYear } from '../../../constants/periodFilters';

import { useAuth } from '../../Auth/AuthContext';
import { useTranslation } from '../../../i18n/LanguageContext';

export default function HistoryScreen() {
  const navigation = useNavigation();
  const { user, reloadUser } = useAuth();
  const currentUserId = user?.userId || user?.id;
  const { t, intlLocale } = useTranslation();

  // ─── Cache: folosim cheie compusă din mod + an pentru fiecare combinație de filtre ───
  const defaultYear = useMemo(() => getDefaultAcademicYear(), []);
  const getCacheKey = (mode, year) => `history_${mode}_${year ?? 'all'}`;
  const initialCacheKey = getCacheKey('mine', defaultYear);
  const initialCached = screenCache.get(initialCacheKey);

  const [pastEvents, setPastEvents] = useState(initialCached ?? []);
  const [loading, setLoading] = useState(initialCached === null);
  const [refreshing, setRefreshing] = useState(false);
  const [viewMode, setViewMode] = useState('mine');
  const [availableYears, setAvailableYears] = useState([]);
  const [selectedYear, setSelectedYear] = useState(defaultYear);
  const { colors, isDark } = useThemeColor();
  // Skeleton apare doar la prima încărcare; schimbarea filtrelor arată skeleton (intenționat)
  const hasLoadedOnce = useRef(initialCached !== null);

  const CATEGORY_TAGS = {
    sedinta: { label: t('common.categories.sedinta'), color: '#3498db' },
    social: { label: t('common.categories.social'), color: '#27ae60' },
    proiect: { label: t('common.categories.proiect'), color: '#f39c12' },
    default: { label: t('events.categoryDefault'), color: colors.textSecondary }
  };

  const STANDARD_BLUE = colors.primary;

  const formatData = (isoString) => {
    if (!isoString) return t('events.na');
    return new Date(isoString.replace(' ', 'T')).toLocaleString(intlLocale, {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  };

  const fetchPastEvents = async (mode = viewMode, yearParam = selectedYear, { silent = false } = {}) => {
    const cacheKey = getCacheKey(mode, yearParam);
    if (!silent) setLoading(true);
    try {
      const yearQuery = yearParam && yearParam !== 'all' ? `?year=${yearParam}` : '?year=all';
      if (mode === 'mine') {
        const [eventsRes, contribRes] = await Promise.all([
          api.get(`/api/profile/my-past-events${yearQuery}`),
          currentUserId
            ? api.get(`/api/profile/${currentUserId}/contributions${yearQuery}`).catch(() => ({ data: [] }))
            : Promise.resolve({ data: [] }),
        ]);

        const eventItems = (Array.isArray(eventsRes.data) ? eventsRes.data : []).map((ev) => ({
          ...ev,
          _itemType: 'event',
          _sortDate: ev.start_time || ev.end_time || '',
        }));

        const contribItems = (Array.isArray(contribRes?.data) ? contribRes.data : []).map((c) => ({
          ...c,
          _itemType: 'contribution',
          _sortDate: c.created_at || '',
        }));

        const merged = [...eventItems, ...contribItems].sort((a, b) => {
          const timeA = a._sortDate ? new Date(String(a._sortDate).replace(' ', 'T')).getTime() : 0;
          const timeB = b._sortDate ? new Date(String(b._sortDate).replace(' ', 'T')).getTime() : 0;
          return timeB - timeA;
        });

        screenCache.set(cacheKey, merged);
        setPastEvents(merged);
      } else {
        const response = await api.get(`/api/profile/all-past-events${yearQuery}`);
        const eventItems = (Array.isArray(response.data) ? response.data : []).map((ev) => ({
          ...ev,
          _itemType: 'event',
        }));
        screenCache.set(cacheKey, eventItems);
        setPastEvents(eventItems);
      }
    } catch (error) {
      console.error("Eroare la preluarea istoricului:", error);
      if (!silent) Alert.alert(t('common.error'), t('events.history.loadError'));
    } finally {
      setLoading(false);
      hasLoadedOnce.current = true;
    }
  };

  const fetchAvailableYears = async () => {
    try {
      const response = await api.get('/api/leaderboard/available-years');
      setAvailableYears(response.data);
    } catch (error) {
      console.error("Eroare la preluarea anilor disponibili:", error);
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    // Invalideză cache-ul pentru combinația curentă de filtre
    screenCache.invalidate(getCacheKey(viewMode, selectedYear));
    await Promise.all([
      fetchPastEvents(viewMode, selectedYear, { silent: true }),
      fetchAvailableYears(),
      reloadUser()
    ]);
    setRefreshing(false);
  }, [reloadUser, viewMode, selectedYear]);

  useFocusEffect(
    useCallback(() => {
      // La revenirea pe tab: dacă avem cache pentru filtrele curente → fetch silentios
      // La schimbarea filtrelor (viewMode/selectedYear): loading=true e setat de butoanele UI
      const cacheKey = getCacheKey(viewMode, selectedYear);
      const hasCached = screenCache.get(cacheKey) !== null;
      // La primul focus, actualizăm cu cache-ul deja încărcat în state init
      if (hasCached && hasLoadedOnce.current) {
        const cachedData = screenCache.get(cacheKey);
        if (cachedData) setPastEvents(cachedData);
      }
      fetchAvailableYears();
      fetchPastEvents(viewMode, selectedYear, { silent: hasCached });
    }, [viewMode, selectedYear, currentUserId])
  );

  const handleYearChange = (yearStartYear) => {
    setSelectedYear(yearStartYear);
  };

  const stats = useMemo(() => {
    let total = 0, social = 0, proiect = 0, sedinta = 0, contributie = 0;

    pastEvents.forEach((item) => {
      if (item._itemType === 'contribution') {
        const hours = parseFloat(item.awarded_hours) || 0;
        contributie += hours;
        total += hours;
        return;
      }

      if (item.confirmation_status === 'attended' || item.confirmation_status === 'checked_in') {
        const fallbackHours = (parseFloat(item.duration_hours) || 0) * (Number(item.hours_multiplier || 1) || 1);
        const hours = parseFloat(item.awarded_hours ?? fallbackHours) || 0;
        total += hours;

        if (item.category === 'social') social += hours;
        else if (item.category === 'proiect') proiect += hours;
        else if (item.category === 'sedinta') sedinta += hours;
      }
    });

    return { total, social, proiect, sedinta, contributie };
  }, [pastEvents]);

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const renderHistoryItem = ({ item }) => {
    if (item._itemType === 'contribution') {
      const contribColor = isDark ? '#a855f7' : '#8e44ad';
      const statusBg = isDark ? 'rgba(46, 204, 113, 0.15)' : '#E8F8F5';
      const statusColor = '#27ae60';

      return (
        <View style={[styles.eventItem, { borderColor: isDark ? 'rgba(255,255,255,0.06)' : colors.border }]}>
          <View style={styles.cardHeader}>
            <Text style={styles.eventTitle} numberOfLines={2}>{item.title}</Text>
            <View style={[styles.tagBadge, { backgroundColor: 'rgba(142, 68, 173, 0.16)' }]}>
              <Text style={[styles.tagText, { color: contribColor }]}>{t('events.history.categoryContribution')}</Text>
            </View>
          </View>

          <View style={styles.cardBody}>
            {Boolean(item.description) && (
              <Text style={styles.contributionDesc}>{item.description}</Text>
            )}
            <View style={styles.infoRow}>
              <View style={styles.infoIconWrapper}>
                <Ionicons name="calendar-outline" size={14} color={colors.textSecondary} />
              </View>
              <Text style={styles.eventDetails} maxFontSizeMultiplier={1}>{formatData(item.created_at)}</Text>
            </View>
            <View style={styles.infoRow}>
              <View style={styles.infoIconWrapper}>
                <Ionicons name="star" size={14} color="#f1c40f" />
              </View>
              <Text style={styles.eventHours}>
                {t('events.history.hoursEarned', { hours: parseFloat(item.awarded_hours ?? 0).toFixed(1) })}
              </Text>
            </View>
          </View>

          <View style={styles.cardFooter}>
            <View style={[styles.statusBadge, { backgroundColor: statusBg, borderColor: isDark ? statusColor + '30' : statusColor + '20' }]}>
              <Ionicons name="checkmark-circle" size={14} color={statusColor} />
              <Text style={[styles.statusText, { color: statusColor }]}>{t('events.history.statusApproved')}</Text>
            </View>
          </View>
        </View>
      );
    }

    const isAttended = item.confirmation_status === 'attended';
    const isCheckedIn = item.confirmation_status === 'checked_in';
    const isAbsent = item.confirmation_status === 'absent';

    const tag = CATEGORY_TAGS[item.category] || CATEGORY_TAGS.default;

    let iconName = 'close-circle';
    let iconColor = '#e74c3c';
    let statusText = t('events.history.statusAbsent');
    let statusBg = isDark ? 'rgba(231, 76, 60, 0.15)' : '#FDEDEC';

    if (isAttended || isCheckedIn) {
      iconName = 'checkmark-circle';
      iconColor = '#27ae60';
      statusText = t('events.history.statusPresent');
      statusBg = isDark ? 'rgba(46, 204, 113, 0.15)' : '#E8F8F5';
    } else if (isAbsent) {
      iconName = 'close-circle';
      iconColor = '#e74c3c';
      statusText = t('events.history.statusAbsent');
      statusBg = isDark ? 'rgba(231, 76, 60, 0.15)' : '#FDEDEC';
    }

    const rawMult = Number(item.hours_multiplier || 1);
    const hasBonusMultiplier = Number.isFinite(rawMult) && rawMult > 1;
    const multLabel = hasBonusMultiplier
      ? (Number.isInteger(rawMult) ? String(rawMult) : String(Math.round(rawMult * 100) / 100))
      : '';
    const fallbackEarned = (parseFloat(item.duration_hours) || 0) * (hasBonusMultiplier ? rawMult : 1);

    return (
      <TouchableOpacity
        style={[styles.eventItem, { borderColor: isDark ? 'rgba(255,255,255,0.06)' : colors.border }]}
        onPress={() => navigation.navigate('EventDetail', { eventId: item.event_id || item.id, eventTitle: item.title })}
        activeOpacity={0.7}
      >
        <View style={styles.cardHeader}>
          <Text style={styles.eventTitle} numberOfLines={1}>{item.title}</Text>
          <View style={styles.headerBadges}>
            {hasBonusMultiplier && (
              <View style={styles.multiplierBadge}>
                <Text style={styles.multiplierBadgeText}>
                  {t('events.home.multiplierBadge', { mult: multLabel })}
                </Text>
              </View>
            )}
            <View style={[styles.tagBadge, { backgroundColor: tag.color + '20' }]}>
              <Text style={[styles.tagText, { color: tag.color }]}>{tag.label}</Text>
            </View>
          </View>
        </View>

        <View style={styles.cardBody}>
          <View style={styles.dateIntervalContainer}>
            <View style={styles.dateRow}>
              <View style={[styles.dateDot, { backgroundColor: '#2ecc71' }]} />
              <Text style={[styles.eventDetails, { flex: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1}>{formatData(item.start_time)}</Text>
            </View>
            <View style={styles.dateDivider} />
            <View style={styles.dateRow}>
              <View style={[styles.dateDot, { backgroundColor: '#e74c3c' }]} />
              <Text style={[styles.eventDetails, { flex: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1}>{formatData(item.end_time)}</Text>
            </View>
          </View>

          {(isAttended || isCheckedIn) && (
            <View style={styles.infoRow}>
              <View style={styles.infoIconWrapper}>
                <Ionicons name="star" size={14} color="#f1c40f" />
              </View>
              <Text style={styles.eventHours}>{t('events.history.hoursEarned', { hours: parseFloat(item.awarded_hours ?? fallbackEarned ?? 0).toFixed(1) })}</Text>
            </View>
          )}
        </View>

        <View style={styles.cardFooter}>
          <View style={[styles.statusBadge, { backgroundColor: statusBg, borderColor: isDark ? iconColor + '30' : iconColor + '20' }]}>
            <Ionicons name={iconName} size={14} color={iconColor} />
            <Text style={[styles.statusText, { color: iconColor }]}>{statusText}</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const ListHeader = () => {
    const dropdownOptions = availableYears.map(y => ({ label: t('events.history.yearOption', { label: y.label }), value: y.startYear }));
    dropdownOptions.push({ label: t('events.history.allHoursOption'), value: 'all' });

    return (
      <View>
        <View style={styles.dropdownWrapper}>
          <DropdownPicker
            options={dropdownOptions}
            selectedValue={selectedYear || (availableYears[0] ? availableYears[0].startYear : null)}
            onValueChange={handleYearChange}
            placeholder={t('events.history.periodPlaceholder')}
          />
        </View>

        {viewMode === 'mine' && (
          <>
            <View style={styles.totalHoursCard}>
              <Ionicons name="time-outline" size={140} color="rgba(255,255,255,0.15)" style={styles.bgIcon} />
              <Text style={styles.totalHoursLabel}>{t('events.history.totalHoursLabel')}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
                <Text style={styles.totalHoursValue}>{stats.total.toFixed(1)}</Text>
                <Text style={styles.totalHoursUnit}> {t('common.hoursUnit')}</Text>
              </View>
            </View>

            <View style={styles.miniCardGrid}>
              <View style={styles.miniCardRow}>
                <View style={[styles.miniCard, { backgroundColor: 'rgba(39, 174, 96, 0.12)' }]}>
                  <Text style={[styles.miniCardValue, { color: '#27ae60' }]}>{stats.social.toFixed(1)}</Text>
                  <Text style={styles.miniCardLabel}>{t('events.history.miniSocial')}</Text>
                </View>

                <View style={[styles.miniCard, { backgroundColor: 'rgba(243, 156, 18, 0.12)' }]}>
                  <Text style={[styles.miniCardValue, { color: '#f39c12' }]}>{stats.proiect.toFixed(1)}</Text>
                  <Text style={styles.miniCardLabel}>{t('events.history.miniProject')}</Text>
                </View>
              </View>

              <View style={styles.miniCardRow}>
                <View style={[styles.miniCard, { backgroundColor: 'rgba(52, 152, 219, 0.12)' }]}>
                  <Text style={[styles.miniCardValue, { color: '#3498db' }]}>{stats.sedinta.toFixed(1)}</Text>
                  <Text style={styles.miniCardLabel}>{t('events.history.miniMeeting')}</Text>
                </View>

                <View style={[styles.miniCard, { backgroundColor: 'rgba(142, 68, 173, 0.14)' }]}>
                  <Text style={[styles.miniCardValue, { color: isDark ? '#a855f7' : '#8e44ad' }]}>
                    {stats.contributie.toFixed(1)}
                  </Text>
                  <Text style={styles.miniCardLabel}>{t('events.history.miniContribution')}</Text>
                </View>
              </View>
            </View>
          </>
        )}

        <Text style={styles.listHeader}>
          {viewMode === 'mine' ? t('events.history.listHeaderMine') : t('events.history.listHeaderAll')}
        </Text>
      </View>
    );
  };

  const emptyHistoryElement = useMemo(
    () => (
      <EmptyState
        illustration="no_history"
        title={t('events.history.emptyTitle')}
        subtitle={t('events.history.emptySubtitle')}
      />
    ),
    [t]
  );

  return (
    <ScreenContainer scrollable={false}>

        <View style={styles.toggleContainer}>
          <TouchableOpacity
            style={[styles.toggleBtn, viewMode === 'mine' && styles.toggleBtnActive]}
            onPress={() => { setViewMode('mine'); setLoading(true); }}
          >
            <Text style={[styles.toggleText, viewMode === 'mine' && styles.toggleTextActive]}>{t('events.history.tabMine')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleBtn, viewMode === 'all' && styles.toggleBtnActive]}
            onPress={() => { setViewMode('all'); setLoading(true); }}
          >
            <Text style={[styles.toggleText, viewMode === 'all' && styles.toggleTextActive]}>{t('events.history.tabAll')}</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <HistorySkeleton />
        ) : (
          <FlatList
            data={pastEvents}
            renderItem={renderHistoryItem}
            keyExtractor={(item, index) => `${item._itemType || 'event'}-${item.id ?? index}`}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            windowSize={7}
            initialNumToRender={8}
            maxToRenderPerBatch={6}
            updateCellsBatchingPeriod={50}
            removeClippedSubviews={Platform.OS === 'android'}

            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            }

            ListHeaderComponent={ListHeader}
            ListEmptyComponent={emptyHistoryElement}
          />
        )}
      </ScreenContainer>
    );
  }

  const createStyles = (colors, isDark) => StyleSheet.create({
    dropdownWrapper: { paddingHorizontal: 20, paddingTop: 10 },
    toggleContainer: {
      flexDirection: 'row',
      marginHorizontal: 20,
      marginTop: 15,
      marginBottom: 5,
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f0f0f0',
      borderRadius: 12,
      padding: 4,
    },
    toggleBtn: {
      flex: 1,
      paddingVertical: 10,
      alignItems: 'center',
      borderRadius: 8,
    },
    toggleBtnActive: {
      backgroundColor: colors.card,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 2,
    },
    toggleText: {
      fontSize: 14,
      color: colors.textSecondary,
      fontWeight: '600',
    },
    toggleTextActive: {
      color: colors.primary,
    },
    listHeader: {
      fontSize: 20,
      fontWeight: '800',
      paddingHorizontal: 20,
      marginTop: 15,
      marginBottom: 15,
      color: colors.textPrimary,
    },
    listContent: {
      paddingBottom: 110, // Floating tab bar clearance
    },

    totalHoursCard: {
      backgroundColor: colors.primary,
      marginHorizontal: 20,
      marginTop: 20,
      marginBottom: 15,
      padding: 30,
      borderRadius: 24,
      alignItems: 'center',
      overflow: 'hidden',
      shadowColor: colors.primary, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 8,
    },
    bgIcon: {
      position: 'absolute',
      right: -20,
      bottom: -30,
      transform: [{ rotate: '-15deg' }]
    },
    totalHoursLabel: {
      fontSize: 13,
      color: 'rgba(255,255,255,0.85)',
      textTransform: 'uppercase',
      letterSpacing: 1.5,
      fontWeight: 'bold',
    },
    totalHoursValue: {
      fontSize: 48,
      fontWeight: '900',
      color: '#ffffff',
      marginTop: 5,
    },
    totalHoursUnit: {
      fontSize: 20,
      fontWeight: '600',
      color: 'rgba(255,255,255,0.85)',
      marginLeft: 4,
    },

    miniCardGrid: {
      paddingHorizontal: 20,
      marginBottom: 25,
      gap: 10,
    },
    miniCardRow: {
      flexDirection: 'row',
      gap: 10,
    },
    miniCard: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 16,
      alignItems: 'center',
      borderWidth: isDark ? 1 : 0,
      borderColor: 'rgba(255,255,255,0.05)',
    },
    miniCardValue: {
      fontWeight: '900',
      fontSize: 20,
    },
    miniCardLabel: {
      color: colors.textSecondary,
      fontSize: 10,
      marginTop: 4,
      fontWeight: 'bold',
      letterSpacing: 1,
    },

    eventItem: {
      backgroundColor: colors.card,
      borderRadius: 20,
      padding: 18,
      marginHorizontal: 20,
      marginBottom: 15,
      borderWidth: 1,
      shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 3,
    },
    cardHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },
    eventTitle: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.textPrimary,
      flex: 1,
      marginRight: 10,
    },
    headerBadges: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
    },
    multiplierBadge: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 8,
      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.22)' : '#FEF3C7',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(245, 158, 11, 0.5)' : '#F59E0B',
    },
    multiplierBadgeText: {
      fontSize: 10,
      fontWeight: '900',
      color: isDark ? '#FBBF24' : '#B45309',
      letterSpacing: 0.3,
    },
    tagBadge: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 8,
    },
    tagText: {
      fontSize: 10,
      fontWeight: 'bold',
      textTransform: 'uppercase',
    },

    cardBody: {
      marginBottom: 12,
    },
    dateIntervalContainer: {
      marginBottom: 6,
    },
    dateRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    dateDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      marginRight: 10,
      marginLeft: 6,
    },
    dateDivider: {
      borderLeftWidth: 2,
      borderStyle: 'dotted',
      borderColor: colors.textSecondary,
      height: 12,
      marginLeft: 9,
      marginTop: 2,
      marginBottom: 2,
      opacity: 0.5,
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 6,
    },
    infoIconWrapper: {
      width: 20,
      alignItems: 'center',
      marginRight: 8,
    },
    eventDetails: {
      fontSize: 14,
      color: colors.textSecondary,
      fontWeight: '500',
    },
    contributionDesc: {
      fontSize: 13.5,
      color: colors.textSecondary,
      lineHeight: 19,
      marginBottom: 8,
    },
    eventHours: {
      fontSize: 14,
      fontWeight: 'bold',
      color: '#f1c40f',
    },

    cardFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      borderTopWidth: 1,
      borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : colors.border,
      paddingTop: 12,
    },
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 12,
      borderWidth: 1,
    },
    statusText: {
      marginLeft: 6,
      fontSize: 12,
      fontWeight: '700',
      textTransform: 'uppercase',
    },

    checkoutButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 12,
      borderRadius: 12,
      marginTop: 15,
    },
    checkoutButtonText: {
      fontSize: 14,
      fontWeight: 'bold',
      marginLeft: 8,
    },
  });