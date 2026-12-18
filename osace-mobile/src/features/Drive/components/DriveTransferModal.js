import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  FlatList,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';

export default function DriveTransferModal({
  visible,
  mode = 'move',
  folders = [],
  documents = [],
  currentFolderId = null,
  canMove = true,
  allowRoot = true,
  onClose,
  onTransferred,
}) {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [activeMode, setActiveMode] = useState(mode === 'copy' || !canMove ? 'copy' : 'move');
  const [targetFolderId, setTargetFolderId] = useState(currentFolderId ?? null);
  const [availableFolders, setAvailableFolders] = useState([]);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [query, setQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const folderIds = useMemo(
    () => (folders || []).map((f) => Number(f.id)).filter(Boolean),
    [folders]
  );
  const documentIds = useMemo(
    () => (documents || []).map((d) => Number(d.id)).filter(Boolean),
    [documents]
  );

  // Blochează folderele selectate și toți descendenții lor pentru a preveni ciclurile
  const disabledSet = useMemo(() => {
    if (folderIds.length === 0) return new Set();
    const blocked = new Set(folderIds);
    const childrenMap = new Map();
    for (const f of availableFolders) {
      const pid = f.parent_id ?? null;
      if (pid !== null) {
        if (!childrenMap.has(pid)) childrenMap.set(pid, []);
        childrenMap.get(pid).push(f.id);
      }
    }
    const queue = [...folderIds];
    while (queue.length > 0) {
      const cur = queue.shift();
      const children = childrenMap.get(cur) || [];
      for (const childId of children) {
        if (!blocked.has(childId)) {
          blocked.add(childId);
          queue.push(childId);
        }
      }
    }
    return blocked;
  }, [folderIds, availableFolders]);

  useEffect(() => {
    if (!visible) return;
    setActiveMode(mode === 'copy' || !canMove ? 'copy' : 'move');
    setQuery('');
    setSubmitting(false);

    let cancelled = false;
    setLoadingFolders(true);
    api
      .get('/api/archive/folders', { params: { all: 'true', uploadable: 'true' } })
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res.data) ? res.data : [];
        setAvailableFolders(list);

        // Construim local setul de foldere blocate pentru a alege un default valid
        const blocked = new Set(folderIds);
        if (folderIds.length > 0) {
          const childrenMap = new Map();
          for (const f of list) {
            const pid = f.parent_id ?? null;
            if (pid !== null) {
              if (!childrenMap.has(pid)) childrenMap.set(pid, []);
              childrenMap.get(pid).push(f.id);
            }
          }
          const q = [...folderIds];
          while (q.length > 0) {
            const cur = q.shift();
            for (const c of childrenMap.get(cur) || []) {
              if (!blocked.has(c)) {
                blocked.add(c);
                q.push(c);
              }
            }
          }
        }

        const initialTarget = currentFolderId ?? null;
        if (
          (initialTarget === null && !allowRoot) ||
          (initialTarget !== null && blocked.has(initialTarget))
        ) {
          const firstValid = list.find((f) => !blocked.has(f.id));
          setTargetFolderId(firstValid ? firstValid.id : allowRoot ? null : undefined);
        } else {
          setTargetFolderId(initialTarget);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAvailableFolders([]);
          setTargetFolderId(allowRoot ? null : undefined);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFolders(false);
      });

    return () => {
      cancelled = true;
    };
  }, [visible, mode, canMove, currentFolderId, allowRoot, folderIds]);

  const modalTitle = useMemo(() => {
    const fCount = folderIds.length;
    const dCount = documentIds.length;
    const isCopy = activeMode === 'copy';
    if (fCount === 1 && dCount === 0) {
      return isCopy ? t('drive.transfer.copyFolderTitle') : t('drive.transfer.moveFolderTitle');
    }
    if (dCount === 1 && fCount === 0) {
      return isCopy ? t('drive.transfer.copyDocTitle') : t('drive.transfer.moveDocTitle');
    }
    return isCopy
      ? t('drive.transfer.copyItemsTitle', { count: fCount + dCount })
      : t('drive.transfer.moveItemsTitle', { count: fCount + dCount });
  }, [activeMode, folderIds.length, documentIds.length, t]);

  const itemsSummary = useMemo(() => {
    const fCount = folders.length;
    const dCount = documents.length;
    if (fCount === 1 && dCount === 0) return folders[0].name;
    if (dCount === 1 && fCount === 0) return documents[0].name;
    if (fCount > 0 && dCount > 0) {
      return t('drive.selection.summaryBoth', { folders: fCount, docs: dCount });
    }
    if (fCount > 0) return t('drive.selection.summaryFoldersOnly', { folders: fCount });
    return t('drive.selection.summaryDocsOnly', { docs: dCount });
  }, [folders, documents, t]);

  const isSameLocationForAll = useMemo(() => {
    if (targetFolderId === undefined) return false;
    const target = targetFolderId ?? null;
    const foldersMatch = folders.every((f) => (f.parent_id ?? null) === target);
    const docsMatch = documents.every((d) => (d.folder_id ?? null) === target);
    return (folders.length > 0 || documents.length > 0) && foldersMatch && docsMatch;
  }, [targetFolderId, folders, documents]);

  const isConfirmDisabled =
    submitting ||
    loadingFolders ||
    targetFolderId === undefined ||
    (targetFolderId === null && !allowRoot) ||
    (targetFolderId !== null && disabledSet.has(targetFolderId)) ||
    (activeMode === 'move' && isSameLocationForAll);

  const pickerRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = [];
    if (allowRoot) {
      const rootMatches = !q || 'radacina rădăcină root / osace drive'.includes(q);
      if (rootMatches) {
        rows.push({ isRoot: true, id: null, name: t('drive.transfer.rootOption'), depth: 0 });
      }
    }
    for (const f of availableFolders) {
      if (
        !q ||
        String(f.name || '').toLowerCase().includes(q) ||
        String(f.logical_path || '').toLowerCase().includes(q)
      ) {
        rows.push(f);
      }
    }
    return rows;
  }, [availableFolders, allowRoot, query, t]);

  const handleConfirm = async () => {
    if (isConfirmDisabled) return;
    setSubmitting(true);
    try {
      const res = await api.post(
        '/api/archive/transfer',
        {
          mode: activeMode,
          folderIds,
          documentIds,
          targetFolderId: targetFolderId ?? null,
        },
        { timeout: 180000 }
      );

      const data = res?.data || {};
      const ok = Number(data.succeededCount) || 0;
      const fail = Number(data.failedCount) || 0;
      const skipped = Number(data.skippedCount) || 0;

      if (fail === 0) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        if (ok === 0 && skipped > 0) {
          Toast.show({ type: 'info', text1: t('drive.transfer.unchangedToast') });
        } else {
          const key =
            activeMode === 'copy'
              ? ok === 1
                ? 'drive.transfer.copiedOneToast'
                : 'drive.transfer.copiedToast'
              : ok === 1
                ? 'drive.transfer.movedOneToast'
                : 'drive.transfer.movedToast';
          Toast.show({ type: 'success', text1: t(key, { count: ok }) });
        }
        onTransferred?.(data);
        onClose?.();
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        if (ok > 0) {
          onTransferred?.(data);
          onClose?.();
        }
        Alert.alert(
          t('drive.transfer.partialTitle'),
          t('drive.transfer.partialBody', {
            ok,
            fail,
            reason: data.failed?.[0]?.error || t('common.error'),
          })
        );
      }
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={() => !submitting && onClose?.()}
    >
      <View
        style={[
          styles.container,
          {
            paddingTop: Platform.OS === 'ios' ? 14 : Math.max(insets.top, 12),
            paddingBottom: Math.max(insets.bottom, 14),
          },
        ]}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Ionicons
              name={activeMode === 'copy' ? 'copy-outline' : 'folder-open-outline'}
              size={20}
              color={colors.primary}
            />
            <Text style={styles.headerTitle} numberOfLines={1}>
              {modalTitle}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => !submitting && onClose?.()}
            style={styles.closeBtn}
            hitSlop={10}
            disabled={submitting}
          >
            <Ionicons name="close" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        {/* Segmented Mode Switch */}
        {canMove && (
          <View style={styles.modeSwitchWrap}>
            <TouchableOpacity
              style={[styles.modeTab, activeMode === 'move' && styles.modeTabActive]}
              disabled={submitting}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setActiveMode('move');
              }}
            >
              <Ionicons
                name="return-up-forward-outline"
                size={16}
                color={activeMode === 'move' ? '#fff' : colors.textSecondary}
              />
              <Text style={[styles.modeTabText, activeMode === 'move' && styles.modeTabTextActive]}>
                {t('drive.transfer.modeMove')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modeTab, activeMode === 'copy' && styles.modeTabActive]}
              disabled={submitting}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setActiveMode('copy');
              }}
            >
              <Ionicons
                name="copy-outline"
                size={16}
                color={activeMode === 'copy' ? '#fff' : colors.textSecondary}
              />
              <Text style={[styles.modeTabText, activeMode === 'copy' && styles.modeTabTextActive]}>
                {t('drive.transfer.modeCopy')}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Selected Items Summary */}
        <View style={styles.summaryPill}>
          <Ionicons
            name={folders.length > 0 && documents.length === 0 ? 'folder-outline' : 'document-outline'}
            size={16}
            color={colors.primary}
          />
          <Text style={styles.summaryText} numberOfLines={1}>
            {itemsSummary}
          </Text>
        </View>

        {/* Search Input */}
        <Text style={styles.sectionLabel}>{t('drive.transfer.selectDestination')}</Text>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={17} color={colors.textSecondary} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder={t('drive.transfer.searchPlaceholder')}
            placeholderTextColor={colors.textSecondary}
            editable={!submitting}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={17} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        {/* Folder Tree List */}
        {loadingFolders ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <FlatList
            data={pickerRows}
            keyExtractor={(item) => (item.isRoot ? 'root' : String(item.id))}
            style={styles.list}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <Text style={styles.emptyText}>{t('drive.transfer.emptyFolders')}</Text>
              </View>
            }
            renderItem={({ item }) => {
              const isDisabled = !item.isRoot && disabledSet.has(item.id);
              const isSelected = !isDisabled && targetFolderId === item.id;
              const isCurrent = item.id === (currentFolderId ?? null);
              const indent = query.trim() ? 0 : Math.min((item.depth || 0) * 18, 90);

              return (
                <TouchableOpacity
                  style={[
                    styles.folderRow,
                    { paddingLeft: 12 + indent },
                    isSelected && styles.folderRowSelected,
                    isDisabled && styles.folderRowDisabled,
                  ]}
                  disabled={isDisabled || submitting}
                  activeOpacity={0.75}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setTargetFolderId(item.id);
                  }}
                >
                  {!query.trim() && (item.depth || 0) > 0 && (
                    <Text style={styles.branchGlyph}>└</Text>
                  )}
                  <Ionicons
                    name={item.isRoot ? 'home-outline' : 'folder'}
                    size={19}
                    color={
                      isDisabled
                        ? colors.textSecondary
                        : isSelected
                          ? colors.primary
                          : item.isRoot
                            ? colors.textPrimary
                            : '#3b82f6'
                    }
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={[styles.folderName, isSelected && styles.folderNameSelected]}
                      numberOfLines={1}
                    >
                      {item.name}
                    </Text>
                    {Boolean(query.trim() && item.logical_path) && (
                      <Text style={styles.folderPath} numberOfLines={1}>
                        {item.logical_path}
                      </Text>
                    )}
                  </View>

                  {isDisabled ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{t('drive.transfer.unavailableBadge')}</Text>
                    </View>
                  ) : isCurrent ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{t('drive.transfer.currentBadge')}</Text>
                    </View>
                  ) : null}

                  {isSelected && (
                    <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                  )}
                </TouchableOpacity>
              );
            }}
          />
        )}

        {/* Contextual Hint */}
        {activeMode === 'move' && isSameLocationForAll ? (
          <Text style={styles.hintText}>{t('drive.transfer.sameLocationHint')}</Text>
        ) : activeMode === 'copy' && folders.length > 0 ? (
          <Text style={styles.hintText}>{t('drive.transfer.folderCopyHint')}</Text>
        ) : null}

        {/* Footer Actions */}
        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={() => !submitting && onClose?.()}
            disabled={submitting}
          >
            <Text style={styles.cancelBtnText}>{t('common.cancel')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.confirmBtn, isConfirmDisabled && { opacity: 0.45 }]}
            disabled={isConfirmDisabled}
            onPress={handleConfirm}
          >
            {submitting ? (
              <>
                <ActivityIndicator size="small" color="#fff" />
                <Text style={styles.confirmBtnText}>
                  {activeMode === 'copy'
                    ? t('drive.transfer.copyingProgress')
                    : t('drive.transfer.movingProgress')}
                </Text>
              </>
            ) : (
              <>
                <Ionicons
                  name={activeMode === 'copy' ? 'copy-outline' : 'return-up-forward-outline'}
                  size={17}
                  color="#fff"
                />
                <Text style={styles.confirmBtnText}>
                  {activeMode === 'copy'
                    ? t('drive.transfer.copyHereBtn')
                    : t('drive.transfer.moveHereBtn')}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors, isDark) => {
  const borderCol = colors.border || (isDark ? 'rgba(255,255,255,0.09)' : '#e2e8f0');
  const cardBg = colors.card || (isDark ? '#18181b' : '#ffffff');
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
      paddingHorizontal: 16,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: borderCol,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      flex: 1,
      minWidth: 0,
    },
    headerTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: colors.textPrimary,
      flex: 1,
    },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    modeSwitchWrap: {
      flexDirection: 'row',
      gap: 6,
      marginTop: 12,
      padding: 4,
      borderRadius: 12,
      backgroundColor: cardBg,
      borderWidth: 1,
      borderColor: borderCol,
    },
    modeTab: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 9,
      borderRadius: 9,
    },
    modeTabActive: {
      backgroundColor: colors.primary,
    },
    modeTabText: {
      fontSize: 13.5,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    modeTabTextActive: {
      color: '#fff',
    },
    summaryPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 10,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 10,
      backgroundColor: cardBg,
      borderWidth: 1,
      borderColor: borderCol,
    },
    summaryText: {
      flex: 1,
      fontSize: 13,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    sectionLabel: {
      marginTop: 14,
      marginBottom: 6,
      fontSize: 12,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
      color: colors.textSecondary,
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: cardBg,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 11,
      paddingHorizontal: 12,
      height: 40,
      marginBottom: 8,
    },
    searchInput: {
      flex: 1,
      fontSize: 14,
      color: colors.textPrimary,
      paddingVertical: 0,
    },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    list: {
      flex: 1,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: borderCol,
      backgroundColor: cardBg,
    },
    listContent: {
      padding: 6,
      gap: 4,
    },
    folderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      paddingVertical: 11,
      paddingRight: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    folderRowSelected: {
      backgroundColor: colors.primary + '16',
      borderColor: colors.primary + '66',
    },
    folderRowDisabled: {
      opacity: 0.42,
    },
    branchGlyph: {
      color: colors.textSecondary,
      fontSize: 13,
      opacity: 0.65,
      marginRight: -3,
    },
    folderName: {
      fontSize: 14,
      fontWeight: '500',
      color: colors.textPrimary,
    },
    folderNameSelected: {
      color: colors.primary,
      fontWeight: '700',
    },
    folderPath: {
      fontSize: 11.5,
      color: colors.textSecondary,
      marginTop: 1,
    },
    badge: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
    },
    badgeText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    emptyWrap: {
      padding: 24,
      alignItems: 'center',
    },
    emptyText: {
      fontSize: 13.5,
      color: colors.textSecondary,
    },
    hintText: {
      marginTop: 8,
      fontSize: 12,
      lineHeight: 17,
      color: colors.textSecondary,
    },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 12,
    },
    cancelBtn: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 11,
      backgroundColor: cardBg,
      borderWidth: 1,
      borderColor: borderCol,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelBtnText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    confirmBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: 11,
      backgroundColor: colors.primary,
    },
    confirmBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: '#fff',
    },
  });
};
