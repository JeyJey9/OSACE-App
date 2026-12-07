import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Switch,
  ActivityIndicator,
  Alert,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-toast-message';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { KeyboardAwareScrollView } from '../../../components/layout/KeyboardAwareView';

const EXPIRY_OPTIONS = [
  { key: 'expiry24h', value: 1 },
  { key: 'expiry7d', value: 7 },
  { key: 'expiry30d', value: 30 },
  { key: 'expiryNever', value: null },
];

export default function DriveShareModal({ visible, target, targetType = 'document', onClose }) {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [shares, setShares] = useState([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  const [expiresInDays, setExpiresInDays] = useState(7);
  const [label, setLabel] = useState('');
  const [password, setPassword] = useState('');
  const [allowDownload, setAllowDownload] = useState(true);

  const fetchShares = useCallback(async () => {
    if (!visible || !target?.id) return;
    setLoading(true);
    try {
      const param = targetType === 'folder' ? `folderId=${target.id}` : `documentId=${target.id}`;
      const res = await api.get(`/api/archive/shares?${param}`);
      setShares(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('[DriveShare] Load error:', err);
    } finally {
      setLoading(false);
    }
  }, [visible, target?.id, targetType]);

  useEffect(() => {
    fetchShares();
  }, [fetchShares]);

  const buildShareUrl = (token) => `https://drive.osace.ro/share/${token}`;

  const handleCopy = async (token, createdNow = false) => {
    const url = buildShareUrl(token);
    await Clipboard.setStringAsync(url);
    Toast.show({
      type: 'success',
      text1: t('common.success'),
      text2: createdNow ? t('drive.share.createdCopiedToast') : t('drive.share.copiedToast'),
    });
  };

  const handleCreate = async () => {
    if (!target?.id) return;
    setCreating(true);
    try {
      const res = await api.post('/api/archive/shares', {
        documentId: targetType === 'document' ? target.id : null,
        folderId: targetType === 'folder' ? target.id : null,
        expiresInDays,
        password: password.trim() || null,
        label: label.trim() || null,
        allowDownload,
      });
      const created = res?.data?.share;
      if (created) {
        setShares((prev) => [created, ...prev]);
        await handleCopy(created.token, true);
        setLabel('');
        setPassword('');
      }
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (shareId) => {
    try {
      await api.delete(`/api/archive/shares/${shareId}`);
      setShares((prev) => prev.filter((s) => s.id !== shareId));
      Toast.show({ type: 'success', text1: t('drive.share.revokedToast') });
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    }
  };

  if (!target) return null;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.topTitle}>{t('drive.share.title')}</Text>
            <Text style={styles.topSub} numberOfLines={1}>
              {target.name}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        <KeyboardAwareScrollView isModal style={{ flex: 1 }} contentContainerStyle={styles.scrollContent}>
          <View style={styles.card}>
            <Text style={styles.label}>{t('drive.share.expiryLabel')}</Text>
            <View style={styles.wrapRow}>
              {EXPIRY_OPTIONS.map((opt) => {
                const selected = expiresInDays === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={[styles.pill, selected && styles.pillActive]}
                    onPress={() => setExpiresInDays(opt.value)}
                  >
                    <Text style={[styles.pillText, selected && styles.pillTextActive]}>
                      {t(`drive.share.${opt.key}`)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>{t('drive.share.labelField')}</Text>
            <TextInput
              style={styles.input}
              value={label}
              onChangeText={setLabel}
              placeholder={t('drive.share.labelPlaceholder')}
              placeholderTextColor={colors.textSecondary}
            />

            <Text style={styles.label}>{t('drive.share.passwordField')}</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder={t('drive.share.passwordPlaceholder')}
              placeholderTextColor={colors.textSecondary}
            />

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>{t('drive.share.allowDownloadLabel')}</Text>
              <Switch
                value={allowDownload}
                onValueChange={setAllowDownload}
                trackColor={{ true: colors.primary }}
              />
            </View>

            <TouchableOpacity
              style={[styles.createBtn, creating && { opacity: 0.6 }]}
              onPress={handleCreate}
              disabled={creating}
            >
              {creating ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Ionicons name="link-outline" size={18} color="#fff" />
                  <Text style={styles.createBtnText}>{t('drive.share.createBtn')}</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          <Text style={styles.sectionHeader}>
            {t('drive.share.activeLinksTitle', { count: shares.length })}
          </Text>

          {loading ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: 16 }} />
          ) : shares.length === 0 ? (
            <Text style={styles.emptyText}>{t('drive.share.emptyLinks')}</Text>
          ) : (
            shares.map((s) => {
              const url = buildShareUrl(s.token);
              return (
                <View key={s.id} style={styles.shareRow}>
                  <Text style={styles.shareUrl} numberOfLines={1}>
                    {url}
                  </Text>
                  <View style={styles.shareMetaRow}>
                    {!!s.label && <Text style={styles.shareMeta}>{s.label}</Text>}
                    <Text style={styles.shareMeta}>
                      {t('drive.share.downloadsStat', { count: s.download_count || 0 })}
                    </Text>
                    {s.has_password && (
                      <View style={styles.pwBadge}>
                        <Text style={styles.pwBadgeText}>{t('drive.share.protectedBadge')}</Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.shareActions}>
                    <TouchableOpacity style={styles.actBtn} onPress={() => handleCopy(s.token)}>
                      <Ionicons name="copy-outline" size={14} color={colors.primary} />
                      <Text style={[styles.actText, { color: colors.primary }]}>
                        {t('drive.share.copyBtn')}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.actBtn}
                      onPress={() => Share.share({ message: url, url }).catch(() => {})}
                    >
                      <Ionicons name="share-outline" size={14} color={colors.textPrimary} />
                      <Text style={styles.actText}>{t('drive.share.shareNativeBtn')}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.actBtn} onPress={() => handleRevoke(s.id)}>
                      <Ionicons name="trash-outline" size={14} color="#ef4444" />
                      <Text style={[styles.actText, { color: '#ef4444' }]}>
                        {t('drive.share.revokeBtn')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </KeyboardAwareScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const createStyles = (colors, isDark) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: colors.card,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
    },
    topTitle: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
    topSub: { fontSize: 12, color: colors.textSecondary, marginTop: 1 },
    scrollContent: { padding: 16, paddingBottom: 32 },
    card: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
    },
    label: { fontSize: 12.5, fontWeight: '700', color: colors.textPrimary, marginBottom: 6, marginTop: 4 },
    wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
    pill: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 10,
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
      borderWidth: 1,
      borderColor: 'transparent',
    },
    pillActive: {
      backgroundColor: isDark ? 'rgba(37,99,235,0.22)' : '#dbeafe',
      borderColor: colors.primary,
    },
    pillText: { fontSize: 12.5, fontWeight: '700', color: colors.textSecondary },
    pillTextActive: { color: colors.primary },
    input: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#cbd5e1',
      borderRadius: 11,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: colors.textPrimary,
      marginBottom: 10,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginVertical: 4,
    },
    switchLabel: { fontSize: 13.5, fontWeight: '700', color: colors.textPrimary },
    createBtn: {
      marginTop: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 12,
    },
    createBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
    sectionHeader: {
      fontSize: 12.5,
      fontWeight: '800',
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      marginTop: 18,
      marginBottom: 8,
    },
    emptyText: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginTop: 10 },
    shareRow: {
      backgroundColor: colors.card,
      borderRadius: 14,
      padding: 12,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
      gap: 6,
    },
    shareUrl: { fontSize: 12.5, fontWeight: '700', color: colors.primary },
    shareMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    shareMeta: { fontSize: 11.5, color: colors.textSecondary },
    pwBadge: {
      backgroundColor: 'rgba(245,158,11,0.16)',
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
    },
    pwBadgeText: { fontSize: 10.5, fontWeight: '800', color: '#d97706' },
    shareActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
    actBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
    },
    actText: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  });
