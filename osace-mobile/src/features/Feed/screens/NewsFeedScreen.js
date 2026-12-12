import React, { useState, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Alert,
  TouchableOpacity,
  RefreshControl,
  Platform,
  ActivityIndicator,
  PanResponder,
  useWindowDimensions,
  Animated,
  Easing
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useAuth } from '../../../features/Auth/AuthContext';
import api from '../../../services/api';
import screenCache from '../../../services/screenCache';
import Ionicons from '@expo/vector-icons/Ionicons';
import PostCard from '../components/PostCard';
import FeedSkeleton from '../components/FeedSkeleton';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import { useThemeColor } from '../../../constants/useThemeColor';
import EmptyState from '../../../components/EmptyState';
import AnnouncementBanner from '../../../components/AnnouncementBanner';
import SecretSantaBanner from '../../SecretSanta/components/SecretSantaBanner';
import { ActivePollsSection } from '../../Polls/components/PollFeedCard';
import { useAppConfig } from '../../Config/AppConfigContext';
import { useTranslation } from '../../../i18n/LanguageContext';

export default function NewsFeedScreen() {
  const navigation = useNavigation();
  const { user, reloadUser } = useAuth();
  const { features, refreshFeatures } = useAppConfig();
  const { t } = useTranslation();
  const managementTabName = user?.role === 'admin' ? 'Admin' : 'Coordonare';

  // ─── Banner informativ dinamic administrat de admin ───
  const [announcement, setAnnouncement] = useState(null);
  const [activePolls, setActivePolls] = useState([]);

  const fetchAnnouncement = async () => {
    try {
      const res = await api.get('/api/config/announcements');
      if (res?.data?.news_feed) {
        setAnnouncement(res.data.news_feed);
      }
    } catch (e) {
      // Ignorăm erorile de rețea pentru banner (nu blocăm ecranul)
    }
  };

  const fetchPolls = async () => {
    try {
      const res = await api.get('/api/polls/active');
      if (Array.isArray(res?.data)) {
        setActivePolls(res.data);
      }
    } catch (e) {
      // Silent fallback
    }
  };

  // ─── Cache: poștele afișate instant la swipe, fără skeleton ───
  const CACHE_KEY = 'news_feed';
  const cached = screenCache.get(CACHE_KEY);

  const [posts, setPosts] = useState(cached ?? []);
  const [loading, setLoading] = useState(cached === null);
  const [refreshing, setRefreshing] = useState(false);
  const [syncingIg, setSyncingIg] = useState(false);
  const hasLoadedOnce = useRef(cached !== null);

  const handleSyncInstagram = async () => {
    setSyncingIg(true);
    try {
      const res = await api.post('/api/posts/sync-instagram');
      Alert.alert(t('feed.igSyncTitle'), res.data.message);
      fetchPosts({ silent: false });
    } catch (err) {
      Alert.alert(t('feed.igSyncErrorTitle'), err.response?.data?.error || t('feed.igSyncErrorSub'));
    } finally {
      setSyncingIg(false);
    }
  };

  // ─── iOS only: PanResponder pentru zona dreaptă 75% → navigate('Activități') ───
  // Pe iOS pager-ul e dezactivat pe Noutăți (ca Drawer-ul să nu conflictuieze),
  // deci PanResponder poate prinde gestul fără competiție nativă.
  // Pe Android pager-ul e activ și el gestionează nativ swipe-ul → ignorăm.
  const { width } = useWindowDimensions();
  const widthRef = useRef(width);
  widthRef.current = width;

  const rightZonePanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (evt, gestureState) => {
        if (Platform.OS !== 'ios') return false;
        const startX = evt.nativeEvent.pageX - gestureState.dx;
        const fromRightZone = startX >= widthRef.current * 0.25;
        const swipingLeft = gestureState.dx < -12;
        const isHorizontal = Math.abs(gestureState.dx) > Math.abs(gestureState.dy) + 5;
        return fromRightZone && swipingLeft && isHorizontal;
      },
      onPanResponderRelease: (evt, gestureState) => {
        if (gestureState.dx < -40) {
          navigation.navigate('Activități');
        }
      },
    })
  ).current;

  const isUnverified = user?.role === 'user' && user?.student_verification_status !== 'verified';
  const isPollEligible = !isUnverified;

  // Pulse animation for the verification banner — runs only when banner is shown
  const pulseAnim = React.useRef(new Animated.Value(1)).current;
  React.useEffect(() => {
    if (!isUnverified) {
      pulseAnim.setValue(1);
      return;
    }
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.06, duration: 800, useNativeDriver: true, easing: Easing.inOut(Easing.ease) }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true, easing: Easing.inOut(Easing.ease) }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseAnim, isUnverified]);

  const { colors } = useThemeColor();

  const fetchPosts = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const response = await api.get('/api/posts');
      screenCache.set(CACHE_KEY, response.data);
      setPosts(response.data);
    } catch (error) {
      console.error("Eroare la preluarea postărilor:", error);
      if (!silent) Alert.alert(t('common.error'), t('feed.fetchError'));
    } finally {
      setLoading(false);
      hasLoadedOnce.current = true;
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    screenCache.invalidate(CACHE_KEY);
    await Promise.all([
      fetchPosts({ silent: true }),
      fetchAnnouncement(),
      fetchPolls(),
      refreshFeatures({ silent: true }),
      reloadUser()
    ]);
    setRefreshing(false);
  }, [reloadUser, refreshFeatures]);

  useFocusEffect(
    useCallback(() => {
      // Dacă avem poște în cache → fetch silentios (zero skeleton la swipe)
      // Dacă nu avem cache → arată FeedSkeleton și așteaptă
      const hasCached = screenCache.get(CACHE_KEY) !== null;
      fetchPosts({ silent: hasCached });
      fetchAnnouncement();
      fetchPolls();

      // Activează Drawer-ul nativ NUMAI pe tab-ul Noutăți (fluid tracking).
      const drawerNav = navigation.getParent('MainDrawer');
      if (drawerNav) {
        drawerNav.setOptions({ swipeEnabled: true });
      }

      return () => {
        if (drawerNav) {
          drawerNav.setOptions({ swipeEnabled: false });
        }
      };
    }, [navigation])
  );

  const onPostUpdate = useCallback((updatedPost) => {
    setPosts(currentPosts =>
      currentPosts.map(p => p.id === updatedPost.id ? updatedPost : p)
    );
  }, []);

  const onPostDelete = useCallback((deletedPostId) => {
    setPosts(currentPosts =>
      currentPosts.filter(p => p.id !== deletedPostId)
    );
  }, []);

  const [viewableItemIds, setViewableItemIds] = useState([]);

  const onViewableItemsChanged = useRef(({ viewableItems }) => {
    if (!viewableItems) return;
    const nextIds = viewableItems.map((v) => v.item.id);
    setViewableItemIds((prev) => {
      if (prev.length === nextIds.length && prev.every((id, i) => id === nextIds[i])) {
        return prev;
      }
      return nextIds;
    });
  }).current;

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
  }).current;

  const styles = useMemo(() => createStyles(colors), [colors]);

  const handlePollUpdated = useCallback((updatedPoll) => {
    setActivePolls((prev) => prev.map((p) => (p.id === updatedPoll.id ? updatedPoll : p)));
  }, []);

  const listHeaderElement = useMemo(() => {
    const hasBanner = announcement && announcement.isActive && announcement.text?.trim()?.length > 0;
    const hasSecretSanta = !!features?.secret_santa_enabled && !!features?.secret_santa;
    const hasPolls = activePolls.length > 0;

    if (!hasBanner && !hasSecretSanta && !hasPolls) return null;

    return (
      <View style={styles.bannerWrapper}>
        {hasBanner && (
          <AnnouncementBanner
            announcement={announcement}
            variant="news"
          />
        )}
        {hasSecretSanta && (
          <SecretSantaBanner
            edition={features.secret_santa}
            onPress={() => navigation.getParent('MainDrawer')?.navigate('SecretSanta')}
          />
        )}
        {hasPolls && (
          <ActivePollsSection
            polls={activePolls}
            isVerified={isPollEligible}
            onPollUpdated={handlePollUpdated}
            onPressVerify={() => navigation.navigate('StudentVerification')}
          />
        )}
      </View>
    );
  }, [announcement, features, activePolls, isPollEligible, handlePollUpdated, navigation, styles.bannerWrapper]);

  const emptyFeedElement = useMemo(
    () => (
      <EmptyState
        illustration="no_feed"
        title={t('feed.emptyTitle')}
        subtitle={t('feed.emptySub')}
      />
    ),
    [t]
  );

  const renderPostItem = useCallback(
    ({ item, index }) => (
      <PostCard
        item={item}
        isVisible={viewableItemIds.length === 0 ? index === 0 : viewableItemIds.includes(item.id)}
        onPostUpdate={onPostUpdate}
        onPostDelete={onPostDelete}
        currentUserRole={user?.role}
      />
    ),
    [viewableItemIds, onPostUpdate, onPostDelete, user?.role]
  );

  return (
    <View style={{ flex: 1 }} {...rightZonePanResponder.panHandlers}>
      <ScreenContainer scrollable={false}>
        {loading ? (
          <>
            {listHeaderElement}
            <FeedSkeleton />
          </>
        ) : (
          <FlatList
            data={posts}
            ListHeaderComponent={listHeaderElement}
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={viewabilityConfig}
            renderItem={renderPostItem}
            keyExtractor={(item) => item.id.toString()}
            windowSize={5}
            initialNumToRender={4}
            maxToRenderPerBatch={3}
            updateCellsBatchingPeriod={50}
            removeClippedSubviews={Platform.OS === 'android'}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            }
            ListEmptyComponent={emptyFeedElement}
            contentContainerStyle={styles.listContent}
          />
        )}

        {/* Verification banner — for unverified volunteers only */}
        {isUnverified && (
          <Animated.View style={[styles.verifyBanner, { transform: [{ scale: pulseAnim }] }]}>
            <TouchableOpacity
              style={styles.verifyBannerInner}
              onPress={() => navigation.navigate('StudentVerification')}
              activeOpacity={0.85}
            >
              <View style={styles.verifyBannerIconWrap}>
                <Ionicons name="shield-half-outline" size={22} color="white" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.verifyBannerTitle}>{t('feed.verifyTitle')}</Text>
                <Text style={styles.verifyBannerSub}>
                  {user?.student_verification_status === 'pending'
                    ? t('feed.verifyPendingSub')
                    : t('feed.verifyActionSub')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="white" />
            </TouchableOpacity>
          </Animated.View>
        )}

        {(user?.role === 'admin' || user?.role === 'coordonator') && (
          <TouchableOpacity
            style={styles.fabIg}
            onPress={handleSyncInstagram}
            disabled={syncingIg}
            activeOpacity={0.8}
          >
            {syncingIg ? (
              <ActivityIndicator color="white" size="small" />
            ) : (
              <Ionicons name="logo-instagram" size={26} color="white" />
            )}
          </TouchableOpacity>
        )}
      </ScreenContainer>
    </View>
  );
}

const createStyles = (colors) => StyleSheet.create({
  bannerWrapper: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 2 },
  listContent: { paddingBottom: 130, paddingTop: 8 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 100 },
  emptyText: { fontSize: 16, color: colors.textSecondary },
  fabIg: {
    position: 'absolute',
    right: 20,
    bottom: 100,
    backgroundColor: '#E1306C',
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowColor: '#E1306C',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
  },
  verifyBanner: {
    position: 'absolute', left: 16, right: 16, bottom: 100,
    borderRadius: 18,
    shadowColor: '#E67E22', shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4, shadowRadius: 12, elevation: 10,
  },
  verifyBannerInner: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#E67E22', borderRadius: 18, padding: 14,
  },
  verifyBannerIconWrap: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center', alignItems: 'center',
  },
  verifyBannerTitle: { color: 'white', fontWeight: '800', fontSize: 14 },
  verifyBannerSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 2 },
});