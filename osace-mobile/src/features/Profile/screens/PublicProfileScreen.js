// src/features/Profile/screens/PublicProfileScreen.js
import React, { useState, useCallback, useLayoutEffect, useMemo } from 'react';
import { StyleSheet, Alert, View, TouchableOpacity, Text, StatusBar } from 'react-native';
import { useRoute, useFocusEffect, useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../../services/api';
import { format } from 'date-fns';

// --- Importuri Componente Refactorizate ---
import ProfileHeader from '../components/ProfileHeader';
import ProfileStats from '../components/ProfileStats';
import BadgeList from '../components/BadgeList'; 
import ContributionList from '../components/ContributionList';
import ActivityHistoryList from '../components/ActivityHistoryList';
import ProfileSkeleton from '../components/ProfileSkeleton';
import BadgeShowcaseCard from '../../Cosmetics/components/BadgeShowcaseCard';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import DropdownPicker from '../../../components/DropdownPicker';

// Hook pentru temă
import { useThemeColor, ProfileThemeScope } from '../../../constants/useThemeColor';
import {
  getAcademicMonthOptions,
  getDefaultAcademicYear,
  buildPeriodQuery,
} from '../../../constants/periodFilters';
import { useTranslation } from '../../../i18n/LanguageContext';
import { useResponsiveLayout } from '../../../utils/responsive';
import { resolveThemePalette } from '../../Cosmetics/cosmeticPresets';

export default function PublicProfileScreen() {
  const route = useRoute();
  const navigation = useNavigation();
  const { userId } = route.params;
  const { colors, isDark } = useThemeColor();
  const { t, dateLocale } = useTranslation();
  const { horizontalPadding } = useResponsiveLayout();

  const [profile, setProfile] = useState(null);
  const [badges, setBadges] = useState([]);
  const [contributions, setContributions] = useState([]);
  const [pastEvents, setPastEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [availableYears, setAvailableYears] = useState([]);
  const [selectedYear, setSelectedYear] = useState(getDefaultAcademicYear);
  const [selectedMonth, setSelectedMonth] = useState('all');
  const [headerInView, setHeaderInView] = useState(true);

  const activeThemePalette = useMemo(
    () => resolveThemePalette(profile?.profile_theme || profile?.profile_theme_key || null),
    [profile?.profile_theme, profile?.profile_theme_key]
  );

  useLayoutEffect(() => {
    const headerBg = activeThemePalette?.canvas || colors.card;
    const headerText = activeThemePalette ? '#F8FAFC' : colors.textPrimary;
    const headerBorder = activeThemePalette
      ? (activeThemePalette.border || 'rgba(255,255,255,0.12)')
      : isDark
        ? 'rgba(255,255,255,0.05)'
        : 'rgba(0,0,0,0.05)';

    navigation.setOptions({
      headerStyle: {
        backgroundColor: headerBg,
        elevation: 0,
        shadowOpacity: 0,
        borderBottomWidth: 1,
        borderBottomColor: headerBorder,
      },
      headerTintColor: headerText,
      headerTitleStyle: {
        fontSize: 18,
        fontWeight: '800',
        color: headerText,
      },
      statusBarStyle: activeThemePalette ? 'light' : isDark ? 'light' : 'dark',
      statusBarColor: headerBg,
      headerLeft: () => (
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
          style={{ paddingHorizontal: 8, paddingVertical: 4, justifyContent: 'center', alignItems: 'center' }}
        >
          <Ionicons name="arrow-back" size={24} color={headerText} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, colors.card, colors.textPrimary, isDark, activeThemePalette]);

  useFocusEffect(
    useCallback(() => {
      StatusBar.setBarStyle(activeThemePalette || isDark ? 'light-content' : 'dark-content', true);
      return () => {
        StatusBar.setBarStyle(isDark ? 'light-content' : 'dark-content', true);
      };
    }, [activeThemePalette, isDark])
  );

  const handleScrollSettle = useCallback((e) => {
    const y = e?.nativeEvent?.contentOffset?.y ?? 0;
    const nextInView = y < 260;
    setHeaderInView((prev) => (prev === nextInView ? prev : nextInView));
  }, []);

  const profileScrollProps = useMemo(
    () => ({
      onScrollEndDrag: handleScrollSettle,
      onMomentumScrollEnd: handleScrollSettle,
    }),
    [handleScrollSettle]
  );

  const fetchProfileData = async (yearParam, monthParam) => {
    try {
      setLoading(true);
      const query = buildPeriodQuery(yearParam, monthParam);
      
      const [profileResponse, badgesResponse, contributionsResponse, pastEventsResponse] = await Promise.all([
        api.get(`/api/profile/${userId}${query}`),
        api.get(`/api/profile/${userId}/badges`),
        api.get(`/api/profile/${userId}/contributions${query}`),
        api.get(`/api/profile/${userId}/past-events${query}`)
      ]);
      
      setProfile(profileResponse.data);
      setBadges(badgesResponse.data);
      setContributions(contributionsResponse.data);
      setPastEvents(pastEventsResponse.data || []);
    } catch (error) {
      console.error("Eroare la preluarea profilului public:", error);
      Alert.alert(t('common.error'), t('profile.publicLoadError'));
    } finally {
      setLoading(false);
    }
  };

  const fetchAvailableYears = async () => {
    try {
      const response = await api.get(`/api/profile/${userId}/available-years`);
      setAvailableYears(response.data || []);
    } catch (error) {
      console.error("Eroare la preluarea anilor disponibili:", error);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchAvailableYears();
      fetchProfileData(selectedYear, selectedMonth);
    }, [userId, selectedYear, selectedMonth])
  );

  const handleYearChange = (year) => {
    setSelectedYear(year);
    if (year === 'all') {
      setSelectedMonth('all');
    }
  };

  const monthOptions = useMemo(() => getAcademicMonthOptions(t), [t]);
  const styles = useMemo(() => createStyles(colors, isDark, horizontalPadding), [colors, isDark, horizontalPadding]);

  if (loading || !profile) {
    return <ProfileSkeleton />;
  }

  const displayRole = (role) => {
    switch (role) {
      case 'admin': return t('profile.roles.admin');
      case 'coordonator': return t('profile.roles.coordonator');
      case 'user': return t('profile.roles.user');
      default: return t('profile.roles.default');
    }
  };

  const memberSince = format(new Date(profile.created_at.replace(' ', 'T')), 'dd MMMM yyyy', { locale: dateLocale });

  return (
    <ScreenContainer
      scrollable={true}
      keyboardAvoiding={false}
      backgroundColor={activeThemePalette?.canvas}
      scrollViewProps={profileScrollProps}
    >
      <ProfileThemeScope palette={activeThemePalette}>
      <ProfileHeader 
        user={profile}
        roleText={displayRole(profile.role)}
        animated={headerInView}
      />

      {/* Period Filters: Academic Year + Month */}
      {availableYears.length > 0 && (
        <View style={styles.dropdownContainer}>
          <DropdownPicker
            style={{ flex: 1 }}
            options={[
              ...availableYears.map(y => ({ label: t('profile.filters.academicYearOption', { label: y.label }), value: y.startYear })),
              ...(availableYears.length > 1 ? [{ label: t('profile.filters.allHours'), value: 'all' }] : [])
            ]}
            selectedValue={selectedYear}
            onValueChange={handleYearChange}
            placeholder={t('profile.filters.selectPeriod')}
          />
          {selectedYear !== 'all' && (
            <DropdownPicker
              style={{ flex: 1 }}
              options={monthOptions}
              selectedValue={selectedMonth}
              onValueChange={setSelectedMonth}
              placeholder={t('profile.filters.month')}
            />
          )}
        </View>
      )}
      
      <ProfileStats 
        totalHours={parseFloat(profile.total_hours) || 0}
        infoTitle={t('profile.stats.memberSince')}
        infoValue={memberSince}
        rank={profile.rank ?? null}
        eventsCount={profile.events_count ?? pastEvents.length}
        hoursByCategory={profile.hours_by_category ?? null}
        profileTheme={profile.profile_theme || profile.profile_theme_key || null}
      />

      <BadgeShowcaseCard
        showcaseBadges={profile.showcase_badges || []}
        isOwnProfile={false}
        profileTheme={profile.profile_theme || profile.profile_theme_key || null}
      />
      
      <BadgeList 
        badges={badges}
        isOwnProfile={false}
      />
      
      <ContributionList contributions={contributions} />
      
      <ActivityHistoryList events={pastEvents} />
      </ProfileThemeScope>
    </ScreenContainer>
  );
}

const createStyles = (colors, isDark, horizontalPadding = 20) => StyleSheet.create({
  dropdownContainer: { 
    flexDirection: 'row',
    gap: 10,
    marginHorizontal: horizontalPadding, 
    marginTop: 15, 
  },
});