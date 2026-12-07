import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  TextInput,
  ActivityIndicator,
  Pressable,
  Alert,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import Toast from 'react-native-toast-message';
import { useAuth } from '../../Auth/AuthContext';
import { usePermissions } from '../../Auth/PermissionContext';
import api from '../../../services/api';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import KeyboardAwareView from '../../../components/layout/KeyboardAwareView';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import {
  DEFAULT_PRESIDENT_NAME,
  getPresidentName,
  savePresidentName,
} from '../../../constants/orgConfig';

export default function AdminMenuScreen({ navigation }) {
  const { user } = useAuth();
  const { hasManagementAccess } = usePermissions();
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();

  const [counts, setCounts] = useState({
    hourRequests: 0,
    reportedComments: 0,
    contributionRequests: 0,
    studentVerifications: 0,
    merchOrders: 0,
  });

  const [orgModalVisible, setOrgModalVisible] = useState(false);
  const [presidentNameInput, setPresidentNameInput] = useState(DEFAULT_PRESIDENT_NAME);
  const [loadingOrgSettings, setLoadingOrgSettings] = useState(false);
  const [savingOrgSettings, setSavingOrgSettings] = useState(false);

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const fetchCounts = useCallback(async () => {
    try {
      const response = await api.get('/api/admin/pending-counts');
      if (response && response.data) {
        setCounts(response.data);
      }
    } catch (error) {
      console.error('Eroare la preluarea numerelor de cereri pending:', error);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (user && (user.role === 'admin' || user.role === 'coordonator')) {
        fetchCounts();
      }
    }, [user, fetchCounts])
  );

  const openOrgSettingsModal = async () => {
    setOrgModalVisible(true);
    setLoadingOrgSettings(true);
    try {
      const currentName = await getPresidentName();
      setPresidentNameInput(currentName || DEFAULT_PRESIDENT_NAME);
    } finally {
      setLoadingOrgSettings(false);
    }
  };

  const handleSaveOrgSettings = async () => {
    const trimmed = presidentNameInput.trim();
    if (trimmed.length < 2 || trimmed.length > 120) {
      Alert.alert(t('common.error'), t('admin.menu.orgModal.invalidLength'));
      return;
    }

    setSavingOrgSettings(true);
    try {
      const savedName = await savePresidentName(trimmed);
      setPresidentNameInput(savedName);
      setOrgModalVisible(false);
      Toast.show({
        type: 'success',
        text1: t('common.saved'),
        text2: t('admin.menu.orgModal.savedBody'),
      });
    } catch (error) {
      Alert.alert(
        t('common.error'),
        error.response?.data?.error || error.message || t('admin.menu.orgModal.saveError')
      );
    } finally {
      setSavingOrgSettings(false);
    }
  };

  const isAdmin = user?.role === 'admin';
  const isCoordinator = user?.role === 'coordonator';

  if (!user || (!isAdmin && !isCoordinator && !hasManagementAccess)) {
    return (
      <ScreenContainer>
        <Text style={styles.loadingTitle}>{t('admin.menu.accessDenied')}</Text>
      </ScreenContainer>
    );
  }

  const pendingChips = [];
  if (isAdmin && counts.studentVerifications > 0) {
    pendingChips.push({
      key: 'verifications',
      label: `${t('admin.menu.pendingStudents')} (${counts.studentVerifications})`,
      onPress: () => navigation.navigate('ModerationHub', { initialTab: 'verifications', counts }),
    });
  }
  if ((isAdmin || isCoordinator) && counts.hourRequests > 0) {
    pendingChips.push({
      key: 'hours',
      label: `${t('admin.menu.pendingHours')} (${counts.hourRequests})`,
      onPress: () => navigation.navigate('ModerationHub', { initialTab: 'hours', counts }),
    });
  }
  if (isAdmin && counts.contributionRequests > 0) {
    pendingChips.push({
      key: 'contributions',
      label: `${t('admin.menu.pendingContributions')} (${counts.contributionRequests})`,
      onPress: () =>
        navigation.navigate('ContributionsHub', {
          initialTab: 'requests',
          pendingCount: counts.contributionRequests,
        }),
    });
  }
  if ((isAdmin || isCoordinator) && counts.reportedComments > 0) {
    pendingChips.push({
      key: 'reports',
      label: `${t('admin.menu.pendingReports')} (${counts.reportedComments})`,
      onPress: () => navigation.navigate('ModerationHub', { initialTab: 'reports', counts }),
    });
  }
  if (isAdmin && counts.merchOrders > 0) {
    pendingChips.push({
      key: 'merchOrders',
      label: `${t('admin.menu.pendingMerchOrders')} (${counts.merchOrders})`,
      onPress: () => navigation.navigate('ManageMerchHub'),
    });
  }

  const moderationTotalBadge =
    (isAdmin ? counts.studentVerifications || 0 : 0) +
    (counts.hourRequests || 0) +
    (counts.reportedComments || 0);

  const sections = [
    {
      key: 'operations',
      title: t('admin.menu.sections.operations'),
      items: [
        (isAdmin || isCoordinator || hasManagementAccess) && {
          key: 'activities',
          title: t('admin.menu.activities'),
          icon: 'calendar-outline',
          color: colors.primary,
          onPress: () => navigation.navigate('AdminManageEvents'),
        },
        isAdmin && {
          key: 'users',
          title: t('admin.menu.users'),
          icon: 'people-circle-outline',
          color: '#3b82f6',
          onPress: () => navigation.navigate('AdminUserList'),
        },
        (isAdmin || isCoordinator) && {
          key: 'contributions',
          title: t('admin.menu.contributionsHub'),
          subtitle: isAdmin
            ? t('admin.menu.contributionsHubSubAdmin')
            : t('admin.menu.contributionsHubSubCoord'),
          icon: 'star-outline',
          color: '#f59e0b',
          badgeCount: isAdmin ? counts.contributionRequests : 0,
          onPress: () =>
            navigation.navigate('ContributionsHub', {
              pendingCount: counts.contributionRequests,
            }),
        },
        (isAdmin || isCoordinator) && {
          key: 'moderation',
          title: t('admin.menu.moderationHub'),
          subtitle: isAdmin
            ? t('admin.menu.moderationHubSubAdmin')
            : t('admin.menu.moderationHubSubCoord'),
          icon: 'shield-checkmark-outline',
          color: '#ef4444',
          badgeCount: moderationTotalBadge,
          onPress: () => navigation.navigate('ModerationHub', { counts }),
        },
      ].filter(Boolean),
    },
    {
      key: 'community',
      title: t('admin.menu.sections.community'),
      items: [
        isAdmin && {
          key: 'communications',
          title: t('admin.menu.communicationsHub'),
          subtitle: t('admin.menu.communicationsHubSub'),
          icon: 'megaphone-outline',
          color: colors.primary,
          onPress: () => navigation.navigate('CommunicationsHub'),
        },
        (isAdmin || isCoordinator) && {
          key: 'polls',
          title: t('admin.menu.polls'),
          icon: 'bar-chart-outline',
          color: '#10b981',
          onPress: () => navigation.navigate('ManagePolls'),
        },
        isAdmin && {
          key: 'badges',
          title: t('admin.menu.badges'),
          icon: 'ribbon-outline',
          color: '#a855f7',
          onPress: () => navigation.navigate('ManageBadges'),
        },
        isAdmin && {
          key: 'backgrounds',
          title: t('admin.menu.backgrounds'),
          subtitle: t('admin.menu.backgroundsSub'),
          icon: 'image-outline',
          color: '#6366f1',
          onPress: () => navigation.navigate('ManageBackgrounds'),
        },
        isAdmin && {
          key: 'secretSanta',
          title: t('admin.menu.secretSanta'),
          icon: 'gift-outline',
          color: '#e11d48',
          onPress: () => navigation.navigate('ManageSecretSanta'),
        },
        isAdmin && {
          key: 'pointsShop',
          title: t('admin.menu.pointsShop'),
          subtitle: t('admin.menu.pointsShopSub'),
          icon: 'storefront-outline',
          color: '#0ea5e9',
          badgeCount: counts.merchOrders || 0,
          onPress: () => navigation.navigate('ManageMerchHub'),
        },
      ].filter(Boolean),
    },
    {
      key: 'system',
      title: t('admin.menu.sections.system'),
      items: [
        (isAdmin || isCoordinator) && {
          key: 'statistics',
          title: t('admin.menu.statistics'),
          icon: 'stats-chart-outline',
          color: '#06b6d4',
          onPress: () => navigation.navigate('Statistics'),
        },
        isAdmin && {
          key: 'logs',
          title: t('admin.menu.logs'),
          icon: 'document-text-outline',
          color: '#64748b',
          onPress: () => navigation.navigate('AuditLog'),
        },
        isAdmin && {
          key: 'orgSettings',
          title: t('admin.menu.orgSettings'),
          icon: 'business-outline',
          color: colors.primary,
          onPress: openOrgSettingsModal,
        },
      ].filter(Boolean),
    },
  ].filter((section) => section.items.length > 0);

  return (
    <ScreenContainer scrollable={true}>
      <View style={styles.container}>
        {pendingChips.length > 0 && (
          <View style={styles.pendingBanner}>
            <View style={styles.pendingHeader}>
              <Ionicons name="alert-circle" size={16} color="#ef4444" />
              <Text style={styles.pendingTitle}>{t('admin.menu.pendingTitle')}</Text>
            </View>
            <View style={styles.pendingChipsRow}>
              {pendingChips.map((chip) => (
                <TouchableOpacity
                  key={chip.key}
                  style={styles.pendingChip}
                  onPress={chip.onPress}
                  activeOpacity={0.75}
                >
                  <Text style={styles.pendingChipText}>{chip.label}</Text>
                  <Ionicons name="chevron-forward" size={13} color={isDark ? '#fca5a5' : '#b91c1c'} />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {sections.map((section) => (
          <View key={section.key} style={styles.sectionBlock}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <View style={styles.sectionCard}>
              {section.items.map((item, idx) => (
                <React.Fragment key={item.key}>
                  <TouchableOpacity
                    style={styles.rowButton}
                    onPress={item.onPress}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.iconBox, { backgroundColor: item.color + '1A' }]}>
                      <Ionicons name={item.icon} size={20} color={item.color} />
                    </View>
                    <View style={styles.rowTextWrap}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      {!!item.subtitle && (
                        <Text style={styles.rowSubtitle} numberOfLines={1}>
                          {item.subtitle}
                        </Text>
                      )}
                    </View>
                    {item.badgeCount > 0 && (
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>
                          {item.badgeCount > 99 ? '99+' : item.badgeCount}
                        </Text>
                      </View>
                    )}
                    <Ionicons
                      name="chevron-forward"
                      size={17}
                      color={colors.textSecondary}
                      style={styles.chevron}
                    />
                  </TouchableOpacity>
                  {idx < section.items.length - 1 && <View style={styles.divider} />}
                </React.Fragment>
              ))}
            </View>
          </View>
        ))}
      </View>

      <Modal
        visible={orgModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => !savingOrgSettings && setOrgModalVisible(false)}
      >
        <KeyboardAwareView isModal style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => !savingOrgSettings && setOrgModalVisible(false)}
          >
            <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
              <View style={styles.modalHeader}>
                <View style={styles.modalTitleRow}>
                  <View style={styles.modalIconBadge}>
                    <Ionicons name="business-outline" size={20} color={colors.primary} />
                  </View>
                  <Text style={styles.modalTitle}>{t('admin.menu.orgModal.title')}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => !savingOrgSettings && setOrgModalVisible(false)}
                  disabled={savingOrgSettings}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close" size={22} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <Text style={styles.modalLabel}>{t('admin.menu.orgModal.presidentLabel')}</Text>
              <Text style={styles.modalHint}>
                {t('admin.menu.orgModal.presidentHint')}
              </Text>

              {loadingOrgSettings ? (
                <View style={styles.modalLoader}>
                  <ActivityIndicator size="small" color={colors.primary} />
                </View>
              ) : (
                <TextInput
                  style={styles.modalInput}
                  value={presidentNameInput}
                  onChangeText={setPresidentNameInput}
                  placeholder={DEFAULT_PRESIDENT_NAME}
                  placeholderTextColor={colors.textSecondary}
                  maxLength={120}
                  autoCapitalize="words"
                  editable={!savingOrgSettings}
                />
              )}

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={[styles.modalBtn, styles.modalCancelBtn]}
                  onPress={() => setOrgModalVisible(false)}
                  disabled={savingOrgSettings}
                >
                  <Text style={styles.modalCancelText}>{t('common.cancel')}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.modalBtn,
                    styles.modalSaveBtn,
                    (loadingOrgSettings || savingOrgSettings) && { opacity: 0.6 },
                  ]}
                  onPress={handleSaveOrgSettings}
                  disabled={loadingOrgSettings || savingOrgSettings}
                >
                  {savingOrgSettings ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Text style={styles.modalSaveText}>{t('common.save')}</Text>
                  )}
                </TouchableOpacity>
              </View>
            </Pressable>
          </Pressable>
        </KeyboardAwareView>
      </Modal>
    </ScreenContainer>
  );
}

const createStyles = (colors, isDark) => StyleSheet.create({
  loadingTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    padding: 20,
    color: colors.textPrimary,
  },
  container: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 10,
  },
  pendingBanner: {
    backgroundColor: isDark ? 'rgba(231, 76, 60, 0.12)' : '#FEF2F2',
    borderColor: isDark ? 'rgba(231, 76, 60, 0.3)' : '#FECACA',
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    marginBottom: 18,
  },
  pendingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  pendingTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: isDark ? '#fca5a5' : '#b91c1c',
    letterSpacing: 0.3,
  },
  pendingChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pendingChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: isDark ? 'rgba(231, 76, 60, 0.22)' : '#FFFFFF',
    borderColor: isDark ? 'rgba(231, 76, 60, 0.4)' : '#FCA5A5',
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
  },
  pendingChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: isDark ? '#fecaca' : '#991b1b',
  },
  sectionBlock: {
    marginBottom: 18,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 1.4,
    marginBottom: 8,
    marginLeft: 4,
  },
  sectionCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.06)' : colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: isDark ? 0.2 : 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  rowButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 13,
  },
  rowTextWrap: {
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  rowSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  badge: {
    backgroundColor: '#e74c3c',
    borderRadius: 10,
    minWidth: 22,
    height: 22,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
    marginRight: 8,
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
  },
  chevron: {
    opacity: 0.5,
  },
  divider: {
    height: 1,
    backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#F1F5F9',
    marginLeft: 67,
    marginRight: 14,
  },
  modalOverlay: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.1)' : colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primary + '18',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  modalLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  modalHint: {
    fontSize: 12.5,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: 14,
  },
  modalLoader: {
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 18,
  },
  modalInput: {
    borderWidth: 1.5,
    borderColor: isDark ? 'rgba(255,255,255,0.14)' : colors.border,
    backgroundColor: colors.background,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 20,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  modalBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtn: {
    backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#f1f5f9',
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  modalSaveBtn: {
    backgroundColor: colors.primary,
  },
  modalSaveText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#ffffff',
  },
});
