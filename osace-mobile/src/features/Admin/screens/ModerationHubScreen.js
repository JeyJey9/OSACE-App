import React, { useState, useCallback, useLayoutEffect, useEffect, useMemo } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '../../Auth/AuthContext';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import api from '../../../services/api';
import AdminHubTabBar from '../components/AdminHubTabBar';
import StudentVerificationRequestsScreen from './StudentVerificationRequestsScreen';
import HourRequestsScreen from '../users/screens/HourRequestsScreen';
import ReportedCommentsScreen from './ReportedCommentsScreen';

export default function ModerationHubScreen() {
  const { user } = useAuth();
  const navigation = useNavigation();
  const route = useRoute();
  const { colors } = useThemeColor();
  const { t } = useTranslation();

  const isAdmin = user?.role === 'admin';
  const paramCounts = route.params?.counts;

  const [counts, setCounts] = useState({
    studentVerifications: paramCounts?.studentVerifications || 0,
    hourRequests: paramCounts?.hourRequests || 0,
    reportedComments: paramCounts?.reportedComments || 0,
  });

  const tabs = useMemo(() => {
    const list = [];
    if (isAdmin) {
      list.push({
        key: 'verifications',
        label: t('admin.hubs.moderation.tabStudents'),
        icon: 'card-outline',
        badgeCount: counts.studentVerifications,
      });
    }
    list.push({
      key: 'hours',
      label: t('admin.hubs.moderation.tabHours'),
      icon: 'time-outline',
      badgeCount: counts.hourRequests,
    });
    list.push({
      key: 'reports',
      label: t('admin.hubs.moderation.tabReports'),
      icon: 'flag-outline',
      badgeCount: counts.reportedComments,
    });
    return list;
  }, [isAdmin, counts.studentVerifications, counts.hourRequests, counts.reportedComments, t]);

  const resolveInitialTab = () => {
    const requested = route.params?.initialTab;
    if (requested && tabs.some((tab) => tab.key === requested)) {
      return requested;
    }
    if (isAdmin && (paramCounts?.studentVerifications || 0) > 0) return 'verifications';
    if ((paramCounts?.hourRequests || 0) > 0) return 'hours';
    if ((paramCounts?.reportedComments || 0) > 0) return 'reports';
    return isAdmin ? 'verifications' : 'hours';
  };

  const [activeTab, setActiveTab] = useState(resolveInitialTab);

  useEffect(() => {
    const requested = route.params?.initialTab;
    if (requested && tabs.some((tab) => tab.key === requested)) {
      setActiveTab(requested);
    }
  }, [route.params?.initialTab, tabs]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerLeft: () => (
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
          style={{ paddingHorizontal: 8, paddingVertical: 4, justifyContent: 'center', alignItems: 'center' }}
        >
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, colors.textPrimary]);

  const fetchCounts = useCallback(async () => {
    try {
      const res = await api.get('/api/admin/pending-counts');
      if (res?.data) {
        setCounts({
          studentVerifications: res.data.studentVerifications || 0,
          hourRequests: res.data.hourRequests || 0,
          reportedComments: res.data.reportedComments || 0,
        });
      }
    } catch (_) {}
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchCounts();
    }, [fetchCounts])
  );

  const handleSelectTab = (key) => {
    setActiveTab(key);
    fetchCounts();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AdminHubTabBar tabs={tabs} activeKey={activeTab} onSelect={handleSelectTab} />
      <View style={{ flex: 1 }}>
        {activeTab === 'verifications' && isAdmin ? (
          <StudentVerificationRequestsScreen embedded />
        ) : activeTab === 'reports' ? (
          <ReportedCommentsScreen embedded />
        ) : (
          <HourRequestsScreen embedded />
        )}
      </View>
    </View>
  );
}
