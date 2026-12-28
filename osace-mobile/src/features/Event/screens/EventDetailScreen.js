import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react'; 
import Toast from 'react-native-toast-message';
import { 
  View, 
  Text, 
  StyleSheet, 
  ScrollView, 
  ActivityIndicator, 
  Alert, 
  TouchableOpacity,
  Platform,
  Image,
  Animated,
  Easing
} from 'react-native';
import { useRoute, useNavigation, useFocusEffect } from '@react-navigation/native';
import api from '../../../services/api';
import screenCache from '../../../services/screenCache';
import Ionicons from '@expo/vector-icons/Ionicons';
import { format } from 'date-fns';
import RenderHtml from 'react-native-render-html';

import { useThemeColor } from '../../../constants/useThemeColor';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';
import { useTranslation } from '../../../i18n/LanguageContext';
import { useResponsiveLayout, MAX_UI_FONT_SCALE } from '../../../utils/responsive';
import FramedAvatar from '../../Cosmetics/components/FramedAvatar';
import ProfileTitlePill from '../../Cosmetics/components/ProfileTitlePill';
import { matchRoomFromLocation } from '../../Map/data/buildingData';
import { getFloorLabel } from '../../Map/components/FloorSelector';

const SkeletonAvatar = ({ colors }) => {
  const opacity = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.7,
          duration: 800,
          useNativeDriver: true,
          easing: Easing.inOut(Easing.ease),
        }),
        Animated.timing(opacity, {
          toValue: 0.3,
          duration: 800,
          useNativeDriver: true,
          easing: Easing.inOut(Easing.ease),
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View style={{ 
      width: 44, height: 44, borderRadius: 22, 
      backgroundColor: colors.textSecondary, 
      opacity, marginLeft: -15, borderWidth: 2, borderColor: colors.card
    }} />
  );
};

export default function EventDetailScreen() {
  const route = useRoute();
  const navigation = useNavigation();
  const { eventId } = route.params;
  const { width, insets, isSmallPhone, isCompact, horizontalPadding } = useResponsiveLayout();
  const { colors, isDark } = useThemeColor();
  const { t, dateLocale } = useTranslation();

  const [eventData, setEventData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [attendees, setAttendees] = useState([]);
  const [loadingAttendees, setLoadingAttendees] = useState(true);
  const [showVerifyPrompt, setShowVerifyPrompt] = useState(false);

  const CATEGORY_TAGS = {
    sedinta: { label: t('common.categories.sedinta'), color: '#3498db' },
    social: { label: t('common.categories.social'), color: '#27ae60' },
    proiect: { label: t('common.categories.proiect'), color: '#f39c12' },
    default: { label: t('events.categoryDefault'), color: colors.textSecondary }
  };

  const memoizedDescription = useMemo(() => ({
    html: eventData?.description || t('events.detail.noDescriptionHtml')
  }), [eventData?.description, t]);

  const matchedMapRoom = useMemo(
    () => matchRoomFromLocation(eventData?.location),
    [eventData?.location]
  );

  const handleAttend = async () => {
    try {
      setActionLoading(true);
      const response = await api.post(`/api/events/${eventId}/attend`);
      setEventData(prev => ({
        ...prev,
        is_attending: true,
        participant_count: Number(prev.participant_count || 0) + 1,
        confirmation_status: 'pending' 
      }));
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      Toast.show({
        type: 'success', text1: t('events.detail.registerSuccessTitle'),
        text2: t('events.detail.registerSuccessBody'), visibilityTime: 3000,
      });
      screenCache.invalidate('home_events');
      screenCache.invalidate('my_events');
      fetchAttendees(); 
    } catch (error) {
      const errCode = error.response?.data?.error;
      if (errCode === 'student_not_verified') {
        // Show a non-disruptive in-screen notification instead of a blocking alert
        setShowVerifyPrompt(true);
      } else {
        const errMsg = error.response?.data?.error || error.response?.data?.message || t('events.detail.registerError');
        Alert.alert(t('common.error'), errMsg);
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleUnattend = async () => {
    Alert.alert(
      t('events.detail.unattendTitle'), t('events.detail.unattendConfirm'),
      [
        { text: t('common.cancel'), style: "cancel" },
        { 
          text: t('events.detail.unattendAction'), style: "destructive",
          onPress: async () => {
            try {
              setActionLoading(true);
              await api.post(`/api/events/${eventId}/unattend`);
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setEventData(prev => ({
                ...prev, is_attending: false,
                participant_count: Math.max(0, Number(prev.participant_count || 0) - 1),
                confirmation_status: null 
              }));
              Toast.show({ type: 'info', text1: t('events.detail.unattendSuccessTitle'), text2: t('events.detail.unattendSuccessBody'), visibilityTime: 3000 });
              screenCache.invalidate('home_events');
              screenCache.invalidate('my_events');
              fetchAttendees();
            } catch (error) {
              const errorMessage = error.response?.data?.message || error.response?.data?.error || t('events.detail.serverError');
              Alert.alert(t('common.error'), errorMessage);
            } finally {
              setActionLoading(false);
            }
          }
        }
      ]
    );
  };

  const fetchEventDetails = async () => {
    try {
      const response = await api.get(`/api/events/${eventId}`);
      setEventData({
        ...response.data,
        participant_count: Number(response.data?.participant_count || 0),
      });
    } catch (error) {
      Alert.alert(t('common.error'), t('events.detail.loadError'));
      navigation.goBack();
    }
  };

  const fetchAttendees = async () => {
    try {
      setLoadingAttendees(true);
      const response = await api.get(`/api/events/${eventId}/attendees`);
      setAttendees(response.data);
    } catch (error) {
      console.error(error);
    } finally {
      setLoadingAttendees(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      Promise.all([fetchEventDetails(), fetchAttendees()]).finally(() => setLoading(false));
    }, [eventId])
  );

  const styles = useMemo(() => createStyles(colors, isDark, insets), [colors, isDark, insets]);

  const InfoCardItem = ({ icon, label, value, avatarUrl, avatarFrame, profileTitle }) => (
    <View style={styles.infoCardItem}>
      <View style={[styles.infoIconWrapper, (avatarUrl || avatarFrame) && { backgroundColor: 'transparent', width: 'auto', height: 'auto' }]}>
        {avatarUrl || avatarFrame ? (
          <FramedAvatar
            uri={avatarUrl}
            size={36}
            borderRadius={18}
            frame={avatarFrame}
            showFrameBadge={false}
            animated={false}
            fallbackIcon="person"
            fallbackIconSize={18}
            fallbackColor={colors.primary}
            avatarBorderWidth={1}
            avatarBorderColor={colors.border}
            innerBg={colors.card}
          />
        ) : (
          <Ionicons name={icon} size={20} color={colors.primary} />
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={styles.infoLabel}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
          maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
        >
          {label}
        </Text>
        <Text
          style={styles.infoValue}
          numberOfLines={2}
          maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
        >
          {value}
        </Text>
        {!!profileTitle && (
          <ProfileTitlePill title={profileTitle} size="xs" style={{ alignSelf: 'flex-start', marginTop: 3 }} />
        )}
      </View>
    </View>
  );

  if (loading || !eventData) return <ScreenContainer loading={true} />;

  const safeEndTime = eventData.end_time.replace(' ', 'T');
  const safeStartTime = eventData.start_time.replace(' ', 'T');

  const {
    title,
    location,
    category,
    coordinator_name,
    coordinator_avatar,
    coordinator_frame,
    coordinator_frame_key,
    coordinator_title,
    coordinator_title_key,
    duration_hours,
    hours_multiplier,
    is_attending,
    confirmation_status,
  } = eventData;
  const tag = CATEGORY_TAGS[category] || CATEGORY_TAGS.default;
  const multValue = Number(hours_multiplier || 1);
  const hasBonusMultiplier = Number.isFinite(multValue) && multValue > 1;
  const multLabel = hasBonusMultiplier
    ? (Number.isInteger(multValue) ? String(multValue) : String(Math.round(multValue * 100) / 100))
    : '1';
  const baseDurationNum = Number(duration_hours || 0);
  const effectiveHoursNum = Math.round(baseDurationNum * multValue * 100) / 100;
  const baseDurationLabel = Number.isInteger(baseDurationNum) ? String(baseDurationNum) : String(Math.round(baseDurationNum * 100) / 100);
  const effectiveHoursLabel = Number.isInteger(effectiveHoursNum) ? String(effectiveHoursNum) : String(effectiveHoursNum);
  const isEventOver = new Date(safeEndTime) < new Date();
  const startTimeFmt = format(new Date(safeStartTime), 'dd MMM, HH:mm', { locale: dateLocale });
  const endTimeFmt = format(new Date(safeEndTime), 'HH:mm', { locale: dateLocale });

  let bannerStyle = styles.statusPending;
  let bannerIcon = "time";
  let bannerColor = "#f39c12";
  let bannerText = t('events.detail.statusPending');

  if (confirmation_status === 'checked_in') {
    if (isEventOver) {
      bannerStyle = styles.statusCheckedIn;
      bannerIcon = "checkmark-circle-outline";
      bannerColor = "#27ae60";
      bannerText = t('events.detail.statusCheckedInOver');
    } else {
      bannerStyle = styles.statusCheckedIn;
      bannerIcon = "walk";
      bannerColor = "#3498db";
      bannerText = t('events.detail.statusCheckedIn');
    }
  } else if (confirmation_status === 'absent') {
    bannerStyle = styles.statusMissed;
    bannerIcon = "close-circle";
    bannerColor = "#e74c3c";
    bannerText = t('events.detail.statusAbsent');
  } else if (confirmation_status === 'attended') {
    bannerStyle = styles.statusAttended;
    bannerIcon = "checkmark-done-circle";
    bannerColor = "#27ae60";
    bannerText = t('events.detail.statusAttended');
  } else if (isEventOver) {
    bannerStyle = styles.statusMissed;
    bannerIcon = "close-circle";
    bannerColor = "#e74c3c";
    bannerText = t('events.detail.statusMissedOver');
  }

  const heroTint = isDark ? tag.color + '25' : tag.color + '15';
  const topBarPaddingTop = Math.max(insets.top, Platform.OS === 'ios' ? 44 : 24) + 6;
  const participantCount = Number(eventData.participant_count || 0);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Fixed Safe-Area Top Bar (never collides with notch, clock or scrolled text) */}
      <View style={{ backgroundColor: colors.background, zIndex: 10 }}>
        <View
          style={[
            styles.fixedTopBar,
            {
              backgroundColor: heroTint,
              paddingTop: topBarPaddingTop,
              paddingHorizontal: horizontalPadding,
            },
          ]}
        >
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            hitSlop={8}
          >
            <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
          <View style={styles.topBarBadges}>
            <View style={[styles.tagContainer, { backgroundColor: tag.color + '20' }]}>
              <Text
                style={[styles.tagText, { color: tag.color }]}
                numberOfLines={1}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {tag.label}
              </Text>
            </View>
            {hasBonusMultiplier && (
              <View style={styles.topMultiplierPill}>
                <Text
                  style={styles.topMultiplierText}
                  numberOfLines={1}
                  maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                >
                  {t('events.home.multiplierBadge', { mult: multLabel })}
                </Text>
              </View>
            )}
          </View>
        </View>
      </View>

      <ScrollView 
        style={styles.container}
        contentContainerStyle={{ paddingBottom: 240 + Math.max(insets.bottom, 20) }}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        {/* Dynamic Hero Header */}
        <View
          style={[
            styles.heroHeader,
            {
              backgroundColor: heroTint,
              paddingHorizontal: horizontalPadding,
            },
          ]}
        >
          <Text
            style={[
              styles.heroTitle,
              {
                fontSize: isSmallPhone ? 22 : isCompact ? 24 : 28,
                lineHeight: isSmallPhone ? 28 : isCompact ? 30 : 34,
              },
            ]}
            maxFontSizeMultiplier={1.2}
          >
            {title}
          </Text>
        </View>

        {/* Floating Info Grid */}
        <View style={[styles.infoCard, { marginHorizontal: horizontalPadding }]}>
          
          {/* Custom Timeline for "Când" */}
          <View style={styles.timelineContainer}>
            {/* Start Time */}
            <View style={styles.timelineRow}>
              <View style={styles.timelineIconContainer}>
                <View style={[styles.timelineDot, { backgroundColor: '#27ae60' }]} />
              </View>
              <View style={styles.timelineContent}>
                <Text style={styles.timelineLabel} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                  {t('events.detail.startsLabel')}
                </Text>
                <Text style={styles.timelineValue} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                  {format(new Date(safeStartTime), 'dd MMM yyyy, HH:mm', { locale: dateLocale })}
                </Text>
              </View>
            </View>
            
            {/* Dotted Line */}
            <View style={styles.timelineLineContainer}>
              {[1, 2, 3].map((i) => (
                <View key={i} style={[styles.timelineDotSmall, { backgroundColor: colors.border }]} />
              ))}
            </View>

            {/* End Time */}
            <View style={styles.timelineRow}>
              <View style={styles.timelineIconContainer}>
                <View style={[styles.timelineDot, { backgroundColor: '#e74c3c' }]} />
              </View>
              <View style={styles.timelineContent}>
                <Text style={styles.timelineLabel} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                  {t('events.detail.endsLabel')}
                </Text>
                <Text style={styles.timelineValue} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                  {format(new Date(safeEndTime), 'dd MMM yyyy, HH:mm', { locale: dateLocale })}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.horizontalDivider} />
          
          <View style={isCompact ? styles.infoStack : styles.infoRow}>
            <InfoCardItem icon="location-outline" label={t('events.detail.whereLabel')} value={location} />
            {isCompact ? (
              <View style={styles.horizontalDivider} />
            ) : (
              <View style={styles.verticalDivider} />
            )}
            <InfoCardItem
              icon="person-circle-outline"
              label={t('events.detail.coordinatorLabel')}
              value={coordinator_name}
              avatarUrl={coordinator_avatar}
              avatarFrame={coordinator_frame || coordinator_frame_key}
              profileTitle={coordinator_title || coordinator_title_key}
            />
          </View>

          {matchedMapRoom && (
            <>
              <View style={styles.horizontalDivider} />
              <TouchableOpacity
                style={styles.mapShortcutRow}
                activeOpacity={0.78}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  navigation.getParent()?.navigate('Map', {
                    focusRoomCode: matchedMapRoom.code,
                    focusRoomId: matchedMapRoom.id,
                    _ts: Date.now(),
                  });
                }}
              >
                <View style={styles.mapShortcutIconBox}>
                  <Ionicons name="map-outline" size={18} color={colors.primary} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={styles.mapShortcutTitle}
                    numberOfLines={1}
                    maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                  >
                    {t('map.eventPicker.viewOnMap')}
                  </Text>
                  <Text
                    style={styles.mapShortcutSub}
                    numberOfLines={1}
                    maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                  >
                    {matchedMapRoom.code} • {getFloorLabel(matchedMapRoom.floor, t)}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.primary} />
              </TouchableOpacity>
            </>
          )}
        </View>

        {hasBonusMultiplier && baseDurationNum > 0 && (
          <View style={[styles.multiplierBanner, { marginHorizontal: horizontalPadding }]}>
            <View style={styles.multiplierIconWrap}>
              <Ionicons name="flash" size={20} color={isDark ? '#FBBF24' : '#D97706'} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.multiplierBannerTitle} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                {t('events.detail.multiplierTitle', { mult: multLabel })}
              </Text>
              <Text style={styles.multiplierBannerDesc} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                {t('events.detail.multiplierDesc', {
                  duration: baseDurationLabel,
                  effective: effectiveHoursLabel,
                })}
              </Text>
            </View>
          </View>
        )}

        {/* Overlapping Avatar Stack for Attendees */}
        <View style={[styles.attendeesBlock, { paddingHorizontal: horizontalPadding }]}>
          <View style={styles.sectionHeader}>
            <Text
              style={[styles.sectionTitle, { flex: 1, marginRight: 8, marginBottom: 0 }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {t('events.detail.whoAttending')}
            </Text>
            <Text
              style={styles.attendeesCount}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {participantCount === 1
                ? t('events.detail.registeredSingle')
                : t('events.detail.registeredCount', { count: participantCount })}
            </Text>
          </View>
          
          <View style={styles.avatarStackContainer}>
            {loadingAttendees ? (
              <View style={{ flexDirection: 'row', marginLeft: 15 }}>
                <SkeletonAvatar colors={colors} />
                <SkeletonAvatar colors={colors} />
                <SkeletonAvatar colors={colors} />
                <SkeletonAvatar colors={colors} />
              </View>
            ) : attendees.length > 0 ? (
              <View style={{ flexDirection: 'row', marginLeft: 15, alignItems: 'center' }}>
                {attendees.slice(0, 7).map((item, index) => (
                  <TouchableOpacity 
                    key={item.id} 
                    onPress={() => navigation.navigate('PublicProfile', { userId: item.id })}
                    style={{ marginLeft: -15, zIndex: 7 - index }}
                  >
                    <FramedAvatar
                      uri={item.avatar_url}
                      size={40}
                      borderRadius={20}
                      frame={item.avatar_frame || item.avatar_frame_key}
                      showFrameBadge={false}
                      animated={false}
                      fallbackInitial={(item.display_name || '?').charAt(0).toUpperCase()}
                      fallbackColor={colors.textSecondary}
                      fallbackBg={colors.card}
                      fallbackBorderColor={colors.border}
                      avatarBorderWidth={2}
                      avatarBorderColor={colors.card}
                      innerBg={colors.card}
                    />
                  </TouchableOpacity>
                ))}
                {attendees.length > 7 && (
                  <View style={[styles.stackedAvatar, styles.moreAvatar]}>
                    <Text style={styles.moreAvatarText}>+{attendees.length - 7}</Text>
                  </View>
                )}
              </View>
            ) : (
              <Text style={styles.noAttendeesText}>{t('events.detail.beFirst')}</Text>
            )}
          </View>
        </View>

        <View style={[styles.descriptionBlock, { paddingHorizontal: horizontalPadding }]}>
          <Text style={styles.sectionTitle} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>{t('events.detail.aboutTitle')}</Text>
          <View style={{ width: '100%' }}>
            <RenderHtml
              contentWidth={width - horizontalPadding * 2}
              source={memoizedDescription}
              baseStyle={{
                color: colors.textPrimary,
                fontSize: 16,
                lineHeight: 26,
              }}
              tagsStyles={{
                p: { color: colors.textPrimary, marginBottom: 12 },
                strong: { color: colors.textPrimary, fontWeight: 'bold' },
                i: { color: colors.textSecondary, fontStyle: 'italic' },
              }}
            />
          </View>
        </View>
      </ScrollView>

      {/* Glassmorphism Floating Footer */}
      <BlurView 
        intensity={isDark ? 40 : 80} 
        tint={isDark ? 'dark' : 'light'} 
        style={[
          styles.floatingFooter, 
          { 
            paddingHorizontal: horizontalPadding,
            paddingBottom: Math.max(insets.bottom, 20),
            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(255, 255, 255, 0.1)' 
          }
        ]}
      >
        {showVerifyPrompt && (
          <View style={[styles.floatingCard, { backgroundColor: isDark ? 'rgba(230,126,34,0.18)' : '#FEF3E2', borderWidth: 1, borderColor: 'rgba(230,126,34,0.35)', marginBottom: 12 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
              <Ionicons name="shield-half-outline" size={20} color="#E67E22" />
              <Text style={[styles.statusBannerText, { color: '#E67E22' }]}>{t('common.verificationGate.title')}</Text>
            </View>
            <Text style={{ fontSize: 13, color: isDark ? '#f0c080' : '#7D4E0A', lineHeight: 19, marginBottom: 12 }}>
              {t('events.detail.verifyDescription')}
            </Text>
            <TouchableOpacity
              style={{ backgroundColor: '#E67E22', borderRadius: 12, paddingVertical: 10, alignItems: 'center' }}
              onPress={() => { setShowVerifyPrompt(false); navigation.navigate('StudentVerification'); }}
            >
              <Text style={{ color: 'white', fontWeight: '800', fontSize: 14 }}>{t('events.detail.verifyCta')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {is_attending && (
          <View style={[styles.floatingCard, bannerStyle]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Ionicons name={bannerIcon} size={20} color={bannerColor} />
              <Text style={[styles.statusBannerText, { color: bannerColor }]} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                {bannerText}
              </Text>
            </View>
          </View>
        )}

        {!isEventOver && confirmation_status !== 'attended' && confirmation_status !== 'checked_in' && (
          <TouchableOpacity 
            style={[styles.actionButton, is_attending ? styles.unattendButton : styles.attendButton]} 
            onPress={is_attending ? handleUnattend : handleAttend} 
            disabled={actionLoading}
          >
            {actionLoading ? (
              <ActivityIndicator color={is_attending ? "#e74c3c" : "white"} />
            ) : (
              <>
                <Ionicons name={is_attending ? "close" : "calendar-clear"} size={22} color={is_attending ? "#e74c3c" : "white"} />
                <Text
                  style={[styles.actionButtonText, is_attending && { color: '#e74c3c' }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                >
                  {is_attending ? t('events.detail.leaveButton') : t('events.detail.joinButton')}
                </Text>
              </>
            )}
          </TouchableOpacity>
        )}
      </BlurView>
    </View>
  );
}

const createStyles = (colors, isDark, insets) => StyleSheet.create({
  container: { flex: 1 },
  fixedTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
  },
  mapShortcutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  mapShortcutIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary + '18',
  },
  mapShortcutTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.primary,
  },
  mapShortcutSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  heroHeader: {
    paddingTop: 6,
    paddingBottom: 46,
    paddingHorizontal: 20,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
  },
  backButton: {
    width: 38, height: 38,
    borderRadius: 19,
    backgroundColor: colors.card,
    justifyContent: 'center', alignItems: 'center',
    shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 3, elevation: 3,
  },
  heroTitle: { fontSize: 26, fontWeight: '900', color: colors.textPrimary, lineHeight: 32 },
  tagContainer: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12 },
  tagText: { fontSize: 12, fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: 1 },
  
  infoCard: {
    backgroundColor: colors.card,
    marginHorizontal: 20,
    marginTop: -30,
    borderRadius: 20,
    padding: 15,
    borderWidth: isDark ? 1 : 0,
    borderColor: 'rgba(255,255,255,0.06)',
    shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 8, elevation: 5,
  },
  infoRow: { flexDirection: 'row', alignItems: 'center' },
  infoStack: { flexDirection: 'column' },
  infoCardItem: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingVertical: 5, minWidth: 0 },
  infoIconWrapper: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary + '15', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  infoLabel: { fontSize: 12, color: colors.textSecondary, marginBottom: 2 },
  infoValue: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  verticalDivider: { width: 1, height: '80%', backgroundColor: colors.border, marginHorizontal: 10 },
  horizontalDivider: { height: 1, backgroundColor: colors.border, marginVertical: 10 },
  topBarBadges: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  topMultiplierPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: isDark ? 'rgba(245, 158, 11, 0.24)' : '#FEF3C7',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(245, 158, 11, 0.55)' : '#F59E0B',
  },
  topMultiplierText: {
    fontSize: 11,
    fontWeight: '900',
    color: isDark ? '#FBBF24' : '#B45309',
    letterSpacing: 0.4,
  },
  multiplierBanner: {
    marginTop: 14,
    padding: 14,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: isDark ? 'rgba(245, 158, 11, 0.14)' : '#FFFBEB',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(245, 158, 11, 0.42)' : '#F59E0B',
  },
  multiplierIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: isDark ? 'rgba(245, 158, 11, 0.22)' : '#FEF3C7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  multiplierBannerTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: isDark ? '#FBBF24' : '#B45309',
    marginBottom: 2,
  },
  multiplierBannerDesc: {
    fontSize: 12.5,
    fontWeight: '600',
    color: isDark ? '#FDE68A' : '#92400E',
    lineHeight: 17,
  },
  
  attendeesBlock: { marginTop: 25, paddingHorizontal: 20 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 15 },
  sectionTitle: { fontSize: 22, fontWeight: '900', color: colors.textPrimary, marginBottom: 8 },
  attendeesCount: { fontSize: 14, color: colors.primary, fontWeight: '600', flexShrink: 0 },
  
  avatarStackContainer: { paddingVertical: 10, minHeight: 60 },
  stackedAvatar: { width: 44, height: 44, borderRadius: 22, borderWidth: 3, borderColor: colors.background },
  avatarPlaceholder: { backgroundColor: colors.card, justifyContent: 'center', alignItems: 'center' },
  moreAvatar: { backgroundColor: colors.primary + '20', justifyContent: 'center', alignItems: 'center', marginLeft: -15, zIndex: 0 },
  moreAvatarText: { color: colors.primary, fontSize: 13, fontWeight: 'bold' },
  noAttendeesText: { color: colors.textSecondary, fontStyle: 'italic', marginTop: 10 },
  
  descriptionBlock: { marginTop: 25, paddingHorizontal: 20 },
  
  floatingFooter: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    paddingHorizontal: 20,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: isDark ? 'rgba(255,255,255,0.08)' : colors.border + '50',
  },
  actionButton: { 
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', 
    paddingVertical: 16, borderRadius: 16,
    shadowColor: colors.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 6, elevation: 6,
  },
  attendButton: { backgroundColor: colors.primary },
  unattendButton: { backgroundColor: colors.card, borderWidth: 1.5, borderColor: '#e74c3c', shadowOpacity: 0, elevation: 0 },
  actionButtonText: { color: 'white', fontSize: 16, fontWeight: 'bold', marginLeft: 8, flexShrink: 1 },
  
  floatingCard: {
    padding: 15,
    borderRadius: 16,
    marginBottom: 15,
    borderWidth: isDark ? 1 : 0,
    borderColor: 'rgba(255,255,255,0.05)',
    shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3,
  },
  statusPending: { backgroundColor: isDark ? 'rgba(243, 156, 18, 0.2)' : '#FEF9E7', borderWidth: 1, borderColor: 'rgba(243, 156, 18, 0.3)' },
  statusCheckedIn: { backgroundColor: isDark ? 'rgba(52, 152, 219, 0.2)' : '#EBF5FB', borderWidth: 1, borderColor: 'rgba(52, 152, 219, 0.3)' }, 
  statusAttended: { backgroundColor: isDark ? 'rgba(46, 204, 113, 0.2)' : '#E8F8F5', borderWidth: 1, borderColor: 'rgba(46, 204, 113, 0.3)' },
  statusMissed: { backgroundColor: isDark ? 'rgba(231, 76, 60, 0.2)' : '#FDEDEC', borderWidth: 1, borderColor: 'rgba(231, 76, 60, 0.3)' },
  statusBannerText: { marginLeft: 8, fontWeight: 'bold', fontSize: 14, flexShrink: 1 },
  
  checkoutWarningRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(231, 76, 60, 0.2)' },
  checkoutWarningText: { color: '#e74c3c', fontSize: 11, fontWeight: '600', marginLeft: 5, flex: 1 },

  // Timeline Styles
  timelineContainer: {
    paddingVertical: 5,
    paddingHorizontal: 5,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timelineIconContainer: {
    width: 24,
    alignItems: 'center',
    marginRight: 15,
  },
  timelineDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  timelineContent: {
    flex: 1,
  },
  timelineLabel: {
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: 2,
    textTransform: 'uppercase',
    fontWeight: 'bold',
  },
  timelineValue: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  timelineLineContainer: {
    width: 24,
    alignItems: 'center',
    marginRight: 15,
    paddingVertical: 4,
  },
  timelineDotSmall: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginVertical: 2,
  },
});