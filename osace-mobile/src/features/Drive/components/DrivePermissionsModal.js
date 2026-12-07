import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { KeyboardAwareScrollView } from '../../../components/layout/KeyboardAwareView';

const PERM_LEVELS = ['view', 'upload', 'edit', 'manage'];

export default function DrivePermissionsModal({ visible, folder, onClose, onUpdated }) {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [directPerms, setDirectPerms] = useState([]);
  const [inheritedPerms, setInheritedPerms] = useState([]);
  const [effectiveMode, setEffectiveMode] = useState('verified_members');
  const [loading, setLoading] = useState(false);

  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [selectedLevel, setSelectedLevel] = useState('view');
  const [granting, setGranting] = useState(false);
  const searchTimerRef = useRef(null);

  const loadPermissions = useCallback(async () => {
    if (!visible || !folder?.id) return;
    setLoading(true);
    try {
      const res = await api.get(`/api/archive/folders/${folder.id}/permissions`);
      if (Array.isArray(res.data)) {
        setDirectPerms(res.data);
        setInheritedPerms([]);
      } else {
        setDirectPerms(Array.isArray(res.data?.direct) ? res.data.direct : []);
        setInheritedPerms(Array.isArray(res.data?.inherited) ? res.data.inherited : []);
        setEffectiveMode(
          res.data?.folder?.effective_access_mode ||
            folder.effective_access_mode ||
            folder.access_mode ||
            'verified_members'
        );
      }
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setLoading(false);
    }
  }, [visible, folder?.id]);

  useEffect(() => {
    if (visible && folder) {
      setEffectiveMode(folder.effective_access_mode || folder.access_mode || 'verified_members');
      setSearchText('');
      setSelectedUser(null);
      setSearchResults([]);
      setSelectedLevel('view');
      loadPermissions();
    }
  }, [visible, folder?.id, loadPermissions]);

  useEffect(() => {
    if (!visible) return undefined;
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);

    const q = searchText.trim();
    if (!q || selectedUser) {
      setSearchResults([]);
      setSearching(false);
      return undefined;
    }

    setSearching(true);
    searchTimerRef.current = setTimeout(async () => {
      try {
        const res = await api.get('/api/archive/users/search', { params: { q } });
        setSearchResults(Array.isArray(res.data) ? res.data : []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 240);

    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, [visible, searchText, selectedUser]);

  const handleGrant = async () => {
    const target = selectedUser ? String(selectedUser.id) : searchText.trim();
    if (!target || !folder?.id) return;

    setGranting(true);
    try {
      await api.post(`/api/archive/folders/${folder.id}/permissions`, {
        identifier: target,
        permission: selectedLevel,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Toast.show({ type: 'success', text1: t('drive.permissions.grantedToast') });
      setSearchText('');
      setSelectedUser(null);
      setSearchResults([]);
      await loadPermissions();
      onUpdated?.();
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setGranting(false);
    }
  };

  const handleChangeLevel = async (row, nextLevel) => {
    if (row.permission === nextLevel) return;
    try {
      await api.post(`/api/archive/folders/${folder.id}/permissions`, {
        targetUserId: row.user_id,
        permission: nextLevel,
      });
      setDirectPerms((prev) =>
        prev.map((p) => (p.user_id === row.user_id ? { ...p, permission: nextLevel } : p))
      );
      Toast.show({ type: 'success', text1: t('drive.permissions.updatedToast') });
      onUpdated?.();
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    }
  };

  const handleRevoke = (row) => {
    const labelName = row.display_name || row.email || `#${row.user_id}`;
    Alert.alert(
      t('drive.permissions.revokeConfirmTitle'),
      t('drive.permissions.revokeConfirmBody', { name: labelName }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('drive.permissions.revokeBtn'),
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/archive/folders/${folder.id}/permissions/${row.user_id}`);
              setDirectPerms((prev) => prev.filter((p) => p.user_id !== row.user_id));
              Toast.show({ type: 'success', text1: t('drive.permissions.revokedToast') });
              onUpdated?.();
            } catch (err) {
              Alert.alert(t('common.error'), err.response?.data?.error || err.message);
            }
          },
        },
      ]
    );
  };

  if (!folder) return null;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.topTitle} numberOfLines={1}>
              {t('drive.permissions.title')} • {folder.name}
            </Text>
            <Text style={styles.topSub} numberOfLines={1}>
              {t('drive.permissions.effectiveMode', {
                mode: t(`drive.accessModes.${effectiveMode}`),
              })}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        <KeyboardAwareScrollView isModal style={{ flex: 1 }} contentContainerStyle={styles.scrollContent}>
          {/* Grant User Form */}
          <View style={styles.card}>
            <Text style={styles.label}>{t('drive.permissions.searchLabel')}</Text>
            {selectedUser ? (
              <View style={styles.selectedChip}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.selectedName} numberOfLines={1}>
                    {selectedUser.display_name ||
                      `${selectedUser.first_name || ''} ${selectedUser.last_name || ''}`.trim() ||
                      selectedUser.email}
                  </Text>
                  <Text style={styles.selectedEmail} numberOfLines={1}>
                    {selectedUser.email}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    setSelectedUser(null);
                    setSearchText('');
                  }}
                >
                  <Ionicons name="close-circle" size={20} color={colors.primary} />
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <TextInput
                  style={styles.input}
                  value={searchText}
                  onChangeText={(txt) => {
                    setSearchText(txt);
                    setSelectedUser(null);
                  }}
                  placeholder={t('drive.permissions.searchPlaceholder')}
                  placeholderTextColor={colors.textSecondary}
                />
                {searching && <ActivityIndicator size="small" color={colors.primary} style={{ marginBottom: 8 }} />}
                {searchResults.length > 0 && (
                  <View style={styles.dropdownBox}>
                    {searchResults.slice(0, 6).map((u) => {
                      const uName =
                        u.display_name ||
                        `${u.first_name || ''} ${u.last_name || ''}`.trim() ||
                        u.email;
                      return (
                        <TouchableOpacity
                          key={u.id}
                          style={styles.dropdownRow}
                          onPress={() => {
                            setSelectedUser(u);
                            setSearchResults([]);
                          }}
                        >
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.dropdownName} numberOfLines={1}>
                              {uName}
                            </Text>
                            <Text style={styles.dropdownEmail} numberOfLines={1}>
                              {u.email}
                            </Text>
                          </View>
                          <Text style={styles.rolePill}>{u.role}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </>
            )}

            <Text style={styles.label}>{t('drive.permissions.levelLabel')}</Text>
            <View style={styles.wrapRow}>
              {PERM_LEVELS.map((lvl) => {
                const selected = selectedLevel === lvl;
                return (
                  <TouchableOpacity
                    key={lvl}
                    style={[styles.pill, selected && styles.pillActive]}
                    onPress={() => setSelectedLevel(lvl)}
                  >
                    <Text style={[styles.pillText, selected && styles.pillTextActive]}>
                      {t(`drive.permissions.levels.${lvl}`)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={[
                styles.grantBtn,
                ((!selectedUser && !searchText.trim()) || granting) && { opacity: 0.5 },
              ]}
              onPress={handleGrant}
              disabled={(!selectedUser && !searchText.trim()) || granting}
            >
              {granting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Ionicons name="person-add-outline" size={17} color="#fff" />
                  <Text style={styles.grantBtnText}>{t('drive.permissions.grantBtn')}</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          {/* Direct Permissions */}
          <Text style={styles.sectionHeader}>
            {t('drive.permissions.directTitle', { count: directPerms.length })}
          </Text>

          {loading ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: 14 }} />
          ) : directPerms.length === 0 ? (
            <Text style={styles.emptyText}>{t('drive.permissions.emptyDirect')}</Text>
          ) : (
            directPerms.map((p) => (
              <View key={p.id || p.user_id} style={styles.permCard}>
                <View style={styles.permTopRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.permName} numberOfLines={1}>
                      {p.display_name || `User #${p.user_id}`}
                    </Text>
                    {!!p.email && (
                      <Text style={styles.permEmail} numberOfLines={1}>
                        {p.email}
                      </Text>
                    )}
                  </View>
                  <TouchableOpacity onPress={() => handleRevoke(p)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={19} color="#ef4444" />
                  </TouchableOpacity>
                </View>

                <View style={styles.wrapRow}>
                  {PERM_LEVELS.map((lvl) => {
                    const active = p.permission === lvl;
                    return (
                      <TouchableOpacity
                        key={lvl}
                        style={[styles.miniPill, active && styles.miniPillActive]}
                        onPress={() => handleChangeLevel(p, lvl)}
                      >
                        <Text style={[styles.miniPillText, active && styles.miniPillTextActive]}>
                          {t(`drive.permissions.levels.${lvl}`)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ))
          )}

          {/* Inherited Permissions */}
          {inheritedPerms.length > 0 && (
            <>
              <Text style={styles.sectionHeader}>
                {t('drive.permissions.inheritedTitle', { count: inheritedPerms.length })}
              </Text>
              {inheritedPerms.map((p) => (
                <View key={`inh-${p.user_id}`} style={styles.inheritedCard}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.permName} numberOfLines={1}>
                      {p.display_name || p.email}
                    </Text>
                    <Text style={styles.permEmail} numberOfLines={1}>
                      {t('drive.permissions.inheritedFrom', { folder: p.source_folder_name || '—' })}
                    </Text>
                  </View>
                  <View style={styles.inheritedBadge}>
                    <Text style={styles.inheritedBadgeText}>
                      {t(`drive.permissions.levels.${p.permission || 'view'}`)}
                    </Text>
                  </View>
                </View>
              ))}
            </>
          )}
        </KeyboardAwareScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const createStyles = (colors, isDark) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: colors.card,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
    },
    topTitle: { fontSize: 15.5, fontWeight: '800', color: colors.textPrimary },
    topSub: { fontSize: 12, color: colors.textSecondary, marginTop: 1 },
    scrollContent: { padding: 16, paddingBottom: 34 },
    card: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
    },
    label: { fontSize: 12.5, fontWeight: '700', color: colors.textPrimary, marginBottom: 6, marginTop: 4 },
    input: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#cbd5e1',
      borderRadius: 11,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: colors.textPrimary,
      marginBottom: 8,
    },
    dropdownBox: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
      borderRadius: 11,
      marginBottom: 10,
      overflow: 'hidden',
    },
    dropdownRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 11,
      paddingVertical: 9,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
    },
    dropdownName: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
    dropdownEmail: { fontSize: 11.5, color: colors.textSecondary },
    rolePill: {
      fontSize: 10.5,
      fontWeight: '800',
      color: colors.primary,
      textTransform: 'uppercase',
    },
    selectedChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: isDark ? 'rgba(37,99,235,0.18)' : '#dbeafe',
      borderRadius: 11,
      padding: 10,
      marginBottom: 10,
    },
    selectedName: { fontSize: 13.5, fontWeight: '800', color: colors.primary },
    selectedEmail: { fontSize: 11.5, color: colors.textSecondary },
    wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 10 },
    pill: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 10,
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
      borderWidth: 1,
      borderColor: 'transparent',
    },
    pillActive: {
      backgroundColor: isDark ? 'rgba(37,99,235,0.22)' : '#dbeafe',
      borderColor: colors.primary,
    },
    pillText: { fontSize: 12.5, fontWeight: '700', color: colors.textSecondary },
    pillTextActive: { color: colors.primary },
    grantBtn: {
      marginTop: 4,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 12,
    },
    grantBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
    sectionHeader: {
      fontSize: 12.5,
      fontWeight: '800',
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      marginTop: 18,
      marginBottom: 8,
    },
    emptyText: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginTop: 8 },
    permCard: {
      backgroundColor: colors.card,
      borderRadius: 14,
      padding: 12,
      marginBottom: 9,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
      gap: 10,
    },
    permTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    permName: { fontSize: 14, fontWeight: '800', color: colors.textPrimary },
    permEmail: { fontSize: 11.5, color: colors.textSecondary, marginTop: 1 },
    miniPill: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
    },
    miniPillActive: {
      backgroundColor: isDark ? 'rgba(37,99,235,0.22)' : '#dbeafe',
    },
    miniPillText: { fontSize: 11.5, fontWeight: '700', color: colors.textSecondary },
    miniPillTextActive: { color: colors.primary, fontWeight: '800' },
    inheritedCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.card,
      borderRadius: 13,
      padding: 11,
      marginBottom: 8,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)',
    },
    inheritedBadge: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#f1f5f9',
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 8,
    },
    inheritedBadgeText: { fontSize: 11.5, fontWeight: '800', color: colors.textSecondary },
  });
