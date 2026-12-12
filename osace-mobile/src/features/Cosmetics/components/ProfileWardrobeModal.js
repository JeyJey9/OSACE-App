// src/features/Cosmetics/components/ProfileWardrobeModal.js
import React, { useState, useEffect, useMemo, useCallback, useRef, startTransition } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { useResponsiveLayout, MAX_UI_FONT_SCALE } from '../../../utils/responsive';
import { useAuth } from '../../Auth/AuthContext';
import ProfileHeader from '../../Profile/components/ProfileHeader';
import FramedAvatar from './FramedAvatar';
import ProfileTitlePill from './ProfileTitlePill';
import BadgeShowcaseCard from './BadgeShowcaseCard';
import { getRarityMeta, resolveAssetUrl, resolveThemePalette } from '../cosmeticPresets';

const OSACE_MINI_LOGO = require('../../../assets/osace.png');

const SLOTS = [
  { key: 'profile_background', icon: 'image-outline', labelKey: 'merch.cosmetics.wardrobe.tabBackgrounds' },
  { key: 'avatar_frame', icon: 'aperture-outline', labelKey: 'merch.cosmetics.wardrobe.tabFrames' },
  { key: 'profile_effect', icon: 'snow-outline', labelKey: 'merch.cosmetics.wardrobe.tabEffects' },
  { key: 'profile_title', icon: 'pricetag-outline', labelKey: 'merch.cosmetics.wardrobe.tabTitles' },
  { key: 'profile_theme', icon: 'color-palette-outline', labelKey: 'merch.cosmetics.wardrobe.tabThemes' },
  { key: 'showcase', icon: 'ribbon-outline', labelKey: 'merch.cosmetics.wardrobe.tabShowcase' },
];

// Ultra-lightweight native thumbnail swatches for 50×50 background rows (0 heavy 100-node SVGs on tab switch!)
const BG_THUMB_META = {
  osace_dvd: { bg: '#070D1D', border: '#38BDF866', accent: '#38BDF8', useOsaceLogo: true },
  pcb_kicad: { bg: '#051C15', border: '#10B98170', accent: '#F59E0B', icon: 'hardware-chip-outline' },
  devboard_gpio: { bg: '#071122', border: '#22D3EE66', accent: '#22D3EE', icon: 'pulse-outline' },
  emerald_circuit: { bg: '#041410', border: '#34D39966', accent: '#34D399', icon: 'git-network-outline' },
  sakura_moon: { bg: '#26103C', border: '#F472B677', accent: '#FBCFE8', icon: 'moon-outline' },
  blueprint_grid: { bg: '#071429', border: '#38BDF866', accent: '#38BDF8', icon: 'compass-outline' },
  slate_dots: { bg: '#0F172A', border: '#64748B66', accent: '#94A3B8', icon: 'apps-outline' },
  osace_midnight: { bg: '#0A1E3D', border: '#38BDF855', accent: '#60A5FA', icon: 'shield-outline' },
};

const WardrobeBgThumb = React.memo(({ item, thumbDim }) => {
  const sceneType = item?.style_config?.sceneType;
  const meta = sceneType ? BG_THUMB_META[sceneType] : null;
  const rasterUrl = !sceneType && item?.asset_url ? resolveAssetUrl(item.asset_url) : null;

  if (rasterUrl) {
    return (
      <View style={{ width: thumbDim, height: thumbDim, borderRadius: 12, overflow: 'hidden', backgroundColor: '#060913' }}>
        <Image source={{ uri: rasterUrl }} style={{ width: thumbDim, height: thumbDim }} resizeMode="cover" />
      </View>
    );
  }

  const bg = meta?.bg || '#0B1325';
  const border = meta?.border || 'rgba(56, 189, 248, 0.35)';
  const accent = meta?.accent || '#38BDF8';

  return (
    <View
      style={{
        width: thumbDim,
        height: thumbDim,
        borderRadius: 12,
        backgroundColor: bg,
        borderWidth: 1.2,
        borderColor: border,
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
      }}
    >
      {meta?.useOsaceLogo ? (
        <Image
          source={OSACE_MINI_LOGO}
          style={{ width: Math.round(thumbDim * 0.62), height: Math.round(thumbDim * 0.62) }}
          resizeMode="contain"
        />
      ) : (
        <Ionicons name={meta?.icon || 'image-outline'} size={22} color={accent} />
      )}
    </View>
  );
});

const WardrobeItemRow = React.memo(
  ({
    item,
    isSelected,
    isSavingThis,
    disabled,
    isEn,
    t,
    colors,
    styles,
    thumbDim,
    frameThumbDim,
    quadSwatchDim,
    onPressItem,
  }) => {
    const rarity = getRarityMeta(item.rarity);
    const label = isEn ? item.name_en || item.name : item.name;
    const themePal = item.type === 'profile_theme' ? resolveThemePalette(item) : null;

    return (
      <TouchableOpacity
        onPress={() => onPressItem(item.type, item.key)}
        disabled={disabled}
        style={[styles.itemRow, isSelected && styles.itemRowActive]}
        activeOpacity={0.82}
      >
        {/* Ultra-fast visual thumb matching slot type */}
        {item.type === 'profile_background' ? (
          <WardrobeBgThumb item={item} thumbDim={thumbDim} />
        ) : item.type === 'avatar_frame' ? (
          <View style={[styles.thumbBox, { width: thumbDim, height: thumbDim }]}>
            <FramedAvatar
              size={frameThumbDim}
              borderRadius={Math.round(frameThumbDim * 0.31)}
              frame={item}
              animated={false}
            />
          </View>
        ) : item.type === 'profile_theme' && themePal ? (
          <View
            style={[
              styles.thumbBox,
              {
                width: thumbDim,
                height: thumbDim,
                backgroundColor: themePal.canvas || '#0F172A',
                borderWidth: 1.5,
                borderColor: themePal.border,
                padding: 5,
                gap: 3,
                justifyContent: 'center',
              },
            ]}
          >
            <View style={{ flexDirection: 'row', gap: 3 }}>
              <View style={{ width: quadSwatchDim, height: quadSwatchDim, borderRadius: 4, backgroundColor: themePal.primary }} />
              <View style={{ width: quadSwatchDim, height: quadSwatchDim, borderRadius: 4, backgroundColor: themePal.secondary }} />
            </View>
            <View style={{ flexDirection: 'row', gap: 3 }}>
              <View style={{ width: quadSwatchDim, height: quadSwatchDim, borderRadius: 4, backgroundColor: themePal.card || '#1E293B' }} />
              <View style={{ width: quadSwatchDim, height: quadSwatchDim, borderRadius: 4, backgroundColor: themePal.accent }} />
            </View>
          </View>
        ) : item.type === 'profile_effect' ? (
          <View
            style={[
              styles.thumbBox,
              {
                width: thumbDim,
                height: thumbDim,
                backgroundColor: '#0F172A',
                borderWidth: 1,
                borderColor: (item.style_config?.colors?.[0] || '#38BDF8') + '66',
              },
            ]}
          >
            <Ionicons
              name="aperture-outline"
              size={20}
              color={item.style_config?.colors?.[0] || '#38BDF8'}
            />
          </View>
        ) : (
          <View style={[styles.thumbBox, { width: thumbDim, height: thumbDim }]}>
            <Ionicons name="pricetag-outline" size={20} color={rarity.color} />
          </View>
        )}

        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Text
              style={styles.itemName}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {label}
            </Text>
            <View style={[styles.rarityMini, { backgroundColor: rarity.bg }]}>
              <Text
                style={[styles.rarityMiniText, { color: rarity.color }]}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {t(rarity.labelKey)}
              </Text>
            </View>
          </View>
          {item.type === 'profile_title' ? (
            <View style={{ alignItems: 'flex-start', marginTop: 4 }}>
              <ProfileTitlePill title={item} size="xs" animated={false} />
            </View>
          ) : !!item.description && (
            <Text style={styles.itemDesc} numberOfLines={1}>
              {isEn ? item.description_en || item.description : item.description}
            </Text>
          )}
        </View>

        {isSavingThis ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : isSelected ? (
          <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
        ) : (
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        )}
      </TouchableOpacity>
    );
  }
);

export default function ProfileWardrobeModal({
  visible,
  onClose,
  onOpenShop,
  onEquippedChange,
  shopEnabled = true,
}) {
  const { colors, isDark } = useThemeColor();
  const { t, language } = useTranslation();
  const { isSmallPhone, isTablet, horizontalPadding } = useResponsiveLayout();
  const { user, updateUser } = useAuth();
  const isEn = language === 'en';
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const thumbDim = isSmallPhone ? 44 : 50;
  const frameThumbDim = isSmallPhone ? 30 : 34;
  const quadSwatchDim = isSmallPhone ? 13 : 16;

  // activeSlot highlights the tab immediately; displayedSlot switches list smoothly in a transition
  const [activeSlot, setActiveSlot] = useState('profile_background');
  const [displayedSlot, setDisplayedSlot] = useState('profile_background');
  const [loading, setLoading] = useState(true);
  const [inventory, setInventory] = useState([]);
  const [equipped, setEquipped] = useState(null);
  const [earnedBadges, setEarnedBadges] = useState([]);
  const [savingKey, setSavingKey] = useState(null);

  // Batch global AuthContext/ProfileScreen sync until modal closes -> ZERO background re-renders while browsing!
  const pendingEquippedRef = useRef(null);

  const flushPendingEquipped = useCallback(() => {
    const pending = pendingEquippedRef.current;
    if (pending) {
      pendingEquippedRef.current = null;
      updateUser(pending);
      onEquippedChange?.(pending);
    }
  }, [updateUser, onEquippedChange]);

  const handleClose = useCallback(() => {
    flushPendingEquipped();
    onClose?.();
  }, [flushPendingEquipped, onClose]);

  const handleOpenShop = useCallback(() => {
    flushPendingEquipped();
    onClose?.();
    onOpenShop?.();
  }, [flushPendingEquipped, onClose, onOpenShop]);

  useEffect(() => {
    return () => {
      flushPendingEquipped();
    };
  }, [flushPendingEquipped]);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/cosmetics/inventory');
      setInventory(Array.isArray(res.data?.items) ? res.data.items : []);
      setEquipped(res.data?.equipped || null);
      setEarnedBadges(Array.isArray(res.data?.earned_badges) ? res.data.earned_badges : []);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (visible) {
      pendingEquippedRef.current = null;
      loadInventory();
    }
  }, [visible, loadInventory]);

  const handleSelectSlot = useCallback((slotKey) => {
    Haptics.selectionAsync().catch(() => {});
    setActiveSlot(slotKey);
    startTransition(() => {
      setDisplayedSlot(slotKey);
    });
  }, []);

  const handleEquip = useCallback(
    async (type, key) => {
      setSavingKey(key ?? '__default__');
      try {
        const res = await api.put('/api/cosmetics/equip', { type, key });
        const nextEquipped = res.data?.equipped;
        if (nextEquipped) {
          setEquipped(nextEquipped);
          pendingEquippedRef.current = nextEquipped;
        }
        Haptics.selectionAsync().catch(() => {});
        Toast.show({
          type: 'success',
          text1: t('common.saved'),
          text2: key ? t('merch.cosmetics.wardrobe.equipSuccess') : t('merch.cosmetics.wardrobe.resetSuccess'),
        });
      } catch (err) {
        Alert.alert(t('common.error'), err.response?.data?.error || t('merch.cosmetics.shop.errorEquip'));
      } finally {
        setSavingKey(null);
      }
    },
    [t]
  );

  const previewUser = useMemo(() => {
    if (!equipped) return user;
    return { ...(user || {}), ...equipped };
  }, [user, equipped]);

  // Pre-group inventory by slot once per fetch
  const itemsBySlot = useMemo(() => {
    const map = {};
    for (const it of inventory) {
      if (!map[it.type]) map[it.type] = [];
      map[it.type].push(it);
    }
    return map;
  }, [inventory]);

  const slotItems = itemsBySlot[displayedSlot] || [];
  const activeKeyForSlot = equipped ? equipped[`${displayedSlot}_key`] || null : null;

  const roleText = useMemo(
    () =>
      user?.role === 'admin'
        ? t('profile.roles.admin')
        : user?.role === 'coordonator'
          ? t('profile.roles.coordonator')
          : t('profile.roles.default'),
    [user?.role, t]
  );

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={handleClose}>
      <SafeAreaView style={styles.container} edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']}>
        {/* Header */}
        <View style={styles.topBar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.topBarTitle}>{t('merch.cosmetics.wardrobe.modalTitle')}</Text>
            <Text style={styles.topBarSub}>{t('merch.cosmetics.wardrobe.modalSub')}</Text>
          </View>
          <TouchableOpacity onPress={handleClose} style={styles.closeBtn} hitSlop={10}>
            <Ionicons name="close" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        {/* Live Profile Header Preview */}
        <View style={styles.livePreviewWrap}>
          <ProfileHeader user={previewUser} roleText={roleText} compactPreview />
        </View>

        {/* Slot Tabs */}
        <View style={styles.tabsRowWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsScroll}>
            {SLOTS.map((slot) => {
              const selected = activeSlot === slot.key;
              return (
                <TouchableOpacity
                  key={slot.key}
                  onPress={() => handleSelectSlot(slot.key)}
                  style={[styles.slotTab, selected && styles.slotTabActive]}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={slot.icon}
                    size={15}
                    color={selected ? '#fff' : colors.textSecondary}
                  />
                  <Text
                    style={[styles.slotTabText, selected && styles.slotTabTextActive]}
                    maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                  >
                    {t(slot.labelKey)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : displayedSlot === 'showcase' ? (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <BadgeShowcaseCard
              showcaseBadges={equipped?.showcase_badges || []}
              allBadges={earnedBadges}
              isOwnProfile
              profileTheme={equipped?.profile_theme || null}
              onSaved={(data) => {
                const nextEq = {
                  ...(equipped || {}),
                  pinned_badge_ids: data.pinned_badge_ids,
                  showcase_badges: data.showcase_badges,
                };
                setEquipped(nextEq);
                pendingEquippedRef.current = nextEq;
              }}
            />
          </ScrollView>
        ) : (
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              { paddingHorizontal: horizontalPadding },
              isTablet && { maxWidth: 680, width: '100%', alignSelf: 'center' },
            ]}
            showsVerticalScrollIndicator={false}
          >
            {/* Default (Unequip) tile */}
            <TouchableOpacity
              onPress={() => handleEquip(displayedSlot, null)}
              disabled={savingKey !== null}
              style={[
                styles.itemRow,
                !activeKeyForSlot && styles.itemRowActive,
              ]}
              activeOpacity={0.8}
            >
              <View style={styles.defaultIconBox}>
                {savingKey === '__default__' ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Ionicons
                    name="ban-outline"
                    size={22}
                    color={!activeKeyForSlot ? colors.primary : colors.textSecondary}
                  />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName}>{t('merch.cosmetics.wardrobe.defaultOption')}</Text>
              </View>
              {!activeKeyForSlot && (
                <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
              )}
            </TouchableOpacity>

            {slotItems.length === 0 ? (
              <View style={styles.emptySlotBox}>
                <Ionicons name="color-palette-outline" size={32} color={colors.primary} />
                <Text style={styles.emptySlotTitle}>{t('merch.cosmetics.wardrobe.emptySlotTitle')}</Text>
                <Text style={styles.emptySlotSub}>{t('merch.cosmetics.wardrobe.emptySlotSub')}</Text>
                {shopEnabled && typeof onOpenShop === 'function' && (
                  <TouchableOpacity
                    style={styles.goShopBtn}
                    onPress={handleOpenShop}
                  >
                    <Ionicons name="storefront-outline" size={16} color="#fff" />
                    <Text style={styles.goShopBtnText}>{t('merch.cosmetics.wardrobe.openShopBtn')}</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              slotItems.map((item) => (
                <WardrobeItemRow
                  key={item.key}
                  item={item}
                  isSelected={activeKeyForSlot === item.key}
                  isSavingThis={savingKey === item.key}
                  disabled={savingKey !== null}
                  isEn={isEn}
                  t={t}
                  colors={colors}
                  styles={styles}
                  thumbDim={thumbDim}
                  frameThumbDim={frameThumbDim}
                  quadSwatchDim={quadSwatchDim}
                  onPressItem={handleEquip}
                />
              ))
            )}

            {shopEnabled && slotItems.length > 0 && typeof onOpenShop === 'function' && (
              <TouchableOpacity
                style={styles.footerShopLink}
                onPress={handleOpenShop}
                activeOpacity={0.8}
              >
                <Ionicons name="storefront-outline" size={16} color={colors.primary} />
                <Text style={styles.footerShopLinkText}>
                  {t('merch.cosmetics.wardrobe.getMoreBtn')}
                </Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        )}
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
    topBarTitle: { fontSize: 17, fontWeight: '900', color: colors.textPrimary },
    topBarSub: { fontSize: 12, color: colors.textSecondary, marginTop: 1 },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9',
      justifyContent: 'center',
      alignItems: 'center',
    },
    livePreviewWrap: {
      borderBottomWidth: 1,
      borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
    },
    tabsRowWrap: {
      backgroundColor: colors.card,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
    },
    tabsScroll: { paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
    slotTab: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 16,
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
    },
    slotTabActive: { backgroundColor: colors.primary },
    slotTabText: { fontSize: 12.5, fontWeight: '700', color: colors.textSecondary },
    slotTabTextActive: { color: '#fff' },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    scrollContent: { padding: 16, gap: 10, paddingBottom: 34 },
    itemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 11,
      borderRadius: 16,
      backgroundColor: colors.card,
      borderWidth: 1.5,
      borderColor: isDark ? 'rgba(255,255,255,0.07)' : '#E2E8F0',
    },
    itemRowActive: {
      borderColor: colors.primary,
      backgroundColor: isDark ? 'rgba(2,132,199,0.12)' : '#F0F9FF',
    },
    defaultIconBox: {
      width: 50,
      height: 50,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
      justifyContent: 'center',
      alignItems: 'center',
    },
    thumbBox: {
      width: 50,
      height: 50,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#F8FAFC',
      justifyContent: 'center',
      alignItems: 'center',
      overflow: 'hidden',
    },
    itemName: { fontSize: 14.5, fontWeight: '800', color: colors.textPrimary },
    itemDesc: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
    rarityMini: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
    rarityMiniText: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
    emptySlotBox: {
      backgroundColor: colors.card,
      borderRadius: 18,
      padding: 22,
      alignItems: 'center',
      gap: 8,
      marginTop: 6,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.07)' : '#E2E8F0',
    },
    emptySlotTitle: { fontSize: 15, fontWeight: '800', color: colors.textPrimary, textAlign: 'center' },
    emptySlotSub: { fontSize: 12.5, color: colors.textSecondary, textAlign: 'center', lineHeight: 18 },
    goShopBtn: {
      marginTop: 6,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 12,
    },
    goShopBtnText: { color: '#fff', fontSize: 13.5, fontWeight: '800' },
    footerShopLink: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 12,
      marginTop: 4,
    },
    footerShopLinkText: { color: colors.primary, fontSize: 13.5, fontWeight: '800' },
  });
