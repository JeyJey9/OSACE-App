// src/features/Cosmetics/components/BadgeShowcaseCard.js
import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
  Pressable,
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
import { resolveThemePalette } from '../cosmeticPresets';
import { useResponsiveLayout, MAX_UI_FONT_SCALE } from '../../../utils/responsive';

export default function BadgeShowcaseCard({
  showcaseBadges = [],
  allBadges = [],
  isOwnProfile = false,
  profileTheme = null,
  onSaved,
}) {
  const { colors, isDark } = useThemeColor();
  const { t, translateBadge } = useTranslation();
  const { horizontalPadding } = useResponsiveLayout();

  const palette = useMemo(() => resolveThemePalette(profileTheme), [profileTheme]);
  const accentColor = palette?.accent || palette?.primary || colors.primary;
  const accentBorder = palette?.border || (isDark ? 'rgba(255,255,255,0.08)' : colors.border);
  const cardBg = palette?.card || colors.card;
  const slotBg = palette?.canvas ? `${palette.canvas}CC` : isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC';
  const titleColor = palette?.nameColor || colors.textPrimary;
  const mutedColor = palette?.muted || colors.textSecondary;

  const [pickerVisible, setPickerVisible] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [saving, setSaving] = useState(false);
  const [inspectedBadge, setInspectedBadge] = useState(null);

  useEffect(() => {
    if (pickerVisible) {
      setSelectedIds((showcaseBadges || []).map((b) => Number(b.id)).slice(0, 3));
    }
  }, [pickerVisible, showcaseBadges]);

  if (!isOwnProfile && (!showcaseBadges || showcaseBadges.length === 0)) {
    return null;
  }

  const togglePick = (badgeId) => {
    const idNum = Number(badgeId);
    Haptics.selectionAsync().catch(() => {});
    setSelectedIds((prev) => {
      if (prev.includes(idNum)) {
        return prev.filter((id) => id !== idNum);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), idNum];
      }
      return [...prev, idNum];
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api.put('/api/cosmetics/showcase', { badge_ids: selectedIds });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Toast.show({
        type: 'success',
        text1: t('common.saved'),
        text2: t('merch.cosmetics.showcase.savedToast'),
      });
      setPickerVisible(false);
      onSaved?.(res.data);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || t('merch.cosmetics.showcase.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const translatedInspected = inspectedBadge ? translateBadge(inspectedBadge) : null;

  return (
    <View style={[styles.outer, { paddingHorizontal: horizontalPadding }]}>
      <View style={styles.headerRow}>
        <Text style={[styles.sectionTitle, { color: mutedColor }]} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
          {t('merch.cosmetics.showcase.title')}
        </Text>
        {isOwnProfile && allBadges.length > 0 && (
          <TouchableOpacity
            onPress={() => setPickerVisible(true)}
            style={[styles.editChip, { backgroundColor: accentColor + '18', borderColor: accentColor + '44' }]}
            activeOpacity={0.75}
          >
            <Ionicons name="create-outline" size={13} color={accentColor} />
            <Text style={[styles.editChipText, { color: accentColor }]} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {t('merch.cosmetics.showcase.editBtn')}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <View
        style={[
          styles.card,
          {
            backgroundColor: cardBg,
            borderColor: accentBorder,
          },
        ]}
      >
        {showcaseBadges.length === 0 ? (
          <TouchableOpacity
            disabled={!isOwnProfile || allBadges.length === 0}
            onPress={() => setPickerVisible(true)}
            activeOpacity={0.8}
            style={styles.emptyWrap}
          >
            <View style={[styles.emptyIconCircle, { backgroundColor: accentColor + '18' }]}>
              <Ionicons name="ribbon-outline" size={22} color={accentColor} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.emptyTitle, { color: titleColor }]} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                {allBadges.length > 0
                  ? t('merch.cosmetics.showcase.emptyPinTitle')
                  : t('merch.cosmetics.showcase.noBadgesTitle')}
              </Text>
              <Text style={[styles.emptySub, { color: mutedColor }]} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                {allBadges.length > 0
                  ? t('merch.cosmetics.showcase.emptyPinSub')
                  : t('merch.cosmetics.showcase.noBadgesSub')}
              </Text>
            </View>
          </TouchableOpacity>
        ) : (
          <View style={styles.slotsRow}>
            {showcaseBadges.slice(0, 3).map((b) => {
              const tr = translateBadge(b);
              return (
                <TouchableOpacity
                  key={String(b.id)}
                  style={[
                    styles.slotCard,
                    {
                      backgroundColor: slotBg,
                      borderColor: accentColor + '38',
                    },
                  ]}
                  onPress={() => setInspectedBadge(b)}
                  activeOpacity={0.8}
                >
                  <View style={[styles.medallion, { backgroundColor: accentColor + '22', borderColor: accentColor + '55' }]}>
                    <Ionicons name={b.icon_name || 'ribbon'} size={24} color={accentColor} />
                  </View>
                  <Text
                    style={[styles.slotName, { color: titleColor }]}
                    numberOfLines={2}
                    maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                  >
                    {tr.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      {/* Picker Modal */}
      <Modal
        visible={pickerVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPickerVisible(false)}
      >
        <SafeAreaView style={[styles.modalContainer, { backgroundColor: colors.background }]} edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']}>
          <View style={[styles.modalHeader, { backgroundColor: colors.card, borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0' }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                {t('merch.cosmetics.showcase.pickerTitle')}
              </Text>
              <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
                {t('merch.cosmetics.showcase.pickerSub', { count: selectedIds.length })}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setPickerVisible(false)}
              style={[styles.closeBtn, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9' }]}
            >
              <Ionicons name="close" size={22} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.pickerScroll}>
            {allBadges.map((b) => {
              const idNum = Number(b.id);
              const orderIdx = selectedIds.indexOf(idNum);
              const isSelected = orderIdx !== -1;
              const tr = translateBadge(b);

              return (
                <TouchableOpacity
                  key={String(b.id)}
                  onPress={() => togglePick(idNum)}
                  activeOpacity={0.8}
                  style={[
                    styles.pickRow,
                    {
                      backgroundColor: colors.card,
                      borderColor: isSelected ? accentColor : isDark ? 'rgba(255,255,255,0.06)' : '#E2E8F0',
                    },
                  ]}
                >
                  <View style={[styles.pickIconBox, { backgroundColor: accentColor + '1A' }]}>
                    <Ionicons name={b.icon_name || 'ribbon'} size={22} color={accentColor} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.pickName, { color: colors.textPrimary }]} numberOfLines={1}>
                      {tr.name}
                    </Text>
                    {!!tr.description && (
                      <Text style={[styles.pickDesc, { color: colors.textSecondary }]} numberOfLines={2}>
                        {tr.description}
                      </Text>
                    )}
                  </View>
                  <View
                    style={[
                      styles.orderCircle,
                      {
                        backgroundColor: isSelected ? accentColor : 'transparent',
                        borderColor: isSelected ? accentColor : colors.textSecondary,
                      },
                    ]}
                  >
                    {isSelected && (
                      <Text style={styles.orderCircleText}>{orderIdx + 1}</Text>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={[styles.modalFooter, { backgroundColor: colors.card, borderTopColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0' }]}>
            <TouchableOpacity
              onPress={handleSave}
              disabled={saving}
              style={[styles.saveBtn, { backgroundColor: accentColor }]}
              activeOpacity={0.85}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveBtnText}>{t('merch.cosmetics.showcase.saveBtn')}</Text>
              )}
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Modal>

      {/* Inspect Pinned Badge Modal */}
      <Modal
        visible={inspectedBadge !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setInspectedBadge(null)}
      >
        <Pressable style={styles.inspectOverlay} onPress={() => setInspectedBadge(null)}>
          <Pressable
            style={[styles.inspectCard, { backgroundColor: colors.card }]}
            onPress={(e) => e.stopPropagation()}
          >
            {inspectedBadge && (
              <>
                <View style={[styles.inspectIcon, { backgroundColor: accentColor + '1E' }]}>
                  <Ionicons name={inspectedBadge.icon_name || 'ribbon'} size={48} color={accentColor} />
                </View>
                <Text style={[styles.inspectTitle, { color: colors.textPrimary }]}>
                  {translatedInspected.name}
                </Text>
                <Text style={[styles.inspectDesc, { color: colors.textSecondary }]}>
                  {translatedInspected.description}
                </Text>
                <TouchableOpacity
                  onPress={() => setInspectedBadge(null)}
                  style={[styles.inspectOk, { backgroundColor: accentColor }]}
                >
                  <Text style={styles.inspectOkText}>{t('common.ok')}</Text>
                </TouchableOpacity>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { marginTop: 14 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    marginLeft: 4,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  editChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
  },
  editChipText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  card: {
    borderRadius: 18,
    padding: 12,
    borderWidth: 1.2,
  },
  emptyWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  emptyIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyTitle: { fontSize: 13.5, fontWeight: '800' },
  emptySub: { fontSize: 12, marginTop: 2, lineHeight: 16 },
  slotsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  slotCard: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 14,
    borderWidth: 1,
  },
  medallion: {
    width: 46,
    height: 46,
    borderRadius: 15,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 7,
  },
  slotName: {
    fontSize: 11.5,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 15,
  },
  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 10,
  },
  modalTitle: { fontSize: 17, fontWeight: '900' },
  modalSub: { fontSize: 12.5, marginTop: 2 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pickerScroll: { padding: 16, gap: 10 },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 15,
    borderWidth: 1.5,
  },
  pickIconBox: {
    width: 44,
    height: 44,
    borderRadius: 13,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pickName: { fontSize: 14, fontWeight: '800' },
  pickDesc: { fontSize: 12, marginTop: 2, lineHeight: 16 },
  orderCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  orderCircleText: { color: '#fff', fontSize: 12, fontWeight: '900' },
  modalFooter: { padding: 16, borderTopWidth: 1 },
  saveBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  saveBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  inspectOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 24,
  },
  inspectCard: {
    borderRadius: 22,
    padding: 22,
    alignItems: 'center',
  },
  inspectIcon: {
    width: 82,
    height: 82,
    borderRadius: 26,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  inspectTitle: { fontSize: 18, fontWeight: '900', textAlign: 'center', marginBottom: 6 },
  inspectDesc: { fontSize: 13.5, textAlign: 'center', lineHeight: 19, marginBottom: 18 },
  inspectOk: { borderRadius: 12, paddingHorizontal: 28, paddingVertical: 11 },
  inspectOkText: { color: '#fff', fontSize: 14, fontWeight: '800' },
});
