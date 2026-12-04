import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert, Image, TouchableOpacity, RefreshControl } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import api from '../../../services/api';
import Ionicons from '@expo/vector-icons/Ionicons';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import DropdownPicker from '../../../components/DropdownPicker';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import {
  getAcademicMonthOptions,
  getDefaultAcademicYear,
  buildPeriodQuery,
} from '../../../constants/periodFilters';

const CATEGORY_COLORS = {
  sedinta:     '#1C748C',
  social:      '#27ae60',
  proiect:     '#f39c12',
  contributie: '#8e44ad',
};

// ── KPI Card ────────────────────────────────────────────────────────────────
const KpiCard = ({ icon, label, value, color, colors, isDark }) => (
  <View style={[kpiStyles.card, {
    backgroundColor: colors.card,
    borderColor: isDark ? 'rgba(255,255,255,0.06)' : colors.border,
  }]}>
    <View style={[kpiStyles.iconCircle, { backgroundColor: color + '18' }]}>
      <Ionicons name={icon} size={22} color={color} />
    </View>
    <Text style={[kpiStyles.value, { color: colors.textPrimary }]} adjustsFontSizeToFit numberOfLines={1}>{value}</Text>
    <Text style={[kpiStyles.label, { color: colors.textSecondary }]}>{label}</Text>
  </View>
);

const kpiStyles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: 18,
    padding: 14,
    marginHorizontal: 5,
    alignItems: 'center',
    borderWidth: 1,
    shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.06, shadowRadius: 5, elevation: 3,
  },
  iconCircle: {
    width: 44, height: 44, borderRadius: 14,
    justifyContent: 'center', alignItems: 'center',
    marginBottom: 10,
  },
  value: { fontSize: 22, fontWeight: '900', marginBottom: 3 },
  label: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase', textAlign: 'center', letterSpacing: 0.5 },
});

// ── Horizontal Bar Chart ──────────────────────────────────────────────────
const CategoryBars = ({ data, colors, isDark, t }) => {
  const total = data.reduce((s, d) => s + d.hours, 0);
  if (!total) return null;
  return (
    <View>
      {data.map((item, i) => {
        const pct = total > 0 ? (item.hours / total) * 100 : 0;
        const catColor = CATEGORY_COLORS[item.category] || item.color;
        const catLabel = CATEGORY_COLORS[item.category] ? t(`admin.stats.categories.${item.category}`) : item.category;
        return (
          <View key={i} style={{ marginBottom: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 13 }}>{catLabel}</Text>
              <Text style={{ color: catColor, fontWeight: '800', fontSize: 13 }}>{parseFloat(item.hours).toFixed(1)}{t('common.hoursShort')}</Text>
            </View>
            <View style={{ height: 10, borderRadius: 6, backgroundColor: isDark ? 'rgba(255,255,255,0.07)' : '#f0f0f0', overflow: 'hidden' }}>
              <View style={{ width: `${pct}%`, height: 10, borderRadius: 6, backgroundColor: catColor }} />
            </View>
            <Text style={{ color: colors.textSecondary, fontSize: 10, marginTop: 3 }}>{t('admin.stats.pctOfTotal', { pct: pct.toFixed(0) })}</Text>
          </View>
        );
      })}
    </View>
  );
};

// ── Monthly Trend Mini-Bars ───────────────────────────────────────────────
const MonthlyTrend = ({ data, colors, isDark, t }) => {
  if (!data || data.length === 0) return <Text style={{ color: colors.textSecondary, padding: 10, textAlign: 'center' }}>{t('admin.stats.noRecentData')}</Text>;
  const maxHours = Math.max(...data.map(d => d.hours || 0), 1);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around', height: 90, paddingTop: 10 }}>
      {data.map((item, i) => {
        const barH = Math.max(((item.hours || 0) / maxHours) * 70, 4);
        return (
          <View key={i} style={{ alignItems: 'center', flex: 1 }}>
            <Text style={{ color: colors.textSecondary, fontSize: 9, marginBottom: 3, fontWeight: '600' }}>{item.hours ? parseFloat(item.hours).toFixed(0) + t('common.hoursShort') : ''}</Text>
            <View style={{ width: '60%', height: barH, borderRadius: 5, backgroundColor: colors.primary + 'CC' }} />
            <Text style={{ color: colors.textSecondary, fontSize: 10, marginTop: 5, fontWeight: '700' }}>{item.month}</Text>
          </View>
        );
      })}
    </View>
  );
};

// ── Top Volunteer Row ──────────────────────────────────────────────────────
const VolunteerRow = ({ item, rank, colors, isDark, onPress, t }) => {
  const medals = ['🥇', '🥈', '🥉'];
  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={onPress}
      style={[volStyles.row, { borderColor: isDark ? 'rgba(255,255,255,0.05)' : colors.border }]}
    >
      <Text style={volStyles.rank}>{medals[rank] || `#${rank + 1}`}</Text>
      {item.avatar_url ? (
        <Image source={{ uri: `${api.defaults.baseURL}${item.avatar_url}` }} style={volStyles.avatar} />
      ) : (
        <View style={[volStyles.avatar, { backgroundColor: colors.primary + '20', justifyContent: 'center', alignItems: 'center' }]}>
          <Ionicons name="person" size={16} color={colors.primary} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={[volStyles.name, { color: colors.textPrimary }]} numberOfLines={1}>{item.name}</Text>
        <Text style={[volStyles.sub, { color: colors.textSecondary }]}>{t('admin.stats.activitiesCount', { count: item.events_attended })}</Text>
      </View>
      <View style={[volStyles.hoursBadge, { backgroundColor: colors.primary + '15' }]}>
        <Text style={[volStyles.hoursText, { color: colors.primary }]}>{parseFloat(item.total_hours).toFixed(1)}{t('common.hoursShort')}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} style={{ marginLeft: 6 }} />
    </TouchableOpacity>
  );
};

const volStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1 },
  rank: { fontSize: 20, marginRight: 10, width: 30, textAlign: 'center' },
  avatar: { width: 38, height: 38, borderRadius: 12, marginRight: 12 },
  name: { fontSize: 14, fontWeight: '700' },
  sub: { fontSize: 11, marginTop: 1 },
  hoursBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  hoursText: { fontWeight: '900', fontSize: 13 },
});

// ── Section Card Wrapper ───────────────────────────────────────────────────
const SectionCard = ({ title, icon, children, colors, isDark }) => (
  <View style={[secStyles.card, { backgroundColor: colors.card, borderColor: isDark ? 'rgba(255,255,255,0.06)' : colors.border }]}>
    <View style={secStyles.titleRow}>
      <Ionicons name={icon} size={18} color={colors.primary} style={{ marginRight: 8 }} />
      <Text style={[secStyles.title, { color: colors.textPrimary }]}>{title}</Text>
    </View>
    {children}
  </View>
);

const secStyles = StyleSheet.create({
  card: {
    borderRadius: 20, padding: 18, marginHorizontal: 16, marginBottom: 16, borderWidth: 1,
    shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 3,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  title: { fontSize: 16, fontWeight: '800' },
});

// ── Main Screen ────────────────────────────────────────────────────────────
export default function StatisticsScreen() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [availableYears, setAvailableYears] = useState([]);
  const [selectedYear, setSelectedYear] = useState(getDefaultAcademicYear);
  const [selectedMonth, setSelectedMonth] = useState('all');

  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const navigation = useNavigation();

  const fetchStats = async (yearParam = selectedYear, monthParam = selectedMonth) => {
    try {
      const query = buildPeriodQuery(yearParam, monthParam);
      const response = await api.get(`/api/admin/statistics${query}`);
      if (response.data && typeof response.data === 'object') {
        setStats(response.data);
      } else {
        throw new Error(t('admin.stats.invalidResponse'));
      }
    } catch (error) {
      console.error('Eroare la preluarea statisticilor:', error);
      Alert.alert(t('common.error'), t('admin.stats.loadError'));
      setStats({});
    } finally {
      setLoading(false);
    }
  };

  const fetchAvailableYears = async () => {
    try {
      const response = await api.get('/api/leaderboard/available-years');
      setAvailableYears(response.data || []);
    } catch (error) {
      console.error('Eroare la preluarea anilor disponibili (statistici):', error);
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([fetchStats(selectedYear, selectedMonth), fetchAvailableYears()]);
    setRefreshing(false);
  }, [selectedYear, selectedMonth]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchAvailableYears();
      fetchStats(selectedYear, selectedMonth);
    }, [selectedYear, selectedMonth])
  );

  const handleYearChange = (val) => {
    setSelectedYear(val);
    if (val === 'all') {
      setSelectedMonth('all');
    }
  };

  const navigateToVolunteer = useCallback((vol) => {
    const routeNames = navigation.getState()?.routeNames || [];
    if (routeNames.includes('UserDetails')) {
      navigation.navigate('UserDetails', { userId: vol.id, userName: vol.name });
    } else {
      navigation.navigate('HomeTabs', {
        screen: 'PublicProfile',
        params: { userId: vol.id },
      });
    }
  }, [navigation]);

  const navigateToPopularEvent = useCallback((eventObj) => {
    const routeNames = navigation.getState()?.routeNames || [];
    if (routeNames.includes('EventParticipants')) {
      navigation.navigate('EventParticipants', { eventId: eventObj.id, eventTitle: eventObj.title });
    } else {
      navigation.navigate('HomeTabs', {
        screen: 'EventDetail',
        params: { eventId: eventObj.id, eventTitle: eventObj.title },
      });
    }
  }, [navigation]);

  if (loading || !stats) return <ScreenContainer loading={true} />;

  const totalHours        = parseFloat(stats.total_hours_volunteered) || 0;
  const activityHours     = parseFloat(stats.activity_hours) || 0;
  const contributionHours = parseFloat(stats.contribution_hours) || 0;
  const totalEvents       = parseInt(stats.total_events_completed, 10) || 0;
  const uniqueVolunteers  = parseInt(stats.total_unique_volunteers, 10) || 0;
  const newVolunteers     = parseInt(stats.new_volunteers_count, 10) || 0;
  const avgAttendees      = parseFloat(stats.avg_attendees_per_event) || 0;
  const categoryData      = stats.hours_by_category || [];
  const topVolunteers     = stats.top_volunteers || [];
  const monthlyTrend      = stats.monthly_trend || [];
  const popular           = stats.most_popular_event;
  const STANDARD_BLUE     = isDark ? '#4A90E2' : '#1566B9';

  return (
    <ScreenContainer scrollable={false}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 110 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        {/* Period Filter Row */}
        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 }}>
          <DropdownPicker
            style={{ flex: 1 }}
            options={[
              ...availableYears.map((y) => ({ label: t('admin.stats.yearLabel', { label: y.label }), value: y.startYear })),
              { label: t('admin.stats.allTime'), value: 'all' },
            ]}
            selectedValue={selectedYear}
            onValueChange={handleYearChange}
            placeholder={t('admin.stats.periodPlaceholder')}
          />
          {selectedYear !== 'all' && (
            <DropdownPicker
              style={{ flex: 1 }}
              options={getAcademicMonthOptions(t)}
              selectedValue={selectedMonth}
              onValueChange={setSelectedMonth}
              placeholder={t('admin.stats.monthPlaceholder')}
            />
          )}
        </View>

        {/* Info label */}
        <View style={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: 10 }}>
          <Text style={{ fontSize: 13, color: colors.textSecondary }}>{t('admin.stats.basedOnPeriod')}</Text>
        </View>

        {/* KPI Row 1 */}
        <View style={{ flexDirection: 'row', paddingHorizontal: 11, marginBottom: 10 }}>
          <KpiCard icon="time-outline"     label={t('admin.stats.kpiTotalHours')}  value={totalHours.toFixed(1)} color={STANDARD_BLUE} colors={colors} isDark={isDark} />
          <KpiCard icon="calendar-outline" label={t('admin.stats.kpiEvents')} value={totalEvents}              color="#8e44ad"       colors={colors} isDark={isDark} />
        </View>

        {/* KPI Row 2 */}
        <View style={{ flexDirection: 'row', paddingHorizontal: 11, marginBottom: 10 }}>
          <KpiCard icon="people-outline"      label={t('admin.stats.kpiActiveVolunteers')}  value={uniqueVolunteers}        color={STANDARD_BLUE} colors={colors} isDark={isDark} />
          <KpiCard icon="stats-chart-outline" label={t('admin.stats.kpiAvgPerEvent')}  value={t('admin.stats.avgAttendeesValue', { count: avgAttendees })} color="#f39c12"       colors={colors} isDark={isDark} />
        </View>

        {/* KPI Row 3: Voluntari Noi & Contribuții vs Activități */}
        <View style={{ flexDirection: 'row', paddingHorizontal: 11, marginBottom: 18 }}>
          <KpiCard icon="person-add-outline" label={t('admin.stats.kpiNewVolunteers')} value={newVolunteers} color="#10b981" colors={colors} isDark={isDark} />
          <KpiCard
            icon="sparkles-outline"
            label={t('admin.stats.kpiActVsContrib')}
            value={`${activityHours.toFixed(0)}${t('common.hoursShort')} / ${contributionHours.toFixed(0)}${t('common.hoursShort')}`}
            color="#8e44ad"
            colors={colors}
            isDark={isDark}
          />
        </View>

        {/* Category Breakdown */}
        <SectionCard title={t('admin.stats.sectionByCategory')} icon="pie-chart-outline" colors={colors} isDark={isDark}>
          {categoryData.length > 0
            ? <CategoryBars data={categoryData} colors={colors} isDark={isDark} t={t} />
            : <Text style={{ color: colors.textSecondary }}>{t('admin.stats.noData')}</Text>
          }
        </SectionCard>

        {/* Monthly Trend */}
        <SectionCard title={t('admin.stats.sectionMonthlyTrend')} icon="bar-chart-outline" colors={colors} isDark={isDark}>
          <MonthlyTrend data={monthlyTrend} colors={colors} isDark={isDark} t={t} />
          <Text style={{ color: colors.textSecondary, fontSize: 10, marginTop: 8, textAlign: 'center' }}>
            {selectedYear === 'all' ? t('admin.stats.trendAllTimeHint') : t('admin.stats.trendPeriodHint')}
          </Text>
        </SectionCard>

        {/* Top Volunteers */}
        {topVolunteers.length > 0 && (
          <SectionCard title={t('admin.stats.sectionTopVolunteers')} icon="trophy-outline" colors={colors} isDark={isDark}>
            {topVolunteers.map((v, i) => (
              <VolunteerRow
                key={v.id}
                item={v}
                rank={i}
                colors={colors}
                isDark={isDark}
                onPress={() => navigateToVolunteer(v)}
                t={t}
              />
            ))}
          </SectionCard>
        )}

        {/* Most Popular Event */}
        {popular && (
          <SectionCard title={t('admin.stats.sectionMostPopular')} icon="flame-outline" colors={colors} isDark={isDark}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => navigateToPopularEvent(popular)}
              style={{ flexDirection: 'row', alignItems: 'center' }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: colors.textPrimary, marginBottom: 4 }} numberOfLines={2}>
                  {popular.title}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={[{ backgroundColor: (CATEGORY_COLORS[popular.category] || '#777') + '20', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, marginRight: 8 }]}>
                    <Text style={{ fontSize: 10, fontWeight: '700', textTransform: 'uppercase', color: CATEGORY_COLORS[popular.category] || '#777' }}>
                      {CATEGORY_COLORS[popular.category] ? t(`admin.stats.categories.${popular.category}`) : popular.category}
                    </Text>
                  </View>
                  <Ionicons name="people" size={14} color={colors.textSecondary} />
                  <Text style={{ color: colors.textSecondary, fontSize: 13, marginLeft: 4, fontWeight: '600' }}>{t('admin.stats.participantsCount', { count: popular.attendee_count })}</Text>
                </View>
              </View>
              <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: colors.primary + '15', justifyContent: 'center', alignItems: 'center', marginLeft: 12 }}>
                <Ionicons name="star" size={24} color={colors.primary} />
              </View>
            </TouchableOpacity>
          </SectionCard>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}