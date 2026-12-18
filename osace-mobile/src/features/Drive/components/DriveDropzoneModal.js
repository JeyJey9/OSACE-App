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
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-toast-message';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { KeyboardAwareScrollView } from '../../../components/layout/KeyboardAwareView';
import { formatBytes } from '../utils/driveHelpers';

const EXPIRY_OPTIONS = [
  { key: 'expiry24h', value: 1 },
  { key: 'expiry7d', value: 7 },
  { key: 'expiry30d', value: 30 },
  { key: 'expiryNever', value: null },
];

export default function DriveDropzoneModal({
  visible,
  folder,
  canLargeUpload = false,
  onClose,
}) {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const sizeOptions = useMemo(
    () =>
      canLargeUpload
        ? [
            { label: '50 MB', value: 50 },
            { label: '150 MB', value: 150 },
            { label: '500 MB', value: 500 },
            { label: '1 GB', value: 1024 },
            { label: '2 GB', value: 2048 },
          ]
        : [
            { label: '50 MB', value: 50 },
            { label: '150 MB', value: 150 },
          ],
    [canLargeUpload]
  );

  const [dropzones, setDropzones] = useState([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [maxFiles, setMaxFiles] = useState('');
  const [maxFileSizeMb, setMaxFileSizeMb] = useState(150);
  const [password, setPassword] = useState('');
  const [requireName, setRequireName] = useState(true);

  const fetchDropzones = useCallback(async () => {
    if (!visible || !folder?.id) return;
    setLoading(true);
    try {
      const res = await api.get('/api/archive/dropzones', {
        params: { folderId: folder.id },
      });
      setDropzones(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('[DriveDropzone] Load error:', err);
    } finally {
      setLoading(false);
    }
  }, [visible, folder?.id]);

  useEffect(() => {
    if (visible && folder?.name) {
      setTitle(t('drive.dropzone.defaultTitle', { folder: folder.name }));
      setDescription('');
      setPassword('');
      setMaxFiles('');
    }
    fetchDropzones();
  }, [visible, folder?.name, fetchDropzones, t]);

  const buildDropUrl = (token) => `https://drive.osace.ro/drop/${token}`;

  const handleCopy = async (token, createdNow = false) => {
    const url = buildDropUrl(token);
    await Clipboard.setStringAsync(url);
    Toast.show({
      type: 'success',
      text1: t('common.success'),
      text2: createdNow
        ? t('drive.dropzone.createdCopiedToast')
        : t('drive.dropzone.copiedToast'),
    });
  };

  const handleNativeShare = async (dz) => {
    try {
      const url = buildDropUrl(dz.token);
      await Share.share({
        message: `${dz.title}\n${url}`,
        url,
      });
    } catch {}
  };

  const handleCreate = async () => {
    if (!folder?.id || !title.trim()) return;
    setCreating(true);
    try {
      const parsedMax = maxFiles.trim() ? parseInt(maxFiles.trim(), 10) : null;
      const res = await api.post('/api/archive/dropzones', {
        folderId: folder.id,
        title: title.trim(),
        description: description.trim() || null,
        expiresInDays,
        maxFiles: parsedMax && !Number.isNaN(parsedMax) && parsedMax > 0 ? parsedMax : null,
        maxFileSizeMb,
        password: password.trim() || null,
        requireName,
      });
      const created = res?.data?.dropzone;
      if (created) {
        setDropzones((prev) => [created, ...prev]);
        await handleCopy(created.token, true);
        setDescription('');
        setPassword('');
        setMaxFiles('');
      }
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id) => {
    try {
      await api.delete(`/api/archive/dropzones/${id}`);
      setDropzones((prev) => prev.filter((d) => d.id !== id));
      Toast.show({ type: 'success', text1: t('drive.dropzone.revokedToast') });
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.container,
          {
            paddingTop: Platform.OS === 'ios' ? 8 : Math.max(insets.top, 8),
            paddingBottom: Math.max(insets.bottom, 12),
          },
        ]}
      >
        <View style={styles.topBar}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.topTitle}>{t('drive.dropzone.title')}</Text>
            <Text style={styles.topSub} numberOfLines={1}>
              {folder?.name}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        <KeyboardAwareScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.infoNote}>
            <Ionicons name="shield-checkmark-outline" size={17} color="#10b981" />
            <Text style={styles.infoNoteText}>{t('drive.dropzone.privacyHint')}</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>{t('drive.dropzone.titleField')}</Text>
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              placeholder={t('drive.dropzone.titlePlaceholder')}
              placeholderTextColor={colors.textSecondary}
              maxLength={160}
            />

            <Text style={styles.label}>{t('drive.dropzone.descField')}</Text>
            <TextInput
              style={[styles.input, { minHeight: 62, textAlignVertical: 'top' }]}
              value={description}
              onChangeText={setDescription}
              placeholder={t('drive.dropzone.descPlaceholder')}
              placeholderTextColor={colors.textSecondary}
              multiline
              maxLength={1000}
            />

            <Text style={styles.label}>{t('drive.share.expiryLabel')}</Text>
            <View style={styles.wrapRow}>
              {EXPIRY_OPTIONS.map((opt) => {
                const active = expiresInDays === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={[styles.pill, active && styles.pillActive]}
                    onPress={() => setExpiresInDays(opt.value)}
                  >
                    <Text style={[styles.pillText, active && styles.pillTextActive]}>
                      {t(`drive.share.${opt.key}`)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>{t('drive.dropzone.maxSizeLabel')}</Text>
            <View style={styles.wrapRow}>
              {sizeOptions.map((opt) => {
                const active = maxFileSizeMb === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[styles.pill, active && styles.pillActive]}
                    onPress={() => setMaxFileSizeMb(opt.value)}
                  >
                    <Text style={[styles.pillText, active && styles.pillTextActive]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>{t('drive.dropzone.maxFilesLabel')}</Text>
            <TextInput
              style={styles.input}
              value={maxFiles}
              onChangeText={(v) => setMaxFiles(v.replace(/[^0-9]/g, ''))}
              placeholder={t('drive.dropzone.maxFilesPlaceholder')}
              placeholderTextColor={colors.textSecondary}
              keyboardType="number-pad"
            />

            <Text style={styles.label}>{t('drive.share.passwordField')}</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder={t('drive.share.passwordPlaceholder')}
              placeholderTextColor={colors.textSecondary}
              secureTextEntry
            />

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>{t('drive.dropzone.requireNameLabel')}</Text>
              <Switch
                value={requireName}
                onValueChange={setRequireName}
                trackColor={{ false: '#64748b', true: colors.primary }}
              />
            </View>

            <TouchableOpacity
              style={[styles.createBtn, (!title.trim() || creating) && { opacity: 0.55 }]}
              disabled={!title.trim() || creating}
              onPress={handleCreate}
            >
              {creating ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Ionicons name="cloud-upload-outline" size={18} color="#fff" />
                  <Text style={styles.createBtnText}>{t('drive.dropzone.createBtn')}</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          <Text style={styles.sectionTitle}>
            {t('drive.dropzone.activeLinksTitle', { count: dropzones.length })}
          </Text>

          {loading ? (
            <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />
          ) : dropzones.length === 0 ? (
            <Text style={styles.emptyText}>{t('drive.dropzone.emptyLinks')}</Text>
          ) : (
            dropzones.map((dz) => (
              <View key={dz.id} style={styles.linkCard}>
                <View style={styles.linkTopRow}>
                  <Text style={styles.linkTitle} numberOfLines={1}>
                    {dz.title}
                  </Text>
                  {dz.hasPassword && (
                    <View style={styles.passBadge}>
                      <Ionicons name="lock-closed" size={11} color="#f59e0b" />
                      <Text style={styles.passBadgeText}>{t('drive.share.protectedBadge')}</Text>
                    </View>
                  )}
                </View>

                <Text style={styles.linkUrl} numberOfLines={1}>
                  {buildDropUrl(dz.token)}
                </Text>

                <Text style={styles.linkMeta}>
                  {t('drive.dropzone.uploadsStat', {
                    count: dz.uploadsCount,
                    max: dz.maxFiles ? `/${dz.maxFiles}` : '',
                  })}
                  {dz.totalBytes > 0 ? ` • ${formatBytes(dz.totalBytes)}` : ''}
                </Text>

                <View style={styles.linkActions}>
                  <TouchableOpacity
                    style={styles.actionPill}
                    onPress={() => handleCopy(dz.token)}
                  >
                    <Ionicons name="copy-outline" size={14} color={colors.primary} />
                    <Text style={styles.actionPillText}>{t('drive.share.copyBtn')}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.actionPill}
                    onPress={() => handleNativeShare(dz)}
                  >
                    <Ionicons name="share-outline" size={14} color={colors.primary} />
                    <Text style={styles.actionPillText}>{t('drive.share.shareNativeBtn')}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.actionPill, styles.revokePill]}
                    onPress={() => handleRevoke(dz.id)}
                  >
                    <Ionicons name="trash-outline" size={14} color="#ef4444" />
                    <Text style={[styles.actionPillText, { color: '#ef4444' }]}>
                      {t('drive.share.revokeBtn')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </KeyboardAwareScrollView>
      </View>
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
    infoNote: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 11,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(16,185,129,0.12)' : '#ecfdf5',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(16,185,129,0.3)' : '#a7f3d0',
      marginBottom: 12,
    },
    infoNoteText: { flex: 1, fontSize: 12, lineHeight: 16.5, color: colors.textPrimary },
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
      gap: 10,
    },
    switchLabel: { flex: 1, fontSize: 13, fontWeight: '700', color: colors.textPrimary },
    createBtn: {
      marginTop: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.primary,
      paddingVertical: 13,
      borderRadius: 12,
    },
    createBtnText: { color: '#fff', fontSize: 14.5, fontWeight: '800' },
    sectionTitle: {
      marginTop: 18,
      marginBottom: 8,
      fontSize: 13,
      fontWeight: '800',
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    emptyText: { fontSize: 13.5, color: colors.textSecondary, textAlign: 'center', marginTop: 12 },
    linkCard: {
      backgroundColor: colors.card,
      borderRadius: 14,
      padding: 13,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
      marginBottom: 10,
      gap: 5,
    },
    linkTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    linkTitle: { flex: 1, fontSize: 14, fontWeight: '800', color: colors.textPrimary },
    passBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 8,
      backgroundColor: 'rgba(245,158,11,0.16)',
    },
    passBadgeText: { fontSize: 11, fontWeight: '700', color: '#f59e0b' },
    linkUrl: { fontSize: 12.5, color: colors.primary, fontWeight: '600' },
    linkMeta: { fontSize: 12, color: colors.textSecondary },
    linkActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
    actionPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 9,
      backgroundColor: isDark ? 'rgba(37,99,235,0.16)' : '#eff6ff',
    },
    revokePill: {
      backgroundColor: isDark ? 'rgba(239,68,68,0.14)' : '#fef2f2',
      marginLeft: 'auto',
    },
    actionPillText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  });
