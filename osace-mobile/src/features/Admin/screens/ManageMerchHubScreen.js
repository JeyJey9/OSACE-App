import React, { useState, useCallback, useMemo, useLayoutEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Switch,
  TextInput,
  Modal,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Share,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import Toast from 'react-native-toast-message';
import { format } from 'date-fns';
import api from '../../../services/api';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import EmptyState from '../../../components/EmptyState';
import KeyboardAwareView, { KeyboardAwareScrollView } from '../../../components/layout/KeyboardAwareView';
import AdminHubTabBar from '../components/AdminHubTabBar';
import MerchItemFormModal from '../components/MerchItemFormModal';
import MerchItemModal from '../../Merch/components/MerchItemModal';
import ProfileBackgroundLayer from '../../Cosmetics/components/ProfileBackgroundLayer';
import FramedAvatar from '../../Cosmetics/components/FramedAvatar';
import { getRarityMeta, resolveThemePalette } from '../../Cosmetics/cosmeticPresets';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { useAppConfig } from '../../Config/AppConfigContext';

function resolveImageUrl(url) {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${api.defaults.baseURL}${url.startsWith('/') ? '' : '/'}${url}`;
}

function formatOpts(selectedOptions) {
  if (!Array.isArray(selectedOptions) || selectedOptions.length === 0) return '';
  return selectedOptions.map((o) => `${o.group_label}: ${o.label || o.value}`).join(' • ');
}

function getBatchBadgeColors(status, isDark) {
  switch (status) {
    case 'in_production':
      return { bg: isDark ? 'rgba(59,130,246,0.2)' : '#dbeafe', text: '#2563eb' };
    case 'ready_for_pickup':
      return { bg: isDark ? 'rgba(16,185,129,0.2)' : '#d1fae5', text: '#059669' };
    default:
      return { bg: isDark ? 'rgba(100,116,139,0.22)' : '#f1f5f9', text: '#64748b' };
  }
}

export default function ManageMerchHubScreen() {
  const { colors, isDark } = useThemeColor();
  const { t, dateLocale } = useTranslation();
  const navigation = useNavigation();
  const { refreshFeatures } = useAppConfig();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [activeTab, setActiveTab] = useState('requests');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Requests state
  const [pendingOrders, setPendingOrders] = useState([]);
  const [selectedOrderIds, setSelectedOrderIds] = useState([]);
  const [batchModalVisible, setBatchModalVisible] = useState(false);
  const [batchTitleInput, setBatchTitleInput] = useState('');
  const [batchNotesInput, setBatchNotesInput] = useState('');
  const [creatingBatch, setCreatingBatch] = useState(false);

  // Reject modal
  const [rejectOrderTarget, setRejectOrderTarget] = useState(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');

  // Batches state
  const [batches, setBatches] = useState([]);
  const [expandedBatchId, setExpandedBatchId] = useState(null);
  const [batchDetailsMap, setBatchDetailsMap] = useState({});
  const [loadingBatchId, setLoadingBatchId] = useState(null);

  // Catalog state
  const [catalogMode, setCatalogMode] = useState('merch'); // 'merch' | 'cosmetics'
  const [catalogItems, setCatalogItems] = useState([]);
  const [showArchived, setShowArchived] = useState(false);
  const [badgesList, setBadgesList] = useState([]);
  const [formModalVisible, setFormModalVisible] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [previewItem, setPreviewItem] = useState(null);

  // Cosmetics admin state
  const [cosmeticsList, setCosmeticsList] = useState([]);
  const [editingCosmetic, setEditingCosmetic] = useState(null);
  const [cosmCostInput, setCosmCostInput] = useState('');
  const [cosmRarityInput, setCosmRarityInput] = useState('common');
  const [cosmActiveInput, setCosmActiveInput] = useState(true);
  const [savingCosmetic, setSavingCosmetic] = useState(false);
  const [grantCosmeticTarget, setGrantCosmeticTarget] = useState(null);
  const [grantSearch, setGrantSearch] = useState('');
  const [grantingCosmetic, setGrantingCosmetic] = useState(false);

  // Settings & Adjustments state
  const [shopEnabled, setShopEnabled] = useState(false);
  const [startDateInput, setStartDateInput] = useState('2026-09-01');
  const [rateInput, setRateInput] = useState('10');
  const [multiplierInput, setMultiplierInput] = useState('1.0');
  const [savingSettings, setSavingSettings] = useState(false);

  const [usersList, setUsersList] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [selectedAdjUser, setSelectedAdjUser] = useState(null);
  const [adjDeltaInput, setAdjDeltaInput] = useState('');
  const [adjReasonInput, setAdjReasonInput] = useState('');
  const [adjustments, setAdjustments] = useState([]);
  const [savingAdj, setSavingAdj] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerLeft: () => (
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
          style={{ paddingHorizontal: 8, paddingVertical: 4 }}
        >
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, colors.textPrimary]);

  const loadAllData = useCallback(
    async (isPull = false) => {
      if (!isPull) setLoading(true);
      try {
        const [ordersRes, batchesRes, itemsRes, cosmeticsRes, settingsRes, badgesRes, adjRes, usersRes] =
          await Promise.all([
            api.get('/api/merch/admin/orders?status=pending&unassigned=1'),
            api.get('/api/merch/admin/batches'),
            api.get(`/api/merch/admin/items?include_archived=${showArchived ? '1' : '0'}`),
            api.get('/api/cosmetics/admin/all').catch(() => ({ data: [] })),
            api.get('/api/merch/admin/settings'),
            api.get('/api/merch/admin/badges-list').catch(() => ({ data: [] })),
            api.get('/api/merch/admin/adjustments').catch(() => ({ data: [] })),
            api.get('/api/admin/users').catch(() => ({ data: [] })),
          ]);

        const nextPending = Array.isArray(ordersRes.data) ? ordersRes.data : [];
        setPendingOrders(nextPending);
        setSelectedOrderIds((prev) => {
          const validIds = new Set(nextPending.map((o) => o.id));
          const kept = prev.filter((id) => validIds.has(id));
          return kept.length > 0 ? kept : nextPending.map((o) => o.id);
        });

        setBatches(Array.isArray(batchesRes.data) ? batchesRes.data : []);
        setCatalogItems(Array.isArray(itemsRes.data) ? itemsRes.data : []);
        setCosmeticsList(Array.isArray(cosmeticsRes.data) ? cosmeticsRes.data : []);
        setBadgesList(Array.isArray(badgesRes.data) ? badgesRes.data : []);
        setAdjustments(Array.isArray(adjRes.data) ? adjRes.data : []);
        setUsersList(Array.isArray(usersRes.data) ? usersRes.data : []);

        if (settingsRes?.data) {
          setShopEnabled(Boolean(settingsRes.data.enabled));
          setStartDateInput(settingsRes.data.start_date || '2026-09-01');
          setRateInput(String(settingsRes.data.points_per_hour ?? 10));
          setMultiplierInput(String(settingsRes.data.multiplier ?? 1.0));
        }
      } catch (err) {
        console.error('[ManageMerchHub] Load error:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showArchived]
  );

  useFocusEffect(
    useCallback(() => {
      loadAllData(false);
    }, [loadAllData])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadAllData(true);
  }, [loadAllData]);

  const loadBatchDetails = async (batchId) => {
    setLoadingBatchId(batchId);
    try {
      const res = await api.get(`/api/merch/admin/batches/${batchId}`);
      setBatchDetailsMap((prev) => ({ ...prev, [batchId]: res.data }));
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setLoadingBatchId(null);
    }
  };

  const toggleExpandBatch = (batchId) => {
    if (expandedBatchId === batchId) {
      setExpandedBatchId(null);
    } else {
      setExpandedBatchId(batchId);
      loadBatchDetails(batchId);
    }
  };

  const toggleSelectOrder = (id) => {
    setSelectedOrderIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const openCreateBatchModal = () => {
    const monthName = format(new Date(), 'MMMM yyyy', { locale: dateLocale });
    const capMonth = monthName.charAt(0).toUpperCase() + monthName.slice(1);
    setBatchTitleInput(`Tranșa ${capMonth}`);
    setBatchNotesInput('');
    setBatchModalVisible(true);
  };

  const handleCreateBatch = async () => {
    const title = batchTitleInput.trim();
    if (title.length < 2) {
      Alert.alert(t('common.error'), t('merch.admin.requests.batchNameLabel'));
      return;
    }
    setCreatingBatch(true);
    try {
      const res = await api.post('/api/merch/admin/batches', {
        title,
        notes: batchNotesInput.trim() || null,
        order_ids: selectedOrderIds,
      });
      setBatchModalVisible(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Toast.show({
        type: 'success',
        text1: t('common.saved'),
        text2: t('merch.admin.requests.batchCreatedToast', {
          count: res.data?.assigned_count ?? selectedOrderIds.length,
        }),
      });
      setActiveTab('batches');
      loadAllData(true);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setCreatingBatch(false);
    }
  };

  const handleConfirmRejectOrder = async () => {
    if (!rejectOrderTarget) return;
    try {
      await api.patch(`/api/merch/admin/orders/${rejectOrderTarget.id}/status`, {
        status: 'rejected',
        admin_note: rejectReasonInput.trim() || null,
      });
      Toast.show({
        type: 'success',
        text1: t('common.success'),
        text2: t('merch.admin.requests.rejectSuccess'),
      });
      const batchId = rejectOrderTarget.batch_id;
      setRejectOrderTarget(null);
      setRejectReasonInput('');
      await loadAllData(true);
      if (batchId && expandedBatchId === batchId) {
        loadBatchDetails(batchId);
      }
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    }
  };

  const handleMarkOrderPickedUp = async (order) => {
    try {
      Haptics.selectionAsync().catch(() => {});
      await api.patch(`/api/merch/admin/orders/${order.id}/status`, { status: 'picked_up' });
      await loadAllData(true);
      if (order.batch_id) loadBatchDetails(order.batch_id);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    }
  };

  const handleBatchStatusChange = (batch, nextStatus) => {
    const performUpdate = async () => {
      try {
        await api.patch(`/api/merch/admin/batches/${batch.id}/status`, { status: nextStatus });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        await loadAllData(true);
        if (expandedBatchId === batch.id) loadBatchDetails(batch.id);
      } catch (err) {
        Alert.alert(t('common.error'), err.response?.data?.error || err.message);
      }
    };

    if (nextStatus === 'ready_for_pickup') {
      Alert.alert(
        t('merch.admin.batches.markReadyConfirmTitle'),
        t('merch.admin.batches.markReadyConfirmBody'),
        [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('common.confirm') || 'OK', onPress: performUpdate },
        ]
      );
    } else {
      performUpdate();
    }
  };

  const handleExportCsv = async (batch) => {
    try {
      const res = await api.get(`/api/merch/admin/batches/${batch.id}/export`, {
        responseType: 'text',
      });
      const csvText = typeof res.data === 'string' ? res.data : '';
      if (!csvText.trim()) {
        Alert.alert(t('common.error'), t('merch.admin.batches.csvEmptyError'));
        return;
      }

      const fileUri = `${FileSystem.cacheDirectory}osace-transa-${batch.id}.csv`;
      await FileSystem.writeAsStringAsync(fileUri, csvText, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'text/csv',
          dialogTitle: batch.title,
        });
      } else {
        await Share.share({ message: csvText, title: `${batch.title}.csv` });
      }
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    }
  };

  const handleDuplicateItem = async (item) => {
    try {
      await api.post(`/api/merch/admin/items/${item.id}/duplicate`);
      Toast.show({ type: 'success', text1: t('common.saved') });
      loadAllData(true);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    }
  };

  const openEditCosmetic = (cosm) => {
    setEditingCosmetic(cosm);
    setCosmCostInput(String(cosm.points_cost ?? 0));
    setCosmRarityInput(cosm.rarity || 'common');
    setCosmActiveInput(cosm.is_active !== false);
  };

  const handleSaveCosmetic = async () => {
    if (!editingCosmetic) return;
    setSavingCosmetic(true);
    try {
      await api.put(`/api/cosmetics/admin/items/${encodeURIComponent(editingCosmetic.key)}`, {
        points_cost: parseInt(cosmCostInput, 10) || 0,
        rarity: cosmRarityInput,
        is_active: cosmActiveInput,
      });
      Toast.show({
        type: 'success',
        text1: t('common.saved'),
        text2: t('merch.cosmetics.admin.savedToast'),
      });
      setEditingCosmetic(null);
      loadAllData(true);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setSavingCosmetic(false);
    }
  };

  const handleToggleCosmeticActive = async (cosm) => {
    try {
      await api.put(`/api/cosmetics/admin/items/${encodeURIComponent(cosm.key)}`, {
        is_active: !cosm.is_active,
      });
      loadAllData(true);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    }
  };

  const handleGrantCosmeticToUser = async (targetUser) => {
    if (!grantCosmeticTarget || !targetUser) return;
    setGrantingCosmetic(true);
    try {
      await api.post('/api/cosmetics/admin/grant', {
        user_id: targetUser.id,
        cosmetic_key: grantCosmeticTarget.key,
      });
      Toast.show({
        type: 'success',
        text1: t('common.saved'),
        text2: t('merch.cosmetics.admin.grantSuccess'),
      });
      setGrantCosmeticTarget(null);
      setGrantSearch('');
      loadAllData(true);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setGrantingCosmetic(false);
    }
  };

  const filteredGrantUsers = useMemo(() => {
    const q = grantSearch.trim().toLowerCase();
    if (!q) return usersList.slice(0, 8);
    return usersList
      .filter((u) =>
        `${u.display_name || ''} ${u.first_name || ''} ${u.last_name || ''} ${u.email || ''}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 12);
  }, [usersList, grantSearch]);

  const handleToggleItemActive = async (item) => {
    try {
      await api.put(`/api/merch/admin/items/${item.id}`, {
        ...item,
        is_active: !item.is_active,
      });
      loadAllData(true);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    }
  };

  const handleDeleteOrArchiveItem = (item) => {
    Alert.alert(
      t('merch.admin.catalog.deleteConfirmTitle'),
      t('merch.admin.catalog.deleteConfirmBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: item.orders_count > 0 ? t('merch.admin.catalog.archiveBtn') : t('merch.admin.catalog.deleteBtn'),
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await api.delete(`/api/merch/admin/items/${item.id}`);
              Toast.show({
                type: 'success',
                text1: t('common.success'),
                text2: res.data?.message || '',
              });
              loadAllData(true);
            } catch (err) {
              Alert.alert(t('common.error'), err.response?.data?.error || err.message);
            }
          },
        },
      ]
    );
  };

  const handleMoveItem = async (idx, dir) => {
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= catalogItems.length) return;
    const copy = [...catalogItems];
    [copy[idx], copy[swapIdx]] = [copy[swapIdx], copy[idx]];
    const orderPayload = copy.map((it, i) => ({ id: it.id, sort_order: i * 10 }));
    setCatalogItems(copy);
    try {
      await api.patch('/api/merch/admin/items/reorder', { order: orderPayload });
    } catch {
      loadAllData(true);
    }
  };

  const handleToggleShopEnabled = async (nextVal) => {
    setShopEnabled(nextVal);
    try {
      await api.put('/api/merch/admin/settings', { enabled: nextVal });
      await refreshFeatures();
      Toast.show({
        type: 'success',
        text1: t('common.saved'),
        text2: t('merch.admin.settings.settingsSavedToast'),
      });
    } catch (err) {
      setShopEnabled(!nextVal);
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      await api.put('/api/merch/admin/settings', {
        enabled: shopEnabled,
        start_date: startDateInput.trim(),
        points_per_hour: parseFloat(rateInput),
        multiplier: parseFloat(multiplierInput),
      });
      await refreshFeatures();
      Toast.show({
        type: 'success',
        text1: t('common.saved'),
        text2: t('merch.admin.settings.settingsSavedToast'),
      });
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setSavingSettings(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return [];
    return usersList
      .filter((u) => {
        const full = `${u.first_name || ''} ${u.last_name || ''} ${u.display_name || ''} ${u.email || ''}`.toLowerCase();
        return full.includes(q);
      })
      .slice(0, 6);
  }, [usersList, userSearch]);

  const handleAdjustPoints = async () => {
    if (!selectedAdjUser) {
      Alert.alert(t('common.error'), t('merch.admin.settings.selectUserLabel'));
      return;
    }
    const delta = parseInt(adjDeltaInput, 10);
    if (isNaN(delta) || delta === 0) {
      Alert.alert(t('common.error'), t('merch.admin.settings.deltaLabel'));
      return;
    }
    if (adjReasonInput.trim().length < 2) {
      Alert.alert(t('common.error'), t('merch.admin.settings.reasonLabel'));
      return;
    }

    setSavingAdj(true);
    try {
      await api.post('/api/merch/admin/adjust-points', {
        user_id: selectedAdjUser.id,
        points_delta: delta,
        reason: adjReasonInput.trim(),
      });
      Toast.show({
        type: 'success',
        text1: t('common.saved'),
        text2: t('merch.admin.settings.adjustSuccessToast'),
      });
      setSelectedAdjUser(null);
      setUserSearch('');
      setAdjDeltaInput('');
      setAdjReasonInput('');
      loadAllData(true);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setSavingAdj(false);
    }
  };

  const tabs = [
    { key: 'requests', label: t('merch.admin.tabs.requests'), icon: 'file-tray-full-outline', badgeCount: pendingOrders.length },
    { key: 'batches', label: t('merch.admin.tabs.batches'), icon: 'layers-outline' },
    { key: 'catalog', label: t('merch.admin.tabs.catalog'), icon: 'pricetags-outline' },
    { key: 'settings', label: t('merch.admin.tabs.settings'), icon: 'options-outline' },
  ];

  return (
    <ScreenContainer scrollable={false}>
      <AdminHubTabBar tabs={tabs} activeKey={activeTab} onSelect={setActiveTab} />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <KeyboardAwareScrollView
          extraScrollHeight={48}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom + 24, 40) },
          ]}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
          }
        >
          {/* TAB 1: CERERI NOI */}
          {activeTab === 'requests' && (
            <>
              {pendingOrders.length > 0 && (
                <View style={styles.requestsTopBar}>
                  <TouchableOpacity
                    style={styles.selectAllBtn}
                    onPress={() => {
                      if (selectedOrderIds.length === pendingOrders.length) {
                        setSelectedOrderIds([]);
                      } else {
                        setSelectedOrderIds(pendingOrders.map((o) => o.id));
                      }
                    }}
                  >
                    <Ionicons
                      name={
                        selectedOrderIds.length === pendingOrders.length
                          ? 'checkbox'
                          : 'square-outline'
                      }
                      size={18}
                      color={colors.primary}
                    />
                    <Text style={styles.selectAllText}>
                      {selectedOrderIds.length === pendingOrders.length
                        ? t('merch.admin.requests.deselectAll')
                        : t('merch.admin.requests.selectAll')}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.createBatchBtn,
                      selectedOrderIds.length === 0 && { opacity: 0.45 },
                    ]}
                    disabled={selectedOrderIds.length === 0}
                    onPress={openCreateBatchModal}
                  >
                    <Ionicons name="layers-outline" size={16} color="#fff" />
                    <Text style={styles.createBatchBtnText}>
                      {t('merch.admin.requests.createBatchBtn', { count: selectedOrderIds.length })}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {pendingOrders.length === 0 ? (
                <EmptyState
                  icon="checkmark-circle-outline"
                  title={t('merch.admin.requests.emptyTitle')}
                  subtitle={t('merch.admin.requests.emptySub')}
                />
              ) : (
                pendingOrders.map((order) => {
                  const isSelected = selectedOrderIds.includes(order.id);
                  const optsLabel = formatOpts(order.selected_options);
                  const fullName =
                    [order.last_name, order.first_name].filter(Boolean).join(' ').trim() ||
                    order.display_name ||
                    order.email;
                  const dateStr = order.created_at
                    ? format(new Date(String(order.created_at).replace(' ', 'T')), 'dd MMM, HH:mm', { locale: dateLocale })
                    : '';

                  return (
                    <View key={order.id} style={styles.orderAdminCard}>
                      <TouchableOpacity
                        style={styles.orderAdminTop}
                        onPress={() => toggleSelectOrder(order.id)}
                        activeOpacity={0.75}
                      >
                        <Ionicons
                          name={isSelected ? 'checkbox' : 'square-outline'}
                          size={22}
                          color={isSelected ? colors.primary : colors.textSecondary}
                          style={{ marginTop: 2 }}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.orderAdminItem}>{order.item_title_snapshot}</Text>
                          <Text style={styles.orderAdminUser}>
                            {fullName} • {order.points_spent} {t('merch.ptsUnit')} • {dateStr}
                          </Text>
                          {!!optsLabel && <Text style={styles.orderAdminOpts}>{optsLabel}</Text>}
                          {!!order.engraving_text && (
                            <Text style={styles.orderAdminEngraving}>
                              {t('merch.orders.engravingPrefix')} „{order.engraving_text}”
                            </Text>
                          )}
                        </View>
                      </TouchableOpacity>

                      <View style={styles.orderAdminActions}>
                        <TouchableOpacity
                          style={styles.rejectBtn}
                          onPress={() => {
                            setRejectOrderTarget(order);
                            setRejectReasonInput('');
                          }}
                        >
                          <Ionicons name="close-circle-outline" size={15} color="#ef4444" />
                          <Text style={styles.rejectBtnText}>{t('merch.admin.requests.rejectBtn')}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })
              )}
            </>
          )}

          {/* TAB 2: TRANȘE LUNARE */}
          {activeTab === 'batches' && (
            <>
              {batches.length === 0 ? (
                <EmptyState
                  icon="layers-outline"
                  title={t('merch.admin.batches.emptyTitle')}
                  subtitle={t('merch.admin.batches.emptySub')}
                />
              ) : (
                batches.map((batch) => {
                  const isExpanded = expandedBatchId === batch.id;
                  const details = batchDetailsMap[batch.id];
                  const bColors = getBatchBadgeColors(batch.status, isDark);

                  return (
                    <View key={batch.id} style={styles.batchCard}>
                      <TouchableOpacity
                        style={styles.batchHeader}
                        onPress={() => toggleExpandBatch(batch.id)}
                        activeOpacity={0.8}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.batchTitle}>{batch.title}</Text>
                          <Text style={styles.batchSub}>
                            {t('merch.admin.batches.ordersInBatch', { count: batch.total_orders })} •{' '}
                            {batch.picked_up_count}/{batch.total_orders} {t('merch.orders.status.picked_up').toLowerCase()}
                          </Text>
                        </View>
                        <View style={[styles.statusPill, { backgroundColor: bColors.bg }]}>
                          <Text style={[styles.statusPillText, { color: bColors.text }]}>
                            {t(`merch.admin.batches.status.${batch.status}`)}
                          </Text>
                        </View>
                        <Ionicons
                          name={isExpanded ? 'chevron-up' : 'chevron-down'}
                          size={20}
                          color={colors.textSecondary}
                        />
                      </TouchableOpacity>

                      {isExpanded && (
                        <View style={styles.batchBody}>
                          {loadingBatchId === batch.id || !details ? (
                            <ActivityIndicator color={colors.primary} style={{ marginVertical: 14 }} />
                          ) : (
                            <>
                              {/* Actions row */}
                              <View style={styles.batchActionsWrap}>
                                <TouchableOpacity
                                  style={styles.csvBtn}
                                  onPress={() => handleExportCsv(batch)}
                                >
                                  <Ionicons name="download-outline" size={16} color={colors.primary} />
                                  <Text style={styles.csvBtnText}>
                                    {t('merch.admin.batches.exportCsvBtn')}
                                  </Text>
                                </TouchableOpacity>

                                {batch.status === 'in_production' && (
                                  <TouchableOpacity
                                    style={styles.readyPushBtn}
                                    onPress={() => handleBatchStatusChange(batch, 'ready_for_pickup')}
                                  >
                                    <Ionicons name="notifications-outline" size={16} color="#fff" />
                                    <Text style={styles.readyPushBtnText}>
                                      {t('merch.admin.batches.markReadyBtn')}
                                    </Text>
                                  </TouchableOpacity>
                                )}

                                {batch.status === 'ready_for_pickup' && (
                                  <TouchableOpacity
                                    style={styles.completeBatchBtn}
                                    onPress={() => handleBatchStatusChange(batch, 'completed')}
                                  >
                                    <Ionicons name="checkmark-done-outline" size={16} color="#fff" />
                                    <Text style={styles.readyPushBtnText}>
                                      {t('merch.admin.batches.markCompletedBtn')}
                                    </Text>
                                  </TouchableOpacity>
                                )}
                              </View>

                              {/* Production Summary */}
                              {Array.isArray(details.summary) && details.summary.length > 0 && (
                                <View style={styles.summaryBox}>
                                  <Text style={styles.summaryBoxTitle}>
                                    {t('merch.admin.batches.summaryTitle')}
                                  </Text>
                                  {details.summary.map((row, i) => (
                                    <View key={i} style={styles.summaryLine}>
                                      <Text style={styles.summaryLineText}>
                                        <Text style={{ fontWeight: '900' }}>{row.count}× </Text>
                                        {row.item_title}
                                        {row.options_label ? ` (${row.options_label})` : ''}
                                      </Text>
                                      {row.engravings?.length > 0 && (
                                        <Text style={styles.summaryEngravings}>
                                          Gravuri: {row.engravings.map((e) => `„${e.text}”`).join(', ')}
                                        </Text>
                                      )}
                                    </View>
                                  ))}
                                </View>
                              )}

                              {/* Orders in batch */}
                              {(details.orders || []).map((o) => {
                                const opts = formatOpts(o.selected_options);
                                const fullName =
                                  [o.last_name, o.first_name].filter(Boolean).join(' ').trim() ||
                                  o.display_name ||
                                  o.email;
                                return (
                                  <View key={o.id} style={styles.batchOrderRow}>
                                    <View style={{ flex: 1, minWidth: 0 }}>
                                      <Text style={styles.batchOrderTitle}>
                                        {fullName} — {o.item_title_snapshot}
                                      </Text>
                                      {!!opts && <Text style={styles.batchOrderSub}>{opts}</Text>}
                                      {!!o.engraving_text && (
                                        <Text style={styles.orderAdminEngraving}>
                                          {t('merch.orders.engravingPrefix')} „{o.engraving_text}”
                                        </Text>
                                      )}
                                      <Text style={styles.batchOrderSub}>
                                        {t(`merch.orders.status.${o.status}`)}
                                      </Text>
                                    </View>

                                    {['in_production', 'ready_for_pickup'].includes(o.status) && (
                                      <View style={{ flexDirection: 'row', gap: 6 }}>
                                        <TouchableOpacity
                                          style={styles.pickedUpBtn}
                                          onPress={() => handleMarkOrderPickedUp(o)}
                                        >
                                          <Ionicons name="checkmark" size={15} color="#fff" />
                                          <Text style={styles.pickedUpBtnText}>
                                            {t('merch.admin.batches.markPickedUpBtn')}
                                          </Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                          style={styles.miniRejectBtn}
                                          onPress={() => {
                                            setRejectOrderTarget(o);
                                            setRejectReasonInput('');
                                          }}
                                        >
                                          <Ionicons name="close" size={16} color="#ef4444" />
                                        </TouchableOpacity>
                                      </View>
                                    )}
                                  </View>
                                );
                              })}
                            </>
                          )}
                        </View>
                      )}
                    </View>
                  );
                })
              )}
            </>
          )}

          {/* TAB 3: CATALOG PRODUSE & COSMETICE */}
          {activeTab === 'catalog' && (
            <>
              <View style={styles.catalogSubTrack}>
                <TouchableOpacity
                  style={[styles.catalogSubBtn, catalogMode === 'merch' && styles.catalogSubBtnActive]}
                  onPress={() => setCatalogMode('merch')}
                >
                  <Text style={[styles.catalogSubText, catalogMode === 'merch' && styles.catalogSubTextActive]}>
                    {t('merch.cosmetics.admin.subTabMerch')} ({catalogItems.length})
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.catalogSubBtn, catalogMode === 'cosmetics' && styles.catalogSubBtnActive]}
                  onPress={() => setCatalogMode('cosmetics')}
                >
                  <Text style={[styles.catalogSubText, catalogMode === 'cosmetics' && styles.catalogSubTextActive]}>
                    {t('merch.cosmetics.admin.subTabCosmetics')} ({cosmeticsList.length})
                  </Text>
                </TouchableOpacity>
              </View>

              {catalogMode === 'merch' ? (
                <>
              <View style={styles.catalogToolbar}>
                <TouchableOpacity
                  style={styles.addItemBtn}
                  onPress={() => {
                    setEditingItem(null);
                    setFormModalVisible(true);
                  }}
                >
                  <Ionicons name="add-circle-outline" size={18} color="#fff" />
                  <Text style={styles.addItemBtnText}>{t('merch.admin.catalog.addBtn')}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.archivedToggleBtn}
                  onPress={() => setShowArchived((p) => !p)}
                >
                  <Text style={styles.archivedToggleText}>
                    {showArchived
                      ? t('merch.admin.catalog.hideArchived')
                      : t('merch.admin.catalog.showArchived')}
                  </Text>
                </TouchableOpacity>
              </View>

              {catalogItems.length === 0 ? (
                <EmptyState
                  icon="pricetags-outline"
                  title={t('merch.admin.catalog.emptyTitle')}
                  subtitle={t('merch.admin.catalog.emptySub')}
                />
              ) : (
                catalogItems.map((item, idx) => {
                  const thumb = resolveImageUrl(
                    (Array.isArray(item.images) && item.images[0]) || item.image_url
                  );
                  return (
                    <View key={item.id} style={styles.catalogCard}>
                      <View style={styles.catalogTop}>
                        {thumb ? (
                          <Image source={{ uri: thumb }} style={styles.catalogThumb} />
                        ) : (
                          <View style={styles.catalogThumbPlaceholder}>
                            <Ionicons name="gift-outline" size={24} color={colors.primary} />
                          </View>
                        )}
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <Text style={styles.catalogTitle} numberOfLines={1}>
                              {item.title}
                            </Text>
                            <View
                              style={[
                                styles.stateBadge,
                                {
                                  backgroundColor: item.is_archived
                                    ? 'rgba(100,116,139,0.2)'
                                    : item.is_active
                                      ? 'rgba(16,185,129,0.18)'
                                      : 'rgba(245,158,11,0.18)',
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.stateBadgeText,
                                  {
                                    color: item.is_archived
                                      ? '#64748b'
                                      : item.is_active
                                        ? '#10b981'
                                        : '#d97706',
                                  },
                                ]}
                              >
                                {item.is_archived
                                  ? t('merch.admin.catalog.archivedBadge')
                                  : item.is_active
                                    ? t('merch.admin.catalog.activeBadge')
                                    : t('merch.admin.catalog.draftBadge')}
                              </Text>
                            </View>
                          </View>

                          <Text style={styles.catalogMeta}>
                            {item.points_cost} {t('merch.ptsUnit')} •{' '}
                            {t('merch.admin.catalog.ordersStat', { count: item.orders_count || 0 })}
                            {item.engraving_mode && item.engraving_mode !== 'none' ? ' • Gravură' : ''}
                          </Text>
                        </View>

                        {!item.is_archived && (
                          <Switch
                            value={item.is_active}
                            onValueChange={() => handleToggleItemActive(item)}
                            trackColor={{ true: colors.primary }}
                          />
                        )}
                      </View>

                      <View style={styles.catalogActionRow}>
                        <TouchableOpacity
                          style={styles.catActBtn}
                          onPress={() => {
                            setEditingItem(item);
                            setFormModalVisible(true);
                          }}
                        >
                          <Ionicons name="create-outline" size={14} color={colors.textPrimary} />
                          <Text style={styles.catActText}>{t('merch.admin.catalog.editBtn')}</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.catActBtn}
                          onPress={() => handleDuplicateItem(item)}
                        >
                          <Ionicons name="copy-outline" size={14} color={colors.textPrimary} />
                          <Text style={styles.catActText}>{t('merch.admin.catalog.cloneBtn')}</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.catActBtn}
                          onPress={() => setPreviewItem(item)}
                        >
                          <Ionicons name="eye-outline" size={14} color={colors.primary} />
                          <Text style={[styles.catActText, { color: colors.primary }]}>
                            {t('merch.admin.catalog.previewBtn')}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.catActBtn}
                          onPress={() => handleMoveItem(idx, -1)}
                          disabled={idx === 0}
                        >
                          <Ionicons name="arrow-up" size={14} color={colors.textSecondary} />
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.catActBtn}
                          onPress={() => handleMoveItem(idx, 1)}
                          disabled={idx === catalogItems.length - 1}
                        >
                          <Ionicons name="arrow-down" size={14} color={colors.textSecondary} />
                        </TouchableOpacity>

                        {!item.is_archived && (
                          <TouchableOpacity
                            style={styles.catActBtn}
                            onPress={() => handleDeleteOrArchiveItem(item)}
                          >
                            <Ionicons name="trash-outline" size={14} color="#ef4444" />
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  );
                })
              )}
                </>
              ) : (
                /* Cosmetice Profil Admin List */
                <>
                  {cosmeticsList.map((cosm) => {
                    const rarity = getRarityMeta(cosm.rarity);
                    const themePal = cosm.type === 'profile_theme' ? resolveThemePalette(cosm) : null;
                    return (
                      <View key={cosm.key} style={styles.catalogCard}>
                        <View style={styles.catalogTop}>
                          {cosm.type === 'profile_background' ? (
                            <View style={[styles.catalogThumb, { overflow: 'hidden', backgroundColor: '#060913' }]}>
                              <ProfileBackgroundLayer background={cosm} compact animated={false} />
                            </View>
                          ) : cosm.type === 'avatar_frame' ? (
                            <View style={[styles.catalogThumbPlaceholder, { borderWidth: 1, borderColor: rarity.border }]}>
                              <FramedAvatar size={34} borderRadius={11} frame={cosm} animated={false} />
                            </View>
                          ) : cosm.type === 'profile_theme' && themePal ? (
                            <View
                              style={[
                                styles.catalogThumbPlaceholder,
                                {
                                  backgroundColor: themePal.canvas || '#0F172A',
                                  borderWidth: 1.5,
                                  borderColor: themePal.border,
                                  flexDirection: 'row',
                                  flexWrap: 'wrap',
                                  padding: 6,
                                  gap: 3,
                                },
                              ]}
                            >
                              {[themePal.primary, themePal.secondary, themePal.card || '#1E293B', themePal.accent].map((sw, i) => (
                                <View key={i} style={{ width: 15, height: 15, borderRadius: 4, backgroundColor: sw }} />
                              ))}
                            </View>
                          ) : (
                            <View style={[styles.catalogThumbPlaceholder, { borderWidth: 1, borderColor: rarity.border }]}>
                              <Ionicons
                                name={cosm.type === 'profile_title' ? 'pricetag-outline' : 'color-palette-outline'}
                                size={22}
                                color={rarity.color}
                              />
                            </View>
                          )}
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <Text style={styles.catalogTitle} numberOfLines={1}>
                                {cosm.name}
                              </Text>
                              <View style={[styles.stateBadge, { backgroundColor: rarity.bg }]}>
                                <Text style={[styles.stateBadgeText, { color: rarity.color }]}>
                                  {t(rarity.labelKey)}
                                </Text>
                              </View>
                            </View>
                            <Text style={styles.catalogMeta}>
                              {t(`merch.cosmetics.types.${cosm.type}`)} • {cosm.points_cost} {t('merch.ptsUnit')} •{' '}
                              {t('merch.cosmetics.admin.unlockCount', { count: cosm.unlock_count || 0 })}
                            </Text>
                          </View>

                          <Switch
                            value={cosm.is_active !== false}
                            onValueChange={() => handleToggleCosmeticActive(cosm)}
                            trackColor={{ true: colors.primary }}
                          />
                        </View>

                        <View style={styles.catalogActionRow}>
                          <TouchableOpacity
                            style={styles.catActBtn}
                            onPress={() => openEditCosmetic(cosm)}
                          >
                            <Ionicons name="create-outline" size={14} color={colors.textPrimary} />
                            <Text style={styles.catActText}>{t('merch.admin.catalog.editBtn')}</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={styles.catActBtn}
                            onPress={() => {
                              setGrantCosmeticTarget(cosm);
                              setGrantSearch('');
                            }}
                          >
                            <Ionicons name="gift-outline" size={14} color={colors.primary} />
                            <Text style={[styles.catActText, { color: colors.primary }]}>
                              {t('merch.cosmetics.admin.grantBtn')}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </>
              )}
            </>
          )}

          {/* TAB 4: SETĂRI & PUNCTE */}
          {activeTab === 'settings' && (
            <View style={{ gap: 14 }}>
              {/* Visibility toggle */}
              <View style={styles.settingsCard}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.settingsTitle}>
                      {t('merch.admin.settings.shopVisibilityTitle')}
                    </Text>
                    <Text style={styles.settingsSub}>
                      {t('merch.admin.settings.shopVisibilitySub')}
                    </Text>
                  </View>
                  <Switch
                    value={shopEnabled}
                    onValueChange={handleToggleShopEnabled}
                    trackColor={{ true: colors.primary }}
                  />
                </View>
              </View>

              {/* Economy settings */}
              <View style={styles.settingsCard}>
                <Text style={styles.settingsTitle}>{t('merch.admin.settings.economyTitle')}</Text>

                <Text style={styles.fieldLabel}>{t('merch.admin.settings.startDateLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={startDateInput}
                  onChangeText={setStartDateInput}
                  placeholder="2026-09-01"
                  placeholderTextColor={colors.textSecondary}
                />

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>{t('merch.admin.settings.rateLabel')}</Text>
                    <TextInput
                      style={styles.input}
                      value={rateInput}
                      onChangeText={setRateInput}
                      keyboardType="decimal-pad"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>{t('merch.admin.settings.multiplierLabel')}</Text>
                    <TextInput
                      style={styles.input}
                      value={multiplierInput}
                      onChangeText={setMultiplierInput}
                      keyboardType="decimal-pad"
                    />
                  </View>
                </View>

                <TouchableOpacity
                  style={styles.primaryFullBtn}
                  onPress={handleSaveSettings}
                  disabled={savingSettings}
                >
                  {savingSettings ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.primaryFullBtnText}>
                      {t('merch.admin.settings.saveSettingsBtn')}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>

              {/* Manual Points Adjustment */}
              <View style={styles.settingsCard}>
                <Text style={styles.settingsTitle}>{t('merch.admin.settings.adjustTitle')}</Text>

                <Text style={styles.fieldLabel}>{t('merch.admin.settings.selectUserLabel')}</Text>
                {selectedAdjUser ? (
                  <View style={styles.selectedUserChip}>
                    <Text style={styles.selectedUserText}>
                      {selectedAdjUser.first_name} {selectedAdjUser.last_name} ({selectedAdjUser.email})
                    </Text>
                    <TouchableOpacity onPress={() => setSelectedAdjUser(null)}>
                      <Ionicons name="close-circle" size={18} color={colors.primary} />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <>
                    <TextInput
                      style={styles.input}
                      value={userSearch}
                      onChangeText={setUserSearch}
                      placeholder={t('merch.admin.settings.searchUserPlaceholder')}
                      placeholderTextColor={colors.textSecondary}
                    />
                    {filteredUsers.map((u) => (
                      <TouchableOpacity
                        key={u.id}
                        style={styles.userResultRow}
                        onPress={() => {
                          setSelectedAdjUser(u);
                          setUserSearch('');
                        }}
                      >
                        <Text style={styles.userResultName}>
                          {u.first_name} {u.last_name} (@{u.display_name})
                        </Text>
                        <Text style={styles.userResultEmail}>{u.email}</Text>
                      </TouchableOpacity>
                    ))}
                  </>
                )}

                <Text style={styles.fieldLabel}>{t('merch.admin.settings.deltaLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={adjDeltaInput}
                  onChangeText={setAdjDeltaInput}
                  keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
                  placeholder="Ex: 50 sau -20"
                  placeholderTextColor={colors.textSecondary}
                />

                <Text style={styles.fieldLabel}>{t('merch.admin.settings.reasonLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={adjReasonInput}
                  onChangeText={setAdjReasonInput}
                  placeholder={t('merch.admin.settings.reasonPlaceholder')}
                  placeholderTextColor={colors.textSecondary}
                />

                <TouchableOpacity
                  style={styles.primaryFullBtn}
                  onPress={handleAdjustPoints}
                  disabled={savingAdj}
                >
                  {savingAdj ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.primaryFullBtnText}>
                      {t('merch.admin.settings.applyAdjustBtn')}
                    </Text>
                  )}
                </TouchableOpacity>

                {adjustments.length > 0 && (
                  <View style={{ marginTop: 14, gap: 8 }}>
                    <Text style={styles.fieldLabel}>
                      {t('merch.admin.settings.recentAdjustments')}
                    </Text>
                    {adjustments.slice(0, 10).map((a) => (
                      <View key={a.id} style={styles.adjLogRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.adjLogUser}>
                            {a.first_name} {a.last_name} — {a.reason}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.adjLogDelta,
                            { color: a.points_delta >= 0 ? '#10b981' : '#ef4444' },
                          ]}
                        >
                          {a.points_delta >= 0 ? `+${a.points_delta}` : a.points_delta}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </View>
          )}
        </KeyboardAwareScrollView>
      )}

      {/* Create Batch Modal */}
      <Modal
        visible={batchModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setBatchModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <KeyboardAwareView isModal style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
            <View style={styles.dialogCard}>
              <Text style={styles.dialogTitle}>{t('merch.admin.requests.batchModalTitle')}</Text>
              <Text style={styles.fieldLabel}>{t('merch.admin.requests.batchNameLabel')}</Text>
              <TextInput
                style={styles.input}
                value={batchTitleInput}
                onChangeText={setBatchTitleInput}
                placeholder={t('merch.admin.requests.batchNamePlaceholder')}
                placeholderTextColor={colors.textSecondary}
              />
              <Text style={styles.fieldLabel}>{t('merch.admin.requests.batchNotesLabel')}</Text>
              <TextInput
                style={[styles.input, { minHeight: 65, textAlignVertical: 'top' }]}
                value={batchNotesInput}
                onChangeText={setBatchNotesInput}
                multiline
                placeholder={t('merch.admin.requests.batchNotesPlaceholder')}
                placeholderTextColor={colors.textSecondary}
              />
              <View style={styles.dialogActions}>
                <TouchableOpacity
                  style={styles.dialogCancelBtn}
                  onPress={() => setBatchModalVisible(false)}
                >
                  <Text style={styles.dialogCancelText}>{t('common.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.dialogConfirmBtn}
                  onPress={handleCreateBatch}
                  disabled={creatingBatch}
                >
                  {creatingBatch ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.dialogConfirmText}>
                      {t('merch.admin.requests.batchCreateConfirm', { count: selectedOrderIds.length })}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAwareView>
        </View>
      </Modal>

      {/* Reject Order Modal */}
      <Modal
        visible={!!rejectOrderTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectOrderTarget(null)}
      >
        <View style={styles.modalOverlay}>
          <KeyboardAwareView isModal style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
            <View style={styles.dialogCard}>
              <Text style={styles.dialogTitle}>{t('merch.admin.requests.rejectTitle')}</Text>
              <TextInput
                style={styles.input}
                value={rejectReasonInput}
                onChangeText={setRejectReasonInput}
                placeholder={t('merch.admin.requests.rejectPlaceholder')}
                placeholderTextColor={colors.textSecondary}
              />
              <View style={styles.dialogActions}>
                <TouchableOpacity
                  style={styles.dialogCancelBtn}
                  onPress={() => setRejectOrderTarget(null)}
                >
                  <Text style={styles.dialogCancelText}>{t('common.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.dialogConfirmBtn, { backgroundColor: '#ef4444' }]}
                  onPress={handleConfirmRejectOrder}
                >
                  <Text style={styles.dialogConfirmText}>
                    {t('merch.admin.requests.rejectConfirm', {
                      pts: rejectOrderTarget?.points_spent ?? 0,
                    })}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAwareView>
        </View>
      </Modal>

      {/* Product Builder Form Modal */}
      <MerchItemFormModal
        visible={formModalVisible}
        item={editingItem}
        badges={badgesList}
        onClose={() => setFormModalVisible(false)}
        onSaved={() => loadAllData(true)}
      />

      {/* Admin Preview Modal */}
      <MerchItemModal
        visible={!!previewItem}
        item={previewItem}
        wallet={{ available_points: 9999 }}
        previewMode={true}
        onClose={() => setPreviewItem(null)}
      />

      {/* Quick Edit Cosmetic Modal */}
      <Modal
        visible={!!editingCosmetic}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingCosmetic(null)}
      >
        <View style={styles.modalOverlay}>
          <KeyboardAwareView isModal style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
            <View style={styles.dialogCard}>
              <Text style={styles.dialogTitle}>
                {t('merch.cosmetics.admin.editTitle')}: {editingCosmetic?.name}
              </Text>

              <Text style={styles.fieldLabel}>{t('merch.cosmetics.admin.costLabel')}</Text>
              <TextInput
                style={styles.input}
                value={cosmCostInput}
                onChangeText={setCosmCostInput}
                keyboardType="number-pad"
              />

              <Text style={styles.fieldLabel}>{t('merch.cosmetics.admin.rarityLabel')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {['common', 'rare', 'epic', 'legendary'].map((r) => {
                  const rm = getRarityMeta(r);
                  const active = cosmRarityInput === r;
                  return (
                    <TouchableOpacity
                      key={r}
                      onPress={() => setCosmRarityInput(r)}
                      style={[
                        styles.catActBtn,
                        { borderWidth: 1, borderColor: active ? rm.color : 'transparent' },
                        active && { backgroundColor: rm.bg },
                      ]}
                    >
                      <Text style={[styles.catActText, active && { color: rm.color }]}>
                        {t(rm.labelKey)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <Text style={styles.fieldLabel}>{t('merch.cosmetics.admin.activeLabel')}</Text>
                <Switch
                  value={cosmActiveInput}
                  onValueChange={setCosmActiveInput}
                  trackColor={{ true: colors.primary }}
                />
              </View>

              <View style={styles.dialogActions}>
                <TouchableOpacity
                  style={styles.dialogCancelBtn}
                  onPress={() => setEditingCosmetic(null)}
                >
                  <Text style={styles.dialogCancelText}>{t('common.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.dialogConfirmBtn}
                  onPress={handleSaveCosmetic}
                  disabled={savingCosmetic}
                >
                  {savingCosmetic ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.dialogConfirmText}>{t('merch.cosmetics.admin.saveBtn')}</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAwareView>
        </View>
      </Modal>

      {/* Gift Cosmetic Modal */}
      <Modal
        visible={!!grantCosmeticTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setGrantCosmeticTarget(null)}
      >
        <View style={styles.modalOverlay}>
          <KeyboardAwareView isModal style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
            <View style={[styles.dialogCard, { maxHeight: '78%' }]}>
              <Text style={styles.dialogTitle}>
                {t('merch.cosmetics.admin.grantTitle')}: {grantCosmeticTarget?.name}
              </Text>
              <TextInput
                style={styles.input}
                value={grantSearch}
                onChangeText={setGrantSearch}
                placeholder={t('merch.cosmetics.admin.grantSearchPlaceholder')}
                placeholderTextColor={colors.textSecondary}
              />
              <ScrollView style={{ maxHeight: 260 }} showsVerticalScrollIndicator={false}>
                {filteredGrantUsers.map((u) => (
                  <TouchableOpacity
                    key={u.id}
                    style={styles.userResultRow}
                    disabled={grantingCosmetic}
                    onPress={() => handleGrantCosmeticToUser(u)}
                  >
                    <Text style={styles.userResultName}>
                      {u.first_name} {u.last_name} (@{u.display_name})
                    </Text>
                    <Text style={styles.userResultEmail}>{u.email}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <View style={[styles.dialogActions, { marginTop: 12 }]}>
                <TouchableOpacity
                  style={styles.dialogCancelBtn}
                  onPress={() => setGrantCosmeticTarget(null)}
                >
                  <Text style={styles.dialogCancelText}>{t('common.cancel')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAwareView>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const createStyles = (colors, isDark) =>
  StyleSheet.create({
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    scrollContent: { padding: 14, paddingBottom: 40 },
    requestsTopBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      marginBottom: 12,
      gap: 10,
    },
    selectAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    selectAllText: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
    createBatchBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      paddingHorizontal: 13,
      paddingVertical: 9,
      borderRadius: 11,
    },
    createBatchBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
    orderAdminCard: {
      backgroundColor: colors.card,
      borderRadius: 14,
      padding: 13,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
      gap: 8,
    },
    orderAdminTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    orderAdminItem: { fontSize: 14.5, fontWeight: '800', color: colors.textPrimary },
    orderAdminUser: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
    orderAdminOpts: { fontSize: 12.5, fontWeight: '600', color: colors.textPrimary, marginTop: 3 },
    orderAdminEngraving: { fontSize: 12.5, fontWeight: '700', color: colors.primary, marginTop: 2 },
    orderAdminActions: { flexDirection: 'row', justifyContent: 'flex-end' },
    rejectBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: 'rgba(239,68,68,0.1)',
    },
    rejectBtnText: { fontSize: 12, fontWeight: '700', color: '#ef4444' },
    batchCard: {
      backgroundColor: colors.card,
      borderRadius: 16,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
      overflow: 'hidden',
    },
    batchHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 14,
    },
    batchTitle: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
    batchSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
    statusPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
    statusPillText: { fontSize: 11, fontWeight: '800' },
    batchBody: {
      padding: 14,
      paddingTop: 4,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
      gap: 10,
    },
    batchActionsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
    csvBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: isDark ? 'rgba(2,132,199,0.18)' : '#e0f2fe',
    },
    csvBtnText: { fontSize: 12.5, fontWeight: '800', color: colors.primary },
    readyPushBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: '#10b981',
    },
    completeBatchBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: '#64748b',
    },
    readyPushBtnText: { color: '#fff', fontSize: 12.5, fontWeight: '800' },
    summaryBox: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
      borderRadius: 12,
      padding: 11,
      gap: 6,
    },
    summaryBoxTitle: {
      fontSize: 12.5,
      fontWeight: '800',
      color: colors.textPrimary,
      marginBottom: 2,
    },
    summaryLine: { gap: 2 },
    summaryLineText: { fontSize: 12.5, color: colors.textPrimary },
    summaryEngravings: { fontSize: 11.5, color: colors.primary, fontWeight: '600', paddingLeft: 10 },
    batchOrderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 10,
      paddingVertical: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
    },
    batchOrderTitle: { fontSize: 13.5, fontWeight: '700', color: colors.textPrimary },
    batchOrderSub: { fontSize: 12, color: colors.textSecondary, marginTop: 1 },
    pickedUpBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: '#10b981',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
    },
    pickedUpBtnText: { color: '#fff', fontSize: 11.5, fontWeight: '800' },
    miniRejectBtn: {
      width: 30,
      height: 30,
      borderRadius: 8,
      backgroundColor: 'rgba(239,68,68,0.12)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    catalogSubTrack: {
      flexDirection: 'row',
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#E2E8F0',
      borderRadius: 12,
      padding: 3,
      gap: 4,
      marginBottom: 12,
    },
    catalogSubBtn: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: 9,
      alignItems: 'center',
    },
    catalogSubBtnActive: {
      backgroundColor: colors.card,
    },
    catalogSubText: { fontSize: 12.5, fontWeight: '700', color: colors.textSecondary },
    catalogSubTextActive: { color: colors.primary, fontWeight: '800' },
    catalogToolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 12,
    },
    addItemBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 11,
    },
    addItemBtnText: { color: '#fff', fontSize: 13.5, fontWeight: '800' },
    archivedToggleBtn: { paddingHorizontal: 10, paddingVertical: 8 },
    archivedToggleText: { fontSize: 12.5, fontWeight: '700', color: colors.textSecondary },
    catalogCard: {
      backgroundColor: colors.card,
      borderRadius: 15,
      padding: 12,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
      gap: 10,
    },
    catalogTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
    catalogThumb: { width: 52, height: 52, borderRadius: 11, backgroundColor: '#0f172a' },
    catalogThumbPlaceholder: {
      width: 52,
      height: 52,
      borderRadius: 11,
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
      justifyContent: 'center',
      alignItems: 'center',
    },
    catalogTitle: { fontSize: 14.5, fontWeight: '800', color: colors.textPrimary, flexShrink: 1 },
    stateBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
    stateBadgeText: { fontSize: 10.5, fontWeight: '800' },
    catalogMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 3 },
    catalogActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    catActBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
    },
    catActText: { fontSize: 11.5, fontWeight: '700', color: colors.textPrimary },
    settingsCard: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
    },
    settingsTitle: { fontSize: 15, fontWeight: '800', color: colors.textPrimary, marginBottom: 6 },
    settingsSub: { fontSize: 12.5, color: colors.textSecondary, lineHeight: 17 },
    fieldLabel: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.textPrimary,
      marginTop: 6,
      marginBottom: 4,
    },
    input: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#cbd5e1',
      borderRadius: 11,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: colors.textPrimary,
      marginBottom: 10,
    },
    primaryFullBtn: {
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 12,
      alignItems: 'center',
      marginTop: 4,
    },
    primaryFullBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
    selectedUserChip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: isDark ? 'rgba(2,132,199,0.2)' : '#e0f2fe',
      borderRadius: 10,
      padding: 10,
      marginBottom: 10,
    },
    selectedUserText: { flex: 1, fontSize: 13, fontWeight: '700', color: colors.primary },
    userResultRow: {
      paddingVertical: 8,
      paddingHorizontal: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
    },
    userResultName: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
    userResultEmail: { fontSize: 11.5, color: colors.textSecondary },
    adjLogRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      paddingVertical: 6,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
    },
    adjLogUser: { fontSize: 12.5, color: colors.textSecondary },
    adjLogDelta: { fontSize: 13, fontWeight: '800' },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
    dialogCard: {
      backgroundColor: colors.card,
      borderRadius: 18,
      padding: 16,
    },
    dialogTitle: { fontSize: 16.5, fontWeight: '800', color: colors.textPrimary, marginBottom: 10 },
    dialogActions: { flexDirection: 'row', gap: 10, marginTop: 6 },
    dialogCancelBtn: {
      flex: 1,
      paddingVertical: 11,
      borderRadius: 11,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#f1f5f9',
      alignItems: 'center',
    },
    dialogCancelText: { fontSize: 13.5, fontWeight: '700', color: colors.textPrimary },
    dialogConfirmBtn: {
      flex: 1,
      paddingVertical: 11,
      borderRadius: 11,
      backgroundColor: colors.primary,
      alignItems: 'center',
    },
    dialogConfirmText: { fontSize: 13.5, fontWeight: '800', color: '#fff' },
  });
