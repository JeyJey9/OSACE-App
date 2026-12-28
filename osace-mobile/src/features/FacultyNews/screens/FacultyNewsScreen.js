import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Switch,
  RefreshControl,
  ActivityIndicator,
  Modal,
  ScrollView,
  Image,
  Linking,
  Share,
  Platform,
} from 'react-native';
import { useFocusEffect, useRoute, useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Toast from 'react-native-toast-message';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useAuth } from '../../Auth/AuthContext';
import { useTranslation } from '../../../i18n/LanguageContext';
import { useResponsiveLayout, MAX_UI_FONT_SCALE } from '../../../utils/responsive';
import api from '../../../services/api';

const PAGE_SIZE = 20;

const CATEGORY_COLORS = {
  'Știri': '#0284c7',
  'Evenimente': '#8b5cf6',
  'Oferte': '#10b981',
  'Proiecte': '#f59e0b',
};

function isRecentPost(item) {
  const raw = item?.published_date || item?.created_at;
  if (!raw) return false;
  const ts = new Date(raw).getTime();
  if (Number.isNaN(ts)) return false;
  const diffDays = (Date.now() - ts) / (1000 * 60 * 60 * 24);
  return diffDays >= -1 && diffDays <= 7;
}

function formatSyncTime(rawValue) {
  if (rawValue === null || rawValue === undefined || rawValue === '') return '';
  let d;
  if (rawValue instanceof Date) {
    d = rawValue;
  } else if (typeof rawValue === 'number') {
    d = new Date(rawValue);
  } else {
    let cleaned = String(rawValue).trim();
    if (
      (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'"))
    ) {
      cleaned = cleaned.slice(1, -1).trim();
    }
    if (!cleaned) return '';
    if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(cleaned)) {
      cleaned = cleaned.replace(/^(\d{4}-\d{2}-\d{2})\s+/, '$1T');
    }
    d = new Date(cleaned);
  }
  if (Number.isNaN(d.getTime())) return '';

  const pad = (n) => String(n).padStart(2, '0');
  const hh = pad(d.getHours());
  const mm = pad(d.getMinutes());
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  if (isToday) return `${hh}:${mm}`;
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}, ${hh}:${mm}`;
}

function splitSegmentsIntoParagraphs(segments) {
  const paragraphs = [[]];
  for (const seg of segments) {
    if (!seg || !seg.text) continue;
    if (seg.type === 'link') {
      paragraphs[paragraphs.length - 1].push(seg);
      continue;
    }
    const parts = String(seg.text).replace(/\r/g, '').split(/\n{2,}/);
    for (let i = 0; i < parts.length; i += 1) {
      if (i > 0) {
        paragraphs.push([]);
      }
      const chunk = parts[i];
      if (chunk) {
        paragraphs[paragraphs.length - 1].push({ type: 'text', text: chunk });
      }
    }
  }
  return paragraphs
    .map((para) => {
      const cleaned = [...para];
      while (cleaned.length > 0 && cleaned[0].type === 'text') {
        cleaned[0] = { ...cleaned[0], text: cleaned[0].text.replace(/^\s+/, '') };
        if (!cleaned[0].text) cleaned.shift();
        else break;
      }
      while (cleaned.length > 0 && cleaned[cleaned.length - 1].type === 'text') {
        cleaned[cleaned.length - 1] = {
          ...cleaned[cleaned.length - 1],
          text: cleaned[cleaned.length - 1].text.replace(/\s+$/, ''),
        };
        if (!cleaned[cleaned.length - 1].text) cleaned.pop();
        else break;
      }
      return cleaned;
    })
    .filter((para) => para.length > 0);
}

function buildFallbackSegments(rawText) {
  const raw = String(rawText || '');
  if (!raw) return [];
  const parts = raw.split(/(https?:\/\/[^\s]+)/gi);
  const segs = [];
  for (const part of parts) {
    if (!part) continue;
    if (/^https?:\/\//i.test(part)) {
      const cleanUrl = part.replace(/[.,;:!?)]+$/, '');
      const trailing = part.slice(cleanUrl.length);
      segs.push({ type: 'link', text: cleanUrl, url: cleanUrl });
      if (trailing) segs.push({ type: 'text', text: trailing });
    } else {
      segs.push({ type: 'text', text: part });
    }
  }
  return segs;
}

function RichAnnouncementText({
  segments,
  fallbackText,
  textStyle,
  linkStyle,
  onOpenLink,
  numberOfLines,
  selectable = false,
  paragraphGap = 10,
}) {
  const resolvedSegments =
    Array.isArray(segments) && segments.length > 0
      ? segments
      : buildFallbackSegments(fallbackText);

  if (resolvedSegments.length === 0) return null;

  // Clamped preview mode on very long cards: flatten newlines so numberOfLines + ellipsis work cleanly on iOS & Android
  if (typeof numberOfLines === 'number' && numberOfLines > 0) {
    return (
      <Text
        style={textStyle}
        numberOfLines={numberOfLines}
        ellipsizeMode="tail"
        maxFontSizeMultiplier={1.3}
      >
        {resolvedSegments.map((seg, idx) => {
          if (seg?.type === 'link' && seg.url) {
            return (
              <Text
                key={`seg_${idx}`}
                style={linkStyle}
                onPress={() => onOpenLink?.(seg.url)}
                maxFontSizeMultiplier={1.3}
              >
                {seg.text || seg.url}
              </Text>
            );
          }
          const flat = String(seg?.text || '').replace(/\s*\n+\s*/g, ' ');
          return (
            <Text key={`seg_${idx}`} maxFontSizeMultiplier={1.3}>
              {flat}
            </Text>
          );
        })}
      </Text>
    );
  }

  // Full text mode: render each paragraph as its own <Text> to prevent Android Fabric clipping/dropped onPress on long nested <Text>
  const paragraphs = splitSegmentsIntoParagraphs(resolvedSegments);
  if (paragraphs.length === 0) return null;

  return (
    <View style={{ gap: paragraphGap }}>
      {paragraphs.map((para, pIdx) => {
        const hasLink = para.some((seg) => seg?.type === 'link' && seg.url);
        return (
          <Text
            key={`p_${pIdx}`}
            style={textStyle}
            selectable={selectable && !hasLink}
            maxFontSizeMultiplier={1.3}
          >
            {para.map((seg, sIdx) => {
              if (seg?.type === 'link' && seg.url) {
                return (
                  <Text
                    key={`p_${pIdx}_s_${sIdx}`}
                    style={linkStyle}
                    onPress={() => onOpenLink?.(seg.url)}
                    maxFontSizeMultiplier={1.3}
                  >
                    {seg.text || seg.url}
                  </Text>
                );
              }
              return (
                <Text key={`p_${pIdx}_s_${sIdx}`} maxFontSizeMultiplier={1.3}>
                  {seg?.text || ''}
                </Text>
              );
            })}
          </Text>
        );
      })}
    </View>
  );
}

export default function FacultyNewsScreen() {
  const { colors, isDark } = useThemeColor();
  const { user } = useAuth();
  const { t } = useTranslation();
  const {
    height: screenHeight,
    insets,
    isSmallPhone,
    isCompact,
    isTablet,
    horizontalPadding,
  } = useResponsiveLayout();
  const route = useRoute();
  const navigation = useNavigation();

  const ACCENT = '#0284c7';
  const isManager = user?.role === 'admin' || user?.role === 'coordonator';

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [errorText, setErrorText] = useState('');

  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchText, setSearchText] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  const [notifEnabled, setNotifEnabled] = useState(false); // Opt-in implicit OFF
  const [savingPref, setSavingPref] = useState(false);

  const [activeArticle, setActiveArticle] = useState(null);
  const [loadingArticle, setLoadingArticle] = useState(false);
  const [failedImages, setFailedImages] = useState({});

  const styles = useMemo(
    () =>
      createStyles(colors, isDark, ACCENT, {
        insets,
        isSmallPhone,
        isCompact,
        isTablet,
        horizontalPadding,
        screenHeight,
      }),
    [colors, isDark, ACCENT, insets, isSmallPhone, isCompact, isTablet, horizontalPadding, screenHeight]
  );

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchText.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  const fetchNotifPref = useCallback(async () => {
    try {
      const res = await api.get('/api/profile/notification-preferences');
      setNotifEnabled(res?.data?.faculty_news === true);
    } catch {
      // Keep default false silently
    }
  }, []);

  const fetchNews = useCallback(
    async ({ offset = 0, append = false, silent = false } = {}) => {
      if (!silent) {
        if (append) setLoadingMore(true);
        else setLoading(true);
      }
      setErrorText('');
      try {
        const params = {
          limit: PAGE_SIZE,
          offset,
        };
        if (selectedCategory && selectedCategory !== 'all') {
          params.category = selectedCategory;
        }
        if (debouncedQuery) {
          params.q = debouncedQuery;
        }
        const res = await api.get('/api/faculty-news', { params });
        const rows = Array.isArray(res?.data?.items) ? res.data.items : [];
        setTotal(Number(res?.data?.total || 0));
        setLastSyncedAt(res?.data?.lastSyncedAt || null);
        setItems((prev) => {
          if (!append) return rows;
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...rows.filter((r) => !seen.has(r.id))];
        });
      } catch (err) {
        setErrorText(err?.response?.data?.error || t('facultyNews.loadError'));
      } finally {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [selectedCategory, debouncedQuery, t]
  );

  useEffect(() => {
    fetchNews({ offset: 0, append: false });
  }, [fetchNews]);

  useFocusEffect(
    useCallback(() => {
      fetchNotifPref();
    }, [fetchNotifPref])
  );

  // Deep-link from push notification tap (`openExternalId`)
  const lastOpenedExternalIdRef = useRef(null);
  useEffect(() => {
    const extId = route.params?.openExternalId;
    if (!extId || lastOpenedExternalIdRef.current === extId) return;
    lastOpenedExternalIdRef.current = extId;

    const existing = items.find((i) => Number(i.external_id) === Number(extId));
    if (existing) {
      setActiveArticle(existing);
      navigation.setParams({ openExternalId: undefined });
      return;
    }

    (async () => {
      setLoadingArticle(true);
      try {
        const res = await api.get(`/api/faculty-news/${extId}`);
        if (res?.data?.item) {
          setActiveArticle(res.data.item);
        }
      } catch {
        // Ignore if deleted
      } finally {
        setLoadingArticle(false);
        navigation.setParams({ openExternalId: undefined });
      }
    })();
  }, [route.params?.openExternalId, items, navigation]);

  const handleToggleNotif = async () => {
    if (savingPref) return;
    const prev = notifEnabled;
    const next = !prev;
    setNotifEnabled(next);
    setSavingPref(true);
    try {
      await api.put('/api/profile/notification-preferences', { faculty_news: next });
      Toast.show({
        type: 'success',
        text1: next ? t('facultyNews.notifEnabledToast') : t('facultyNews.notifDisabledToast'),
        visibilityTime: 1800,
      });
    } catch {
      setNotifEnabled(prev);
      Toast.show({
        type: 'error',
        text1: t('facultyNews.notifErrorToast'),
        visibilityTime: 2200,
      });
    } finally {
      setSavingPref(false);
    }
  };

  const handleManualSync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await api.post('/api/faculty-news/sync');
      Toast.show({
        type: 'success',
        text1: res?.data?.message || 'Sincronizat!',
        visibilityTime: 2200,
      });
      await fetchNews({ offset: 0, append: false, silent: true });
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: err?.response?.data?.error || t('facultyNews.syncError'),
        visibilityTime: 2500,
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    fetchNotifPref();
    fetchNews({ offset: 0, append: false, silent: true });
  };

  const handleLoadMore = () => {
    if (loading || loadingMore || items.length >= total) return;
    fetchNews({ offset: items.length, append: true });
  };

  const openArticle = async (item) => {
    setActiveArticle(item);
    const missingSegments = !Array.isArray(item?.content_segments) || item.content_segments.length === 0;
    const trimmedSummary = String(item?.summary || '').trim();
    const trimmedContent = String(item?.content_text || '').trim();
    const isStaleSummaryFallback = trimmedSummary.length >= 280 && trimmedContent === trimmedSummary;
    if (!trimmedContent || missingSegments || isStaleSummaryFallback) {
      setLoadingArticle(true);
      try {
        const res = await api.get(`/api/faculty-news/${item.external_id || item.id}`);
        if (res?.data?.item) {
          setActiveArticle(res.data.item);
          setItems((prev) =>
            prev.map((row) => (row.id === res.data.item.id ? res.data.item : row))
          );
        }
      } catch {
        // Fallback to summary already in item
      } finally {
        setLoadingArticle(false);
      }
    }
  };

  const openExternalUrl = async (url) => {
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      Toast.show({ type: 'error', text1: t('facultyNews.modal.openLinkError') });
    }
  };

  const shareArticle = async (item) => {
    if (!item) return;
    try {
      await Share.share({
        title: item.title,
        message: `${item.title}\n${item.source_url}`,
      });
    } catch {}
  };

  const categoryOptions = useMemo(
    () => [
      { key: 'all', label: t('facultyNews.allCategories') },
      { key: 'Știri', label: t('facultyNews.categories.news') },
      { key: 'Evenimente', label: t('facultyNews.categories.events') },
      { key: 'Oferte', label: t('facultyNews.categories.offers') },
      { key: 'Proiecte', label: t('facultyNews.categories.projects') },
    ],
    [t]
  );

  const renderCategoryBadge = (category) => {
    const color = CATEGORY_COLORS[category] || ACCENT;
    return (
      <View style={[styles.catBadge, { backgroundColor: color + '20', borderColor: color + '45' }]}>
        <Text
          style={[styles.catBadgeText, { color }]}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
        >
          {category || 'Știri'}
        </Text>
      </View>
    );
  };

  const renderHeader = () => (
    <View style={styles.headerBlock}>
      {/* Opt-in notification toggle card */}
      <View style={styles.notifCard}>
        <View style={styles.notifIconWrap}>
          <Ionicons
            name={notifEnabled ? 'notifications' : 'notifications-off-outline'}
            size={isSmallPhone ? 18 : 20}
            color={notifEnabled ? ACCENT : colors.textSecondary}
          />
        </View>
        <View style={styles.notifTextWrap}>
          <Text style={styles.notifTitle} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
            {t('facultyNews.notifCardTitle')}
          </Text>
          <Text style={styles.notifSub} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
            {notifEnabled ? t('facultyNews.notifCardOnSub') : t('facultyNews.notifCardOffSub')}
          </Text>
        </View>
        <Switch
          value={notifEnabled}
          onValueChange={handleToggleNotif}
          disabled={savingPref}
          trackColor={{ false: isDark ? '#3f3f46' : '#d1d5db', true: ACCENT + '70' }}
          thumbColor={notifEnabled ? ACCENT : isDark ? '#71717a' : '#9ca3af'}
        />
      </View>

      {/* Search + optional Manager Sync */}
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
          <TextInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder={t('facultyNews.searchPlaceholder')}
            placeholderTextColor={colors.textSecondary}
            style={styles.searchInput}
            returnKeyType="search"
            maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
          />
          {searchText.length > 0 && (
            <TouchableOpacity onPress={() => setSearchText('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        {isManager && (
          <TouchableOpacity
            style={[styles.syncBtn, syncing && { opacity: 0.65 }]}
            onPress={handleManualSync}
            disabled={syncing}
            activeOpacity={0.8}
          >
            {syncing ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Ionicons name="sync-outline" size={18} color="#fff" />
            )}
          </TouchableOpacity>
        )}
      </View>

      {/* Category Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsScroll}
      >
        {categoryOptions.map((opt) => {
          const active = selectedCategory === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setSelectedCategory(opt.key)}
              activeOpacity={0.8}
            >
              <Text
                style={[styles.chipText, active && styles.chipTextActive]}
                numberOfLines={1}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Source & last synced bar */}
      <View style={styles.metaRow}>
        <TouchableOpacity
          style={styles.sourceLinkWrap}
          onPress={() => openExternalUrl('https://ace.ucv.ro/media/')}
          activeOpacity={0.7}
        >
          <Ionicons name="globe-outline" size={13} color={ACCENT} />
          <Text
            style={styles.sourceLinkText}
            numberOfLines={1}
            maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
          >
            {t('facultyNews.sourceFooter')}
          </Text>
        </TouchableOpacity>
        {(() => {
          const formattedLastSync = formatSyncTime(lastSyncedAt);
          if (!formattedLastSync) return null;
          const syncLabel = t('facultyNews.lastSynced', { time: formattedLastSync }).replace(
            /:\s+/,
            ':\u00A0'
          );
          return (
            <Text
              style={styles.lastSyncText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {syncLabel}
            </Text>
          );
        })()}
      </View>
    </View>
  );

  const renderItem = ({ item }) => {
    const isNew = isRecentPost(item);
    const linksCount = Array.isArray(item.links) ? item.links.length : 0;
    const hasImage = Boolean(item.image_url) && !failedImages[item.id];
    const displayText = item.content_text || item.summary || '';
    const isLongPost = displayText.length > 750;

    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => openArticle(item)}
        activeOpacity={0.85}
      >
        <View style={styles.cardTopRow}>
          {hasImage ? (
            <Image
              source={{ uri: item.image_url }}
              style={styles.thumbnail}
              resizeMode="cover"
              onError={() => setFailedImages((prev) => ({ ...prev, [item.id]: true }))}
            />
          ) : (
            <View style={styles.thumbnailFallback}>
              <Ionicons name="school-outline" size={26} color={ACCENT} />
            </View>
          )}

          <View style={styles.cardHeaderMeta}>
            <View style={styles.badgeLine}>
              {renderCategoryBadge(item.category)}
              {isNew && (
                <View style={styles.newPill}>
                  <Text
                    style={styles.newPillText}
                    numberOfLines={1}
                    maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                  >
                    {t('facultyNews.newBadge')}
                  </Text>
                </View>
              )}
            </View>
            <Text
              style={styles.cardTitle}
              numberOfLines={3}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {item.title}
            </Text>
          </View>
        </View>

        {Boolean(displayText) && (
          <View style={styles.cardBodyWrap}>
            <RichAnnouncementText
              segments={item.content_segments}
              fallbackText={displayText}
              textStyle={styles.cardSummary}
              linkStyle={styles.inlineLink}
              onOpenLink={openExternalUrl}
              numberOfLines={isLongPost ? 6 : undefined}
              paragraphGap={8}
            />
          </View>
        )}

        <View style={styles.cardFooter}>
          <View style={styles.dateWrap}>
            <Ionicons name="calendar-outline" size={13} color={colors.textSecondary} />
            <Text
              style={styles.dateText}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {item.published_label || '—'}
            </Text>
          </View>

          <View style={styles.footerRight}>
            {isLongPost && (
              <Text
                style={styles.readMoreText}
                numberOfLines={1}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {t('facultyNews.readMore')}
              </Text>
            )}
            {linksCount > 0 && (
              <View style={styles.linkCountPill}>
                <Ionicons name="link-outline" size={12} color={ACCENT} />
                <Text
                  style={styles.linkCountText}
                  numberOfLines={1}
                  maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                >
                  {linksCount === 1
                    ? t('facultyNews.linksCount', { count: linksCount })
                    : t('facultyNews.linksCountPlural', { count: linksCount })}
                </Text>
              </View>
            )}
            <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderEmpty = () => {
    if (loading) return null;
    return (
      <View style={styles.emptyBox}>
        <Ionicons name="newspaper-outline" size={44} color={colors.textSecondary} />
        <Text style={styles.emptyTitle} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
          {errorText ? errorText : t('facultyNews.emptyTitle')}
        </Text>
        <Text style={styles.emptySub} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
          {isManager ? t('facultyNews.emptySyncSub') : t('facultyNews.emptySub')}
        </Text>
        {isManager && (
          <TouchableOpacity
            style={styles.emptySyncBtn}
            onPress={handleManualSync}
            disabled={syncing}
          >
            <Ionicons name="sync-outline" size={16} color="#fff" />
            <Text style={styles.emptySyncBtnText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {syncing ? t('facultyNews.syncing') : t('facultyNews.syncBtn')}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  const renderFooter = () => {
    if (items.length === 0 || items.length >= total) {
      return <View style={{ height: insets.bottom + 24 }} />;
    }
    return (
      <TouchableOpacity
        style={styles.loadMoreBtn}
        onPress={handleLoadMore}
        disabled={loadingMore}
        activeOpacity={0.8}
      >
        {loadingMore ? (
          <ActivityIndicator size="small" color={ACCENT} />
        ) : (
          <Text style={styles.loadMoreText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
            {t('facultyNews.loadMore')}
          </Text>
        )}
      </TouchableOpacity>
    );
  };

  const activeLinks = Array.isArray(activeArticle?.links) ? activeArticle.links : [];
  const activeHasImage = Boolean(activeArticle?.image_url) && !failedImages[activeArticle?.id];

  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id || item.external_id)}
        renderItem={renderItem}
        ListHeaderComponent={renderHeader()}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={renderFooter}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={ACCENT}
            colors={[ACCENT]}
          />
        }
      />

      {loading && items.length === 0 && (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <ActivityIndicator size="large" color={ACCENT} />
        </View>
      )}

      {/* Article Reader Modal */}
      <Modal
        visible={Boolean(activeArticle)}
        animationType="slide"
        presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
        statusBarTranslucent={Platform.OS === 'android'}
        onRequestClose={() => setActiveArticle(null)}
      >
        <View
          style={[
            styles.modalContainer,
            { paddingTop: Platform.OS === 'ios' ? 14 : Math.max(insets.top, 12) + 8 },
          ]}
        >
          <View style={styles.modalTopBar}>
            <View style={styles.modalTopLeft}>
              {activeArticle && renderCategoryBadge(activeArticle.category)}
              {activeArticle?.published_label && (
                <Text
                  style={styles.modalDate}
                  numberOfLines={1}
                  maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                >
                  {activeArticle.published_label}
                </Text>
              )}
            </View>
            <TouchableOpacity
              onPress={() => setActiveArticle(null)}
              style={styles.modalCloseBtn}
              hitSlop={10}
            >
              <Ionicons name="close" size={24} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalScrollContent}
            showsVerticalScrollIndicator={false}
          >
            {activeHasImage && (
              <Image
                source={{ uri: activeArticle.image_url }}
                style={styles.modalImage}
                resizeMode="cover"
                onError={() =>
                  setFailedImages((prev) => ({ ...prev, [activeArticle.id]: true }))
                }
              />
            )}

            <Text style={styles.modalTitle} selectable maxFontSizeMultiplier={1.25}>
              {activeArticle?.title}
            </Text>

            {loadingArticle ? (
              <ActivityIndicator color={ACCENT} style={{ marginVertical: 24 }} />
            ) : (
              <RichAnnouncementText
                segments={activeArticle?.content_segments}
                fallbackText={
                  activeArticle?.content_text ||
                  activeArticle?.summary ||
                  t('facultyNews.modal.noContent')
                }
                textStyle={styles.modalBody}
                linkStyle={styles.inlineLinkModal}
                onOpenLink={openExternalUrl}
                selectable={true}
                paragraphGap={12}
              />
            )}

            {activeLinks.length > 0 && (
              <View style={styles.linksSection}>
                <Text style={styles.linksSectionTitle} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                  {t('facultyNews.modal.linksTitle')}
                </Text>
                {activeLinks.map((lnk, idx) => (
                  <TouchableOpacity
                    key={`${lnk.url}_${idx}`}
                    style={styles.linkCard}
                    onPress={() => openExternalUrl(lnk.url)}
                    activeOpacity={0.8}
                  >
                    <View style={styles.linkIconWrap}>
                      <Ionicons name="open-outline" size={16} color={ACCENT} />
                    </View>
                    <View style={styles.linkTextWrap}>
                      <Text
                        style={styles.linkLabel}
                        numberOfLines={2}
                        maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                      >
                        {lnk.label || lnk.url}
                      </Text>
                      <Text
                        style={styles.linkUrl}
                        numberOfLines={1}
                        maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                      >
                        {lnk.url}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </ScrollView>

          <View style={[styles.modalFooter, { paddingBottom: Math.max(insets.bottom, 14) }]}>
            <TouchableOpacity
              style={styles.primaryFooterBtn}
              onPress={() => openExternalUrl(activeArticle?.source_url)}
              activeOpacity={0.85}
            >
              <Ionicons name="globe-outline" size={18} color="#fff" />
              <Text
                style={styles.primaryFooterBtnText}
                numberOfLines={1}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {t('facultyNews.modal.openSource')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryFooterBtn}
              onPress={() => shareArticle(activeArticle)}
              activeOpacity={0.85}
            >
              <Ionicons name="share-outline" size={18} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (
  colors,
  isDark,
  ACCENT,
  { insets, isSmallPhone, isCompact, isTablet, horizontalPadding, screenHeight }
) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    listContent: {
      paddingHorizontal: horizontalPadding,
      paddingTop: 12,
      paddingBottom: insets.bottom + 24,
      ...(isTablet ? { maxWidth: 760, width: '100%', alignSelf: 'center' } : {}),
    },
    headerBlock: {
      marginBottom: 8,
    },
    notifCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: isSmallPhone ? 10 : 12,
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: isSmallPhone ? 12 : 14,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)',
    },
    notifIconWrap: {
      width: isSmallPhone ? 34 : 38,
      height: isSmallPhone ? 34 : 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: ACCENT + '18',
    },
    notifTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    notifTitle: {
      fontSize: isSmallPhone ? 13.5 : 14,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    notifSub: {
      fontSize: isSmallPhone ? 11.5 : 12,
      color: colors.textSecondary,
      marginTop: 2,
      lineHeight: 16,
    },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 10,
    },
    searchBox: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.card,
      borderRadius: 12,
      paddingHorizontal: 12,
      height: 42,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      fontSize: 14,
      color: colors.textPrimary,
      paddingVertical: 0,
    },
    syncBtn: {
      width: 42,
      height: 42,
      borderRadius: 12,
      backgroundColor: ACCENT,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipsScroll: {
      gap: 8,
      paddingVertical: 2,
      paddingRight: 8,
    },
    chip: {
      paddingHorizontal: isSmallPhone ? 12 : 14,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
    },
    chipActive: {
      backgroundColor: ACCENT,
      borderColor: ACCENT,
    },
    chipText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.textSecondary,
      paddingRight: 2,
    },
    chipTextActive: {
      color: '#ffffff',
      fontWeight: '700',
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginTop: 10,
      marginBottom: 4,
    },
    sourceLinkWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      flexShrink: 1,
      minWidth: 0,
    },
    sourceLinkText: {
      fontSize: isSmallPhone ? 11.5 : 12,
      fontWeight: '600',
      color: ACCENT,
      flexShrink: 1,
      paddingRight: 2,
    },
    lastSyncText: {
      flex: 1,
      minWidth: 0,
      fontSize: isCompact ? 11 : 11.5,
      color: colors.textSecondary,
      textAlign: 'right',
      paddingLeft: 4,
      paddingRight: 2,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: isSmallPhone ? 12 : 14,
      marginTop: 10,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.06)',
    },
    cardTopRow: {
      flexDirection: 'row',
      gap: isSmallPhone ? 10 : 12,
    },
    thumbnail: {
      width: isSmallPhone ? 60 : 72,
      height: isSmallPhone ? 60 : 72,
      borderRadius: isSmallPhone ? 10 : 12,
      backgroundColor: isDark ? '#1f2937' : '#e5e7eb',
    },
    thumbnailFallback: {
      width: isSmallPhone ? 60 : 72,
      height: isSmallPhone ? 60 : 72,
      borderRadius: isSmallPhone ? 10 : 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: ACCENT + '15',
      borderWidth: 1,
      borderColor: ACCENT + '30',
    },
    cardHeaderMeta: {
      flex: 1,
      minWidth: 0,
      justifyContent: 'center',
    },
    badgeLine: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
      marginBottom: 6,
    },
    catBadge: {
      paddingHorizontal: 8,
      paddingVertical: 2.5,
      borderRadius: 6,
      borderWidth: 1,
    },
    catBadgeText: {
      fontSize: 10.5,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
      paddingRight: 1,
    },
    newPill: {
      backgroundColor: '#ef444420',
      borderColor: '#ef444455',
      borderWidth: 1,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
    },
    newPillText: {
      fontSize: 10,
      fontWeight: '800',
      color: '#ef4444',
      paddingRight: 1,
    },
    cardTitle: {
      fontSize: isSmallPhone ? 14 : 14.5,
      fontWeight: '700',
      color: colors.textPrimary,
      lineHeight: isSmallPhone ? 19 : 20,
    },
    cardBodyWrap: {
      marginTop: 10,
    },
    cardSummary: {
      fontSize: isSmallPhone ? 13 : 13.5,
      color: colors.textSecondary,
      lineHeight: isSmallPhone ? 19 : 20,
    },
    inlineLink: {
      color: isDark ? '#38bdf8' : '#0284c7',
      textDecorationLine: 'underline',
      fontWeight: '600',
    },
    inlineLinkModal: {
      color: isDark ? '#38bdf8' : '#0284c7',
      textDecorationLine: 'underline',
      fontWeight: '700',
    },
    readMoreText: {
      fontSize: 12,
      fontWeight: '700',
      color: isDark ? '#38bdf8' : '#0284c7',
      paddingRight: 1,
    },
    cardFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 12,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)',
    },
    dateWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minWidth: 0,
    },
    dateText: {
      fontSize: 12,
      color: colors.textSecondary,
      fontWeight: '600',
      paddingRight: 1,
    },
    footerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minWidth: 0,
    },
    linkCountPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: ACCENT + '15',
    },
    linkCountText: {
      fontSize: 11,
      fontWeight: '700',
      color: ACCENT,
      paddingRight: 1,
    },
    emptyBox: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 48,
      paddingHorizontal: 24,
      gap: 8,
    },
    emptyTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
      textAlign: 'center',
      marginTop: 6,
    },
    emptySub: {
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 19,
    },
    emptySyncBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 12,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 12,
      backgroundColor: ACCENT,
    },
    emptySyncBtnText: {
      color: '#fff',
      fontWeight: '700',
      fontSize: 13.5,
    },
    loadMoreBtn: {
      marginTop: 14,
      marginBottom: insets.bottom + 20,
      alignSelf: 'center',
      paddingHorizontal: 22,
      paddingVertical: 11,
      borderRadius: 12,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: ACCENT + '45',
    },
    loadMoreText: {
      color: ACCENT,
      fontWeight: '700',
      fontSize: 13.5,
    },
    loadingOverlay: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalContainer: {
      flex: 1,
      backgroundColor: colors.background,
    },
    modalTopBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      paddingHorizontal: horizontalPadding,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)',
    },
    modalTopLeft: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 8,
    },
    modalDate: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    modalCloseBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.card,
    },
    modalScroll: {
      flex: 1,
      paddingHorizontal: horizontalPadding,
      paddingTop: 16,
    },
    modalScrollContent: {
      paddingBottom: insets.bottom + 28,
      ...(isTablet ? { maxWidth: 760, width: '100%', alignSelf: 'center' } : {}),
    },
    modalImage: {
      width: '100%',
      height: Math.min(240, Math.max(150, Math.round(screenHeight * 0.24))),
      borderRadius: 16,
      marginBottom: 16,
      backgroundColor: isDark ? '#1f2937' : '#e5e7eb',
    },
    modalTitle: {
      fontSize: isSmallPhone ? 18 : 20,
      fontWeight: '800',
      color: colors.textPrimary,
      lineHeight: isSmallPhone ? 24 : 27,
      marginBottom: 14,
    },
    modalBody: {
      fontSize: isSmallPhone ? 14.5 : 15,
      color: colors.textPrimary,
      lineHeight: isSmallPhone ? 22 : 23,
      opacity: 0.92,
    },
    linksSection: {
      marginTop: 22,
      gap: 8,
    },
    linksSectionTitle: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: 4,
    },
    linkCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.card,
      borderRadius: 12,
      padding: 12,
      borderWidth: 1,
      borderColor: ACCENT + '35',
    },
    linkIconWrap: {
      width: 32,
      height: 32,
      borderRadius: 9,
      backgroundColor: ACCENT + '18',
      alignItems: 'center',
      justifyContent: 'center',
    },
    linkTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    linkLabel: {
      fontSize: 13.5,
      fontWeight: '700',
      color: ACCENT,
    },
    linkUrl: {
      fontSize: 11.5,
      color: colors.textSecondary,
      marginTop: 2,
    },
    modalFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: horizontalPadding,
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)',
      backgroundColor: colors.card,
    },
    primaryFooterBtn: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      height: 46,
      borderRadius: 12,
      paddingHorizontal: 12,
      backgroundColor: ACCENT,
    },
    primaryFooterBtnText: {
      color: '#fff',
      fontSize: isSmallPhone ? 13.5 : 14.5,
      fontWeight: '700',
      paddingRight: 2,
    },
    secondaryFooterBtn: {
      width: 46,
      height: 46,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)',
    },
  });
