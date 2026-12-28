import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ScrollView,
  Share,
  Alert,
  StatusBar,
  Linking,
  Animated,
  Easing,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Line } from 'react-native-svg';
import QRCode from 'react-native-qrcode-svg';
import * as Haptics from 'expo-haptics';
import api from '../../../services/api';
import { useTranslation } from '../../../i18n/LanguageContext';

const OSACE_LOGO = require('../../../assets/osace.png');

export default function VolunteerCardModal({
  visible,
  onClose,
  user,
  roleText,
  totalHours = 0,
  eventsCount = 0,
  rank = null,
  memberSince = '-',
}) {
  const insets = useSafeAreaInsets();
  const { t, translateBadge } = useTranslation();
  const { width, height } = useWindowDimensions();
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [vipMode, setVipMode] = useState(false);
  const [unlockedBanner, setUnlockedBanner] = useState(null);
  const tapCountRef = useRef(0);
  const tapResetTimerRef = useRef(null);
  const bannerTimerRef = useRef(null);
  const claimedWalletSecretRef = useRef(false);
  const logoScaleAnim = useRef(new Animated.Value(1)).current;
  const logoSpinAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.avatar_url]);

  useEffect(() => {
    if (!visible) {
      setVipMode(false);
      setUnlockedBanner(null);
      tapCountRef.current = 0;
      logoScaleAnim.setValue(1);
      logoSpinAnim.setValue(0);
      if (tapResetTimerRef.current) {
        clearTimeout(tapResetTimerRef.current);
        tapResetTimerRef.current = null;
      }
      if (bannerTimerRef.current) {
        clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = null;
      }
    }
    return () => {
      if (tapResetTimerRef.current) {
        clearTimeout(tapResetTimerRef.current);
        tapResetTimerRef.current = null;
      }
      if (bannerTimerRef.current) {
        clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = null;
      }
    };
  }, [visible, logoScaleAnim, logoSpinAnim]);

  const handleLogoTap = useCallback(async () => {
    if (tapResetTimerRef.current) {
      clearTimeout(tapResetTimerRef.current);
    }
    tapResetTimerRef.current = setTimeout(() => {
      tapCountRef.current = 0;
    }, 2500);

    const nextCount = tapCountRef.current + 1;
    tapCountRef.current = nextCount;

    if (nextCount < 7) {
      Haptics.impactAsync(
        nextCount >= 4 ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light
      ).catch(() => {});
      logoScaleAnim.setValue(1);
      Animated.sequence([
        Animated.timing(logoScaleAnim, {
          toValue: 1.16,
          duration: 85,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.spring(logoScaleAnim, {
          toValue: 1,
          friction: 5,
          tension: 160,
          useNativeDriver: true,
        }),
      ]).start();
      return;
    }

    // 7th tap!
    tapCountRef.current = 0;
    clearTimeout(tapResetTimerRef.current);
    tapResetTimerRef.current = null;

    setVipMode(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

    logoSpinAnim.setValue(0);
    logoScaleAnim.setValue(1);
    Animated.parallel([
      Animated.timing(logoSpinAnim, {
        toValue: 1,
        duration: 620,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(logoScaleAnim, {
          toValue: 1.28,
          duration: 160,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.spring(logoScaleAnim, {
          toValue: 1,
          friction: 4,
          tension: 140,
          useNativeDriver: true,
        }),
      ]),
    ]).start();

    if (!claimedWalletSecretRef.current) {
      claimedWalletSecretRef.current = true;
      try {
        const res = await api.post(
          '/api/badges/claim-easter-egg',
          { key: 'SECRET_WALLET_VIP' },
          { _suppressBadgeToast: true }
        );
        if (res?.data?.awarded && res?.data?.unlocked_badge) {
          const badge = res.data.unlocked_badge;
          const translated = translateBadge(badge);
          setUnlockedBanner({
            iconName: badge.icon_name || 'diamond',
            name: translated.name || badge.name,
            subtitle: translated.description || badge.description || '',
          });
          if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
          bannerTimerRef.current = setTimeout(() => {
            setUnlockedBanner(null);
            bannerTimerRef.current = null;
          }, 4200);
          const numericId = parseInt(badge.id, 10);
          if (Number.isInteger(numericId) && numericId > 0) {
            api
              .post('/api/badges/mark-seen', { badgeIds: [numericId] }, { _suppressBadgeToast: true })
              .catch(() => {});
          }
        }
      } catch {
        claimedWalletSecretRef.current = false;
      }
    }
  }, [logoScaleAnim, logoSpinAnim, translateBadge]);

  const logoRotate = logoSpinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const layoutMetrics = useMemo(() => {
    const horizontalPadding = width < 360 ? 14 : 20;
    const cardWidth = Math.min(width - horizontalPadding * 2, 380);
    const isCompact = width < 380 || height < 720;
    const isVeryShort = height < 660;
    const innerPad = isCompact ? 15 : 20;
    const avatarSize = isCompact ? 52 : 60;
    const qrSize = Math.round(
      Math.min(
        Math.max(cardWidth * 0.42, 118),
        isVeryShort ? 124 : isCompact ? 138 : 154
      )
    );

    return {
      horizontalPadding,
      cardWidth,
      isCompact,
      isVeryShort,
      innerPad,
      avatarSize,
      qrSize,
    };
  }, [width, height]);

  const cardData = useMemo(() => {
    const memberId = user?.id || user?.userId || 0;
    const memberCode = `OSACE-${String(memberId).padStart(6, '0')}`;
    const profileUrl = `https://app.osace.ro/profile/${memberId}`;

    const first = (user?.first_name || '').trim();
    const last = (user?.last_name || '').trim();
    let fullName = '';
    if (first && last) {
      fullName = first.toLowerCase() === last.toLowerCase() ? first : `${first} ${last}`;
    } else {
      fullName = first || last;
    }
    if (!fullName) {
      fullName = (user?.display_name || '').trim() || t('profile.wallet.volunteerFallback');
    }

    const rawHandle = (user?.display_name || '').trim();
    const handle = rawHandle && rawHandle.toLowerCase() !== fullName.toLowerCase()
      ? `@${rawHandle}`
      : '';

    const avatarUri = user?.avatar_url ? `${api.defaults.baseURL}${user.avatar_url}` : null;

    const isPrivileged = user?.role === 'admin' || user?.role === 'coordonator';
    const isVerified = isPrivileged || user?.student_verification_status === 'verified';
    const isPending = !isVerified && user?.student_verification_status === 'pending';

    const roleColor = user?.role === 'admin'
      ? '#EF4444'
      : user?.role === 'coordonator'
        ? '#F59E0B'
        : '#38BDF8';

    const shortRoleLabel = user?.role === 'admin'
      ? t('profile.wallet.roleAdmin')
      : user?.role === 'coordonator'
        ? t('profile.wallet.roleCoordinator')
        : String(roleText || t('profile.wallet.roleVolunteer')).toUpperCase();

    const statusMeta = isVerified
      ? { label: t('profile.wallet.statusVerified'), color: '#10B981', icon: 'checkmark-circle' }
      : isPending
        ? { label: t('profile.wallet.statusPending'), color: '#F59E0B', icon: 'time' }
        : { label: t('profile.wallet.statusUnverified'), color: '#94A3B8', icon: 'shield-outline' };

    return {
      memberId,
      memberCode,
      profileUrl,
      fullName,
      handle,
      avatarUri,
      isVerified,
      roleColor,
      shortRoleLabel,
      statusMeta,
    };
  }, [user, roleText, t]);

  const handleOpenProfileWeb = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      await Linking.openURL(cardData.profileUrl);
    } catch {
      Alert.alert(t('common.error'), t('profile.wallet.openWebError'));
    }
  };

  const handleShareProfile = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      await Share.share({
        message: t('profile.wallet.shareMessage', { name: cardData.fullName, url: cardData.profileUrl }),
        url: cardData.profileUrl,
      });
    } catch {
      Alert.alert(t('common.error'), t('profile.wallet.shareError'));
    }
  };

  if (!visible || !user) return null;

  const {
    horizontalPadding,
    cardWidth,
    isCompact,
    innerPad,
    avatarSize,
    qrSize,
  } = layoutMetrics;

  const showAvatarImage = Boolean(cardData.avatarUri && !avatarFailed);
  const avatarRadius = Math.round(avatarSize * 0.31);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <StatusBar barStyle="light-content" />
        {/* Top bar */}
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 14) + 6 }]}>
          <View style={styles.topBarTitleWrap}>
            <Ionicons name="wallet-outline" size={20} color="#38BDF8" />
            <Text style={styles.topBarTitle}>{t('profile.wallet.modalTitle')}</Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
            style={styles.closeBtn}
            activeOpacity={0.75}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close" size={22} color="#F8FAFC" />
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingHorizontal: horizontalPadding,
              paddingBottom: Math.max(insets.bottom, 16) + 18,
            },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Apple / Google Wallet Pass Card */}
          <View
            style={[
              styles.passCard,
              { width: cardWidth },
              vipMode && {
                borderColor: 'rgba(245, 158, 11, 0.72)',
                shadowColor: '#F59E0B',
                shadowOpacity: 0.42,
              },
            ]}
          >
            {/* Decorative metallic sheen blobs */}
            <View
              style={[
                styles.sheenCircleTop,
                { backgroundColor: (vipMode ? '#F59E0B' : cardData.roleColor) + (vipMode ? '2E' : '1F') },
              ]}
            />
            <View
              style={[
                styles.sheenCircleBottom,
                vipMode && { backgroundColor: 'rgba(245, 158, 11, 0.14)' },
              ]}
            />

            {/* Top accent bar */}
            <View
              style={[
                styles.topAccentBar,
                { backgroundColor: vipMode ? '#F59E0B' : cardData.roleColor },
              ]}
            />

            <View style={{ padding: innerPad, paddingBottom: isCompact ? 14 : 18 }}>
              {/* Header row: OSACE Brand + Role pill */}
              <View style={[styles.passBrandRow, { marginBottom: isCompact ? 14 : 18 }]}>
                <View style={styles.brandLeft}>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={handleLogoTap}
                    style={[
                      styles.logoRing,
                      vipMode && {
                        borderColor: 'rgba(245, 158, 11, 0.7)',
                        backgroundColor: 'rgba(245, 158, 11, 0.16)',
                      },
                    ]}
                  >
                    <Animated.View
                      style={{
                        transform: [{ scale: logoScaleAnim }, { rotate: logoRotate }],
                      }}
                    >
                      <Image source={OSACE_LOGO} style={styles.logoImg} resizeMode="contain" />
                    </Animated.View>
                  </TouchableOpacity>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Text style={styles.brandTitle} numberOfLines={1}>O.S.A.C.E.</Text>
                      {vipMode && <Ionicons name="diamond" size={13} color="#F59E0B" />}
                    </View>
                    <Text style={styles.brandSubtitle} numberOfLines={1}>{t('profile.wallet.passSubtitle')}</Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.rolePill,
                    {
                      backgroundColor: cardData.roleColor + '22',
                      borderColor: cardData.roleColor + '55',
                    },
                  ]}
                >
                  <Text style={[styles.rolePillText, { color: cardData.roleColor }]} numberOfLines={1}>
                    {cardData.shortRoleLabel}
                  </Text>
                  {cardData.isVerified && (
                    <Ionicons
                      name="checkmark-circle"
                      size={12}
                      color={cardData.roleColor}
                      style={{ marginLeft: 4 }}
                    />
                  )}
                </View>
              </View>

              {/* Identity section */}
              <View style={[styles.identityRow, { marginBottom: isCompact ? 14 : 18 }]}>
                {showAvatarImage ? (
                  <Image
                    source={{ uri: cardData.avatarUri }}
                    onError={() => setAvatarFailed(true)}
                    style={[
                      styles.avatarImg,
                      {
                        width: avatarSize,
                        height: avatarSize,
                        borderRadius: avatarRadius,
                        borderColor: cardData.roleColor,
                      },
                    ]}
                  />
                ) : (
                  <View
                    style={[
                      styles.avatarFallback,
                      {
                        width: avatarSize,
                        height: avatarSize,
                        borderRadius: avatarRadius,
                        borderColor: cardData.roleColor,
                        backgroundColor: cardData.roleColor + '20',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.avatarInitial,
                        { color: cardData.roleColor, fontSize: Math.round(avatarSize * 0.42) },
                      ]}
                    >
                      {cardData.fullName.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}

                <View style={styles.identityInfo}>
                  <Text
                    style={[styles.memberName, isCompact && { fontSize: 17 }]}
                    numberOfLines={2}
                    adjustsFontSizeToFit
                  >
                    {cardData.fullName}
                  </Text>
                  {!!cardData.handle && (
                    <Text style={styles.memberHandle} numberOfLines={1}>
                      {cardData.handle}
                    </Text>
                  )}
                  <View
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor: cardData.statusMeta.color + '1D',
                        borderColor: cardData.statusMeta.color + '44',
                      },
                    ]}
                  >
                    <Ionicons
                      name={cardData.statusMeta.icon}
                      size={12}
                      color={cardData.statusMeta.color}
                    />
                    <Text style={[styles.statusText, { color: cardData.statusMeta.color }]} numberOfLines={1}>
                      {cardData.statusMeta.label}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Pass fields: Member ID & Member Since */}
              <View style={[styles.fieldsRow, { marginBottom: isCompact ? 12 : 16 }]}>
                <View style={styles.fieldCol}>
                  <Text style={styles.fieldLabel}>{t('profile.wallet.memberIdLabel')}</Text>
                  <Text
                    style={styles.fieldCode}
                    selectable
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {cardData.memberCode}
                  </Text>
                </View>
                <View style={[styles.fieldCol, { alignItems: 'flex-end' }]}>
                  <Text style={styles.fieldLabel}>{t('profile.wallet.memberSinceLabel')}</Text>
                  <Text
                    style={styles.fieldValue}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {memberSince || '—'}
                  </Text>
                </View>
              </View>

              {/* Metrics strip */}
              <View style={[styles.metricsStrip, isCompact && { paddingVertical: 10 }]}>
                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>{t('profile.wallet.totalHoursLabel')}</Text>
                  <Text
                    style={[styles.metricValue, isCompact && { fontSize: 14.5 }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {(Number(totalHours) || 0).toFixed(1)}{t('common.hoursShort')}
                  </Text>
                </View>
                <View style={styles.metricDivider} />
                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>{t('profile.wallet.activitiesLabel')}</Text>
                  <Text
                    style={[styles.metricValue, isCompact && { fontSize: 14.5 }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {eventsCount ?? 0}
                  </Text>
                </View>
                <View style={styles.metricDivider} />
                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>{t('profile.wallet.rankLabel')}</Text>
                  <Text
                    style={[styles.metricValue, isCompact && { fontSize: 14.5 }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {rank ? `#${rank}` : '—'}
                  </Text>
                </View>
              </View>
            </View>

            {/* True dashed perforation divider across Android & iOS */}
            <View style={styles.perforationRow}>
              <View style={styles.notchLeft} />
              <View style={styles.dashedSvgWrap}>
                <Svg width="100%" height={2}>
                  <Line
                    x1="0"
                    y1="1"
                    x2="100%"
                    y2="1"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1.5"
                    strokeDasharray="6,5"
                  />
                </Svg>
              </View>
              <View style={styles.notchRight} />
            </View>

            {/* Google Wallet style embedded crisp white QR card inside dark pass footer */}
            <View
              style={[
                styles.qrFooter,
                {
                  paddingHorizontal: innerPad,
                  paddingTop: isCompact ? 12 : 16,
                  paddingBottom: isCompact ? 14 : 18,
                },
              ]}
            >
              <View style={[styles.qrCardWhite, { padding: isCompact ? 11 : 14 }]}>
                <QRCode
                  value={cardData.profileUrl}
                  size={qrSize}
                  color="#0F172A"
                  backgroundColor="#FFFFFF"
                />
              </View>
              <Text style={styles.qrCaption} numberOfLines={1} adjustsFontSizeToFit>
                {t('profile.wallet.qrCaption')}
              </Text>
              <Text style={styles.qrUrl} numberOfLines={1} adjustsFontSizeToFit>
                app.osace.ro/profile/{cardData.memberId}
              </Text>
            </View>
          </View>

          {/* Bottom actions */}
          <View style={[styles.actionsRow, { width: cardWidth }]}>
            <TouchableOpacity
              style={styles.actionBtnSecondary}
              onPress={handleOpenProfileWeb}
              activeOpacity={0.8}
            >
              <Ionicons name="globe-outline" size={17} color="#E2E8F0" />
              <Text style={styles.actionBtnSecondaryText} numberOfLines={1} adjustsFontSizeToFit>
                {t('profile.wallet.openWebBtn')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionBtnPrimary}
              onPress={handleShareProfile}
              activeOpacity={0.85}
            >
              <Ionicons name="share-social-outline" size={17} color="#FFFFFF" />
              <Text style={styles.actionBtnPrimaryText} numberOfLines={1} adjustsFontSizeToFit>
                {t('profile.wallet.shareProfileBtn')}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>

        {unlockedBanner && (
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => setUnlockedBanner(null)}
            style={[
              styles.inlineBadgeToast,
              { top: Math.max(insets.top, 14) + 52 },
            ]}
          >
            <View style={styles.inlineBadgeIconWrap}>
              <Ionicons name={unlockedBanner.iconName} size={22} color="#F59E0B" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.inlineBadgeEyebrow} numberOfLines={1}>
                {t('common.badges.unlockedTitle')}
              </Text>
              <Text style={styles.inlineBadgeName} numberOfLines={1}>
                {unlockedBanner.name}
              </Text>
              {!!unlockedBanner.subtitle && (
                <Text style={styles.inlineBadgeSub} numberOfLines={2}>
                  {unlockedBanner.subtitle}
                </Text>
              )}
            </View>
          </TouchableOpacity>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 9, 20, 0.97)',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  topBarTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topBarTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#F8FAFC',
    letterSpacing: 0.2,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.12)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 6,
  },
  passCard: {
    backgroundColor: '#0F172A',
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.55,
    shadowRadius: 24,
    elevation: 16,
  },
  sheenCircleTop: {
    position: 'absolute',
    top: -65,
    right: -45,
    width: 190,
    height: 190,
    borderRadius: 95,
  },
  sheenCircleBottom: {
    position: 'absolute',
    top: 130,
    left: -70,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
  },
  topAccentBar: {
    height: 4,
    width: '100%',
  },
  passBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginRight: 8,
  },
  logoRing: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  logoImg: {
    width: 26,
    height: 26,
  },
  brandTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: '#F8FAFC',
    letterSpacing: 1.4,
  },
  brandSubtitle: {
    fontSize: 9,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 1,
    marginTop: 1,
  },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
  },
  rolePillText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  avatarImg: {
    borderWidth: 2,
    backgroundColor: '#1E293B',
    flexShrink: 0,
  },
  avatarFallback: {
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  avatarInitial: {
    fontWeight: '900',
  },
  identityInfo: {
    flex: 1,
    minWidth: 0,
  },
  memberName: {
    fontSize: 19,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  memberHandle: {
    fontSize: 13,
    color: '#94A3B8',
    fontWeight: '600',
    marginTop: 2,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 6,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  fieldsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  fieldCol: {
    flex: 1,
    minWidth: 0,
  },
  fieldLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 1,
    marginBottom: 3,
  },
  fieldCode: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#E2E8F0',
    fontFamily: 'monospace',
    letterSpacing: 0.4,
  },
  fieldValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#E2E8F0',
  },
  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    paddingVertical: 11,
    paddingHorizontal: 6,
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  metricDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  metricLabel: {
    fontSize: 8.5,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.6,
    marginBottom: 3,
  },
  metricValue: {
    fontSize: 15.5,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  perforationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    height: 20,
  },
  notchLeft: {
    width: 11,
    height: 20,
    borderTopRightRadius: 10,
    borderBottomRightRadius: 10,
    backgroundColor: 'rgba(5, 9, 20, 0.97)',
  },
  notchRight: {
    width: 11,
    height: 20,
    borderTopLeftRadius: 10,
    borderBottomLeftRadius: 10,
    backgroundColor: 'rgba(5, 9, 20, 0.97)',
  },
  dashedSvgWrap: {
    flex: 1,
    height: 2,
    justifyContent: 'center',
    marginHorizontal: 6,
  },
  qrFooter: {
    alignItems: 'center',
    backgroundColor: 'rgba(2, 6, 23, 0.42)',
  },
  qrCardWhite: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
  },
  qrCaption: {
    fontSize: 11.5,
    color: '#CBD5E1',
    fontWeight: '600',
    marginTop: 11,
  },
  qrUrl: {
    fontSize: 11.5,
    color: '#F8FAFC',
    fontWeight: '800',
    fontFamily: 'monospace',
    marginTop: 3,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  actionBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  actionBtnSecondaryText: {
    color: '#F1F5F9',
    fontWeight: '700',
    fontSize: 13.5,
  },
  actionBtnPrimary: {
    flex: 1.25,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: '#0284C7',
  },
  actionBtnPrimaryText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13.5,
  },
  inlineBadgeToast: {
    position: 'absolute',
    left: 18,
    right: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#111827',
    borderRadius: 14,
    borderLeftWidth: 6,
    borderLeftColor: '#F59E0B',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.42)',
    paddingVertical: 13,
    paddingHorizontal: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 18,
  },
  inlineBadgeIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  inlineBadgeEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: '#F59E0B',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  inlineBadgeName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#F8FAFC',
    marginTop: 1,
  },
  inlineBadgeSub: {
    fontSize: 12.5,
    color: '#CBD5E1',
    marginTop: 2,
    lineHeight: 16,
  },
});
