import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Animated,
  Image,
  Easing,
  Linking,
  Alert,
} from 'react-native';
import { BlurView } from 'expo-blur';
import Ionicons from '@expo/vector-icons/Ionicons';
import NetInfo from '@react-native-community/netinfo';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../features/Auth/AuthContext';
import { useThemeColor } from '../../constants/useThemeColor';
import { DrawerActions, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../../services/api';
import { useTutorial } from '../../features/Tutorial/TutorialContext';
import { useTranslation } from '../../i18n/LanguageContext';
import { useResponsiveLayout, MAX_UI_FONT_SCALE } from '../../utils/responsive';

let cachedGreeting = null;
let lastHour = null;
let lastGreetingLang = null;

const getGreeting = (t, language) => {
  const date = new Date();
  const hour = date.getHours();
  const day = date.getDate();
  const month = date.getMonth() + 1;

  if (cachedGreeting && lastHour === hour && lastGreetingLang === language) return cachedGreeting;

  lastHour = hour;
  lastGreetingLang = language;
  let key = 'afternoon';

  if (month === 1 && day === 1) key = 'newYear';
  else if (month === 3 && day === 8) key = 'womensDay';
  else if (month === 4 && day === 1) key = 'aprilFools';
  else if (month === 12 && day === 25) key = 'christmas';
  else if (month === 12 && day === 31) key = 'newYearsEve';
  else if (hour >= 0 && hour < 5) key = 'lateNight';
  else if (hour >= 5 && hour < 9) key = 'earlyMorning';
  else if (hour >= 9 && hour < 12) key = 'morning';
  else if (hour >= 12 && hour < 14) key = 'noon';
  else if (hour >= 14 && hour < 18) key = 'afternoon';
  else if (hour >= 18 && hour < 21) key = 'evening';
  else key = 'night';

  const msgs = t(`navigation.header.greetings.${key}`);
  const list = Array.isArray(msgs) && msgs.length > 0 ? msgs : ['Hello,'];
  cachedGreeting = list[Math.floor(Math.random() * list.length)];
  return cachedGreeting;
};

const getTimeIcon = () => {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'sunny-outline';
  if (hour >= 12 && hour < 18) return 'sunny-outline';
  if (hour >= 18 && hour < 21) return 'partly-sunny-outline';
  return 'moon-outline';
};

export default function CustomHeader({
  title,
  showRole = true,
  isHidden = false,
  isGuestMode = false,
  isMainFeedHeader = false,
}) {
  const { user } = useAuth();
  const isGuest = isGuestMode || !user;
  const { colors, isDark } = useThemeColor();
  const { t, language } = useTranslation();
  const STANDARD_BLUE = colors.primary;
  const navigation = useNavigation();
  const { insets, isCompact } = useResponsiveLayout();
  const { registerTarget } = useTutorial() || {};
  const qrRef = useRef(null);
  const avatarRef = useRef(null);

  useEffect(() => {
    // Înregistrăm țintele tutorialului DOAR din antetul ecranului principal (nu din Headerele sertarului/Profile)
    if (isMainFeedHeader && registerTarget) {
      if (qrRef.current) registerTarget('qr', qrRef);
      if (avatarRef.current) registerTarget('avatar', avatarRef);
    }
  }, [isMainFeedHeader, registerTarget]);

  const handleSendFeedback = async () => {
    const email = 'developers@osace.ro';
    const subject = encodeURIComponent(t('map.feedback.subject'));
    const body = encodeURIComponent(t('map.feedback.body'));

    const mailtoUrl = `mailto:${email}?subject=${subject}&body=${body}`;

    try {
      const supported = await Linking.canOpenURL(mailtoUrl);
      if (supported) {
        await Linking.openURL(mailtoUrl);
      } else {
        Alert.alert(
          t('map.feedback.alertTitle'),
          t('map.feedback.noMailBody', { email }),
          [{ text: t('common.ok') }]
        );
      }
    } catch (err) {
      Alert.alert(
        t('map.feedback.alertTitle'),
        t('map.feedback.fallbackMailBody', { email }),
        [{ text: t('common.ok') }]
      );
    }
  };

  const isAdmin = user?.role === 'admin';
  const isCoordonator = user?.role === 'coordonator';

  let roleText = t('common.roles.voluntar');
  let roleColor = STANDARD_BLUE;
  if (isAdmin) { roleText = t('common.roles.admin'); roleColor = '#E74C3C'; }
  else if (isCoordonator) { roleText = t('common.roles.coordonator'); roleColor = '#F39C12'; }

  // Track network connectivity
  const [isConnected, setIsConnected] = useState(true);

  // Subtle entrance animation
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(-6)).current;

  // Slide up and fade transitions when transitioning to sub-screens
  const slideUpAnim = useRef(new Animated.Value(0)).current;
  const opacityAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 350, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 90, friction: 12, useNativeDriver: true }),
    ]).start();
  }, []);

  useEffect(() => {
    const duration = isHidden ? 150 : 220;
    Animated.parallel([
      Animated.timing(opacityAnim, {
        toValue: isHidden ? 0 : 1,
        duration,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1),
        useNativeDriver: true,
      }),
      Animated.timing(slideUpAnim, {
        toValue: isHidden ? -160 : 0,
        duration,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1),
        useNativeDriver: true,
      }),
    ]).start();
  }, [isHidden]);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(state => {
      // Connects if isConnected is true and internetReachable is not false
      const online = state.isConnected !== false && state.isInternetReachable !== false;
      setIsConnected(online);
    });
    return () => unsubscribe();
  }, []);

  const avatarUri = user?.avatar_url
    ? `${api.defaults.baseURL}${user.avatar_url}`
    : null;

  const paddingTop = Platform.OS === 'android'
    ? (insets?.top || 25) + 12
    : Math.max(insets?.top || 0, 12);

  const combinedOpacity = Animated.multiply(fadeAnim, opacityAnim);

  return (
    <Animated.View
      pointerEvents={isHidden ? 'none' : 'auto'}
      style={[
        styles.wrapper,
        { 
          opacity: combinedOpacity, 
          transform: [
            { translateY: slideAnim },
            { translateY: slideUpAnim }
          ]
        }
      ]}
    >
      {/* ── Blurred frosted glass base ── */}
      <BlurView
        intensity={isDark ? 55 : 70}
        tint={isDark ? 'dark' : 'light'}
        style={[styles.blurContainer, { paddingTop }]}
      >
        {/* Tinted overlay on top of blur for depth */}
        <View style={[
          styles.tintOverlay,
          {
            backgroundColor: isDark
              ? 'rgba(18,18,22,0.55)'
              : 'rgba(255,255,255,0.55)',
          }
        ]} />

        {/* Content row */}
        {isGuest ? (
          <View style={[styles.contentRow, isCompact && { paddingHorizontal: 14 }]}>
            {/* Left: Back button + title */}
            <View style={styles.headerLeftGuest}>
              <TouchableOpacity
                onPress={() => {
                  if (navigation?.canGoBack()) {
                    navigation.goBack();
                  } else {
                    navigation.navigate('Login');
                  }
                }}
                style={[styles.guestBackBtn, {
                  backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
                  borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.07)',
                }]}
                activeOpacity={0.7}
              >
                <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
              <Text
                style={[styles.headerTitleBig, { color: colors.textPrimary, marginLeft: 10, flexShrink: 1 }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {title || t('navigation.screens.map')}
              </Text>
            </View>

            {/* Right: Feedback button */}
            <View style={styles.headerRight}>
              <TouchableOpacity
                onPress={handleSendFeedback}
                style={[styles.feedbackBtn, {
                  backgroundColor: isDark ? `${colors.primary}26` : `${colors.primary}1A`,
                  borderColor: isDark ? `${colors.primary}4D` : `${colors.primary}40`,
                }]}
                activeOpacity={0.7}
              >
                <Ionicons name="mail-outline" size={17} color={STANDARD_BLUE} style={{ marginRight: 6 }} />
                <Text
                  style={[styles.feedbackBtnText, { color: STANDARD_BLUE }]}
                  maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                >
                  {t('navigation.header.feedbackBtn')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={[styles.contentRow, isCompact && { paddingHorizontal: 14 }]}>
            {/* Left: greeting + name + role sau 3 linii (meniu) + titlu */}
            <View style={[styles.headerLeft, isCompact && { paddingRight: 8 }]}>
              {title ? (
                <View style={styles.titleWithMenuRow}>
                  <TouchableOpacity
                    onPress={() => {
                      try {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      } catch {}
                      navigation.dispatch(DrawerActions.toggleDrawer());
                    }}
                    style={[
                      styles.headerMenuBtn,
                      isCompact && styles.headerMenuBtnCompact,
                      {
                        backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
                        borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.07)',
                      },
                    ]}
                    activeOpacity={0.7}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel={t('navigation.header.openDrawerLabel')}
                  >
                    <Ionicons name="menu-outline" size={isCompact ? 20 : 22} color={colors.textPrimary} />
                  </TouchableOpacity>
                  <Text
                    style={[
                      styles.headerTitleWithMenu,
                      isCompact && { fontSize: 18 },
                      { color: colors.textPrimary },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.72}
                    maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                  >
                    {title}
                  </Text>
                </View>
              ) : (
                <>
                  <View style={styles.greetingRow}>
                    <Ionicons name={getTimeIcon()} size={12} color={roleColor} style={{ marginRight: 5 }} />
                    <Text
                      style={[styles.greetingText, { color: roleColor }]}
                      numberOfLines={1}
                      maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                    >
                      {getGreeting(t, language).toUpperCase()}
                    </Text>
                  </View>
                  <Text
                    style={[styles.headerTitleBig, isCompact && { fontSize: 22, lineHeight: 26 }, { color: colors.textPrimary }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                    maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                  >
                    {user?.display_name || user?.first_name || t('common.userFallback')}
                  </Text>
                  {showRole && (
                    <View style={[styles.roleTag, {
                      backgroundColor: roleColor + '18',
                      borderColor: roleColor + '35',
                    }]}>
                      <View style={[styles.roleDot, { backgroundColor: roleColor }]} />
                      <Text
                        style={[styles.roleText, { color: roleColor }]}
                        numberOfLines={1}
                        maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                      >
                        {roleText}
                      </Text>
                    </View>
                  )}
                </>
              )}
            </View>

            {/* Right: QR scan + notifications + avatar */}
            <View style={[styles.headerRight, isCompact && { gap: 7 }]}>
              <TouchableOpacity
                ref={qrRef}
                collapsable={false}
                onLayout={() => {
                  if (isMainFeedHeader && qrRef.current && registerTarget) {
                    registerTarget('qr', qrRef);
                  }
                }}
                onPress={() => navigation.navigate('ScanScreen', {})}
                style={[
                  styles.iconButton,
                  isCompact && styles.iconButtonCompact,
                  {
                    backgroundColor: isDark ? `${colors.primary}26` : `${colors.primary}1A`,
                    borderColor: isDark ? `${colors.primary}4D` : `${colors.primary}33`,
                  },
                ]}
                activeOpacity={0.7}
              >
                <Ionicons name="qr-code-outline" size={isCompact ? 18 : 20} color={STANDARD_BLUE} />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => navigation.navigate('NotificationHistory')}
                style={[
                  styles.iconButton,
                  isCompact && styles.iconButtonCompact,
                  {
                    backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
                    borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.07)',
                  },
                ]}
                activeOpacity={0.7}
              >
                <Ionicons name="notifications-outline" size={isCompact ? 18 : 20} color={colors.textPrimary} />
              </TouchableOpacity>

              <TouchableOpacity
                ref={avatarRef}
                collapsable={false}
                onLayout={() => {
                  if (isMainFeedHeader && avatarRef.current && registerTarget) {
                    registerTarget('avatar', avatarRef);
                  }
                }}
                onPress={() => navigation.dispatch(DrawerActions.toggleDrawer())}
                style={styles.avatarButton}
                activeOpacity={0.8}
              >
                {avatarUri ? (
                  <Image
                    source={{ uri: avatarUri }}
                    style={[
                      styles.avatarImg,
                      isCompact && styles.avatarCompact,
                      { borderColor: roleColor + '60' },
                    ]}
                  />
                ) : (
                  <View style={[
                    styles.avatarFallback,
                    isCompact && styles.avatarCompact,
                    {
                      backgroundColor: roleColor + '22',
                      borderColor: roleColor + '45',
                      justifyContent: 'center',
                      alignItems: 'center',
                    },
                  ]}>
                    <Text style={[styles.avatarInitial, { color: roleColor }]} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                      {(user?.display_name || user?.first_name || 'U')[0].toUpperCase()}
                    </Text>
                  </View>
                )}
                <View 
                  style={[
                    styles.onlineDot, 
                    { 
                      backgroundColor: isConnected ? '#2ecc71' : '#e74c3c',
                      borderColor: isDark ? '#111' : '#fff' 
                    }
                  ]} 
                />
              </TouchableOpacity>
            </View>
          </View>
        )}
        </BlurView>

        {/* ── Bottom separator: role-colored accent line only ── */}
        <View style={styles.separatorStack}>
          <View style={[styles.separatorAccent, { backgroundColor: roleColor }]} />
        </View>
      </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    zIndex: 10,
  },
  blurContainer: {
    overflow: 'hidden',
    paddingBottom: 0,
  },
  tintOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
  },

  // Left
  headerLeft: {
    flex: 1,
    minWidth: 0,
    paddingRight: 12,
  },
  titleWithMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  headerMenuBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  headerMenuBtnCompact: {
    width: 36,
    height: 36,
    borderRadius: 11,
    marginRight: 8,
  },
  headerTitleWithMenu: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
  },
  greetingText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
  },
  headerTitleBig: {
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -0.5,
    lineHeight: 30,
  },
  roleTag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
    gap: 5,
  },
  roleDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  roleText: {
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },

  // Right
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerLeftGuest: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  guestBackBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  feedbackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  feedbackBtnText: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  iconButtonCompact: {
    width: 36,
    height: 36,
    borderRadius: 11,
  },
  avatarButton: {
    position: 'relative',
  },
  avatarImg: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 2,
  },
  avatarFallback: {
    width: 42,
    height: 42,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
  },
  avatarCompact: {
    width: 36,
    height: 36,
    borderRadius: 11,
  },
  avatarInitial: {
    fontSize: 17,
    fontWeight: '900',
  },
  onlineDot: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2.5,
  },

  // Separator stack at the bottom of the header
  separatorStack: {
    height: 1.5,
    overflow: 'hidden',
  },
  separatorAccent: {
    flex: 1,
    opacity: 0.55,
  },
});
