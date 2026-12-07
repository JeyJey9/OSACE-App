import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Image,
  ScrollView, ActivityIndicator, Alert, Platform, Linking,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useAuth } from '../../Auth/AuthContext';
import api from '../../../services/api';
import Toast from 'react-native-toast-message';
import { format } from 'date-fns';
import { useTranslation } from '../../../i18n/LanguageContext';
import { MAX_UI_FONT_SCALE } from '../../../utils/responsive';

export default function StudentVerificationScreen({ navigation }) {
  const { colors, isDark } = useThemeColor();
  const { t, dateLocale } = useTranslation();
  const { reloadUser } = useAuth();
  const insets = useSafeAreaInsets();
  const [selectedImage, setSelectedImage] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [rejectionInfo, setRejectionInfo] = useState(null);
  const BLUE = isDark ? '#4A90E2' : '#1566B9';

  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await api.get('/api/verification/my-status');
        if (res.data.status === 'unverified' && res.data.rejection_reason) {
          setRejectionInfo({
            reason: res.data.rejection_reason,
            reviewer: res.data.rejected_by,
            reviewerAvatar: res.data.reviewer_avatar_url,
            reviewedAt: res.data.reviewed_at,
          });
        }
      } catch (err) {
        console.error('[Verification] Failed to fetch status:', err);
      }
    };
    fetchStatus();
  }, []);

  const pick = async (source) => {
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert(
          t('profile.verification.permTitle'),
          t('profile.verification.cameraPermBody'),
          [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('profile.verification.openSettings'), onPress: () => Linking.openSettings().catch(() => {}) },
          ]
        );
        return;
      }
    } else {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert(
          t('profile.verification.permTitle'),
          t('profile.verification.galleryPermBody'),
          [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('profile.verification.openSettings'), onPress: () => Linking.openSettings().catch(() => {}) },
          ]
        );
        return;
      }
    }
    const result = source === 'camera'
      ? await ImagePicker.launchCameraAsync({ quality: 0.85, allowsEditing: true })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, allowsEditing: true });
    if (!result.canceled && result.assets?.length > 0) setSelectedImage(result.assets[0]);
  };

  const showOptions = () => Alert.alert(t('profile.verification.addPhotoTitle'), t('profile.verification.chooseSource'), [
    { text: t('profile.verification.takePhoto'), onPress: () => pick('camera') },
    { text: t('profile.verification.chooseGallery'), onPress: () => pick('gallery') },
    { text: t('common.cancel'), style: 'cancel' },
  ]);

  const handleSubmit = async () => {
    if (!selectedImage || !confirmed) return;
    setLoading(true);
    try {
      const uri = selectedImage.uri;
      const filename = selectedImage.fileName || uri.split('/').pop() || 'student-id.jpg';
      const match = /\.(\w+)$/.exec(filename);
      const rawExt = match ? match[1].toLowerCase() : 'jpg';
      const normalizedExt = rawExt === 'jpg' ? 'jpeg' : rawExt;
      const type = selectedImage.mimeType || `image/${normalizedExt}`;
      const formData = new FormData();
      formData.append('student_id_image', {
        uri,
        name: filename.includes('.') ? filename : `${filename}.${rawExt}`,
        type,
      });
      await api.post('/api/verification/submit', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 30000,
      });
      await reloadUser();
      Toast.show({ type: 'success', text1: t('profile.verification.sentTitle'), text2: t('profile.verification.sentBody'), visibilityTime: 4000 });
      navigation.goBack();
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || t('profile.verification.submitError'));
    } finally {
      setLoading(false);
    }
  };

  const s = createStyles(colors, isDark, insets, BLUE);
  const canSubmit = !!selectedImage && confirmed && !loading;

  return (
    <View style={s.container}>
      <View style={s.blobTR} /><View style={s.blobBL} />
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={s.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </TouchableOpacity>

        <View style={s.heroSection}>
          <View style={[s.heroIconBox, { backgroundColor: BLUE + '18', borderColor: BLUE + '35' }]}>
            <Ionicons name="shield-checkmark" size={40} color={BLUE} />
          </View>
          <Text style={s.heroTitle} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>{t('profile.verification.heroTitle')}</Text>
          <Text style={s.heroSubtitle}>{t('profile.verification.heroSubtitle')}</Text>
        </View>

        {rejectionInfo?.reason && (
          <View style={s.rejectCard}>
            <View style={s.rejectCardHeader}>
              <View style={s.rejectBadge}>
                <Ionicons name="alert-circle" size={16} color="#E53E3E" />
                <Text style={s.rejectBadgeText}>{t('profile.verification.rejectedBadge')}</Text>
              </View>
              {rejectionInfo.reviewedAt ? (
                <Text style={s.rejectDateText}>
                  {format(new Date(typeof rejectionInfo.reviewedAt === 'string' ? rejectionInfo.reviewedAt.replace(' ', 'T') : rejectionInfo.reviewedAt), 'dd MMM, HH:mm', { locale: dateLocale })}
                </Text>
              ) : null}
            </View>

            <View style={s.rejectReasonBox}>
              <Text style={s.rejectReasonLabel}>{t('profile.verification.rejectionReasonLabel')}</Text>
              <Text style={s.rejectReasonValue}>{rejectionInfo.reason}</Text>
            </View>

            {rejectionInfo.reviewer ? (
              <View style={s.reviewerFooter}>
                {rejectionInfo.reviewerAvatar ? (
                  <Image
                    source={{ uri: `${api.defaults.baseURL}${rejectionInfo.reviewerAvatar}` }}
                    style={s.reviewerAvatar}
                  />
                ) : (
                  <View style={s.reviewerAvatarPlaceholder}>
                    <Text style={s.reviewerAvatarInitial}>
                      {rejectionInfo.reviewer.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}
                <Text style={s.reviewerFootnote}>
                  {t('profile.verification.rejectedBy')}{' '}
                  <Text style={s.reviewerHandle}>@{rejectionInfo.reviewer}</Text>
                </Text>
              </View>
            ) : null}
          </View>
        )}

        <View style={[s.infoStrip, { backgroundColor: BLUE + '12', borderColor: BLUE + '30' }]}>
          <Ionicons name="information-circle-outline" size={18} color={BLUE} />
          <Text style={[s.infoText, { color: BLUE }]}>{t('profile.verification.manualReviewInfo')}</Text>
        </View>

        <View style={s.card}>
          <Text style={s.sectionLabel}>{t('profile.verification.photoSectionLabel')}</Text>
          {selectedImage ? (
            <View>
              <Image source={{ uri: selectedImage.uri }} style={s.previewImage} resizeMode="cover" />
              <TouchableOpacity style={[s.changeBtn, { borderColor: BLUE }]} onPress={showOptions}>
                <Ionicons name="camera-outline" size={16} color={BLUE} />
                <Text style={[s.changeBtnText, { color: BLUE }]}>{t('profile.verification.changePhoto')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={s.pickerArea} onPress={showOptions} activeOpacity={0.7}>
              <View style={[s.pickerIcon, { backgroundColor: BLUE + '15' }]}>
                <Ionicons name="camera" size={36} color={BLUE} />
              </View>
              <Text style={s.pickerTitle}>{t('profile.verification.pickerTitle')}</Text>
              <Text style={s.pickerSub}>{t('profile.verification.pickerSub')}</Text>
              <View style={[s.pickerBadge, { backgroundColor: BLUE }]}>
                <Text style={s.pickerBadgeText}>{t('profile.verification.pickerBadge')}</Text>
              </View>
            </TouchableOpacity>
          )}
          {[
            t('profile.verification.tip1'),
            t('profile.verification.tip2'),
            t('profile.verification.tip3'),
          ].map((tip, i) => (
            <View key={i} style={s.tipRow}>
              <Ionicons name="checkmark-circle" size={15} color="#27ae60" />
              <Text style={s.tipText}>{tip}</Text>
            </View>
          ))}
        </View>

        {/* GDPR Disclaimer */}
        <View style={s.gdprBanner}>
          <Ionicons name="shield-checkmark" size={20} color="#f39c12" />
          <Text style={s.gdprText}>
            {t('profile.verification.gdprPrefix')}
            <Text style={{ fontWeight: '800' }}>{t('profile.verification.gdprBold')}</Text>
            {t('profile.verification.gdprSuffix')}
          </Text>
        </View>

        <TouchableOpacity
          style={[s.checkRow, confirmed && { borderColor: BLUE, backgroundColor: BLUE + '12' }]}
          onPress={() => setConfirmed(!confirmed)} activeOpacity={0.8}
        >
          <View style={[s.checkbox, confirmed && { backgroundColor: BLUE, borderColor: BLUE }]}>
            {confirmed && <Ionicons name="checkmark" size={14} color="white" />}
          </View>
          <Text style={s.checkText}>
            {t('profile.verification.confirmPrefix')}
            <Text style={{ fontWeight: '800', color: colors.textPrimary }}>{t('profile.verification.confirmBold')}</Text>
            {t('profile.verification.confirmSuffix')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[s.submitBtn, { backgroundColor: BLUE, shadowColor: BLUE }, !canSubmit && { opacity: 0.45, shadowOpacity: 0 }]}
          onPress={handleSubmit} disabled={!canSubmit}
        >
          {loading ? <ActivityIndicator color="white" /> : (
            <>
              <Ionicons name="cloud-upload-outline" size={20} color="white" />
              <Text style={s.submitText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>{t('profile.verification.submitBtn')}</Text>
            </>
          )}
        </TouchableOpacity>
        <Text style={s.footer}>{t('profile.verification.footerNote')}</Text>
      </ScrollView>
    </View>
  );
}

const createStyles = (colors, isDark, insets, BLUE) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, paddingTop: insets.top },
  blobTR: { position: 'absolute', top: -70, right: -70, width: 220, height: 220, borderRadius: 110, backgroundColor: BLUE + (isDark ? '15' : '0D') },
  blobBL: { position: 'absolute', bottom: -50, left: -50, width: 180, height: 180, borderRadius: 90, backgroundColor: BLUE + (isDark ? '10' : '08') },
  scroll: { paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom + 24, 50) },
  backBtn: { marginTop: 12, marginBottom: 10, width: 40, height: 40, borderRadius: 20, backgroundColor: colors.card, justifyContent: 'center', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 4, elevation: 3 },
  heroSection: { alignItems: 'center', marginBottom: 20, marginTop: 4 },
  heroIconBox: { width: 84, height: 84, borderRadius: 28, justifyContent: 'center', alignItems: 'center', borderWidth: 2, marginBottom: 16 },
  heroTitle: { fontSize: 26, fontWeight: '900', color: colors.textPrimary, letterSpacing: -0.5, marginBottom: 8 },
  heroSubtitle: { fontSize: 14, color: colors.textSecondary, textAlign: 'center', lineHeight: 21, paddingHorizontal: 10 },
  infoStrip: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 12, borderWidth: 1, padding: 12, marginBottom: 20, gap: 10 },
  infoText: { fontSize: 13, flex: 1, lineHeight: 19, fontWeight: '500' },
  rejectCard: {
    backgroundColor: isDark ? 'rgba(231, 76, 60, 0.12)' : '#FFF5F5',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: isDark ? 'rgba(231, 76, 60, 0.35)' : '#FED7D7',
    padding: 16,
    marginBottom: 20,
    shadowColor: '#E53E3E',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: isDark ? 0.2 : 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  rejectCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  rejectBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: isDark ? 'rgba(231, 76, 60, 0.22)' : '#FED7D7',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  rejectBadgeText: {
    color: isDark ? '#FC8181' : '#C53030',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  rejectDateText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  rejectReasonBox: {
    backgroundColor: isDark ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.7)',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
    borderLeftWidth: 3,
    borderLeftColor: '#E53E3E',
  },
  rejectReasonLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: isDark ? '#FC8181' : '#E53E3E',
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  rejectReasonValue: {
    fontSize: 14,
    color: colors.textPrimary,
    fontWeight: '600',
    lineHeight: 20,
  },
  reviewerFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 2,
  },
  reviewerAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: isDark ? '#FC8181' : '#E53E3E',
  },
  reviewerAvatarPlaceholder: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: isDark ? 'rgba(231, 76, 60, 0.3)' : '#FED7D7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewerAvatarInitial: {
    fontSize: 11,
    fontWeight: '800',
    color: isDark ? '#FC8181' : '#C53030',
  },
  reviewerFootnote: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  reviewerHandle: {
    fontWeight: '800',
    color: colors.textPrimary,
  },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 20, marginBottom: 16, borderWidth: isDark ? 1 : 0, borderColor: 'rgba(255,255,255,0.07)', shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: isDark ? 0.25 : 0.07, shadowRadius: 16, elevation: 5 },
  sectionLabel: { fontSize: 10, fontWeight: '800', color: colors.textSecondary, letterSpacing: 1.5, marginBottom: 14 },
  pickerArea: { borderWidth: 2, borderStyle: 'dashed', borderColor: isDark ? 'rgba(255,255,255,0.15)' : '#D5DCE6', borderRadius: 16, padding: 28, alignItems: 'center', marginBottom: 16 },
  pickerIcon: { width: 72, height: 72, borderRadius: 36, justifyContent: 'center', alignItems: 'center', marginBottom: 14 },
  pickerTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginBottom: 6 },
  pickerSub: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginBottom: 14, lineHeight: 19 },
  pickerBadge: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 20 },
  pickerBadgeText: { color: 'white', fontWeight: '700', fontSize: 13 },
  previewImage: { width: '100%', height: 220, borderRadius: 14, marginBottom: 12 },
  changeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1.5, borderRadius: 10, paddingVertical: 10, marginBottom: 16 },
  changeBtnText: { fontWeight: '700', fontSize: 14 },
  tipRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 8 },
  tipText: { fontSize: 13, color: colors.textSecondary, flex: 1, lineHeight: 18 },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 16, backgroundColor: colors.card, borderRadius: 16, borderWidth: 1.5, borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0', marginBottom: 20 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: isDark ? 'rgba(255,255,255,0.25)' : '#C5CDD6', justifyContent: 'center', alignItems: 'center', marginTop: 1, flexShrink: 0 },
  checkText: { flex: 1, fontSize: 13.5, color: colors.textSecondary, lineHeight: 21 },
  gdprBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: isDark ? 'rgba(243,156,18,0.12)' : '#FEF9E7', borderRadius: 14, padding: 16, marginBottom: 20, borderWidth: 1, borderColor: 'rgba(243,156,18,0.3)' },
  gdprText: { flex: 1, fontSize: 13, color: isDark ? '#f0c070' : '#7D5C00', lineHeight: 20 },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 56, borderRadius: 16, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 6, marginBottom: 16 },
  submitText: { color: 'white', fontSize: 16, fontWeight: '800' },
  footer: { textAlign: 'center', fontSize: 12, color: colors.textSecondary, lineHeight: 18 },
});
