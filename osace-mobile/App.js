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
import { View, Text, Alert, Platform } from 'react-native';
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
  const pendingNotificationDataRef = useRef(null);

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
