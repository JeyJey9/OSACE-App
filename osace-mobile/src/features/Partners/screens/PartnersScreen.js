import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Linking,
  Platform,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useAuth } from '../../Auth/AuthContext';
import { useTranslation } from '../../../i18n/LanguageContext';
import { useResponsiveLayout, MAX_UI_FONT_SCALE } from '../../../utils/responsive';
import KeyboardAwareView from '../../../components/layout/KeyboardAwareView';
import api from '../../../services/api';

const CATEGORY_ORDER = ['sponsor', 'partner', 'media'];
const LOGO_BG_OPTIONS = ['light', 'dark', 'auto'];

function resolveLogoUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  const base = api.defaults.baseURL || '';
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
}

function extractDisplayDomain(url) {
  if (!url) return '';
  try {
    const trimmed = String(url).trim();
    if (!trimmed) return '';
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
      return '';
    }
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const match = candidate.match(/^https?:\/\/([^/?#]+)/i);
    if (!match || !match[1]) return '';
    const host = match[1].replace(/^www\./i, '').toLowerCase();
    return host.includes('.') ? host : '';
  } catch {
    return '';
  }
}

export default function PartnersScreen() {
  const { colors, isDark } = useThemeColor();
  const { user } = useAuth();
  const { t } = useTranslation();
  const {
    insets,
    isSmallPhone,
    isTablet,
    horizontalPadding,
  } = useResponsiveLayout();

  const ACCENT = colors.primary;
  const isAdmin = user?.role === 'admin';

  const CATEGORY_META = useMemo(
    () => ({
      sponsor: { color: '#f59e0b', icon: 'star-outline' },
      partner: { color: colors.primary, icon: 'business-outline' },
      media: { color: '#10b981', icon: 'videocam-outline' },
    }),
    [colors.primary]
  );

  const [partners, setPartners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [failedImages, setFailedImages] = useState({});

  // Admin modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [editingPartner, setEditingPartner] = useState(null);
  const [formName, setFormName] = useState('');
  const [formWebsite, setFormWebsite] = useState('');
  const [formCategory, setFormCategory] = useState('sponsor');
  const [formLogoBg, setFormLogoBg] = useState('light');
  const [formSortOrder, setFormSortOrder] = useState('');
  const [pickedLogo, setPickedLogo] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const styles = useMemo(
    () =>
      createStyles(colors, isDark, ACCENT, {
        insets,
        isSmallPhone,
        isTablet,
        horizontalPadding,
      }),
    [colors, isDark, ACCENT, insets, isSmallPhone, isTablet, horizontalPadding]
  );

  const fetchPartners = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      setErrorText('');
      try {
        const res = await api.get('/api/partners');
        const rows = Array.isArray(res?.data?.items) ? res.data.items : [];
        setPartners(rows);
      } catch (err) {
        setErrorText(err?.response?.data?.error || t('partners.loadError'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [t]
  );

  useFocusEffect(
    useCallback(() => {
      fetchPartners({ silent: partners.length > 0 });
    }, [fetchPartners, partners.length])
  );

  const handleRefresh = () => {
    setRefreshing(true);
    setFailedImages({});
    fetchPartners({ silent: true });
  };

  const activeCategories = useMemo(() => {
    const present = new Set(partners.map((p) => p.category || 'sponsor'));
    return CATEGORY_ORDER.filter((cat) => present.has(cat));
  }, [partners]);

  const showFilterChips = activeCategories.length > 1;

  const groupedSections = useMemo(() => {
    const filtered =
      selectedCategory === 'all'
        ? partners
        : partners.filter((p) => (p.category || 'sponsor') === selectedCategory);

    if (selectedCategory !== 'all') {
      if (filtered.length === 0) return [];
      return [{ key: selectedCategory, items: filtered }];
    }

    return CATEGORY_ORDER.map((cat) => ({
      key: cat,
      items: filtered.filter((p) => (p.category || 'sponsor') === cat),
    })).filter((sec) => sec.items.length > 0);
  }, [partners, selectedCategory]);

  const openWebsite = async (url) => {
    if (!url) return;
    try {
      Haptics.selectionAsync();
    } catch {}
    try {
      await Linking.openURL(url);
    } catch {
      Toast.show({
        type: 'error',
        text1: t('partners.openLinkError'),
      });
    }
  };

  // --- Admin CRUD ---
  const openAddModal = () => {
    try {
      Haptics.selectionAsync();
    } catch {}
    setEditingPartner(null);
    setFormName('');
    setFormWebsite('');
    setFormCategory(selectedCategory !== 'all' ? selectedCategory : 'sponsor');
    setFormLogoBg('light');
    setFormSortOrder('');
    setPickedLogo(null);
    setModalVisible(true);
  };

  const openEditModal = (partner) => {
    if (!isAdmin) return;
    try {
      Haptics.selectionAsync();
    } catch {}
    setEditingPartner(partner);
    setFormName(partner.name || '');
    setFormWebsite(partner.website_url || '');
    setFormCategory(CATEGORY_ORDER.includes(partner.category) ? partner.category : 'sponsor');
    setFormLogoBg(LOGO_BG_OPTIONS.includes(partner.logo_bg) ? partner.logo_bg : 'light');
    setFormSortOrder(
      partner.sort_order !== null && partner.sort_order !== undefined
        ? String(partner.sort_order)
        : ''
    );
    setPickedLogo(null);
    setModalVisible(true);
  };

  const handlePickLogo = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert(t('common.error'), t('partners.admin.permissionDenied'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: 'Setări', onPress: () => Linking.openSettings().catch(() => {}) },
        ]);
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.9,
      });

      if (!result.canceled && result.assets?.length > 0) {
        setPickedLogo(result.assets[0]);
      }
    } catch (err) {
      console.error('Eroare selectare logo partener:', err);
    }
  };

  const handleSave = async () => {
    if (saving || deleting) return;
    const trimmedName = formName.trim();
    if (trimmedName.length < 2) {
      Alert.alert(t('common.attention'), t('partners.admin.missingName'));
      return;
    }
    if (!editingPartner && !pickedLogo?.uri) {
      Alert.alert(t('common.attention'), t('partners.admin.missingLogo'));
      return;
    }

    setSaving(true);
    try {
      const formData = new FormData();
      formData.append('name', trimmedName);
      formData.append('website_url', formWebsite.trim());
      formData.append('category', formCategory);
      formData.append('logo_bg', formLogoBg);
      if (formSortOrder.trim() !== '') {
        formData.append('sort_order', formSortOrder.trim());
      }

      if (pickedLogo?.uri) {
        const localUri = pickedLogo.uri;
        const uriParts = localUri.split('.');
        const rawExt = (uriParts[uriParts.length - 1] || 'png').toLowerCase().split('?')[0];
        const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(rawExt) ? rawExt : 'png';
        const mimeType =
          pickedLogo.mimeType || `image/${safeExt === 'jpg' ? 'jpeg' : safeExt}`;

        formData.append('logo', {
          uri: localUri,
          name: pickedLogo.fileName || `partner-logo.${safeExt}`,
          type: mimeType,
        });
      }

      if (editingPartner) {
        await api.put(`/api/partners/${editingPartner.id}`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          timeout: 30000,
        });
        Toast.show({
          type: 'success',
          text1: t('partners.admin.updatedToast'),
          visibilityTime: 2000,
        });
      } else {
        await api.post('/api/partners', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          timeout: 30000,
        });
        Toast.show({
          type: 'success',
          text1: t('partners.admin.createdToast'),
          visibilityTime: 2000,
        });
      }

      setModalVisible(false);
      setFailedImages({});
      await fetchPartners({ silent: true });
    } catch (err) {
      Alert.alert(
        t('common.error'),
        err?.response?.data?.error || t('partners.admin.saveError')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!editingPartner || deleting || saving) return;
    Alert.alert(
      t('partners.admin.deleteConfirmTitle'),
      t('partners.admin.deleteConfirmBody', { name: editingPartner.name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('partners.admin.deleteBtn'),
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await api.delete(`/api/partners/${editingPartner.id}`);
              Toast.show({
                type: 'success',
                text1: t('partners.admin.deletedToast'),
                visibilityTime: 2000,
              });
              setModalVisible(false);
              await fetchPartners({ silent: true });
            } catch (err) {
              Alert.alert(
                t('common.error'),
                err?.response?.data?.error || t('partners.admin.deleteError')
              );
            } finally {
              setDeleting(false);
            }
          },
        },
      ]
    );
  };

  const getLogoTrayStyle = (logoBg) => {
    if (logoBg === 'dark') {
      return {
        backgroundColor: '#0f172a',
        borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.14)',
      };
    }
    if (logoBg === 'auto') {
      return {
        backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#eef2f6',
        borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
      };
    }
    // Default 'light' — soft off-white blends far better in Dark Mode than harsh #FFFFFF
    return {
      backgroundColor: '#f4f6fa',
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
    };
  };

  const previewImageUri =
    pickedLogo?.uri || (editingPartner ? resolveLogoUrl(editingPartner.logo_url) : '');

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={ACCENT}
            colors={[ACCENT]}
          />
        }
      >
        {/* Lightweight Editorial Subtitle (no duplicate boxed hero title) */}
        <Text style={styles.introSubtitle} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
          {t('partners.heroSubtitle')}
        </Text>

        {/* Smart Category Filter Chips (only shown when > 1 active category) */}
        {showFilterChips && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsScroll}
            style={styles.chipsWrapper}
          >
            {[
              { key: 'all', label: t('partners.allCategories') },
              ...activeCategories.map((cat) => ({
                key: cat,
                label: t(`partners.chipLabels.${cat}`),
              })),
            ].map((opt) => {
              const active = selectedCategory === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setSelectedCategory(opt.key)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[styles.chipText, active && styles.chipTextActive]}
                    numberOfLines={1}
                    maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* Horizontal Partner Rows grouped by category */}
        {groupedSections.length > 0 ? (
          groupedSections.map((section) => {
            const meta = CATEGORY_META[section.key] || CATEGORY_META.sponsor;
            return (
              <View key={section.key} style={styles.sectionBlock}>
                <View style={styles.sectionHeader}>
                  <View style={styles.sectionHeaderLeft}>
                    <View style={[styles.sectionDot, { backgroundColor: meta.color }]} />
                    <Text
                      style={styles.sectionTitle}
                      numberOfLines={1}
                      maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                    >
                      {t(`partners.sectionTitles.${section.key}`)}
                    </Text>
                  </View>
                  <View style={styles.sectionCountBadge}>
                    <Text
                      style={styles.sectionCountText}
                      maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                    >
                      {section.items.length}
                    </Text>
                  </View>
                </View>

                <View style={styles.rowsList}>
                  {section.items.map((item) => {
                    const hasLink = Boolean(item.website_url);
                    const displayDomain = hasLink ? extractDisplayDomain(item.website_url) : '';
                    const imgUri = resolveLogoUrl(item.logo_url);
                    const imgFailed = !imgUri || failedImages[item.id];

                    return (
                      <TouchableOpacity
                        key={item.id}
                        style={styles.partnerRowCard}
                        activeOpacity={hasLink || isAdmin ? 0.78 : 1}
                        onPress={() => {
                          if (hasLink) {
                            openWebsite(item.website_url);
                          } else if (isAdmin) {
                            openEditModal(item);
                          }
                        }}
                        onLongPress={() => isAdmin && openEditModal(item)}
                      >
                        {/* Left: Clean Inset Logo Plate (ZERO overlaid icons) */}
                        <View style={[styles.logoBox, getLogoTrayStyle(item.logo_bg)]}>
                          {imgFailed ? (
                            <Ionicons
                              name={meta.icon}
                              size={26}
                              color={item.logo_bg === 'dark' ? '#94a3b8' : '#64748b'}
                            />
                          ) : (
                            <Image
                              source={{ uri: imgUri }}
                              style={styles.logoImage}
                              resizeMode="contain"
                              onError={() =>
                                setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                              }
                            />
                          )}
                        </View>

                        {/* Center: Name + Domain */}
                        <View style={styles.rowTextWrap}>
                          <Text
                            style={styles.partnerName}
                            numberOfLines={2}
                            maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                          >
                            {item.name}
                          </Text>
                          {Boolean(displayDomain) && (
                            <View style={styles.domainRow}>
                              <Ionicons
                                name="globe-outline"
                                size={12.5}
                                color={colors.textSecondary}
                              />
                              <Text
                                style={styles.domainText}
                                numberOfLines={1}
                                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                              >
                                {displayDomain}
                              </Text>
                            </View>
                          )}
                        </View>

                        {/* Right: Clean Action Cluster */}
                        {(isAdmin || hasLink) && (
                          <View style={styles.rowActions}>
                            {isAdmin && (
                              <TouchableOpacity
                                style={styles.editCircleBtn}
                                onPress={() => openEditModal(item)}
                                hitSlop={8}
                                activeOpacity={0.75}
                                accessibilityLabel={t('partners.admin.editTitle')}
                              >
                                <Ionicons
                                  name="create-outline"
                                  size={16}
                                  color={colors.textSecondary}
                                />
                              </TouchableOpacity>
                            )}
                            {hasLink && (
                              <View style={styles.linkCircleBadge}>
                                <Ionicons name="open-outline" size={15} color={ACCENT} />
                              </View>
                            )}
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            );
          })
        ) : !loading ? (
          <View style={styles.emptyBox}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="business-outline" size={32} color={ACCENT} />
            </View>
            <Text style={styles.emptyTitle} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {errorText || t('partners.emptyTitle')}
            </Text>
            <Text style={styles.emptySub} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {isAdmin ? t('partners.emptyAdminSub') : t('partners.emptySub')}
            </Text>
            {isAdmin && (
              <TouchableOpacity
                style={styles.emptyAddBtn}
                onPress={openAddModal}
                activeOpacity={0.85}
              >
                <Ionicons name="add" size={18} color="#fff" />
                <Text
                  style={styles.emptyAddBtnText}
                  maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                >
                  {t('partners.addFirstBtn')}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ) : null}
      </ScrollView>

      {loading && partners.length === 0 && (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <ActivityIndicator size="large" color={ACCENT} />
        </View>
      )}

      {/* Admin Floating Action Button (+) */}
      {isAdmin && (
        <TouchableOpacity
          style={styles.fab}
          onPress={openAddModal}
          activeOpacity={0.88}
          accessibilityLabel={t('partners.admin.addTitle')}
        >
          <Ionicons name="add" size={28} color="#fff" />
        </TouchableOpacity>
      )}

      {/* Admin Add / Edit Partner Modal */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
        statusBarTranslucent={Platform.OS === 'android'}
        onRequestClose={() => !saving && !deleting && setModalVisible(false)}
      >
        <View
          style={[
            styles.modalContainer,
            { paddingTop: Platform.OS === 'ios' ? 14 : Math.max(insets.top, 12) + 8 },
          ]}
        >
          <View style={styles.modalTopBar}>
            <Text
              style={styles.modalTitle}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {editingPartner ? t('partners.admin.editTitle') : t('partners.admin.addTitle')}
            </Text>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => !saving && !deleting && setModalVisible(false)}
              hitSlop={10}
            >
              <Ionicons name="close" size={22} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <KeyboardAwareView style={{ flex: 1 }}>
            <ScrollView
              contentContainerStyle={styles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* Logo Picker + Live Preview */}
              <Text style={styles.fieldLabel} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                {t('partners.admin.logoLabel')}
              </Text>
              <TouchableOpacity
                style={[styles.logoPickerBox, getLogoTrayStyle(formLogoBg)]}
                onPress={handlePickLogo}
                activeOpacity={0.8}
              >
                {previewImageUri ? (
                  <Image
                    source={{ uri: previewImageUri }}
                    style={styles.logoPickerImage}
                    resizeMode="contain"
                  />
                ) : (
                  <View style={styles.logoPickerPlaceholder}>
                    <Ionicons
                      name="cloud-upload-outline"
                      size={30}
                      color={formLogoBg === 'dark' ? '#cbd5e1' : ACCENT}
                    />
                    <Text
                      style={[
                        styles.logoPickerPlaceholderText,
                        { color: formLogoBg === 'dark' ? '#e2e8f0' : '#0f172a' },
                      ]}
                      maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                    >
                      {t('partners.admin.pickLogoBtn')}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>

              <View style={styles.logoPickerActionsRow}>
                <Text style={styles.fieldHint} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                  {t('partners.admin.logoHint')}
                </Text>
                {Boolean(previewImageUri) && (
                  <TouchableOpacity onPress={handlePickLogo} hitSlop={6}>
                    <Text
                      style={styles.changeLogoLink}
                      maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                    >
                      {t('partners.admin.changeLogoBtn')}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Name */}
              <Text style={styles.fieldLabel} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                {t('partners.admin.nameLabel')}
              </Text>
              <TextInput
                style={styles.input}
                value={formName}
                onChangeText={setFormName}
                placeholder={t('partners.admin.namePlaceholder')}
                placeholderTextColor={colors.textSecondary}
                maxLength={120}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              />

              {/* Website Link */}
              <Text style={styles.fieldLabel} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                {t('partners.admin.websiteLabel')}
              </Text>
              <TextInput
                style={styles.input}
                value={formWebsite}
                onChangeText={setFormWebsite}
                placeholder={t('partners.admin.websitePlaceholder')}
                placeholderTextColor={colors.textSecondary}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                maxLength={500}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              />

              {/* Category */}
              <Text style={styles.fieldLabel} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                {t('partners.admin.categoryLabel')}
              </Text>
              <View style={styles.optionRow}>
                {CATEGORY_ORDER.map((cat) => {
                  const selected = formCategory === cat;
                  const meta = CATEGORY_META[cat];
                  return (
                    <TouchableOpacity
                      key={cat}
                      style={[
                        styles.optionPill,
                        selected && {
                          backgroundColor: meta.color + '20',
                          borderColor: meta.color,
                        },
                      ]}
                      onPress={() => setFormCategory(cat)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.optionPillText,
                          selected && { color: meta.color, fontWeight: '700' },
                        ]}
                        numberOfLines={1}
                        maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                      >
                        {t(`partners.categories.${cat}`)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Logo Background Tray */}
              <Text style={styles.fieldLabel} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                {t('partners.admin.logoBgLabel')}
              </Text>
              <View style={styles.optionRow}>
                {LOGO_BG_OPTIONS.map((bg) => {
                  const selected = formLogoBg === bg;
                  return (
                    <TouchableOpacity
                      key={bg}
                      style={[
                        styles.optionPill,
                        selected && {
                          backgroundColor: ACCENT + '20',
                          borderColor: ACCENT,
                        },
                      ]}
                      onPress={() => setFormLogoBg(bg)}
                      activeOpacity={0.8}
                    >
                      <View
                        style={[
                          styles.bgSwatch,
                          bg === 'light' && { backgroundColor: '#f4f6fa', borderColor: '#cbd5e1' },
                          bg === 'dark' && { backgroundColor: '#0f172a', borderColor: '#475569' },
                          bg === 'auto' && {
                            backgroundColor: isDark ? '#334155' : '#e2e8f0',
                            borderColor: colors.border,
                          },
                        ]}
                      />
                      <Text
                        style={[
                          styles.optionPillText,
                          selected && { color: ACCENT, fontWeight: '700' },
                        ]}
                        numberOfLines={1}
                        maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                      >
                        {t(`partners.admin.logoBgOptions.${bg}`)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Sort Order */}
              <Text style={styles.fieldLabel} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                {t('partners.admin.sortOrderLabel')}
              </Text>
              <TextInput
                style={styles.input}
                value={formSortOrder}
                onChangeText={setFormSortOrder}
                placeholder={t('partners.admin.sortOrderPlaceholder')}
                placeholderTextColor={colors.textSecondary}
                keyboardType="number-pad"
                maxLength={5}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              />

              {/* Delete Button (Edit mode only) */}
              {editingPartner && (
                <TouchableOpacity
                  style={[styles.deleteBtn, deleting && { opacity: 0.6 }]}
                  onPress={handleDelete}
                  disabled={deleting || saving}
                  activeOpacity={0.8}
                >
                  {deleting ? (
                    <ActivityIndicator size="small" color="#ef4444" />
                  ) : (
                    <>
                      <Ionicons name="trash-outline" size={18} color="#ef4444" />
                      <Text
                        style={styles.deleteBtnText}
                        maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                      >
                        {t('partners.admin.deleteBtn')}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              )}
            </ScrollView>
          </KeyboardAwareView>

          <View style={[styles.modalFooter, { paddingBottom: Math.max(insets.bottom, 14) }]}>
            <TouchableOpacity
              style={[styles.saveBtn, (saving || deleting) && { opacity: 0.65 }]}
              onPress={handleSave}
              disabled={saving || deleting}
              activeOpacity={0.85}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.saveBtnText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                  {editingPartner ? t('partners.admin.saveBtn') : t('partners.admin.createBtn')}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (
  colors,
  isDark,
  ACCENT,
  { insets, isSmallPhone, isTablet, horizontalPadding }
) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scrollContent: {
      paddingHorizontal: horizontalPadding,
      paddingTop: 10,
      paddingBottom: insets.bottom + 96,
      ...(isTablet ? { maxWidth: 760, width: '100%', alignSelf: 'center' } : {}),
    },
    introSubtitle: {
      fontSize: isSmallPhone ? 13 : 13.5,
      color: colors.textSecondary,
      lineHeight: 19,
      marginBottom: 16,
      paddingHorizontal: 2,
    },
    chipsWrapper: {
      marginBottom: 16,
    },
    chipsScroll: {
      gap: 8,
      paddingVertical: 2,
      paddingRight: 8,
    },
    chip: {
      paddingHorizontal: isSmallPhone ? 12 : 14,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
    },
    chipActive: {
      backgroundColor: ACCENT,
      borderColor: ACCENT,
    },
    chipText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.textSecondary,
      paddingRight: 2,
    },
    chipTextActive: {
      color: '#ffffff',
      fontWeight: '700',
    },
    sectionBlock: {
      marginBottom: 20,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
      paddingHorizontal: 2,
      gap: 8,
    },
    sectionHeaderLeft: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    sectionDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    sectionTitle: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.9,
      paddingRight: 2,
    },
    sectionCountBadge: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)',
    },
    sectionCountText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    rowsList: {
      gap: 10,
    },
    partnerRowCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: isSmallPhone ? 10 : 12,
      gap: isSmallPhone ? 12 : 14,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.06)',
      shadowColor: '#000',
      shadowOpacity: isDark ? 0.16 : 0.04,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 2,
    },
    logoBox: {
      width: isSmallPhone ? 92 : 108,
      height: isSmallPhone ? 58 : 66,
      borderRadius: 12,
      padding: 10,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      flexShrink: 0,
    },
    logoImage: {
      width: '100%',
      height: '100%',
    },
    rowTextWrap: {
      flex: 1,
      minWidth: 0,
      justifyContent: 'center',
      gap: 3,
    },
    partnerName: {
      fontSize: isSmallPhone ? 14.5 : 15.5,
      fontWeight: '700',
      color: colors.textPrimary,
      lineHeight: isSmallPhone ? 19 : 21,
      paddingRight: 2,
    },
    domainRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minWidth: 0,
    },
    domainText: {
      flexShrink: 1,
      fontSize: 12.5,
      fontWeight: '500',
      color: colors.textSecondary,
      paddingRight: 2,
    },
    rowActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flexShrink: 0,
    },
    editCircleBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.05)',
    },
    linkCircleBadge: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: ACCENT + '18',
    },
    emptyBox: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 56,
      paddingHorizontal: 24,
      gap: 8,
    },
    emptyIconWrap: {
      width: 64,
      height: 64,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: ACCENT + '18',
      marginBottom: 4,
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.textPrimary,
      textAlign: 'center',
    },
    emptySub: {
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 19,
    },
    emptyAddBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 12,
      paddingHorizontal: 18,
      paddingVertical: 11,
      borderRadius: 12,
      backgroundColor: ACCENT,
    },
    emptyAddBtnText: {
      color: '#fff',
      fontWeight: '700',
      fontSize: 14,
      paddingRight: 2,
    },
    loadingOverlay: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fab: {
      position: 'absolute',
      right: horizontalPadding,
      bottom: Math.max(insets.bottom, 16) + 12,
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: ACCENT,
      alignItems: 'center',
      justifyContent: 'center',
      elevation: 6,
      shadowColor: '#000',
      shadowOpacity: 0.28,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
    },
    modalContainer: {
      flex: 1,
      backgroundColor: colors.background,
    },
    modalTopBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      paddingHorizontal: horizontalPadding,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)',
    },
    modalTitle: {
      flex: 1,
      minWidth: 0,
      fontSize: isSmallPhone ? 16 : 17.5,
      fontWeight: '800',
      color: colors.textPrimary,
      paddingRight: 2,
    },
    modalCloseBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.card,
    },
    modalScrollContent: {
      paddingHorizontal: horizontalPadding,
      paddingTop: 16,
      paddingBottom: 28,
      ...(isTablet ? { maxWidth: 640, width: '100%', alignSelf: 'center' } : {}),
    },
    fieldLabel: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.textSecondary,
      marginBottom: 6,
      marginTop: 12,
    },
    logoPickerBox: {
      height: 128,
      borderRadius: 16,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 16,
    },
    logoPickerImage: {
      width: '100%',
      height: '100%',
    },
    logoPickerPlaceholder: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    logoPickerPlaceholderText: {
      fontSize: 13.5,
      fontWeight: '700',
    },
    logoPickerActionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 6,
    },
    fieldHint: {
      flex: 1,
      minWidth: 0,
      fontSize: 11.5,
      color: colors.textSecondary,
    },
    changeLogoLink: {
      fontSize: 12,
      fontWeight: '700',
      color: ACCENT,
      paddingRight: 2,
    },
    input: {
      backgroundColor: colors.card,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: Platform.OS === 'ios' ? 12 : 10,
      fontSize: 14.5,
      color: colors.textPrimary,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)',
    },
    optionRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    optionPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 10,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)',
    },
    optionPillText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.textPrimary,
      paddingRight: 2,
    },
    bgSwatch: {
      width: 14,
      height: 14,
      borderRadius: 4,
      borderWidth: 1,
    },
    deleteBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      marginTop: 22,
      paddingVertical: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: 'rgba(239,68,68,0.35)',
      backgroundColor: 'rgba(239,68,68,0.08)',
    },
    deleteBtnText: {
      color: '#ef4444',
      fontSize: 14,
      fontWeight: '700',
    },
    modalFooter: {
      paddingHorizontal: horizontalPadding,
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)',
      backgroundColor: colors.card,
    },
    saveBtn: {
      height: 48,
      borderRadius: 12,
      backgroundColor: ACCENT,
      alignItems: 'center',
      justifyContent: 'center',
    },
    saveBtnText: {
      color: '#fff',
      fontSize: 15,
      fontWeight: '800',
    },
  });
