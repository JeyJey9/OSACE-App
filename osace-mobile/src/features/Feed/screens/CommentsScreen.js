import React, { useState, useCallback, useRef, useLayoutEffect, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  Platform,
} from 'react-native';
import KeyboardAwareView from '../../../components/layout/KeyboardAwareView';
import { useRoute, useFocusEffect, useNavigation } from '@react-navigation/native';
import api from '../../../services/api';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatDistanceToNow } from 'date-fns';
import { useAuth } from '../../Auth/AuthContext';
import { useTranslation } from '../../../i18n/LanguageContext';

import { useThemeColor } from '../../../constants/useThemeColor';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import FramedAvatar from '../../Cosmetics/components/FramedAvatar';
import ProfileTitlePill from '../../Cosmetics/components/ProfileTitlePill';

const CommentItem = React.memo(function CommentItem({ item, styles, colors, onProfilePress, onMenuPress, dateLocale, t }) {
  return (
    <View style={styles.commentContainer}>
      <TouchableOpacity onPress={() => onProfilePress(item.user_id)}>
        <FramedAvatar
          uri={item.avatar_url}
          size={36}
          borderRadius={18}
          frame={item.avatar_frame || item.avatar_frame_key}
          showFrameBadge={false}
          animated={false}
          fallbackIcon="person"
          fallbackIconSize={17}
          fallbackColor={colors.textSecondary}
          fallbackBg={colors.border + '40'}
          innerBg={colors.card}
        />
      </TouchableOpacity>

      <View style={styles.commentContentWrapper}>
        <View style={styles.commentHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, flexWrap: 'wrap', gap: 5, marginRight: 8 }}>
            <TouchableOpacity onPress={() => onProfilePress(item.user_id)} style={{ flexShrink: 1 }}>
              <Text style={styles.commentName} numberOfLines={1}>{item.display_name}</Text>
            </TouchableOpacity>
            {(item.profile_title || item.profile_title_key) && (
              <ProfileTitlePill
                title={item.profile_title || item.profile_title_key}
                size="xs"
              />
            )}
            <Text style={styles.commentTime} numberOfLines={1}>
              • {item.created_at ? formatDistanceToNow(new Date(String(item.created_at).replace(' ', 'T')), { addSuffix: true, locale: dateLocale }) : t('feed.comments.now')}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => onMenuPress(item)}
            style={styles.menuDotsButton}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="ellipsis-vertical" size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
        <Text style={styles.commentContent}>{item.content}</Text>
      </View>
    </View>
  );
});

export default function CommentsScreen() {
  const route = useRoute();
  const navigation = useNavigation();
  const { postId, onCommentAdded } = route.params;
  const { user } = useAuth();

  const { colors, isDark } = useThemeColor();
  const { t, dateLocale } = useTranslation();
  const insets = useSafeAreaInsets();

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

  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [selectedComment, setSelectedComment] = useState(null);
  const flatListRef = useRef(null);

  const isManager = user?.role === 'admin' || user?.role === 'coordonator';

  const fetchComments = async () => {
    try {
      const response = await api.get(`/api/posts/${postId}/comments`);
      setComments(response.data);
    } catch (error) {
      Alert.alert(t('common.error'), t('feed.comments.loadError'));
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(useCallback(() => { fetchComments(); }, [postId]));

  const handleSendComment = async () => {
    if (newComment.trim() === '' || sending) return;
    setSending(true);
    try {
      const response = await api.post(`/api/posts/${postId}/comments`, {
        content: newComment.trim()
      });
      setComments(prevComments => [...prevComments, response.data]);
      setNewComment('');
      if (onCommentAdded) onCommentAdded();
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 200);
    } catch (error) {
      Alert.alert(t('common.error'), t('feed.comments.sendError'));
    } finally {
      setSending(false);
    }
  };

  // ── Menu Handlers ──
  const openMenu = (comment) => {
    setSelectedComment(comment);
    setMenuVisible(true);
  };

  const closeMenu = () => {
    setMenuVisible(false);
    setSelectedComment(null);
  };

  const handleDeleteComment = () => {
    const target = selectedComment;
    if (!target) return;
    closeMenu();
    Alert.alert(
      t('feed.comments.deleteTitle'),
      t('feed.comments.deleteConfirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'), style: 'destructive', onPress: async () => {
            try {
              await api.delete(`/api/posts/comments/${target.id}`);
              setComments(prev => prev.filter(c => c.id !== target.id));
            } catch (err) {
              Alert.alert(t('common.error'), err.response?.data?.error || t('feed.comments.deleteError'));
            }
          }
        },
      ]
    );
  };

  const handleReportComment = async () => {
    const target = selectedComment;
    if (!target) return;
    closeMenu();
    try {
      await api.post(`/api/posts/comments/${target.id}/report`);
      Alert.alert(t('feed.comments.reportSuccessTitle'), t('feed.comments.reportSuccessBody'));
    } catch (error) {
      if (error.response?.status === 400) {
        Alert.alert(t('feed.comments.infoTitle'), error.response.data.error);
      } else {
        Alert.alert(t('common.error'), t('feed.comments.reportError'));
      }
    }
  };

  const handleBlockUser = () => {
    const target = selectedComment;
    if (!target) return;
    closeMenu();
    const userName = target.display_name || t('feed.comments.thisUserFallback');
    Alert.alert(
      t('feed.comments.blockTitle'),
      t('feed.comments.blockConfirm', { name: userName }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('feed.comments.blockAction'), style: 'destructive', onPress: async () => {
            try {
              await api.post(`/api/posts/users/${target.user_id}/block`);
              // Re-fetch comments so blocked user's comments disappear
              fetchComments();
              Alert.alert(t('feed.comments.blockSuccessTitle'), t('feed.comments.blockSuccessBody', { name: userName }));
            } catch {
              Alert.alert(t('common.error'), t('feed.comments.blockError'));
            }
          }
        },
      ]
    );
  };

  const styles = useMemo(() => createStyles(colors, isDark, insets), [colors, isDark, insets]);
  const currentUserId = Number(user?.userId ?? user?.id);
  const isOwnComment = Boolean(
    selectedComment && currentUserId && Number(selectedComment.user_id) === currentUserId
  );

  const handleProfilePress = useCallback((userId) => {
    navigation.navigate('PublicProfile', { userId });
  }, [navigation]);

  const handleMenuPress = useCallback((comment) => {
    setSelectedComment(comment);
    setMenuVisible(true);
  }, []);

  const renderCommentItem = useCallback(
    ({ item }) => (
      <CommentItem
        item={item}
        styles={styles}
        colors={colors}
        onProfilePress={handleProfilePress}
        onMenuPress={handleMenuPress}
        dateLocale={dateLocale}
        t={t}
      />
    ),
    [styles, colors, handleProfilePress, handleMenuPress, dateLocale, t]
  );

  if (loading) return <ScreenContainer loading={true} />;

  return (
    <View style={styles.mainContainer}>
      <KeyboardAwareView style={{ flex: 1 }}>
        <FlatList
          ref={flatListRef}
          data={comments}
          showsVerticalScrollIndicator={false}
          renderItem={renderCommentItem}
          keyExtractor={(item) => item.id.toString()}
          windowSize={7}
          initialNumToRender={12}
          maxToRenderPerBatch={8}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={Platform.OS === 'android'}
          contentContainerStyle={styles.listContainer}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="chatbubbles-outline" size={48} color={colors.border} style={{ marginBottom: 10 }} />
              <Text style={styles.emptyText}>{t('feed.comments.empty')}</Text>
            </View>
          }
        />

        <View style={styles.inputBar}>
          <View style={styles.inputWrapper}>
            <TextInput
              style={styles.textInput}
              value={newComment}
              onChangeText={setNewComment}
              placeholder={t('feed.comments.placeholder')}
              placeholderTextColor={colors.textSecondary}
              multiline
              maxLength={500}
              keyboardAppearance={isDark ? 'dark' : 'light'}
            />
            <TouchableOpacity
              style={styles.sendButton}
              onPress={handleSendComment}
              disabled={sending || !newComment.trim()}
            >
              {sending ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Ionicons
                  name="paper-plane"
                  size={24}
                  color={newComment.trim() ? colors.primary : colors.textSecondary}
                />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAwareView>

      {/* ── Action Menu Modal ── */}
      <Modal
        visible={menuVisible}
        transparent
        animationType="fade"
        onRequestClose={closeMenu}
      >
        <Pressable style={styles.modalOverlay} onPress={closeMenu}>
          <View style={styles.modalContent}>
            <View style={styles.modalHandle} />

            {/* Delete — for comment author or admin/coordinator */}
            {(isManager || isOwnComment) && (
              <>
                <TouchableOpacity style={styles.modalOption} onPress={handleDeleteComment}>
                  <View style={[styles.modalIconWrap, { backgroundColor: 'rgba(231, 76, 60, 0.1)' }]}>
                    <Ionicons name="trash-outline" size={20} color="#E74C3C" />
                  </View>
                  <Text style={[styles.modalOptionText, { color: '#E74C3C' }]}>{t('feed.comments.deleteOption')}</Text>
                </TouchableOpacity>
                <View style={styles.modalDivider} />
              </>
            )}

            {/* Report — hidden on own comments */}
            {!isOwnComment && (
              <>
                <TouchableOpacity style={styles.modalOption} onPress={handleReportComment}>
                  <View style={[styles.modalIconWrap, { backgroundColor: 'rgba(243, 156, 18, 0.1)' }]}>
                    <Ionicons name="flag-outline" size={20} color="#f39c12" />
                  </View>
                  <Text style={styles.modalOptionText}>{t('feed.comments.reportOption')}</Text>
                </TouchableOpacity>
                <View style={styles.modalDivider} />
              </>
            )}

            {/* Block — hidden on own comments */}
            {!isOwnComment && (
              <>
                <TouchableOpacity style={styles.modalOption} onPress={handleBlockUser}>
                  <View style={[styles.modalIconWrap, { backgroundColor: 'rgba(231, 76, 60, 0.1)' }]}>
                    <Ionicons name="ban-outline" size={20} color="#C0392B" />
                  </View>
                  <Text style={styles.modalOptionText}>
                    {t('feed.comments.blockOption', { name: selectedComment?.display_name || t('feed.comments.userFallback') })}
                  </Text>
                </TouchableOpacity>
                <View style={styles.modalDivider} />
              </>
            )}

            {/* Cancel */}
            <TouchableOpacity style={styles.modalOption} onPress={closeMenu}>
              <View style={[styles.modalIconWrap, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f0f0f5' }]}>
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </View>
              <Text style={[styles.modalOptionText, { color: colors.textSecondary }]}>{t('common.cancel')}</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const createStyles = (colors, isDark, insets) => StyleSheet.create({
  mainContainer: { flex: 1, backgroundColor: colors.background },
  listContainer: { paddingHorizontal: 20, paddingTop: 15, paddingBottom: 30, flexGrow: 1 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', marginTop: 80 },
  emptyText: { fontSize: 15, color: colors.textSecondary, textAlign: 'center', fontWeight: '500' },

  commentContainer: { flexDirection: 'row', marginBottom: 20, alignItems: 'flex-start' },
  commentAvatar: { width: 40, height: 40, borderRadius: 20, marginRight: 12, backgroundColor: colors.border },
  commentAvatarPlaceholder: { width: 40, height: 40, borderRadius: 20, marginRight: 12, backgroundColor: isDark ? colors.card : '#f0f0f0', justifyContent: 'center', alignItems: 'center' },

  commentContentWrapper: { flex: 1, justifyContent: 'center' },
  commentHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  commentName: { fontWeight: '700', fontSize: 14, color: colors.textPrimary },
  commentTime: { fontSize: 12, color: colors.textSecondary, marginLeft: 4, flexShrink: 0, minWidth: 100 },
  commentContent: { fontSize: 15, color: colors.textPrimary, lineHeight: 22 },

  menuDotsButton: {
    paddingLeft: 8,
    paddingVertical: 2,
  },

  inputBar: {
    paddingHorizontal: 15,
    paddingVertical: 10,
    paddingBottom: Math.max(insets?.bottom || 0, 10),
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.border
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: isDark ? colors.card : '#f0f2f5', // Culoare standard tip Facebook pentru input
    borderRadius: 20,
    borderWidth: isDark ? 1 : 0,
    borderColor: colors.border,
    paddingHorizontal: 15,
    paddingVertical: 5,
  },
  textInput: {
    flex: 1,
    fontSize: 16,
    color: colors.textPrimary,
    maxHeight: 120,
    paddingTop: 10,
    paddingBottom: 10,
  },
  sendButton: {
    padding: 8,
    marginLeft: 5,
    marginBottom: 2 // Aliniere frumoasă jos
  },

  // ── Modal Styles ──
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: Math.max(insets?.bottom || 0, 20),
    paddingTop: 12,
    paddingHorizontal: 16,
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: 16,
  },
  modalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 4,
  },
  modalIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  modalOptionText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.textPrimary,
    flex: 1,
  },
  modalDivider: {
    height: 1,
    backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f0f0f5',
    marginHorizontal: 4,
  },
});