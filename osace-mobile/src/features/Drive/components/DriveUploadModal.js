import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { KeyboardAwareScrollView } from '../../../components/layout/KeyboardAwareView';
import { formatBytes } from '../utils/driveHelpers';

export default function DriveUploadModal({
  visible,
  folderId,
  folderName,
  uploadLimits,
  onClose,
  onUploaded,
}) {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [queue, setQueue] = useState([]);
  const [description, setDescription] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progressInfo, setProgressInfo] = useState({ current: 0, total: 0, pct: 0 });

  const maxBytes = uploadLimits?.maxBytes || 150 * 1024 * 1024;
  const maxLabel = uploadLimits?.maxUploadMb
    ? `${uploadLimits.maxUploadMb >= 1024 ? `${(uploadLimits.maxUploadMb / 1024).toFixed(0)} GB` : `${uploadLimits.maxUploadMb} MB`}`
    : '150 MB';

  useEffect(() => {
    if (visible) {
      setQueue([]);
      setDescription('');
      setUploading(false);
      setProgressInfo({ current: 0, total: 0, pct: 0 });
    }
  }, [visible]);

  const appendFiles = (incoming) => {
    const valid = [];
    for (const f of incoming) {
      if (f.size && f.size > maxBytes) {
        Alert.alert(
          t('common.error'),
          t('drive.upload.tooLargeErr', { name: f.name, limit: maxLabel })
        );
        continue;
      }
      valid.push(f);
    }
    if (valid.length > 0) {
      Haptics.selectionAsync().catch(() => {});
      setQueue((prev) => [...prev, ...valid]);
    }
  };

  const handlePickMedia = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert(t('common.error'), t('profile.galleryPermissionBody'));
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        quality: 0.9,
      });
      if (res.canceled || !res.assets?.length) return;

      const mapped = res.assets.map((asset, idx) => {
        const uriParts = asset.uri.split('/');
        const rawFileName = asset.fileName || uriParts[uriParts.length - 1] || `media-${Date.now()}-${idx}.jpg`;
        const ext = (rawFileName.split('.').pop() || 'jpg').toLowerCase();
        const fallbackMime = asset.type === 'video' ? `video/${ext === 'mov' ? 'quicktime' : ext}` : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
        return {
          key: `${asset.uri}-${Date.now()}-${idx}`,
          uri: asset.uri,
          name: rawFileName,
          mimeType: asset.mimeType || fallbackMime,
          size: asset.fileSize || 0,
        };
      });
      appendFiles(mapped);
    } catch (err) {
      Alert.alert(t('common.error'), err.message);
    }
  };

  const handlePickDocuments = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;

      const mapped = res.assets.map((asset, idx) => ({
        key: `${asset.uri}-${Date.now()}-${idx}`,
        uri: asset.uri,
        name: asset.name || `document-${Date.now()}-${idx}`,
        mimeType: asset.mimeType || 'application/octet-stream',
        size: asset.size || 0,
      }));
      appendFiles(mapped);
    } catch (err) {
      Alert.alert(t('common.error'), err.message);
    }
  };

  const removeFromQueue = (key) => {
    setQueue((prev) => prev.filter((item) => item.key !== key));
  };

  const handleUploadAll = async () => {
    if (queue.length === 0) return;
    setUploading(true);
    let okCount = 0;
    let failCount = 0;
    let lastError = null;

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      setProgressInfo({ current: i + 1, total: queue.length, pct: 0 });
      try {
        const formData = new FormData();
        formData.append('file', {
          uri: item.uri,
          name: item.name,
          type: item.mimeType || 'application/octet-stream',
        });
        if (folderId) {
          formData.append('folderId', String(folderId));
        }
        formData.append('name', item.name);
        if (description.trim()) {
          formData.append('description', description.trim());
        }

        await api.post('/api/archive/documents/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          timeout: 120000,
          onUploadProgress: (evt) => {
            if (evt?.total) {
              const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
              setProgressInfo({ current: i + 1, total: queue.length, pct });
            }
          },
        });
        okCount += 1;
      } catch (err) {
        failCount += 1;
        lastError = err.response?.data?.error || err.message;
      }
    }

    setUploading(false);
    if (okCount > 0 && failCount === 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Toast.show({
        type: 'success',
        text1: t('common.saved'),
        text2: t('drive.upload.successToast', { count: okCount }),
      });
      onUploaded?.();
      onClose?.();
    } else if (okCount > 0) {
      Toast.show({
        type: 'info',
        text1: t('drive.upload.partialErrToast', { ok: okCount, fail: failCount }),
        text2: lastError || '',
      });
      onUploaded?.();
      onClose?.();
    } else {
      Alert.alert(t('common.error'), lastError || 'Upload eșuat.');
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => !uploading && onClose?.()}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Text style={styles.topTitle} numberOfLines={1}>
            {t('drive.upload.title', { folder: folderName || t('drive.rootName') })}
          </Text>
          <TouchableOpacity onPress={() => !uploading && onClose?.()} disabled={uploading} hitSlop={10}>
            <Ionicons name="close" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        <KeyboardAwareScrollView isModal style={{ flex: 1 }} contentContainerStyle={styles.scrollContent}>
          <View style={styles.pickersCol}>
            <TouchableOpacity
              style={styles.pickerBtn}
              onPress={handlePickMedia}
              disabled={uploading}
              activeOpacity={0.8}
            >
              <View style={[styles.pickerIconBox, { backgroundColor: 'rgba(14,165,233,0.14)' }]}>
                <Ionicons name="images-outline" size={22} color="#0284c7" />
              </View>
              <Text style={styles.pickerBtnText}>{t('drive.upload.pickMediaBtn')}</Text>
              <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.pickerBtn}
              onPress={handlePickDocuments}
              disabled={uploading}
              activeOpacity={0.8}
            >
              <View style={[styles.pickerIconBox, { backgroundColor: 'rgba(239,68,68,0.14)' }]}>
                <Ionicons name="document-text-outline" size={22} color="#dc2626" />
              </View>
              <Text style={styles.pickerBtnText}>{t('drive.upload.pickDocsBtn')}</Text>
              <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
            </TouchableOpacity>

            <Text style={styles.limitHint}>{t('drive.upload.limitHint', { limit: maxLabel })}</Text>
          </View>

          <Text style={styles.label}>{t('drive.upload.descLabel')}</Text>
          <TextInput
            style={styles.input}
            value={description}
            onChangeText={setDescription}
            editable={!uploading}
            placeholder={t('drive.upload.descPlaceholder')}
            placeholderTextColor={colors.textSecondary}
          />

          <Text style={styles.sectionHeader}>
            {t('drive.upload.queueTitle', { count: queue.length })}
          </Text>

          {queue.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="cloud-upload-outline" size={32} color={colors.textSecondary} />
              <Text style={styles.emptyText}>{t('drive.upload.emptyQueue')}</Text>
            </View>
          ) : (
            queue.map((f) => (
              <View key={f.key} style={styles.fileRow}>
                <Ionicons name="document-attach-outline" size={20} color={colors.primary} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.fileName} numberOfLines={1}>
                    {f.name}
                  </Text>
                  {f.size > 0 && <Text style={styles.fileSize}>{formatBytes(f.size)}</Text>}
                </View>
                {!uploading && (
                  <TouchableOpacity onPress={() => removeFromQueue(f.key)} hitSlop={8}>
                    <Ionicons name="close-circle" size={20} color="#ef4444" />
                  </TouchableOpacity>
                )}
              </View>
            ))
          )}

          {uploading && (
            <View style={styles.progressCard}>
              <Text style={styles.progressText}>
                {t('drive.upload.uploadingProgress', {
                  current: progressInfo.current,
                  total: progressInfo.total,
                  pct: progressInfo.pct,
                })}
              </Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${progressInfo.pct}%` }]} />
              </View>
            </View>
          )}
        </KeyboardAwareScrollView>

        <View style={styles.footer}>
          <TouchableOpacity
            style={[styles.uploadBtn, (queue.length === 0 || uploading) && { opacity: 0.5 }]}
            onPress={handleUploadAll}
            disabled={queue.length === 0 || uploading}
          >
            {uploading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="cloud-upload-outline" size={19} color="#fff" />
                <Text style={styles.uploadBtnText}>
                  {t('drive.upload.uploadBtn', { count: queue.length })}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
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
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 13,
      backgroundColor: colors.card,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
    },
    topTitle: { flex: 1, fontSize: 16, fontWeight: '800', color: colors.textPrimary, marginRight: 10 },
    scrollContent: { padding: 16, paddingBottom: 32 },
    pickersCol: { gap: 10, marginBottom: 14 },
    pickerBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: colors.card,
      borderRadius: 14,
      padding: 12,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
    },
    pickerIconBox: {
      width: 40,
      height: 40,
      borderRadius: 11,
      justifyContent: 'center',
      alignItems: 'center',
    },
    pickerBtnText: { flex: 1, fontSize: 14, fontWeight: '800', color: colors.textPrimary },
    limitHint: { fontSize: 11.5, color: colors.textSecondary, textAlign: 'center', marginTop: 2 },
    label: { fontSize: 12.5, fontWeight: '700', color: colors.textPrimary, marginBottom: 5 },
    input: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#cbd5e1',
      borderRadius: 11,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: colors.textPrimary,
      marginBottom: 14,
    },
    sectionHeader: {
      fontSize: 12.5,
      fontWeight: '800',
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      marginBottom: 8,
    },
    emptyBox: {
      backgroundColor: colors.card,
      borderRadius: 14,
      padding: 22,
      alignItems: 'center',
      gap: 8,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#cbd5e1',
    },
    emptyText: { fontSize: 12.5, color: colors.textSecondary, textAlign: 'center', lineHeight: 18 },
    fileRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.card,
      borderRadius: 12,
      padding: 11,
      marginBottom: 8,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
    },
    fileName: { fontSize: 13.5, fontWeight: '700', color: colors.textPrimary },
    fileSize: { fontSize: 11.5, color: colors.textSecondary, marginTop: 1 },
    progressCard: {
      marginTop: 12,
      backgroundColor: colors.card,
      borderRadius: 12,
      padding: 12,
      gap: 8,
    },
    progressText: { fontSize: 12.5, fontWeight: '700', color: colors.primary },
    progressTrack: {
      height: 6,
      borderRadius: 3,
      backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
      overflow: 'hidden',
    },
    progressFill: { height: '100%', backgroundColor: colors.primary },
    footer: {
      padding: 16,
      backgroundColor: colors.card,
      borderTopWidth: 1,
      borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
    },
    uploadBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.primary,
      borderRadius: 14,
      paddingVertical: 14,
    },
    uploadBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  });
