import 'react-native-get-random-values';
import { enableFreeze } from 'react-native-screens';
import { decode } from 'base-64';
if (typeof global.atob === 'undefined') {
  global.atob = decode;
}
enableFreeze(true);

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  NavigationContainer,
  DefaultTheme,
  DarkTheme,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import * as Notifications from 'expo-notifications';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import { View, Text, Alert, Platform, AppState, TouchableOpacity } from 'react-native';
import { AuthProvider, useAuth } from './src/features/Auth/AuthContext';
import MainDrawer from './src/navigation/MainDrawer';
import LoginScreen from './src/features/Auth/screens/LoginScreen';
import RegisterScreen from './src/features/Auth/screens/RegisterScreen';
import LoadingScreen from './src/features/Auth/screens/LoadingScreen';
import NotificationHistoryScreen from './src/features/Notifications/screens/NotificationHistoryScreen';
import ScanScreen from './src/features/Event/screens/ScanScreen';
import PublicProfileScreen from './src/features/Profile/screens/PublicProfileScreen';
import ForgotPasswordScreen from './src/features/Auth/screens/ForgotPasswordScreen';
import ResetPasswordScreen from './src/features/Auth/screens/ResetPasswordScreen';
import ConfirmEmailScreen from './src/features/Auth/screens/ConfirmEmailScreen';
import { TutorialProvider } from './src/features/Tutorial/TutorialContext';
import MapScreen from './src/features/Map/screens/MapScreen';
import CustomHeader from './src/components/layout/CustomHeader';
import { PermissionProvider } from './src/features/Auth/PermissionContext';
import NetworkBanner from './src/components/NetworkBanner';
import { APP_VERSION } from './src/constants/Version';
import UpdateModal from './src/components/layout/UpdateModal';
import api from './src/services/api';
import { MAX_UI_FONT_SCALE } from './src/utils/responsive';
import { subscribeBadgeToastEvents } from './src/features/BadgeCatalog/badgeToastBus';

import { ThemeProvider, useThemeColor } from './src/constants/useThemeColor';
import { LanguageProvider, useTranslation } from './src/i18n/LanguageContext';
import { AppConfigProvider } from './src/features/Config/AppConfigContext';
import GlassAlert, { setCustomAlertRef, CustomAlert } from './src/components/layout/GlassAlert';

// Monkey patch global Alert.alert to use our custom GlassAlert system
Alert.alert = (title, message, buttons, options) => {
  CustomAlert.alert(title, message, buttons, options);
};

const Stack = createNativeStackNavigator();
export const navigationRef = createNavigationContainerRef();

function createToastConfig(colors, isDark) {
  const baseCardStyle = {
    width: '90%',
    backgroundColor: colors.card,
    borderRadius: 12,
    borderLeftWidth: 6,
    padding: 16,
    marginTop: 15,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: isDark ? 0.45 : 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    borderWidth: isDark ? 1 : 0,
    borderColor: isDark ? colors.border : 'transparent',
  };
  const titleStyle = {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginBottom: 4,
  };
  const bodyStyle = {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  };

  return {
    success: ({ text1, text2 }) => (
      <View style={[baseCardStyle, { borderLeftColor: '#27ae60' }]}>
        {!!text1 && <Text style={titleStyle}>{text1}</Text>}
        {!!text2 && <Text style={bodyStyle}>{text2}</Text>}
      </View>
    ),
    info: ({ text1, text2 }) => (
      <View style={[baseCardStyle, { borderLeftColor: '#3498db' }]}>
        {!!text1 && <Text style={titleStyle}>{text1}</Text>}
        {!!text2 && <Text style={bodyStyle}>{text2}</Text>}
      </View>
    ),
    error: ({ text1, text2 }) => (
      <View style={[baseCardStyle, { borderLeftColor: '#e74c3c' }]}>
        {!!text1 && <Text style={titleStyle}>{text1}</Text>}
        {!!text2 && <Text style={bodyStyle}>{text2}</Text>}
      </View>
    ),
    badge: ({ text1, text2, props, onPress }) => (
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={onPress}
        style={[
          baseCardStyle,
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            borderLeftColor: '#F59E0B',
            borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : 'rgba(245, 158, 11, 0.25)',
            borderWidth: 1,
            paddingVertical: 13,
            paddingHorizontal: 14,
          },
        ]}
      >
        <View
          style={{
            width: 42,
            height: 42,
            borderRadius: 21,
            backgroundColor: 'rgba(245, 158, 11, 0.16)',
            borderWidth: 1,
            borderColor: 'rgba(245, 158, 11, 0.35)',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Ionicons name={props?.iconName || 'ribbon'} size={22} color="#F59E0B" />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          {!!text1 && (
            <Text
              style={{
                fontSize: 11,
                fontWeight: '800',
                color: '#F59E0B',
                letterSpacing: 0.6,
                textTransform: 'uppercase',
              }}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {text1}
            </Text>
          )}
          {!!text2 && (
            <Text
              style={{
                fontSize: 15,
                fontWeight: '800',
                color: colors.textPrimary,
                marginTop: 1,
              }}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {text2}
            </Text>
          )}
          {!!props?.subtitle && (
            <Text
              style={{
                fontSize: 12.5,
                color: colors.textSecondary,
                marginTop: 2,
                lineHeight: 16,
              }}
              numberOfLines={2}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {props.subtitle}
            </Text>
          )}
        </View>
      </TouchableOpacity>
    ),
  };
}

function AppNavigator() {
  const { colors, isDark } = useThemeColor();
  const { user, loading: authLoading } = useAuth();
  const { t } = useTranslation();

  if (authLoading) {
    return <LoadingScreen />;
  }

  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.card,
          elevation: 0,
          shadowOpacity: 0,
          borderBottomWidth: 1,
          borderBottomColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)',
        },
        headerTitleStyle: {
          fontSize: 18,
          fontWeight: '800',
          color: colors.textPrimary,
        },
        headerTintColor: colors.textPrimary,
        headerBackTitleVisible: false,
        headerBackTitle: '',
      }}
    >
      {user ? (
        <>
          <Stack.Screen name="Main" component={MainDrawer} options={{ headerShown: false }} />

          <Stack.Screen
            name="NotificationHistory"
            component={NotificationHistoryScreen}
            options={{ title: t('navigation.screens.notificationHistory'), headerShown: true }}
          />
          <Stack.Screen
            name="ScanScreen"
            component={ScanScreen}
            options={{
              title: t('navigation.screens.scanPresence'),
              headerShown: true,
              headerStyle: {
                backgroundColor: '#000000',
              },
              headerTintColor: '#ffffff',
              headerTitleStyle: {
                fontSize: 18,
                fontWeight: '800',
                color: '#ffffff',
              },
              headerBackTitleVisible: false,
              headerBackTitle: '',
            }}
          />
          <Stack.Screen
            name="PublicProfile"
            component={PublicProfileScreen}
            options={{
              title: t('navigation.screens.publicProfile'),
              headerShown: true,
            }}
          />
        </>
      ) : (
        <>
          <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
          <Stack.Screen name="Register" component={RegisterScreen} options={{ headerShown: false }} />
          <Stack.Screen
            name="ConfirmEmail"
            component={ConfirmEmailScreen}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="ForgotPassword"
            component={ForgotPasswordScreen}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="ResetPassword"
            component={ResetPasswordScreen}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="GuestMap"
            component={MapScreen}
            options={{
              headerShown: true,
              header: () => <CustomHeader title={t('navigation.screens.map')} isGuestMode={true} />,
            }}
          />
        </>
      )}
    </Stack.Navigator>
  );
}

function ThemeWrapper() {
  const { colors, isDark } = useThemeColor();
  const { user } = useAuth();
  const { t, translateBadge } = useTranslation();
  const pendingNotificationDataRef = useRef(null);
  const badgeQueueRef = useRef([]);
  const isShowingBadgeRef = useRef(false);
  const shownBadgeKeysRef = useRef(new Set());
  const badgeTimerRef = useRef(null);
  const badgeCheckTimerRef = useRef(null);
  const lastUnseenFetchRef = useRef(0);
  const isFetchingUnseenRef = useRef(false);
  const userRef = useRef(user);
  userRef.current = user;
  const currentUserId = user?.id || user?.userId || null;

  const [updateInfo, setUpdateInfo] = useState({
    visible: false,
    isRequired: false,
    updateUrl: '',
    latestVersion: '',
  });

  const navigateFromNotification = (data) => {
    if (!data || !navigationRef.isReady()) return;

    if (data.eventId) {
      navigationRef.navigate('Main', {
        screen: 'HomeTabs',
        params: {
          screen: 'EventDetail',
          params: { eventId: data.eventId },
        },
      });
    } else if (data.screen === 'StudentVerification') {
      navigationRef.navigate('Main', {
        screen: 'HomeTabs',
        params: {
          screen: 'StudentVerification',
        },
      });
    } else if (data.screen === 'NewsFeed') {
      navigationRef.navigate('Main', {
        screen: 'HomeTabs',
        params: {
          screen: 'AppTabs',
          params: { screen: 'Noutăți' },
        },
      });
    } else if (data.screen === 'SecretSanta') {
      navigationRef.navigate('Main', {
        screen: 'SecretSanta',
      });
    } else if (data.screen === 'NotificationHistory') {
      navigationRef.navigate('NotificationHistory');
    }
  };

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response?.notification?.request?.content?.data;
      if (!data) return;
      if (user && navigationRef.isReady()) {
        navigateFromNotification(data);
      } else {
        pendingNotificationDataRef.current = data;
      }
    });

    return () => {
      subscription.remove();
    };
  }, [user]);

  useEffect(() => {
    if (user && pendingNotificationDataRef.current && navigationRef.isReady()) {
      const data = pendingNotificationDataRef.current;
      pendingNotificationDataRef.current = null;
      navigateFromNotification(data);
    }
  }, [user]);

  // ── Sistem universal de Toast + Haptic pentru badge-uri deblocate ──
  useEffect(() => {
    const clearTimers = () => {
      if (badgeTimerRef.current) {
        clearTimeout(badgeTimerRef.current);
        badgeTimerRef.current = null;
      }
      if (badgeCheckTimerRef.current) {
        clearTimeout(badgeCheckTimerRef.current);
        badgeCheckTimerRef.current = null;
      }
    };

    if (!currentUserId) {
      clearTimers();
      badgeQueueRef.current = [];
      isShowingBadgeRef.current = false;
      shownBadgeKeysRef.current.clear();
      return undefined;
    }

    const processNextBadge = () => {
      if (isShowingBadgeRef.current || !userRef.current) return;
      const nextBadge = badgeQueueRef.current.shift();
      if (!nextBadge) return;

      isShowingBadgeRef.current = true;

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

      const translated = translateBadge(nextBadge);
      const subtitle = nextBadge.period_label || translated.description || '';

      Toast.show({
        type: 'badge',
        text1: t('common.badges.unlockedTitle'),
        text2: translated.name || nextBadge.name,
        props: {
          iconName: nextBadge.icon_name || 'ribbon',
          subtitle,
        },
        visibilityTime: 4000,
        onPress: () => {
          Toast.hide();
          if (navigationRef.isReady()) {
            navigationRef.navigate('Main', { screen: 'BadgeCatalog' });
          }
        },
      });

      const numericId = parseInt(nextBadge.id, 10);
      if (Number.isInteger(numericId) && numericId > 0) {
        api.post('/api/badges/mark-seen', { badgeIds: [numericId] }).catch(() => {});
      }

      badgeTimerRef.current = setTimeout(() => {
        badgeTimerRef.current = null;
        isShowingBadgeRef.current = false;
        processNextBadge();
      }, 4450);
    };

    const enqueueBadge = (badge) => {
      if (!badge || (!badge.id && !badge.key)) return;
      const dedupeKey = `${badge.id || badge.key}:${badge.period_label || ''}`;
      if (shownBadgeKeysRef.current.has(dedupeKey)) return;
      shownBadgeKeysRef.current.add(dedupeKey);
      badgeQueueRef.current.push(badge);
      processNextBadge();
    };

    const fetchUnseenBadges = async ({ force = false } = {}) => {
      if (!userRef.current || isFetchingUnseenRef.current) return;
      const now = Date.now();
      if (!force && now - lastUnseenFetchRef.current < 12000) return;
      lastUnseenFetchRef.current = now;
      isFetchingUnseenRef.current = true;
      try {
        const res = await api.get('/api/badges/unseen');
        const list = Array.isArray(res?.data?.badges) ? res.data.badges : [];
        list.forEach((b) => enqueueBadge(b));
      } catch {
        // Silențios — dacă backend-ul nu e actualizat încă
      } finally {
        isFetchingUnseenRef.current = false;
      }
    };

    const scheduleCheck = (delayMs = 750, force = true) => {
      if (badgeCheckTimerRef.current) {
        clearTimeout(badgeCheckTimerRef.current);
      }
      badgeCheckTimerRef.current = setTimeout(() => {
        badgeCheckTimerRef.current = null;
        fetchUnseenBadges({ force });
      }, delayMs);
    };

    // Verificare la logare / pornirea aplicației
    scheduleCheck(900, true);

    // Verificare la revenirea aplicației din background
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        fetchUnseenBadges({ force: false });
      }
    });

    // Ascultăm evenimentele din interceptorul Axios
    const unsubscribeBus = subscribeBadgeToastEvents((evt) => {
      if (evt?.type === 'enqueue' && evt.badge) {
        enqueueBadge(evt.badge);
      } else if (evt?.type === 'check') {
        scheduleCheck(evt.delayMs || 750, true);
      }
    });

    return () => {
      clearTimers();
      appStateSub.remove();
      unsubscribeBus();
    };
  }, [currentUserId, t, translateBadge]);

  useEffect(() => {
    const checkVersion = async () => {
      try {
        const response = await api.get('/api/config/version-check', {
          params: {
            platform: Platform.OS,
            version: APP_VERSION,
          },
        });

        const { updateRequired, updateAvailable, updateUrl, latestVersion } = response.data;

        if (updateRequired || updateAvailable) {
          setUpdateInfo({
            visible: true,
            isRequired: updateRequired,
            updateUrl,
            latestVersion,
          });
        }
      } catch (error) {
        console.log('Eroare silențioasă la verificarea versiunii:', error.message);
      }
    };

    checkVersion();
  }, []);

  const MyTheme = useMemo(() => ({
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.textPrimary,
      border: colors.border,
    },
  }), [isDark, colors]);

  const toastConfig = useMemo(() => createToastConfig(colors, isDark), [colors, isDark]);

  return (
    <>
      <NavigationContainer
        ref={navigationRef}
        theme={MyTheme}
        onReady={() => {
          if (user && pendingNotificationDataRef.current) {
            const data = pendingNotificationDataRef.current;
            pendingNotificationDataRef.current = null;
            navigateFromNotification(data);
          }
        }}
      >
        <AppNavigator />
        <GlassAlert ref={setCustomAlertRef} />
        <UpdateModal
          visible={updateInfo.visible}
          isRequired={updateInfo.isRequired}
          updateUrl={updateInfo.updateUrl}
          latestVersion={updateInfo.latestVersion}
          onClose={() => setUpdateInfo((prev) => ({ ...prev, visible: false }))}
        />
      </NavigationContainer>
      <NetworkBanner />
      <Toast config={toastConfig} />
    </>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <LanguageProvider>
            <AuthProvider>
              <AppConfigProvider>
                <PermissionProvider>
                  <TutorialProvider>
                    <ThemeWrapper />
                  </TutorialProvider>
                </PermissionProvider>
              </AppConfigProvider>
            </AuthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
