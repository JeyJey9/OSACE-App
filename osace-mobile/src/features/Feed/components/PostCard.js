import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  Share,
  Alert,
  useWindowDimensions,
  ScrollView,
  Linking,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Video, ResizeMode } from 'expo-av';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withSequence,
  withTiming,
  runOnJS,
} from 'react-native-reanimated';
import {
  GestureDetector,
  Gesture,
} from 'react-native-gesture-handler';
import { useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import * as Haptics from 'expo-haptics';
import { formatDistanceToNowStrict, differenceInHours } from 'date-fns';
import { useTranslation } from '../../../i18n/LanguageContext';

// ─── Helpers ────────────────────────────────────────────────────────────────

const formatRelativeDate = (dateString, dateLocale, t) => {
  const date = new Date(dateString ? dateString.replace(' ', 'T') : new Date());
  const diffHours = differenceInHours(new Date(), date);

  if (diffHours < 1) return t('feed.justNow');
  if (diffHours < 24) {
    return formatDistanceToNowStrict(date, { addSuffix: true, locale: dateLocale });
  }
  if (diffHours < 24 * 7) {
    // Within the past week
    return formatDistanceToNowStrict(date, { addSuffix: true, locale: dateLocale });
  }
  // Older: show full date
  const day = date.getDate().toString().padStart(2, '0');
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const year = date.getFullYear();
  return `${day}.${month}.${year}`;
};

const isNewPost = (dateString) => {
  return differenceInHours(new Date(), new Date(dateString ? dateString.replace(' ', 'T') : new Date())) < 24;
};

const MAX_DESCRIPTION_LENGTH = 120;

// ─── Component ──────────────────────────────────────────────────────────────

function PostCard({ item, onPostUpdate, onPostDelete, currentUserRole, isVisible = true }) {
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const { colors, isDark } = useThemeColor();
  const { t, dateLocale } = useTranslation();

  const [isLiked, setIsLiked] = useState(Boolean(item.is_liked_by_me));
  const [likeCount, setLikeCount] = useState(parseInt(item.likes_count, 10) || 0);
  const [commentCount, setCommentCount] = useState(parseInt(item.comment_count, 10) || 0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const [isBuffering, setIsBuffering] = useState(true);

  const handlePlaybackStatusUpdate = useCallback((st) => {
    const nextBuffering = !st?.isLoaded || Boolean(st?.isBuffering);
    setIsBuffering((prev) => (prev === nextBuffering ? prev : nextBuffering));
  }, []);

  useEffect(() => {
    setIsLiked(Boolean(item.is_liked_by_me));
    setLikeCount(parseInt(item.likes_count, 10) || 0);
    setCommentCount(parseInt(item.comment_count, 10) || 0);
  }, [item.id, item.is_liked_by_me, item.likes_count, item.comment_count]);

  // ─── Animated values ──────────────────────────────────────────────────────
  const heartScale = useSharedValue(1);
  const floatingHeartOpacity = useSharedValue(0);
  const floatingHeartScale = useSharedValue(0.5);

  const heartAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: heartScale.value }],
  }));

  const floatingHeartStyle = useAnimatedStyle(() => ({
    opacity: floatingHeartOpacity.value,
    transform: [{ scale: floatingHeartScale.value }],
  }));

  // ─── Like logic ───────────────────────────────────────────────────────────
  const triggerLike = useCallback(() => {
    if (isLiked) return; // Don't re-trigger if already liked via double-tap

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    // Spring animation on heart icon
    heartScale.value = withSequence(
      withSpring(1.4, { damping: 4, stiffness: 300 }),
      withSpring(1, { damping: 6, stiffness: 200 })
    );

    // Floating heart animation
    floatingHeartOpacity.value = withSequence(
      withTiming(1, { duration: 100 }),
      withTiming(1, { duration: 500 }),
      withTiming(0, { duration: 300 })
    );
    floatingHeartScale.value = withSequence(
      withSpring(1.2, { damping: 5 }),
      withTiming(1.6, { duration: 600 })
    );

    setIsLiked(true);
    setLikeCount((c) => c + 1);
    api.post(`/api/posts/${item.id}/like`).catch(() => {
      setIsLiked(false);
      setLikeCount((c) => Math.max(0, c - 1));
    });
  }, [isLiked, item.id]);

  const handleLikeToggle = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const newLiked = !isLiked;

    heartScale.value = withSequence(
      withSpring(newLiked ? 1.4 : 0.8, { damping: 4, stiffness: 300 }),
      withSpring(1, { damping: 6 })
    );

    setIsLiked(newLiked);
    setLikeCount((c) => (newLiked ? c + 1 : Math.max(0, c - 1)));

    const call = newLiked
      ? api.post(`/api/posts/${item.id}/like`)
      : api.delete(`/api/posts/${item.id}/like`);

    call.catch(() => {
      setIsLiked(!newLiked);
      setLikeCount((c) => (newLiked ? Math.max(0, c - 1) : c + 1));
    });
  }, [isLiked, item.id]);

  // ─── Double-tap gesture (memoized so RNGH doesn't re-register native gesture on every render) ───
  const doubleTap = useMemo(
    () =>
      Gesture.Tap()
        .numberOfTaps(2)
        .onEnd(() => {
          runOnJS(triggerLike)();
        }),
    [triggerLike]
  );

  // ─── Other handlers ───────────────────────────────────────────────────────

  const handleShare = async () => {
    try {
      const descriptionSnippet = item.description
        ? (item.description.length > 100 ? `${item.description.substring(0, 100)}...` : item.description)
        : '';

      const shareMessage = descriptionSnippet
        ? t('feed.shareMessageWithSnippet', { snippet: descriptionSnippet })
        : t('feed.shareMessage');

      await Share.share({ message: shareMessage });
    } catch (error) {
      Alert.alert(t('common.error'), t('feed.shareError'));
    }
  };

  const handleDelete = () => {
    Alert.alert(t('feed.deleteTitle'), t('feed.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'), style: 'destructive', onPress: async () => {
          try {
            await api.delete(`/api/posts/${item.id}`);
            onPostDelete?.(item.id);
          } catch {
            Alert.alert(t('common.error'), t('feed.deleteError'));
          }
        },
      },
    ]);
  };

  const handleGoToComments = () => {
    navigation.navigate('Comments', {
      postId: item.id,
      onCommentAdded: () => setCommentCount((c) => c + 1),
    });
  };

  const cardWidth = width - 24;

  const handleImageScroll = (e) => {
    const index = Math.round(e.nativeEvent.contentOffset.x / cardWidth);
    setCurrentImageIndex(index);
  };

  const imageCount = Array.isArray(item.image_urls) ? item.image_urls.length : 0;
  const descriptionExists = item.description?.length > 0;
  const isLongText = descriptionExists && item.description.length > MAX_DESCRIPTION_LENGTH;
  const isNew = isNewPost(item.created_at);

  const styles = useMemo(() => createStyles(colors, isDark, cardWidth), [colors, isDark, cardWidth]);

  const isVideoUrl = (url) => {
    if (!url) return false;
    if (/\.(mp4|mov|m4v|webm)(\?.*)?$/i.test(url)) return true;
    if (item.description && /instagram\.com\/(reel|tv)\//i.test(item.description)) return true;
    return false;
  };

  const igMatch = item.instagram_url || item.description?.match(/https?:\/\/(www\.)?instagram\.com\/(p|reel|tv)\/[a-zA-Z0-9_\-\.]+/i)?.[0];

  const handleOpenInstagram = () => {
    if (igMatch) {
      Linking.openURL(igMatch).catch(() => {
        Alert.alert(t('common.error'), t('feed.instagramOpenError'));
      });
    }
  };

  const displayName = (igMatch || !item.creator_name) ? 'O.S.A.C.E.' : item.creator_name;

  return (
    <View style={styles.card}>

      {/* ── Header ── */}
      <View style={styles.header}>
        <View style={styles.headerInfo}>
          {/* Story ring around avatar if post is new (<24h) */}
          <View style={[styles.avatarWrapper, isNew && styles.avatarRing]}>
            <Image source={require('../../../assets/osace.png')} style={styles.avatar} />
          </View>
          <View style={styles.headerTextContainer}>
            <Text style={styles.creatorName}>{displayName}</Text>
            <Text style={styles.timestamp}>{formatRelativeDate(item.created_at, dateLocale, t)}</Text>
          </View>
        </View>

        {/* Instagram Badge */}
        {igMatch && (
          <TouchableOpacity onPress={handleOpenInstagram} style={styles.igBadge} activeOpacity={0.8}>
            <Ionicons name="logo-instagram" size={14} color="#E1306C" />
            <Text style={styles.igBadgeText}>Instagram</Text>
          </TouchableOpacity>
        )}

        {/* Admin / Coordinator actions */}
        {(currentUserRole === 'admin' || currentUserRole === 'coordonator') && (
          <View style={styles.adminActions}>
            <TouchableOpacity onPress={handleDelete}>
              <Ionicons name="trash-outline" size={22} color="#C0392B" />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* ── Image/Video carousel with double-tap to like ── */}
      {imageCount > 0 && (
        <View style={styles.imageWrapper}>
          <GestureDetector gesture={doubleTap}>
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={handleImageScroll}
              scrollEnabled={imageCount > 1}
              style={{ width: cardWidth }}
            >
              {item.image_urls.map((url, index) => {
                const isVideo = isVideoUrl(url);
                const mediaUri = isVideo && url.includes('/media/') && !url.endsWith('.mp4') ? `${url}.mp4` : url;

                // Lazy-mount slides outside [current - 1, current + 1] to cut carousel RAM by up to 75%
                if (Math.abs(index - currentImageIndex) > 1) {
                  return (
                    <View
                      key={index}
                      style={{
                        width: cardWidth,
                        height: cardWidth,
                        backgroundColor: isVideo ? '#000' : colors.card,
                      }}
                    />
                  );
                }

                return isVideo ? (
                  <View key={index} style={{ width: cardWidth, height: cardWidth, backgroundColor: '#000', overflow: 'hidden', justifyContent: 'center', alignItems: 'center' }}>
                    {/* Full uncropped video with Instagram-style autoplay */}
                    <Video
                      source={{ uri: mediaUri }}
                      style={{ width: '100%', height: '100%' }}
                      useNativeControls={false}
                      resizeMode={ResizeMode.CONTAIN}
                      isLooping
                      isMuted={isMuted}
                      shouldPlay={isVisible && index === currentImageIndex}
                      onPlaybackStatusUpdate={handlePlaybackStatusUpdate}
                      onError={(err) => console.warn(`[PostCard #${item.id} Video Error] URI: ${mediaUri} ->`, err)}
                    />

                    {/* Buffering Indicator */}
                    {isBuffering && isVisible && (
                      <View style={[StyleSheet.absoluteFillObject, { justifyContent: 'center', alignItems: 'center' }]} pointerEvents="none">
                        <ActivityIndicator size="small" color="#fff" />
                      </View>
                    )}

                    {/* Instagram-style Mute/Unmute toggle button */}
                    <TouchableOpacity
                      style={styles.muteButton}
                      onPress={() => setIsMuted(m => !m)}
                      activeOpacity={0.8}
                    >
                      <Ionicons name={isMuted ? 'volume-mute' : 'volume-high'} size={16} color="white" />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View key={index} style={{ width: cardWidth, height: cardWidth, backgroundColor: colors.card, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' }}>
                    {/* Blurred backdrop rendered ONLY for the active slide to cut GPU blur & decode cost */}
                    {index === currentImageIndex && (
                      <Image
                        source={{ uri: url }}
                        style={[StyleSheet.absoluteFillObject, { opacity: 0.45 }]}
                        blurRadius={12}
                        resizeMode="cover"
                        fadeDuration={Platform.OS === 'android' ? 0 : undefined}
                      />
                    )}
                    {/* Full uncropped photo */}
                    <Image
                      source={{ uri: url }}
                      style={{ width: '100%', height: '100%' }}
                      resizeMode="contain"
                      fadeDuration={Platform.OS === 'android' ? 0 : undefined}
                      onError={(e) => console.warn(`[PostCard #${item.id} Image Error] URL: ${url} ->`, e.nativeEvent?.error)}
                    />
                  </View>
                );
              })}
            </ScrollView>
          </GestureDetector>

          {/* Floating heart for double-tap feedback */}
          <Animated.View style={[styles.floatingHeart, floatingHeartStyle]} pointerEvents="none">
            <Ionicons name="heart" size={80} color="white" />
          </Animated.View>

          {/* Dot indicators — only if multiple images */}
          {imageCount > 1 && (
            <View style={styles.dotsContainer}>
              {item.image_urls.map((_, i) => (
                <View
                  key={i}
                  style={[
                    styles.dot,
                    i === currentImageIndex ? styles.dotActive : styles.dotInactive,
                  ]}
                />
              ))}
            </View>
          )}
        </View>
      )}

      {/* ── Action buttons ── */}
      <View style={styles.actionsRow}>
        <View style={styles.actionsLeft}>
          <TouchableOpacity onPress={handleLikeToggle} style={styles.actionButton}>
            <Animated.View style={heartAnimStyle}>
              <Ionicons
                name={isLiked ? 'heart' : 'heart-outline'}
                size={28}
                color={isLiked ? '#e74c3c' : colors.textPrimary}
              />
            </Animated.View>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleGoToComments} style={styles.actionButton}>
            <Ionicons name="chatbubble-outline" size={26} color={colors.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={handleShare} style={styles.actionButton}>
            <Ionicons name="share-social-outline" size={26} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>
        {/* Image counter badge on the right */}
        {imageCount > 1 && (
          <Text style={styles.imageCounter}>{currentImageIndex + 1}/{imageCount}</Text>
        )}
      </View>

      {/* ── Details: likes, description, comments ── */}
      <View style={styles.detailsContainer}>
        {likeCount > 0 && (
          <Text style={styles.likeCount}>
            {likeCount} {likeCount === 1 ? t('feed.likeSingular') : t('feed.likePlural')}
          </Text>
        )}

        {descriptionExists && (
          <>
            <Text style={styles.description}>
              <Text style={styles.creatorName}>{item.creator_name} </Text>
              {isLongText && !isExpanded
                ? `${item.description.substring(0, MAX_DESCRIPTION_LENGTH)}...`
                : item.description}
            </Text>
            {isLongText && (
              <TouchableOpacity onPress={() => setIsExpanded((v) => !v)}>
                <Text style={styles.showMoreButton}>
                  {isExpanded ? t('feed.showLess') : t('feed.showMore')}
                </Text>
              </TouchableOpacity>
            )}
          </>
        )}

        <TouchableOpacity onPress={handleGoToComments}>
          <Text style={styles.commentButtonText}>
            {commentCount > 0
              ? (commentCount === 1 ? t('feed.viewSingleComment') : t('feed.viewComments', { count: commentCount }))
              : t('feed.addCommentPrompt')}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default React.memo(PostCard);

// ─── Styles ──────────────────────────────────────────────────────────────────

const createStyles = (colors, isDark, cardWidth) => StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    marginHorizontal: 12,
    marginBottom: 16,
    borderRadius: 20,
    overflow: 'hidden',
    // Shadow
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: isDark ? 0.35 : 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    // Subtle border
    borderWidth: 1,
    borderColor: isDark ? colors.border : 'transparent',
  },

  // ── Header ──
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  headerInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarWrapper: {
    width: 44,
    height: 44,
    borderRadius: 22,
    marginRight: 10,
    justifyContent: 'center',
    alignItems: 'center',
    // Default: no ring
    borderWidth: 2,
    borderColor: 'transparent',
  },
  // Story-ring effect for posts < 24h old
  avatarRing: {
    borderWidth: 2.5,
    borderColor: '#f39c12',
    // Add a small gap between ring and avatar using padding + background
    padding: 2,
    backgroundColor: colors.card,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.border,
  },
  headerTextContainer: {
    flex: 1,
    marginRight: 8,
  },
  creatorName: {
    fontWeight: '700',
    fontSize: 14,
    color: colors.textPrimary,
  },
  timestamp: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  adminActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  actionButtonAdmin: {
    // just spacing
  },
  igBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: isDark ? 'rgba(225, 48, 108, 0.15)' : '#FDF2F8',
    borderColor: 'rgba(225, 48, 108, 0.3)',
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 14,
    marginRight: 8,
  },
  igBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#E1306C',
  },
  muteButton: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 30,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },

  // ── Image carousel ──
  imageWrapper: {
    width: cardWidth,
    aspectRatio: 1,
    backgroundColor: colors.background,
    position: 'relative',
    overflow: 'hidden',
  },
  floatingHeart: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    marginLeft: -40,
    marginTop: -40,
    zIndex: 10,
  },
  dotsContainer: {
    position: 'absolute',
    bottom: 12,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  dotActive: {
    backgroundColor: '#fff',
    width: 18,
    borderRadius: 4,
  },
  dotInactive: {
    backgroundColor: 'rgba(255,255,255,0.5)',
  },

  // ── Actions row ──
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  actionsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  actionButton: {
    padding: 6,
  },
  imageCounter: {
    fontSize: 13,
    color: colors.textSecondary,
    fontWeight: '600',
  },

  // ── Details ──
  detailsContainer: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    gap: 4,
  },
  likeCount: {
    fontWeight: '700',
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: 2,
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  showMoreButton: {
    color: colors.textSecondary,
    fontWeight: '600',
    fontSize: 13,
    marginTop: 2,
  },
  commentButtonText: {
    color: colors.textSecondary,
    fontWeight: '500',
    fontSize: 13,
    marginTop: 4,
  },
});