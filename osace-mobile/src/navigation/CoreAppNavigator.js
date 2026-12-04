// navigation/CoreAppNavigator.js
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

// Importăm navigatorul cu Tab-uri
import AppTabs from './AppTabs'; 

// Importăm ecranele care trebuie să apară "peste" tab-uri
import EventDetailScreen from '../features/Event/screens/EventDetailScreen';
import NotificationHistoryScreen from '../features//Notifications/screens/NotificationHistoryScreen';
// ▼▼▼ NOU: Importăm noul ecran de comentarii ▼▼▼
import CommentsScreen from '../features/Feed/screens/CommentsScreen';
import PublicProfileScreen from '../features/Profile/screens/PublicProfileScreen';
import StudentVerificationScreen from '../features/StudentVerification/screens/StudentVerificationScreen';
import { useThemeColor } from '../constants/useThemeColor';
import { useTranslation } from '../i18n/LanguageContext';

const Stack = createNativeStackNavigator();

export default function CoreAppNavigator() {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();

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
        headerTintColor: colors.textPrimary,
        headerTitleStyle: {
          fontSize: 18,
          fontWeight: '800',
          color: colors.textPrimary,
        },
        headerBackTitleVisible: false,
        headerBackTitle: '',
      }}
    >
      {/* Ecranul principal este setul tău de Tab-uri */}
      <Stack.Screen
        name="AppTabs"
        component={AppTabs}
        options={{ headerShown: false }} // Tab-urile își gestionează propriul antet
      />

      {/* Ecranul de Detalii Eveniment */}
      <Stack.Screen
        name="EventDetail"
        component={EventDetailScreen}
        options={({ route }) => ({ 
          title: route.params?.eventTitle || t('navigation.screens.eventDetails'),
          headerShown: false // Folosim header-ul custom din interiorul ecranului
        })}
      />

      {/* Ecranul de Istoric Notificări (pentru butonul clopoțel) */}
      <Stack.Screen
        name="NotificationHistory"
        component={NotificationHistoryScreen}
        options={{ 
          title: t('navigation.screens.notificationHistory'),
          headerShown: true 
        }}
      />
      
      {/* ▼▼▼ NOU: Ecranul pentru Comentarii ▼▼▼ */}
      <Stack.Screen 
        name="Comments" 
        component={CommentsScreen}
        options={{ 
          title: t('navigation.screens.comments'),
          headerShown: true,
        }} 
      />
      {/* ▲▲▲ SFÂRȘIT BLOC NOU ▲▲▲ */}

      <Stack.Screen 
        name="PublicProfile" 
        component={PublicProfileScreen}
        options={{ 
          title: t('navigation.screens.publicProfile'),
          headerShown: true,
        }} 
      />

      <Stack.Screen
        name="StudentVerification"
        component={StudentVerificationScreen}
        options={{ headerShown: false }}
      />
    </Stack.Navigator>
  );
}