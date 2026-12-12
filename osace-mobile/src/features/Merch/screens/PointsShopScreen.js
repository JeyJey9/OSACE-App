import React, { useState, useCallback, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  RefreshControl,
  ActivityIndicator,
  Modal,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { format } from 'date-fns';
import api from '../../../services/api';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import EmptyState from '../../../components/EmptyState';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { MAX_UI_FONT_SCALE } from '../../../utils/responsive';
import { useAppConfig } from '../../Config/AppConfigContext';
import { useAuth } from '../../Auth/AuthContext';
import MerchItemModal from '../components/MerchItemModal';
import CosmeticPreviewModal from '../../Cosmetics/components/CosmeticPreviewModal';
import FramedAvatar from '../../Cosmetics/components/FramedAvatar';
import ProfileEffectOverlay from '../../Cosmetics/components/ProfileEffectOverlay';
import ProfileTitlePill from '../../Cosmetics/components/ProfileTitlePill';
import ProfileBackgroundLayer from '../../Cosmetics/components/ProfileBackgroundLayer';
import {
  COSMETIC_TYPE_FILTERS,
  getRarityMeta,
  resolveThemePalette,
} from '../../Cosmetics/cosmeticPresets';

const CATEGORY_KEYS = ['all', 'apparel', 'engraved', 'accessories', 'limited'];

function resolveImageUrl(url) {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${api.defaults.baseURL}${url.startsWith('/') ? '' : '/'}${url}`;
}

function getStatusColors(status, isDark) {
  switch (status) {
    case 'pending':
      return { bg: isDark ? 'rgba(245,158,11,0.18)' : '#fef3c7', text: '#d97706' };
    case 'in_production':
      return { bg: isDark ? 'rgba(59,130,246,0.18)' : '#dbeafe', text: '#2563eb' };
    case 'ready_for_pickup':
      return { bg: isDark ? 'rgba(16,185,129,0.2)' : '#d1fae5', text: '#059669' };
    case 'picked_up':
      return { bg: isDark ? 'rgba(100,116,139,0.22)' : '#f1f5f9', text: '#64748b' };
    case 'rejected':
    case 'cancelled':
      return { bg: isDark ? 'rgba(239,68,68,0.18)' : '#fee2e2', text: '#dc2626' };
    default:
      return { bg: isDark ? 'rgba(255,255,255,0.08)' : '#f1f5f9', text: '#64748b' };
  }
}

export default function PointsShopScreen() {
  const { colors, isDark } = useThemeColor();
  const { t, language, dateLocale } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute();
  const { user } = useAuth();
  const { refreshFeatures } = useAppConfig();
  const isEn = language === 'en';
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const layout = useMemo(() => {
    const isCompact = screenWidth < 360;
    const horizontalPadding = isCompact ? 12 : 16;
    const gridGap = isCompact ? 8 : 12;
    const numColumns = screenWidth >= 720 ? 4 : screenWidth >= 540 ? 3 : 2;
    const cardWidth = Math.floor(
      (screenWidth - horizontalPadding * 2 - gridGap * (numColumns - 1)) / numColumns
    );
    const cardImageHeight = Math.round(Math.min(190, Math.max(132, cardWidth * 0.92)));
    return {
      isCompact,
      horizontalPadding,
      gridGap,
      numColumns,
      cardWidth,
      cardImageHeight,
    };
  }, [screenWidth]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [shopEnabled, setShopEnabled] = useState(true);
  const [wallet, setWallet] = useState(null);
  const [items, setItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [recentAdjustments, setRecentAdjustments] = useState([]);

  const [shopSection, setShopSection] = useState(
    route.params?.initialSection === 'cosmetics' ? 'cosmetics' : 'merch'
  );
  const [activeTab, setActiveTab] = useState('catalog');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [activeItem, setActiveItem] = useState(null);

  const [cosmetics, setCosmetics] = useState([]);
  const [selectedCosmeticType, setSelectedCosmeticType] = useState('all');
  const [activeCosmetic, setActiveCosmetic] = useState(null);

  const [infoModalVisible, setInfoModalVisible] = useState(false);

  useEffect(() => {
    if (route.params?.initialSection === 'cosmetics' || route.params?.initialSection === 'merch') {
      setShopSection(route.params.initialSection);
    }
  }, [route.params?.initialSection]);

  const loadData = useCallback(async (isPull = false) => {
    if (!isPull) setLoading(true);
    try {
      const [catalogRes, cosmeticsRes, ordersRes, walletRes] = await Promise.all([
        api.get('/api/merch/catalog'),
        api.get('/api/cosmetics/catalog').catch(() => ({ data: { items: [] } })),
        api.get('/api/merch/orders/mine').catch(() => ({ data: [] })),
        api.get('/api/merch/wallet').catch(() => ({ data: null })),
      ]);
      const data = catalogRes?.data || {};
      setShopEnabled(data.shop_enabled !== false);
      setItems(Array.isArray(data.items) ? data.items : []);
      setCosmetics(Array.isArray(cosmeticsRes?.data?.items) ? cosmeticsRes.data.items : []);
      setWallet(walletRes?.data || data.wallet || cosmeticsRes?.data?.wallet || null);
      setRecentAdjustments(
        Array.isArray(walletRes?.data?.recent_adjustments)
          ? walletRes.data.recent_adjustments
          : []
      );
      setOrders(Array.isArray(ordersRes?.data) ? ordersRes.data : []);
    } catch (err) {
      console.error('[PointsShop] Load error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData(false);
    }, [loadData])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([loadData(true), refreshFeatures()]);
  }, [loadData, refreshFeatures]);

  const filteredItems = useMemo(() => {
    if (selectedCategory === 'all') return items;
    return items.filter((item) => item.category === selectedCategory);
  }, [items, selectedCategory]);

  const filteredCosmetics = useMemo(() => {
    if (selectedCosmeticType === 'all') return cosmetics;
    return cosmetics.filter((item) => item.type === selectedCosmeticType);
  }, [cosmetics, selectedCosmeticType]);

  const activeOrdersCount = useMemo(
    () => orders.filter((o) => ['pending', 'in_production', 'ready_for_pickup'].includes(o.status)).length,
    [orders]
  );

  const handleCancelOrder = (order) => {
    Alert.alert(
      t('merch.orders.cancelTitle'),
      t('merch.orders.cancelBody', { pts: order.points_spent }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('merch.orders.cancelConfirm'),
          style: 'destructive',
          onPress: async () => {
            try {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              await api.post(`/api/merch/orders/${order.id}/cancel`);
              Toast.show({
                type: 'success',
                text1: t('common.success'),
                text2: t('merch.orders.cancelSuccess'),
              });
              loadData(true);
            } catch (err) {
              Alert.alert(
                t('common.error'),
                err.response?.data?.error || t('merch.orders.cancelError')
              );
            }
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <ScreenContainer>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </ScreenContainer>
    );
  }

  if (!shopEnabled) {
    return (
      <ScreenContainer scrollable={false}>
        <ScrollView
          contentContainerStyle={styles.center}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
        >
          <EmptyState
            icon="storefront-outline"
            title={t('merch.catalog.closedTitle')}
            subtitle={t('merch.catalog.closedSub')}
          />
        </ScrollView>
      </ScreenContainer>
    );
  }

  const availablePoints = wallet?.available_points ?? 0;

  return (
    <ScreenContainer scrollable={false}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingHorizontal: layout.horizontalPadding,
            paddingBottom: Math.max(insets.bottom + 24, 34),
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
        }
      >
        {/* Wallet Hero Card */}
        <View style={styles.walletCard}>
          <View style={styles.walletTopRow}>
            <View>
              <Text style={styles.walletEyebrow}>{t('merch.wallet.availableLabel')}</Text>
              <View style={styles.walletBalanceRow}>
                <Text style={styles.walletBalance}>{availablePoints}</Text>
                <Text style={styles.walletUnit}>{t('merch.ptsUnit')}</Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.infoIconBtn}
              onPress={() => setInfoModalVisible(true)}
              hitSlop={10}
            >
              <Ionicons name="help-circle-outline" size={24} color="#38BDF8" />
            </TouchableOpacity>
          </View>

          <View style={styles.walletStatsRow}>
            <View style={styles.walletStatItem}>
              <Text
                style={styles.walletStatLabel}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {t('merch.wallet.earnedLabel')}
              </Text>
              <Text
                style={styles.walletStatValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {wallet?.total_earned ?? 0} {t('merch.ptsUnit')}
              </Text>
            </View>
            <View style={styles.walletStatDivider} />
            <View style={styles.walletStatItem}>
              <Text
                style={styles.walletStatLabel}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {t('merch.wallet.spentLabel')}
              </Text>
              <Text
                style={styles.walletStatValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {wallet?.spent_points ?? 0} {t('merch.ptsUnit')}
              </Text>
            </View>
            <View style={styles.walletStatDivider} />
            <View style={styles.walletStatItem}>
              <Text
                style={styles.walletStatLabel}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {t('merch.wallet.hoursLabel')}
              </Text>
              <Text
                style={styles.walletStatValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {wallet?.eligible_hours ?? 0}h
              </Text>
            </View>
          </View>
        </View>

        {/* Primary Section Switch: Merch Fizic vs Personalizare Profil */}
        <View style={styles.sectionSwitchTrack}>
          <TouchableOpacity
            style={[styles.sectionSwitchBtn, shopSection === 'merch' && styles.sectionSwitchBtnActive]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setShopSection('merch');
            }}
            activeOpacity={0.85}
          >
            <Ionicons
              name="bag-handle-outline"
              size={16}
              color={shopSection === 'merch' ? '#fff' : colors.textSecondary}
            />
            <Text
              style={[styles.sectionSwitchText, shopSection === 'merch' && styles.sectionSwitchTextActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
            >
              {t('merch.cosmetics.sections.merch')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.sectionSwitchBtn, shopSection === 'cosmetics' && styles.sectionSwitchBtnActive]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setShopSection('cosmetics');
            }}
            activeOpacity={0.85}
          >
            <Text
              style={[styles.sectionSwitchText, shopSection === 'cosmetics' && styles.sectionSwitchTextActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
            >
              {t('merch.cosmetics.sections.cosmetics')}
            </Text>
          </TouchableOpacity>
        </View>

        {shopSection === 'merch' ? (
          <>
            {/* Sub-Tabs for Merch */}
            <View style={styles.tabTrack}>
          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'catalog' && styles.tabBtnActive]}
            onPress={() => setActiveTab('catalog')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="grid-outline"
              size={16}
              color={activeTab === 'catalog' ? colors.primary : colors.textSecondary}
            />
            <Text
              style={[styles.tabText, activeTab === 'catalog' && styles.tabTextActive]}
              numberOfLines={1}
            >
              {t('merch.tabs.catalog')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'orders' && styles.tabBtnActive]}
            onPress={() => setActiveTab('orders')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="receipt-outline"
              size={16}
              color={activeTab === 'orders' ? colors.primary : colors.textSecondary}
            />
            <Text
              style={[styles.tabText, activeTab === 'orders' && styles.tabTextActive]}
              numberOfLines={1}
            >
              {t('merch.tabs.myOrders')}
            </Text>
            {activeOrdersCount > 0 && (
              <View style={styles.tabCountBadge}>
                <Text style={styles.tabCountText}>{activeOrdersCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {activeTab === 'catalog' ? (
          <>
            {/* Category Filter Pills */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.catRow}
            >
              {CATEGORY_KEYS.map((cat) => {
                const selected = selectedCategory === cat;
                return (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.catPill, selected && styles.catPillActive]}
                    onPress={() => setSelectedCategory(cat)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.catPillText, selected && styles.catPillTextActive]}>
                      {t(`merch.categories.${cat}`)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {filteredItems.length === 0 ? (
              <EmptyState
                icon="cube-outline"
                title={t('merch.catalog.emptyTitle')}
                subtitle={t('merch.catalog.emptySub')}
              />
            ) : (
              <View style={[styles.grid, { gap: layout.gridGap }]}>
                {filteredItems.map((item) => {
                  const thumb = resolveImageUrl(
                    (Array.isArray(item.images) && item.images[0]) || item.image_url
                  );
                  const affordable = availablePoints >= item.points_cost;
                  const progressPct = item.points_cost > 0
                    ? Math.min(100, Math.round((availablePoints / item.points_cost) * 100))
                    : 100;
                  const missingPts = Math.max(0, item.points_cost - availablePoints);
                  const firstLock = !item.eligible && item.reasons?.[0]
                    ? (isEn ? item.reasons[0].message_en : item.reasons[0].message_ro)
                    : null;

                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={[styles.card, { width: layout.cardWidth }]}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setActiveItem(item);
                      }}
                      activeOpacity={0.85}
                    >
                      <View style={[styles.cardImageWrap, { height: layout.cardImageHeight }]}>
                        {thumb ? (
                          <>
                            <Image
                              source={{ uri: thumb }}
                              style={styles.cardImageBackdrop}
                              resizeMode="cover"
                              blurRadius={16}
                            />
                            <View style={styles.cardImageScrim} />
                            <Image source={{ uri: thumb }} style={styles.cardImage} resizeMode="contain" />
                          </>
                        ) : (
                          <View style={styles.cardImagePlaceholder}>
                            <Ionicons name="gift-outline" size={34} color={colors.primary} />
                          </View>
                        )}
                        {!!item.badge_tag && (
                          <View style={styles.cardBadge}>
                            <Text style={styles.cardBadgeText} numberOfLines={1}>
                              {item.badge_tag}
                            </Text>
                          </View>
                        )}
                        {item.engraving_mode && item.engraving_mode !== 'none' && (
                          <View style={styles.engraveIconPill}>
                            <Ionicons name="create-outline" size={12} color="#fff" />
                          </View>
                        )}
                      </View>

                      <View style={styles.cardBody}>
                        <Text style={styles.cardTitle} numberOfLines={2}>
                          {item.title}
                        </Text>

                        <View style={styles.cardPriceRow}>
                          <Text style={styles.cardPrice}>
                            {item.points_cost} {t('merch.ptsUnit')}
                          </Text>
                          {item.user_pending_count > 0 && (
                            <View style={styles.pendingMiniPill}>
                              <Text style={styles.pendingMiniText}>
                                {t('merch.catalog.pendingBadge')}
                              </Text>
                            </View>
                          )}
                        </View>

                        {/* Progress bar */}
                        <View style={styles.progressTrack}>
                          <View
                            style={[
                              styles.progressFill,
                              {
                                width: `${progressPct}%`,
                                backgroundColor: affordable ? '#10b981' : colors.primary,
                              },
                            ]}
                          />
                        </View>

                        {firstLock ? (
                          <Text style={styles.cardSubLocked} numberOfLines={1}>
                            {firstLock}
                          </Text>
                        ) : affordable ? (
                          <Text style={styles.cardSubReady} numberOfLines={1}>
                            {t('merch.catalog.readyToRedeem')}
                          </Text>
                        ) : (
                          <Text style={styles.cardSubMissing} numberOfLines={1}>
                            {t('merch.catalog.needMorePts', { count: missingPts })}
                          </Text>
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </>
        ) : (
          <View style={styles.ordersSection}>
            <View style={styles.monthlyNotice}>
              <Ionicons name="information-circle-outline" size={18} color={colors.primary} />
              <Text style={styles.monthlyNoticeText}>{t('merch.orders.monthlyInfo')}</Text>
            </View>

            {orders.length === 0 ? (
              <EmptyState
                icon="receipt-outline"
                title={t('merch.orders.emptyTitle')}
                subtitle={t('merch.orders.emptySub')}
              />
            ) : (
              orders.map((order) => {
                const stColors = getStatusColors(order.status, isDark);
                const thumb = resolveImageUrl(order.item_image_snapshot);
                const optsText = Array.isArray(order.selected_options) && order.selected_options.length > 0
                  ? order.selected_options.map((o) => `${o.group_label}: ${o.label || o.value}`).join(' • ')
                  : null;
                const dateStr = order.created_at
                  ? format(new Date(String(order.created_at).replace(' ', 'T')), 'dd MMM yyyy', { locale: dateLocale })
                  : '';

                return (
                  <View key={order.id} style={styles.orderCard}>
                    <View style={styles.orderTopRow}>
                      {thumb ? (
                        <Image source={{ uri: thumb }} style={styles.orderThumb} />
                      ) : (
                        <View style={styles.orderThumbPlaceholder}>
                          <Ionicons name="gift-outline" size={22} color={colors.primary} />
                        </View>
                      )}
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.orderTitle} numberOfLines={2}>
                          {order.item_title_snapshot}
                        </Text>
                        <Text style={styles.orderDate}>
                          {dateStr} • {order.points_spent} {t('merch.ptsUnit')}
                        </Text>
                        {!!optsText && (
                          <Text style={styles.orderOpts} numberOfLines={2}>
                            {optsText}
                          </Text>
                        )}
                        {!!order.engraving_text && (
                          <Text style={styles.orderEngraving} numberOfLines={1}>
                            {t('merch.orders.engravingPrefix')} „{order.engraving_text}”
                          </Text>
                        )}
                      </View>
                      <View style={[styles.statusBadge, { backgroundColor: stColors.bg }]}>
                        <Text
                          style={[styles.statusBadgeText, { color: stColors.text }]}
                          numberOfLines={1}
                        >
                          {t(`merch.orders.status.${order.status}`)}
                        </Text>
                      </View>
                    </View>

                    {!!order.admin_note && (
                      <View style={styles.adminNoteBox}>
                        <Text style={styles.adminNoteText}>
                          {t('merch.orders.adminNotePrefix')} {order.admin_note}
                        </Text>
                      </View>
                    )}

                    {order.can_cancel && (
                      <TouchableOpacity
                        style={styles.cancelOrderBtn}
                        onPress={() => handleCancelOrder(order)}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="close-circle-outline" size={16} color="#ef4444" />
                        <Text style={styles.cancelOrderText}>{t('merch.orders.cancelBtn')}</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })
            )}
          </View>
        )}
          </>
        ) : (
          /* Section 2: Personalizare Profil (Steam Style) */
          <View>
            <View style={styles.cosmeticIntroBanner}>
              <Ionicons name="color-wand-outline" size={18} color={colors.primary} />
              <Text style={styles.cosmeticIntroText}>
                {t('merch.cosmetics.shop.subtitle')}
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.catRow}
            >
              {COSMETIC_TYPE_FILTERS.map((f) => {
                const selected = selectedCosmeticType === f.key;
                return (
                  <TouchableOpacity
                    key={f.key}
                    style={[styles.catPill, selected && styles.catPillActive, { flexDirection: 'row', alignItems: 'center', gap: 5 }]}
                    onPress={() => setSelectedCosmeticType(f.key)}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={f.icon}
                      size={14}
                      color={selected ? '#fff' : colors.textSecondary}
                    />
                    <Text style={[styles.catPillText, selected && styles.catPillTextActive]}>
                      {t(`merch.cosmetics.types.${f.key}`)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {filteredCosmetics.length === 0 ? (
              <EmptyState
                icon="color-palette-outline"
                title={t('merch.cosmetics.shop.emptyTitle')}
                subtitle={t('merch.cosmetics.shop.emptySub')}
              />
            ) : (
              <View style={[styles.grid, { gap: layout.gridGap }]}>
                {filteredCosmetics.map((cosItem) => {
                  const rarity = getRarityMeta(cosItem.rarity);
                  const cost = parseInt(cosItem.points_cost, 10) || 0;
                  const affordable = availablePoints >= cost;
                  const progressPct = cost > 0
                    ? Math.min(100, Math.round((availablePoints / cost) * 100))
                    : 100;
                  const missingPts = Math.max(0, cost - availablePoints);
                  const label = isEn ? cosItem.name_en || cosItem.name : cosItem.name;
                  const previewHeight = Math.round(Math.min(142, Math.max(100, layout.cardWidth * 0.66)));
                  const framePreviewSize = Math.round(Math.min(60, Math.max(42, previewHeight * 0.45)));
                  const themePal = cosItem.type === 'profile_theme' ? resolveThemePalette(cosItem) : null;

                  return (
                    <TouchableOpacity
                      key={cosItem.key}
                      style={[
                        styles.card,
                        {
                          width: layout.cardWidth,
                          borderColor: cosItem.equipped
                            ? '#10b981'
                            : rarity.border,
                        },
                      ]}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setActiveCosmetic(cosItem);
                      }}
                      activeOpacity={0.86}
                    >
                      <View style={[styles.rarityTopStripe, { backgroundColor: rarity.color }]} />

                      <View style={[styles.cosmeticPreviewBox, { height: previewHeight }]}>
                        {cosItem.type === 'profile_background' ? (
                          <View style={[StyleSheet.absoluteFill, { backgroundColor: '#060913' }]}>
                            <ProfileBackgroundLayer
                              background={cosItem}
                              width={layout.cardWidth}
                              height={previewHeight}
                              compact
                              animated={false}
                            />
                          </View>
                        ) : cosItem.type === 'avatar_frame' ? (
                          <View
                            style={{
                              width: '100%',
                              height: '100%',
                              backgroundColor: '#070D1A',
                              justifyContent: 'center',
                              alignItems: 'center',
                            }}
                          >
                            <FramedAvatar
                              uri={user?.avatar_url}
                              size={framePreviewSize}
                              borderRadius={Math.round(framePreviewSize * 0.31)}
                              frame={cosItem}
                              showFrameBadge
                              animated={false}
                            />
                          </View>
                        ) : cosItem.type === 'profile_effect' ? (
                          <View style={styles.effectPreviewStage}>
                            <ProfileEffectOverlay
                              effect={cosItem}
                              width={layout.cardWidth}
                              height={previewHeight}
                              compact
                              animated={false}
                            />
                          </View>
                        ) : cosItem.type === 'profile_title' ? (
                          <View style={styles.titlePreviewStage}>
                            <ProfileTitlePill title={cosItem} size={layout.isCompact ? 'xs' : 'sm'} animated={false} />
                          </View>
                        ) : themePal ? (
                          <View
                            style={{
                              width: '100%',
                              height: '100%',
                              backgroundColor: themePal.canvas || '#0F172A',
                              padding: layout.isCompact ? 8 : 10,
                              justifyContent: 'space-between',
                            }}
                          >
                            {/* Mini Profile Mockup inside Theme Card */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 }}>
                              <View
                                style={{
                                  width: layout.isCompact ? 20 : 24,
                                  height: layout.isCompact ? 20 : 24,
                                  borderRadius: 7,
                                  backgroundColor: themePal.card || '#1E293B',
                                  borderWidth: 1.5,
                                  borderColor: themePal.primary,
                                }}
                              />
                              <View style={{ flex: 1, gap: 4 }}>
                                <View style={{ height: 6, width: '72%', borderRadius: 3, backgroundColor: themePal.nameColor }} />
                                <View style={{ height: 4, width: '48%', borderRadius: 2, backgroundColor: themePal.muted, opacity: 0.7 }} />
                              </View>
                            </View>

                            <View style={{ flexDirection: 'row', gap: 5 }}>
                              <View style={{ flex: 1, height: layout.isCompact ? 18 : 22, borderRadius: 7, backgroundColor: themePal.primary }} />
                              <View
                                style={{
                                  flex: 1,
                                  height: layout.isCompact ? 18 : 22,
                                  borderRadius: 7,
                                  backgroundColor: themePal.card || '#1E293B',
                                  borderWidth: 1,
                                  borderColor: themePal.border,
                                }}
                              />
                            </View>

                            {/* 4-Color Swatch Strip */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                              {[themePal.canvas, themePal.card, themePal.primary, themePal.accent]
                                .filter(Boolean)
                                .slice(0, 4)
                                .map((sw, idx) => (
                                  <View
                                    key={`${sw}-${idx}`}
                                    style={{
                                      flex: 1,
                                      height: 8,
                                      borderRadius: 4,
                                      backgroundColor: sw,
                                      borderWidth: 0.8,
                                      borderColor: 'rgba(255,255,255,0.22)',
                                    }}
                                  />
                                ))}
                            </View>
                          </View>
                        ) : null}

                        <View style={[styles.cardRarityPill, { backgroundColor: 'rgba(15,23,42,0.82)' }]}>
                          <Text
                            style={[styles.cardRarityText, { color: rarity.color }]}
                            maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                          >
                            {t(rarity.labelKey)}
                          </Text>
                        </View>

                        {cosItem.equipped ? (
                          <View style={[styles.stateCornerPill, { backgroundColor: '#10b981' }]}>
                            <Ionicons name="checkmark" size={11} color="#fff" />
                          </View>
                        ) : cosItem.owned ? (
                          <View style={[styles.stateCornerPill, { backgroundColor: '#0284c7' }]}>
                            <Ionicons name="checkmark-done" size={11} color="#fff" />
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.cardBody}>
                        <Text
                          style={styles.cardTitle}
                          numberOfLines={2}
                          maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                        >
                          {label}
                        </Text>

                        <View style={styles.cardPriceRow}>
                          <Text
                            style={styles.cardPrice}
                            numberOfLines={1}
                            maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                          >
                            {cost} {t('merch.ptsUnit')}
                          </Text>
                          {cosItem.equipped ? (
                            <View style={[styles.ownedMiniPill, { backgroundColor: 'rgba(16,185,129,0.16)' }]}>
                              <Text
                                style={[styles.ownedMiniText, { color: '#10b981' }]}
                                numberOfLines={1}
                                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                              >
                                {t('merch.cosmetics.shop.equippedBadge')}
                              </Text>
                            </View>
                          ) : cosItem.owned ? (
                            <View style={[styles.ownedMiniPill, { backgroundColor: 'rgba(2,132,199,0.16)' }]}>
                              <Text
                                style={[styles.ownedMiniText, { color: '#0284c7' }]}
                                numberOfLines={1}
                                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                              >
                                {t('merch.cosmetics.shop.ownedBadge')}
                              </Text>
                            </View>
                          ) : null}
                        </View>

                        {!cosItem.owned && (
                          <View style={styles.progressTrack}>
                            <View
                              style={[
                                styles.progressFill,
                                {
                                  width: `${progressPct}%`,
                                  backgroundColor: affordable ? '#10b981' : rarity.color,
                                },
                              ]}
                            />
                          </View>
                        )}

                        <Text
                          style={
                            cosItem.equipped || cosItem.owned || affordable
                              ? styles.cardSubReady
                              : styles.cardSubMissing
                          }
                          numberOfLines={1}
                          maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                        >
                          {cosItem.equipped
                            ? t('merch.cosmetics.shop.equippedBadge')
                            : cosItem.owned
                              ? t('merch.cosmetics.shop.equipBtn')
                              : affordable
                                ? t('merch.catalog.readyToRedeem')
                                : t('merch.cosmetics.shop.needMorePts', { count: missingPts })}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>
        )}

        <Text style={styles.disclaimerFooter}>
          {t('merch.wallet.disclaimer', { date: wallet?.start_date || '2026-09-01' })}
        </Text>
      </ScrollView>

      {/* Item Detail / Redeem Modal */}
      <MerchItemModal
        visible={!!activeItem}
        item={activeItem}
        wallet={wallet}
        onClose={() => setActiveItem(null)}
        onOrderSuccess={() => loadData(true)}
        onNavigateVerify={() => navigation.navigate('HomeTabs', { screen: 'StudentVerification' })}
      />

      {/* Cosmetic Live Preview & Unlock Modal */}
      <CosmeticPreviewModal
        visible={!!activeCosmetic}
        item={activeCosmetic}
        wallet={wallet}
        onClose={() => setActiveCosmetic(null)}
        onSuccess={() => loadData(true)}
      />

      {/* Info Modal */}
      <Modal
        visible={infoModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setInfoModalVisible(false)}
      >
        <View style={styles.infoOverlay}>
          <View style={[styles.infoCard, { maxHeight: screenHeight * 0.84 }]}>
            <View style={styles.infoHeader}>
              <Text style={styles.infoTitle}>{t('merch.wallet.infoTitle')}</Text>
              <TouchableOpacity onPress={() => setInfoModalVisible(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} style={{ flexShrink: 1 }}>
              <View style={{ gap: 10 }}>
                <Text style={styles.infoRule}>
                  {t('merch.wallet.infoRule1', {
                    rate: wallet?.points_per_hour ?? 10,
                    multiplier: wallet?.multiplier ?? 1,
                    date: wallet?.start_date || '2026-09-01',
                  })}
                </Text>
                <Text style={styles.infoRule}>{t('merch.wallet.infoRule2')}</Text>
                <Text style={styles.infoRule}>{t('merch.wallet.infoRule3')}</Text>
                <Text style={styles.infoRule}>{t('merch.wallet.infoRule4')}</Text>

                {recentAdjustments.length > 0 && (
                  <View style={styles.adjSection}>
                    <Text style={styles.adjTitle}>{t('merch.wallet.adjustmentsTitle')}</Text>
                    {recentAdjustments.slice(0, 5).map((adj) => (
                      <View key={adj.id} style={styles.adjRow}>
                        <Text style={styles.adjReason} numberOfLines={1}>
                          {adj.reason}
                        </Text>
                        <Text
                          style={[
                            styles.adjDelta,
                            { color: adj.points_delta >= 0 ? '#10b981' : '#ef4444' },
                          ]}
                        >
                          {adj.points_delta >= 0 ? `+${adj.points_delta}` : adj.points_delta}{' '}
                          {t('merch.ptsUnit')}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </ScrollView>

            <TouchableOpacity
              style={styles.infoOkBtn}
              onPress={() => setInfoModalVisible(false)}
            >
              <Text style={styles.infoOkText}>{t('common.ok')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const createStyles = (colors, isDark) =>
  StyleSheet.create({
    center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
    scrollContent: { padding: 16, paddingBottom: 34 },
    walletCard: {
      backgroundColor: '#0F172A',
      borderRadius: 20,
      padding: 18,
      marginBottom: 14,
      borderWidth: 1,
      borderColor: 'rgba(56, 189, 248, 0.25)',
    },
    walletTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
    },
    walletEyebrow: {
      color: '#94A3B8',
      fontSize: 12,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    walletBalanceRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 6,
      marginTop: 4,
    },
    walletBalance: {
      color: '#F8FAFC',
      fontSize: 34,
      fontWeight: '900',
    },
    walletUnit: {
      color: '#38BDF8',
      fontSize: 16,
      fontWeight: '800',
    },
    infoIconBtn: {
      padding: 4,
    },
    walletStatsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 14,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: 'rgba(255,255,255,0.12)',
    },
    walletStatItem: { flex: 1, alignItems: 'center' },
    walletStatLabel: { color: '#94A3B8', fontSize: 11, fontWeight: '600' },
    walletStatValue: { color: '#F8FAFC', fontSize: 13.5, fontWeight: '800', marginTop: 2 },
    walletStatDivider: {
      width: StyleSheet.hairlineWidth,
      height: 24,
      backgroundColor: 'rgba(255,255,255,0.14)',
    },
    sectionSwitchTrack: {
      flexDirection: 'row',
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#E2E8F0',
      borderRadius: 16,
      padding: 4,
      gap: 4,
      marginBottom: 12,
    },
    sectionSwitchBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 8,
      paddingVertical: 10,
      borderRadius: 12,
    },
    sectionSwitchBtnActive: {
      backgroundColor: colors.primary,
    },
    sectionSwitchText: {
      fontSize: 13.5,
      fontWeight: '800',
      color: colors.textSecondary,
      flexShrink: 1,
    },
    sectionSwitchTextActive: {
      color: '#fff',
    },
    cosmeticIntroBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      backgroundColor: isDark ? 'rgba(56,189,248,0.12)' : '#e0f2fe',
      borderRadius: 14,
      padding: 11,
      marginBottom: 12,
    },
    cosmeticIntroText: {
      flex: 1,
      fontSize: 12.5,
      color: isDark ? '#bae6fd' : '#0369a1',
      lineHeight: 17,
      fontWeight: '600',
    },
    rarityTopStripe: {
      height: 3,
      width: '100%',
    },
    cosmeticPreviewBox: {
      width: '100%',
      backgroundColor: isDark ? '#0B1220' : '#0F172A',
      justifyContent: 'center',
      alignItems: 'center',
      position: 'relative',
      overflow: 'hidden',
    },
    effectPreviewStage: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: '#060B18',
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 10,
    },
    effectPreviewLabel: {
      color: 'rgba(255,255,255,0.72)',
      fontSize: 11.5,
      fontWeight: '800',
      textAlign: 'center',
    },
    titlePreviewStage: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: '#0B1120',
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 10,
    },
    themePreviewStage: {
      ...StyleSheet.absoluteFillObject,
      justifyContent: 'center',
      alignItems: 'center',
      gap: 10,
    },
    themeSwatchLg: {
      width: 44,
      height: 44,
      borderRadius: 15,
      borderWidth: 2,
      justifyContent: 'center',
      alignItems: 'center',
    },
    themeBarRow: {
      flexDirection: 'row',
      gap: 6,
    },
    themeBarDot: {
      width: 14,
      height: 6,
      borderRadius: 3,
    },
    cardRarityPill: {
      position: 'absolute',
      top: 7,
      left: 7,
      paddingHorizontal: 7,
      paddingVertical: 2.5,
      borderRadius: 6,
    },
    cardRarityText: {
      fontSize: 9.5,
      fontWeight: '800',
      textTransform: 'uppercase',
    },
    stateCornerPill: {
      position: 'absolute',
      top: 7,
      right: 7,
      width: 20,
      height: 20,
      borderRadius: 10,
      justifyContent: 'center',
      alignItems: 'center',
    },
    ownedMiniPill: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
    },
    ownedMiniText: {
      fontSize: 9.5,
      fontWeight: '800',
    },
    tabTrack: {
      flexDirection: 'row',
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#E2E8F0',
      borderRadius: 14,
      padding: 4,
      gap: 4,
      marginBottom: 14,
    },
    tabBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 6,
      paddingVertical: 10,
      borderRadius: 11,
    },
    tabBtnActive: {
      backgroundColor: colors.card,
    },
    tabText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.textSecondary,
      flexShrink: 1,
    },
    tabTextActive: {
      color: colors.primary,
      fontWeight: '800',
    },
    tabCountBadge: {
      backgroundColor: colors.primary,
      borderRadius: 10,
      minWidth: 20,
      height: 20,
      paddingHorizontal: 6,
      justifyContent: 'center',
      alignItems: 'center',
    },
    tabCountText: { color: '#fff', fontSize: 11, fontWeight: '800' },
    catRow: { gap: 8, paddingBottom: 14 },
    catPill: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 20,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
    },
    catPillActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    catPillText: { fontSize: 13, fontWeight: '700', color: colors.textSecondary },
    catPillTextActive: { color: '#fff' },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'flex-start',
      gap: 12,
    },
    card: {
      width: '48%',
      backgroundColor: colors.card,
      borderRadius: 16,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
    },
    cardImageWrap: {
      width: '100%',
      height: 125,
      backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#f8fafc',
      position: 'relative',
      overflow: 'hidden',
    },
    cardImageBackdrop: {
      ...StyleSheet.absoluteFillObject,
      transform: [{ scale: 1.08 }],
    },
    cardImageScrim: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: isDark ? 'rgba(15, 23, 42, 0.42)' : 'rgba(255, 255, 255, 0.22)',
    },
    cardImage: { width: '100%', height: '100%' },
    cardImagePlaceholder: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    cardBadge: {
      position: 'absolute',
      top: 8,
      left: 8,
      maxWidth: '75%',
      backgroundColor: 'rgba(15, 23, 42, 0.85)',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 7,
    },
    cardBadgeText: { color: '#fbbf24', fontSize: 10.5, fontWeight: '800' },
    engraveIconPill: {
      position: 'absolute',
      bottom: 8,
      right: 8,
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: 'rgba(2, 132, 199, 0.9)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    cardBody: { padding: 11 },
    cardTitle: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.textPrimary,
      minHeight: 36,
    },
    cardPriceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 6,
      gap: 4,
    },
    cardPrice: {
      fontSize: 14,
      fontWeight: '900',
      color: isDark ? '#38BDF8' : '#0284c7',
    },
    pendingMiniPill: {
      backgroundColor: 'rgba(245,158,11,0.16)',
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
    },
    pendingMiniText: { fontSize: 9.5, fontWeight: '800', color: '#d97706' },
    progressTrack: {
      height: 5,
      borderRadius: 3,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
      overflow: 'hidden',
      marginTop: 8,
      marginBottom: 5,
    },
    progressFill: { height: '100%', borderRadius: 3 },
    cardSubReady: { fontSize: 11, fontWeight: '700', color: '#10b981' },
    cardSubMissing: { fontSize: 11, fontWeight: '600', color: colors.textSecondary },
    cardSubLocked: { fontSize: 11, fontWeight: '700', color: '#d97706' },
    ordersSection: { gap: 12 },
    monthlyNotice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: isDark ? 'rgba(2,132,199,0.14)' : '#e0f2fe',
      borderRadius: 12,
      padding: 11,
    },
    monthlyNoticeText: {
      flex: 1,
      fontSize: 12.5,
      color: isDark ? '#bae6fd' : '#0369a1',
      lineHeight: 17,
    },
    orderCard: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 13,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
      gap: 10,
    },
    orderTopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
    orderThumb: { width: 52, height: 52, borderRadius: 11, backgroundColor: '#0f172a' },
    orderThumbPlaceholder: {
      width: 52,
      height: 52,
      borderRadius: 11,
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
      justifyContent: 'center',
      alignItems: 'center',
    },
    orderTitle: { fontSize: 14.5, fontWeight: '800', color: colors.textPrimary },
    orderDate: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
    orderOpts: { fontSize: 12, color: colors.textPrimary, marginTop: 3, fontWeight: '600' },
    orderEngraving: { fontSize: 12, color: colors.primary, marginTop: 2, fontWeight: '700' },
    statusBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, flexShrink: 0, maxWidth: '44%' },
    statusBadgeText: { fontSize: 11, fontWeight: '800' },
    adminNoteBox: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
      borderRadius: 10,
      padding: 9,
    },
    adminNoteText: { fontSize: 12, color: colors.textSecondary },
    cancelOrderBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 8,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: 'rgba(239,68,68,0.35)',
    },
    cancelOrderText: { fontSize: 12.5, fontWeight: '800', color: '#ef4444' },
    disclaimerFooter: {
      fontSize: 11.5,
      color: colors.textSecondary,
      textAlign: 'center',
      marginTop: 22,
      lineHeight: 16,
      paddingHorizontal: 10,
    },
    infoOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.55)',
      justifyContent: 'center',
      padding: 20,
    },
    infoCard: {
      backgroundColor: colors.card,
      borderRadius: 20,
      padding: 18,
      gap: 10,
      maxWidth: 440,
      width: '100%',
      alignSelf: 'center',
    },
    infoHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 4,
    },
    infoTitle: { fontSize: 17, fontWeight: '900', color: colors.textPrimary },
    infoRule: { fontSize: 13.5, color: colors.textSecondary, lineHeight: 19 },
    adjSection: {
      marginTop: 6,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
      gap: 6,
    },
    adjTitle: { fontSize: 13, fontWeight: '800', color: colors.textPrimary },
    adjRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
    adjReason: { flex: 1, fontSize: 12.5, color: colors.textSecondary },
    adjDelta: { fontSize: 12.5, fontWeight: '800' },
    infoOkBtn: {
      marginTop: 8,
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 11,
      alignItems: 'center',
    },
    infoOkText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  });
