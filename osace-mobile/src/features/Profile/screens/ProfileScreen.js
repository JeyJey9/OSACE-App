import React, { useState, useCallback, useMemo } from 'react';
import { StyleSheet, Alert, View, TouchableOpacity, Text, Image, Linking } from 'react-native';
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
import ScreenContainer from '../../../components/layout/ScreenContainer';
import Toast from 'react-native-toast-message';
import ProfileSkeleton from '../components/ProfileSkeleton';
import DropdownPicker from '../../../components/DropdownPicker';
import ThemeSelector from '../../../components/ThemeSelector';
import { format } from 'date-fns';
import { ro } from 'date-fns/locale';

// Hook pentru temă
import { useThemeColor } from '../../../constants/useThemeColor';
import {
  ACADEMIC_MONTH_OPTIONS,
  getDefaultAcademicYear,
  buildPeriodQuery,
} from '../../../constants/periodFilters';

const OSACE_MINI_LOGO = require('../../../assets/osace.png');

export default function ProfileScreen() {
  const { user, logout, updateUser } = useAuth();
  const navigation = useNavigation();
  const { colors, isDark } = useThemeColor();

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

  useFocusEffect(
    useCallback(() => {
      if (!currentUserId) return;
      const loadProfileData = async () => {
        setLoading(true);
        try {
          await Promise.all([
            fetchAvailableYears(),
            fetchProfileSummary(selectedYear, selectedMonth),
            fetchHistory(selectedYear, selectedMonth),
            fetchBadges(),
            fetchContributions(selectedYear, selectedMonth),
          ]);
        } catch (error) {
          Alert.alert('Eroare', 'Nu am putut încărca profilul complet.');
        } finally {
          setLoading(false);
        }
      };
      loadProfileData();
    }, [currentUserId, selectedYear, selectedMonth])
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
      case 'admin': return 'Administrator';
      case 'coordonator': return 'Coordonator';
      case 'user': return 'Voluntar';
      default: return 'Utilizator';
    }
  };

  const memberSince = user?.created_at
    ? format(new Date(String(user.created_at).replace(' ', 'T')), 'dd MMMM yyyy', { locale: ro })
    : '-';

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  // --- Acțiuni Cont ---
  const handleLogout = () => {
    Alert.alert(
      'Deconectare',
      'Ești sigur că vrei să te deconectezi?',
      [
        { text: 'Anulează', style: 'cancel' },
        { text: 'Deconectează-mă', style: 'destructive', onPress: () => logout() },
      ]
    );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Confirmă Ștergerea Contului',
      'Ești absolut sigur că vrei să ștergi contul? Această acțiune este ireversibilă.',
      [
        { text: 'Anulează', style: 'cancel' },
        { text: 'Șterge Contul', style: 'destructive', onPress: () => performAccountDeletion() },
      ]
    );
  };

  const performAccountDeletion = async () => {
    try {
      await api.delete('/api/profile/me');
      Alert.alert('Cont Șters', 'Contul tău a fost șters cu succes.');
      logout();
    } catch (err) {
      console.error('Eroare la ștergerea contului:', err.response?.data || err);
      Alert.alert('Eroare', 'Nu am putut șterge contul.');
    }
  };

  // --- Management Avatar ---
  const handlePickAvatar = async () => {
    if (!currentUserId) return;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert(
          'Permisiune necesară',
          'Acordă accesul la galerie din Setări pentru a schimba fotografia de profil.',
          [
            { text: 'Anulează', style: 'cancel' },
            { text: 'Deschide Setări', onPress: () => Linking.openSettings().catch(() => {}) },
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
        text1: 'Succes!',
        text2: 'Avatarul tău a fost actualizat.',
      });
    } catch (err) {
      console.error('Eroare la încărcarea avatarului:', err.response?.data || err);
      Alert.alert('Eroare', 'Nu am putut încărca imaginea.');
    } finally {
      setAvatarLoading(false);
    }
  };

  if (!user || (loading && !pastEvents.length && !contributions.length)) {
    return <ProfileSkeleton />;
  }

  const memberCode = `OSACE-${String(currentUserId || 0).padStart(6, '0')}`;
  const shortPreviewRole = user.role === 'admin'
    ? 'ADMIN'
    : user.role === 'coordonator'
      ? 'COORDONATOR'
      : 'VOLUNTAR';
  const walletAccentColor = user.role === 'admin'
    ? '#EF4444'
    : user.role === 'coordonator'
      ? '#F59E0B'
      : '#38BDF8';

  return (
    <ScreenContainer scrollable={true}>
      <ProfileHeader
        user={user}
        roleText={displayRole(user.role)}
        avatarLoading={avatarLoading}
        onAvatarPress={handlePickAvatar}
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
        <View style={styles.walletPassLeft}>
          <View style={styles.walletLogoBox}>
            <Image source={OSACE_MINI_LOGO} style={styles.walletLogoImg} resizeMode="contain" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.walletPassTitle} numberOfLines={1} adjustsFontSizeToFit>
              Legitimație Digitală O.S.A.C.E.
            </Text>
            <View style={styles.walletMetaRow}>
              <Text style={styles.walletCodeText} numberOfLines={1} adjustsFontSizeToFit>
                {memberCode}
              </Text>
              <View style={[styles.walletRoleChip, { backgroundColor: walletAccentColor + '22' }]}>
                <Text style={[styles.walletRoleChipText, { color: walletAccentColor }]} numberOfLines={1}>
                  {shortPreviewRole}
                </Text>
              </View>
            </View>
          </View>
        </View>
        <View style={styles.walletQrPill}>
          <Ionicons name="qr-code-outline" size={18} color="#38BDF8" />
          <Text style={styles.walletQrText}>Deschide</Text>
        </View>
      </TouchableOpacity>

      {/* Period Filters: Academic Year + Month */}
      {availableYears.length > 0 && (
        <View style={styles.dropdownContainer}>
          <DropdownPicker
            style={{ flex: 1 }}
            options={[
              ...availableYears.map((y) => ({ label: `Anul ${y.label}`, value: y.startYear })),
              ...(availableYears.length > 1 ? [{ label: 'Toate Orele', value: 'all' }] : []),
            ]}
            selectedValue={selectedYear}
            onValueChange={handleYearChange}
            placeholder="Selectează perioada"
          />
          {selectedYear !== 'all' && (
            <DropdownPicker
              style={{ flex: 1 }}
              options={ACADEMIC_MONTH_OPTIONS}
              selectedValue={selectedMonth}
              onValueChange={setSelectedMonth}
              placeholder="Luna"
            />
          )}
        </View>
      )}

      <ProfileStats
        totalHours={profileSummary?.total_hours ?? totalHours}
        infoTitle="Voluntar din"
        infoValue={memberSince}
        rank={profileSummary?.rank ?? null}
        eventsCount={profileSummary?.events_count ?? attendedEvents.length}
        hoursByCategory={profileSummary?.hours_by_category ?? null}
      />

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
      />

      <ActivityHistoryList events={attendedEvents} />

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

const createStyles = (colors, isDark) => StyleSheet.create({
  dropdownContainer: {
    flexDirection: 'row',
    gap: 10,
    marginHorizontal: 20,
    marginTop: 15,
  },
  walletPassPreview: {
    marginHorizontal: 20,
    marginTop: 16,
    backgroundColor: '#0F172A',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  walletPassLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 11,
    marginRight: 10,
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
  walletMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  walletCodeText: {
    color: '#94A3B8',
    fontSize: 11.5,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  walletRoleChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  walletRoleChipText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  walletQrPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
  },
  walletQrText: {
    color: '#38BDF8',
    fontSize: 11.5,
    fontWeight: '800',
  },
});
