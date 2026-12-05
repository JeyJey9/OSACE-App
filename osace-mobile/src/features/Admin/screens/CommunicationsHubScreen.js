import React, { useState, useLayoutEffect, useEffect } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import AdminHubTabBar from '../components/AdminHubTabBar';
import ManageBannersScreen from './ManageBannersScreen';
import SendNotificationScreen from './SendNotificationScreen';

export default function CommunicationsHubScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { colors } = useThemeColor();
  const { t } = useTranslation();

  const [activeTab, setActiveTab] = useState(route.params?.initialTab || 'banners');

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

  const tabs = [
    {
      key: 'banners',
      label: t('admin.hubs.communications.tabBanners'),
      icon: 'megaphone-outline',
    },
    {
      key: 'notifications',
      label: t('admin.hubs.communications.tabNotifications'),
      icon: 'notifications-outline',
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AdminHubTabBar tabs={tabs} activeKey={activeTab} onSelect={setActiveTab} />
      <View style={{ flex: 1 }}>
        {activeTab === 'notifications' ? (
          <SendNotificationScreen embedded navigation={navigation} />
        ) : (
          <ManageBannersScreen embedded />
        )}
      </View>
    </View>
  );
}
