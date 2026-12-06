import React, { useState, useCallback, useMemo, useLayoutEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ImageBackground,
  Image,
  Modal,
  TextInput,
  Linking,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import Toast from 'react-native-toast-message';
import { SafeAreaView } from 'react-native-safe-area-context';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import KeyboardAwareView from '../../../components/layout/KeyboardAwareView';
import EmptyState from '../../../components/EmptyState';

export default function ManageBackgroundsScreen() {
  const navigation = useNavigation();
  const { colors, isDark } = useThemeColor();
  const { t, intlLocale } = useTranslation();

  const [backgrounds, setBackgrounds] = useState([]);
  const [selectedKey, setSelectedKey] = useState(null);
  const [holders, setHolders] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [allEvents, setAllEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [holdersLoading, setHoldersLoading] = useState(false);
  const [holderSearch, setHolderSearch] = useState('');

  // Modal 1: Acordare la voluntari
  const [grantModalVisible, setGrantModalVisible] = useState(false);
  const [modalSearch, setModalSearch] = useState('');
  const [selectedUserIds, setSelectedUserIds] = useState([]);
  const [granting, setGranting] = useState(false);

  // Modal 2: Acordare după activitate
  const [eventModalVisible, setEventModalVisible] = useState(false);
  const [eventSearch, setEventSearch] = useState('');
  const [selectedEventIds, setSelectedEventIds] = useState([]);
  const [grantingByEvent, setGrantingByEvent] = useState(false);

  // Modal 3: Creare / upload fundal nou
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [newBgName, setNewBgName] = useState('');
  const [newBgDesc, setNewBgDesc] = useState('');
  const [pickedImage, setPickedImage] = useState(null);
  const [creating, setCreating] = useState(false);

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const openCreateModal = useCallback(() => {
    setNewBgName('');
    setNewBgDesc('');
    setPickedImage(null);
    setCreateModalVisible(true);
  }, []);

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
      headerRight: () => (
        <TouchableOpacity
          onPress={openCreateModal}
          activeOpacity={0.7}
          style={{
            paddingHorizontal: 8,
            paddingVertical: 4,
            justifyContent: 'center',
            alignItems: 'center',
            marginRight: 4,
          }}
        >
          <Ionicons name="add" size={28} color={colors.primary} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, colors.textPrimary, colors.primary, openCreateModal]);

  const resolveUrl = (url) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    return `${api.defaults.baseURL}${url.startsWith('/') ? '' : '/'}${url}`;
  };

  const fetchHolders = useCallback(async (bgKey) => {
    if (!bgKey) {
      setHolders([]);
      return;
    }
    setHoldersLoading(true);
    try {
      const res = await api.get(`/api/admin/backgrounds/${encodeURIComponent(bgKey)}/users`);
      setHolders(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Eroare la preluarea deținătorilor fundalului:', err);
    } finally {
      setHoldersLoading(false);
    }
  }, []);

  const fetchCatalogAndData = useCallback(
    async (preferredKey = null) => {
      setLoading(true);
      try {
        const [bgRes, usersRes, eventsRes] = await Promise.all([
          api.get('/api/admin/backgrounds'),
          api.get('/api/admin/users'),
          api.get('/api/admin/events/all').catch(() => ({ data: [] })),
        ]);
        const bgList = Array.isArray(bgRes.data) ? bgRes.data : [];
        setBackgrounds(bgList);
        setAllUsers(Array.isArray(usersRes.data) ? usersRes.data : []);

        const evList = Array.isArray(eventsRes.data) ? eventsRes.data : [];
        evList.sort((a, b) => {
          const ta = a.start_time ? new Date(String(a.start_time).replace(' ', 'T')).getTime() : 0;
          const tb = b.start_time ? new Date(String(b.start_time).replace(' ', 'T')).getTime() : 0;
          return tb - ta;
        });
        setAllEvents(evList);

        const targetKey = preferredKey || selectedKey;
        const nextKey =
          targetKey && bgList.some((b) => b.key === targetKey)
            ? targetKey
            : bgList[0]?.key || null;

        setSelectedKey(nextKey);
        if (nextKey) {
          await fetchHolders(nextKey);
        } else {
          setHolders([]);
        }
      } catch (err) {
        console.error('Eroare la încărcarea fundalurilor admin:', err);
        Alert.alert(t('common.error'), t('admin.backgrounds.loadError'));
      } finally {
        setLoading(false);
      }
    },
    [selectedKey, fetchHolders, t]
  );

  useFocusEffect(
    useCallback(() => {
      fetchCatalogAndData();
    }, [])
  );

  const handleSelectBackground = (key) => {
    setSelectedKey(key);
    setHolderSearch('');
    fetchHolders(key);
  };

  const selectedBg = useMemo(
    () => backgrounds.find((b) => b.key === selectedKey) || null,
    [backgrounds, selectedKey]
  );

  const holderIdSet = useMemo(() => new Set(holders.map((h) => Number(h.id))), [holders]);

  const filteredHolders = useMemo(() => {
    const q = holderSearch.trim().toLowerCase();
    if (!q) return holders;
    return holders.filter((u) => {
      const full = `${u.first_name || ''} ${u.last_name || ''} ${u.display_name || ''} ${u.email || ''}`.toLowerCase();
      return full.includes(q);
    });
  }, [holders, holderSearch]);

  const filteredModalUsers = useMemo(() => {
    const q = modalSearch.trim().toLowerCase();
    if (!q) return allUsers;
    return allUsers.filter((u) => {
      const full = `${u.first_name || ''} ${u.last_name || ''} ${u.display_name || ''} ${u.email || ''}`.toLowerCase();
      return full.includes(q);
    });
  }, [allUsers, modalSearch]);

  const filteredEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    if (!q) return allEvents;
    return allEvents.filter((ev) => {
      const haystack = `${ev.title || ''} ${ev.location || ''} ${ev.category || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [allEvents, eventSearch]);

  // --- Acordare voluntari ---
  const openGrantModal = () => {
    setModalSearch('');
    setSelectedUserIds([]);
    setGrantModalVisible(true);
  };

  const toggleUserSelection = (id) => {
    const numId = Number(id);
    if (holderIdSet.has(numId)) return;
    setSelectedUserIds((prev) =>
      prev.includes(numId) ? prev.filter((item) => item !== numId) : [...prev, numId]
    );
  };

  const handleGrantSelected = async () => {
    if (!selectedBg) return;
    if (selectedUserIds.length === 0) {
      Alert.alert(t('common.attention'), t('admin.backgrounds.selectAtLeastOne'));
      return;
    }

    setGranting(true);
    try {
      const res = await api.post(`/api/admin/backgrounds/${encodeURIComponent(selectedBg.key)}/grant`, {
        userIds: selectedUserIds,
      });
      const count = res.data?.grantedCount ?? selectedUserIds.length;
      Toast.show({
        type: 'success',
        text1: t('common.saved'),
        text2: t('admin.backgrounds.grantedToast', { count }),
      });
      setGrantModalVisible(false);
      await fetchCatalogAndData(selectedBg.key);
    } catch (err) {
      Alert.alert(
        t('common.error'),
        err.response?.data?.error || t('admin.backgrounds.grantError')
      );
    } finally {
      setGranting(false);
    }
  };

  // --- Acordare după activitate ---
  const openEventModal = () => {
    setEventSearch('');
    setSelectedEventIds([]);
    setEventModalVisible(true);
  };

  const toggleEventSelection = (id) => {
    const numId = Number(id);
    setSelectedEventIds((prev) =>
      prev.includes(numId) ? prev.filter((item) => item !== numId) : [...prev, numId]
    );
  };

  const handleGrantByEvents = async () => {
    if (!selectedBg) return;
    if (selectedEventIds.length === 0) {
      Alert.alert(t('common.attention'), t('admin.backgrounds.selectAtLeastOneEvent'));
      return;
    }

    setGrantingByEvent(true);
    try {
      const res = await api.post(
        `/api/admin/backgrounds/${encodeURIComponent(selectedBg.key)}/grant-by-events`,
        { eventIds: selectedEventIds }
      );
      const eligible = res.data?.eligibleCount ?? 0;
      const granted = res.data?.grantedCount ?? 0;

      if (eligible === 0) {
        Toast.show({
          type: 'info',
          text1: selectedBg.name,
          text2: t('admin.backgrounds.noEligibleAttendees'),
        });
      } else {
        Toast.show({
          type: 'success',
          text1: t('common.saved'),
          text2: t('admin.backgrounds.grantedByEventsToast', { granted, eligible }),
        });
      }
      setEventModalVisible(false);
      await fetchCatalogAndData(selectedBg.key);
    } catch (err) {
      Alert.alert(
        t('common.error'),
        err.response?.data?.error || t('admin.backgrounds.grantError')
      );
    } finally {
      setGrantingByEvent(false);
    }
  };

  // --- Creare / Upload fundal nou ---
  const handlePickBannerImage = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert(t('common.error'), t('admin.backgrounds.permissionDenied'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: 'Setări', onPress: () => Linking.openSettings().catch(() => {}) },
        ]);
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [16, 9],
        quality: 0.85,
      });

      if (!result.canceled && result.assets?.length > 0) {
        setPickedImage(result.assets[0]);
      }
    } catch (err) {
      console.error('Eroare selectare imagine fundal:', err);
    }
  };

  const handleCreateBackground = async () => {
    const trimmedName = newBgName.trim();
    if (!pickedImage?.uri || trimmedName.length < 2) {
      Alert.alert(t('common.attention'), t('admin.backgrounds.missingCreateFields'));
      return;
    }

    setCreating(true);
    try {
      const localUri = pickedImage.uri;
      const uriParts = localUri.split('.');
      const rawExt = (uriParts[uriParts.length - 1] || 'jpg').toLowerCase().split('?')[0];
      const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(rawExt) ? rawExt : 'jpg';
      const mimeType =
        pickedImage.mimeType || `image/${safeExt === 'jpg' ? 'jpeg' : safeExt}`;

      const formData = new FormData();
      formData.append('name', trimmedName);
      formData.append('description', newBgDesc.trim());
      formData.append('image', {
        uri: localUri,
        name: pickedImage.fileName || `background.${safeExt}`,
        type: mimeType,
      });

      const res = await api.post('/api/admin/backgrounds', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 30000,
      });

      const createdKey = res.data?.key || null;
      Toast.show({
        type: 'success',
        text1: t('common.saved'),
        text2: t('admin.backgrounds.createdToast'),
      });
      setCreateModalVisible(false);
      await fetchCatalogAndData(createdKey);
    } catch (err) {
      Alert.alert(
        t('common.error'),
        err.response?.data?.error || t('admin.backgrounds.createError')
      );
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteBackground = () => {
    if (!selectedBg) return;
    Alert.alert(
      t('admin.backgrounds.deleteBgTitle'),
      t('admin.backgrounds.deleteBgConfirm', { bg: selectedBg.name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/admin/backgrounds/${encodeURIComponent(selectedBg.key)}`);
              Toast.show({
                type: 'success',
                text1: t('admin.backgrounds.deletedBgToast'),
              });
              await fetchCatalogAndData(null);
            } catch (err) {
              Alert.alert(
                t('common.error'),
                err.response?.data?.error || t('admin.backgrounds.deleteBgError')
              );
            }
          },
        },
      ]
    );
  };

  const handleRevoke = (holder) => {
    if (!selectedBg) return;
    const fullName =
      `${holder.first_name || ''} ${holder.last_name || ''}`.trim() ||
      holder.display_name ||
      holder.email;

    Alert.alert(
      t('admin.backgrounds.revokeTitle'),
      t('admin.backgrounds.revokeConfirm', { bg: selectedBg.name, name: fullName }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('admin.backgrounds.revokeBtn'),
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(
                `/api/admin/backgrounds/${encodeURIComponent(selectedBg.key)}/users/${holder.id}`
              );
              Toast.show({
                type: 'success',
                text1: t('admin.backgrounds.revokedToast'),
              });
              await fetchCatalogAndData(selectedBg.key);
            } catch (err) {
              Alert.alert(
                t('common.error'),
                err.response?.data?.error || t('admin.backgrounds.revokeError')
              );
            }
          },
        },
      ]
    );
  };

  const formatEventDate = (isoString) => {
    if (!isoString) return '';
    return new Date(String(isoString).replace(' ', 'T')).toLocaleString(intlLocale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  };

  if (loading) {
    return (
      <View style={[styles.centerBox, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const renderHolder = ({ item }) => {
    const fullName =
      `${item.first_name || ''} ${item.last_name || ''}`.trim() || item.display_name || 'Voluntar';
    const isManual = item.source === 'admin_manual' || item.source === 'admin_event_grant';

    return (
      <View style={styles.holderCard}>
        {item.avatar_url ? (
          <Image source={{ uri: resolveUrl(item.avatar_url) }} style={styles.holderAvatar} />
        ) : (
          <View style={[styles.holderAvatar, styles.holderAvatarFallback]}>
            <Text style={styles.holderAvatarInitial}>{fullName.charAt(0).toUpperCase()}</Text>
          </View>
        )}

        <View style={styles.holderInfo}>
          <Text style={styles.holderName} numberOfLines={1}>
            {fullName}
          </Text>
          <Text style={styles.holderMeta} numberOfLines={1}>
            @{item.display_name || 'user'} ·{' '}
            {isManual ? t('admin.backgrounds.sourceManual') : t('admin.backgrounds.sourceAuto')}
          </Text>
        </View>

        <TouchableOpacity
          onPress={() => handleRevoke(item)}
          style={styles.revokeBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="trash-outline" size={18} color="#ef4444" />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {backgrounds.length === 0 ? (
        <View style={styles.emptyCatalogWrap}>
          <EmptyState
            illustration="no_events"
            title={t('admin.backgrounds.emptyCatalogTitle')}
            subtitle={t('admin.backgrounds.emptyCatalogSub')}
          />
          <TouchableOpacity style={styles.emptyAddBtn} onPress={openCreateModal} activeOpacity={0.85}>
            <Ionicons name="add-circle-outline" size={20} color="#ffffff" />
            <Text style={styles.grantCtaText}>{t('admin.backgrounds.createModalTitle')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filteredHolders}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderHolder}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View>
              {/* Background Picker Strip */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.bgStrip}
              >
                {backgrounds.map((bg) => {
                  const isSelected = bg.key === selectedKey;
                  return (
                    <TouchableOpacity
                      key={bg.key}
                      activeOpacity={0.85}
                      onPress={() => handleSelectBackground(bg.key)}
                      style={[
                        styles.bgCard,
                        {
                          borderColor: isSelected
                            ? colors.primary
                            : isDark
                              ? 'rgba(255,255,255,0.1)'
                              : colors.border,
                          borderWidth: isSelected ? 2.5 : 1,
                        },
                      ]}
                    >
                      <ImageBackground
                        source={{ uri: resolveUrl(bg.image_url) }}
                        style={styles.bgCardImage}
                        resizeMode="cover"
                      >
                        <View style={styles.bgCardOverlay}>
                          <View style={styles.bgCountPill}>
                            <Ionicons name="people" size={11} color="#fff" />
                            <Text style={styles.bgCountText}>{bg.unlocked_count || 0}</Text>
                          </View>
                          <Text style={styles.bgCardTitle} numberOfLines={1}>
                            {bg.name}
                          </Text>
                        </View>
                      </ImageBackground>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Selected Background Details + Grant CTAs */}
              {selectedBg && (
                <View style={styles.selectedPanel}>
                  <View style={styles.selectedHeaderRow}>
                    <View style={{ flex: 1, minWidth: 0, paddingRight: 10 }}>
                      <Text style={styles.selectedTitle}>{selectedBg.name}</Text>
                      {!!selectedBg.description && (
                        <Text style={styles.selectedDesc}>{selectedBg.description}</Text>
                      )}
                    </View>
                    <TouchableOpacity
                      onPress={handleDeleteBackground}
                      style={styles.deleteBgBtn}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="trash-outline" size={18} color="#ef4444" />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.ctaStack}>
                    <TouchableOpacity
                      style={styles.grantCtaBtn}
                      onPress={openEventModal}
                      activeOpacity={0.85}
                    >
                      <Ionicons name="calendar-outline" size={19} color="#ffffff" />
                      <Text style={styles.grantCtaText}>{t('admin.backgrounds.grantByEventBtn')}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.grantSecondaryBtn}
                      onPress={openGrantModal}
                      activeOpacity={0.85}
                    >
                      <Ionicons name="people-outline" size={19} color={colors.primary} />
                      <Text style={[styles.grantSecondaryText, { color: colors.primary }]}>
                        {t('admin.backgrounds.grantBtn')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              <View style={styles.holdersHeaderRow}>
                <Text style={styles.holdersTitle}>
                  {t('admin.backgrounds.holdersTitle', { count: holders.length })}
                </Text>
              </View>

              {holders.length > 5 && (
                <View style={styles.searchWrap}>
                  <Ionicons name="search" size={16} color={colors.textSecondary} />
                  <TextInput
                    style={styles.searchInput}
                    value={holderSearch}
                    onChangeText={setHolderSearch}
                    placeholder={t('admin.backgrounds.searchHoldersPlaceholder')}
                    placeholderTextColor={colors.textSecondary}
                  />
                  {!!holderSearch && (
                    <TouchableOpacity onPress={() => setHolderSearch('')}>
                      <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {holdersLoading && (
                <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                  <ActivityIndicator size="small" color={colors.primary} />
                </View>
              )}
            </View>
          }
          ListEmptyComponent={
            !holdersLoading ? (
              <View style={styles.emptyBox}>
                <Ionicons name="people-outline" size={40} color={colors.textSecondary + '80'} />
                <Text style={styles.emptyTitle}>{t('admin.backgrounds.emptyHoldersTitle')}</Text>
                <Text style={styles.emptySub}>{t('admin.backgrounds.emptyHoldersSub')}</Text>
              </View>
            ) : null
          }
        />
      )}

      {/* Modal 1: Acordare Manuală Voluntari */}
      <Modal
        visible={grantModalVisible}
        animationType="slide"
        onRequestClose={() => !granting && setGrantModalVisible(false)}
      >
        <SafeAreaView style={[styles.modalSafe, { backgroundColor: colors.background }]}>
          <KeyboardAwareView isModal style={{ flex: 1 }}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {t('admin.backgrounds.modalTitle', { bg: selectedBg?.name || '' })}
              </Text>
              <TouchableOpacity
                onPress={() => !granting && setGrantModalVisible(false)}
                disabled={granting}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={26} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            <View style={[styles.searchWrap, { marginHorizontal: 16, marginBottom: 10 }]}>
              <Ionicons name="search" size={16} color={colors.textSecondary} />
              <TextInput
                style={styles.searchInput}
                value={modalSearch}
                onChangeText={setModalSearch}
                placeholder={t('admin.backgrounds.modalSearchPlaceholder')}
                placeholderTextColor={colors.textSecondary}
              />
              {!!modalSearch && (
                <TouchableOpacity onPress={() => setModalSearch('')}>
                  <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>

            <FlatList
              data={filteredModalUsers}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                const numId = Number(item.id);
                const alreadyOwned = holderIdSet.has(numId);
                const isSelected = selectedUserIds.includes(numId);
                const fullName =
                  `${item.first_name || ''} ${item.last_name || ''}`.trim() ||
                  item.display_name ||
                  item.email;

                return (
                  <TouchableOpacity
                    activeOpacity={0.75}
                    disabled={alreadyOwned || granting}
                    onPress={() => toggleUserSelection(numId)}
                    style={[
                      styles.modalUserRow,
                      isSelected && {
                        borderColor: colors.primary,
                        backgroundColor: colors.primary + '12',
                      },
                      alreadyOwned && { opacity: 0.55 },
                    ]}
                  >
                    <View style={{ flex: 1, minWidth: 0, paddingRight: 10 }}>
                      <Text style={styles.holderName} numberOfLines={1}>
                        {fullName}
                      </Text>
                      <Text style={styles.holderMeta} numberOfLines={1}>
                        @{item.display_name || 'user'} · {item.email}
                      </Text>
                    </View>

                    {alreadyOwned ? (
                      <View style={styles.ownedPill}>
                        <Text style={styles.ownedPillText}>
                          {t('admin.backgrounds.alreadyUnlocked')}
                        </Text>
                      </View>
                    ) : (
                      <Ionicons
                        name={isSelected ? 'checkbox' : 'square-outline'}
                        size={24}
                        color={isSelected ? colors.primary : colors.textSecondary}
                      />
                    )}
                  </TouchableOpacity>
                );
              }}
            />

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[
                  styles.modalSubmitBtn,
                  (selectedUserIds.length === 0 || granting) && { opacity: 0.55 },
                ]}
                disabled={selectedUserIds.length === 0 || granting}
                onPress={handleGrantSelected}
                activeOpacity={0.85}
              >
                {granting ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.modalSubmitText}>
                    {t('admin.backgrounds.grantAction', { count: selectedUserIds.length })}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAwareView>
        </SafeAreaView>
      </Modal>

      {/* Modal 2: Acordare după Activități */}
      <Modal
        visible={eventModalVisible}
        animationType="slide"
        onRequestClose={() => !grantingByEvent && setEventModalVisible(false)}
      >
        <SafeAreaView style={[styles.modalSafe, { backgroundColor: colors.background }]}>
          <KeyboardAwareView isModal style={{ flex: 1 }}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {t('admin.backgrounds.eventModalTitle', { bg: selectedBg?.name || '' })}
              </Text>
              <TouchableOpacity
                onPress={() => !grantingByEvent && setEventModalVisible(false)}
                disabled={grantingByEvent}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={26} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            <View style={[styles.searchWrap, { marginHorizontal: 16, marginBottom: 10 }]}>
              <Ionicons name="search" size={16} color={colors.textSecondary} />
              <TextInput
                style={styles.searchInput}
                value={eventSearch}
                onChangeText={setEventSearch}
                placeholder={t('admin.backgrounds.eventSearchPlaceholder')}
                placeholderTextColor={colors.textSecondary}
              />
              {!!eventSearch && (
                <TouchableOpacity onPress={() => setEventSearch('')}>
                  <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>

            <FlatList
              data={filteredEvents}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                const numId = Number(item.id);
                const isSelected = selectedEventIds.includes(numId);
                return (
                  <TouchableOpacity
                    activeOpacity={0.75}
                    disabled={grantingByEvent}
                    onPress={() => toggleEventSelection(numId)}
                    style={[
                      styles.modalUserRow,
                      isSelected && {
                        borderColor: colors.primary,
                        backgroundColor: colors.primary + '12',
                      },
                    ]}
                  >
                    <View style={{ flex: 1, minWidth: 0, paddingRight: 10 }}>
                      <Text style={styles.holderName} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.holderMeta} numberOfLines={1}>
                        {formatEventDate(item.start_time)}
                        {item.location ? ` · ${item.location}` : ''}
                      </Text>
                    </View>
                    <Ionicons
                      name={isSelected ? 'checkbox' : 'square-outline'}
                      size={24}
                      color={isSelected ? colors.primary : colors.textSecondary}
                    />
                  </TouchableOpacity>
                );
              }}
            />

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[
                  styles.modalSubmitBtn,
                  (selectedEventIds.length === 0 || grantingByEvent) && { opacity: 0.55 },
                ]}
                disabled={selectedEventIds.length === 0 || grantingByEvent}
                onPress={handleGrantByEvents}
                activeOpacity={0.85}
              >
                {grantingByEvent ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.modalSubmitText}>
                    {t('admin.backgrounds.eventGrantAction', { count: selectedEventIds.length })}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAwareView>
        </SafeAreaView>
      </Modal>

      {/* Modal 3: Creare / Upload Fundal Nou */}
      <Modal
        visible={createModalVisible}
        animationType="slide"
        onRequestClose={() => !creating && setCreateModalVisible(false)}
      >
        <SafeAreaView style={[styles.modalSafe, { backgroundColor: colors.background }]}>
          <KeyboardAwareView isModal style={{ flex: 1 }}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('admin.backgrounds.createModalTitle')}</Text>
              <TouchableOpacity
                onPress={() => !creating && setCreateModalVisible(false)}
                disabled={creating}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={26} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
              keyboardShouldPersistTaps="handled"
            >
              <TouchableOpacity
                activeOpacity={0.85}
                disabled={creating}
                onPress={handlePickBannerImage}
                style={styles.uploadPickerBox}
              >
                {pickedImage?.uri ? (
                  <ImageBackground
                    source={{ uri: pickedImage.uri }}
                    style={styles.uploadPreviewImg}
                    resizeMode="cover"
                  >
                    <View style={styles.changeImgPill}>
                      <Ionicons name="camera-outline" size={15} color="#fff" />
                      <Text style={styles.changeImgText}>
                        {t('admin.backgrounds.changeImageBtn')}
                      </Text>
                    </View>
                  </ImageBackground>
                ) : (
                  <View style={styles.uploadPlaceholder}>
                    <Ionicons name="image-outline" size={38} color={colors.primary} />
                    <Text style={styles.uploadLabel}>{t('admin.backgrounds.pickImageLabel')}</Text>
                    <Text style={styles.uploadHint}>{t('admin.backgrounds.pickImageHint')}</Text>
                  </View>
                )}
              </TouchableOpacity>

              <Text style={styles.inputLabel}>{t('admin.backgrounds.nameLabel')}</Text>
              <TextInput
                style={styles.formInput}
                value={newBgName}
                onChangeText={setNewBgName}
                placeholder={t('admin.backgrounds.namePlaceholder')}
                placeholderTextColor={colors.textSecondary}
                maxLength={120}
                editable={!creating}
              />

              <Text style={styles.inputLabel}>{t('admin.backgrounds.descLabel')}</Text>
              <TextInput
                style={[styles.formInput, styles.formTextarea]}
                value={newBgDesc}
                onChangeText={setNewBgDesc}
                placeholder={t('admin.backgrounds.descPlaceholder')}
                placeholderTextColor={colors.textSecondary}
                multiline
                numberOfLines={3}
                maxLength={500}
                editable={!creating}
              />

              <TouchableOpacity
                style={[
                  styles.modalSubmitBtn,
                  { marginTop: 18 },
                  (!pickedImage?.uri || newBgName.trim().length < 2 || creating) && { opacity: 0.55 },
                ]}
                disabled={!pickedImage?.uri || newBgName.trim().length < 2 || creating}
                onPress={handleCreateBackground}
                activeOpacity={0.85}
              >
                {creating ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.modalSubmitText}>{t('admin.backgrounds.createAction')}</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </KeyboardAwareView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const createStyles = (colors, isDark) =>
  StyleSheet.create({
    container: { flex: 1 },
    centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    emptyCatalogWrap: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: 24,
    },
    emptyAddBtn: {
      marginTop: 16,
      backgroundColor: colors.primary,
      borderRadius: 14,
      paddingVertical: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    listContent: { paddingBottom: 110 },
    bgStrip: {
      paddingHorizontal: 16,
      paddingTop: 14,
      paddingBottom: 8,
      gap: 12,
    },
    bgCard: {
      width: 196,
      height: 110,
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: '#0F172A',
    },
    bgCardImage: {
      width: '100%',
      height: '100%',
    },
    bgCardOverlay: {
      flex: 1,
      justifyContent: 'space-between',
      padding: 10,
      backgroundColor: 'rgba(6, 9, 19, 0.36)',
    },
    bgCountPill: {
      alignSelf: 'flex-end',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: 'rgba(15, 23, 42, 0.78)',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 10,
    },
    bgCountText: {
      color: '#ffffff',
      fontSize: 11,
      fontWeight: '800',
    },
    bgCardTitle: {
      color: '#ffffff',
      fontSize: 14,
      fontWeight: '800',
      textShadowColor: 'rgba(0,0,0,0.75)',
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 4,
    },
    selectedPanel: {
      marginHorizontal: 16,
      marginTop: 8,
      backgroundColor: colors.card,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : colors.border,
    },
    selectedHeaderRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
    },
    selectedTitle: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    selectedDesc: {
      fontSize: 13,
      color: colors.textSecondary,
      marginTop: 4,
      lineHeight: 19,
    },
    deleteBgBtn: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: 'rgba(239, 68, 68, 0.1)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    ctaStack: {
      marginTop: 14,
      gap: 10,
    },
    grantCtaBtn: {
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    grantCtaText: {
      color: '#ffffff',
      fontSize: 14.5,
      fontWeight: '800',
    },
    grantSecondaryBtn: {
      backgroundColor: colors.primary + '14',
      borderWidth: 1,
      borderColor: colors.primary + '45',
      borderRadius: 12,
      paddingVertical: 11,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    grantSecondaryText: {
      fontSize: 14.5,
      fontWeight: '800',
    },
    holdersHeaderRow: {
      paddingHorizontal: 18,
      marginTop: 18,
      marginBottom: 10,
    },
    holdersTitle: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    searchWrap: {
      marginHorizontal: 16,
      marginBottom: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.card,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : colors.border,
    },
    searchInput: {
      flex: 1,
      fontSize: 14,
      color: colors.textPrimary,
      paddingVertical: 2,
    },
    holderCard: {
      marginHorizontal: 16,
      marginBottom: 10,
      backgroundColor: colors.card,
      borderRadius: 14,
      padding: 12,
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : colors.border,
    },
    holderAvatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      marginRight: 12,
    },
    holderAvatarFallback: {
      backgroundColor: colors.primary + '20',
      justifyContent: 'center',
      alignItems: 'center',
    },
    holderAvatarInitial: {
      color: colors.primary,
      fontSize: 16,
      fontWeight: '800',
    },
    holderInfo: {
      flex: 1,
      minWidth: 0,
      paddingRight: 8,
    },
    holderName: {
      fontSize: 14.5,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    holderMeta: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 2,
    },
    revokeBtn: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: 'rgba(239, 68, 68, 0.1)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    emptyBox: {
      alignItems: 'center',
      paddingHorizontal: 32,
      paddingVertical: 36,
      gap: 6,
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.textPrimary,
      marginTop: 6,
    },
    emptySub: {
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    modalSafe: {
      flex: 1,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 14,
    },
    modalTitle: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
      flex: 1,
      paddingRight: 10,
    },
    modalUserRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.card,
      borderRadius: 14,
      padding: 12,
      marginBottom: 8,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : colors.border,
    },
    ownedPill: {
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 8,
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.16)' : '#DCFCE7',
    },
    ownedPillText: {
      fontSize: 11,
      fontWeight: '700',
      color: isDark ? '#34d399' : '#15803d',
    },
    modalFooter: {
      padding: 16,
      borderTopWidth: 1,
      borderTopColor: isDark ? 'rgba(255,255,255,0.08)' : colors.border,
      backgroundColor: colors.card,
    },
    modalSubmitBtn: {
      backgroundColor: colors.primary,
      borderRadius: 14,
      paddingVertical: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalSubmitText: {
      color: '#ffffff',
      fontSize: 15,
      fontWeight: '800',
    },
    uploadPickerBox: {
      width: '100%',
      aspectRatio: 16 / 9,
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: colors.card,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.primary + '60',
      marginBottom: 16,
    },
    uploadPreviewImg: {
      width: '100%',
      height: '100%',
      justifyContent: 'flex-end',
      alignItems: 'flex-end',
      padding: 10,
    },
    changeImgPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: 'rgba(15, 23, 42, 0.78)',
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 10,
    },
    changeImgText: {
      color: '#ffffff',
      fontSize: 12.5,
      fontWeight: '700',
    },
    uploadPlaceholder: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 20,
      gap: 6,
    },
    uploadLabel: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textPrimary,
      marginTop: 4,
    },
    uploadHint: {
      fontSize: 12,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    inputLabel: {
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 6,
      marginTop: 8,
    },
    formInput: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : colors.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 14.5,
      color: colors.textPrimary,
    },
    formTextarea: {
      minHeight: 88,
      textAlignVertical: 'top',
    },
  });
