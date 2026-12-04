import React, { useState, useCallback, useLayoutEffect } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { format } from 'date-fns';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import ScreenContainer from '../../../components/layout/ScreenContainer';

// ─── Helpers ────────────────────────────────────────────────────────────────

const ACTION_STYLE = {
  EVENT_CREATE:                    { color: '#27ae60', icon: 'calendar-outline' },
  EVENT_UPDATE:                    { color: '#f39c12', icon: 'create-outline' },
  EVENT_DELETE:                    { color: '#e74c3c', icon: 'trash-outline' },
  POST_CREATE:                     { color: '#27ae60', icon: 'image-outline' },
  POST_DELETE:                     { color: '#e74c3c', icon: 'trash-outline' },
  HOUR_REQUEST_COORDINATOR_APPROVE:{ color: '#f39c12', icon: 'checkmark-circle-outline' },
  HOUR_REQUEST_ADMIN_APPROVE:      { color: '#27ae60', icon: 'checkmark-done-circle-outline' },
  HOUR_REQUEST_REJECT:             { color: '#e74c3c', icon: 'close-circle-outline' },
  CONTRIBUTION_APPROVE:            { color: '#27ae60', icon: 'ribbon-outline' },
  CONTRIBUTION_REJECT:             { color: '#e74c3c', icon: 'ribbon-outline' },
  NOTIFICATION_SEND:               { color: '#3498db', icon: 'notifications-outline' },
  USER_ROLE_CHANGE:                { color: '#9b59b6', icon: 'shield-outline' },
  USER_DELETE:                     { color: '#e74c3c', icon: 'person-remove-outline' },
  BADGE_AWARD_MANUAL:              { color: '#e67e22', icon: 'medal-outline' },
  BADGE_REVOKE_MANUAL:             { color: '#c0392b', icon: 'medal-outline' },
  ORG_SETTINGS_UPDATE:             { color: '#1566B9', icon: 'business-outline' },
};

const getActionMeta = (action, t) => {
  const style = ACTION_STYLE[action];
  if (!style) return { label: action, color: '#95a5a6', icon: 'ellipse-outline' };
  return { label: t(`admin.audit.actions.${action}`), ...style };
};

const getHumanReadableTarget = (item, t) => {
  const d = item.details || {};
  const userNameStr = item.resolved_target_name ? `(${item.resolved_target_name})` : '';

  switch (item.action) {
    case 'CONTRIBUTION_APPROVE':
    case 'CONTRIBUTION_REJECT':
      return d.title
        ? t('admin.audit.targets.contributionWithTitle', { title: d.title, user: userNameStr }).trim()
        : t('admin.audit.targets.contributionFallback', { user: userNameStr }).trim();
    case 'HOUR_REQUEST_ADMIN_APPROVE':
    case 'HOUR_REQUEST_COORDINATOR_APPROVE':
      return d.approved_hours
        ? t('admin.audit.targets.hourRequestWithHours', { hours: d.approved_hours, user: userNameStr }).trim()
        : t('admin.audit.targets.hourRequestFallback', { user: userNameStr }).trim();
    case 'USER_ROLE_CHANGE':
      return d.target_name
        ? `${d.target_name} -> ${d.new_role}`
        : t('admin.audit.targets.userFallback', { id: item.target_id, user: userNameStr }).trim();
    case 'USER_DELETE':
      return d.deleted_name
        ? t('admin.audit.targets.userDeleted', { name: d.deleted_name })
        : t('admin.audit.targets.userFallback', { id: item.target_id, user: userNameStr }).trim();
    case 'NOTIFICATION_SEND':
      return d.title
        ? t('admin.audit.targets.notificationWithTitle', { title: d.title })
        : t('admin.audit.targets.notificationFallback');
    case 'EVENT_CREATE':
    case 'EVENT_UPDATE':
    case 'EVENT_DELETE':
      return d.event_title
        ? t('admin.audit.targets.eventWithTitle', { title: d.event_title })
        : t('admin.audit.targets.eventFallback', { id: item.target_id });
    case 'BADGE_AWARD_MANUAL':
    case 'BADGE_REVOKE_MANUAL':
      return t('admin.audit.targets.badgeForUser', {
        badgeId: d.badge_id || '?',
        user: item.resolved_target_name || t('admin.audit.targets.badgeUserFallback', { id: item.target_id }),
      });
    case 'ORG_SETTINGS_UPDATE':
      return d.president_name
        ? t('admin.audit.targets.orgPresident', { name: d.president_name })
        : t('admin.audit.targets.orgFallback');
    default:
      if (item.target_type) {
        const type = item.target_type.replace(/_/g, ' ');
        return `${type.charAt(0).toUpperCase() + type.slice(1)} #${item.target_id} ${userNameStr}`.trim();
      }
      return null;
  }
};

const KNOWN_DETAIL_KEYS = new Set([
  'approved_hours', 'target_user_id', 'event_id', 'title', 'awarded_hours',
  'new_role', 'target_name', 'deleted_email', 'deleted_name', 'roles',
  'recipient_count', 'badge_id', 'president_name',
]);

const formatDetails = (details, t) => {
  if (!details || Object.keys(details).length === 0) return null;

  return Object.entries(details)
    .filter(([k, v]) => v !== null && v !== undefined && k !== 'title' && k !== 'target_name' && k !== 'deleted_name')
    .map(([k, v]) => {
      const niceKey = KNOWN_DETAIL_KEYS.has(k) ? t(`admin.audit.detailKeys.${k}`) : k.replace(/_/g, ' ');
      const niceValue = Array.isArray(v) ? v.join(', ') : v;
      return `${niceKey}: ${niceValue}`;
    })
    .join(' · ');
};

const getCompactTimeAgo = (dateStr, t, dateLocale) => {
  if (!dateStr) return '';
  try {
    const date = new Date(dateStr.replace(' ', 'T'));
    const diffMs = Date.now() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return t('admin.audit.timeNow');
    if (diffMins < 60) return t('admin.audit.timeMins', { count: diffMins });
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return t('admin.audit.timeHours', { count: diffHours });
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 30) return t('admin.audit.timeDays', { count: diffDays });
    return format(date, 'dd.MM.yyyy', { locale: dateLocale });
  } catch (e) {
    return dateStr;
  }
};

// ─── Component ──────────────────────────────────────────────────────────────

const LOG_CATEGORIES = [
  { id: 'all', actions: null },
  { id: 'events', actions: 'EVENT_CREATE,EVENT_UPDATE,EVENT_DELETE' },
  { id: 'hours', actions: 'HOUR_REQUEST_COORDINATOR_APPROVE,HOUR_REQUEST_ADMIN_APPROVE,HOUR_REQUEST_REJECT' },
  { id: 'contributions', actions: 'CONTRIBUTION_APPROVE,CONTRIBUTION_REJECT' },
  { id: 'users', actions: 'USER_ROLE_CHANGE,USER_DELETE' },
  { id: 'badges', actions: 'BADGE_AWARD_MANUAL,BADGE_REVOKE_MANUAL' },
  { id: 'posts', actions: 'POST_CREATE,POST_DELETE' },
  { id: 'notifications', actions: 'NOTIFICATION_SEND' },
];

export default function AuditLogScreen() {
  const { colors, isDark } = useThemeColor();
  const { t, dateLocale } = useTranslation();
  const navigation = useNavigation();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedCategory, setSelectedCategory] = useState(LOG_CATEGORIES[0]);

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

  const fetchLogs = useCallback(async (pageNum = 1, append = false, category = selectedCategory) => {
    try {
      let url = `/api/admin/audit-logs?page=${pageNum}`;
      if (category && category.actions) {
        url += `&action=${category.actions}`;
      }

      const res = await api.get(url);
      const { logs: newLogs, totalPages: tp } = res.data;
      setLogs((prev) => append ? [...prev, ...newLogs] : newLogs);
      setTotalPages(tp);
      setPage(pageNum);
    } catch (err) {
      Alert.alert(t('common.error'), t('admin.audit.loadError'));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [selectedCategory, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchLogs(1, false, selectedCategory);
    }, [fetchLogs, selectedCategory])
  );

  const handleLoadMore = () => {
    if (loadingMore || page >= totalPages) return;
    setLoadingMore(true);
    fetchLogs(page + 1, true, selectedCategory);
  };

  const handleCategorySelect = (category) => {
    if (selectedCategory.id === category.id) return;
    setSelectedCategory(category);
    setLoading(true);
  };

  const styles = createStyles(colors, isDark);

  const renderItem = ({ item }) => {
    const meta = getActionMeta(item.action, t);
    const details = formatDetails(item.details, t);
    const timeAgo = getCompactTimeAgo(item.created_at, t, dateLocale);
    const friendlyTarget = getHumanReadableTarget(item, t);
    const roleDisplay =
      item.actor_role === 'admin'
        ? t('common.roles.admin')
        : item.actor_role === 'coordonator'
          ? t('common.roles.coordonator')
          : item.actor_role === 'user'
            ? t('common.roles.voluntar')
            : item.actor_role;

    return (
      <View style={styles.logCard}>
        {/* Left color bar */}
        <View style={[styles.colorBar, { backgroundColor: meta.color }]} />

        <View style={styles.logBody}>
          {/* Action badge & time */}
          <View style={styles.topRow}>
            <View style={[styles.badge, { backgroundColor: meta.color + '20' }]}>
              <Ionicons name={meta.icon} size={14} color={meta.color} style={{ marginRight: 5 }} />
              <Text style={[styles.badgeText, { color: meta.color }]} numberOfLines={1}>{meta.label}</Text>
            </View>
            <Text style={styles.timeText}>{timeAgo}</Text>
          </View>

          {/* Actor */}
          <Text style={styles.actorText}>
            <Text style={styles.actorName}>{item.actor_name || t('admin.audit.unknownActor')}</Text>
            <Text style={styles.actorRole}> ({roleDisplay})</Text>
          </Text>

          {/* Target */}
          {friendlyTarget && (
            <Text style={styles.targetText}>
              <Ionicons name="arrow-forward-outline" size={12} color={colors.textSecondary} /> {friendlyTarget}
            </Text>
          )}

          {/* Details */}
          {details && details.length > 0 && <Text style={styles.detailsText}>{details}</Text>}
        </View>
      </View>
    );
  };

  return (
    <ScreenContainer scrollable={false}>
      <View style={styles.filterContainer}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={LOG_CATEGORIES}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => {
            const isSelected = selectedCategory.id === item.id;
            return (
              <TouchableOpacity
                style={[styles.filterChip, isSelected && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                onPress={() => handleCategorySelect(item)}
              >
                <Text style={[styles.filterChipText, isSelected && { color: '#fff', fontWeight: 'bold' }]}>
                  {t(`admin.audit.categories.${item.id}`)}
                </Text>
              </TouchableOpacity>
            );
          }}
          contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 10, gap: 8 }}
        />
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={logs}
          keyExtractor={(item) => item.id.toString()}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.3}
          ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={{ padding: 20 }} /> : null}
          ListEmptyComponent={
            <Text style={styles.emptyText}>{t('admin.audit.empty')}</Text>
          }
        />
      )}
    </ScreenContainer>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const createStyles = (colors, isDark) => StyleSheet.create({
  filterContainer: {
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: 5,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#F0F3F4',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#E5E8E8',
  },
  filterChipText: {
    fontSize: 13,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  listContent: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 120,
  },
  logCard: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderRadius: 14,
    marginBottom: 10,
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: isDark ? 0.3 : 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    borderWidth: 1,
    borderColor: isDark ? colors.border : 'transparent',
  },
  colorBar: {
    width: 5,
  },
  logBody: {
    flex: 1,
    padding: 12,
    gap: 4,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
    gap: 8,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 20,
    flexShrink: 1,
    maxWidth: '70%',
  },
  badgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  timeText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '600',
    flexShrink: 0,
  },
  actorText: {
    fontSize: 13,
    color: colors.textPrimary,
  },
  actorName: {
    fontWeight: '700',
  },
  actorRole: {
    color: colors.textSecondary,
    fontStyle: 'italic',
  },
  targetText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  detailsText: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  emptyText: {
    textAlign: 'center',
    color: colors.textSecondary,
    marginTop: 60,
    fontSize: 15,
  },
});
