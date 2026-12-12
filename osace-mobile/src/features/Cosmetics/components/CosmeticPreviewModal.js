// src/features/Cosmetics/components/CosmeticPreviewModal.js
import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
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
import { getRarityMeta, resolveThemePalette } from '../cosmeticPresets';

export default function CosmeticPreviewModal({
  visible,
  item,
  wallet,
  previewMode = false,
  onClose,
  onSuccess,
}) {
  const { colors, isDark } = useThemeColor();
  const { t, language } = useTranslation();
  const { isSmallPhone, isCompact, isTablet, horizontalPadding } = useResponsiveLayout();
  const { user, updateUser } = useAuth();
  const isEn = language === 'en';
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const dualAvatarSize = isSmallPhone ? 42 : isCompact ? 48 : 54;

  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSubmitting(false);
  }, [visible, item?.key]);

  // Construiește user-ul pentru Live Preview (suprascrie DOAR slotul inspectat)
  const previewUser = useMemo(() => {
    const base = { ...(user || {}) };
    if (!item) return base;
    if (item.type === 'avatar_frame') {
      base.avatar_frame = item;
      base.avatar_frame_key = item.key;
    } else if (item.type === 'profile_background') {
      base.profile_background = item;
      base.profile_background_key = item.key;
      base.profile_background_url = item.asset_url || null;
      base.profile_background_name = item.name;
    } else if (item.type === 'profile_effect') {
      base.profile_effect = item;
      base.profile_effect_key = item.key;
    } else if (item.type === 'profile_title') {
      base.profile_title = item;
      base.profile_title_key = item.key;
    } else if (item.type === 'profile_theme') {
      base.profile_theme = item;
      base.profile_theme_key = item.key;
    }
    return base;
  }, [user, item]);

  if (!visible || !item) return null;

  const rarity = getRarityMeta(item.rarity);
  const titleText = isEn ? item.name_en || item.name : item.name;
  const descText = isEn ? item.description_en || item.description : item.description;
  const cost = parseInt(item.points_cost, 10) || 0;
  const availablePoints = wallet?.available_points ?? 0;
  const remainingPoints = availablePoints - cost;
  const hasEnoughPoints = remainingPoints >= 0;
  const isOwned = Boolean(item.owned);
  const isEquipped = Boolean(item.equipped);
  const isEligible = item.eligible !== false;
  const lockReason = !isEligible && item.reasons?.[0]
    ? isEn
      ? item.reasons[0].message_en
      : item.reasons[0].message_ro
    : null;

  const roleText =
    user?.role === 'admin'
      ? t('profile.roles.admin')
      : user?.role === 'coordonator'
        ? t('profile.roles.coordonator')
        : t('profile.roles.default');

  const handleUnlock = (autoEquip = true) => {
    if (previewMode || submitting) return;

    Alert.alert(
      t('merch.cosmetics.shop.confirmTitle'),
      t('merch.cosmetics.shop.confirmBody', { title: titleText, cost }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('merch.cosmetics.shop.confirmBtn'),
          onPress: async () => {
            setSubmitting(true);
            try {
              const res = await api.post(`/api/cosmetics/${encodeURIComponent(item.key)}/unlock`, {
                auto_equip: autoEquip,
              });
              if (res.data?.equipped) {
                updateUser(res.data.equipped);
              }
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              Toast.show({
                type: 'success',
                text1: t('common.saved'),
                text2: t('merch.cosmetics.shop.unlockedToast', { title: titleText }),
              });
              onSuccess?.(res.data);
              onClose?.();
            } catch (err) {
              Alert.alert(
                t('common.error'),
                err.response?.data?.error || t('merch.cosmetics.shop.errorUnlock')
              );
            } finally {
              setSubmitting(false);
            }
          },
        },
      ]
    );
  };

  const handleToggleEquip = async () => {
    if (previewMode || submitting) return;
    setSubmitting(true);
    try {
      const nextKey = isEquipped ? null : item.key;
      const res = await api.put('/api/cosmetics/equip', {
        type: item.type,
        key: nextKey,
      });
      if (res.data?.equipped) {
        updateUser(res.data.equipped);
      }
      Haptics.selectionAsync().catch(() => {});
      Toast.show({
        type: 'success',
        text1: t('common.saved'),
        text2: isEquipped
          ? t('merch.cosmetics.shop.unequippedToast')
          : t('merch.cosmetics.shop.equippedToast', { title: titleText }),
      });
      onSuccess?.(res.data);
      onClose?.();
    } catch (err) {
      Alert.alert(
        t('common.error'),
        err.response?.data?.error || t('merch.cosmetics.shop.errorEquip')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']}>
        <View style={styles.topBar}>
          <Text style={styles.topBarTitle} numberOfLines={1}>
            {titleText}
          </Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={10}>
            <Ionicons name="close" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        {previewMode && (
          <View style={styles.previewNotice}>
            <Ionicons name="eye-outline" size={16} color="#0284c7" />
            <Text style={styles.previewNoticeText}>{t('merch.cosmetics.shop.previewModeNotice')}</Text>
          </View>
        )}

        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingHorizontal: horizontalPadding },
            isTablet && { maxWidth: 620, width: '100%', alignSelf: 'center' },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Live Steam-Style Preview Card */}
          <View style={styles.previewCard}>
            <View style={styles.previewHeaderBar}>
              <Text style={styles.previewHeaderText}>{t('merch.cosmetics.shop.previewTitle')}</Text>
            </View>
            <ProfileHeader
              user={previewUser}
              roleText={roleText}
              compactPreview
            />
            {item.type === 'avatar_frame' && (
              <View
                style={{
                  backgroundColor: '#070D1A',
                  borderTopWidth: 1,
                  borderTopColor: 'rgba(255,255,255,0.08)',
                  paddingVertical: isSmallPhone ? 10 : 12,
                  paddingHorizontal: isSmallPhone ? 8 : 14,
                  flexDirection: 'row',
                  justifyContent: 'space-around',
                  alignItems: 'center',
                }}
              >
                <View style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                  <FramedAvatar
                    uri={user?.avatar_url}
                    size={dualAvatarSize}
                    borderRadius={Math.round(dualAvatarSize * 0.31)}
                    frame={item}
                    showFrameBadge
                    animated={false}
                  />
                  <Text
                    style={{ color: '#94A3B8', fontSize: isSmallPhone ? 9.5 : 10.5, fontWeight: '700' }}
                    numberOfLines={1}
                    maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                  >
                    {isEn ? 'Profile (Squircle)' : 'Profil (Squircle)'}
                  </Text>
                </View>
                <View style={{ width: 1, height: 52, backgroundColor: 'rgba(255,255,255,0.08)' }} />
                <View style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                  <FramedAvatar
                    uri={user?.avatar_url}
                    size={dualAvatarSize}
                    borderRadius={Math.round(dualAvatarSize / 2)}
                    frame={item}
                    showFrameBadge
                    animated={false}
                  />
                  <Text
                    style={{ color: '#94A3B8', fontSize: isSmallPhone ? 9.5 : 10.5, fontWeight: '700' }}
                    numberOfLines={1}
                    maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                  >
                    {isEn ? 'Leaderboard (Circle)' : 'Clasament (Cerc)'}
                  </Text>
                </View>
              </View>
            )}
            {item.type === 'profile_theme' && (() => {
              const pal = resolveThemePalette(item);
              if (!pal) return null;
              return (
                <View style={{ backgroundColor: pal.canvas || '#0F172A', padding: 12, gap: 10 }}>
                  {/* Mini Profile Stats + Showcase Preview */}
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View
                      style={{
                        flex: 1,
                        borderRadius: 12,
                        paddingVertical: 10,
                        paddingHorizontal: 10,
                        backgroundColor: pal.primary,
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '900' }}>48.5</Text>
                      <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 8.5, fontWeight: '800', letterSpacing: 0.5 }}>
                        ORE VOLUNTARIAT
                      </Text>
                    </View>
                    <View
                      style={{
                        flex: 1,
                        borderRadius: 12,
                        paddingVertical: 10,
                        paddingHorizontal: 10,
                        backgroundColor: pal.card || '#1E293B',
                        borderWidth: 1,
                        borderColor: pal.border,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ color: pal.accent, fontSize: 15, fontWeight: '900' }}>#4</Text>
                      <Text style={{ color: pal.muted, fontSize: 8.5, fontWeight: '800', letterSpacing: 0.5 }}>
                        CLASAMENT
                      </Text>
                    </View>
                  </View>

                  {/* 4-Color Palette Swatch Strip */}
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      backgroundColor: pal.card || 'rgba(15,23,42,0.75)',
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: pal.border,
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {[pal.canvas, pal.card, pal.primary, pal.secondary, pal.accent]
                        .filter(Boolean)
                        .slice(0, 4)
                        .map((sw, idx) => (
                          <View
                            key={`${sw}-${idx}`}
                            style={{
                              width: 16,
                              height: 16,
                              borderRadius: 5,
                              backgroundColor: sw,
                              borderWidth: 1,
                              borderColor: 'rgba(255,255,255,0.28)',
                            }}
                          />
                        ))}
                    </View>
                    <Text
                      style={{ color: pal.nameColor, fontSize: 11, fontWeight: '800', marginLeft: 8, flexShrink: 1 }}
                      numberOfLines={1}
                    >
                      {pal.name}
                    </Text>
                  </View>
                </View>
              );
            })()}
          </View>

          {/* Meta badges */}
          <View style={styles.metaRow}>
            <View style={[styles.rarityPill, { backgroundColor: rarity.bg, borderColor: rarity.border }]}>
              <Text style={[styles.rarityText, { color: rarity.color }]}>
                {t(rarity.labelKey)}
              </Text>
            </View>
            <View style={styles.typePill}>
              <Text style={styles.typeText}>
                {t(`merch.cosmetics.types.${item.type}`)}
              </Text>
            </View>
            <View style={{ flex: 1 }} />
            <View style={styles.costPill}>
              <Ionicons name="diamond" size={13} color="#0284c7" />
              <Text style={styles.costPillText}>
                {cost} {t('merch.ptsUnit')}
              </Text>
            </View>
          </View>

          <Text style={styles.itemTitle}>{titleText}</Text>
          {!!descText && <Text style={styles.itemDesc}>{descText}</Text>}

          {!!lockReason && (
            <View style={styles.lockBanner}>
              <Ionicons name="lock-closed" size={16} color="#d97706" />
              <Text style={styles.lockBannerText}>{lockReason}</Text>
            </View>
          )}

          {!isOwned && (
            <View style={styles.summaryBox}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>{t('merch.itemModal.summaryCurrent')}</Text>
                <Text style={styles.summaryValue}>{availablePoints} {t('merch.ptsUnit')}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>{t('merch.itemModal.summaryCost')}</Text>
                <Text style={styles.summaryValue}>-{cost} {t('merch.ptsUnit')}</Text>
              </View>
              <View style={[styles.summaryRow, styles.summaryRowTotal]}>
                <Text style={styles.summaryLabelBold}>{t('merch.itemModal.summaryAfter')}</Text>
                <Text
                  style={[
                    styles.summaryValueBold,
                    { color: hasEnoughPoints ? '#10b981' : '#ef4444' },
                  ]}
                >
                  {remainingPoints} {t('merch.ptsUnit')}
                </Text>
              </View>
            </View>
          )}
        </ScrollView>

        {!previewMode && (
          <View style={styles.footer}>
            {isOwned ? (
              <TouchableOpacity
                style={[
                  styles.actionBtn,
                  isEquipped && styles.unequipBtn,
                ]}
                onPress={handleToggleEquip}
                disabled={submitting}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <>
                    <Ionicons
                      name={isEquipped ? 'close-circle-outline' : 'checkmark-circle-outline'}
                      size={19}
                      color={isEquipped ? colors.textPrimary : '#fff'}
                    />
                    <Text
                      style={[
                        styles.actionBtnText,
                        isEquipped && { color: colors.textPrimary },
                      ]}
                    >
                      {isEquipped ? t('merch.cosmetics.shop.unequipBtn') : t('merch.cosmetics.shop.equipBtn')}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[
                  styles.actionBtn,
                  (!isEligible || !hasEnoughPoints) && styles.actionBtnDisabled,
                ]}
                onPress={() => handleUnlock(true)}
                disabled={submitting || !isEligible || !hasEnoughPoints}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <>
                    <Ionicons name="diamond" size={16} color="#fff" />
                    <Text
                      style={styles.actionBtnText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.78}
                      maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                    >
                      {!isEligible
                        ? t('merch.catalog.lockedBtn')
                        : !hasEnoughPoints
                          ? t('merch.cosmetics.shop.needMorePts', { count: Math.abs(remainingPoints) })
                          : `${t('merch.cosmetics.shop.unlockAndEquipBtn')} • ${cost} ${t('merch.ptsUnit')}`}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            )}
          </View>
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
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: colors.card,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
    },
    topBarTitle: {
      flex: 1,
      fontSize: 16,
      fontWeight: '800',
      color: colors.textPrimary,
      marginRight: 10,
    },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9',
      justifyContent: 'center',
      alignItems: 'center',
    },
    previewNotice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: isDark ? 'rgba(2,132,199,0.2)' : '#e0f2fe',
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    previewNoticeText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: isDark ? '#7dd3fc' : '#0369a1',
    },
    scrollContent: { padding: 16, paddingBottom: 28 },
    previewCard: {
      borderRadius: 20,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#CBD5E1',
      backgroundColor: colors.card,
      marginBottom: 16,
    },
    previewHeaderBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: '#0F172A',
    },
    previewHeaderText: {
      color: '#BAE6FD',
      fontSize: 11.5,
      fontWeight: '800',
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    themeMiniStats: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      margin: 10,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 12,
      borderWidth: 1,
    },
    themeSwatchDot: { width: 12, height: 12, borderRadius: 6 },
    themeSampleText: { fontSize: 12, fontWeight: '700', color: colors.textPrimary, flex: 1 },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 10,
      flexWrap: 'wrap',
    },
    rarityPill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 8,
      borderWidth: 1,
    },
    rarityText: { fontSize: 11.5, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4 },
    typePill: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 8,
    },
    typeText: { fontSize: 11.5, fontWeight: '700', color: colors.textSecondary },
    costPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: isDark ? 'rgba(56,189,248,0.16)' : '#e0f2fe',
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 10,
    },
    costPillText: {
      fontSize: 14,
      fontWeight: '800',
      color: isDark ? '#38BDF8' : '#0284c7',
    },
    itemTitle: {
      fontSize: 22,
      fontWeight: '900',
      color: colors.textPrimary,
      marginBottom: 6,
    },
    itemDesc: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textSecondary,
      marginBottom: 16,
    },
    lockBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 12,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(245,158,11,0.16)' : '#FEF3C7',
      borderWidth: 1,
      borderColor: 'rgba(245,158,11,0.35)',
      marginBottom: 16,
    },
    lockBannerText: {
      flex: 1,
      fontSize: 13,
      fontWeight: '700',
      color: isDark ? '#FBBF24' : '#92400E',
    },
    summaryBox: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
      gap: 8,
    },
    summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    summaryRowTotal: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
      paddingTop: 8,
      marginTop: 2,
    },
    summaryLabel: { fontSize: 13.5, color: colors.textSecondary },
    summaryValue: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
    summaryLabelBold: { fontSize: 14.5, fontWeight: '800', color: colors.textPrimary },
    summaryValueBold: { fontSize: 16, fontWeight: '900' },
    footer: {
      padding: 16,
      backgroundColor: colors.card,
      borderTopWidth: 1,
      borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
    },
    actionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.primary,
      borderRadius: 14,
      paddingVertical: 14,
      paddingHorizontal: 14,
    },
    unequipBtn: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : '#E2E8F0',
    },
    actionBtnDisabled: { opacity: 0.45 },
    actionBtnText: {
      color: '#fff',
      fontSize: 15,
      fontWeight: '800',
      textAlign: 'center',
    },
  });
