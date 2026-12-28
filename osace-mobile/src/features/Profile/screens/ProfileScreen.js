import React, { useState, useCallback, useMemo, useRef, useLayoutEffect } from 'react';
import { StyleSheet, Alert, View, TouchableOpacity, Text, Image, Linking, Platform, StatusBar } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useAuth } from '../../../features/Auth/AuthContext';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../../services/api';

// Componente UI
import ProfileHeader from '../components/ProfileHeader';
import ProfileStats from '../components/ProfileStats';
import BadgeList from '../components/BadgeList';
import ContributionList from '../components/ContributionList';
import ActivityHistoryList from '../components/ActivityHistoryList';
import ProfileActions from '../components/ProfileActions';
import VolunteerCardModal from '../components/VolunteerCardModal';
import BadgeShowcaseCard from '../../Cosmetics/components/BadgeShowcaseCard';
import ProfileWardrobeModal from '../../Cosmetics/components/ProfileWardrobeModal';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import CustomHeader from '../../../components/layout/CustomHeader';
import Toast from 'react-native-toast-message';
import ProfileSkeleton from '../components/ProfileSkeleton';
import DropdownPicker from '../../../components/DropdownPicker';
import ThemeSelector from '../../../components/ThemeSelector';
import { format } from 'date-fns';

// Hook pentru temă
import { useThemeColor, ProfileThemeScope, applyProfilePalette } from '../../../constants/useThemeColor';
import {
  getAcademicMonthOptions,
  getDefaultAcademicYear,
  buildPeriodQuery,
} from '../../../constants/periodFilters';
import { useTranslation } from '../../../i18n/LanguageContext';
import { useAppConfig } from '../../Config/AppConfigContext';
import { useTutorial } from '../../Tutorial/TutorialContext';
import { useResponsiveLayout, MAX_UI_FONT_SCALE } from '../../../utils/responsive';
import { resolveThemePalette } from '../../Cosmetics/cosmeticPresets';

const OSACE_MINI_LOGO = require('../../../assets/osace.png');

export default function ProfileScreen() {
  const { user, logout, updateUser } = useAuth();
  const navigation = useNavigation();
  const { colors, isDark } = useThemeColor();
  const { t, dateLocale } = useTranslation();
  const { horizontalPadding } = useResponsiveLayout();
  const { features } = useAppConfig();
  const { restart: restartTutorial } = useTutorial() || {};

  const [loading, setLoading] = useState(true);
  const [pastEvents, setPastEvents] = useState([]);
  const [avatarLoading, setAvatarLoading] = useState(false);
  const [badges, setBadges] = useState([]);
  const [contributions, setContributions] = useState([]);
  const [availableYears, setAvailableYears] = useState([]);
  const [profileSummary, setProfileSummary] = useState(null);
  const [selectedYear, setSelectedYear] = useState(getDefaultAcademicYear);
  const [selectedMonth, setSelectedMonth] = useState('all');
  const [walletModalVisible, setWalletModalVisible] = useState(false);
  const [wardrobeModalVisible, setWardrobeModalVisible] = useState(false);
  const [shopPoints, setShopPoints] = useState(null);
  const [headerInView, setHeaderInView] = useState(true);
  const hasLoadedProfileRef = useRef(false);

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

  const currentUserId = user?.userId || user?.id;

  // --- Logica de preluare a datelor ---
  const fetchHistory = async (yearParam, monthParam) => {
    try {
      const query = buildPeriodQuery(yearParam, monthParam);
      const response = await api.get(`/api/profile/my-past-events${query}`);
      setPastEvents(response.data);
    } catch (error) {
      console.error('Eroare la preluarea istoricului (Profil):', error);
      throw error;
    }
  };

  const fetchBadges = async () => {
    try {
      const response = await api.get('/api/profile/my-badges');
      setBadges(response.data);
    } catch (error) {
      console.error('Eroare la preluarea badge-urilor:', error);
      throw error;
    }
  };

  const fetchContributions = async (yearParam, monthParam) => {
    if (!currentUserId) return;
    try {
      const query = buildPeriodQuery(yearParam, monthParam);
      const response = await api.get(`/api/profile/${currentUserId}/contributions${query}`);
      setContributions(response.data);
    } catch (error) {
      console.error('Eroare la preluarea contribuțiilor:', error);
      throw error;
    }
  };

  const fetchProfileSummary = async (yearParam, monthParam) => {
    try {
      const query = buildPeriodQuery(yearParam, monthParam);
      const response = await api.get(`/api/profile/me${query}`);
      setProfileSummary(response.data);
      if (response?.data) {
        updateUser({
          profile_background_key: response.data.profile_background_key ?? null,
          profile_background_url: response.data.profile_background_url ?? null,
          profile_background: response.data.profile_background ?? null,
          avatar_frame_key: response.data.avatar_frame_key ?? null,
          avatar_frame: response.data.avatar_frame ?? null,
          profile_title_key: response.data.profile_title_key ?? null,
          profile_title: response.data.profile_title ?? null,
          profile_theme_key: response.data.profile_theme_key ?? null,
          profile_theme: response.data.profile_theme ?? null,
          profile_effect_key: response.data.profile_effect_key ?? null,
          profile_effect: response.data.profile_effect ?? null,
          showcase_badges: response.data.showcase_badges || [],
        });
      }
    } catch (error) {
      console.error('Eroare la preluarea rezumatului profilului:', error);
    }
  };

  const fetchAvailableYears = async () => {
    try {
      const response = await api.get('/api/profile/my-available-years');
      setAvailableYears(response.data || []);
    } catch (error) {
      console.error('Eroare la preluarea anilor disponibili:', error);
    }
  };

  const fetchMerchWallet = async () => {
    if (!features?.merch_shop_enabled) {
      setShopPoints(null);
      return;
    }
    try {
      const response = await api.get('/api/merch/wallet');
      if (response?.data && typeof response.data.available_points === 'number') {
        setShopPoints(response.data.available_points);
      }
    } catch (_) {
      // Ignorăm silențios dacă endpoint-ul nu e disponibil
    }
  };

  useFocusEffect(
    useCallback(() => {
      if (!currentUserId) return;
      const loadProfileData = async () => {
        if (!hasLoadedProfileRef.current) {
          setLoading(true);
        }
        try {
          await Promise.all([
            fetchAvailableYears(),
            fetchProfileSummary(selectedYear, selectedMonth),
            fetchHistory(selectedYear, selectedMonth),
            fetchBadges(),
            fetchContributions(selectedYear, selectedMonth),
            fetchMerchWallet(),
          ]);
        } catch (error) {
          Alert.alert(t('common.error'), t('profile.loadError'));
        } finally {
          hasLoadedProfileRef.current = true;
          setLoading(false);
        }
      };
      loadProfileData();
    }, [currentUserId, selectedYear, selectedMonth, features?.merch_shop_enabled])
  );

  const handleYearChange = (year) => {
    setSelectedYear(year);
    if (year === 'all') {
      setSelectedMonth('all');
    }
  };

  // --- Calcule și Formatare ---
  const totalHours = useMemo(() => {
    const eventHours = pastEvents.reduce((sum, event) => {
      if (event.confirmation_status === 'attended') {
        return sum + (parseFloat(event.awarded_hours) || 0);
      }
      return sum;
    }, 0);

    const contribHours = contributions.reduce((sum, contrib) => {
      return sum + (parseFloat(contrib.awarded_hours) || 0);
    }, 0);

    return eventHours + contribHours;
  }, [pastEvents, contributions]);

  const attendedEvents = useMemo(() => {
    return pastEvents.filter((e) => e.confirmation_status === 'attended');
  }, [pastEvents]);

  const displayRole = (role) => {
    switch (role) {
      case 'admin': return t('profile.roles.admin');
      case 'coordonator': return t('profile.roles.coordonator');
      case 'user': return t('profile.roles.user');
      default: return t('profile.roles.default');
    }
  };

  const memberSince = user?.created_at
    ? format(new Date(String(user.created_at).replace(' ', 'T')), 'dd MMMM yyyy', { locale: dateLocale })
    : '-';

  const headerUser = useMemo(
    () => ({
      ...(user || {}),
      ...(profileSummary || {}),
    }),
    [user, profileSummary]
  );

  const activeProfileTheme = headerUser.profile_theme || headerUser.profile_theme_key || null;
  const activeThemePalette = useMemo(
    () => resolveThemePalette(activeProfileTheme),
    [activeProfileTheme]
  );
  const surfaceTheme = useMemo(
    () => applyProfilePalette(colors, isDark, activeThemePalette),
    [colors, isDark, activeThemePalette]
  );

  useLayoutEffect(() => {
    navigation.setOptions({
      header: ({ options }) => (
        <CustomHeader title={options.title} themePalette={activeThemePalette} />
      ),
      statusBarStyle: activeThemePalette ? 'light' : isDark ? 'light' : 'dark',
    });
  }, [navigation, activeThemePalette, isDark]);

  useFocusEffect(
    useCallback(() => {
      StatusBar.setBarStyle(activeThemePalette || isDark ? 'light-content' : 'dark-content', true);
      return () => {
        StatusBar.setBarStyle(isDark ? 'light-content' : 'dark-content', true);
      };
    }, [activeThemePalette, isDark])
  );

  const monthOptions = useMemo(() => getAcademicMonthOptions(t), [t]);
  const styles = useMemo(
    () => createStyles(surfaceTheme.colors, surfaceTheme.isDark, horizontalPadding, surfaceTheme.isProfileThemed),
    [surfaceTheme.colors, surfaceTheme.isDark, horizontalPadding, surfaceTheme.isProfileThemed]
  );

  // --- Acțiuni Cont ---
  const handleLogout = () => {
    Alert.alert(
      t('profile.logoutTitle'),
      t('profile.logoutConfirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('profile.logoutConfirmBtn'), style: 'destructive', onPress: () => logout() },
      ]
    );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      t('profile.deleteAccountTitle'),
      t('profile.deleteAccountConfirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('profile.deleteAccountConfirmBtn'), style: 'destructive', onPress: () => performAccountDeletion() },
      ]
    );
  };

  const performAccountDeletion = async () => {
    try {
      await api.delete('/api/profile/me');
      Alert.alert(t('profile.accountDeletedTitle'), t('profile.accountDeletedBody'));
      logout();
    } catch (err) {
      console.error('Eroare la ștergerea contului:', err.response?.data || err);
      Alert.alert(t('common.error'), t('profile.deleteAccountError'));
    }
  };

  // --- Management Avatar ---
  const handlePickAvatar = async () => {
    if (!currentUserId) return;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert(
          t('profile.permissionRequiredTitle'),
          t('profile.galleryPermissionBody'),
          [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('profile.openSettings'), onPress: () => Linking.openSettings().catch(() => {}) },
          ]
        );
        return;
      }

      const pickerResult = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });

      if (pickerResult.canceled === true || !pickerResult.assets?.length) {
        return;
      }

      setAvatarLoading(true);
      const asset = pickerResult.assets[0];
      const localUri = asset.uri;
      const formData = new FormData();
      const uriParts = localUri.split('.');
      const rawExt = (uriParts[uriParts.length - 1] || 'jpg').toLowerCase();
      const normalizedExt = rawExt === 'jpg' ? 'jpeg' : rawExt;
      const mimeType = asset.mimeType || `image/${normalizedExt}`;
      const fileName = `avatar-${currentUserId}.${rawExt}`;

      formData.append('avatar', {
        uri: localUri,
        name: fileName,
        type: mimeType,
      });

      const response = await api.post('/api/profile/avatar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 30000,
      });

      const { avatar_url } = response.data;
      updateUser({ avatar_url });

      Toast.show({
        type: 'success',
        text1: t('profile.successExcl'),
        text2: t('profile.avatarUpdated'),
      });
    } catch (err) {
      console.error('Eroare la încărcarea avatarului:', err.response?.data || err);
      Alert.alert(t('common.error'), t('profile.avatarUploadError'));
    } finally {
      setAvatarLoading(false);
    }
  };

  if (!user || (loading && !pastEvents.length && !contributions.length)) {
    return <ProfileSkeleton />;
  }

  const activeShowcaseBadges =
    profileSummary?.showcase_badges ?? user?.showcase_badges ?? [];

  const memberCode = `OSACE-${String(currentUserId || 0).padStart(6, '0')}`;
  const shortPreviewRole = user.role === 'admin'
    ? t('profile.wallet.roleAdmin')
    : user.role === 'coordonator'
      ? t('profile.wallet.roleCoordinator')
      : t('profile.wallet.roleVolunteer');
  const walletAccentColor = user.role === 'admin'
    ? '#EF4444'
    : user.role === 'coordonator'
      ? '#F59E0B'
      : '#38BDF8';

  return (
    <ScreenContainer
      scrollable={true}
      keyboardAvoiding={false}
      backgroundColor={activeThemePalette?.canvas}
      scrollViewProps={profileScrollProps}
    >
      <ProfileThemeScope palette={activeThemePalette}>
      <ProfileHeader
        user={headerUser}
        roleText={displayRole(user.role)}
        avatarLoading={avatarLoading}
        onAvatarPress={handlePickAvatar}
        animated={headerInView && !wardrobeModalVisible && !walletModalVisible}
      />

      {/* Google Pay / Apple Wallet Digital Volunteer Pass Trigger */}
      <TouchableOpacity
        style={styles.walletPassPreview}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          setWalletModalVisible(true);
        }}
        activeOpacity={0.86}
      >
        <View style={[styles.walletPassAccent, { backgroundColor: walletAccentColor }]} />
        <View style={styles.walletPassTopRow}>
          <View style={styles.walletLogoBox}>
            <Image source={OSACE_MINI_LOGO} style={styles.walletLogoImg} resizeMode="contain" />
          </View>
          <View style={styles.walletPassInfo}>
            <Text
              style={styles.walletPassTitle}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {t('profile.wallet.previewTitle')}
            </Text>
            <Text
              style={styles.walletCodeText}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {memberCode}
            </Text>
          </View>
        </View>
        <View style={styles.walletPassBottomRow}>
          <View style={[styles.walletRoleChip, { backgroundColor: walletAccentColor + '22' }]}>
            <Text
              style={[styles.walletRoleChipText, { color: walletAccentColor }]}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {shortPreviewRole}
            </Text>
          </View>
          <View style={styles.walletQrPill}>
            <Ionicons name="qr-code-outline" size={16} color="#38BDF8" />
            <Text
              style={styles.walletQrText}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {t('profile.wallet.openBtn')}
            </Text>
          </View>
        </View>
      </TouchableOpacity>

      {/* OSACE Points Shop Shortcut (doar când e activat din Admin) */}
      {features?.merch_shop_enabled && (
        <TouchableOpacity
          style={styles.pointsShopCard}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            navigation.navigate('PointsShop');
          }}
          activeOpacity={0.85}
        >
          <View style={styles.pointsShopIconBox}>
            <Ionicons name="storefront-outline" size={20} color="#0284c7" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              style={styles.pointsShopTitle}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {t('profile.pointsShopShortcut.title')}
            </Text>
            <Text
              style={styles.pointsShopSub}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {t('profile.pointsShopShortcut.subtitle')}
            </Text>
          </View>
          {shopPoints !== null && (
            <View style={styles.pointsShopBadge}>
              <Text
                style={styles.pointsShopBadgeText}
                numberOfLines={1}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {t('profile.pointsShopShortcut.pointsBadge', { count: shopPoints })}
              </Text>
            </View>
          )}
          <Ionicons name="chevron-forward" size={18} color={surfaceTheme.colors.textSecondary} />
        </TouchableOpacity>
      )}

      {/* Period Filters: Academic Year + Month */}
      {availableYears.length > 0 && (
        <View style={styles.dropdownContainer}>
          <DropdownPicker
            style={{ flex: 1 }}
            options={[
              ...availableYears.map((y) => ({ label: t('profile.filters.academicYearOption', { label: y.label }), value: y.startYear })),
              ...(availableYears.length > 1 ? [{ label: t('profile.filters.allHours'), value: 'all' }] : []),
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
        totalHours={profileSummary?.total_hours ?? totalHours}
        infoTitle={t('profile.stats.memberSince')}
        infoValue={memberSince}
        rank={profileSummary?.rank ?? null}
        eventsCount={profileSummary?.events_count ?? attendedEvents.length}
        hoursByCategory={profileSummary?.hours_by_category ?? null}
        profileTheme={activeProfileTheme}
      />

      <BadgeShowcaseCard
        showcaseBadges={activeShowcaseBadges}
        allBadges={badges}
        isOwnProfile={true}
        profileTheme={activeProfileTheme}
        onSaved={(data) => {
          updateUser({
            pinned_badge_ids: data.pinned_badge_ids,
            showcase_badges: data.showcase_badges,
          });
          setProfileSummary((prev) =>
            prev
              ? {
                  ...prev,
                  pinned_badge_ids: data.pinned_badge_ids,
                  showcase_badges: data.showcase_badges,
                }
              : prev
          );
        }}
      />

      {/* Profile Customization Wardrobe Trigger */}
      <TouchableOpacity
        style={styles.wardrobeCard}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          setWardrobeModalVisible(true);
        }}
        activeOpacity={0.85}
      >
        <View style={styles.wardrobeIconBox}>
          <Ionicons name="color-wand-outline" size={20} color="#A855F7" />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.pointsShopTitle} numberOfLines={1} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
            {t('merch.cosmetics.wardrobe.cardTitle')}
          </Text>
          <Text style={styles.pointsShopSub} numberOfLines={1} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
            {t('merch.cosmetics.wardrobe.cardSub')}
          </Text>
        </View>
        <View style={styles.wardrobePill}>
          <Text style={styles.wardrobePillText}>{t('merch.cosmetics.wardrobe.customizeBtn')}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={surfaceTheme.colors.textSecondary} />
      </TouchableOpacity>

      <ThemeSelector />

      <BadgeList badges={badges} />

      <ContributionList contributions={contributions} />

      <ProfileActions
        onEdit={() => navigation.navigate('EditProfile')}
        onLogout={handleLogout}
        onDelete={handleDeleteAccount}
        onExport={() => navigation.navigate('DataExport')}
        onNotifPrefs={() => navigation.navigate('NotificationPreferences')}
        onBlockedUsers={() => navigation.navigate('BlockedUsers')}
        onTutorial={() => {
          Haptics.selectionAsync().catch(() => {});
          navigation.getParent()?.navigate('HomeTabs', {
            screen: 'AppTabs',
            params: { screen: 'Noutăți' },
          });
          setTimeout(() => {
            restartTutorial?.();
          }, 350);
        }}
      />

      <ActivityHistoryList events={attendedEvents} />
      </ProfileThemeScope>

      <ProfileWardrobeModal
        visible={wardrobeModalVisible}
        onClose={() => setWardrobeModalVisible(false)}
        shopEnabled={Boolean(features?.merch_shop_enabled)}
        onOpenShop={() => navigation.navigate('PointsShop', { initialSection: 'cosmetics' })}
        onEquippedChange={(nextEq) => {
          setProfileSummary((prev) => (prev ? { ...prev, ...nextEq } : prev));
        }}
      />

      <VolunteerCardModal
        visible={walletModalVisible}
        onClose={() => setWalletModalVisible(false)}
        user={user}
        roleText={displayRole(user.role)}
        totalHours={profileSummary?.total_hours ?? totalHours}
        eventsCount={profileSummary?.events_count ?? attendedEvents.length}
        rank={profileSummary?.rank ?? null}
        memberSince={memberSince}
      />
    </ScreenContainer>
  );
}

const createStyles = (colors, isDark, horizontalPadding = 20, isProfileThemed = false) => StyleSheet.create({
  dropdownContainer: {
    flexDirection: 'row',
    gap: 10,
    marginHorizontal: horizontalPadding,
    marginTop: 15,
  },
  walletPassPreview: {
    marginHorizontal: horizontalPadding,
    marginTop: 16,
    backgroundColor: '#0F172A',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 13,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15, 23, 42, 0.12)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: isDark ? 0.35 : 0.16,
    shadowRadius: 10,
    elevation: 6,
  },
  walletPassAccent: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    width: 4,
  },
  walletPassTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  walletPassInfo: {
    flex: 1,
    minWidth: 0,
  },
  walletPassBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 11,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.1)',
  },
  walletLogoBox: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  walletLogoImg: {
    width: 26,
    height: 26,
  },
  walletPassTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  walletCodeText: {
    color: '#94A3B8',
    fontSize: 11.5,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginTop: 2,
  },
  walletRoleChip: {
    flexShrink: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  walletRoleChipText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  walletQrPill: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 11,
  },
  walletQrText: {
    color: '#38BDF8',
    fontSize: 11.5,
    fontWeight: '800',
  },
  pointsShopCard: {
    marginHorizontal: horizontalPadding,
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: isProfileThemed
      ? colors.border
      : isDark ? 'rgba(56, 189, 248, 0.25)' : 'rgba(2, 132, 199, 0.18)',
  },
  pointsShopIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: isDark ? 'rgba(56, 189, 248, 0.15)' : 'rgba(2, 132, 199, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pointsShopTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  pointsShopSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  pointsShopBadge: {
    backgroundColor: isDark ? 'rgba(56, 189, 248, 0.18)' : 'rgba(2, 132, 199, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  pointsShopBadgeText: {
    color: isDark ? '#38BDF8' : '#0284c7',
    fontSize: 12,
    fontWeight: '800',
  },
  wardrobeCard: {
    marginHorizontal: horizontalPadding,
    marginTop: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: isProfileThemed
      ? colors.border
      : isDark ? 'rgba(168, 85, 247, 0.32)' : 'rgba(168, 85, 247, 0.22)',
  },
  wardrobeIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: isDark ? 'rgba(168, 85, 247, 0.18)' : 'rgba(168, 85, 247, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  wardrobePill: {
    backgroundColor: isDark ? 'rgba(168, 85, 247, 0.18)' : 'rgba(168, 85, 247, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  wardrobePillText: {
    color: isDark ? '#C084FC' : '#7E22CE',
    fontSize: 12,
    fontWeight: '800',
  },
});
