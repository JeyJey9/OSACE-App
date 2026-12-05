import React, { useState, useCallback, useLayoutEffect, useEffect } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '../../Auth/AuthContext';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import api from '../../../services/api';
import AdminHubTabBar from '../components/AdminHubTabBar';
import ContributionRequestsScreen from './ContributionRequestsScreen';
import ManageContributionsScreen from './ManageContributionsScreen';
import AssignContributionScreen from './AssignContributionScreen';

export default function ContributionsHubScreen() {
  const { user } = useAuth();
  const navigation = useNavigation();
  const route = useRoute();
  const { colors } = useThemeColor();
  const { t } = useTranslation();

  const isAdmin = user?.role === 'admin';
  const initialPending = route.params?.pendingCount || 0;

  const [pendingCount, setPendingCount] = useState(initialPending);
  const [activeTab, setActiveTab] = useState(
    route.params?.initialTab || (initialPending > 0 ? 'requests' : 'manage')
  );

  useEffect(() => {
    if (route.params?.initialTab) {
      setActiveTab(route.params.initialTab);
    }
  }, [route.params?.initialTab]);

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

  const fetchPendingCount = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await api.get('/api/admin/pending-counts');
      if (res?.data && typeof res.data.contributionRequests === 'number') {
        setPendingCount(res.data.contributionRequests);
      }
    } catch (_) {}
  }, [isAdmin]);

  useFocusEffect(
    useCallback(() => {
      fetchPendingCount();
    }, [fetchPendingCount])
  );

  const handleSelectTab = (key) => {
    setActiveTab(key);
    fetchPendingCount();
  };

  if (!isAdmin) {
    return <AssignContributionScreen embedded />;
  }

  const tabs = [
    {
      key: 'requests',
      label: t('admin.hubs.contributions.tabRequests'),
      icon: 'shield-checkmark-outline',
      badgeCount: pendingCount,
    },
    {
      key: 'manage',
      label: t('admin.hubs.contributions.tabList'),
      icon: 'list-outline',
    },
    {
      key: 'assign',
      label: t('admin.hubs.contributions.tabAssign'),
      icon: 'star-outline',
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AdminHubTabBar tabs={tabs} activeKey={activeTab} onSelect={handleSelectTab} />
      <View style={{ flex: 1 }}>
        {activeTab === 'requests' ? (
          <ContributionRequestsScreen embedded />
        ) : activeTab === 'assign' ? (
          <AssignContributionScreen embedded />
        ) : (
          <ManageContributionsScreen embedded />
        )}
      </View>
    </View>
  );
}
