import React, { useState, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Alert,
  RefreshControl,
  TouchableOpacity,
  ActivityIndicator
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import api from '../../../services/api';
import screenCache from '../../../services/screenCache';
import Ionicons from '@expo/vector-icons/Ionicons';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import { useThemeColor } from '../../../constants/useThemeColor';
import EmptyState from '../../../components/EmptyState';

import { useAuth } from '../../Auth/AuthContext';
import { useTranslation } from '../../../i18n/LanguageContext';

export default function MyEventsScreen() {
  const navigation = useNavigation();
  const { t, intlLocale } = useTranslation();

  // ─── Cache: date afișate instant la swipe, fără skeleton ───
  const CACHE_KEY = 'my_events';
  const cached = screenCache.get(CACHE_KEY);

  const [myEvents, setMyEvents] = useState(cached ?? []);
  const [loading, setLoading] = useState(cached === null);
  const { colors, isDark } = useThemeColor();
  const { reloadUser } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const hasLoadedOnce = useRef(cached !== null);

  const CATEGORY_TAGS = {
    sedinta: { label: t('common.categories.sedinta'), color: '#3498db' },
    social: { label: t('common.categories.social'), color: '#27ae60' },
    proiect: { label: t('common.categories.proiect'), color: '#f39c12' },
    default: { label: t('events.categoryDefault'), color: colors.textSecondary }
  };

  const STANDARD_BLUE = colors.primary;

  const fetchMyEvents = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const response = await api.get('/api/profile/my-events');
      screenCache.set(CACHE_KEY, response.data);
      setMyEvents(response.data);
    } catch (error) {
      console.error("Eroare la preluarea evenimentelor mele:", error);
      if (!silent) Alert.alert(t('common.error'), t('events.myEvents.loadError'));
    } finally {
      setLoading(false);
      hasLoadedOnce.current = true;
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    screenCache.invalidate(CACHE_KEY);
    await Promise.all([
      fetchMyEvents({ silent: true }),
      reloadUser()
    ]);
    setRefreshing(false);
  }, [reloadUser]);

  useFocusEffect(
    useCallback(() => {
      const hasCached = screenCache.get(CACHE_KEY) !== null;
      fetchMyEvents({ silent: hasCached });
    }, [])
  );

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const renderMyEventItem = ({ item }) => {
    const isAttended = item.confirmation_status === 'attended';
    const isCheckedIn = item.confirmation_status === 'checked_in';

    const startTime = item.start_time ? new Date(String(item.start_time).replace(' ', 'T')) : null;
    const endTime = item.end_time ? new Date(String(item.end_time).replace(' ', 'T')) : null;
    const now = new Date();
    const isOngoing = Boolean(startTime && now >= startTime && (!endTime || now <= endTime));
    const tag = CATEGORY_TAGS[item.category] || CATEGORY_TAGS.default;

    return (
      <TouchableOpacity
        style={[styles.eventItem, { borderColor: isDark ? 'rgba(255,255,255,0.06)' : colors.border }]}
        onPress={() => navigation.navigate('EventDetail', {
          eventId: item.id,
          eventTitle: item.title
        })}
        activeOpacity={0.7}
      >
        <View style={styles.cardHeader}>
          <Text style={styles.eventTitle} numberOfLines={1}>{item.title}</Text>
          <View style={[styles.tagBadge, { backgroundColor: tag.color + '20' }]}>
            <Text style={[styles.tagText, { color: tag.color }]}>{tag.label}</Text>
          </View>
        </View>

        <View style={styles.cardBody}>
          <View style={styles.dateIntervalContainer}>
            <View style={styles.dateRow}>
              <View style={[styles.dateDot, { backgroundColor: '#2ecc71' }]} />
              {isOngoing ? (
                <Text style={styles.ongoingText}>{t('events.myEvents.ongoing')}</Text>
              ) : (
                <Text style={[styles.eventDetails, { flex: 1 }]} numberOfLines={1} adjustsFontSizeToFit>
                  {startTime ? startTime.toLocaleString(intlLocale, { dateStyle: 'medium', timeStyle: 'short' }) : t('events.na')}
                </Text>
              )}
            </View>
            <View style={styles.dateDivider} />
            <View style={styles.dateRow}>
              <View style={[styles.dateDot, { backgroundColor: '#e74c3c' }]} />
              <Text style={[styles.eventDetails, { flex: 1 }]} numberOfLines={1} adjustsFontSizeToFit>
                {item.end_time ? new Date(item.end_time.replace(' ', 'T')).toLocaleString(intlLocale, { dateStyle: 'medium', timeStyle: 'short' }) : t('events.na')}
              </Text>
            </View>
          </View>
          <View style={styles.infoRow}>
            <View style={styles.infoIconWrapper}>
              <Ionicons name="location-outline" size={14} color={colors.textSecondary} />
            </View>
            <Text style={styles.eventDetails} numberOfLines={1}>{item.location}</Text>
          </View>
        </View>

        <View style={styles.cardFooter}>
          {isAttended ? (
            <View style={[styles.statusBadge, { backgroundColor: isDark ? 'rgba(46, 204, 113, 0.15)' : '#E8F8F5', borderColor: isDark ? 'rgba(46, 204, 113, 0.3)' : 'rgba(46, 204, 113, 0.2)' }]}>
              <Ionicons name="checkmark-circle" size={16} color="#27ae60" />
              <Text style={[styles.statusText, { color: '#27ae60' }]}>{t('events.myEvents.statusAttended')}</Text>
            </View>
          ) : isCheckedIn ? (
            <View style={[styles.statusBadge, { backgroundColor: isDark ? 'rgba(52, 152, 219, 0.15)' : '#EBF5FB', borderColor: isDark ? 'rgba(52, 152, 219, 0.3)' : 'rgba(52, 152, 219, 0.2)' }]}>
              <Ionicons name="time" size={16} color="#3498db" />
              <Text style={[styles.statusText, { color: '#3498db' }]}>{t('events.myEvents.statusCheckedIn')}</Text>
            </View>
          ) : (
            <View style={[styles.statusBadge, { backgroundColor: isDark ? 'rgba(243, 156, 18, 0.15)' : '#FEF9E7', borderColor: isDark ? 'rgba(243, 156, 18, 0.3)' : 'rgba(243, 156, 18, 0.2)' }]}>
              <Ionicons name="calendar-outline" size={16} color="#f39c12" />
              <Text style={[styles.statusText, { color: '#f39c12' }]}>{t('events.myEvents.statusRegistered')}</Text>
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <ScreenContainer scrollable={false}>
      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
        data={myEvents}
        renderItem={renderMyEventItem}
        keyExtractor={(item) => item.id.toString()}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}

        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }

        ListHeaderComponent={() => (
          <Text style={styles.listHeader}>{t('events.myEvents.header')}</Text>
        )}
        ListEmptyComponent={() => (
          <EmptyState
            illustration="no_registered"
            title={t('events.myEvents.emptyTitle')}
            subtitle={t('events.myEvents.emptySubtitle')}
          />
        )}
      />
      )}
    </ScreenContainer>
  );
}

const createStyles = (colors, isDark) => StyleSheet.create({
  listHeader: {
    fontSize: 20,
    fontWeight: '800',
    paddingHorizontal: 20,
    marginTop: 20,
    marginBottom: 15,
    color: colors.textPrimary,
  },
  listContent: {
    paddingBottom: 110, // Floating tab bar clearance
  },
  
  eventItem: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 18,
    marginHorizontal: 20,
    marginBottom: 15,
    borderWidth: 1,
    shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 3,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  eventTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.textPrimary,
    flex: 1,
    marginRight: 10,
  },
  tagBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  tagText: {
    fontSize: 10,
    fontWeight: 'bold',
    textTransform: 'uppercase',
  },
  
  cardBody: {
    marginBottom: 15,
  },
  dateIntervalContainer: {
    marginBottom: 6,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dateDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 10,
    marginLeft: 6,
  },
  dateDivider: {
    borderLeftWidth: 2,
    borderStyle: 'dotted',
    borderColor: colors.textSecondary,
    height: 12,
    marginLeft: 9,
    marginTop: 2,
    marginBottom: 2,
    opacity: 0.5,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  infoIconWrapper: {
    width: 20,
    alignItems: 'center',
    marginRight: 8,
  },
  eventDetails: {
    fontSize: 14,
    color: colors.textSecondary,
    fontWeight: '500',
    flex: 1,
  },
  ongoingText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.primary,
    flex: 1,
  },

  cardFooter: {
    borderTopWidth: 1,
    borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : colors.border,
    paddingTop: 15,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
  },
  statusText: {
    marginLeft: 6,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },

  scanButton: {
    flexDirection: 'row',
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
  },
  scanButtonText: {
    fontSize: 15,
    fontWeight: 'bold',
    marginLeft: 10,
  },
});