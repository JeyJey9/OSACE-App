import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
  Image,
  Switch,
  Animated,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { format } from 'date-fns';
import api from '../../../services/api';
import { useAuth } from '../../Auth/AuthContext';
import { useAppConfig } from '../../Config/AppConfigContext';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import EmptyState from '../../../components/EmptyState';

export default function SecretSantaScreen() {
  const navigation = useNavigation();
  const { user, reloadUser } = useAuth();
  const { refreshFeatures } = useAppConfig();
  const { colors, isDark } = useThemeColor();
  const { t, dateLocale } = useTranslation();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [togglingReady, setTogglingReady] = useState(false);

  const [data, setData] = useState(null);
  const [wishlist, setWishlist] = useState('');
  const [dislikes, setDislikes] = useState('');
  const [recipientAvatarFailed, setRecipientAvatarFailed] = useState(false);

  const revealScale = useRef(new Animated.Value(1)).current;

  const isEligible =
    user?.role === 'admin' ||
    user?.role === 'coordonator' ||
    user?.student_verification_status === 'verified';

  const fetchCurrent = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/api/secret-santa/current');
      setData(res.data);
      setRecipientAvatarFailed(false);
      if (res.data?.my_participation) {
        setWishlist(res.data.my_participation.wishlist || '');
        setDislikes(res.data.my_participation.dislikes || '');
      }
    } catch (err) {
      console.error('[SecretSanta] Fetch error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchCurrent(false);
    }, [fetchCurrent])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([fetchCurrent(true), refreshFeatures(), reloadUser?.()]);
  }, [fetchCurrent, refreshFeatures, reloadUser]);

  const formatOptionalDate = (raw) => {
    if (!raw) return null;
    const d = new Date(String(raw).replace(' ', 'T'));
    if (isNaN(d.getTime())) return null;
    return format(d, 'dd MMM yyyy, HH:mm', { locale: dateLocale });
  };

  const handleJoinOrUpdate = async () => {
    if (!isEligible) return;
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}
    setSubmitting(true);
    try {
      const wasJoined = data?.my_participation?.joined;
      await api.post('/api/secret-santa/join', {
        wishlist: wishlist.trim(),
        dislikes: dislikes.trim(),
      });
      Toast.show({
        type: 'success',
        text1: t('common.success'),
        text2: wasJoined ? t('secretSanta.user.updateSuccess') : t('secretSanta.user.joinSuccess'),
      });
      await fetchCurrent(true);
    } catch (err) {
      if (err.response?.data?.error === 'student_not_verified') {
        reloadUser?.();
        Alert.alert(t('common.verificationGate.title'), t('common.verificationGate.description'));
      } else {
        Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeave = () => {
    Alert.alert(
      t('secretSanta.user.leaveTitle'),
      t('secretSanta.user.leaveConfirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('secretSanta.user.leaveBtn'),
          style: 'destructive',
          onPress: async () => {
            setSubmitting(true);
            try {
              await api.delete('/api/secret-santa/leave');
              Toast.show({
                type: 'info',
                text1: t('secretSanta.user.leaveSuccess'),
              });
              setWishlist('');
              setDislikes('');
              await fetchCurrent(true);
            } catch (err) {
              Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
            } finally {
              setSubmitting(false);
            }
          },
        },
      ]
    );
  };

  const handleReveal = async () => {
    setRevealing(true);
    Animated.sequence([
      Animated.timing(revealScale, { toValue: 0.94, duration: 100, useNativeDriver: true }),
      Animated.spring(revealScale, { toValue: 1, friction: 4, useNativeDriver: true }),
    ]).start();

    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {}

    try {
      await api.post('/api/secret-santa/reveal');
      await fetchCurrent(true);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
    } finally {
      setRevealing(false);
    }
  };

  const handleToggleGiftReady = async (nextVal) => {
    try {
      Haptics.selectionAsync();
    } catch {}
    setTogglingReady(true);
    try {
      await api.patch('/api/secret-santa/gift-ready', { gift_ready: nextVal });
      setData((prev) =>
        prev
          ? {
              ...prev,
              my_participation: { ...prev.my_participation, gift_ready: nextVal },
            }
          : prev
      );
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
    } finally {
      setTogglingReady(false);
    }
  };

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  if (loading) {
    return (
      <ScreenContainer scrollable={false}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#dc2626" />
          <Text style={styles.loadingText}>{t('common.loading')}</Text>
        </View>
      </ScreenContainer>
    );
  }

  if (!data?.enabled || !data?.edition) {
    return (
      <ScreenContainer scrollable={false}>
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        >
          <EmptyState
            illustration="no_events"
            title={t('secretSanta.user.disabledTitle')}
            subtitle={t('secretSanta.user.disabledSub')}
          />
        </ScrollView>
      </ScreenContainer>
    );
  }

  const { edition, participant_count, my_participation, recipient } = data;
  const deadlineFormatted = formatOptionalDate(edition.registration_deadline);
  const exchangeFormatted = formatOptionalDate(edition.exchange_date);
  const recipientFullName = recipient
    ? `${recipient.first_name || ''} ${recipient.last_name || ''}`.trim() || recipient.display_name
    : '';
  const recipientAvatarUri =
    recipient?.avatar_url && !recipientAvatarFailed
      ? `${api.defaults.baseURL}${recipient.avatar_url}`
      : null;

  return (
    <ScreenContainer scrollable={false}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#dc2626" />}
        >
          {/* Festive Hero Card */}
          <View style={styles.heroCard}>
            <View style={styles.heroHeaderRow}>
              <View style={styles.heroGiftCircle}>
                <Ionicons name="gift" size={28} color="#fff" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.badgeRow}>
                  <View style={styles.statusPill}>
                    <Text style={styles.statusPillText}>
                      {t(`secretSanta.user.statusBadge.${edition.status}`)}
                    </Text>
                  </View>
                  <View style={styles.countPill}>
                    <Ionicons name="people" size={12} color={isDark ? '#e2e8f0' : '#475569'} />
                    <Text style={styles.countPillText}>
                      {t('secretSanta.user.participantsCount', { count: participant_count || 0 })}
                    </Text>
                  </View>
                </View>
                <Text style={styles.heroTitle}>{edition.title}</Text>
              </View>
            </View>

            {!!edition.description && (
              <Text style={styles.heroDesc}>{edition.description}</Text>
            )}

            <View style={styles.metaGrid}>
              {!!edition.budget_text && (
                <View style={styles.metaChip}>
                  <Ionicons name="wallet-outline" size={15} color="#f59e0b" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.metaLabel}>{t('secretSanta.user.budgetLabel')}</Text>
                    <Text style={styles.metaValue}>{edition.budget_text}</Text>
                  </View>
                </View>
              )}

              {!!deadlineFormatted && (
                <View style={styles.metaChip}>
                  <Ionicons name="hourglass-outline" size={15} color="#dc2626" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.metaLabel}>{t('secretSanta.user.deadlineLabel')}</Text>
                    <Text style={styles.metaValue}>{deadlineFormatted}</Text>
                  </View>
                </View>
              )}

              {!!exchangeFormatted && (
                <View style={styles.metaChip}>
                  <Ionicons name="sparkles-outline" size={15} color="#10b981" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.metaLabel}>{t('secretSanta.user.exchangeLabel')}</Text>
                    <Text style={styles.metaValue}>{exchangeFormatted}</Text>
                  </View>
                </View>
              )}
            </View>
          </View>

          {/* Unverified Student Gate */}
          {!isEligible && (
            <View style={styles.gateCard}>
              <View style={styles.gateIcon}>
                <Ionicons name="shield-half-outline" size={24} color="#ea580c" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.gateTitle}>{t('common.verificationGate.title')}</Text>
                <Text style={styles.gateDesc}>
                  {user?.student_verification_status === 'pending'
                    ? t('common.verificationGate.pendingDescription')
                    : t('common.verificationGate.description')}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.gateBtn}
                onPress={() => navigation.navigate('HomeTabs', { screen: 'StudentVerification' })}
                activeOpacity={0.8}
              >
                <Text style={styles.gateBtnText}>{t('common.verificationGate.cta')}</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Phase 1: Registration */}
          {edition.status === 'registration' && isEligible && (
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>{t('secretSanta.user.wishlistLabel')}</Text>
                {my_participation?.joined && (
                  <View style={styles.joinedBadge}>
                    <Ionicons name="checkmark-circle" size={14} color="#10b981" />
                    <Text style={styles.joinedBadgeText}>{t('secretSanta.user.joinedBadge')}</Text>
                  </View>
                )}
              </View>

              <TextInput
                style={styles.textArea}
                value={wishlist}
                onChangeText={setWishlist}
                placeholder={t('secretSanta.user.wishlistPlaceholder')}
                placeholderTextColor={colors.textSecondary + '80'}
                multiline
                maxLength={500}
                textAlignVertical="top"
              />
              <Text style={styles.charCount}>{wishlist.length} / 500</Text>

              <Text style={[styles.sectionTitle, { marginTop: 10, marginBottom: 8 }]}>
                {t('secretSanta.user.dislikesLabel')}
              </Text>
              <TextInput
                style={[styles.textArea, { minHeight: 72 }]}
                value={dislikes}
                onChangeText={setDislikes}
                placeholder={t('secretSanta.user.dislikesPlaceholder')}
                placeholderTextColor={colors.textSecondary + '80'}
                multiline
                maxLength={300}
                textAlignVertical="top"
              />
              <Text style={styles.charCount}>{dislikes.length} / 300</Text>

              <TouchableOpacity
                style={[styles.primaryBtn, submitting && { opacity: 0.65 }]}
                onPress={handleJoinOrUpdate}
                disabled={submitting}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <>
                    <Ionicons name="gift-outline" size={20} color="#fff" style={{ marginRight: 8 }} />
                    <Text style={styles.primaryBtnText}>
                      {my_participation?.joined
                        ? t('secretSanta.user.updateBtn')
                        : t('secretSanta.user.joinBtn')}
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              {my_participation?.joined && (
                <TouchableOpacity
                  style={styles.leaveBtn}
                  onPress={handleLeave}
                  disabled={submitting}
                  activeOpacity={0.75}
                >
                  <Text style={styles.leaveBtnText}>{t('secretSanta.user.leaveBtn')}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Phase 2 & 3: Drawn / Finished */}
          {(edition.status === 'drawn' || edition.status === 'finished') && isEligible && (
            <>
              {!my_participation?.joined || !recipient ? (
                <View style={styles.sectionCard}>
                  <View style={styles.centeredBlock}>
                    <Ionicons name="lock-closed-outline" size={34} color={colors.textSecondary} />
                    <Text style={styles.infoTitle}>{t('secretSanta.user.notJoinedAfterDrawTitle')}</Text>
                    <Text style={styles.infoSub}>{t('secretSanta.user.notJoinedAfterDrawSub')}</Text>
                  </View>
                </View>
              ) : !my_participation.has_revealed ? (
                <Animated.View style={[styles.envelopeCard, { transform: [{ scale: revealScale }] }]}>
                  <View style={styles.envelopeIconCircle}>
                    <Ionicons name="mail-unread" size={36} color="#fff" />
                  </View>
                  <Text style={styles.envelopeTitle}>{t('secretSanta.user.revealCardTitle')}</Text>
                  <Text style={styles.envelopeSub}>{t('secretSanta.user.revealCardSub')}</Text>
                  <TouchableOpacity
                    style={[styles.revealBtn, revealing && { opacity: 0.7 }]}
                    onPress={handleReveal}
                    disabled={revealing}
                    activeOpacity={0.85}
                  >
                    {revealing ? (
                      <ActivityIndicator color="#fff" size="small" />
                    ) : (
                      <Text style={styles.revealBtnText}>{t('secretSanta.user.revealBtn')}</Text>
                    )}
                  </TouchableOpacity>
                </Animated.View>
              ) : (
                <View style={styles.recipientCard}>
                  <Text style={styles.recipientEyebrow}>{t('secretSanta.user.recipientHeader')}</Text>

                  <View style={styles.recipientRow}>
                    {recipientAvatarUri ? (
                      <Image
                        source={{ uri: recipientAvatarUri }}
                        style={styles.recipientAvatar}
                        onError={() => setRecipientAvatarFailed(true)}
                      />
                    ) : (
                      <View style={[styles.recipientAvatar, styles.recipientAvatarFallback]}>
                        <Text style={styles.recipientInitial}>
                          {(recipientFullName[0] || 'U').toUpperCase()}
                        </Text>
                      </View>
                    )}

                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.recipientName} numberOfLines={2}>
                        {recipientFullName}
                      </Text>
                      {!!recipient.display_name && recipient.display_name !== recipientFullName && (
                        <Text style={styles.recipientHandle}>@{recipient.display_name}</Text>
                      )}
                      <TouchableOpacity
                        style={styles.profileLinkBtn}
                        onPress={() =>
                          navigation.navigate('HomeTabs', {
                            screen: 'PublicProfile',
                            params: { userId: recipient.id },
                          })
                        }
                      >
                        <Text style={styles.profileLinkText}>{t('secretSanta.user.viewProfile')}</Text>
                        <Ionicons name="open-outline" size={13} color={colors.primary} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={styles.prefsBox}>
                    <Text style={styles.prefsLabel}>{t('secretSanta.user.theirWishlist')}</Text>
                    <Text style={styles.prefsText}>
                      {recipient.wishlist?.trim()
                        ? recipient.wishlist.trim()
                        : t('secretSanta.user.noWishlist')}
                    </Text>

                    {!!recipient.dislikes?.trim() && (
                      <>
                        <Text style={[styles.prefsLabel, { marginTop: 12, color: '#ef4444' }]}>
                          {t('secretSanta.user.theirDislikes')}
                        </Text>
                        <Text style={styles.prefsText}>{recipient.dislikes.trim()}</Text>
                      </>
                    )}
                  </View>

                  <View style={styles.readyRow}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <Text style={styles.readyTitle}>{t('secretSanta.user.giftReadyToggle')}</Text>
                      <Text style={styles.readyHint}>{t('secretSanta.user.giftReadyHint')}</Text>
                    </View>
                    <Switch
                      value={!!my_participation.gift_ready}
                      onValueChange={handleToggleGiftReady}
                      disabled={togglingReady}
                      trackColor={{ false: isDark ? '#334155' : '#cbd5e1', true: '#10b981' }}
                      thumbColor="#fff"
                    />
                  </View>

                  {edition.status === 'finished' && (
                    <Text style={styles.finishedBanner}>{t('secretSanta.user.finishedNote')}</Text>
                  )}
                </View>
              )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const createStyles = (colors, isDark) =>
  StyleSheet.create({
    centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
    loadingText: { marginTop: 10, fontSize: 14, color: colors.textSecondary },
    scrollContent: { padding: 16, paddingBottom: 40 },
    heroCard: {
      backgroundColor: isDark ? '#1e1620' : '#fff5f5',
      borderRadius: 20,
      padding: 18,
      borderWidth: 1.5,
      borderColor: isDark ? 'rgba(248, 113, 113, 0.35)' : 'rgba(220, 38, 38, 0.22)',
      marginBottom: 16,
    },
    heroHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    heroGiftCircle: {
      width: 56,
      height: 56,
      borderRadius: 18,
      backgroundColor: '#dc2626',
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 },
    statusPill: {
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.2)' : 'rgba(16, 185, 129, 0.14)',
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 10,
    },
    statusPillText: { fontSize: 11, fontWeight: '800', color: isDark ? '#34d399' : '#047857' },
    countPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 10,
    },
    countPillText: { fontSize: 11, fontWeight: '700', color: colors.textSecondary },
    heroTitle: { fontSize: 20, fontWeight: '900', color: colors.textPrimary },
    heroDesc: { marginTop: 12, fontSize: 13.5, lineHeight: 20, color: colors.textSecondary },
    metaGrid: { marginTop: 14, gap: 8 },
    metaChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#ffffff',
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)',
    },
    metaLabel: { fontSize: 10.5, fontWeight: '700', color: colors.textSecondary, textTransform: 'uppercase' },
    metaValue: { fontSize: 13.5, fontWeight: '700', color: colors.textPrimary, marginTop: 1 },
    gateCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: isDark ? 'rgba(234, 88, 12, 0.16)' : '#fff7ed',
      borderWidth: 1.5,
      borderColor: isDark ? 'rgba(251, 146, 60, 0.4)' : '#fed7aa',
      borderRadius: 16,
      padding: 14,
      marginBottom: 16,
    },
    gateIcon: {
      width: 42,
      height: 42,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(234, 88, 12, 0.22)' : '#ffedd5',
      alignItems: 'center',
      justifyContent: 'center',
    },
    gateTitle: { fontSize: 14, fontWeight: '800', color: isDark ? '#fdba74' : '#9a3412' },
    gateDesc: { fontSize: 12, color: isDark ? '#fed7aa' : '#7c2d12', marginTop: 2, lineHeight: 16 },
    gateBtn: {
      backgroundColor: '#ea580c',
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
    },
    gateBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
    sectionCard: {
      backgroundColor: colors.card,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
      marginBottom: 16,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8,
    },
    sectionTitle: { fontSize: 14, fontWeight: '800', color: colors.textPrimary },
    joinedBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: 'rgba(16, 185, 129, 0.14)',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 10,
    },
    joinedBadgeText: { fontSize: 11.5, fontWeight: '800', color: '#10b981' },
    textArea: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
      borderRadius: 12,
      padding: 12,
      fontSize: 14,
      color: colors.textPrimary,
      minHeight: 96,
    },
    charCount: { textAlign: 'right', fontSize: 11, color: colors.textSecondary, marginTop: 4 },
    primaryBtn: {
      marginTop: 14,
      backgroundColor: '#dc2626',
      borderRadius: 14,
      paddingVertical: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#dc2626',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.3,
      shadowRadius: 8,
      elevation: 4,
    },
    primaryBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
    leaveBtn: {
      marginTop: 12,
      paddingVertical: 11,
      borderRadius: 12,
      alignItems: 'center',
      backgroundColor: isDark ? 'rgba(239, 68, 68, 0.12)' : '#fef2f2',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(239, 68, 68, 0.3)' : '#fecaca',
    },
    leaveBtnText: { color: '#ef4444', fontSize: 13.5, fontWeight: '700' },
    centeredBlock: { alignItems: 'center', paddingVertical: 20, gap: 8 },
    infoTitle: { fontSize: 16, fontWeight: '800', color: colors.textPrimary, textAlign: 'center' },
    infoSub: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', lineHeight: 19 },
    envelopeCard: {
      backgroundColor: isDark ? '#1a241b' : '#ecfdf5',
      borderRadius: 22,
      padding: 24,
      alignItems: 'center',
      borderWidth: 1.5,
      borderColor: isDark ? 'rgba(52, 211, 153, 0.4)' : 'rgba(16, 185, 129, 0.35)',
    },
    envelopeIconCircle: {
      width: 74,
      height: 74,
      borderRadius: 37,
      backgroundColor: '#dc2626',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    envelopeTitle: { fontSize: 18, fontWeight: '900', color: colors.textPrimary, textAlign: 'center' },
    envelopeSub: {
      fontSize: 13.5,
      color: colors.textSecondary,
      textAlign: 'center',
      marginTop: 6,
      lineHeight: 20,
      marginBottom: 18,
    },
    revealBtn: {
      backgroundColor: '#059669',
      paddingHorizontal: 28,
      paddingVertical: 14,
      borderRadius: 14,
      width: '100%',
      alignItems: 'center',
    },
    revealBtnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
    recipientCard: {
      backgroundColor: colors.card,
      borderRadius: 20,
      padding: 18,
      borderWidth: 1.5,
      borderColor: isDark ? 'rgba(16, 185, 129, 0.4)' : 'rgba(16, 185, 129, 0.35)',
    },
    recipientEyebrow: {
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.8,
      color: '#10b981',
      textTransform: 'uppercase',
      marginBottom: 12,
    },
    recipientRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
    recipientAvatar: { width: 64, height: 64, borderRadius: 20 },
    recipientAvatarFallback: {
      backgroundColor: 'rgba(220, 38, 38, 0.14)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    recipientInitial: { fontSize: 24, fontWeight: '900', color: '#dc2626' },
    recipientName: { fontSize: 19, fontWeight: '900', color: colors.textPrimary },
    recipientHandle: { fontSize: 12.5, color: colors.textSecondary, marginTop: 1 },
    profileLinkBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
    profileLinkText: { fontSize: 12.5, fontWeight: '700', color: colors.primary },
    prefsBox: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
      borderRadius: 14,
      padding: 14,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.07)' : '#e2e8f0',
    },
    prefsLabel: { fontSize: 11.5, fontWeight: '800', color: colors.textSecondary, textTransform: 'uppercase' },
    prefsText: { fontSize: 14, color: colors.textPrimary, lineHeight: 20, marginTop: 4 },
    readyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 16,
      paddingTop: 14,
      borderTopWidth: 1,
      borderTopColor: isDark ? 'rgba(255,255,255,0.07)' : '#f1f5f9',
    },
    readyTitle: { fontSize: 14.5, fontWeight: '800', color: colors.textPrimary },
    readyHint: { fontSize: 12, color: colors.textSecondary, marginTop: 2, lineHeight: 16 },
    finishedBanner: {
      marginTop: 14,
      padding: 10,
      borderRadius: 10,
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f1f5f9',
      fontSize: 12.5,
      color: colors.textSecondary,
      textAlign: 'center',
      fontWeight: '600',
    },
  });
