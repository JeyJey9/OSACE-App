import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  Image,
  ScrollView,
  TextInput,
  Alert,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { KeyboardAwareScrollView } from '../../../components/layout/KeyboardAwareView';

function resolveImageUrl(url) {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${api.defaults.baseURL}${url.startsWith('/') ? '' : '/'}${url}`;
}

function isLaserSafeText(str) {
  if (!str) return true;
  try {
    return /^[\p{L}\p{N}\s.\-&!'()+/,:]+$/u.test(str);
  } catch {
    // Fallback fără property escapes
    return /^[a-zA-Z0-9ăâîșțĂÂÎȘȚ\s.\-&!'()+/,:]+$/.test(str);
  }
}

export default function MerchItemModal({
  visible,
  item,
  wallet,
  previewMode = false,
  onClose,
  onOrderSuccess,
  onNavigateVerify,
}) {
  const { colors, isDark } = useThemeColor();
  const { t, language } = useTranslation();
  const isEn = language === 'en';
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [galleryWidth, setGalleryWidth] = useState(Math.max(240, windowWidth - 32));
  const galleryHeight = Math.round(Math.min(360, Math.max(240, galleryWidth * 0.9)));
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const galleryScrollRef = useRef(null);
  const lightboxScrollRef = useRef(null);

  const [selectedMap, setSelectedMap] = useState({});
  const [engravingText, setEngravingText] = useState('');
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lightboxState, setLightboxState] = useState(null);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [lightboxSize, setLightboxSize] = useState({
    width: windowWidth,
    height: windowHeight,
  });

  const photos = useMemo(() => {
    if (!item) return [];
    const raw = Array.isArray(item.images) && item.images.length > 0
      ? item.images
      : (item.image_url ? [item.image_url] : []);
    return raw.map(resolveImageUrl).filter(Boolean);
  }, [item]);

  const optionGroups = useMemo(() => {
    const raw = Array.isArray(item?.option_groups) ? item.option_groups : [];
    return raw.map((g, idx) => ({
      ...g,
      _key: g.id ? String(g.id) : `group_${idx}`,
    }));
  }, [item]);

  useEffect(() => {
    if (visible && item) {
      const defaults = {};
      optionGroups.forEach((g) => {
        if (g.choices?.length === 1 && g.required !== false) {
          defaults[g._key] = g.choices[0].value;
        }
      });
      setSelectedMap(defaults);
      setEngravingText('');
      setActivePhotoIndex(0);
      setShowSizeGuide(false);
      setLightboxState(null);
      setLightboxIndex(0);
    }
  }, [visible, item?.id, optionGroups]);

  useEffect(() => {
    if (!lightboxState) return;
    const w = lightboxSize.width;
    if (!w) return;
    const id = requestAnimationFrame(() => {
      lightboxScrollRef.current?.scrollTo({
        x: lightboxIndex * w,
        animated: false,
      });
    });
    return () => cancelAnimationFrame(id);
  }, [Boolean(lightboxState), lightboxSize.width]);

  const openLightbox = (uris, startIdx = 0, isMainGallery = true) => {
    if (!Array.isArray(uris) || uris.length === 0) return;
    Haptics.selectionAsync().catch(() => {});
    const safeIdx = Math.max(0, Math.min(uris.length - 1, startIdx));
    setLightboxIndex(safeIdx);
    setLightboxState({ uris, isMainGallery });
  };

  const closeLightbox = () => {
    if (lightboxState?.isMainGallery) {
      const safeIdx = Math.max(0, Math.min(photos.length - 1, lightboxIndex));
      setActivePhotoIndex(safeIdx);
      galleryScrollRef.current?.scrollTo({
        x: safeIdx * galleryWidth,
        animated: false,
      });
    }
    setLightboxState(null);
  };

  const scrollLightboxTo = (idx) => {
    if (!lightboxState?.uris?.length) return;
    const safeIdx = Math.max(0, Math.min(lightboxState.uris.length - 1, idx));
    setLightboxIndex(safeIdx);
    lightboxScrollRef.current?.scrollTo({
      x: safeIdx * lightboxSize.width,
      animated: true,
    });
  };

  if (!item) return null;

  const engravingMode = item.engraving_mode || 'none';
  const engravingMaxLen = item.engraving_max_length || 20;
  const engravingCharset = item.engraving_charset || 'laser_safe';
  const trimmedEngraving = engravingText.trim().replace(/\s+/g, ' ');
  const hasEngraving = engravingMode !== 'none' && trimmedEngraving.length > 0;
  const engravingValidChars =
    engravingCharset === 'any' || !trimmedEngraving || isLaserSafeText(trimmedEngraving);
  const previewEngravingDisplay =
    engravingCharset === 'uppercase_only' && trimmedEngraving
      ? trimmedEngraving.toLocaleUpperCase('ro-RO')
      : trimmedEngraving;

  const baseCost = parseInt(item.points_cost, 10) || 0;
  const extraEngravingCost = hasEngraving ? (parseInt(item.engraving_extra_points, 10) || 0) : 0;
  const totalCost = baseCost + extraEngravingCost;

  const availablePoints = wallet?.available_points ?? 0;
  const remainingPoints = availablePoints - totalCost;
  const hasEnoughPoints = remainingPoints >= 0;

  const reasons = Array.isArray(item.reasons) ? item.reasons : [];
  const isUnverifiedOnly = reasons.some((r) => r.code === 'unverified_student');
  const isEligible = item.eligible !== false;

  const missingRequiredGroup = optionGroups.find(
    (g) => g.required !== false && !selectedMap[g._key]
  );
  const allRequiredSelected = !missingRequiredGroup;

  const handleSelectOption = (groupKey, value, isRequired) => {
    Haptics.selectionAsync().catch(() => {});
    setSelectedMap((prev) => {
      if (!isRequired && prev[groupKey] === value) {
        const copy = { ...prev };
        delete copy[groupKey];
        return copy;
      }
      return { ...prev, [groupKey]: value };
    });
  };

  const handleSubmit = () => {
    if (previewMode) return;

    if (missingRequiredGroup) {
      Alert.alert(
        t('common.error'),
        t('merch.itemModal.selectOptionErr', { group: missingRequiredGroup.label })
      );
      return;
    }

    if (engravingMode === 'required' && !trimmedEngraving) {
      Alert.alert(t('common.error'), t('merch.itemModal.engravingRequiredErr'));
      return;
    }

    if (hasEngraving && !engravingValidChars) {
      Alert.alert(t('common.error'), t('merch.itemModal.engravingInvalidLaser'));
      return;
    }

    if (!hasEnoughPoints) {
      Alert.alert(
        t('common.error'),
        t('merch.catalog.needMorePts', { count: Math.abs(remainingPoints) })
      );
      return;
    }

    Alert.alert(
      t('merch.itemModal.confirmTitle'),
      t('merch.itemModal.confirmBody', { title: item.title, cost: totalCost }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('merch.itemModal.confirmBtn'),
          onPress: async () => {
            setSubmitting(true);
            try {
              const selectedOptions = Object.entries(selectedMap).map(([group_id, value]) => ({
                group_id,
                value,
              }));
              const res = await api.post('/api/merch/orders', {
                item_id: item.id,
                selected_options: selectedOptions,
                engraving_text: hasEngraving ? previewEngravingDisplay : null,
              });
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              Toast.show({
                type: 'success',
                text1: t('merch.itemModal.successTitle'),
                text2: t('merch.itemModal.successBody'),
              });
              onOrderSuccess?.(res.data);
              onClose?.();
            } catch (err) {
              Alert.alert(
                t('common.error'),
                err.response?.data?.error || t('merch.itemModal.errorRedeem')
              );
            } finally {
              setSubmitting(false);
            }
          },
        },
      ]
    );
  };

  const sizeGuideImg = resolveImageUrl(item.size_guide_url);
  const hasSizeGuide = Boolean(sizeGuideImg || item.size_guide_text);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => {
        if (lightboxState) {
          closeLightbox();
        } else {
          onClose?.();
        }
      }}
    >
      <View style={styles.modalRoot}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Text style={styles.topBarTitle} numberOfLines={1}>
            {item.title}
          </Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={10}>
            <Ionicons name="close" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        {previewMode && (
          <View style={styles.previewBanner}>
            <Ionicons name="eye-outline" size={16} color="#0284c7" />
            <Text style={styles.previewBannerText}>{t('merch.catalog.previewBanner')}</Text>
          </View>
        )}

        <KeyboardAwareScrollView
          isModal
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
        >
          {/* Photo Gallery */}
          {photos.length > 0 ? (
            <View
              style={styles.galleryContainer}
              onLayout={(e) => {
                const w = Math.floor(e.nativeEvent.layout.width);
                if (w > 0 && w !== galleryWidth) setGalleryWidth(w);
              }}
            >
              <View style={styles.galleryStage}>
                <ScrollView
                  ref={galleryScrollRef}
                  horizontal
                  pagingEnabled
                  nestedScrollEnabled
                  showsHorizontalScrollIndicator={false}
                  onMomentumScrollEnd={(e) => {
                    const idx = Math.round(
                      e.nativeEvent.contentOffset.x / Math.max(1, galleryWidth)
                    );
                    setActivePhotoIndex(Math.max(0, Math.min(photos.length - 1, idx)));
                  }}
                >
                  {photos.map((uri, idx) => (
                    <TouchableOpacity
                      key={`${uri}-${idx}`}
                      activeOpacity={0.95}
                      onPress={() => openLightbox(photos, idx, true)}
                      style={[styles.gallerySlide, { width: galleryWidth, height: galleryHeight }]}
                    >
                      <Image
                        source={{ uri }}
                        style={styles.galleryBackdrop}
                        resizeMode="cover"
                        blurRadius={18}
                      />
                      <View style={styles.galleryScrim} />
                      <Image
                        source={{ uri }}
                        style={StyleSheet.absoluteFill}
                        resizeMode="contain"
                      />
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                {photos.length > 1 && (
                  <View style={styles.photoCounterPill} pointerEvents="none">
                    <Text style={styles.photoCounterText}>
                      {activePhotoIndex + 1} / {photos.length}
                    </Text>
                  </View>
                )}

                <TouchableOpacity
                  style={styles.expandPhotoBtn}
                  onPress={() => openLightbox(photos, activePhotoIndex, true)}
                  hitSlop={10}
                  activeOpacity={0.8}
                >
                  <Ionicons name="expand-outline" size={18} color="#fff" />
                </TouchableOpacity>
              </View>

              {photos.length > 1 && (
                <View style={styles.dotsRow}>
                  {photos.map((_, idx) => (
                    <View
                      key={idx}
                      style={[
                        styles.dot,
                        idx === activePhotoIndex && styles.dotActive,
                      ]}
                    />
                  ))}
                </View>
              )}
            </View>
          ) : (
            <View style={styles.imagePlaceholder}>
              <Ionicons name="gift-outline" size={54} color={colors.primary} />
            </View>
          )}

          {/* Header Meta */}
          <View style={styles.metaRow}>
            <View style={styles.categoryBadge}>
              <Text style={styles.categoryBadgeText}>
                {t(`merch.categories.${item.category || 'accessories'}`)}
              </Text>
            </View>
            {!!item.badge_tag && (
              <View style={styles.tagBadge}>
                <Text style={styles.tagBadgeText}>{item.badge_tag}</Text>
              </View>
            )}
            <View style={{ flex: 1 }} />
            <View style={styles.pricePill}>
              <Ionicons name="sparkles" size={14} color="#0284c7" />
              <Text style={styles.pricePillText}>
                {baseCost} {t('merch.ptsUnit')}
              </Text>
            </View>
          </View>

          <Text style={styles.title}>{item.title}</Text>
          {!!item.description && <Text style={styles.description}>{item.description}</Text>}

          {/* Size Guide */}
          {hasSizeGuide && (
            <View style={styles.sizeGuideBox}>
              <TouchableOpacity
                style={styles.sizeGuideHeader}
                onPress={() => setShowSizeGuide((prev) => !prev)}
                activeOpacity={0.75}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="resize-outline" size={16} color={colors.primary} />
                  <Text style={styles.sizeGuideBtnText}>{t('merch.itemModal.sizeGuideBtn')}</Text>
                </View>
                <Ionicons
                  name={showSizeGuide ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
              {showSizeGuide && (
                <View style={styles.sizeGuideBody}>
                  {!!sizeGuideImg && (
                    <TouchableOpacity
                      activeOpacity={0.9}
                      onPress={() => openLightbox([sizeGuideImg], 0, false)}
                    >
                      <Image
                        source={{ uri: sizeGuideImg }}
                        style={styles.sizeGuideImg}
                        resizeMode="contain"
                      />
                    </TouchableOpacity>
                  )}
                  {!!item.size_guide_text && (
                    <Text style={styles.sizeGuideText}>{item.size_guide_text}</Text>
                  )}
                </View>
              )}
            </View>
          )}

          {/* Dynamic Option Groups */}
          {optionGroups.map((group) => (
            <View key={group._key} style={styles.optionGroup}>
              <View style={styles.optionHeaderRow}>
                <Text style={styles.optionGroupLabel}>
                  {group.label}
                  {group.required !== false ? ' *' : ''}
                </Text>
                {group.required === false && (
                  <Text style={styles.optionalTag}>{t('merch.itemModal.engravingOptional')}</Text>
                )}
              </View>
              <View style={styles.choicesWrap}>
                {(group.choices || []).map((choice) => {
                  const selected = selectedMap[group._key] === choice.value;
                  return (
                    <TouchableOpacity
                      key={choice.value}
                      style={[styles.choiceChip, selected && styles.choiceChipSelected]}
                      onPress={() => handleSelectOption(group._key, choice.value, group.required !== false)}
                      activeOpacity={0.75}
                    >
                      {!!choice.color_hex && (
                        <View
                          style={[
                            styles.colorSwatch,
                            { backgroundColor: choice.color_hex },
                          ]}
                        />
                      )}
                      <Text
                        style={[
                          styles.choiceChipText,
                          selected && styles.choiceChipTextSelected,
                        ]}
                      >
                        {choice.label || choice.value}
                      </Text>
                      {selected && (
                        <Ionicons name="checkmark-circle" size={15} color={colors.primary} />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ))}

          {/* Engraving / Personalization */}
          {engravingMode !== 'none' && (
            <View style={styles.engravingCard}>
              <View style={styles.optionHeaderRow}>
                <Text style={styles.optionGroupLabel}>
                  {item.engraving_label || t('merch.itemModal.engravingTitle')}
                  {engravingMode === 'required' ? ' *' : ''}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {item.engraving_extra_points > 0 && (
                    <View style={styles.extraPtsBadge}>
                      <Text style={styles.extraPtsText}>
                        {t('merch.itemModal.engravingExtraCost', { pts: item.engraving_extra_points })}
                      </Text>
                    </View>
                  )}
                  <Text style={styles.optionalTag}>
                    {engravingMode === 'required'
                      ? t('merch.itemModal.engravingRequired')
                      : t('merch.itemModal.engravingOptional')}
                  </Text>
                </View>
              </View>

              <TextInput
                style={[
                  styles.engravingInput,
                  !engravingValidChars && styles.engravingInputError,
                ]}
                value={engravingText}
                onChangeText={setEngravingText}
                maxLength={engravingMaxLen}
                placeholder={item.engraving_placeholder || 'OSACE'}
                placeholderTextColor={colors.textSecondary}
                autoCapitalize={engravingCharset === 'uppercase_only' ? 'characters' : 'words'}
              />

              <View style={styles.engravingMetaRow}>
                <Text style={styles.engravingMetaHint}>
                  {engravingCharset === 'uppercase_only'
                    ? t('merch.itemModal.engravingUpperHint')
                    : ''}
                </Text>
                <Text style={styles.engravingCounter}>
                  {t('merch.itemModal.engravingCharsLeft', {
                    current: trimmedEngraving.length,
                    max: engravingMaxLen,
                  })}
                </Text>
              </View>

              {!engravingValidChars && (
                <Text style={styles.engravingErrorText}>
                  {t('merch.itemModal.engravingInvalidLaser')}
                </Text>
              )}

              {!!previewEngravingDisplay && engravingValidChars && (
                <View style={styles.engravingPreviewPlate}>
                  <Text style={styles.engravingPreviewLabel}>
                    {t('merch.itemModal.engravingPreview')}
                  </Text>
                  <Text style={styles.engravingPreviewValue}>{previewEngravingDisplay}</Text>
                </View>
              )}
            </View>
          )}

          {/* Eligibility Banner if restricted */}
          {!previewMode && !isEligible && reasons.length > 0 && (
            <View style={styles.gateBanner}>
              <Ionicons name="lock-closed-outline" size={20} color="#d97706" />
              <View style={{ flex: 1 }}>
                {reasons.map((r, i) => (
                  <Text key={i} style={styles.gateBannerText}>
                    {isEn ? r.message_en : r.message_ro}
                  </Text>
                ))}
                {isUnverifiedOnly && (
                  <TouchableOpacity
                    style={styles.verifyInlineBtn}
                    onPress={() => {
                      onClose?.();
                      onNavigateVerify?.();
                    }}
                  >
                    <Text style={styles.verifyInlineBtnText}>{t('merch.catalog.verifyCta')}</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}

          {/* Points Summary */}
          {!previewMode && (
            <View style={styles.summaryBox}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>{t('merch.itemModal.summaryCurrent')}</Text>
                <Text style={styles.summaryValue}>{availablePoints} {t('merch.ptsUnit')}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>{t('merch.itemModal.summaryCost')}</Text>
                <Text style={[styles.summaryValue, { color: colors.primary }]}>
                  -{totalCost} {t('merch.ptsUnit')}
                </Text>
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
        </KeyboardAwareScrollView>

        {/* Bottom CTA */}
        {!previewMode && (
          <View
            style={[
              styles.footer,
              Platform.OS === 'android' && { paddingBottom: Math.max(insets.bottom, 14) },
            ]}
          >
            <TouchableOpacity
              style={[
                styles.redeemBtn,
                (!isEligible || !hasEnoughPoints || !allRequiredSelected || !engravingValidChars || (engravingMode === 'required' && !trimmedEngraving) || submitting) &&
                  styles.redeemBtnDisabled,
              ]}
              onPress={handleSubmit}
              disabled={
                submitting ||
                !isEligible ||
                !hasEnoughPoints ||
                !allRequiredSelected ||
                !engravingValidChars ||
                (engravingMode === 'required' && !trimmedEngraving)
              }
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Ionicons name="gift-outline" size={19} color="#fff" />
                  <Text style={styles.redeemBtnText} numberOfLines={2}>
                    {!isEligible
                      ? t('merch.catalog.lockedBtn')
                      : !hasEnoughPoints
                        ? t('merch.catalog.needMorePts', { count: Math.abs(remainingPoints) })
                        : missingRequiredGroup
                          ? t('merch.itemModal.selectOptionErr', { group: missingRequiredGroup.label })
                          : `${t('merch.catalog.redeemBtn')} • ${totalCost} ${t('merch.ptsUnit')}`}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}
      </SafeAreaView>

      {lightboxState && (
        <View
          style={styles.lightboxOverlay}
          onLayout={(e) => {
            const w = Math.floor(e.nativeEvent.layout.width);
            const h = Math.floor(e.nativeEvent.layout.height);
            if (w > 0 && h > 0) {
              setLightboxSize((prev) =>
                prev.width === w && prev.height === h ? prev : { width: w, height: h }
              );
            }
          }}
        >
          <ScrollView
            ref={lightboxScrollRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            bounces={false}
            decelerationRate="fast"
            onMomentumScrollEnd={(e) => {
              const idx = Math.round(
                e.nativeEvent.contentOffset.x / Math.max(1, lightboxSize.width)
              );
              setLightboxIndex(
                Math.max(0, Math.min(lightboxState.uris.length - 1, idx))
              );
            }}
          >
            {lightboxState.uris.map((uri, idx) => (
              <View
                key={`${uri}-${idx}`}
                style={{ width: lightboxSize.width, height: lightboxSize.height }}
              >
                {Platform.OS === 'ios' ? (
                  <ScrollView
                    maximumZoomScale={3}
                    minimumZoomScale={1}
                    centerContent
                    showsHorizontalScrollIndicator={false}
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={{
                      width: lightboxSize.width,
                      height: lightboxSize.height,
                      justifyContent: 'center',
                      alignItems: 'center',
                    }}
                  >
                    <Image
                      source={{ uri }}
                      style={{ width: lightboxSize.width, height: lightboxSize.height }}
                      resizeMode="contain"
                    />
                  </ScrollView>
                ) : (
                  <View style={styles.lightboxSlideCenter}>
                    <Image
                      source={{ uri }}
                      style={{ width: lightboxSize.width, height: lightboxSize.height }}
                      resizeMode="contain"
                    />
                  </View>
                )}
              </View>
            ))}
          </ScrollView>

          <View
            style={[
              styles.lightboxTopBar,
              { top: Math.max(insets.top, 12) + 6 },
            ]}
            pointerEvents="box-none"
          >
            {lightboxState.uris.length > 1 ? (
              <View style={styles.lightboxCounterPill}>
                <Text style={styles.lightboxCounterText}>
                  {lightboxIndex + 1} / {lightboxState.uris.length}
                </Text>
              </View>
            ) : (
              <View />
            )}
            <TouchableOpacity
              style={styles.lightboxCloseBtn}
              onPress={closeLightbox}
              hitSlop={12}
              activeOpacity={0.8}
            >
              <Ionicons name="close" size={24} color="#fff" />
            </TouchableOpacity>
          </View>

          {lightboxState.uris.length > 1 && (
            <View
              style={[
                styles.lightboxThumbStrip,
                { bottom: Math.max(insets.bottom, 16) + 8 },
              ]}
              pointerEvents="box-none"
            >
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.lightboxThumbContent}
              >
                {lightboxState.uris.map((uri, idx) => {
                  const active = idx === lightboxIndex;
                  return (
                    <TouchableOpacity
                      key={`${uri}-thumb-${idx}`}
                      onPress={() => scrollLightboxTo(idx)}
                      activeOpacity={0.85}
                      style={[
                        styles.lightboxThumbBtn,
                        active && styles.lightboxThumbBtnActive,
                      ]}
                    >
                      <Image
                        source={{ uri }}
                        style={styles.lightboxThumbImg}
                        resizeMode="cover"
                      />
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}
        </View>
      )}
      </View>
    </Modal>
  );
}

const createStyles = (colors, isDark) =>
  StyleSheet.create({
    modalRoot: { flex: 1, backgroundColor: colors.background },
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
    previewBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: isDark ? 'rgba(2,132,199,0.2)' : '#e0f2fe',
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    previewBannerText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: isDark ? '#7dd3fc' : '#0369a1',
    },
    scrollContent: { padding: 16, paddingBottom: 32 },
    galleryContainer: { marginBottom: 14 },
    galleryStage: {
      position: 'relative',
      borderRadius: 18,
      overflow: 'hidden',
      backgroundColor: isDark ? '#0f172a' : '#f1f5f9',
    },
    gallerySlide: {
      position: 'relative',
      overflow: 'hidden',
    },
    galleryBackdrop: {
      ...StyleSheet.absoluteFillObject,
      transform: [{ scale: 1.08 }],
    },
    galleryScrim: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: isDark ? 'rgba(15, 23, 42, 0.45)' : 'rgba(255, 255, 255, 0.24)',
    },
    photoCounterPill: {
      position: 'absolute',
      top: 10,
      left: 10,
      zIndex: 10,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 12,
      backgroundColor: 'rgba(15, 23, 42, 0.72)',
    },
    photoCounterText: {
      color: '#fff',
      fontSize: 12,
      fontWeight: '700',
    },
    expandPhotoBtn: {
      position: 'absolute',
      top: 10,
      right: 10,
      zIndex: 10,
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: 'rgba(15, 23, 42, 0.72)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    lightboxOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: '#000',
      zIndex: 100,
      elevation: 20,
    },
    lightboxSlideCenter: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    lightboxTopBar: {
      position: 'absolute',
      left: 16,
      right: 16,
      zIndex: 20,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    lightboxCounterPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 14,
      backgroundColor: 'rgba(15, 23, 42, 0.72)',
    },
    lightboxCounterText: {
      color: '#fff',
      fontSize: 13,
      fontWeight: '800',
    },
    lightboxCloseBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: 'rgba(15, 23, 42, 0.72)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    lightboxThumbStrip: {
      position: 'absolute',
      left: 0,
      right: 0,
      zIndex: 20,
      alignItems: 'center',
    },
    lightboxThumbContent: {
      paddingHorizontal: 16,
      gap: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    lightboxThumbBtn: {
      width: 50,
      height: 50,
      borderRadius: 10,
      overflow: 'hidden',
      borderWidth: 2,
      borderColor: 'rgba(255,255,255,0.28)',
      opacity: 0.55,
    },
    lightboxThumbBtnActive: {
      borderColor: '#38BDF8',
      opacity: 1,
    },
    lightboxThumbImg: {
      width: '100%',
      height: '100%',
    },
    dotsRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 6,
      marginTop: 10,
    },
    dot: {
      width: 7,
      height: 7,
      borderRadius: 4,
      backgroundColor: isDark ? 'rgba(255,255,255,0.2)' : '#cbd5e1',
    },
    dotActive: {
      width: 18,
      backgroundColor: colors.primary,
    },
    imagePlaceholder: {
      height: 180,
      borderRadius: 18,
      backgroundColor: colors.card,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 14,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 8,
      flexWrap: 'wrap',
    },
    categoryBadge: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 8,
    },
    categoryBadgeText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    tagBadge: {
      backgroundColor: 'rgba(245, 158, 11, 0.16)',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 8,
    },
    tagBadgeText: {
      fontSize: 11.5,
      fontWeight: '800',
      color: '#d97706',
    },
    pricePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: isDark ? 'rgba(56,189,248,0.16)' : '#e0f2fe',
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 10,
    },
    pricePillText: {
      fontSize: 14,
      fontWeight: '800',
      color: isDark ? '#38BDF8' : '#0284c7',
    },
    title: {
      fontSize: 21,
      fontWeight: '900',
      color: colors.textPrimary,
      marginBottom: 6,
    },
    description: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textSecondary,
      marginBottom: 14,
    },
    sizeGuideBox: {
      backgroundColor: colors.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
      marginBottom: 14,
      overflow: 'hidden',
    },
    sizeGuideHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 11,
    },
    sizeGuideBtnText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.primary,
    },
    sizeGuideBody: {
      paddingHorizontal: 14,
      paddingBottom: 14,
      gap: 10,
    },
    sizeGuideImg: {
      width: '100%',
      height: 180,
      borderRadius: 10,
      backgroundColor: isDark ? '#0f172a' : '#f8fafc',
    },
    sizeGuideText: {
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 18,
    },
    optionGroup: { marginBottom: 16 },
    optionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 6,
      marginBottom: 8,
    },
    optionGroupLabel: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    optionalTag: {
      fontSize: 11.5,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    choicesWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    choiceChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 12,
      backgroundColor: colors.card,
      borderWidth: 1.5,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
    },
    choiceChipSelected: {
      backgroundColor: isDark ? 'rgba(2,132,199,0.2)' : '#e0f2fe',
      borderColor: colors.primary,
    },
    choiceChipText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    choiceChipTextSelected: {
      color: colors.primary,
      fontWeight: '800',
    },
    colorSwatch: {
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 1,
      borderColor: 'rgba(128,128,128,0.4)',
    },
    engravingCard: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 14,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
    },
    extraPtsBadge: {
      backgroundColor: 'rgba(14,165,233,0.14)',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
    },
    extraPtsText: {
      fontSize: 11,
      fontWeight: '800',
      color: '#0284c7',
    },
    engravingInput: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#cbd5e1',
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 11,
      fontSize: 15,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    engravingInputError: {
      borderColor: '#ef4444',
    },
    engravingMetaRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 6,
    },
    engravingMetaHint: {
      fontSize: 11.5,
      color: colors.textSecondary,
    },
    engravingCounter: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    engravingErrorText: {
      fontSize: 12,
      color: '#ef4444',
      fontWeight: '700',
      marginTop: 6,
    },
    engravingPreviewPlate: {
      marginTop: 10,
      backgroundColor: isDark ? '#0f172a' : '#1e293b',
      borderRadius: 12,
      paddingVertical: 10,
      paddingHorizontal: 14,
      alignItems: 'center',
    },
    engravingPreviewLabel: {
      fontSize: 10.5,
      color: '#94a3b8',
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    engravingPreviewValue: {
      fontSize: 16,
      fontWeight: '800',
      color: '#f8fafc',
      letterSpacing: 1.2,
      marginTop: 3,
    },
    gateBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      backgroundColor: isDark ? 'rgba(217,119,6,0.16)' : '#fef3c7',
      borderWidth: 1,
      borderColor: 'rgba(217,119,6,0.3)',
      borderRadius: 14,
      padding: 12,
      marginBottom: 16,
    },
    gateBannerText: {
      fontSize: 13,
      fontWeight: '700',
      color: isDark ? '#fbbf24' : '#92400e',
      lineHeight: 18,
    },
    verifyInlineBtn: {
      marginTop: 8,
      alignSelf: 'flex-start',
      backgroundColor: '#d97706',
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
    },
    verifyInlineBtnText: {
      color: '#fff',
      fontSize: 12.5,
      fontWeight: '800',
    },
    summaryBox: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
      gap: 8,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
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
    redeemBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.primary,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 14,
    },
    redeemBtnDisabled: {
      opacity: 0.45,
    },
    redeemBtnText: {
      color: '#fff',
      fontSize: 15,
      fontWeight: '800',
      flexShrink: 1,
      textAlign: 'center',
    },
  });
