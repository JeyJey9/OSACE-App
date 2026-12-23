import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  FlatList,
  Platform,
  TouchableOpacity,
  TextInput,
  Image,
  Modal,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Linking,
  BackHandler,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { format } from 'date-fns';
import api from '../../../services/api';
import { useAuth } from '../../Auth/AuthContext';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import EmptyState from '../../../components/EmptyState';
import KeyboardAwareView from '../../../components/layout/KeyboardAwareView';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import {
  formatBytes,
  getFileMeta,
  buildArchiveStreamUrl,
  downloadAndShareArchiveDoc,
} from '../utils/driveHelpers';
import DrivePreviewModal from '../components/DrivePreviewModal';
import DriveShareModal from '../components/DriveShareModal';
import DriveUploadModal from '../components/DriveUploadModal';
import DrivePermissionsModal from '../components/DrivePermissionsModal';
import DriveTransferModal from '../components/DriveTransferModal';
import DriveDropzoneModal from '../components/DriveDropzoneModal';

const ListItemSeparator = () => <View style={{ height: 8 }} />;

const ACCESS_MODE_OPTIONS = [
  { key: 'verified_members', icon: 'people-outline', color: '#2563eb' },
  { key: 'managers_only', icon: 'shield-checkmark-outline', color: '#f59e0b' },
  { key: 'restricted', icon: 'lock-closed-outline', color: '#ef4444' },
];

const FOLDER_STATUS_OPTIONS = [
  { key: 'done', color: '#10b981', icon: 'checkmark-circle' },
  { key: 'in_progress', color: '#f59e0b', icon: 'time' },
  { key: 'unfinished', color: '#ef4444', icon: 'alert-circle' },
  { key: 'dormant', color: '#8b5cf6', icon: 'moon' },
];

const FOLDER_STATUS_MAP = Object.fromEntries(
  FOLDER_STATUS_OPTIONS.map((opt) => [opt.key, opt])
);

export default function DriveScreen() {
  const { user } = useAuth();
  const navigation = useNavigation();
  const { colors, isDark } = useThemeColor();
  const { t, dateLocale } = useTranslation();
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const layout = useMemo(() => {
    const isCompactScreen = screenWidth < 360;
    const horizontalPadding = isCompactScreen ? 12 : 14;
    const gridGap = isCompactScreen ? 8 : 10;
    const numColumns = screenWidth >= 720 ? 4 : screenWidth >= 540 ? 3 : 2;
    const gridCardWidth = Math.floor(
      (screenWidth - horizontalPadding * 2 - gridGap * (numColumns - 1)) / numColumns
    );
    const gridThumbHeight = Math.round(Math.min(144, Math.max(96, gridCardWidth * 0.72)));
    return {
      isCompactScreen,
      horizontalPadding,
      gridGap,
      numColumns,
      gridCardWidth,
      gridThumbHeight,
    };
  }, [screenWidth]);

  const [archiveProfile, setArchiveProfile] = useState(null);
  const [currentFolderId, setCurrentFolderId] = useState(null);
  const [currentFolder, setCurrentFolder] = useState(null);
  const [breadcrumbs, setBreadcrumbs] = useState([]);
  const [effectivePerms, setEffectivePerms] = useState(null);
  const [folders, setFolders] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [thumbMap, setThumbMap] = useState({});

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'grid'
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'captured_asc' | 'captured_desc' | 'name_asc'
  const [sortModalVisible, setSortModalVisible] = useState(false);
  const [syncingExif, setSyncingExif] = useState(false);
  const syncedExifFoldersRef = useRef(new Set());

  // Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const searchTimerRef = useRef(null);

  // Modals
  const [previewDoc, setPreviewDoc] = useState(null);
  const [uploadVisible, setUploadVisible] = useState(false);
  const [shareState, setShareState] = useState(null); // { target, targetType }
  const [permissionsFolder, setPermissionsFolder] = useState(null);
  const [dropzoneFolder, setDropzoneFolder] = useState(null);
  const [transferState, setTransferState] = useState(null); // { mode: 'move'|'copy', folders: [], documents: [], canMove: boolean }
  const [statusSheetFolder, setStatusSheetFolder] = useState(null);
  const [savingStatus, setSavingStatus] = useState(false);
  const [folderStatusFilter, setFolderStatusFilter] = useState('all');
  const [actionSheetItem, setActionSheetItem] = useState(null); // { type: 'folder'|'doc', item }

  // Name & settings dialog (new folder / edit folder / rename doc)
  const [nameDialog, setNameDialog] = useState(null); // { mode: 'newFolder'|'renameFolder'|'renameDoc', target, title, btnLabel }
  const [nameInput, setNameInput] = useState('');
  const [accessModeInput, setAccessModeInput] = useState('verified_members');
  const [statusInput, setStatusInput] = useState(null);
  const [savingName, setSavingName] = useState(false);

  // Multi-select & bulk delete
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedFolderIds, setSelectedFolderIds] = useState(() => new Set());
  const [selectedDocIds, setSelectedDocIds] = useState(() => new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0 });

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedFolderIds(new Set());
    setSelectedDocIds(new Set());
  }, []);

  // On iOS, dismissing one native Modal and presenting another in the same tick
  // causes UIViewController transition collisions and broken layout/insets.
  const openAfterSheetDismiss = useCallback((action) => {
    setActionSheetItem(null);
    if (Platform.OS === 'ios') {
      setTimeout(action, 280);
    } else {
      action();
    }
  }, []);

  const loadFolder = useCallback(async (folderId, isPull = false) => {
    if (!isPull) setLoading(true);
    try {
      const [meRes, contentRes] = await Promise.all([
        api.get('/api/archive/me'),
        folderId
          ? api.get(`/api/archive/folders/${folderId}`)
          : api.get('/api/archive/root'),
      ]);

      setArchiveProfile(meRes?.data || null);
      const data = contentRes?.data || {};
      if (folderId) {
        setCurrentFolder(data.folder || null);
        setBreadcrumbs(Array.isArray(data.breadcrumbs) ? data.breadcrumbs : []);
        setFolders(Array.isArray(data.subfolders) ? data.subfolders : []);
      } else {
        setCurrentFolder(null);
        setBreadcrumbs([]);
        setFolders(Array.isArray(data.folders) ? data.folders : []);
      }
      setEffectivePerms(data.effectivePermissions || null);
      setDocuments(Array.isArray(data.documents) ? data.documents : []);
    } catch (err) {
      if (err.response?.status === 403) {
        Alert.alert(t('common.error'), err.response?.data?.error || t('drive.loadError'));
        if (folderId) {
          setCurrentFolderId(null);
        }
      } else {
        console.error('[DriveScreen] Load error:', err);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      loadFolder(currentFolderId, false);
    }, [loadFolder, currentFolderId])
  );

  // Clear selection and folder status filter when navigating folders or changing search
  useEffect(() => {
    exitSelectionMode();
    setFolderStatusFilter('all');
  }, [currentFolderId, searchQuery, exitSelectionMode]);

  // Android Hardware Back navigates up folder hierarchy inside Drive (or exits selection mode)
  useFocusEffect(
    useCallback(() => {
      const onBack = () => {
        if (bulkDeleting) {
          return true;
        }
        if (selectionMode) {
          exitSelectionMode();
          return true;
        }
        if (searchQuery.trim()) {
          setSearchQuery('');
          setSearchResults(null);
          return true;
        }
        if (currentFolderId !== null) {
          const parentId =
            breadcrumbs.length > 1 ? breadcrumbs[breadcrumbs.length - 2].id : null;
          setCurrentFolderId(parentId);
          return true;
        }
        return false;
      };
      const sub = BackHandler.addEventListener('hardwareBackPress', onBack);
      return () => sub.remove();
    }, [currentFolderId, breadcrumbs, searchQuery, selectionMode, bulkDeleting, exitSelectionMode])
  );

  // Automatic viewport-driven thumbnail batch loader (supports 1000+ photos smoothly)
  const activeDocs = useMemo(() => {
    const raw = searchResults !== null ? [...searchResults] : [...documents];
    if (sortBy === 'name_asc') {
      raw.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ro', { numeric: true }));
    } else if (sortBy === 'captured_asc' || sortBy === 'captured_desc') {
      const dir = sortBy === 'captured_asc' ? 1 : -1;
      raw.sort((a, b) => {
        const ta = new Date(a.captured_at || a.created_at || 0).getTime();
        const tb = new Date(b.captured_at || b.created_at || 0).getTime();
        if (ta !== tb) return (ta - tb) * dir;
        return (a.name || '').localeCompare(b.name || '', 'ro', { numeric: true }) * dir;
      });
    } else {
      raw.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    }
    return raw;
  }, [searchResults, documents, sortBy]);
  const activeDocsRef = useRef(activeDocs);
  activeDocsRef.current = activeDocs;

  const maybeSyncFolderExif = useCallback(
    async (mode, targetFolderId = currentFolderId) => {
      if (mode !== 'captured_asc' && mode !== 'captured_desc') return;
      if (searchResults !== null || !targetFolderId || syncingExif) return;
      const fid = Number(targetFolderId);
      if (!fid || syncedExifFoldersRef.current.has(fid)) return;
      const hasMissing = documents.some((d) => !d.captured_at);
      if (!hasMissing) {
        syncedExifFoldersRef.current.add(fid);
        return;
      }

      syncedExifFoldersRef.current.add(fid);
      setSyncingExif(true);
      try {
        const res = await api.post(`/api/archive/folders/${fid}/sync-exif`);
        const capturedMap = res?.data?.capturedMap || {};
        if (Object.keys(capturedMap).length > 0) {
          setDocuments((prev) =>
            prev.map((d) => (capturedMap[d.id] ? { ...d, captured_at: capturedMap[d.id] } : d))
          );
          Toast.show({
            type: 'success',
            text1: t('drive.sort.syncedExifToast', { count: res.data.updated }),
            visibilityTime: 2200,
          });
        }
      } catch (err) {
        console.warn('[Drive] sync-exif failed:', err?.message);
      } finally {
        setSyncingExif(false);
      }
    },
    [currentFolderId, searchResults, syncingExif, documents, t]
  );

  useEffect(() => {
    if (sortBy === 'captured_asc' || sortBy === 'captured_desc') {
      maybeSyncFolderExif(sortBy, currentFolderId);
    }
  }, [sortBy, currentFolderId, maybeSyncFolderExif]);

  const thumbMapRef = useRef(thumbMap);
  thumbMapRef.current = thumbMap;

  const inFlightThumbIdsRef = useRef(new Set());
  const queuedThumbIdsRef = useRef(new Set());
  const flushThumbTimerRef = useRef(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (flushThumbTimerRef.current) {
        clearTimeout(flushThumbTimerRef.current);
        flushThumbTimerRef.current = null;
      }
    };
  }, []);

  const flushThumbQueue = useCallback(() => {
    if (flushThumbTimerRef.current) {
      clearTimeout(flushThumbTimerRef.current);
      flushThumbTimerRef.current = null;
    }
    const batch = [];
    for (const id of queuedThumbIdsRef.current) {
      if (thumbMapRef.current[id] || inFlightThumbIdsRef.current.has(id)) {
        queuedThumbIdsRef.current.delete(id);
        continue;
      }
      batch.push(id);
      queuedThumbIdsRef.current.delete(id);
      if (batch.length >= 40) break;
    }

    if (batch.length === 0) return;

    batch.forEach((id) => inFlightThumbIdsRef.current.add(id));

    api
      .post('/api/archive/thumbnails/tickets', { documentIds: batch })
      .then((res) => {
        if (!isMountedRef.current || !res?.data?.urls) return;
        const nextEntries = {};
        Object.entries(res.data.urls).forEach(([docId, relUrl]) => {
          const full = buildArchiveStreamUrl(relUrl);
          if (full) nextEntries[docId] = full;
        });
        if (Object.keys(nextEntries).length > 0) {
          setThumbMap((prev) => {
            const merged = { ...prev, ...nextEntries };
            thumbMapRef.current = merged;
            return merged;
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        batch.forEach((id) => inFlightThumbIdsRef.current.delete(id));
        if (isMountedRef.current && queuedThumbIdsRef.current.size > 0) {
          flushThumbTimerRef.current = setTimeout(flushThumbQueue, 120);
        }
      });
  }, []);

  const enqueueThumbIds = useCallback((ids) => {
    let added = false;
    for (const id of ids) {
      if (!thumbMapRef.current[id] && !inFlightThumbIdsRef.current.has(id) && !queuedThumbIdsRef.current.has(id)) {
        queuedThumbIdsRef.current.add(id);
        added = true;
      }
    }
    if (added && !flushThumbTimerRef.current) {
      flushThumbTimerRef.current = setTimeout(flushThumbQueue, 90);
    }
  }, [flushThumbQueue]);

  const enqueueThumbIdsRef = useRef(enqueueThumbIds);
  enqueueThumbIdsRef.current = enqueueThumbIds;

  // Prime first visible screen(s) immediately when folder / search changes
  useEffect(() => {
    const initialIds = activeDocs
      .slice(0, 40)
      .filter((d) => getFileMeta(d).supportsThumb)
      .map((d) => d.id);
    if (initialIds.length > 0) {
      enqueueThumbIds(initialIds);
    }
  }, [activeDocs, enqueueThumbIds]);

  const viewabilityConfigRef = useRef({
    itemVisiblePercentThreshold: 1,
    minimumViewTime: 60,
  });

  const onViewableItemsChangedRef = useRef(({ viewableItems }) => {
    if (!viewableItems || viewableItems.length === 0) return;
    const docs = activeDocsRef.current;
    if (!docs || docs.length === 0) return;

    let minIdx = Infinity;
    let maxIdx = -1;
    for (const v of viewableItems) {
      if (typeof v.index === 'number') {
        if (v.index < minIdx) minIdx = v.index;
        if (v.index > maxIdx) maxIdx = v.index;
      }
    }
    if (maxIdx < 0) return;

    const start = Math.max(0, minIdx - 4);
    const end = Math.min(docs.length - 1, maxIdx + 18);
    const needed = [];
    for (let i = start; i <= end; i += 1) {
      const d = docs[i];
      if (d && getFileMeta(d).supportsThumb) {
        needed.push(d.id);
      }
    }
    if (needed.length > 0) {
      enqueueThumbIdsRef.current(needed);
    }
  });

  // Debounced search
  useEffect(() => {
    const q = searchQuery.trim();
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);

    if (!q) {
      setSearchResults(null);
      setSearching(false);
      return undefined;
    }

    setSearching(true);
    searchTimerRef.current = setTimeout(async () => {
      try {
        const res = await api.get('/api/archive/search', {
          params: { q, limit: 50 },
        });
        setSearchResults(Array.isArray(res.data) ? res.data : []);
      } catch (err) {
        console.error('[DriveScreen] Search error:', err);
      } finally {
        setSearching(false);
      }
    }, 350);

    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, [searchQuery]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    // Clear expired/stale thumbnail tickets on manual pull-to-refresh
    queuedThumbIdsRef.current.clear();
    inFlightThumbIdsRef.current.clear();
    thumbMapRef.current = {};
    setThumbMap({});
    loadFolder(currentFolderId, true);
  }, [loadFolder, currentFolderId]);

  const globalPerms = archiveProfile?.globalPermissions || [];
  const isAdmin = user?.role === 'admin' || globalPerms.includes('CAN_MANAGE_ARCHIVE');
  const isManager = isAdmin || user?.role === 'coordonator';
  const isVerified = Boolean(archiveProfile?.user?.isVerified || isManager);

  const canUploadHere = Boolean(effectivePerms?.canUpload);
  const canCreateFolderHere = Boolean(
    currentFolderId
      ? effectivePerms?.canManage || (user?.role === 'coordonator' && effectivePerms?.canUpload)
      : user?.role === 'admin' || effectivePerms?.canManage
  );

  const imageSiblings = useMemo(
    () => activeDocs.filter((d) => getFileMeta(d).kind === 'image'),
    [activeDocs]
  );

  const openNewFolderDialog = () => {
    setNameInput('');
    setAccessModeInput('verified_members');
    setStatusInput(null);
    setNameDialog({
      mode: 'newFolder',
      title: t('drive.modals.newFolderTitle'),
      btnLabel: t('drive.modals.createBtn'),
    });
  };

  const openEditFolderDialog = (folder) => {
    if (!folder) return;
    setNameInput(folder.name || '');
    setAccessModeInput(folder.access_mode || folder.effective_access_mode || 'verified_members');
    setStatusInput(folder.status || null);
    setNameDialog({
      mode: 'renameFolder',
      target: folder,
      title: t('drive.modals.editFolderTitle'),
      btnLabel: t('drive.modals.saveBtn'),
    });
  };

  const handleUpdateFolderStatus = async (folder, nextStatus) => {
    if (!folder || savingStatus) return;
    if ((folder.status || null) === (nextStatus || null)) {
      setStatusSheetFolder(null);
      return;
    }
    setSavingStatus(true);
    try {
      const res = await api.patch(`/api/archive/folders/${folder.id}/status`, {
        status: nextStatus || null,
      });
      const updated = res?.data?.folder || { ...folder, status: nextStatus || null };
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setFolders((prev) => prev.map((f) => (f.id === folder.id ? { ...f, status: updated.status } : f)));
      if (currentFolder && currentFolder.id === folder.id) {
        setCurrentFolder((prev) => (prev ? { ...prev, status: updated.status } : prev));
      }
      setStatusSheetFolder(null);
      Toast.show({
        type: 'success',
        text1: updated.status
          ? t('drive.folderStatuses.updatedToast', { status: t(`drive.folderStatuses.${updated.status}`) })
          : t('drive.folderStatuses.clearedToast'),
      });
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setSavingStatus(false);
    }
  };

  const handleConfirmNameDialog = async () => {
    const clean = nameInput.trim();
    if (!clean || !nameDialog) return;

    setSavingName(true);
    try {
      if (nameDialog.mode === 'newFolder') {
        await api.post('/api/archive/folders', {
          name: clean,
          parentId: currentFolderId || null,
          accessMode: accessModeInput,
          status: statusInput,
        });
        Toast.show({ type: 'success', text1: t('common.saved'), text2: t('drive.modals.folderCreated') });
      } else if (nameDialog.mode === 'renameFolder') {
        await api.put(`/api/archive/folders/${nameDialog.target.id}`, {
          name: clean,
          accessMode: accessModeInput,
          status: statusInput,
        });
        Toast.show({ type: 'success', text1: t('common.saved'), text2: t('drive.modals.folderSaved') });
      } else if (nameDialog.mode === 'renameDoc') {
        await api.put(`/api/archive/documents/${nameDialog.target.id}`, { name: clean });
        Toast.show({ type: 'success', text1: t('common.saved'), text2: t('drive.modals.docRenamed') });
      }
      setNameDialog(null);
      loadFolder(currentFolderId, true);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    } finally {
      setSavingName(false);
    }
  };

  const handleDeleteFolder = (folder) => {
    Alert.alert(
      t('drive.modals.deleteFolderTitle'),
      t('drive.modals.deleteFolderBody', { name: folder.name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('drive.actions.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/archive/folders/${folder.id}`);
              Toast.show({ type: 'success', text1: t('drive.modals.deletedToast') });
              loadFolder(currentFolderId, true);
            } catch (err) {
              Alert.alert(t('common.error'), err.response?.data?.error || err.message);
            }
          },
        },
      ]
    );
  };

  const handleDeleteDoc = (doc) => {
    Alert.alert(
      t('drive.modals.deleteDocTitle'),
      t('drive.modals.deleteDocBody', { name: doc.name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('drive.actions.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/archive/documents/${doc.id}`);
              Toast.show({ type: 'success', text1: t('drive.modals.deletedToast') });
              if (searchResults !== null) {
                setSearchResults((prev) => (prev ? prev.filter((d) => d.id !== doc.id) : prev));
              }
              loadFolder(currentFolderId, true);
            } catch (err) {
              Alert.alert(t('common.error'), err.response?.data?.error || err.message);
            }
          },
        },
      ]
    );
  };

  const handleDownloadDoc = async (doc) => {
    try {
      await downloadAndShareArchiveDoc(doc);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message);
    }
  };

  const getFolderPerms = useCallback(
    (folder) => folder?.effectivePermissions || effectivePerms || {},
    [effectivePerms]
  );
  const getDocPerms = useCallback(
    (doc) => {
      if (searchResults !== null) {
        const isOwner = doc?.uploaded_by === (user?.id || user?.userId);
        return {
          canEdit: isAdmin || isOwner,
          canDelete: isAdmin || isOwner,
          canManage: isAdmin,
        };
      }
      return effectivePerms || {};
    },
    [searchResults, user, isAdmin, effectivePerms]
  );

  const canCopyItems = useMemo(
    () =>
      Boolean(
        isAdmin ||
          isManager ||
          globalPerms.includes('CAN_UPLOAD_ARCHIVE') ||
          globalPerms.includes('CAN_UPLOAD_LARGE_ARCHIVE') ||
          effectivePerms?.canUpload ||
          archiveProfile?.rootPermissions?.canUpload ||
          folders.some((f) => f.effectivePermissions?.canUpload)
      ),
    [isAdmin, isManager, globalPerms, effectivePerms, archiveProfile, folders]
  );

  const canMoveFolder = useCallback(
    (folder) => {
      if (!folder) return false;
      if (isAdmin) return true;
      if (folder.is_system_folder) return false;
      const fp = getFolderPerms(folder);
      return Boolean(fp.canEdit || fp.canManage);
    },
    [isAdmin, getFolderPerms]
  );

  const canMoveDoc = useCallback(
    (doc) => {
      if (!doc) return false;
      if (isAdmin) return true;
      const dp = getDocPerms(doc);
      return Boolean(dp.canEdit || dp.canManage);
    },
    [isAdmin, getDocPerms]
  );

  const canDeleteFolder = useCallback(
    (folder) => Boolean(folder && getFolderPerms(folder).canDelete && !folder.is_system_folder),
    [getFolderPerms]
  );
  const canDeleteDoc = useCallback(
    (doc) => Boolean(doc && getDocPerms(doc).canDelete),
    [getDocPerms]
  );

  const canSelectFolder = useCallback(
    (folder) => Boolean(folder && (canCopyItems || canMoveFolder(folder) || canDeleteFolder(folder))),
    [canCopyItems, canMoveFolder, canDeleteFolder]
  );
  const canSelectDoc = useCallback(
    (doc) => Boolean(doc && (canCopyItems || canMoveDoc(doc) || canDeleteDoc(doc))),
    [canCopyItems, canMoveDoc, canDeleteDoc]
  );

  const allowRootForTransfer = useCallback(
    (hasFolders) => {
      if (isAdmin) return true;
      if (hasFolders) return Boolean(archiveProfile?.rootPermissions?.canManage);
      return Boolean(archiveProfile?.rootPermissions?.canUpload);
    },
    [isAdmin, archiveProfile]
  );

  const isSearching = searchResults !== null;
  const selectableFolders = useMemo(
    () => (isSearching ? [] : folders.filter(canSelectFolder)),
    [isSearching, folders, canSelectFolder]
  );
  const selectableDocs = useMemo(
    () => activeDocs.filter(canSelectDoc),
    [activeDocs, canSelectDoc]
  );

  const totalSelectableCount = selectableFolders.length + selectableDocs.length;
  const selectedFoldersCount = selectedFolderIds.size;
  const selectedDocsCount = selectedDocIds.size;
  const totalSelectedCount = selectedFoldersCount + selectedDocsCount;
  const allSelectableSelected =
    totalSelectableCount > 0 && totalSelectedCount === totalSelectableCount;

  const selectedFolderObjects = useMemo(
    () => folders.filter((f) => selectedFolderIds.has(f.id)),
    [folders, selectedFolderIds]
  );
  const selectedDocObjects = useMemo(
    () => activeDocs.filter((d) => selectedDocIds.has(d.id)),
    [activeDocs, selectedDocIds]
  );

  const canMoveSelected = useMemo(() => {
    if (totalSelectedCount === 0) return false;
    return (
      selectedFolderObjects.every(canMoveFolder) &&
      selectedDocObjects.every(canMoveDoc)
    );
  }, [totalSelectedCount, selectedFolderObjects, selectedDocObjects, canMoveFolder, canMoveDoc]);

  const canDeleteSelected = useMemo(() => {
    if (totalSelectedCount === 0) return false;
    return (
      selectedFolderObjects.some(canDeleteFolder) ||
      selectedDocObjects.some(canDeleteDoc)
    );
  }, [totalSelectedCount, selectedFolderObjects, selectedDocObjects, canDeleteFolder, canDeleteDoc]);

  const openTransferModal = useCallback(
    ({ mode = 'move', folders: folderItems = [], documents: docItems = [], canMove = true }) => {
      if (folderItems.length === 0 && docItems.length === 0) return;
      setTransferState({
        mode: mode === 'copy' || !canMove ? 'copy' : 'move',
        folders: folderItems,
        documents: docItems,
        canMove: Boolean(canMove),
      });
    },
    []
  );

  const toggleFolderSelection = (folder) => {
    if (!canSelectFolder(folder)) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      Toast.show({ type: 'info', text1: t('drive.selection.cannotSelectHint') });
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    setSelectedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(folder.id)) next.delete(folder.id);
      else next.add(folder.id);
      return next;
    });
  };

  const toggleDocSelection = (doc) => {
    if (!canSelectDoc(doc)) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      Toast.show({ type: 'info', text1: t('drive.selection.cannotSelectHint') });
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    setSelectedDocIds((prev) => {
      const next = new Set(prev);
      if (next.has(doc.id)) next.delete(doc.id);
      else next.add(doc.id);
      return next;
    });
  };

  const enterSelectionWithFolder = (folder) => {
    if (!canSelectFolder(folder)) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setSelectionMode(true);
    setSelectedFolderIds(new Set([folder.id]));
    setSelectedDocIds(new Set());
  };

  const enterSelectionWithDoc = (doc) => {
    if (!canSelectDoc(doc)) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setSelectionMode(true);
    setSelectedFolderIds(new Set());
    setSelectedDocIds(new Set([doc.id]));
  };

  const handleToggleSelectAll = () => {
    Haptics.selectionAsync().catch(() => {});
    if (allSelectableSelected) {
      setSelectedFolderIds(new Set());
      setSelectedDocIds(new Set());
    } else {
      setSelectedFolderIds(new Set(selectableFolders.map((f) => f.id)));
      setSelectedDocIds(new Set(selectableDocs.map((d) => d.id)));
    }
  };

  const handleBulkDelete = () => {
    const deletableSelectedDocIds = selectedDocObjects.filter(canDeleteDoc).map((d) => d.id);
    const deletableSelectedFolderIds = selectedFolderObjects.filter(canDeleteFolder).map((f) => f.id);
    const delFoldersCount = deletableSelectedFolderIds.length;
    const delDocsCount = deletableSelectedDocIds.length;
    if (delFoldersCount + delDocsCount === 0 || bulkDeleting) return;

    let bodyText;
    if (delFoldersCount > 0 && delDocsCount > 0) {
      bodyText = t('drive.selection.confirmMixedBody', {
        folders: delFoldersCount,
        docs: delDocsCount,
      });
    } else if (delFoldersCount > 0) {
      bodyText = t('drive.selection.confirmFoldersBody', { count: delFoldersCount });
    } else {
      bodyText = t('drive.selection.confirmDocsBody', { count: delDocsCount });
    }

    Alert.alert(t('drive.selection.confirmTitle'), bodyText, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('drive.actions.delete'),
        style: 'destructive',
        onPress: async () => {
          const docIds = deletableSelectedDocIds;
          const folderIds = deletableSelectedFolderIds;
          const total = docIds.length + folderIds.length;

          setBulkDeleting(true);
          setBulkProgress({ done: 0, total });

          let done = 0;
          const succeededDocIds = [];
          const failures = [];

          // 1. Delete documents in batches of 4
          for (let i = 0; i < docIds.length; i += 4) {
            const batch = docIds.slice(i, i + 4);
            await Promise.all(
              batch.map(async (id) => {
                try {
                  await api.delete(`/api/archive/documents/${id}`);
                  succeededDocIds.push(id);
                } catch (err) {
                  failures.push(err.response?.data?.error || err.message);
                } finally {
                  done += 1;
                  setBulkProgress({ done, total });
                }
              })
            );
          }

          // 2. Delete folders in batches of 2
          let okFolderCount = 0;
          for (let i = 0; i < folderIds.length; i += 2) {
            const batch = folderIds.slice(i, i + 2);
            await Promise.all(
              batch.map(async (id) => {
                try {
                  await api.delete(`/api/archive/folders/${id}`);
                  okFolderCount += 1;
                } catch (err) {
                  failures.push(err.response?.data?.error || err.message);
                } finally {
                  done += 1;
                  setBulkProgress({ done, total });
                }
              })
            );
          }

          const okCount = succeededDocIds.length + okFolderCount;
          if (searchResults !== null && succeededDocIds.length > 0) {
            const removedSet = new Set(succeededDocIds);
            setSearchResults((prev) =>
              prev ? prev.filter((d) => !removedSet.has(d.id)) : prev
            );
          }

          exitSelectionMode();
          setBulkDeleting(false);
          await loadFolder(currentFolderId, true);

          if (failures.length === 0) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            Toast.show({
              type: 'success',
              text1: t('drive.selection.deletedAllToast', { count: okCount }),
            });
          } else {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
            Alert.alert(
              t('drive.selection.partialDeleteTitle'),
              t('drive.selection.partialDeleteBody', {
                ok: okCount,
                fail: failures.length,
                reason: failures[0],
              })
            );
          }
        },
      },
    ]);
  };

  if (loading && !archiveProfile) {
    return (
      <ScreenContainer>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </ScreenContainer>
    );
  }

  const canManageCurrentFolder = Boolean(currentFolder && (effectivePerms?.canManage || isAdmin));
  const canChangeCurrentFolderStatus = Boolean(
    currentFolder && (isAdmin || effectivePerms?.canEdit || effectivePerms?.canManage)
  );
  const currentFolderStatusOpt = currentFolder?.status ? FOLDER_STATUS_MAP[currentFolder.status] : null;
  const hasAnyFolderStatus = folders.some((f) => Boolean(f.status && FOLDER_STATUS_MAP[f.status]));
  const displayedFolders =
    folderStatusFilter === 'all'
      ? folders
      : folders.filter((f) => f.status === folderStatusFilter);

  let selectionSummaryText = t('drive.selection.count', { count: totalSelectedCount });
  if (selectedFoldersCount > 0 && selectedDocsCount > 0) {
    selectionSummaryText = t('drive.selection.summaryBoth', {
      folders: selectedFoldersCount,
      docs: selectedDocsCount,
    });
  } else if (selectedFoldersCount > 0) {
    selectionSummaryText = t('drive.selection.summaryFoldersOnly', {
      folders: selectedFoldersCount,
    });
  } else if (selectedDocsCount > 0) {
    selectionSummaryText = t('drive.selection.summaryDocsOnly', { docs: selectedDocsCount });
  }

  return (
    <ScreenContainer scrollable={false}>
      {/* Inline Unverified Banner (permite vizualizarea folderelor cu permisiune explicită, ca pe web) */}
      {archiveProfile && !isVerified && (
        <View style={styles.unverifiedBanner}>
          <Ionicons name="alert-circle-outline" size={18} color="#d97706" />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.unverifiedBannerText}>{t('drive.unverifiedBanner')}</Text>
            <TouchableOpacity
              style={styles.unverifiedBannerBtn}
              onPress={() => navigation.navigate('HomeTabs', { screen: 'StudentVerification' })}
            >
              <Text style={styles.unverifiedBannerBtnText}>{t('drive.verifyBtn')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
      {/* Search / Selection Top Toolbar */}
      {selectionMode ? (
        <View style={[styles.selectionToolbar, { paddingHorizontal: layout.horizontalPadding }]}>
          <TouchableOpacity
            style={styles.selectionCloseBtn}
            onPress={exitSelectionMode}
            disabled={bulkDeleting}
            hitSlop={8}
          >
            <Ionicons name="close" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.selectionCountTitle} numberOfLines={1}>
            {t('drive.selection.count', { count: totalSelectedCount })}
          </Text>
          <TouchableOpacity
            style={[
              styles.selectionToggleAllBtn,
              layout.isCompactScreen && styles.selectionToggleAllBtnCompact,
            ]}
            onPress={handleToggleSelectAll}
            disabled={bulkDeleting || totalSelectableCount === 0}
          >
            <Ionicons
              name={allSelectableSelected ? 'square-outline' : 'checkmark-done-outline'}
              size={16}
              color={colors.primary}
            />
            <Text style={styles.selectionToggleAllText} numberOfLines={1}>
              {allSelectableSelected ? t('drive.selection.deselectAll') : t('drive.selection.selectAll')}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={[styles.toolbar, { paddingHorizontal: layout.horizontalPadding }]}>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={t('drive.searchPlaceholder')}
              placeholderTextColor={colors.textSecondary}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => {
                  setSearchQuery('');
                  setSearchResults(null);
                }}
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={[
              styles.toolIconBtn,
              sortBy !== 'newest' && {
                borderColor: colors.primary,
                backgroundColor: colors.primary + (isDark ? '22' : '14'),
              },
            ]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setSortModalVisible(true);
            }}
          >
            {syncingExif ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons
                name="swap-vertical-outline"
                size={20}
                color={sortBy !== 'newest' ? colors.primary : colors.textPrimary}
              />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolIconBtn}
            onPress={() => setViewMode((m) => (m === 'list' ? 'grid' : 'list'))}
          >
            <Ionicons
              name={viewMode === 'list' ? 'grid-outline' : 'list-outline'}
              size={20}
              color={colors.textPrimary}
            />
          </TouchableOpacity>

          {isManager && (
            <TouchableOpacity
              style={styles.toolIconBtn}
              onPress={() => Linking.openURL('https://drive.osace.ro').catch(() => {})}
            >
              <Ionicons name="open-outline" size={20} color={colors.primary} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Breadcrumbs (hidden during selection mode for vertical room on small screens) */}
      {!isSearching && !selectionMode && (
        <View style={[styles.breadcrumbBar, { paddingHorizontal: layout.horizontalPadding }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.breadcrumbScroll}>
            <TouchableOpacity
              style={[styles.crumbBtn, currentFolderId === null && styles.crumbBtnActive]}
              onPress={() => setCurrentFolderId(null)}
            >
              <Ionicons
                name="home-outline"
                size={14}
                color={currentFolderId === null ? colors.primary : colors.textSecondary}
              />
              <Text style={[styles.crumbText, currentFolderId === null && styles.crumbTextActive]}>
                {t('drive.rootName')}
              </Text>
            </TouchableOpacity>

            {breadcrumbs.map((b, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <React.Fragment key={b.id}>
                  <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} />
                  <TouchableOpacity
                    style={[styles.crumbBtn, isLast && styles.crumbBtnActive]}
                    onPress={() => !isLast && setCurrentFolderId(b.id)}
                  >
                    <Text style={[styles.crumbText, isLast && styles.crumbTextActive]} numberOfLines={1}>
                      {b.name}
                    </Text>
                  </TouchableOpacity>
                </React.Fragment>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Action Buttons (Upload / New Folder / Folder Status / Settings & Permissions / Select) */}
      {!selectionMode &&
        ((!isSearching && (canUploadHere || canCreateFolderHere || canManageCurrentFolder || canChangeCurrentFolderStatus)) ||
          totalSelectableCount > 0) && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.actionsBar, { paddingHorizontal: layout.horizontalPadding }]}
            style={{ flexGrow: 0 }}
          >
            {!isSearching && canUploadHere && (
              <TouchableOpacity
                style={styles.primaryActionBtn}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setUploadVisible(true);
                }}
              >
                <Ionicons name="cloud-upload-outline" size={17} color="#fff" />
                <Text style={styles.primaryActionText}>{t('drive.actions.upload')}</Text>
              </TouchableOpacity>
            )}
            {!isSearching && canCreateFolderHere && (
              <TouchableOpacity style={styles.secondaryActionBtn} onPress={openNewFolderDialog}>
                <Ionicons name="folder-outline" size={17} color={colors.primary} />
                <Text style={styles.secondaryActionText}>{t('drive.actions.newFolder')}</Text>
              </TouchableOpacity>
            )}
            {!isSearching && canChangeCurrentFolderStatus && (
              <TouchableOpacity
                style={[
                  styles.secondaryActionBtn,
                  currentFolderStatusOpt && {
                    borderColor: currentFolderStatusOpt.color + '80',
                    backgroundColor: currentFolderStatusOpt.color + '18',
                  },
                ]}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setStatusSheetFolder(currentFolder);
                }}
              >
                <View
                  style={[
                    styles.statusDotSmall,
                    { backgroundColor: currentFolderStatusOpt ? currentFolderStatusOpt.color : colors.textSecondary },
                  ]}
                />
                <Text
                  style={[
                    styles.secondaryActionText,
                    currentFolderStatusOpt && { color: currentFolderStatusOpt.color },
                  ]}
                >
                  {currentFolderStatusOpt
                    ? t(`drive.folderStatuses.${currentFolderStatusOpt.key}`)
                    : t('drive.actions.folderStatus')}
                </Text>
              </TouchableOpacity>
            )}
            {!isSearching && canChangeCurrentFolderStatus && (currentFolder?.category !== 'financial' || isAdmin) && (
              <TouchableOpacity
                style={styles.secondaryActionBtn}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setDropzoneFolder(currentFolder);
                }}
              >
                <Ionicons name="cloud-download-outline" size={17} color={colors.primary} />
                <Text style={styles.secondaryActionText}>Dropzone</Text>
              </TouchableOpacity>
            )}
            {totalSelectableCount > 0 && (
              <TouchableOpacity
                style={styles.secondaryActionBtn}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setSelectionMode(true);
                }}
              >
                <Ionicons name="checkbox-outline" size={17} color={colors.primary} />
                <Text style={styles.secondaryActionText}>{t('drive.actions.select')}</Text>
              </TouchableOpacity>
            )}
            {!isSearching && canManageCurrentFolder && (
              <>
                <TouchableOpacity
                  style={styles.secondaryActionBtn}
                  onPress={() => setPermissionsFolder(currentFolder)}
                >
                  <Ionicons name="people-outline" size={17} color={colors.primary} />
                  <Text style={styles.secondaryActionText}>{t('drive.actions.permissions')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.secondaryActionBtn}
                  onPress={() => openEditFolderDialog(currentFolder)}
                >
                  <Ionicons name="settings-outline" size={17} color={colors.primary} />
                  <Text style={styles.secondaryActionText}>{t('drive.actions.folderSettings')}</Text>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        )}

      <FlatList
        key={viewMode === 'grid' ? `grid-${layout.numColumns}` : 'list'}
        data={activeDocs}
        keyExtractor={(doc) => String(doc.id)}
        numColumns={viewMode === 'grid' ? layout.numColumns : 1}
        columnWrapperStyle={
          viewMode === 'grid' ? { gap: layout.gridGap, marginBottom: layout.gridGap } : undefined
        }
        ItemSeparatorComponent={viewMode === 'list' ? ListItemSeparator : null}
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingHorizontal: layout.horizontalPadding,
            paddingBottom: selectionMode ? 24 : Math.max(insets.bottom + 20, 34),
          },
        ]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={viewMode === 'grid' ? layout.numColumns * 6 : 12}
        maxToRenderPerBatch={viewMode === 'grid' ? layout.numColumns * 5 : 10}
        windowSize={7}
        updateCellsBatchingPeriod={40}
        removeClippedSubviews={Platform.OS === 'android'}
        viewabilityConfig={viewabilityConfigRef.current}
        onViewableItemsChanged={onViewableItemsChangedRef.current}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            enabled={!selectionMode && !bulkDeleting}
          />
        }
        ListHeaderComponent={
          <View>
            {(loading || searching) && (
              <ActivityIndicator color={colors.primary} style={{ marginVertical: 14 }} />
            )}

            {/* Folders Section */}
            {!isSearching && folders.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  {t('drive.foldersSection', { count: displayedFolders.length })}
                </Text>

                {hasAnyFolderStatus && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.statusFilterRow}
                    style={{ marginBottom: 10, flexGrow: 0 }}
                  >
                    <TouchableOpacity
                      style={[
                        styles.statusFilterChip,
                        folderStatusFilter === 'all' && styles.statusFilterChipActive,
                      ]}
                      onPress={() => setFolderStatusFilter('all')}
                    >
                      <Text
                        style={[
                          styles.statusFilterChipText,
                          folderStatusFilter === 'all' && { color: colors.primary },
                        ]}
                      >
                        {t('drive.folderStatuses.all')}
                      </Text>
                    </TouchableOpacity>
                    {FOLDER_STATUS_OPTIONS.map((opt) => {
                      const active = folderStatusFilter === opt.key;
                      return (
                        <TouchableOpacity
                          key={opt.key}
                          style={[
                            styles.statusFilterChip,
                            active && {
                              borderColor: opt.color,
                              backgroundColor: opt.color + '1c',
                            },
                          ]}
                          onPress={() => setFolderStatusFilter(active ? 'all' : opt.key)}
                        >
                          <View style={[styles.statusDotSmall, { backgroundColor: opt.color }]} />
                          <Text
                            style={[
                              styles.statusFilterChipText,
                              active && { color: opt.color },
                            ]}
                          >
                            {t(`drive.folderStatuses.${opt.key}`)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                )}

                <View style={viewMode === 'grid' ? [styles.gridWrap, { gap: layout.gridGap }] : styles.listWrap}>
                  {displayedFolders.map((folder) => {
                    const modeKey = folder.effective_access_mode || folder.access_mode || 'verified_members';
                    const modeColor =
                      modeKey === 'restricted'
                        ? '#ef4444'
                        : modeKey === 'managers_only'
                          ? '#f59e0b'
                          : '#2563eb';
                    const fStatusOpt = folder.status ? FOLDER_STATUS_MAP[folder.status] : null;
                    const fPerms = getFolderPerms(folder);
                    const hasMenu = Boolean(
                      canCopyItems || canMoveFolder(folder) || fPerms.canEdit || fPerms.canDelete || fPerms.canManage
                    );
                    const selectable = canSelectFolder(folder);
                    const isSelected = selectedFolderIds.has(folder.id);

                    if (viewMode === 'grid') {
                      return (
                        <TouchableOpacity
                          key={folder.id}
                          style={[
                            styles.gridFolderCard,
                            { width: layout.gridCardWidth },
                            fStatusOpt && {
                              borderLeftWidth: 4.5,
                              borderLeftColor: fStatusOpt.color,
                              borderColor: fStatusOpt.color + '55',
                              backgroundColor: isDark ? fStatusOpt.color + '16' : fStatusOpt.color + '0e',
                            },
                            selectionMode && isSelected && styles.itemSelectedCard,
                            selectionMode && !selectable && styles.itemDisabledCard,
                          ]}
                          onPress={() => {
                            if (selectionMode) {
                              toggleFolderSelection(folder);
                              return;
                            }
                            Haptics.selectionAsync().catch(() => {});
                            setCurrentFolderId(folder.id);
                          }}
                          onLongPress={() => {
                            if (!selectionMode) enterSelectionWithFolder(folder);
                          }}
                          delayLongPress={260}
                          activeOpacity={0.82}
                        >
                          <View style={styles.gridFolderTop}>
                            <View
                              style={[
                                styles.folderIconBox,
                                { backgroundColor: (fStatusOpt ? fStatusOpt.color : modeColor) + '22' },
                              ]}
                            >
                              <Ionicons
                                name="folder"
                                size={24}
                                color={fStatusOpt ? fStatusOpt.color : modeColor}
                              />
                            </View>
                            {selectionMode ? (
                              <View
                                style={[
                                  styles.selectCircle,
                                  isSelected && styles.selectCircleActive,
                                  !selectable && styles.selectCircleDisabled,
                                ]}
                              >
                                {isSelected ? (
                                  <Ionicons name="checkmark" size={14} color="#fff" />
                                ) : !selectable ? (
                                  <Ionicons name="lock-closed" size={11} color={colors.textSecondary} />
                                ) : null}
                              </View>
                            ) : (
                              hasMenu && (
                                <TouchableOpacity
                                  onPress={() => setActionSheetItem({ type: 'folder', item: folder })}
                                  hitSlop={10}
                                >
                                  <Ionicons name="ellipsis-vertical" size={18} color={colors.textSecondary} />
                                </TouchableOpacity>
                              )
                            )}
                          </View>
                          <Text style={styles.gridFolderName} numberOfLines={2}>
                            {folder.name}
                          </Text>
                          {fStatusOpt && (
                            <View
                              style={[
                                styles.statusBadgePill,
                                {
                                  backgroundColor: fStatusOpt.color + '1c',
                                  borderColor: fStatusOpt.color + '55',
                                },
                              ]}
                            >
                              <View style={[styles.statusDotSmall, { backgroundColor: fStatusOpt.color }]} />
                              <Text
                                style={[styles.statusBadgeText, { color: fStatusOpt.color }]}
                                numberOfLines={1}
                              >
                                {t(`drive.folderStatuses.${fStatusOpt.key}`)}
                              </Text>
                            </View>
                          )}
                          <Text style={styles.gridFolderMeta} numberOfLines={1}>
                            {t('drive.folderMetaCount', {
                              folders: folder.subfolders_count || 0,
                              docs: folder.documents_count || 0,
                            })}
                          </Text>
                        </TouchableOpacity>
                      );
                    }

                    return (
                      <TouchableOpacity
                        key={folder.id}
                        style={[
                          styles.listRow,
                          fStatusOpt && {
                            borderLeftWidth: 4.5,
                            borderLeftColor: fStatusOpt.color,
                            borderColor: fStatusOpt.color + '55',
                            backgroundColor: isDark ? fStatusOpt.color + '16' : fStatusOpt.color + '0e',
                          },
                          selectionMode && isSelected && styles.itemSelectedCard,
                          selectionMode && !selectable && styles.itemDisabledCard,
                        ]}
                        onPress={() => {
                          if (selectionMode) {
                            toggleFolderSelection(folder);
                            return;
                          }
                          Haptics.selectionAsync().catch(() => {});
                          setCurrentFolderId(folder.id);
                        }}
                        onLongPress={() => {
                          if (!selectionMode) enterSelectionWithFolder(folder);
                        }}
                        delayLongPress={260}
                        activeOpacity={0.8}
                      >
                        {selectionMode && (
                          <View
                            style={[
                              styles.selectCircle,
                              isSelected && styles.selectCircleActive,
                              !selectable && styles.selectCircleDisabled,
                            ]}
                          >
                            {isSelected ? (
                              <Ionicons name="checkmark" size={14} color="#fff" />
                            ) : !selectable ? (
                              <Ionicons name="lock-closed" size={11} color={colors.textSecondary} />
                            ) : null}
                          </View>
                        )}
                        <View
                          style={[
                            styles.folderIconBox,
                            { backgroundColor: (fStatusOpt ? fStatusOpt.color : modeColor) + '22' },
                          ]}
                        >
                          <Ionicons
                            name="folder"
                            size={22}
                            color={fStatusOpt ? fStatusOpt.color : modeColor}
                          />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <View style={styles.rowTitleStatusWrap}>
                            <Text style={[styles.rowTitle, { flexShrink: 1 }]} numberOfLines={1}>
                              {folder.name}
                            </Text>
                            {fStatusOpt && (
                              <View
                                style={[
                                  styles.statusBadgePill,
                                  {
                                    backgroundColor: fStatusOpt.color + '1c',
                                    borderColor: fStatusOpt.color + '55',
                                  },
                                ]}
                              >
                                <View style={[styles.statusDotSmall, { backgroundColor: fStatusOpt.color }]} />
                                <Text
                                  style={[styles.statusBadgeText, { color: fStatusOpt.color }]}
                                  numberOfLines={1}
                                >
                                  {t(`drive.folderStatuses.${fStatusOpt.key}`)}
                                </Text>
                              </View>
                            )}
                          </View>
                          <Text style={styles.rowSub} numberOfLines={1}>
                            {t('drive.folderMetaCount', {
                              folders: folder.subfolders_count || 0,
                              docs: folder.documents_count || 0,
                            })}{' '}
                            • {t(`drive.accessModes.${modeKey}`)}
                          </Text>
                        </View>
                        {!selectionMode && hasMenu && (
                          <TouchableOpacity
                            onPress={() => setActionSheetItem({ type: 'folder', item: folder })}
                            style={styles.moreBtn}
                            hitSlop={10}
                          >
                            <Ionicons name="ellipsis-vertical" size={18} color={colors.textSecondary} />
                          </TouchableOpacity>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {activeDocs.length > 0 && (
              <Text style={styles.sectionTitle}>
                {isSearching
                  ? t('drive.searchResultsTitle', { count: activeDocs.length })
                  : t('drive.documentsSection', { count: activeDocs.length })}
              </Text>
            )}
          </View>
        }
        renderItem={({ item: doc }) => {
          const meta = getFileMeta(doc);
          const thumbUrl = thumbMap[doc.id];
          const dateStr = doc.created_at
            ? format(new Date(String(doc.created_at).replace(' ', 'T')), 'dd MMM yyyy', { locale: dateLocale })
            : '';
          const selectable = canSelectDoc(doc);
          const isSelected = selectedDocIds.has(doc.id);

          if (viewMode === 'grid') {
            return (
              <TouchableOpacity
                style={[
                  styles.gridDocCard,
                  { width: layout.gridCardWidth },
                  selectionMode && isSelected && styles.itemSelectedGridCard,
                  selectionMode && !selectable && styles.itemDisabledCard,
                ]}
                onPress={() => {
                  if (selectionMode) {
                    toggleDocSelection(doc);
                    return;
                  }
                  setPreviewDoc(doc);
                }}
                onLongPress={() => {
                  if (!selectionMode) enterSelectionWithDoc(doc);
                }}
                delayLongPress={260}
                activeOpacity={0.84}
              >
                <View style={[styles.gridThumbWrap, { height: layout.gridThumbHeight }]}>
                  {thumbUrl ? (
                    <Image source={{ uri: thumbUrl }} style={styles.gridThumbImg} resizeMode="cover" />
                  ) : (
                    <View style={[styles.gridThumbFallback, { backgroundColor: meta.color + '16' }]}>
                      <Ionicons name={meta.icon} size={32} color={meta.color} />
                    </View>
                  )}
                  {selectionMode && isSelected && <View style={styles.gridSelectedTint} />}
                  {selectionMode ? (
                    <View
                      style={[
                        styles.gridSelectBadge,
                        isSelected && styles.gridSelectBadgeActive,
                        !selectable && styles.gridSelectBadgeDisabled,
                      ]}
                    >
                      {isSelected ? (
                        <Ionicons name="checkmark" size={14} color="#fff" />
                      ) : !selectable ? (
                        <Ionicons name="lock-closed" size={11} color="#fff" />
                      ) : null}
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={styles.gridMorePill}
                      onPress={() => setActionSheetItem({ type: 'doc', item: doc })}
                      hitSlop={8}
                    >
                      <Ionicons name="ellipsis-vertical" size={15} color="#fff" />
                    </TouchableOpacity>
                  )}
                </View>
                <View style={styles.gridDocBody}>
                  <Text style={styles.gridDocTitle} numberOfLines={2}>
                    {doc.name}
                  </Text>
                  <Text style={styles.gridDocMeta} numberOfLines={1}>
                    {formatBytes(doc.size_bytes)} {dateStr ? `• ${dateStr}` : ''}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          }

          return (
            <TouchableOpacity
              style={[
                styles.listRow,
                selectionMode && isSelected && styles.itemSelectedCard,
                selectionMode && !selectable && styles.itemDisabledCard,
              ]}
              onPress={() => {
                if (selectionMode) {
                  toggleDocSelection(doc);
                  return;
                }
                setPreviewDoc(doc);
              }}
              onLongPress={() => {
                if (!selectionMode) enterSelectionWithDoc(doc);
              }}
              delayLongPress={260}
              activeOpacity={0.8}
            >
              {selectionMode && (
                <View
                  style={[
                    styles.selectCircle,
                    isSelected && styles.selectCircleActive,
                    !selectable && styles.selectCircleDisabled,
                  ]}
                >
                  {isSelected ? (
                    <Ionicons name="checkmark" size={14} color="#fff" />
                  ) : !selectable ? (
                    <Ionicons name="lock-closed" size={11} color={colors.textSecondary} />
                  ) : null}
                </View>
              )}
              {thumbUrl ? (
                <Image source={{ uri: thumbUrl }} style={styles.listThumb} />
              ) : (
                <View style={[styles.folderIconBox, { backgroundColor: meta.color + '18' }]}>
                  <Ionicons name={meta.icon} size={22} color={meta.color} />
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {doc.name}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {formatBytes(doc.size_bytes)}
                  {isSearching && doc.folder_name ? ` • ${doc.folder_name}` : ''}
                  {dateStr ? ` • ${dateStr}` : ''}
                </Text>
              </View>
              {!selectionMode && (
                <TouchableOpacity
                  onPress={() => setActionSheetItem({ type: 'doc', item: doc })}
                  style={styles.moreBtn}
                  hitSlop={10}
                >
                  <Ionicons name="ellipsis-vertical" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              )}
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          !loading &&
          !searching &&
          (isSearching ? activeDocs.length === 0 : folders.length === 0 && activeDocs.length === 0) ? (
            <EmptyState
              icon={isSearching ? 'search-outline' : 'folder-open-outline'}
              title={isSearching ? t('drive.emptySearchTitle') : t('drive.emptyFolderTitle')}
              subtitle={isSearching ? t('drive.emptySearchSub') : t('drive.emptyFolderSub')}
            />
          ) : null
        }
      />

      {/* Sticky Bulk Selection Bottom Action Bar (SafeArea-aware for iOS & Android) */}
      {selectionMode && (
        <View
          style={[
            styles.selectionBottomBar,
            {
              paddingHorizontal: layout.horizontalPadding,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          <Text style={styles.selectionSummaryText} numberOfLines={1} ellipsizeMode="tail">
            {selectionSummaryText}
          </Text>
          <View style={styles.selectionActionRow}>
            {canCopyItems && (
              <TouchableOpacity
                style={[
                  styles.bulkTransferBtn,
                  (totalSelectedCount === 0 || bulkDeleting) && { opacity: 0.45 },
                ]}
                disabled={totalSelectedCount === 0 || bulkDeleting}
                onPress={() =>
                  openTransferModal({
                    mode: 'copy',
                    folders: selectedFolderObjects,
                    documents: selectedDocObjects,
                    canMove: canMoveSelected,
                  })
                }
              >
                <Ionicons name="copy-outline" size={16} color={colors.primary} />
                <Text style={styles.bulkTransferBtnText} numberOfLines={1}>
                  {t('drive.actions.copy')}
                </Text>
              </TouchableOpacity>
            )}

            {canMoveSelected && (
              <TouchableOpacity
                style={[
                  styles.bulkTransferBtn,
                  (totalSelectedCount === 0 || bulkDeleting) && { opacity: 0.45 },
                ]}
                disabled={totalSelectedCount === 0 || bulkDeleting}
                onPress={() =>
                  openTransferModal({
                    mode: 'move',
                    folders: selectedFolderObjects,
                    documents: selectedDocObjects,
                    canMove: true,
                  })
                }
              >
                <Ionicons name="return-up-forward-outline" size={16} color={colors.primary} />
                <Text style={styles.bulkTransferBtnText} numberOfLines={1}>
                  {t('drive.actions.move')}
                </Text>
              </TouchableOpacity>
            )}

            {canDeleteSelected && (
              <TouchableOpacity
                style={[
                  styles.bulkDeleteBtn,
                  layout.isCompactScreen && styles.bulkDeleteBtnCompact,
                  (totalSelectedCount === 0 || bulkDeleting) && { opacity: 0.45 },
                ]}
                disabled={totalSelectedCount === 0 || bulkDeleting}
                onPress={handleBulkDelete}
              >
                {bulkDeleting ? (
                  <>
                    <ActivityIndicator size="small" color="#fff" />
                    <Text style={styles.bulkDeleteBtnText} numberOfLines={1}>
                      {t('drive.selection.deletingProgress', bulkProgress)}
                    </Text>
                  </>
                ) : (
                  <>
                    <Ionicons name="trash-outline" size={16} color="#fff" />
                    <Text style={styles.bulkDeleteBtnText} numberOfLines={1}>
                      {t('drive.actions.delete')}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* Preview Modal */}
      <DrivePreviewModal
        visible={!!previewDoc}
        doc={previewDoc}
        imageSiblings={imageSiblings}
        thumbMap={thumbMap}
        canShare={Boolean(
          previewDoc && (getDocPerms(previewDoc).canManage || getDocPerms(previewDoc).canEdit)
        )}
        onSelectDoc={(nextDoc) => setPreviewDoc(nextDoc)}
        onOpenShare={(doc) => setShareState({ target: doc, targetType: 'document' })}
        onClose={() => setPreviewDoc(null)}
      />

      {/* Upload Modal */}
      <DriveUploadModal
        visible={uploadVisible}
        folderId={currentFolderId}
        folderName={currentFolder?.name || t('drive.rootName')}
        uploadLimits={archiveProfile?.uploadLimits}
        onClose={() => setUploadVisible(false)}
        onUploaded={() => loadFolder(currentFolderId, true)}
      />

      {/* Share Modal */}
      <DriveShareModal
        visible={!!shareState}
        target={shareState?.target}
        targetType={shareState?.targetType}
        onClose={() => setShareState(null)}
      />

      {/* Folder Explicit Permissions Modal */}
      <DrivePermissionsModal
        visible={!!permissionsFolder}
        folder={permissionsFolder}
        onClose={() => setPermissionsFolder(null)}
        onUpdated={() => loadFolder(currentFolderId, true)}
      />

      {/* Dropzone External Upload Modal */}
      <DriveDropzoneModal
        visible={!!dropzoneFolder}
        folder={dropzoneFolder}
        canLargeUpload={Boolean(isAdmin || archiveProfile?.uploadLimits?.canUploadLarge)}
        onClose={() => setDropzoneFolder(null)}
      />

      {/* Move / Copy Transfer Modal */}
      <DriveTransferModal
        visible={!!transferState}
        mode={transferState?.mode || 'move'}
        folders={transferState?.folders || []}
        documents={transferState?.documents || []}
        currentFolderId={currentFolderId}
        canMove={Boolean(transferState?.canMove)}
        allowRoot={allowRootForTransfer((transferState?.folders?.length || 0) > 0)}
        onClose={() => setTransferState(null)}
        onTransferred={() => {
          exitSelectionMode();
          loadFolder(currentFolderId, true);
        }}
      />

      {/* Sort Options Modal */}
      <Modal
        visible={sortModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSortModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.sheetOverlay}
          activeOpacity={1}
          onPress={() => setSortModalVisible(false)}
        >
          <View style={[styles.sheetCard, { paddingBottom: Math.max(insets.bottom + 14, 28) }]}>
            <Text style={styles.sheetTitle}>{t('drive.sort.title')}</Text>
            {[
              { key: 'newest', label: t('drive.sort.newest'), icon: 'cloud-upload-outline' },
              { key: 'captured_asc', label: t('drive.sort.capturedAsc'), icon: 'calendar-outline' },
              { key: 'captured_desc', label: t('drive.sort.capturedDesc'), icon: 'time-outline' },
              { key: 'name_asc', label: t('drive.sort.nameAsc'), icon: 'text-outline' },
            ].map((opt) => {
              const active = sortBy === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={styles.sheetRow}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setSortBy(opt.key);
                    setSortModalVisible(false);
                    maybeSyncFolderExif(opt.key, currentFolderId);
                  }}
                >
                  <Ionicons
                    name={opt.icon}
                    size={20}
                    color={active ? colors.primary : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.sheetRowText,
                      active && { color: colors.primary, fontWeight: '800' },
                    ]}
                  >
                    {opt.label}
                  </Text>
                  {active && (
                    <Ionicons
                      name="checkmark"
                      size={20}
                      color={colors.primary}
                      style={{ marginLeft: 'auto' }}
                    />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Action Sheet Modal for Folder / Document */}
      <Modal
        visible={!!actionSheetItem}
        transparent
        animationType="fade"
        onRequestClose={() => setActionSheetItem(null)}
      >
        <TouchableOpacity
          style={styles.sheetOverlay}
          activeOpacity={1}
          onPress={() => setActionSheetItem(null)}
        >
          <View style={[styles.sheetCard, { paddingBottom: Math.max(insets.bottom + 14, 28) }]}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {actionSheetItem?.item?.name}
            </Text>

            {actionSheetItem?.type === 'folder' && (() => {
              const folder = actionSheetItem.item;
              const fp = getFolderPerms(folder);
              return (
                <>
                  <TouchableOpacity
                    style={styles.sheetRow}
                    onPress={() => {
                      setActionSheetItem(null);
                      setCurrentFolderId(folder.id);
                    }}
                  >
                    <Ionicons name="folder-open-outline" size={20} color={colors.primary} />
                    <Text style={styles.sheetRowText}>{t('drive.actions.open')}</Text>
                  </TouchableOpacity>

                  {(fp.canEdit || fp.canManage || isAdmin) && (
                    <TouchableOpacity
                      style={styles.sheetRow}
                      onPress={() => openAfterSheetDismiss(() => setStatusSheetFolder(folder))}
                    >
                      <Ionicons
                        name="flag-outline"
                        size={20}
                        color={folder.status && FOLDER_STATUS_MAP[folder.status] ? FOLDER_STATUS_MAP[folder.status].color : colors.textPrimary}
                      />
                      <Text style={styles.sheetRowText}>
                        {t('drive.actions.folderStatus')}
                        {folder.status && FOLDER_STATUS_MAP[folder.status]
                          ? ` • ${t(`drive.folderStatuses.${folder.status}`)}`
                          : ''}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {canCopyItems && (
                    <TouchableOpacity
                      style={styles.sheetRow}
                      onPress={() =>
                        openAfterSheetDismiss(() =>
                          openTransferModal({
                            mode: 'copy',
                            folders: [folder],
                            documents: [],
                            canMove: canMoveFolder(folder),
                          })
                        )
                      }
                    >
                      <Ionicons name="copy-outline" size={20} color={colors.textPrimary} />
                      <Text style={styles.sheetRowText}>{t('drive.actions.copy')}</Text>
                    </TouchableOpacity>
                  )}

                  {canMoveFolder(folder) && (
                    <TouchableOpacity
                      style={styles.sheetRow}
                      onPress={() =>
                        openAfterSheetDismiss(() =>
                          openTransferModal({
                            mode: 'move',
                            folders: [folder],
                            documents: [],
                            canMove: true,
                          })
                        )
                      }
                    >
                      <Ionicons name="return-up-forward-outline" size={20} color={colors.textPrimary} />
                      <Text style={styles.sheetRowText}>{t('drive.actions.move')}</Text>
                    </TouchableOpacity>
                  )}

                  {(fp.canEdit || fp.canManage) && (
                    <TouchableOpacity
                      style={styles.sheetRow}
                      onPress={() => openAfterSheetDismiss(() => openEditFolderDialog(folder))}
                    >
                      <Ionicons name="settings-outline" size={20} color={colors.textPrimary} />
                      <Text style={styles.sheetRowText}>{t('drive.actions.folderSettings')}</Text>
                    </TouchableOpacity>
                  )}

                  {(fp.canManage || isAdmin) && (
                    <TouchableOpacity
                      style={styles.sheetRow}
                      onPress={() => openAfterSheetDismiss(() => setPermissionsFolder(folder))}
                    >
                      <Ionicons name="people-outline" size={20} color={colors.primary} />
                      <Text style={styles.sheetRowText}>{t('drive.actions.permissions')}</Text>
                    </TouchableOpacity>
                  )}

                  {(fp.canManage || fp.canEdit || isAdmin) && (folder.category !== 'financial' || isAdmin) && (
                    <TouchableOpacity
                      style={styles.sheetRow}
                      onPress={() => openAfterSheetDismiss(() => setDropzoneFolder(folder))}
                    >
                      <Ionicons name="cloud-upload-outline" size={20} color={colors.primary} />
                      <Text style={styles.sheetRowText}>{t('drive.actions.dropzone')}</Text>
                    </TouchableOpacity>
                  )}

                  {(fp.canManage || fp.canEdit) && (
                    <TouchableOpacity
                      style={styles.sheetRow}
                      onPress={() =>
                        openAfterSheetDismiss(() => setShareState({ target: folder, targetType: 'folder' }))
                      }
                    >
                      <Ionicons name="share-social-outline" size={20} color={colors.primary} />
                      <Text style={styles.sheetRowText}>{t('drive.actions.shareLink')}</Text>
                    </TouchableOpacity>
                  )}

                  {fp.canDelete && !folder.is_system_folder && (
                    <TouchableOpacity
                      style={styles.sheetRow}
                      onPress={() => openAfterSheetDismiss(() => handleDeleteFolder(folder))}
                    >
                      <Ionicons name="trash-outline" size={20} color="#ef4444" />
                      <Text style={[styles.sheetRowText, { color: '#ef4444' }]}>
                        {t('drive.actions.delete')}
                      </Text>
                    </TouchableOpacity>
                  )}
                </>
              );
            })()}

            {actionSheetItem?.type === 'doc' && (() => {
              const doc = actionSheetItem.item;
              const dp = getDocPerms(doc);
              return (
                <>
                  <TouchableOpacity
                    style={styles.sheetRow}
                    onPress={() => openAfterSheetDismiss(() => setPreviewDoc(doc))}
                  >
                    <Ionicons name="eye-outline" size={20} color={colors.primary} />
                    <Text style={styles.sheetRowText}>{t('drive.actions.preview')}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.sheetRow}
                    onPress={() => {
                      setActionSheetItem(null);
                      handleDownloadDoc(doc);
                    }}
                  >
                    <Ionicons name="download-outline" size={20} color={colors.textPrimary} />
                    <Text style={styles.sheetRowText}>{t('drive.actions.download')}</Text>
                  </TouchableOpacity>

                  {(fp.canEdit || fp.canManage || isAdmin) && (
                    <TouchableOpacity
                      style={styles.sheetRow}
                      onPress={() => openAfterSheetDismiss(() => setStatusSheetFolder(folder))}
                    >
                      <Ionicons
                        name="flag-outline"
                        size={20}
                        color={folder.status && FOLDER_STATUS_MAP[folder.status] ? FOLDER_STATUS_MAP[folder.status].color : colors.textPrimary}
                      />
                      <Text style={styles.sheetRowText}>
                        {t('drive.actions.folderStatus')}
                        {folder.status && FOLDER_STATUS_MAP[folder.status]
                          ? ` • ${t(`drive.folderStatuses.${folder.status}`)}`
                          : ''}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {canCopyItems && (
                    <TouchableOpacity
                      style={styles.sheetRow}
                      onPress={() =>
                        openAfterSheetDismiss(() =>
                          openTransferModal({
                            mode: 'copy',
                            folders: [],
                            documents: [doc],
                            canMove: canMoveDoc(doc),
                          })
                        )
                      }
                    >
                      <Ionicons name="copy-outline" size={20} color={colors.textPrimary} />
                      <Text style={styles.sheetRowText}>{t('drive.actions.copy')}</Text>
                    </TouchableOpacity>
                  )}

                  {canMoveDoc(doc) && (
                    <TouchableOpacity
                      style={styles.sheetRow}
                      onPress={() =>
                        openAfterSheetDismiss(() =>
                          openTransferModal({
                            mode: 'move',
                            folders: [],
                            documents: [doc],
                            canMove: true,
                          })
                        )
                      }
                    >
                      <Ionicons name="return-up-forward-outline" size={20} color={colors.textPrimary} />
                      <Text style={styles.sheetRowText}>{t('drive.actions.move')}</Text>
                    </TouchableOpacity>
                  )}

                  {(dp.canEdit || dp.canManage) && (
                    <TouchableOpacity
                      style={styles.sheetRow}
                      onPress={() =>
                        openAfterSheetDismiss(() => {
                          setNameInput(doc.name);
                          setNameDialog({
                            mode: 'renameDoc',
                            target: doc,
                            title: t('drive.modals.renameDocTitle'),
                            btnLabel: t('drive.modals.saveBtn'),
                          });
                        })
                      }
                    >
                      <Ionicons name="create-outline" size={20} color={colors.textPrimary} />
                      <Text style={styles.sheetRowText}>{t('drive.actions.rename')}</Text>
                    </TouchableOpacity>
                  )}

                  {(dp.canManage || dp.canEdit) && (
                    <TouchableOpacity
                      style={styles.sheetRow}
                      onPress={() =>
                        openAfterSheetDismiss(() => setShareState({ target: doc, targetType: 'document' }))
                      }
                    >
                      <Ionicons name="share-social-outline" size={20} color={colors.primary} />
                      <Text style={styles.sheetRowText}>{t('drive.actions.shareLink')}</Text>
                    </TouchableOpacity>
                  )}

                  {dp.canDelete && (
                    <TouchableOpacity
                      style={styles.sheetRow}
                      onPress={() => openAfterSheetDismiss(() => handleDeleteDoc(doc))}
                    >
                      <Ionicons name="trash-outline" size={20} color="#ef4444" />
                      <Text style={[styles.sheetRowText, { color: '#ef4444' }]}>
                        {t('drive.actions.delete')}
                      </Text>
                    </TouchableOpacity>
                  )}
                </>
              );
            })()}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Quick Folder Status Picker Modal */}
      <Modal
        visible={!!statusSheetFolder}
        transparent
        animationType="fade"
        onRequestClose={() => !savingStatus && setStatusSheetFolder(null)}
      >
        <TouchableOpacity
          style={styles.sheetOverlay}
          activeOpacity={1}
          onPress={() => !savingStatus && setStatusSheetFolder(null)}
        >
          <View style={[styles.sheetCard, { paddingBottom: Math.max(insets.bottom + 14, 28) }]}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {t('drive.folderStatuses.label')} • {statusSheetFolder?.name}
            </Text>

            {FOLDER_STATUS_OPTIONS.map((opt) => {
              const active = statusSheetFolder?.status === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[
                    styles.statusSheetRow,
                    active && {
                      backgroundColor: opt.color + '1c',
                      borderColor: opt.color + '66',
                    },
                  ]}
                  disabled={savingStatus}
                  onPress={() => handleUpdateFolderStatus(statusSheetFolder, opt.key)}
                >
                  <View style={[styles.statusDotLarge, { backgroundColor: opt.color }]} />
                  <Text style={[styles.statusSheetRowText, { color: opt.color }]}>
                    {t(`drive.folderStatuses.${opt.key}`)}
                  </Text>
                  {active && <Ionicons name="checkmark-circle" size={20} color={opt.color} />}
                </TouchableOpacity>
              );
            })}

            <TouchableOpacity
              style={[
                styles.statusSheetRow,
                !statusSheetFolder?.status && {
                  backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
                  borderColor: colors.border || '#cbd5e1',
                },
              ]}
              disabled={savingStatus}
              onPress={() => handleUpdateFolderStatus(statusSheetFolder, null)}
            >
              <View style={[styles.statusDotLarge, styles.statusDotEmpty]} />
              <Text style={[styles.statusSheetRowText, { color: colors.textSecondary }]}>
                {t('drive.folderStatuses.none')}
              </Text>
              {!statusSheetFolder?.status && (
                <Ionicons name="checkmark-circle" size={20} color={colors.textSecondary} />
              )}
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* New Folder / Folder Settings / Rename Modal */}
      <Modal
        visible={!!nameDialog}
        transparent
        animationType="fade"
        onRequestClose={() => setNameDialog(null)}
      >
        <View style={styles.sheetOverlayCenter}>
          <KeyboardAwareView isModal style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
            <View style={styles.dialogCard}>
              <Text style={styles.dialogTitle}>{nameDialog?.title}</Text>
              <Text style={styles.dialogLabel}>{t('drive.modals.nameLabel')}</Text>
              <TextInput
                style={styles.dialogInput}
                value={nameInput}
                onChangeText={setNameInput}
                placeholder={t('drive.modals.namePlaceholder')}
                placeholderTextColor={colors.textSecondary}
                autoFocus
              />

              {(nameDialog?.mode === 'newFolder' || nameDialog?.mode === 'renameFolder') && (
                <View style={styles.accessSection}>
                  <Text style={styles.dialogLabel}>{t('drive.folderStatuses.label')}</Text>
                  <View style={styles.dialogStatusPills}>
                    <TouchableOpacity
                      style={[
                        styles.dialogStatusPill,
                        statusInput === null && styles.dialogStatusPillActive,
                      ]}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setStatusInput(null);
                      }}
                    >
                      <Text
                        style={[
                          styles.dialogStatusPillText,
                          statusInput === null && { color: colors.primary },
                        ]}
                      >
                        {t('drive.folderStatuses.none')}
                      </Text>
                    </TouchableOpacity>
                    {FOLDER_STATUS_OPTIONS.map((opt) => {
                      const active = statusInput === opt.key;
                      return (
                        <TouchableOpacity
                          key={opt.key}
                          style={[
                            styles.dialogStatusPill,
                            active && {
                              borderColor: opt.color,
                              backgroundColor: opt.color + '20',
                            },
                          ]}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            setStatusInput(opt.key);
                          }}
                        >
                          <View style={[styles.statusDotSmall, { backgroundColor: opt.color }]} />
                          <Text
                            style={[
                              styles.dialogStatusPillText,
                              active && { color: opt.color },
                            ]}
                          >
                            {t(`drive.folderStatuses.${opt.key}`)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={[styles.dialogLabel, { marginTop: 10 }]}>{t('drive.modals.accessModeLabel')}</Text>
                  <View style={styles.accessList}>
                    {ACCESS_MODE_OPTIONS.map((opt) => {
                      const selected = accessModeInput === opt.key;
                      return (
                        <TouchableOpacity
                          key={opt.key}
                          style={[
                            styles.accessOptionCard,
                            selected && {
                              borderColor: opt.color,
                              backgroundColor: opt.color + '14',
                            },
                          ]}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            setAccessModeInput(opt.key);
                          }}
                          activeOpacity={0.8}
                        >
                          <Ionicons
                            name={opt.icon}
                            size={19}
                            color={selected ? opt.color : colors.textSecondary}
                          />
                          <View style={{ flex: 1 }}>
                            <Text
                              style={[
                                styles.accessOptionTitle,
                                selected && { color: opt.color },
                              ]}
                            >
                              {t(`drive.accessModes.${opt.key}`)}
                            </Text>
                            <Text style={styles.accessOptionDesc}>
                              {t(`drive.accessModeDesc.${opt.key}`)}
                            </Text>
                          </View>
                          {selected && (
                            <Ionicons name="checkmark-circle" size={18} color={opt.color} />
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {nameDialog?.mode === 'renameFolder' &&
                    (getFolderPerms(nameDialog.target).canManage || isAdmin) && (
                      <TouchableOpacity
                        style={styles.manageExplicitInlineBtn}
                        onPress={() => {
                          const targetFolder = nameDialog.target;
                          setNameDialog(null);
                          setPermissionsFolder(targetFolder);
                        }}
                      >
                        <Ionicons name="people-outline" size={17} color={colors.primary} />
                        <Text style={styles.manageExplicitInlineText}>
                          {t('drive.actions.permissions')}
                        </Text>
                      </TouchableOpacity>
                    )}
                </View>
              )}

              <View style={styles.dialogActions}>
                <TouchableOpacity
                  style={styles.dialogCancelBtn}
                  onPress={() => setNameDialog(null)}
                >
                  <Text style={styles.dialogCancelText}>{t('common.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.dialogConfirmBtn, (!nameInput.trim() || savingName) && { opacity: 0.5 }]}
                  disabled={!nameInput.trim() || savingName}
                  onPress={handleConfirmNameDialog}
                >
                  {savingName ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.dialogConfirmText}>{nameDialog?.btnLabel}</Text>
                  )}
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
    center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
    gateCard: {
      backgroundColor: colors.card,
      borderRadius: 20,
      padding: 24,
      alignItems: 'center',
      gap: 10,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
      maxWidth: 340,
    },
    gateTitle: { fontSize: 18, fontWeight: '900', color: colors.textPrimary, textAlign: 'center' },
    gateSub: { fontSize: 13.5, color: colors.textSecondary, textAlign: 'center', lineHeight: 19 },
    gateBtn: {
      marginTop: 8,
      backgroundColor: '#d97706',
      paddingHorizontal: 20,
      paddingVertical: 11,
      borderRadius: 12,
    },
    gateBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
    toolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 14,
      paddingTop: 12,
      paddingBottom: 8,
    },
    searchBox: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.card,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
    },
    searchInput: {
      flex: 1,
      fontSize: 14,
      color: colors.textPrimary,
      paddingVertical: 2,
    },
    toolIconBtn: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
      justifyContent: 'center',
      alignItems: 'center',
    },
    breadcrumbBar: { paddingHorizontal: 14, paddingBottom: 8 },
    breadcrumbScroll: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    crumbBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 8,
      backgroundColor: colors.card,
      maxWidth: 160,
    },
    crumbBtnActive: {
      backgroundColor: isDark ? 'rgba(37,99,235,0.2)' : '#dbeafe',
    },
    crumbText: { fontSize: 12.5, fontWeight: '700', color: colors.textSecondary },
    crumbTextActive: { color: colors.primary },
    actionsBar: {
      flexDirection: 'row',
      gap: 10,
      paddingHorizontal: 14,
      paddingBottom: 10,
    },
    primaryActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 11,
    },
    primaryActionText: { color: '#fff', fontSize: 13.5, fontWeight: '800' },
    secondaryActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: isDark ? 'rgba(37,99,235,0.16)' : '#dbeafe',
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 11,
    },
    secondaryActionText: { color: colors.primary, fontSize: 13.5, fontWeight: '800' },
    scrollContent: { padding: 14, paddingTop: 4, paddingBottom: 34 },
    section: { marginBottom: 18 },
    sectionTitle: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      marginBottom: 8,
    },
    listWrap: { gap: 8 },
    gridWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'flex-start',
      gap: 10,
    },
    listRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      backgroundColor: colors.card,
      borderRadius: 14,
      padding: 11,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
    },
    folderIconBox: {
      width: 44,
      height: 44,
      borderRadius: 11,
      justifyContent: 'center',
      alignItems: 'center',
    },
    listThumb: {
      width: 44,
      height: 44,
      borderRadius: 11,
      backgroundColor: '#0f172a',
    },
    rowTitle: { fontSize: 14, fontWeight: '800', color: colors.textPrimary },
    rowSub: { fontSize: 11.5, color: colors.textSecondary, marginTop: 2 },
    moreBtn: { padding: 4 },
    gridFolderCard: {
      width: '48%',
      backgroundColor: colors.card,
      borderRadius: 15,
      padding: 12,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
      gap: 8,
    },
    gridFolderTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
    gridFolderName: { fontSize: 13.5, fontWeight: '800', color: colors.textPrimary, minHeight: 34 },
    gridFolderMeta: { fontSize: 11.5, color: colors.textSecondary },
    gridDocCard: {
      width: '48%',
      backgroundColor: colors.card,
      borderRadius: 15,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
    },
    gridThumbWrap: {
      width: '100%',
      height: 118,
      backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
      position: 'relative',
    },
    gridThumbImg: { width: '100%', height: '100%' },
    gridThumbFallback: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    gridMorePill: {
      position: 'absolute',
      top: 7,
      right: 7,
      width: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: 'rgba(15,23,42,0.72)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    gridDocBody: { padding: 10 },
    gridDocTitle: { fontSize: 13, fontWeight: '800', color: colors.textPrimary, minHeight: 34 },
    gridDocMeta: { fontSize: 11, color: colors.textSecondary, marginTop: 4 },
    sheetOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'flex-end',
    },
    sheetCard: {
      backgroundColor: colors.card,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      padding: 18,
      paddingBottom: 28,
      gap: 4,
    },
    sheetTitle: {
      fontSize: 15.5,
      fontWeight: '800',
      color: colors.textPrimary,
      marginBottom: 8,
    },
    sheetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 12,
    },
    sheetRowText: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
    sheetOverlayCenter: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
    dialogCard: {
      backgroundColor: colors.card,
      borderRadius: 18,
      padding: 16,
    },
    dialogTitle: { fontSize: 16.5, fontWeight: '800', color: colors.textPrimary, marginBottom: 10 },
    dialogLabel: { fontSize: 12.5, fontWeight: '700', color: colors.textPrimary, marginBottom: 5 },
    dialogInput: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#cbd5e1',
      borderRadius: 11,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: colors.textPrimary,
      marginBottom: 14,
    },
    dialogActions: { flexDirection: 'row', gap: 10 },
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
    unverifiedBanner: {
      marginHorizontal: 14,
      marginTop: 10,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      backgroundColor: isDark ? 'rgba(217,119,6,0.16)' : '#fef3c7',
      borderWidth: 1,
      borderColor: 'rgba(217,119,6,0.3)',
      borderRadius: 14,
      padding: 12,
    },
    unverifiedBannerText: {
      fontSize: 12.5,
      color: isDark ? '#fbbf24' : '#92400e',
      lineHeight: 17,
      fontWeight: '600',
    },
    unverifiedBannerBtn: {
      alignSelf: 'flex-start',
      backgroundColor: '#d97706',
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 8,
    },
    unverifiedBannerBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
    accessSection: { marginBottom: 14 },
    accessList: { gap: 8 },
    accessOptionCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 10,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
      borderWidth: 1.5,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
    },
    accessOptionTitle: { fontSize: 13, fontWeight: '800', color: colors.textPrimary },
    accessOptionDesc: { fontSize: 11.5, color: colors.textSecondary, marginTop: 1, lineHeight: 15 },
    manageExplicitInlineBtn: {
      marginTop: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 9,
      borderRadius: 10,
      backgroundColor: isDark ? 'rgba(37,99,235,0.16)' : '#dbeafe',
    },
    manageExplicitInlineText: { fontSize: 13, fontWeight: '800', color: colors.primary },
    selectionToolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: 54,
      paddingTop: 10,
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
      backgroundColor: colors.card,
    },
    selectionCloseBtn: {
      width: 38,
      height: 38,
      borderRadius: 11,
      backgroundColor: isDark ? 'rgba(255,255,255,0.07)' : '#f1f5f9',
      justifyContent: 'center',
      alignItems: 'center',
    },
    selectionCountTitle: {
      flex: 1,
      fontSize: 15.5,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    selectionToggleAllBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: isDark ? 'rgba(37,99,235,0.18)' : '#dbeafe',
    },
    selectionToggleAllBtnCompact: {
      paddingHorizontal: 9,
      paddingVertical: 7,
    },
    selectionToggleAllText: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.primary,
    },
    itemSelectedCard: {
      borderColor: colors.primary,
      borderWidth: 1.5,
      backgroundColor: isDark ? 'rgba(37,99,235,0.14)' : '#eff6ff',
    },
    itemSelectedGridCard: {
      borderColor: colors.primary,
      borderWidth: 2,
    },
    itemDisabledCard: {
      opacity: 0.45,
    },
    selectCircle: {
      width: 24,
      height: 24,
      borderRadius: 12,
      borderWidth: 2,
      borderColor: isDark ? 'rgba(255,255,255,0.35)' : '#94a3b8',
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: 'transparent',
    },
    selectCircleActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    selectCircleDisabled: {
      borderColor: isDark ? 'rgba(255,255,255,0.16)' : '#cbd5e1',
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f1f5f9',
    },
    gridSelectedTint: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: 'rgba(37,99,235,0.22)',
    },
    gridSelectBadge: {
      position: 'absolute',
      top: 7,
      right: 7,
      width: 26,
      height: 26,
      borderRadius: 13,
      borderWidth: 2,
      borderColor: '#fff',
      backgroundColor: 'rgba(15,23,42,0.55)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    gridSelectBadgeActive: {
      borderColor: '#fff',
      backgroundColor: colors.primary,
    },
    gridSelectBadgeDisabled: {
      borderColor: 'rgba(255,255,255,0.5)',
      backgroundColor: 'rgba(15,23,42,0.45)',
    },
    selectionBottomBar: {
      flexDirection: 'column',
      gap: 9,
      paddingTop: 10,
      backgroundColor: colors.card,
      borderTopWidth: 1,
      borderTopColor: isDark ? 'rgba(255,255,255,0.09)' : '#e2e8f0',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: -2 },
      shadowOpacity: isDark ? 0.3 : 0.08,
      shadowRadius: 8,
      elevation: 10,
    },
    selectionSummaryText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    selectionActionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    bulkTransferBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: isDark ? 'rgba(37,99,235,0.18)' : '#dbeafe',
      paddingHorizontal: 10,
      paddingVertical: 10,
      borderRadius: 11,
    },
    bulkTransferBtnText: {
      color: colors.primary,
      fontSize: 13,
      fontWeight: '800',
    },
    bulkDeleteBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: '#ef4444',
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 11,
    },
    bulkDeleteBtnCompact: {
      paddingHorizontal: 9,
      paddingVertical: 9,
    },
    bulkDeleteBtnText: {
      color: '#fff',
      fontSize: 13,
      fontWeight: '800',
    },
    statusDotSmall: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
    },
    statusDotLarge: {
      width: 11,
      height: 11,
      borderRadius: 5.5,
    },
    statusDotEmpty: {
      backgroundColor: 'transparent',
      borderWidth: 1.5,
      borderColor: colors.textSecondary,
    },
    statusFilterRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingVertical: 2,
    },
    statusFilterChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.09)' : '#e2e8f0',
    },
    statusFilterChipActive: {
      borderColor: colors.primary,
      backgroundColor: isDark ? 'rgba(37,99,235,0.18)' : '#dbeafe',
    },
    statusFilterChipText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    rowTitleStatusWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
    },
    statusBadgePill: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 6,
      paddingHorizontal: 9,
      paddingVertical: 3.5,
      borderRadius: 999,
      borderWidth: 1,
      marginTop: 3,
      marginBottom: 3,
    },
    statusBadgeText: {
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.3,
      textTransform: 'uppercase',
    },
    dialogStatusPills: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 4,
    },
    dialogStatusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#cbd5e1',
      backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
    },
    dialogStatusPillActive: {
      borderColor: colors.primary,
      backgroundColor: isDark ? 'rgba(37,99,235,0.18)' : '#dbeafe',
    },
    dialogStatusPillText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    statusSheetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
      marginBottom: 8,
    },
    statusSheetRowText: {
      flex: 1,
      fontSize: 14.5,
      fontWeight: '700',
    },
  });
