import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { View, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColor } from '../constants/useThemeColor';
import { useTranslation } from '../i18n/LanguageContext';

const withHeaderOffset = (Component) => {
  return (props) => {
    const insets = useSafeAreaInsets();
    const headerPaddingTop = Platform.OS === 'android'
      ? (insets?.top || 25) + 12
      : Math.max(insets?.top || 0, 12);
    const paddingTop = headerPaddingTop + 105;

    return (
      <View style={{ flex: 1, paddingTop }}>
        <Component {...props} />
      </View>
    );
  };
};

// Ecrane generale Admin
import AdminMenuScreen from '../features/Admin/screens/AdminMenuScreen';
import StatisticsScreen from '../features/Admin/screens/StatisticsScreen';
import SendNotificationScreen from '../features/Admin/screens/SendNotificationScreen';
import AuditLogScreen from '../features/Admin/screens/AuditLogScreen';
import ManageBannersScreen from '../features/Admin/screens/ManageBannersScreen';
import ManageBackgroundsScreen from '../features/Admin/screens/ManageBackgroundsScreen';
import ContributionsHubScreen from '../features/Admin/screens/ContributionsHubScreen';
import ModerationHubScreen from '../features/Admin/screens/ModerationHubScreen';
import CommunicationsHubScreen from '../features/Admin/screens/CommunicationsHubScreen';

// Sub-domeniu: Events
import ManageEventsScreen from '../features/Admin/events/screens/ManageEventsScreen';
import EventFormScreen from '../features/Admin/events/screens/EventFormScreen';
import EventParticipantsScreen from '../features/Admin/events/screens/EventParticipantsScreen';

// Sub-domeniu: Users
import UserListScreen from '../features/Admin/users/screens/UserListScreen';
import UserDetailsScreen from '../features/Admin/users/screens/UserDetailsScreen';
import HourRequestsScreen from '../features/Admin/users/screens/HourRequestsScreen';
import AssignHoursScreen from '../features/Admin/users/screens/AssignHoursScreen';


// Sub-domeniu: Badges
import ManageBadgesScreen from '../features/Admin/badges/screens/ManageBadgesScreen';
import BadgeFormScreen from '../features/Admin/badges/screens/BadgeFormScreen';

// Sub-domeniu: Contribuții Speciale
import AssignContributionScreen from '../features/Admin/screens/AssignContributionScreen';
import ContributionRequestsScreen from '../features/Admin/screens/ContributionRequestsScreen';
import ManageContributionsScreen from '../features/Admin/screens/ManageContributionsScreen';
import EditContributionScreen from '../features/Admin/screens/EditContributionScreen';

// Verificare Studenți
import StudentVerificationRequestsScreen from '../features/Admin/screens/StudentVerificationRequestsScreen';
import StudentVerificationScreen from '../features/StudentVerification/screens/StudentVerificationScreen';

// Rapoarte Comentarii
import ReportedCommentsScreen from '../features/Admin/screens/ReportedCommentsScreen';

// Secret Santa, Poll-uri & Points Shop
import ManageSecretSantaScreen from '../features/Admin/screens/ManageSecretSantaScreen';
import ManagePollsScreen from '../features/Admin/screens/ManagePollsScreen';
import PollFormScreen from '../features/Admin/screens/PollFormScreen';
import ManageMerchHubScreen from '../features/Admin/screens/ManageMerchHubScreen';

const AdminMenuWithOffset = withHeaderOffset(AdminMenuScreen);

const Stack = createNativeStackNavigator();

export default function ManagementNavigator() {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();

  return (
    <View style={{ flex: 1 }}>
      <Stack.Navigator
        initialRouteName="AdminMenu"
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
            fontSize: 16,
            fontWeight: '800',
            color: colors.textPrimary,
          },
          headerBackTitleVisible: false,
          headerBackTitle: '',
          headerShown: true,
        }}
      >
        {/* --- ECRANE PARTAJATE (Admin & Coordonator) --- */}
        <Stack.Screen name="AdminMenu" component={AdminMenuWithOffset} options={{ headerShown: false }} />
        <Stack.Screen name="AdminManageEvents" component={ManageEventsScreen} options={{ title: t('admin.nav.manageEvents') }} />
        <Stack.Screen name="EventForm" component={EventFormScreen} options={{ title: t('admin.nav.eventForm') }} />
        <Stack.Screen name="EventParticipants" component={EventParticipantsScreen} options={({ route }) => ({ title: route.params?.eventTitle || t('admin.nav.participants') })} />
        <Stack.Screen name="Statistics" component={StatisticsScreen} options={{ title: t('admin.nav.statistics') }} />
        
        <Stack.Screen name="HourRequests" component={HourRequestsScreen} options={{ title: t('admin.nav.hourRequests') }} />
        <Stack.Screen name="AssignHours" component={AssignHoursScreen} options={{ title: t('admin.nav.assignHours') }} />
        
        <Stack.Screen name="ContributionsHub" component={ContributionsHubScreen} options={{ title: t('admin.nav.contributionsHub') }} />
        <Stack.Screen name="ModerationHub" component={ModerationHubScreen} options={{ title: t('admin.nav.moderationHub') }} />
        <Stack.Screen name="CommunicationsHub" component={CommunicationsHubScreen} options={{ title: t('admin.nav.communicationsHub') }} />

        {/* Ecrane Contribuții Speciale */}
        <Stack.Screen name="AssignContribution" component={AssignContributionScreen} options={{ title: t('admin.nav.assignContribution') }} />
        <Stack.Screen name="ContributionRequests" component={ContributionRequestsScreen} options={{ title: t('admin.nav.contributionRequests') }} />
        <Stack.Screen name="ManageContributions" component={ManageContributionsScreen} options={{ title: t('admin.nav.manageContributions') }} />
        <Stack.Screen name="EditContribution" component={EditContributionScreen} options={{ title: t('admin.nav.editContribution') }} />

        {/* --- ECRANE DOAR PENTRU ADMIN --- */}
        <Stack.Screen name="AdminUserList" component={UserListScreen} options={{ title: t('admin.nav.users') }} />
        <Stack.Screen name="ManageBanners" component={ManageBannersScreen} options={{ title: t('admin.nav.manageBanners') }} />
        <Stack.Screen name="SendNotification" component={SendNotificationScreen} options={{ title: t('admin.nav.sendNotification') }} />
        <Stack.Screen name="AuditLog" component={AuditLogScreen} options={{ title: t('admin.nav.auditLog') }} />
        <Stack.Screen name="ManageBadges" component={ManageBadgesScreen} options={{ title: t('admin.nav.manageBadges') }} />
        <Stack.Screen name="ManageBackgrounds" component={ManageBackgroundsScreen} options={{ title: t('admin.nav.manageBackgrounds') }} />
        <Stack.Screen name="BadgeForm" component={BadgeFormScreen} options={({ route }) => ({ title: route.params?.badge ? t('admin.nav.editBadge') : t('admin.nav.addBadge') })} />

        <Stack.Screen name="UserDetails" component={UserDetailsScreen} options={({ route }) => ({ title: route.params?.userName || t('admin.nav.userDetails') })} />

        {/* Verificare Studenți */}
        <Stack.Screen name="StudentVerificationRequests" component={StudentVerificationRequestsScreen} options={{ title: t('admin.nav.studentVerifications') }} />
        <Stack.Screen name="StudentVerification" component={StudentVerificationScreen} options={{ headerShown: false }} />

        {/* Rapoarte Comentarii */}
        <Stack.Screen name="ReportedComments" component={ReportedCommentsScreen} options={{ title: t('admin.nav.reportedComments') }} />

        {/* Secret Santa & Poll-uri */}
        <Stack.Screen name="ManagePolls" component={ManagePollsScreen} options={{ title: t('polls.admin.screenTitle') }} />
        <Stack.Screen name="PollForm" component={PollFormScreen} options={{ title: t('polls.admin.formCreateTitle') }} />
        <Stack.Screen name="ManageSecretSanta" component={ManageSecretSantaScreen} options={{ title: t('secretSanta.admin.screenTitle') }} />
        <Stack.Screen name="ManageMerchHub" component={ManageMerchHubScreen} options={{ title: t('admin.nav.pointsShop') }} />
      </Stack.Navigator>
    </View>
  );
}