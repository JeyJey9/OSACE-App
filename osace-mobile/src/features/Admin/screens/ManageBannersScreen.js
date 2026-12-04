import React, { useState, useEffect, useCallback, useLayoutEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Switch,
  ScrollView,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { useNavigation } from '@react-navigation/native';
import api from '../../../services/api';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import AnnouncementBanner from '../../../components/AnnouncementBanner';

const TARGETS = [
  { id: 'news_feed', labelKey: 'admin.banners.targets.news_feed', icon: 'newspaper-outline', variant: 'news' },
  { id: 'login', labelKey: 'admin.banners.targets.login', icon: 'log-in-outline', variant: 'login' },
];

export default function ManageBannersScreen() {
  const navigation = useNavigation();
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const [selectedTarget, setSelectedTarget] = useState('news_feed');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerLeft: () => (
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={{ paddingHorizontal: 8, paddingVertical: 4 }}
          activeOpacity={0.7}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityLabel={t('common.back')}
        >
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, colors.textPrimary, t]);

  // Stare locală pentru cele două bannere
  const [banners, setBanners] = useState({
    news_feed: { id: 'news_feed', title: 'Anunț', text: '', is_active: false },
    login: { id: 'login', title: 'Info Voluntari Noi', text: '', is_active: false },
  });

  const fetchBanners = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/api/admin/announcements');
      if (res && res.data && Array.isArray(res.data)) {
        const mapped = {};
        res.data.forEach((item) => {
          mapped[item.id] = {
            id: item.id,
            title: item.title || '',
            text: item.text || '',
            is_active: !!item.is_active,
            updated_at: item.updated_at,
          };
        });
        setBanners((prev) => ({ ...prev, ...mapped }));
      }
    } catch (err) {
      console.error('Eroare la preluarea bannerelor:', err);
      Alert.alert(t('common.error'), t('admin.banners.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchBanners();
  }, [fetchBanners]);

  const currentBanner = banners[selectedTarget] || {
    id: selectedTarget,
    title: '',
    text: '',
    is_active: false,
  };

  const handleToggleActive = (val) => {
    try {
      Haptics.selectionAsync();
    } catch {}
    setBanners((prev) => ({
      ...prev,
      [selectedTarget]: {
        ...prev[selectedTarget],
        is_active: val,
      },
    }));
  };

  const handleTextChange = (text) => {
    setBanners((prev) => ({
      ...prev,
      [selectedTarget]: {
        ...prev[selectedTarget],
        text,
      },
    }));
  };

  const handleTitleChange = (title) => {
    setBanners((prev) => ({
      ...prev,
      [selectedTarget]: {
        ...prev[selectedTarget],
        title,
      },
    }));
  };

  const handleSave = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}

    setSaving(true);
    try {
      const payload = {
        title: currentBanner.title,
        text: currentBanner.text,
        isActive: currentBanner.is_active,
      };

      const res = await api.put(`/api/admin/announcements/${selectedTarget}`, payload);

      Toast.show({
        type: 'success',
        text1: t('admin.banners.savedTitle'),
        text2: t('admin.banners.savedBody', {
          target: selectedTarget === 'news_feed' ? t('admin.banners.targets.newsShort') : t('admin.banners.targets.loginShort'),
        }),
        visibilityTime: 3000,
      });

      if (res.data?.announcement) {
        setBanners((prev) => ({
          ...prev,
          [selectedTarget]: {
            ...prev[selectedTarget],
            ...res.data.announcement,
          },
        }));
      }
    } catch (err) {
      console.error('Eroare la salvarea bannerului:', err);
      const errMsg = err.response?.data?.error || t('admin.banners.saveErrorFallback');
      Alert.alert(t('admin.banners.saveErrorTitle'), errMsg);
    } finally {
      setSaving(false);
    }
  };

  const styles = createStyles(colors, isDark);

  if (loading) {
    return (
      <ScreenContainer scrollable={false}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>{t('admin.banners.loading')}</Text>
        </View>
      </ScreenContainer>
    );
  }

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
        >
          {/* 1. Selector Tab Țintă */}
          <Text style={styles.sectionHeader}>{t('admin.banners.chooseHeader')}</Text>
          <View style={styles.tabsRow}>
            {TARGETS.map((target) => {
              const isSelected = selectedTarget === target.id;
              const hasActiveNotice = banners[target.id]?.is_active && banners[target.id]?.text?.trim()?.length > 0;

              return (
                <TouchableOpacity
                  key={target.id}
                  style={[styles.tabBtn, isSelected && styles.tabBtnActive]}
                  onPress={() => {
                    try {
                      Haptics.selectionAsync();
                    } catch {}
                    setSelectedTarget(target.id);
                  }}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={target.icon}
                    size={18}
                    color={isSelected ? '#ffffff' : colors.textSecondary}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={[styles.tabText, isSelected && styles.tabTextActive]}>
                    {t(target.labelKey)}
                  </Text>
                  {hasActiveNotice && (
                    <View style={styles.activeDot} />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>

          {/* 2. Card Comutator ON/OFF */}
          <View style={styles.card}>
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{t('admin.banners.displayStateTitle')}</Text>
                <Text style={styles.cardSubtitle}>
                  {currentBanner.is_active
                    ? t('admin.banners.visibleSubtitle')
                    : t('admin.banners.hiddenSubtitle')}
                </Text>
              </View>
              <Switch
                value={currentBanner.is_active}
                onValueChange={handleToggleActive}
                trackColor={{ false: isDark ? '#334155' : '#cbd5e1', true: '#10b981' }}
                thumbColor="#ffffff"
              />
            </View>

            <View style={styles.statusBadgeRow}>
              <View
                style={[
                  styles.statusBadge,
                  currentBanner.is_active ? styles.statusBadgeActive : styles.statusBadgeInactive,
                ]}
              >
                <Ionicons
                  name={currentBanner.is_active ? 'checkmark-circle' : 'eye-off'}
                  size={14}
                  color={currentBanner.is_active ? '#10b981' : isDark ? '#94a3b8' : '#64748b'}
                  style={{ marginRight: 4 }}
                />
                <Text
                  style={[
                    styles.statusBadgeText,
                    { color: currentBanner.is_active ? '#10b981' : isDark ? '#94a3b8' : '#64748b' },
                  ]}
                >
                  {currentBanner.is_active ? t('admin.banners.statusActive') : t('admin.banners.statusInactive')}
                </Text>
              </View>
            </View>
          </View>

          {/* 3. Previzualizare Live */}
          <Text style={styles.sectionHeader}>{t('admin.banners.livePreview')}</Text>
          <View style={styles.previewContainer}>
            {currentBanner.is_active && currentBanner.text?.trim()?.length > 0 ? (
              <AnnouncementBanner
                announcement={{
                  title: currentBanner.title,
                  text: currentBanner.text,
                  isActive: true,
                }}
                variant={selectedTarget === 'login' ? 'login' : 'news'}
              />
            ) : (
              <View style={styles.emptyPreviewBox}>
                <Ionicons name="eye-off-outline" size={28} color={colors.textSecondary} />
                <Text style={styles.emptyPreviewText}>
                  {!currentBanner.is_active
                    ? t('admin.banners.inactivePreviewHint')
                    : t('admin.banners.emptyPreviewHint')}
                </Text>
              </View>
            )}
          </View>

          {/* 4. Formular Editare Conținut */}
          <Text style={styles.sectionHeader}>{t('admin.banners.contentHeader')}</Text>
          <View style={styles.card}>
            {/* Titlu opțional */}
            <Text style={styles.inputLabel}>{t('admin.banners.titleLabel')}</Text>
            <TextInput
              style={styles.singleInput}
              value={currentBanner.title}
              onChangeText={handleTitleChange}
              placeholder={selectedTarget === 'login' ? t('admin.banners.titlePlaceholderLogin') : t('admin.banners.titlePlaceholderNews')}
              placeholderTextColor={colors.textSecondary + '70'}
              maxLength={40}
            />

            {/* Mesaj text */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
              <Text style={styles.inputLabel}>{t('admin.banners.messageLabel')}</Text>
              <Text style={styles.charCounter}>{currentBanner.text.length} / 300</Text>
            </View>
            <TextInput
              style={styles.multilineInput}
              value={currentBanner.text}
              onChangeText={handleTextChange}
              placeholder={t('admin.banners.messagePlaceholder')}
              placeholderTextColor={colors.textSecondary + '70'}
              multiline
              numberOfLines={4}
              maxLength={300}
              textAlignVertical="top"
            />
          </View>

          {/* 5. Buton Salvare */}
          <TouchableOpacity
            style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
            onPress={handleSave}
            disabled={saving}
            activeOpacity={0.8}
          >
            {saving ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <>
                <Ionicons name="cloud-upload-outline" size={20} color="#ffffff" style={{ marginRight: 8 }} />
                <Text style={styles.saveBtnText}>{t('admin.banners.saveBtn')}</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const createStyles = (colors, isDark) =>
  StyleSheet.create({
    centerContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
    },
    loadingText: {
      marginTop: 12,
      fontSize: 14,
      color: colors.textSecondary,
    },
    scrollContent: {
      padding: 16,
      paddingBottom: 40,
    },
    sectionHeader: {
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 1,
      color: colors.textSecondary,
      marginBottom: 8,
      marginTop: 8,
    },
    tabsRow: {
      flexDirection: 'row',
      gap: 10,
      marginBottom: 16,
    },
    tabBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.card : '#e2e8f0',
      paddingVertical: 12,
      paddingHorizontal: 8,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: 'transparent',
    },
    tabBtnActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
      shadowColor: colors.primary,
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.3,
      shadowRadius: 6,
      elevation: 4,
    },
    tabText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    tabTextActive: {
      color: '#ffffff',
    },
    activeDot: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
      backgroundColor: '#10b981',
      marginLeft: 6,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 16,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0.2 : 0.05,
      shadowRadius: 6,
      elevation: 2,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    cardTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 2,
    },
    cardSubtitle: {
      fontSize: 12,
      color: colors.textSecondary,
      lineHeight: 16,
      paddingRight: 10,
    },
    statusBadgeRow: {
      marginTop: 12,
      flexDirection: 'row',
    },
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 20,
      borderWidth: 1,
    },
    statusBadgeActive: {
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : 'rgba(16, 185, 129, 0.1)',
      borderColor: '#10b981',
    },
    statusBadgeInactive: {
      backgroundColor: isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(100, 116, 139, 0.08)',
      borderColor: isDark ? 'rgba(148, 163, 184, 0.3)' : 'rgba(100, 116, 139, 0.3)',
    },
    statusBadgeText: {
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.5,
    },
    previewContainer: {
      marginBottom: 16,
    },
    emptyPreviewBox: {
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.02)',
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.12)',
      borderRadius: 14,
      padding: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyPreviewText: {
      fontSize: 12,
      color: colors.textSecondary,
      textAlign: 'center',
      marginTop: 8,
      lineHeight: 17,
      maxWidth: 260,
    },
    inputLabel: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
      marginBottom: 6,
    },
    charCounter: {
      fontSize: 11,
      color: colors.textSecondary,
      marginBottom: 6,
    },
    singleInput: {
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.03)',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)',
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: colors.textPrimary,
      fontWeight: '600',
    },
    multilineInput: {
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.03)',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)',
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: colors.textPrimary,
      minHeight: 90,
      lineHeight: 20,
    },
    saveBtn: {
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 14,
      borderRadius: 14,
      marginTop: 4,
      shadowColor: colors.primary,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.3,
      shadowRadius: 8,
      elevation: 4,
    },
    saveBtnDisabled: {
      opacity: 0.6,
    },
    saveBtnText: {
      color: '#ffffff',
      fontSize: 15,
      fontWeight: '700',
    },
  });
