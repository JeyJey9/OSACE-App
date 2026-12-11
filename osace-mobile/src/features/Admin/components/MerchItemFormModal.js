import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Switch,
  Image,
  Alert,
  ActivityIndicator,
  ScrollView,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { KeyboardAwareScrollView } from '../../../components/layout/KeyboardAwareView';

const CATEGORIES = ['apparel', 'engraved', 'accessories', 'limited'];
const ENGRAVING_MODES = ['none', 'optional', 'required'];
const COLOR_PRESETS = [
  { label: 'Negru', hex: '#111827' },
  { label: 'Alb', hex: '#FFFFFF' },
  { label: 'Albastru OSACE', hex: '#0284C7' },
  { label: 'Bleumarin', hex: '#1E3A8A' },
  { label: 'Gri', hex: '#64748B' },
  { label: 'Roșu', hex: '#DC2626' },
  { label: 'Verde', hex: '#16A34A' },
];

const makeGroupId = (prefix) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

const isColorGroup = (group) =>
  Boolean(
    group?.id?.startsWith('color') ||
    /culoar|color|colour/i.test(group?.label || '')
  );

function resolveImageUrl(url) {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${api.defaults.baseURL}${url.startsWith('/') ? '' : '/'}${url}`;
}

export default function MerchItemFormModal({
  visible,
  item,
  badges = [],
  onClose,
  onSaved,
}) {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const isEdit = Boolean(item?.id);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('accessories');
  const [pointsCost, setPointsCost] = useState('100');
  const [badgeTag, setBadgeTag] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [images, setImages] = useState([]);
  const [sizeGuideUrl, setSizeGuideUrl] = useState(null);
  const [sizeGuideText, setSizeGuideText] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [optionGroups, setOptionGroups] = useState([]);
  const [newChoiceInputs, setNewChoiceInputs] = useState({});
  const [newChoiceColors, setNewChoiceColors] = useState({});

  const [engravingMode, setEngravingMode] = useState('none');
  const [engravingLabel, setEngravingLabel] = useState('');
  const [engravingPlaceholder, setEngravingPlaceholder] = useState('');
  const [engravingMaxLength, setEngravingMaxLength] = useState('20');
  const [engravingCharset, setEngravingCharset] = useState('laser_safe');
  const [engravingExtraPoints, setEngravingExtraPoints] = useState('0');

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [maxPerUserAcademicYear, setMaxPerUserAcademicYear] = useState('1');
  const [maxPerUserTotal, setMaxPerUserTotal] = useState('');
  const [maxPendingPerUser, setMaxPendingPerUser] = useState('1');
  const [minTotalHours, setMinTotalHours] = useState('');
  const [requiredBadgeId, setRequiredBadgeId] = useState(null);
  const [roleScope, setRoleScope] = useState('all'); // 'all' | 'staff' | 'admin'
  const [availableFrom, setAvailableFrom] = useState('');
  const [availableUntil, setAvailableUntil] = useState('');

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (item) {
      setTitle(item.title || '');
      setDescription(item.description || '');
      setCategory(item.category || 'accessories');
      setPointsCost(String(item.points_cost ?? 100));
      setBadgeTag(item.badge_tag || '');
      setIsActive(item.is_active !== false);
      const imgs = Array.isArray(item.images) && item.images.length > 0
        ? item.images
        : (item.image_url ? [item.image_url] : []);
      setImages(imgs);
      setSizeGuideUrl(item.size_guide_url || null);
      setSizeGuideText(item.size_guide_text || '');
      setOptionGroups(Array.isArray(item.option_groups) ? JSON.parse(JSON.stringify(item.option_groups)) : []);
      setEngravingMode(item.engraving_mode || 'none');
      setEngravingLabel(item.engraving_label || '');
      setEngravingPlaceholder(item.engraving_placeholder || '');
      setEngravingMaxLength(String(item.engraving_max_length ?? 20));
      setEngravingCharset(item.engraving_charset || 'laser_safe');
      setEngravingExtraPoints(String(item.engraving_extra_points ?? 0));
      setMaxPerUserAcademicYear(
        item.max_per_user_per_academic_year ? String(item.max_per_user_per_academic_year) : ''
      );
      setMaxPerUserTotal(item.max_per_user_total ? String(item.max_per_user_total) : '');
      setMaxPendingPerUser(item.max_pending_per_user ? String(item.max_pending_per_user) : '');
      setMinTotalHours(parseFloat(item.min_total_hours) > 0 ? String(item.min_total_hours) : '');
      setRequiredBadgeId(item.required_badge_id || null);
      if (Array.isArray(item.allowed_roles) && item.allowed_roles.length > 0) {
        if (item.allowed_roles.length === 1 && item.allowed_roles[0] === 'admin') {
          setRoleScope('admin');
        } else {
          setRoleScope('staff');
        }
      } else {
        setRoleScope('all');
      }
      setAvailableFrom(item.available_from ? String(item.available_from).slice(0, 10) : '');
      setAvailableUntil(item.available_until ? String(item.available_until).slice(0, 10) : '');
      setShowAdvanced(
        Boolean(
          item.max_per_user_total ||
          parseFloat(item.min_total_hours) > 0 ||
          item.required_badge_id ||
          (Array.isArray(item.allowed_roles) && item.allowed_roles.length > 0) ||
          item.available_from ||
          item.available_until
        )
      );
    } else {
      setTitle('');
      setDescription('');
      setCategory('accessories');
      setPointsCost('100');
      setBadgeTag('');
      setIsActive(true);
      setImages([]);
      setSizeGuideUrl(null);
      setSizeGuideText('');
      setOptionGroups([]);
      setEngravingMode('none');
      setEngravingLabel('');
      setEngravingPlaceholder('');
      setEngravingMaxLength('20');
      setEngravingCharset('laser_safe');
      setEngravingExtraPoints('0');
      setMaxPerUserAcademicYear('1');
      setMaxPerUserTotal('');
      setMaxPendingPerUser('1');
      setMinTotalHours('');
      setRequiredBadgeId(null);
      setRoleScope('all');
      setAvailableFrom('');
      setAvailableUntil('');
      setShowAdvanced(false);
    }
    setNewChoiceInputs({});
    setNewChoiceColors({});
  }, [visible, item?.id]);

  const pickAndUploadImage = async (target = 'gallery') => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert(t('common.error'), t('profile.galleryPermissionBody'));
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.85,
      });
      if (res.canceled || !res.assets?.length) return;

      const asset = res.assets[0];
      const uriParts = asset.uri.split('.');
      const rawExt = (uriParts[uriParts.length - 1] || 'jpg').toLowerCase().split('?')[0];
      const normExt = rawExt === 'jpg' ? 'jpeg' : rawExt;
      const formData = new FormData();
      formData.append('image', {
        uri: asset.uri,
        name: `merch-${Date.now()}.${rawExt}`,
        type: asset.mimeType || `image/${normExt}`,
      });

      setUploadingPhoto(true);
      const uploadRes = await api.post('/api/merch/admin/upload-image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60000,
      });
      const url = uploadRes?.data?.image_url;
      if (!url) throw new Error('Upload failed');

      if (target === 'sizeGuide') {
        setSizeGuideUrl(url);
      } else {
        setImages((prev) => (prev.length < 4 ? [...prev, url] : prev));
      }
      Haptics.selectionAsync().catch(() => {});
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const makeCoverPhoto = (idx) => {
    if (idx === 0) return;
    setImages((prev) => {
      const copy = [...prev];
      const [picked] = copy.splice(idx, 1);
      return [picked, ...copy];
    });
  };

  const removePhoto = (idx) => {
    setImages((prev) => prev.filter((_, i) => i !== idx));
  };

  // Presets pentru opțiuni
  const buildSizeGroup = () => ({
    id: makeGroupId('size'),
    label: 'Mărime',
    required: true,
    choices: ['XS', 'S', 'M', 'L', 'XL', 'XXL'].map((s) => ({ value: s, label: s })),
  });

  const buildColorGroup = () => ({
    id: makeGroupId('color'),
    label: 'Culoare',
    required: true,
    choices: [
      { value: 'Negru', label: 'Negru', color_hex: '#111827' },
      { value: 'Alb', label: 'Alb', color_hex: '#FFFFFF' },
      { value: 'Albastru OSACE', label: 'Albastru OSACE', color_hex: '#0284C7' },
    ],
  });

  const addPresetSizeGroup = () => {
    setOptionGroups((prev) => [...prev, buildSizeGroup()]);
  };

  const addPresetColorGroup = () => {
    setOptionGroups((prev) => [...prev, buildColorGroup()]);
  };

  const addPresetSizeAndColor = () => {
    setOptionGroups((prev) => [...prev, buildSizeGroup(), buildColorGroup()]);
  };

  const addCustomGroup = () => {
    setOptionGroups((prev) => [
      ...prev,
      {
        id: makeGroupId('custom'),
        label: 'Opțiune',
        required: true,
        choices: [{ value: 'Standard', label: 'Standard' }],
      },
    ]);
  };

  const updateGroup = (groupId, patch) => {
    setOptionGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, ...patch } : g))
    );
  };

  const removeGroup = (groupId) => {
    setOptionGroups((prev) => prev.filter((g) => g.id !== groupId));
  };

  const removeChoiceFromGroup = (groupId, choiceVal) => {
    setOptionGroups((prev) =>
      prev.map((g) =>
        g.id === groupId
          ? { ...g, choices: g.choices.filter((c) => c.value !== choiceVal) }
          : g
      )
    );
  };

  const addChoiceToGroup = (groupId) => {
    const raw = (newChoiceInputs[groupId] || '').trim();
    if (!raw) return;
    const hex = newChoiceColors[groupId] || null;
    setOptionGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        if (g.choices.some((c) => c.value.toLowerCase() === raw.toLowerCase())) return g;
        return {
          ...g,
          choices: [
            ...g.choices,
            { value: raw, label: raw, ...(hex ? { color_hex: hex } : {}) },
          ],
        };
      })
    );
    setNewChoiceInputs((prev) => ({ ...prev, [groupId]: '' }));
    setNewChoiceColors((prev) => ({ ...prev, [groupId]: null }));
  };

  const handleSave = async () => {
    const cleanTitle = title.trim();
    const costNum = parseInt(pointsCost, 10);
    if (cleanTitle.length < 2) {
      Alert.alert(t('common.error'), t('merch.admin.form.titleLabel'));
      return;
    }
    if (isNaN(costNum) || costNum < 1) {
      Alert.alert(t('common.error'), t('merch.admin.form.costLabel'));
      return;
    }

    const allowedRoles =
      roleScope === 'admin'
        ? ['admin']
        : roleScope === 'staff'
          ? ['admin', 'coordonator']
          : null;

    const payload = {
      title: cleanTitle,
      description: description.trim(),
      category,
      points_cost: costNum,
      badge_tag: badgeTag.trim() || null,
      is_active: isActive,
      images,
      image_url: images[0] || null,
      size_guide_url: sizeGuideUrl,
      size_guide_text: sizeGuideText.trim() || null,
      option_groups: optionGroups,
      engraving_mode: engravingMode,
      engraving_label: engravingLabel.trim() || null,
      engraving_placeholder: engravingPlaceholder.trim() || null,
      engraving_max_length: parseInt(engravingMaxLength, 10) || 20,
      engraving_charset: engravingCharset,
      engraving_extra_points: parseInt(engravingExtraPoints, 10) || 0,
      max_per_user_per_academic_year: maxPerUserAcademicYear.trim()
        ? parseInt(maxPerUserAcademicYear, 10)
        : null,
      max_per_user_total: maxPerUserTotal.trim() ? parseInt(maxPerUserTotal, 10) : null,
      max_pending_per_user: maxPendingPerUser.trim() ? parseInt(maxPendingPerUser, 10) : null,
      min_total_hours: minTotalHours.trim() ? parseFloat(minTotalHours) : 0,
      required_badge_id: requiredBadgeId || null,
      allowed_roles: allowedRoles,
      available_from: availableFrom.trim() || null,
      available_until: availableUntil.trim() || null,
      sort_order: item?.sort_order ?? 0,
    };

    setSaving(true);
    try {
      if (isEdit) {
        await api.put(`/api/merch/admin/items/${item.id}`, payload);
      } else {
        await api.post('/api/merch/admin/items', payload);
      }
      Toast.show({
        type: 'success',
        text1: t('common.saved'),
        text2: t('merch.admin.form.savedToast'),
      });
      onSaved?.();
      onClose?.();
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Text style={styles.topTitle} numberOfLines={1}>
            {isEdit ? t('merch.admin.form.editTitle') : t('merch.admin.form.createTitle')}
          </Text>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        <KeyboardAwareScrollView
          isModal
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
        >
          {/* Section 1: Basic Details */}
          <Text style={styles.sectionHeader}>{t('merch.admin.form.sectionBasic')}</Text>
          <View style={styles.card}>
            <Text style={styles.label}>{t('merch.admin.form.titleLabel')}</Text>
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              placeholder={t('merch.admin.form.titlePlaceholder')}
              placeholderTextColor={colors.textSecondary}
            />

            <Text style={styles.label}>{t('merch.admin.form.descLabel')}</Text>
            <TextInput
              style={[styles.input, { minHeight: 74, textAlignVertical: 'top' }]}
              value={description}
              onChangeText={setDescription}
              multiline
              placeholder={t('merch.admin.form.descPlaceholder')}
              placeholderTextColor={colors.textSecondary}
            />

            <Text style={styles.label}>{t('merch.admin.form.categoryLabel')}</Text>
            <View style={styles.wrapRow}>
              {CATEGORIES.map((cat) => {
                const selected = category === cat;
                return (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.pill, selected && styles.pillActive]}
                    onPress={() => setCategory(cat)}
                  >
                    <Text style={[styles.pillText, selected && styles.pillTextActive]}>
                      {t(`merch.categories.${cat}`)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.label}>{t('merch.admin.form.costLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={pointsCost}
                  onChangeText={setPointsCost}
                  keyboardType="number-pad"
                />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.label}>{t('merch.admin.form.tagLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={badgeTag}
                  onChangeText={setBadgeTag}
                  placeholder={t('merch.admin.form.tagPlaceholder')}
                  placeholderTextColor={colors.textSecondary}
                />
              </View>
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>{t('merch.admin.form.activeSwitch')}</Text>
              <Switch
                value={isActive}
                onValueChange={setIsActive}
                trackColor={{ true: colors.primary }}
              />
            </View>
          </View>

          {/* Section 2: Photos & Size Guide */}
          <Text style={styles.sectionHeader}>{t('merch.admin.form.sectionPhotos')}</Text>
          <View style={styles.card}>
            <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photosRow}>
              {images.map((imgUrl, idx) => (
                <View key={`${imgUrl}-${idx}`} style={styles.photoBox}>
                  <Image source={{ uri: resolveImageUrl(imgUrl) }} style={styles.photoImg} resizeMode="contain" />
                  {idx === 0 ? (
                    <View style={styles.coverPill}>
                      <Text style={styles.coverPillText}>{t('merch.admin.form.coverBadge')}</Text>
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={styles.makeCoverBtn}
                      onPress={() => makeCoverPhoto(idx)}
                    >
                      <Ionicons name="star-outline" size={13} color="#fff" />
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity style={styles.delPhotoBtn} onPress={() => removePhoto(idx)}>
                    <Ionicons name="close" size={14} color="#fff" />
                  </TouchableOpacity>
                </View>
              ))}
              {images.length < 4 && (
                <TouchableOpacity
                  style={styles.addPhotoBox}
                  onPress={() => pickAndUploadImage('gallery')}
                  disabled={uploadingPhoto}
                >
                  {uploadingPhoto ? (
                    <ActivityIndicator color={colors.primary} />
                  ) : (
                    <>
                      <Ionicons name="camera-outline" size={24} color={colors.primary} />
                      <Text style={styles.addPhotoText}>{t('merch.admin.form.addPhotoBtn')}</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}
            </ScrollView>

            <View style={styles.sizeGuideRow}>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => pickAndUploadImage('sizeGuide')}
                disabled={uploadingPhoto}
              >
                <Ionicons name="resize-outline" size={16} color={colors.primary} />
                <Text style={styles.secondaryBtnText}>
                  {t('merch.admin.form.sizeGuidePhotoBtn')}
                </Text>
              </TouchableOpacity>
              {!!sizeGuideUrl && (
                <TouchableOpacity onPress={() => setSizeGuideUrl(null)}>
                  <Text style={{ color: '#ef4444', fontWeight: '700', fontSize: 12.5 }}>
                    {t('merch.admin.form.sizeGuideRemoveBtn')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
            {!!sizeGuideUrl && (
              <Image
                source={{ uri: resolveImageUrl(sizeGuideUrl) }}
                style={{ width: '100%', height: 110, borderRadius: 10, marginTop: 8 }}
                resizeMode="contain"
              />
            )}

            <Text style={[styles.label, { marginTop: 10 }]}>
              {t('merch.admin.form.sizeGuideTextLabel')}
            </Text>
            <TextInput
              style={styles.input}
              value={sizeGuideText}
              onChangeText={setSizeGuideText}
              placeholder={t('merch.admin.form.sizeGuideTextPlaceholder')}
              placeholderTextColor={colors.textSecondary}
            />
          </View>

          {/* Section 3: Option Groups */}
          <Text style={styles.sectionHeader}>{t('merch.admin.form.sectionOptions')}</Text>
          <View style={styles.card}>
            <Text style={[styles.smallLabel, { marginBottom: 10 }]}>
              {t('merch.admin.form.optionsHint')}
            </Text>
            <View style={styles.wrapRow}>
              <TouchableOpacity style={styles.presetBtn} onPress={addPresetSizeAndColor}>
                <Text style={styles.presetBtnText}>{t('merch.admin.form.presetSizeColorBtn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.presetBtn} onPress={addPresetSizeGroup}>
                <Text style={styles.presetBtnText}>{t('merch.admin.form.presetSizeBtn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.presetBtn} onPress={addPresetColorGroup}>
                <Text style={styles.presetBtnText}>{t('merch.admin.form.presetColorBtn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.presetBtn} onPress={addCustomGroup}>
                <Text style={styles.presetBtnText}>{t('merch.admin.form.presetCustomBtn')}</Text>
              </TouchableOpacity>
            </View>

            {optionGroups.map((group) => {
              const showColors = isColorGroup(group);
              return (
              <View key={group.id} style={styles.groupCard}>
                <View style={styles.groupTopRow}>
                  <TextInput
                    style={[styles.input, { flex: 1, marginBottom: 0 }]}
                    value={group.label}
                    onChangeText={(val) => updateGroup(group.id, { label: val })}
                    placeholder={t('merch.admin.form.groupNamePlaceholder')}
                    placeholderTextColor={colors.textSecondary}
                  />
                  <TouchableOpacity
                    onPress={() => removeGroup(group.id)}
                    style={{ padding: 6 }}
                  >
                    <Ionicons name="trash-outline" size={20} color="#ef4444" />
                  </TouchableOpacity>
                </View>

                <View style={styles.switchRow}>
                  <Text style={styles.smallLabel}>{t('merch.admin.form.requiredSwitch')}</Text>
                  <Switch
                    value={group.required !== false}
                    onValueChange={(val) => updateGroup(group.id, { required: val })}
                    trackColor={{ true: colors.primary }}
                  />
                </View>

                <View style={styles.wrapRow}>
                  {(group.choices || []).map((choice) => (
                    <View key={choice.value} style={styles.choiceEditChip}>
                      {!!choice.color_hex && (
                        <View style={[styles.swatchDot, { backgroundColor: choice.color_hex }]} />
                      )}
                      <Text style={styles.choiceEditText}>{choice.label}</Text>
                      <TouchableOpacity onPress={() => removeChoiceFromGroup(group.id, choice.value)}>
                        <Ionicons name="close-circle" size={16} color={colors.textSecondary} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>

                {/* Color swatches quick picker (doar pe grupuri de culoare) */}
                {showColors && (
                <ScrollView
                  horizontal
                  nestedScrollEnabled
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 6, marginTop: 8 }}
                >
                  {COLOR_PRESETS.map((cp) => {
                    const activeHex = newChoiceColors[group.id] === cp.hex;
                    return (
                      <TouchableOpacity
                        key={cp.hex}
                        style={[
                          styles.miniSwatchBtn,
                          { backgroundColor: cp.hex },
                          activeHex && { borderColor: colors.primary, borderWidth: 2.5 },
                        ]}
                        onPress={() => {
                          setNewChoiceColors((p) => ({
                            ...p,
                            [group.id]: activeHex ? null : cp.hex,
                          }));
                          setNewChoiceInputs((p) => {
                            const current = (p[group.id] || '').trim();
                            const isPresetLabel = COLOR_PRESETS.some((preset) => preset.label === current);
                            if (!current || isPresetLabel) {
                              return { ...p, [group.id]: activeHex ? '' : cp.label };
                            }
                            return p;
                          });
                        }}
                      />
                    );
                  })}
                </ScrollView>
                )}

                <View style={styles.addChoiceRow}>
                  <TextInput
                    style={[styles.input, { flex: 1, marginBottom: 0 }]}
                    value={newChoiceInputs[group.id] || ''}
                    onChangeText={(txt) =>
                      setNewChoiceInputs((p) => ({ ...p, [group.id]: txt }))
                    }
                    placeholder={t('merch.admin.form.addChoicePlaceholder')}
                    placeholderTextColor={colors.textSecondary}
                  />
                  <TouchableOpacity
                    style={styles.addChoiceBtn}
                    onPress={() => addChoiceToGroup(group.id)}
                  >
                    <Text style={styles.addChoiceBtnText}>{t('merch.admin.form.addChoiceBtn')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
              );
            })}
          </View>

          {/* Section 4: Engraving */}
          <Text style={styles.sectionHeader}>{t('merch.admin.form.sectionEngraving')}</Text>
          <View style={styles.card}>
            <View style={styles.wrapRow}>
              {ENGRAVING_MODES.map((m) => {
                const selected = engravingMode === m;
                return (
                  <TouchableOpacity
                    key={m}
                    style={[styles.pill, selected && styles.pillActive]}
                    onPress={() => setEngravingMode(m)}
                  >
                    <Text style={[styles.pillText, selected && styles.pillTextActive]}>
                      {t(`merch.admin.form.engravingModes.${m}`)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {engravingMode !== 'none' && (
              <View style={{ marginTop: 10 }}>
                <Text style={styles.label}>{t('merch.admin.form.engravingLabelField')}</Text>
                <TextInput
                  style={styles.input}
                  value={engravingLabel}
                  onChangeText={setEngravingLabel}
                  placeholder={t('merch.admin.form.engravingLabelPlaceholder')}
                  placeholderTextColor={colors.textSecondary}
                />

                <Text style={styles.label}>{t('merch.admin.form.engravingHintField')}</Text>
                <TextInput
                  style={styles.input}
                  value={engravingPlaceholder}
                  onChangeText={setEngravingPlaceholder}
                  placeholder={t('merch.admin.form.engravingHintPlaceholder')}
                  placeholderTextColor={colors.textSecondary}
                />

                <View style={styles.row2}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.label}>{t('merch.admin.form.engravingMaxField')}</Text>
                    <TextInput
                      style={styles.input}
                      value={engravingMaxLength}
                      onChangeText={setEngravingMaxLength}
                      keyboardType="number-pad"
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.label}>{t('merch.admin.form.engravingExtraField')}</Text>
                    <TextInput
                      style={styles.input}
                      value={engravingExtraPoints}
                      onChangeText={setEngravingExtraPoints}
                      keyboardType="number-pad"
                    />
                  </View>
                </View>

                <Text style={styles.label}>{t('merch.admin.form.engravingCharsetLabel')}</Text>
                <View style={styles.wrapRow}>
                  {[
                    { key: 'laser_safe', label: t('merch.admin.form.charsetLaser') },
                    { key: 'uppercase_only', label: t('merch.admin.form.charsetUpper') },
                    { key: 'any', label: t('merch.admin.form.charsetAny') },
                  ].map((opt) => (
                    <TouchableOpacity
                      key={opt.key}
                      style={[styles.pill, engravingCharset === opt.key && styles.pillActive]}
                      onPress={() => setEngravingCharset(opt.key)}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          engravingCharset === opt.key && styles.pillTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
          </View>

          {/* Section 5: Advanced Limits & Drops */}
          <TouchableOpacity
            style={styles.advancedToggle}
            onPress={() => setShowAdvanced((p) => !p)}
          >
            <Text style={styles.sectionHeaderNoMargin}>{t('merch.admin.form.sectionAdvanced')}</Text>
            <Ionicons
              name={showAdvanced ? 'chevron-up' : 'chevron-down'}
              size={20}
              color={colors.textSecondary}
            />
          </TouchableOpacity>

          {showAdvanced && (
            <View style={styles.card}>
              <Text style={styles.label}>{t('merch.admin.form.maxAcademicYearLabel')}</Text>
              <TextInput
                style={styles.input}
                value={maxPerUserAcademicYear}
                onChangeText={setMaxPerUserAcademicYear}
                keyboardType="number-pad"
                placeholder="∞"
                placeholderTextColor={colors.textSecondary}
              />

              <Text style={styles.label}>{t('merch.admin.form.maxTotalLabel')}</Text>
              <TextInput
                style={styles.input}
                value={maxPerUserTotal}
                onChangeText={setMaxPerUserTotal}
                keyboardType="number-pad"
                placeholder="∞"
                placeholderTextColor={colors.textSecondary}
              />

              <View style={styles.row2}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.label}>{t('merch.admin.form.maxPendingLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    value={maxPendingPerUser}
                    onChangeText={setMaxPendingPerUser}
                    keyboardType="number-pad"
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.label}>{t('merch.admin.form.minHoursLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    value={minTotalHours}
                    onChangeText={setMinTotalHours}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={colors.textSecondary}
                  />
                </View>
              </View>

              <Text style={styles.label}>{t('merch.admin.form.rolesLabel')}</Text>
              <View style={styles.wrapRow}>
                {[
                  { key: 'all', label: t('merch.admin.form.rolesAll') },
                  { key: 'staff', label: t('merch.admin.form.rolesStaff') },
                  { key: 'admin', label: t('merch.admin.form.rolesAdmin') },
                ].map((r) => (
                  <TouchableOpacity
                    key={r.key}
                    style={[styles.pill, roleScope === r.key && styles.pillActive]}
                    onPress={() => setRoleScope(r.key)}
                  >
                    <Text style={[styles.pillText, roleScope === r.key && styles.pillTextActive]}>
                      {r.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.label, { marginTop: 10 }]}>
                {t('merch.admin.form.requiredBadgeLabel')}
              </Text>
              <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={styles.wrapRow}>
                <TouchableOpacity
                  style={[styles.pill, !requiredBadgeId && styles.pillActive]}
                  onPress={() => setRequiredBadgeId(null)}
                >
                  <Text style={[styles.pillText, !requiredBadgeId && styles.pillTextActive]}>
                    {t('merch.admin.form.noBadge')}
                  </Text>
                </TouchableOpacity>
                {badges.map((b) => {
                  const selected = requiredBadgeId === b.id;
                  return (
                    <TouchableOpacity
                      key={b.id}
                      style={[styles.pill, selected && styles.pillActive]}
                      onPress={() => setRequiredBadgeId(b.id)}
                    >
                      <Text style={[styles.pillText, selected && styles.pillTextActive]}>
                        {b.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <View style={[styles.row2, { marginTop: 10 }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.label}>{t('merch.admin.form.availFromLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    value={availableFrom}
                    onChangeText={setAvailableFrom}
                    placeholder="2026-12-01"
                    placeholderTextColor={colors.textSecondary}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.label}>{t('merch.admin.form.availUntilLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    value={availableUntil}
                    onChangeText={setAvailableUntil}
                    placeholder="2026-12-31"
                    placeholderTextColor={colors.textSecondary}
                  />
                </View>
              </View>
            </View>
          )}
        </KeyboardAwareScrollView>

        <View
          style={[
            styles.footer,
            Platform.OS === 'android' && { paddingBottom: Math.max(insets.bottom, 14) },
          ]}
        >
          <TouchableOpacity
            style={[styles.saveBtn, saving && { opacity: 0.6 }]}
            onPress={handleSave}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.saveBtnText}>{t('merch.admin.form.saveBtn')}</Text>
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
    topTitle: { flex: 1, fontSize: 16.5, fontWeight: '800', color: colors.textPrimary, marginRight: 10 },
    scrollContent: { padding: 16, paddingBottom: 32 },
    sectionHeader: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      marginTop: 14,
      marginBottom: 8,
    },
    sectionHeaderNoMargin: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
    },
    label: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 5,
    },
    smallLabel: { fontSize: 12.5, fontWeight: '600', color: colors.textSecondary },
    input: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#cbd5e1',
      borderRadius: 11,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: colors.textPrimary,
      marginBottom: 12,
    },
    row2: { flexDirection: 'row', gap: 10 },
    wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
    pill: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 10,
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
      borderWidth: 1,
      borderColor: 'transparent',
    },
    pillActive: {
      backgroundColor: isDark ? 'rgba(2,132,199,0.22)' : '#e0f2fe',
      borderColor: colors.primary,
    },
    pillText: { fontSize: 12.5, fontWeight: '700', color: colors.textSecondary },
    pillTextActive: { color: colors.primary },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 4,
    },
    switchLabel: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
    photosRow: { gap: 10, paddingVertical: 4 },
    photoBox: {
      width: 92,
      height: 92,
      borderRadius: 12,
      overflow: 'hidden',
      position: 'relative',
      backgroundColor: '#0f172a',
    },
    photoImg: { width: '100%', height: '100%' },
    coverPill: {
      position: 'absolute',
      bottom: 4,
      left: 4,
      backgroundColor: colors.primary,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 5,
    },
    coverPillText: { color: '#fff', fontSize: 9.5, fontWeight: '800' },
    makeCoverBtn: {
      position: 'absolute',
      bottom: 4,
      left: 4,
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: 'rgba(0,0,0,0.65)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    delPhotoBtn: {
      position: 'absolute',
      top: 4,
      right: 4,
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: 'rgba(239,68,68,0.9)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    addPhotoBox: {
      width: 92,
      height: 92,
      borderRadius: 12,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.primary,
      justifyContent: 'center',
      alignItems: 'center',
      gap: 4,
    },
    addPhotoText: { fontSize: 11, fontWeight: '700', color: colors.primary },
    sizeGuideRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 12,
    },
    secondaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: isDark ? 'rgba(2,132,199,0.16)' : '#e0f2fe',
    },
    secondaryBtnText: { fontSize: 12.5, fontWeight: '700', color: colors.primary },
    presetBtn: {
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 10,
      backgroundColor: isDark ? 'rgba(2,132,199,0.18)' : '#e0f2fe',
    },
    presetBtnText: { fontSize: 12.5, fontWeight: '800', color: colors.primary },
    groupCard: {
      marginTop: 10,
      padding: 12,
      borderRadius: 13,
      backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
      gap: 8,
    },
    groupTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    choiceEditChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 9,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#cbd5e1',
    },
    choiceEditText: { fontSize: 12.5, fontWeight: '700', color: colors.textPrimary },
    swatchDot: {
      width: 12,
      height: 12,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: 'rgba(128,128,128,0.4)',
    },
    miniSwatchBtn: {
      width: 24,
      height: 24,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: 'rgba(128,128,128,0.45)',
    },
    addChoiceRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 4 },
    addChoiceBtn: {
      backgroundColor: colors.primary,
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderRadius: 10,
    },
    addChoiceBtnText: { color: '#fff', fontSize: 12.5, fontWeight: '800' },
    advancedToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 16,
      marginBottom: 8,
    },
    footer: {
      padding: 16,
      backgroundColor: colors.card,
      borderTopWidth: 1,
      borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
    },
    saveBtn: {
      backgroundColor: colors.primary,
      borderRadius: 14,
      paddingVertical: 14,
      alignItems: 'center',
    },
    saveBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  });
