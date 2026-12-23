import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, Image, ImageBackground, ScrollView, Modal, Pressable, Linking, Platform, Dimensions, Animated, Easing, PanResponder } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';

import { useAuth } from '../../features/Auth/AuthContext';
import api from '../../services/api';

import { useThemeColor } from '../../constants/useThemeColor';
import ThemeToggleSwitch from '../../components/ThemeToggleSwitch';
import { APP_VERSION, PATCH_NOTES, LEGACY_PATCH_NOTES } from '../../constants/Version';
import { useTutorial } from '../../features/Tutorial/TutorialContext';
import { useTranslation } from '../../i18n/LanguageContext';
import { useAppConfig } from '../../features/Config/AppConfigContext';
import FramedAvatar from '../../features/Cosmetics/components/FramedAvatar';
import ProfileTitlePill from '../../features/Cosmetics/components/ProfileTitlePill';
import { useResponsiveLayout, MAX_UI_FONT_SCALE } from '../../utils/responsive';

export default function CustomDrawerContent(props) {
  const { user, logout } = useAuth();
  const { isSmallPhone } = useResponsiveLayout();
  const drawerAvatarSize = isSmallPhone ? 48 : 54;
  const { colors, isDark, toggleTheme } = useThemeColor();
  const { restart: restartTutorial } = useTutorial() || {};
  const { t, language, setLanguage } = useTranslation();
  const { features } = useAppConfig();

  const STANDARD_BLUE = isDark ? '#4A90E2' : '#1566B9';

  const ROLE_MAP = {
    admin: { label: t('common.roles.admin'), color: '#E74C3C' },
    coordonator: { label: t('common.roles.coordonator'), color: '#F39C12' },
    voluntar: { label: t('common.roles.voluntar'), color: STANDARD_BLUE },
    user: { label: t('common.roles.voluntar'), color: STANDARD_BLUE },
  };
  const roleInfo = ROLE_MAP[user?.role] || { label: t('common.roles.voluntar'), color: STANDARD_BLUE };

  const styles = React.useMemo(() => createStyles(colors, isDark, STANDARD_BLUE), [colors, isDark, STANDARD_BLUE]);

  const [showDevNotes, setShowDevNotes] = React.useState(false);
  const [expandedVersions, setExpandedVersions] = React.useState({});
  const [subsolStage, setSubsolStage] = React.useState(0); // 0 = ascuns, 1 = hint glisat la vedere, 2 = subsol deblocat
  const subsolStageRef = React.useRef(0);
  const lastDragTimeRef = React.useRef(0);
  const scrollViewRef = React.useRef(null);

  const toggleExpandVersion = (ver) => {
    try {
      Haptics.selectionAsync();
    } catch { }
    setExpandedVersions(prev => ({
      ...prev,
      [ver]: !prev[ver]
    }));
  };

  // Gesture tracking: detectează tragerea în sus fix în momentul stretch-ului nativ de Android
  const touchStartYRef = React.useRef(0);
  const isNearBottomRef = React.useRef(false);
  const touchStartNearBottomRef = React.useRef(false);
  const anchorYRef = React.useRef(null);
  const pullDistanceRef = React.useRef(0);
  const currentScrollYRef = React.useRef(0);

  // Animația de gliding (0 = ascuns, 1 = vizibil complet)
  const glideAnim = React.useRef(new Animated.Value(0)).current;

  const updateSubsolStage = (stage) => {
    subsolStageRef.current = stage;
    setSubsolStage(stage);
  };

  const claimEasterEggBadge = async () => {
    try {
      await api.post('/api/badges/claim-easter-egg');
    } catch (error) {
      console.error('Eroare la deblocarea badge-ului de Easter Egg:', error);
    }
  };

  const handleUnlockStage2 = () => {
    if (subsolStageRef.current < 2) {
      updateSubsolStage(2);
      claimEasterEggBadge();
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch { }
      // Glisăm discret doar cât să dezvăluim antetul și prima parte din lista veche (fără să sară direct până jos)
      const targetY = currentScrollYRef.current + 50;
      setTimeout(() => {
        scrollViewRef.current?.scrollTo({ y: targetY, animated: true });
      }, 120);
    }
  };

  const handleScroll = (event) => {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    currentScrollYRef.current = contentOffset.y;
    const distToBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    isNearBottomRef.current = distToBottom <= 45 && contentOffset.y > 10;
  };

  const handleTouchStart = (e) => {
    const y = e.nativeEvent.pageY;
    touchStartYRef.current = y;
    touchStartNearBottomRef.current = isNearBottomRef.current;
    anchorYRef.current = isNearBottomRef.current ? y : null;
    pullDistanceRef.current = 0;
  };

  const handleTouchMove = (e) => {
    const currentY = e.nativeEvent.pageY;

    // Când utilizatorul atinge capătul în timp ce trage, fixăm ancora de tragere
    if (isNearBottomRef.current && anchorYRef.current === null) {
      anchorYRef.current = currentY;
    }

    const baselineY = anchorYRef.current ?? (touchStartNearBottomRef.current ? touchStartYRef.current : null);
    if (baselineY === null) return;

    const pull = baselineY - currentY; // Pozitiv când trage în sus la capăt (în momentul stretch-ului nativ)
    pullDistanceRef.current = pull;

    if (pull > 0 && subsolStageRef.current === 0) {
      // Glisare în timp real fix în momentul în care se produce stretch-ul nativ!
      const progress = Math.min(Math.max(pull / 55, 0), 1);
      glideAnim.setValue(progress);
    }
  };

  const handleTouchEnd = (e) => {
    const currentY = e.nativeEvent.pageY;
    const baselineY = anchorYRef.current ?? (touchStartNearBottomRef.current ? touchStartYRef.current : null);
    const pull = baselineY ? (baselineY - currentY) : pullDistanceRef.current;
    anchorYRef.current = null;

    const wasAtBottom = touchStartNearBottomRef.current || isNearBottomRef.current;

    if (wasAtBottom && pull >= 35) {
      const now = Date.now();
      if (now - lastDragTimeRef.current > 350) {
        lastDragTimeRef.current = now;
        if (subsolStageRef.current === 0) {
          // Primul swipe la capăt → fixează stadiul 1 și arată "Older Patch Notes"
          updateSubsolStage(1);
          Animated.spring(glideAnim, {
            toValue: 1,
            friction: 7,
            tension: 45,
            useNativeDriver: false,
          }).start();
          try {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          } catch { }
          setTimeout(() => {
            scrollViewRef.current?.scrollToEnd({ animated: true });
          }, 120);
        } else if (subsolStageRef.current === 1) {
          // Al doilea swipe la capăt → deblochează subsolul Minecraft
          handleUnlockStage2();
        }
      }
    } else if (subsolStageRef.current === 0) {
      // Dacă nu a tras suficient, glisează lin înapoi
      Animated.timing(glideAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: false,
      }).start();
    }
  };

  // Complementar: detectează swipe-uri rapide (flicks) la capăt
  const handleScrollEndDrag = (event) => {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    const distToBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);

    const now = Date.now();
    if (now - lastDragTimeRef.current < 400) return;

    if (distToBottom <= 45 && contentOffset.y > 10) {
      lastDragTimeRef.current = now;

      if (subsolStageRef.current === 0) {
        updateSubsolStage(1);
        Animated.spring(glideAnim, {
          toValue: 1,
          friction: 7,
          tension: 45,
          useNativeDriver: false,
        }).start();
        try {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        } catch { }
        setTimeout(() => {
          scrollViewRef.current?.scrollToEnd({ animated: true });
        }, 120);
      } else if (subsolStageRef.current === 1) {
        handleUnlockStage2();
      }
    }
  };

  const handleOpenInstagram = async () => {
    const appUrl = 'instagram://user?username=george_1613';
    const webUrl = 'https://www.instagram.com/george_1613/';
    try {
      const supported = await Linking.canOpenURL(appUrl);
      if (supported) {
        await Linking.openURL(appUrl);
      } else {
        await Linking.openURL(webUrl);
      }
    } catch {
      Linking.openURL(webUrl).catch(() => {
        Alert.alert('Eroare', 'Nu s-a putut deschide profilul de Instagram.');
      });
    }
  };

  const handleLogout = () => {
    Alert.alert(
      t('navigation.drawer.logoutTitle'),
      t('navigation.drawer.logoutConfirm'),
      [
        { text: t('common.cancel'), style: "cancel" },
        { text: t('navigation.drawer.logout'), onPress: () => logout(), style: "destructive" }
      ]
    );
  };

  const handleFeedback = (type) => {
    const osInfo = `${Platform.OS} ${Platform.Version}`;
    const email = 'developers@osace.ro';

    let subject, body;

    if (type === 'bug') {
      subject = t('navigation.feedback.bugSubject', { version: APP_VERSION });
      body = [
        '--- Technical Info ---',
        `App Version: ${APP_VERSION}`,
        `OS: ${osInfo}`,
        `User: @${user?.display_name || 'unknown'}`,
        '----------------------',
        '',
        language === 'en' ? 'What happened:' : 'Ce s-a întâmplat:',
        '',
        language === 'en' ? 'Steps to reproduce:' : 'Pași pentru reproducere:',
        '1. ',
        '2. ',
      ].join('\n');
    } else {
      subject = t('navigation.feedback.featureSubject', { version: APP_VERSION });
      body = [
        language === 'en' ? 'Idea / Feature description:' : 'Descrierea ideii / funcționalității dorite:',
        '',
        language === 'en' ? 'Why it would help:' : 'De ce crezi că ar fi utilă:',
        '',
      ].join('\n');
    }

    const mailto = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    Linking.canOpenURL(mailto).then((supported) => {
      if (supported) {
        Linking.openURL(mailto);
      } else {
        Alert.alert(
          t('navigation.feedback.noMailTitle'),
          t('navigation.feedback.noMailBody', { email }),
          [{ text: t('common.ok') }]
        );
      }
    });
  };

  const [showFeedbackMenu, setShowFeedbackMenu] = React.useState(false);

  const currentRouteName = props.state.routeNames[props.state.index];
  const isProfileFocused = currentRouteName === 'Profile';
  const hasSecretSanta = Boolean(features?.secret_santa_enabled);
  const hasAdminStats = user?.role === 'admin' || user?.role === 'coordonator';

  const navigateWithHaptic = (routeName) => {
    try {
      Haptics.selectionAsync();
    } catch {}
    props.navigation.navigate(routeName);
  };

  const DrawerRow = ({ label, icon, activeIcon, navigateTo, accentColor = colors.primary }) => {
    const isFocused = currentRouteName === navigateTo;
    return (
      <TouchableOpacity
        style={[
          styles.drawerRow,
          isFocused && {
            backgroundColor: accentColor + (isDark ? '20' : '12'),
          },
        ]}
        onPress={() => navigateWithHaptic(navigateTo)}
        activeOpacity={0.75}
      >
        <View
          style={[
            styles.rowIconBox,
            {
              backgroundColor: isFocused
                ? accentColor + '26'
                : isDark
                  ? 'rgba(255,255,255,0.06)'
                  : 'rgba(15,23,42,0.05)',
            },
          ]}
        >
          <Ionicons
            name={isFocused ? activeIcon : icon}
            size={18}
            color={isFocused ? accentColor : colors.textSecondary}
          />
        </View>
        <Text
          style={[
            styles.rowLabel,
            isFocused && { color: accentColor, fontWeight: '700' },
          ]}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
        >
          {label}
        </Text>
        {isFocused && (
          <View style={[styles.rowActiveDot, { backgroundColor: accentColor }]} />
        )}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right', 'bottom']}>

      {/* 1. Profile Card Header (Larger Avatar + Full-Width Email) + Single-Row Controls */}
      <View style={styles.header}>
        <TouchableOpacity
          style={[
            styles.profileCard,
            isProfileFocused && {
              borderColor: STANDARD_BLUE + '65',
              backgroundColor: STANDARD_BLUE + (isDark ? '18' : '0D'),
            },
          ]}
          onPress={() => navigateWithHaptic('Profile')}
          activeOpacity={0.8}
        >
          <View style={styles.profileRow}>
            <FramedAvatar
              uri={user?.avatar_url}
              size={drawerAvatarSize}
              borderRadius={Math.round(drawerAvatarSize * 0.31)}
              frame={user?.avatar_frame || user?.avatar_frame_key}
              fallbackIcon="person"
              fallbackIconSize={Math.round(drawerAvatarSize * 0.5)}
              fallbackColor={STANDARD_BLUE}
              fallbackBg={STANDARD_BLUE + '20'}
              animated={false}
              fallbackBorderColor={STANDARD_BLUE + '40'}
              innerBg={colors.card}
              style={{ marginRight: 12 }}
            />
            <View style={styles.profileInfo}>
              <Text
                style={styles.headerName}
                numberOfLines={1}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {user?.display_name || t('common.userFallback')}
              </Text>
              {(user?.profile_title || user?.profile_title_key) && (
                <ProfileTitlePill
                  title={user?.profile_title || user?.profile_title_key}
                  size="xs"
                  animated={false}
                  style={{ alignSelf: 'flex-start', marginTop: 3, maxWidth: '100%' }}
                />
              )}
              <View
                style={[
                  styles.roleBadge,
                  { backgroundColor: roleInfo.color + '20', borderColor: roleInfo.color + '40' },
                ]}
              >
                <Text
                  style={[styles.roleText, { color: roleInfo.color }]}
                  numberOfLines={1}
                  maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                >
                  {roleInfo.label.toUpperCase()}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.emailChevronRow}>
            <Text
              style={styles.headerEmail}
              numberOfLines={1}
              ellipsizeMode="tail"
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {user?.email}
            </Text>
            <Ionicons
              name="chevron-forward"
              size={15}
              color={isProfileFocused ? STANDARD_BLUE : colors.textSecondary}
            />
          </View>
        </TouchableOpacity>

        {/* Single-Row Theme + Language Controls */}
        <View style={styles.headerControlsRow}>
          <ThemeToggleSwitch isDark={isDark} onToggle={toggleTheme} colors={colors} />
          <View style={styles.langPillGroup}>
            {['ro', 'en'].map((code) => {
              const selected = language === code;
              return (
                <TouchableOpacity
                  key={code}
                  style={[
                    styles.langPillBtn,
                    selected && { backgroundColor: STANDARD_BLUE },
                  ]}
                  onPress={() => {
                    try {
                      Haptics.selectionAsync();
                    } catch {}
                    setLanguage(code);
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.langPillText, selected && { color: '#fff' }]}>
                    {code.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>

      {/* 2. Material 3 Dense Navigation List */}
      <ScrollView
        style={styles.scrollContainer}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <DrawerRow
          label={t('navigation.drawer.home')}
          icon="home-outline"
          activeIcon="home"
          navigateTo="HomeTabs"
          accentColor={colors.primary}
        />

        <View style={styles.divider} />

        <Text style={styles.sectionTitle}>{t('navigation.drawer.community')}</Text>
        <DrawerRow
          label={t('navigation.drawer.leaderboard')}
          icon="trophy-outline"
          activeIcon="trophy"
          navigateTo="Leaderboard"
          accentColor="#f39c12"
        />
        <DrawerRow
          label={t('navigation.drawer.badges')}
          icon="ribbon-outline"
          activeIcon="ribbon"
          navigateTo="BadgeCatalog"
          accentColor="#e74c3c"
        />
        <DrawerRow
          label={t('navigation.drawer.map')}
          icon="map-outline"
          activeIcon="map"
          navigateTo="Map"
          accentColor="#27ae60"
        />
        <DrawerRow
          label={t('navigation.drawer.facultyNews')}
          icon="school-outline"
          activeIcon="school"
          navigateTo="FacultyNews"
          accentColor="#0284c7"
        />
        <DrawerRow
          label={t('navigation.drawer.drive')}
          icon="folder-open-outline"
          activeIcon="folder-open"
          navigateTo="Drive"
          accentColor="#2563eb"
        />
        {features?.merch_shop_enabled && (
          <DrawerRow
            label={t('navigation.drawer.pointsShop')}
            icon="storefront-outline"
            activeIcon="storefront"
            navigateTo="PointsShop"
            accentColor="#0ea5e9"
          />
        )}
        {hasSecretSanta && (
          <DrawerRow
            label={t('navigation.drawer.secretSanta')}
            icon="gift-outline"
            activeIcon="gift"
            navigateTo="SecretSanta"
            accentColor="#dc2626"
          />
        )}

        {hasAdminStats && (
          <>
            <View style={styles.divider} />
            <DrawerRow
              label={t('navigation.drawer.statsDashboard')}
              icon="stats-chart-outline"
              activeIcon="stats-chart"
              navigateTo="Statistics"
              accentColor="#8e44ad"
            />
          </>
        )}

        <View style={styles.divider} />

        {/* Compact Centered Support Row */}
        <View style={styles.supportRow}>
          <TouchableOpacity
            style={styles.supportPill}
            onPress={() => {
              props.navigation.closeDrawer();
              props.navigation.navigate('HomeTabs', { screen: 'AppTabs', params: { screen: 'Noutăți' } });
              setTimeout(() => {
                restartTutorial?.();
              }, 300);
            }}
            activeOpacity={0.78}
          >
            <Ionicons name="school-outline" size={16} color={colors.primary} />
            <Text
              style={styles.supportPillLabel}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {t('navigation.drawer.tutorial')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.supportPill}
            onPress={() => setShowFeedbackMenu(true)}
            activeOpacity={0.78}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={16} color="#27ae60" />
            <Text
              style={styles.supportPillLabel}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {t('navigation.drawer.help')}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* FEEDBACK TYPE PICKER MODAL */}
      <Modal
        visible={showFeedbackMenu}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowFeedbackMenu(false)}
      >
        <Pressable
          style={styles.feedbackModalOverlay}
          onPress={() => setShowFeedbackMenu(false)}
        >
          <Pressable style={styles.feedbackModalCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.feedbackHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ backgroundColor: isDark ? 'rgba(39, 174, 96, 0.2)' : '#DCFCE7', padding: 6, borderRadius: 10 }}>
                  <Ionicons name="chatbubble-ellipses" size={20} color={isDark ? '#4ADE80' : '#16A34A'} />
                </View>
                <Text style={styles.feedbackHeaderTitle}>{t('navigation.feedback.title')}</Text>
              </View>
              <TouchableOpacity onPress={() => setShowFeedbackMenu(false)} hitSlop={12}>
                <Ionicons name="close-circle" size={24} color={isDark ? '#71717A' : '#94A3B8'} />
              </TouchableOpacity>
            </View>

            <Text style={styles.feedbackSubtitle}>
              {t('navigation.feedback.subtitle')}
            </Text>

            <TouchableOpacity
              style={styles.feedbackOptionBug}
              onPress={() => { setShowFeedbackMenu(false); handleFeedback('bug'); }}
              activeOpacity={0.7}
            >
              <View style={styles.feedbackBugIconBox}>
                <Ionicons name="bug" size={20} color={isDark ? '#F87171' : '#DC2626'} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.feedbackBugTitle}>{t('navigation.feedback.bugTitle')}</Text>
                <Text style={styles.feedbackBugDesc}>{t('navigation.feedback.bugDesc')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={isDark ? '#FCA5A5' : '#DC2626'} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.feedbackOptionFeature}
              onPress={() => { setShowFeedbackMenu(false); handleFeedback('feature'); }}
              activeOpacity={0.7}
            >
              <View style={styles.feedbackFeatureIconBox}>
                <Ionicons name="bulb" size={20} color={isDark ? '#60A5FA' : '#2563EB'} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.feedbackFeatureTitle}>{t('navigation.feedback.featureTitle')}</Text>
                <Text style={styles.feedbackFeatureDesc}>{t('navigation.feedback.featureDesc')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={isDark ? '#93C5FD' : '#2563EB'} />
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* 3. Compact Single-Row Footer */}
      <View style={styles.footer}>
        <TouchableOpacity style={styles.logoutPill} onPress={handleLogout} activeOpacity={0.78}>
          <Ionicons name="log-out-outline" size={16} color="#E74C3C" />
          <Text
            style={styles.logoutText}
            numberOfLines={1}
            maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
          >
            {t('navigation.drawer.logout')}
          </Text>
        </TouchableOpacity>

        {/* PATCH NOTES TRIGGER */}
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => {
            updateSubsolStage(0);
            glideAnim.setValue(0);
            isNearBottomRef.current = false;
            pullDistanceRef.current = 0;
            anchorYRef.current = null;
            currentScrollYRef.current = 0;
            setShowDevNotes(true);
          }}
          style={styles.versionPill}
        >
          <Ionicons name="sparkles-outline" size={12} color={STANDARD_BLUE} />
          <Text style={styles.versionPillText}>V{APP_VERSION}</Text>
        </TouchableOpacity>
      </View>

      {/* PATCH NOTES & DEV NOTES MODAL */}
      <Modal
        visible={showDevNotes}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowDevNotes(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {/* Header */}
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ backgroundColor: STANDARD_BLUE + '20', padding: 6, borderRadius: 10 }}>
                  <Ionicons name="rocket-outline" size={20} color={STANDARD_BLUE} />
                </View>
                <View>
                  <Text style={styles.modalTitle}>{t('navigation.drawer.whatsNewTitle', { version: APP_VERSION })}</Text>
                  <Text style={{ fontSize: 11, color: colors.textSecondary }}>{t('navigation.drawer.whatsNewSub')}</Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => setShowDevNotes(false)} hitSlop={10}>
                <Ionicons name="close-circle" size={24} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Scrollable Content — stretch-ul nativ rămâne, tranziția se declanșează în sincron la capăt */}
            <ScrollView
              ref={scrollViewRef}
              style={styles.modalScrollView}
              showsVerticalScrollIndicator={false}
              overScrollMode="always"
              bounces={true}
              contentContainerStyle={{ paddingBottom: subsolStage === 2 ? 0 : 20 }}
              scrollEventThrottle={16}
              onScroll={handleScroll}
              onScrollEndDrag={handleScrollEndDrag}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
            >
              <View style={styles.notesSection}>
                {PATCH_NOTES && PATCH_NOTES.length > 0 && (
                  PATCH_NOTES.map((patch, pIdx) => {
                    const isExpanded = !!expandedVersions[patch.version];
                    return (
                      <View
                        key={pIdx}
                        style={{
                          backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
                          borderRadius: 14,
                          borderWidth: 1,
                          borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
                          overflow: 'hidden'
                        }}
                      >
                        <TouchableOpacity
                          onPress={() => toggleExpandVersion(patch.version)}
                          activeOpacity={0.7}
                          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12 }}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={{ fontSize: 14, fontWeight: '700', color: STANDARD_BLUE }}>{t('navigation.drawer.versionNumber', { version: patch.version })}</Text>
                            {pIdx === 0 && (
                              <View style={{ backgroundColor: '#10B98120', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                                <Text style={{ color: '#10B981', fontSize: 9, fontWeight: '800' }}>{t('navigation.drawer.currentBadge')}</Text>
                              </View>
                            )}
                          </View>
                          <Ionicons
                            name={isExpanded ? "chevron-up" : "chevron-down"}
                            size={18}
                            color={colors.textSecondary}
                          />
                        </TouchableOpacity>

                        {isExpanded && (
                          <View style={{ paddingHorizontal: 12, paddingBottom: 12, paddingTop: 2 }}>
                            {(language === 'en' && patch.itemsEn ? patch.itemsEn : patch.items).map((item, iIdx) => (
                              <Text key={iIdx} style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 18, marginBottom: 4 }}>
                                • {item}
                              </Text>
                            ))}
                          </View>
                        )}
                      </View>
                    );
                  })
                )}
              </View>

              {/* Dev easter egg credits */}
              <View style={styles.creditsSection}>
                <TouchableOpacity
                  style={styles.instagramBadge}
                  onPress={handleOpenInstagram}
                  activeOpacity={0.7}
                >
                  <Ionicons
                    name="logo-instagram"
                    size={14}
                    color={isDark ? '#E2E8F0' : '#475569'}
                  />
                  <Text style={styles.instagramBadgeText}>george_1613</Text>
                </TouchableOpacity>

                <Image
                  source={require('../../assets/nerd_meme.png')}
                  style={styles.memeImage}
                  resizeMode="contain"
                />
                <Text style={styles.creditsText}>
                  Dezvoltat pentru membrii și voluntarii O.S.A.C.E.{'\n'}
                </Text>

                {/* STAGE 1 GLIDING HINT: Cursă de glisare mai lungă și ultra-fluidă de jos în sus */}
                {subsolStage !== 2 && (
                  <Animated.View
                    style={[
                      styles.subtleHintContainer,
                      {
                        opacity: glideAnim.interpolate({
                          inputRange: [0, 0.2, 1],
                          outputRange: [0, 0.35, 1],
                        }),
                        transform: [
                          {
                            translateY: glideAnim.interpolate({
                              inputRange: [0, 1],
                              outputRange: [48, 0], // Cursă extinsă de glisare (48px)
                            }),
                          },
                          {
                            scale: glideAnim.interpolate({
                              inputRange: [0, 1],
                              outputRange: [0.88, 1], // Zoom-in subtil organic
                            }),
                          },
                        ],
                        height: glideAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, 42],
                        }),
                        marginTop: glideAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, 12],
                        }),
                      },
                    ]}
                  >
                    <TouchableOpacity
                      activeOpacity={0.6}
                      onPress={handleUnlockStage2}
                      disabled={subsolStage === 0}
                    >
                      <Text style={styles.subtleHintText}>↓ Older Patch Notes ↓</Text>
                    </TouchableOpacity>
                  </Animated.View>
                )}
              </View>

              {/* STAGE 2: MINECRAFT DIRT BASEMENT (EDGE-TO-EDGE across full popup width!) */}
              {subsolStage === 2 && (
                <ImageBackground
                  source={require('../../assets/minecraft_dirt.png')}
                  resizeMode="repeat"
                  style={styles.minecraftDirtBasement}
                  imageStyle={{ resizeMode: 'repeat' }}
                >
                  <View style={styles.minecraftOverlay}>
                    {/* Header inside dirt */}
                    <View style={styles.minecraftHeader}>
                      <Text style={styles.minecraftSubtitle} numberOfLines={1}>
                        <Text style={styles.minecraftTitle}>🧍 </Text>
                      </Text>
                      <Text style={styles.minecraftSubtitle} numberOfLines={1}>
                        {t('navigation.drawer.olderNotesSub')}
                      </Text>
                    </View>

                    {/* Legacy list */}
                    <View style={{ gap: 10 }}>
                      {LEGACY_PATCH_NOTES.map((patch, pIdx) => {
                        const isExpanded = !!expandedVersions[patch.version];
                        return (
                          <View key={pIdx} style={styles.minecraftCard}>
                            <TouchableOpacity
                              style={[styles.minecraftCardHeader, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}
                              onPress={() => toggleExpandVersion(patch.version)}
                              activeOpacity={0.7}
                            >
                              <Text style={styles.minecraftVersionText}>
                                {t('navigation.drawer.versionNumber', { version: patch.version })}
                              </Text>
                              <Ionicons
                                name={isExpanded ? "chevron-up" : "chevron-down"}
                                size={16}
                                color="#E2E8F0"
                              />
                            </TouchableOpacity>

                            {isExpanded && (
                              <View style={{ gap: 4, marginTop: 6 }}>
                                {patch.items.map((item, iIdx) => (
                                  <Text key={iIdx} style={styles.minecraftItemText}>
                                    • {item}
                                  </Text>
                                ))}
                              </View>
                            )}
                          </View>
                        );
                      })}
                    </View>

                    <View style={styles.minecraftFooter}>
                      <Text style={styles.bedrockText}></Text>
                    </View>
                  </View>
                </ImageBackground>
              )}
            </ScrollView>

            <View style={{ paddingHorizontal: 18, width: '100%' }}>
              <TouchableOpacity
                style={styles.jojoCloseButton}
                onPress={() => setShowDevNotes(false)}
                activeOpacity={0.7}
              >
                <Image
                  source={require('../../assets/to_be_continued.png')}
                  style={styles.jojoImage}
                  resizeMode="contain"
                />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

const createStyles = (colors, isDark, STANDARD_BLUE) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: isDark ? 'rgba(255,255,255,0.07)' : colors.border,
  },
  profileCard: {
    backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : colors.background,
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.06)',
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  profileInfo: {
    flex: 1,
    minWidth: 0,
  },
  headerName: {
    fontSize: 16.5,
    fontWeight: '900',
    color: colors.textPrimary,
  },
  roleBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
    marginTop: 5,
    borderWidth: 1,
  },
  roleText: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  emailChevronRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 9,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)',
    gap: 6,
  },
  headerEmail: {
    flex: 1,
    fontSize: 12,
    color: colors.textSecondary,
  },
  headerControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingHorizontal: 2,
  },
  langPillGroup: {
    flexDirection: 'row',
    backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
    borderRadius: 9,
    padding: 2,
    gap: 2,
  },
  langPillBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
  },
  langPillText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: colors.textSecondary,
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 14,
  },
  divider: {
    height: 1,
    backgroundColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)',
    marginVertical: 6,
    marginHorizontal: 8,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 1.2,
    marginTop: 4,
    marginBottom: 4,
    marginLeft: 12,
  },
  drawerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 12,
    marginBottom: 2,
  },
  rowIconBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  rowLabel: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  rowActiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginLeft: 8,
  },
  supportRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 4,
    marginTop: 4,
  },
  supportPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.card,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.06)',
  },
  supportPillLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : colors.border,
    gap: 8,
  },
  logoutPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(231, 76, 60, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(231, 76, 60, 0.25)',
  },
  logoutText: {
    fontSize: 12.5,
    color: '#E74C3C',
    fontWeight: '700',
  },
  versionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: STANDARD_BLUE + '18',
    borderWidth: 1,
    borderColor: STANDARD_BLUE + '35',
  },
  versionPillText: {
    color: STANDARD_BLUE,
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    width: '90%',
    maxHeight: '85%',
    backgroundColor: colors.card,
    borderRadius: 22,
    paddingTop: 18,
    paddingBottom: 16,
    alignItems: 'center',
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    overflow: 'hidden',
  },
  feedbackModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  feedbackModalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: isDark ? '#1E1E1E' : '#FFFFFF',
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : '#E2E8F0',
    elevation: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: isDark ? 0.45 : 0.15,
    shadowRadius: 16,
  },
  feedbackHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 12,
  },
  feedbackHeaderTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: isDark ? '#FFFFFF' : '#0F172A',
  },
  feedbackSubtitle: {
    fontSize: 13,
    color: isDark ? '#A1A1AA' : '#64748B',
    lineHeight: 18,
    marginBottom: 18,
  },
  feedbackOptionBug: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: isDark ? '#271717' : '#FEF2F2',
    borderWidth: 1.5,
    borderColor: isDark ? '#5C2424' : '#FECACA',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    width: '100%',
  },
  feedbackOptionFeature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: isDark ? '#142033' : '#EFF6FF',
    borderWidth: 1.5,
    borderColor: isDark ? '#233F6E' : '#BFDBFE',
    borderRadius: 16,
    padding: 14,
    width: '100%',
  },
  feedbackBugIconBox: {
    backgroundColor: isDark ? '#3D1B1B' : '#FEE2E2',
    borderWidth: 1,
    borderColor: isDark ? '#6E2626' : '#FCA5A5',
    padding: 8,
    borderRadius: 12,
  },
  feedbackFeatureIconBox: {
    backgroundColor: isDark ? '#192C4A' : '#DBEAFE',
    borderWidth: 1,
    borderColor: isDark ? '#264A7E' : '#93C5FD',
    padding: 8,
    borderRadius: 12,
  },
  feedbackBugTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: isDark ? '#FCA5A5' : '#991B1B',
  },
  feedbackBugDesc: {
    fontSize: 12,
    color: isDark ? '#E59898' : '#B91C1C',
    marginTop: 2,
  },
  feedbackFeatureTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: isDark ? '#93C5FD' : '#1E40AF',
  },
  feedbackFeatureDesc: {
    fontSize: 12,
    color: isDark ? '#89B3E6' : '#2563EB',
    marginTop: 2,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: 18,
    marginBottom: 12,
  },
  modalScrollView: {
    maxHeight: Math.min(Dimensions.get('window').height * 0.65, 500),
    width: '100%',
  },
  notesSection: {
    paddingHorizontal: 18,
    gap: 12,
  },
  instagramBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
    marginBottom: 12,
  },
  instagramBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: isDark ? '#A1A1AA' : '#52525B',
    letterSpacing: 0.2,
  },
  memeImage: {
    width: 140,
    height: 140,
    marginBottom: 12,
    borderRadius: 12,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginBottom: 2,
  },
  creditsSection: {
    alignItems: 'center',
    marginTop: 18,
    paddingTop: 14,
    paddingHorizontal: 18,
    borderTopWidth: 1,
    borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
    width: '100%',
  },
  creditsText: {
    fontSize: 11,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 16,
  },
  subtleHintContainer: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtleHintText: {
    fontSize: 11,
    fontWeight: '600',
    color: isDark ? 'rgba(255, 255, 255, 0.3)' : 'rgba(0, 0, 0, 0.3)',
    letterSpacing: 0.5,
  },
  minecraftDirtBasement: {
    width: '100%',
    marginTop: 8,
  },
  minecraftOverlay: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  minecraftHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  minecraftTitle: {
    fontSize: 13,
  },
  minecraftSubtitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFF55',
    letterSpacing: 0.3,
    textShadowColor: '#3F3F00',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 1,
    textAlign: 'center',
  },
  minecraftCard: {
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    borderRadius: 8,
    padding: 12,
    borderWidth: 1.5,
    borderColor: '#4A3525',
  },
  minecraftCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.12)',
  },
  minecraftVersionText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
    textShadowColor: '#000000',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 1,
  },
  minecraftItemText: {
    fontSize: 11,
    lineHeight: 16,
    color: '#E0E0E0',
  },
  minecraftFooter: {
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 8,
  },
  bedrockText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#9E9E9E',
    textShadowColor: '#000000',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 1,
  },
  jojoCloseButton: {
    width: '100%',
    height: 52,
    marginTop: 14,
    borderRadius: 14,
    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  jojoImage: {
    width: '94%',
    height: 40,
  },
});