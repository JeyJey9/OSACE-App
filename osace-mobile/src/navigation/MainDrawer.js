import React from 'react';
import { createDrawerNavigator } from '@react-navigation/drawer';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Dimensions, View } from 'react-native';

// Hook-ul pentru temă
import { useThemeColor } from '../constants/useThemeColor';
import { useTranslation } from '../i18n/LanguageContext';

// Navigatoare și Ecrane
import CoreAppNavigator from './CoreAppNavigator';
import ProfileScreen from '../features/Profile/screens/ProfileScreen';
import CustomDrawerContent from './components/CustomDrawerContent'; 
import ManagementNavigator from './ManagementNavigator';
import StatisticsScreen from '../features/Admin/screens/StatisticsScreen';
import LeaderboardScreen from '../features/Leaderboard/screens/LeaderboardScreen';
import EditProfileScreen from '../features/Profile/screens/EditProfileScreen';
import DataExportScreen from '../features/Profile/screens/DataExportScreen';
import NotificationPreferencesScreen from '../features/Profile/screens/NotificationPreferencesScreen';
import BlockedUsersScreen from '../features/Profile/screens/BlockedUsersScreen';
import BadgeCatalogScreen from '../features/BadgeCatalog/screens/BadgeCatalogScreen';
import MapScreen from '../features/Map/screens/MapScreen';
import SecretSantaScreen from '../features/SecretSanta/screens/SecretSantaScreen';
import PointsShopScreen from '../features/Merch/screens/PointsShopScreen';
import DriveScreen from '../features/Drive/screens/DriveScreen';
import FacultyNewsScreen from '../features/FacultyNews/screens/FacultyNewsScreen';
import PartnersScreen from '../features/Partners/screens/PartnersScreen';
import CustomHeader from '../components/layout/CustomHeader';
import TutorialOverlay from '../features/Tutorial/components/TutorialOverlay';

const Drawer = createDrawerNavigator();
const ProfileStack = createNativeStackNavigator();

function ProfileStackNavigator() {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();

  return (
    <ProfileStack.Navigator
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
      <ProfileStack.Screen 
        name="ProfileMain" 
        component={ProfileScreen} 
        options={{ 
          title: t('navigation.screens.profile'),
          header: ({ options }) => <CustomHeader title={options.title} />,
          headerShown: true
        }} 
      />
      <ProfileStack.Screen 
        name="EditProfile" 
        component={EditProfileScreen} 
        options={{ title: t('navigation.screens.editProfile') }} 
      />
      <ProfileStack.Screen 
        name="DataExport" 
        component={DataExportScreen} 
        options={{ title: t('navigation.screens.dataExport') }} 
      />
      <ProfileStack.Screen 
        name="NotificationPreferences" 
        component={NotificationPreferencesScreen} 
        options={{ title: t('navigation.screens.notificationPreferences') }} 
      />
      <ProfileStack.Screen 
        name="BlockedUsers" 
        component={BlockedUsersScreen} 
        options={{ title: t('navigation.screens.blockedUsers') }} 
      />
    </ProfileStack.Navigator>
  );
}

export default function MainDrawer() {
  const { colors } = useThemeColor();
  const { t } = useTranslation();

  return (
    <View style={{ flex: 1 }}>
      <Drawer.Navigator
      // ID folosit de NewsFeedScreen pentru a activa swipe-ul dinamic via setOptions
      id="MainDrawer"
      drawerContent={(props) => <CustomDrawerContent {...props} />}
      screenOptions={({ navigation }) => ({
        header: ({ options }) => <CustomHeader title={options.title} />,
        drawerStyle: {
          backgroundColor: colors.card,
          width: Math.min(308, Math.round(Dimensions.get('window').width * 0.82)),
        },
        drawerActiveTintColor: colors.primary,
        drawerInactiveTintColor: colors.textSecondary,
        drawerActiveBackgroundColor: colors.primary + '15',
        drawerLabelStyle: {
          fontWeight: '600',
          marginLeft: -10,
        },
        // Dezactivat global — NewsFeedScreen îl activează dinamic cu swipeEdgeWidth 25%
        // Celelalte ecrane din Drawer (Leaderboard, Map etc.) îl suprascriu cu swipeEnabled: true
        swipeEnabled: false,
        // 25% din lățimea ecranului = zona de swipe pentru deschiderea sidebar-ului
        // Aplicabil pe toate ecranele cu swipeEnabled: true
        swipeEdgeWidth: Dimensions.get('window').width * 0.25,
      })}
    >
      {/* 1. Ecranul Principal (Tabs) - swipe dezactivat, gestionat de NewsFeedScreen */}
      <Drawer.Screen 
        name="HomeTabs" 
        component={CoreAppNavigator} 
        options={{ 
          title: t('navigation.screens.home'), 
          headerShown: false,
          swipeEnabled: false,
          drawerItemStyle: { height: 0 } 
        }} 
      />

      {/* 2. Profilul Meu - swipe activat, fluid tracking nativ */}
      <Drawer.Screen 
        name="Profile" 
        component={ProfileStackNavigator} 
        options={{ 
          title: t('navigation.screens.profile'), 
          headerShown: false,
          swipeEnabled: true,
          drawerIcon: ({ color, size }) => (
            <Ionicons name="person-outline" size={size} color={color} />
          )
        }} 
      />

      {/* 3. Clasament - swipe activat, fluid tracking nativ */}
      <Drawer.Screen 
        name="Leaderboard" 
        component={LeaderboardScreen} 
        options={{ 
          title: t('navigation.screens.leaderboard'), 
          headerShown: true,
          swipeEnabled: true,
          drawerIcon: ({ color, size }) => (
            <Ionicons name="trophy-outline" size={size} color={color} />
          )
        }} 
      />

      {/* 4. Catalog Realizări - swipe activat */}
      <Drawer.Screen 
        name="BadgeCatalog" 
        component={BadgeCatalogScreen} 
        options={{ 
          title: t('navigation.screens.badgeCatalog'), 
          headerShown: true,
          swipeEnabled: true,
          drawerIcon: ({ color, size }) => (
            <Ionicons name="ribbon-outline" size={size} color={color} />
          )
        }} 
      />

      {/* 5. Harta Facultății - swipe activat */}
      <Drawer.Screen 
        name="Map" 
        component={MapScreen} 
        options={{
          title: t('navigation.screens.map'),
          headerShown: true,
          swipeEnabled: true,
          drawerIcon: ({color, size}) => (
            <Ionicons name="map-outline" size={size} color={color} />
          )
        }}
      />

      {/* 5.5. Secret Santa (Sezonier) */}
      <Drawer.Screen
        name="SecretSanta"
        component={SecretSantaScreen}
        options={{
          title: t('navigation.screens.secretSanta'),
          headerShown: true,
          swipeEnabled: true,
          drawerItemStyle: { height: 0 },
        }}
      />

      {/* 5.6. OSACE Points Shop (Activat din Admin) */}
      <Drawer.Screen
        name="PointsShop"
        component={PointsShopScreen}
        options={{
          title: t('navigation.screens.pointsShop'),
          headerShown: true,
          swipeEnabled: true,
          drawerItemStyle: { height: 0 },
        }}
      />

      {/* 5.7. OSACE Drive */}
      <Drawer.Screen
        name="Drive"
        component={DriveScreen}
        options={{
          title: t('navigation.screens.drive'),
          headerShown: true,
          swipeEnabled: true,
          drawerItemStyle: { height: 0 },
        }}
      />

      {/* 5.8. Noutăți Facultate (ACE UCV) */}
      <Drawer.Screen
        name="FacultyNews"
        component={FacultyNewsScreen}
        options={{
          title: t('navigation.screens.facultyNews'),
          headerShown: true,
          swipeEnabled: true,
          drawerItemStyle: { height: 0 },
        }}
      />

      {/* 5.9. Parteneri & Sponsori */}
      <Drawer.Screen
        name="Partners"
        component={PartnersScreen}
        options={{
          title: t('navigation.screens.partners'),
          headerShown: true,
          swipeEnabled: true,
          drawerItemStyle: { height: 0 },
        }}
      />

      {/* 6. Statistici - Ascuns din listă */}
      <Drawer.Screen 
        name="Statistics" 
        component={StatisticsScreen} 
        options={{ 
          title: t('navigation.screens.statistics'), 
          headerShown: true,
          swipeEnabled: true,
          drawerItemStyle: { height: 0 }
        }} 
      />
      
      {/* 7. Navigator Admin - Ascuns din listă */}
      <Drawer.Screen 
        name="Management" 
        component={ManagementNavigator} 
        options={{ 
          title: 'Management',
          headerShown: false,
          swipeEnabled: true,
          drawerItemStyle: { height: 0 }
        }} 
      />
    </Drawer.Navigator>
    <TutorialOverlay />
  </View>
  );
}