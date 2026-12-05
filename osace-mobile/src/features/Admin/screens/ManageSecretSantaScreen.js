import React, { useState, useCallback, useLayoutEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  Alert,
  Image,
  RefreshControl,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import { useNavigation } from '@react-navigation/native';
import { format } from 'date-fns';
import api from '../../../services/api';
import { useAppConfig } from '../../Config/AppConfigContext';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import { KeyboardAwareScrollView } from '../../../components/layout/KeyboardAwareView';

export default function ManageSecretSantaScreen() {
  const navigation = useNavigation();
  const { colors, isDark } = useThemeColor();
  const { t, dateLocale } = useTranslation();
  const { refreshFeatures } = useAppConfig();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const [edition, setEdition] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [stats, setStats] = useState({ total_participants: 0, revealed_count: 0, gift_ready_count: 0 });

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [budgetText, setBudgetText] = useState('');
  const [deadline, setDeadline] = useState(null);
  const [exchangeDate, setExchangeDate] = useState(null);
  const [pickerTarget, setPickerTarget] = useState(null); // 'deadline' | 'exchange' | null

  useLayoutEffect(() => {
    navigation.setOptions({
      title: t('secretSanta.admin.screenTitle'),
      headerLeft: () => (
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={{ paddingHorizontal: 8, paddingVertical: 4 }}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, colors.textPrimary, t]);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/api/secret-santa/admin/current');
      const ed = res.data.edition;
      setEdition(ed);
      setParticipants(res.data.participants || []);
      setStats(res.data.stats || { total_participants: 0, revealed_count: 0, gift_ready_count: 0 });
      setTitle(ed.title || '');
      setDescription(ed.description || '');
      setBudgetText(ed.budget_text || '');
      setDeadline(ed.registration_deadline ? new Date(String(ed.registration_deadline).replace(' ', 'T')) : null);
      setExchangeDate(ed.exchange_date ? new Date(String(ed.exchange_date).replace(' ', 'T')) : null);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  React.useEffect(() => {
    loadData(false);
  }, [loadData]);

  const handleToggleVisible = async (nextVal) => {
    try {
      Haptics.selectionAsync();
    } catch {}
    const prev = edition?.is_visible;
    setEdition((e) => (e ? { ...e, is_visible: nextVal } : e));
    try {
      const res = await api.put('/api/secret-santa/admin/settings', { is_visible: nextVal });
      setEdition(res.data.edition);
      await refreshFeatures();
      Toast.show({ type: 'success', text1: t('secretSanta.admin.settingsSaved') });
    } catch (err) {
      setEdition((e) => (e ? { ...e, is_visible: prev } : e));
      Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
    }
  };

  const handleSaveSettings = async () => {
    setSaving(true);
    try {
      const res = await api.put('/api/secret-santa/admin/settings', {
        title: title.trim(),
        description: description.trim(),
        budget_text: budgetText.trim(),
        registration_deadline: deadline ? deadline.toISOString() : null,
        exchange_date: exchangeDate ? exchangeDate.toISOString() : null,
      });
      setEdition(res.data.edition);
      await refreshFeatures();
      Toast.show({ type: 'success', text1: t('secretSanta.admin.settingsSaved') });
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
    } finally {
      setSaving(false);
    }
  };

  const handleNotifyAll = () => {
    Alert.alert(
      t('secretSanta.admin.notifyConfirmTitle'),
      t('secretSanta.admin.notifyConfirmBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.confirm'),
          onPress: async () => {
            setActionBusy(true);
            try {
              const res = await api.post('/api/secret-santa/admin/notify', {});
              Toast.show({ type: 'success', text1: t('common.success'), text2: res.data.message });
            } catch (err) {
              Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
            } finally {
              setActionBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleDraw = () => {
    if (participants.length < 2) {
      Alert.alert(t('common.attention'), t('secretSanta.admin.drawNeedMore'));
      return;
    }

    Alert.alert(
      t('secretSanta.admin.drawConfirmTitle'),
      t('secretSanta.admin.drawConfirmBody', { count: participants.length }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.confirm'),
          onPress: async () => {
            setActionBusy(true);
            try {
              const res = await api.post('/api/secret-santa/admin/draw', {});
              Toast.show({
                type: 'success',
                text1: t('secretSanta.admin.drawSuccess', { count: res.data.participant_count }),
              });
              await Promise.all([loadData(true), refreshFeatures()]);
            } catch (err) {
              Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
            } finally {
              setActionBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleFinish = () => {
    Alert.alert(
      t('secretSanta.admin.finishBtn'),
      t('secretSanta.admin.finishConfirmBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.confirm'),
          onPress: async () => {
            setActionBusy(true);
            try {
              const res = await api.put('/api/secret-santa/admin/settings', { status: 'finished' });
              setEdition(res.data.edition);
              await refreshFeatures();
            } catch (err) {
              Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
            } finally {
              setActionBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleReset = () => {
    Alert.alert(
      t('secretSanta.admin.resetConfirmTitle'),
      t('secretSanta.admin.resetConfirmBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('secretSanta.admin.resetBtn'),
          style: 'destructive',
          onPress: async () => {
            setActionBusy(true);
            try {
              await api.post('/api/secret-santa/admin/reset', {});
              await Promise.all([loadData(true), refreshFeatures()]);
            } catch (err) {
              Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
            } finally {
              setActionBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleRemoveParticipant = (p) => {
    const name = `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.display_name;
    Alert.alert(
      t('secretSanta.admin.removeConfirmTitle'),
      t('secretSanta.admin.removeConfirmBody', { name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/secret-santa/admin/participants/${p.user_id}`);
              await loadData(true);
            } catch (err) {
              Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
            }
          },
        },
      ]
    );
  };

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  if (loading) {
    return (
      <ScreenContainer scrollable={false}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scrollable={false} keyboardAvoiding={false}>
      <KeyboardAwareScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData(true);
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* Toggle ON/OFF Card */}
        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.cardTitle}>{t('secretSanta.admin.visibilityTitle')}</Text>
              <Text style={styles.cardSub}>
                {edition?.is_visible ? t('secretSanta.admin.visibilityOn') : t('secretSanta.admin.visibilityOff')}
              </Text>
            </View>
            <Switch
              value={!!edition?.is_visible}
              onValueChange={handleToggleVisible}
              trackColor={{ false: isDark ? '#334155' : '#cbd5e1', true: '#10b981' }}
              thumbColor="#fff"
            />
          </View>

          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>{stats.total_participants}</Text>
              <Text style={styles.statLabel}>{t('secretSanta.admin.statsParticipants')}</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>{stats.revealed_count}</Text>
              <Text style={styles.statLabel}>{t('secretSanta.admin.statsRevealed')}</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>{stats.gift_ready_count}</Text>
              <Text style={styles.statLabel}>{t('secretSanta.admin.statsReady')}</Text>
            </View>
          </View>
        </View>

        {/* Details Form */}
        <Text style={styles.sectionHeader}>
          {t('secretSanta.admin.detailsSection', { year: edition?.year || new Date().getFullYear() })}
        </Text>
        <View style={styles.card}>
          <Text style={styles.inputLabel}>{t('secretSanta.admin.titleLabel')}</Text>
          <TextInput
            style={styles.input}
            value={title}
            onChangeText={setTitle}
            placeholderTextColor={colors.textSecondary}
            maxLength={120}
          />

          <Text style={styles.inputLabel}>{t('secretSanta.admin.descriptionLabel')}</Text>
          <TextInput
            style={[styles.input, { minHeight: 84 }]}
            value={description}
            onChangeText={setDescription}
            multiline
            textAlignVertical="top"
            maxLength={1500}
          />

          <Text style={styles.inputLabel}>{t('secretSanta.admin.budgetLabel')}</Text>
          <TextInput
            style={styles.input}
            value={budgetText}
            onChangeText={setBudgetText}
            maxLength={80}
          />

          <View style={styles.datesRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>{t('secretSanta.admin.deadlineLabel')}</Text>
              <TouchableOpacity style={styles.dateBtn} onPress={() => setPickerTarget('deadline')}>
                <Ionicons name="calendar-outline" size={16} color={colors.primary} />
                <Text style={styles.dateBtnText} numberOfLines={1}>
                  {deadline
                    ? format(deadline, 'dd MMM HH:mm', { locale: dateLocale })
                    : t('secretSanta.admin.pickDate')}
                </Text>
              </TouchableOpacity>
              {deadline && (
                <TouchableOpacity onPress={() => setDeadline(null)}>
                  <Text style={styles.clearLink}>{t('secretSanta.admin.clearDate')}</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>{t('secretSanta.admin.exchangeDateLabel')}</Text>
              <TouchableOpacity style={styles.dateBtn} onPress={() => setPickerTarget('exchange')}>
                <Ionicons name="gift-outline" size={16} color="#dc2626" />
                <Text style={styles.dateBtnText} numberOfLines={1}>
                  {exchangeDate
                    ? format(exchangeDate, 'dd MMM HH:mm', { locale: dateLocale })
                    : t('secretSanta.admin.pickDate')}
                </Text>
              </TouchableOpacity>
              {exchangeDate && (
                <TouchableOpacity onPress={() => setExchangeDate(null)}>
                  <Text style={styles.clearLink}>{t('secretSanta.admin.clearDate')}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, saving && { opacity: 0.65 }]}
            onPress={handleSaveSettings}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>{t('secretSanta.admin.saveSettings')}</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Actions Card */}
        <Text style={styles.sectionHeader}>{t('secretSanta.admin.actionsSection')}</Text>
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.actionBtnOutline}
            onPress={handleNotifyAll}
            disabled={actionBusy}
          >
            <Ionicons name="notifications-outline" size={18} color={colors.primary} />
            <Text style={[styles.actionBtnOutlineText, { color: colors.primary }]}>
              {t('secretSanta.admin.notifyBtn')}
            </Text>
          </TouchableOpacity>

          {edition?.status === 'registration' && (
            <TouchableOpacity
              style={[styles.drawBtn, actionBusy && { opacity: 0.65 }]}
              onPress={handleDraw}
              disabled={actionBusy}
            >
              <Text style={styles.primaryBtnText}>{t('secretSanta.admin.drawBtn')}</Text>
            </TouchableOpacity>
          )}

          {edition?.status === 'drawn' && (
            <>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: '#10b981', marginTop: 10 }]}
                onPress={handleFinish}
                disabled={actionBusy}
              >
                <Text style={styles.primaryBtnText}>{t('secretSanta.admin.finishBtn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.dangerOutlineBtn}
                onPress={handleReset}
                disabled={actionBusy}
              >
                <Text style={styles.dangerOutlineText}>{t('secretSanta.admin.resetBtn')}</Text>
              </TouchableOpacity>
            </>
          )}

          {edition?.status === 'finished' && (
            <TouchableOpacity
              style={styles.dangerOutlineBtn}
              onPress={handleReset}
              disabled={actionBusy}
            >
              <Text style={styles.dangerOutlineText}>{t('secretSanta.admin.resetBtn')}</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Participants List (anti-spoiler) */}
        <Text style={styles.sectionHeader}>
          {t('secretSanta.admin.participantsSection', { count: participants.length })}
        </Text>
        <Text style={styles.antiSpoiler}>{t('secretSanta.admin.antiSpoilerHint')}</Text>

        <View style={styles.card}>
          {participants.length === 0 ? (
            <Text style={styles.emptyParticipants}>{t('secretSanta.admin.noParticipants')}</Text>
          ) : (
            participants.map((p, idx) => {
              const name = `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.display_name;
              return (
                <View
                  key={p.user_id}
                  style={[styles.partRow, idx > 0 && styles.partRowBorder]}
                >
                  {p.avatar_url ? (
                    <Image
                      source={{ uri: `${api.defaults.baseURL}${p.avatar_url}` }}
                      style={styles.partAvatar}
                    />
                  ) : (
                    <View style={[styles.partAvatar, styles.partAvatarFallback]}>
                      <Text style={{ fontWeight: '800', color: colors.primary }}>
                        {(name[0] || 'U').toUpperCase()}
                      </Text>
                    </View>
                  )}

                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.partName} numberOfLines={1}>{name}</Text>
                    <View style={styles.partBadges}>
                      <Text style={[styles.miniTag, { color: p.has_wishlist ? '#10b981' : colors.textSecondary }]}>
                        {p.has_wishlist ? t('secretSanta.admin.hasWishlist') : t('secretSanta.admin.noWishlistShort')}
                      </Text>
                      {edition?.status !== 'registration' && p.has_revealed && (
                        <Text style={[styles.miniTag, { color: colors.primary }]}>
                          · {t('secretSanta.admin.revealedBadge')}
                        </Text>
                      )}
                      {edition?.status !== 'registration' && p.gift_ready && (
                        <Text style={[styles.miniTag, { color: '#10b981' }]}>
                          · {t('secretSanta.admin.readyBadge')} ✓
                        </Text>
                      )}
                    </View>
                  </View>

                  {edition?.status === 'registration' && (
                    <TouchableOpacity onPress={() => handleRemoveParticipant(p)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={19} color="#ef4444" />
                    </TouchableOpacity>
                  )}
                </View>
              );
            })
          )}
        </View>
      </KeyboardAwareScrollView>

      <DateTimePickerModal
        isVisible={pickerTarget !== null}
        mode="datetime"
        date={pickerTarget === 'exchange' ? exchangeDate || new Date() : deadline || new Date()}
        onConfirm={(selected) => {
          if (pickerTarget === 'deadline') setDeadline(selected);
          else if (pickerTarget === 'exchange') setExchangeDate(selected);
          setPickerTarget(null);
        }}
        onCancel={() => setPickerTarget(null)}
      />
    </ScreenContainer>
  );
}

const createStyles = (colors, isDark) =>
  StyleSheet.create({
    centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    scrollContent: { padding: 16, paddingBottom: 40 },
    sectionHeader: {
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 1,
      color: colors.textSecondary,
      marginBottom: 8,
      marginTop: 6,
      textTransform: 'uppercase',
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 16,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
    },
    switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    cardTitle: { fontSize: 15.5, fontWeight: '800', color: colors.textPrimary },
    cardSub: { fontSize: 12.5, color: colors.textSecondary, marginTop: 2 },
    statsRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
    statBox: {
      flex: 1,
      backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
      borderRadius: 12,
      paddingVertical: 10,
      alignItems: 'center',
    },
    statValue: { fontSize: 18, fontWeight: '900', color: colors.textPrimary },
    statLabel: { fontSize: 11, fontWeight: '600', color: colors.textSecondary, marginTop: 2 },
    inputLabel: { fontSize: 11.5, fontWeight: '700', color: colors.textSecondary, marginBottom: 6, marginTop: 10 },
    input: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: colors.textPrimary,
    },
    datesRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
    dateBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
      borderRadius: 12,
      paddingHorizontal: 10,
      paddingVertical: 10,
    },
    dateBtnText: { fontSize: 12.5, fontWeight: '600', color: colors.textPrimary, flex: 1 },
    clearLink: { fontSize: 11.5, color: '#ef4444', fontWeight: '700', marginTop: 4, textAlign: 'right' },
    primaryBtn: {
      marginTop: 16,
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 13,
      alignItems: 'center',
    },
    primaryBtnText: { color: '#fff', fontSize: 14.5, fontWeight: '800' },
    actionBtnOutline: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderWidth: 1.5,
      borderColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 12,
    },
    actionBtnOutlineText: { fontSize: 14, fontWeight: '800' },
    drawBtn: {
      marginTop: 10,
      backgroundColor: '#dc2626',
      borderRadius: 12,
      paddingVertical: 13,
      alignItems: 'center',
    },
    dangerOutlineBtn: {
      marginTop: 10,
      borderWidth: 1.5,
      borderColor: '#ef4444',
      borderRadius: 12,
      paddingVertical: 12,
      alignItems: 'center',
    },
    dangerOutlineText: { color: '#ef4444', fontSize: 14, fontWeight: '800' },
    antiSpoiler: { fontSize: 12, color: colors.textSecondary, marginBottom: 10 },
    emptyParticipants: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', paddingVertical: 12 },
    partRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
    partRowBorder: { borderTopWidth: 1, borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9' },
    partAvatar: { width: 38, height: 38, borderRadius: 12 },
    partAvatarFallback: {
      backgroundColor: colors.primary + '20',
      alignItems: 'center',
      justifyContent: 'center',
    },
    partName: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
    partBadges: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2, flexWrap: 'wrap' },
    miniTag: { fontSize: 11.5, fontWeight: '600' },
  });
