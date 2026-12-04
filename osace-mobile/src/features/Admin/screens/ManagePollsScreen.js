import React, { useState, useCallback, useLayoutEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  RefreshControl,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import EmptyState from '../../../components/EmptyState';

export default function ManagePollsScreen() {
  const navigation = useNavigation();
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [polls, setPolls] = useState([]);
  const [filter, setFilter] = useState('active'); // 'active' | 'all'

  const [resultsModalVisible, setResultsModalVisible] = useState(false);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [selectedResults, setSelectedResults] = useState(null);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: t('polls.admin.screenTitle'),
      headerLeft: () => (
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={{ paddingHorizontal: 8, paddingVertical: 4 }}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
      ),
      headerRight: () => (
        <TouchableOpacity
          onPress={() => navigation.navigate('PollForm', {})}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            backgroundColor: colors.primary,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 10,
          }}
          activeOpacity={0.8}
        >
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={{ color: '#fff', fontSize: 12.5, fontWeight: '800' }}>
            {t('polls.admin.createBtn')}
          </Text>
        </TouchableOpacity>
      ),
    });
  }, [navigation, colors.textPrimary, colors.primary, t]);

  const fetchPolls = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/api/polls/admin');
      setPolls(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      fetchPolls(false);
    }, [fetchPolls])
  );

  const handleToggleActive = async (poll, nextActive) => {
    try {
      Haptics.selectionAsync();
    } catch {}
    setPolls((prev) => prev.map((p) => (p.id === poll.id ? { ...p, is_active: nextActive } : p)));
    try {
      const res = await api.put(`/api/polls/admin/${poll.id}`, { is_active: nextActive });
      setPolls((prev) => prev.map((p) => (p.id === poll.id ? res.data : p)));
    } catch (err) {
      setPolls((prev) => prev.map((p) => (p.id === poll.id ? poll : p)));
      Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
    }
  };

  const handleToggleClosed = async (poll) => {
    const nextClosed = !poll.is_closed;
    try {
      const res = await api.put(`/api/polls/admin/${poll.id}`, { is_closed: nextClosed });
      setPolls((prev) => prev.map((p) => (p.id === poll.id ? res.data : p)));
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
    }
  };

  const handleDelete = (poll) => {
    Alert.alert(t('polls.admin.deleteTitle'), t('polls.admin.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/api/polls/admin/${poll.id}`);
            setPolls((prev) => prev.filter((p) => p.id !== poll.id));
            Toast.show({ type: 'success', text1: t('polls.admin.deletedMsg') });
          } catch (err) {
            Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
          }
        },
      },
    ]);
  };

  const openResults = async (poll) => {
    setResultsModalVisible(true);
    setResultsLoading(true);
    setSelectedResults(poll);
    try {
      const res = await api.get(`/api/polls/admin/${poll.id}/results`);
      setSelectedResults(res.data);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
    } finally {
      setResultsLoading(false);
    }
  };

  const visiblePolls = useMemo(() => {
    if (filter === 'active') return polls.filter((p) => p.is_active);
    return polls;
  }, [polls, filter]);

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  return (
    <ScreenContainer scrollable={false}>
      {/* Filter Pills */}
      <View style={styles.filterRow}>
        {['active', 'all'].map((f) => {
          const active = filter === f;
          return (
            <TouchableOpacity
              key={f}
              style={[styles.filterBtn, active && styles.filterBtnActive]}
              onPress={() => setFilter(f)}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {f === 'active' ? t('polls.admin.filterActive') : t('polls.admin.filterAll')}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={visiblePolls}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={{ padding: 16, paddingBottom: 40, flexGrow: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchPolls(true);
              }}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={() => (
            <EmptyState
              illustration="no_results"
              title={t('polls.admin.emptyTitle')}
              subtitle={t('polls.admin.emptySub')}
            />
          )}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.question}>{item.question}</Text>
                  <Text style={styles.meta}>
                    {item.total_voters === 1
                      ? t('polls.feed.votersCountOne')
                      : t('polls.feed.votersCountMany', { count: item.total_voters || 0 })}
                    {' · '}
                    {item.is_anonymous ? t('polls.feed.anonymousTag') : t('polls.feed.publicTag')}
                    {' · '}
                    {item.effective_closed ? t('polls.feed.closedBadge') : t('polls.feed.openBadge')}
                  </Text>
                </View>

                <Switch
                  value={!!item.is_active}
                  onValueChange={(val) => handleToggleActive(item, val)}
                  trackColor={{ false: isDark ? '#334155' : '#cbd5e1', true: '#10b981' }}
                  thumbColor="#fff"
                />
              </View>

              <View style={styles.actionsBar}>
                <TouchableOpacity style={styles.chipBtn} onPress={() => openResults(item)}>
                  <Ionicons name="stats-chart-outline" size={15} color={colors.primary} />
                  <Text style={[styles.chipText, { color: colors.primary }]}>
                    {t('polls.admin.resultsBtn')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.chipBtn} onPress={() => handleToggleClosed(item)}>
                  <Ionicons
                    name={item.is_closed ? 'lock-open-outline' : 'lock-closed-outline'}
                    size={15}
                    color="#f59e0b"
                  />
                  <Text style={[styles.chipText, { color: '#f59e0b' }]}>
                    {item.is_closed ? t('polls.admin.reopenBtn') : t('polls.admin.closeBtn')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.chipBtn}
                  onPress={() => navigation.navigate('PollForm', { pollToEdit: item })}
                >
                  <Ionicons name="create-outline" size={15} color={colors.textSecondary} />
                  <Text style={[styles.chipText, { color: colors.textSecondary }]}>
                    {t('common.edit')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.chipBtn} onPress={() => handleDelete(item)}>
                  <Ionicons name="trash-outline" size={15} color="#ef4444" />
                </TouchableOpacity>
              </View>
            </View>
          )}
        />
      )}

      {/* Results Modal */}
      <Modal
        visible={resultsModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setResultsModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('polls.admin.resultsModalTitle')}</Text>
              <TouchableOpacity onPress={() => setResultsModalVisible(false)} hitSlop={8}>
                <Ionicons name="close-circle" size={26} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {resultsLoading ? (
              <ActivityIndicator size="large" color={colors.primary} style={{ marginVertical: 40 }} />
            ) : selectedResults ? (
              <ScrollView showsVerticalScrollIndicator={false}>
                <Text style={styles.modalQuestion}>{selectedResults.question}</Text>
                {selectedResults.is_anonymous && (
                  <Text style={styles.anonNotice}>{t('polls.admin.anonymousNotice')}</Text>
                )}

                {selectedResults.total_voters === 0 ? (
                  <Text style={styles.noVotesText}>{t('polls.admin.noVotesYet')}</Text>
                ) : null}

                {(selectedResults.options || []).map((opt) => (
                  <View key={opt.id} style={styles.resItem}>
                    <View style={styles.resRow}>
                      <Text style={styles.resLabel}>{opt.label}</Text>
                      <Text style={styles.resCount}>
                        {opt.percentage ?? 0}% ({opt.vote_count ?? 0})
                      </Text>
                    </View>
                    <View style={styles.resTrack}>
                      <View
                        style={[
                          styles.resBar,
                          { width: `${Math.max(0, Math.min(100, opt.percentage ?? 0))}%` },
                        ]}
                      />
                    </View>
                    {!selectedResults.is_anonymous && Array.isArray(opt.voters) && opt.voters.length > 0 && (
                      <Text style={styles.votersList}>
                        {opt.voters
                          .map((v) => `${v.first_name || ''} ${v.last_name || ''}`.trim() || v.display_name)
                          .join(', ')}
                      </Text>
                    )}
                  </View>
                ))}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const createStyles = (colors, isDark) =>
  StyleSheet.create({
    centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    filterRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12 },
    filterBtn: {
      flex: 1,
      paddingVertical: 9,
      borderRadius: 12,
      alignItems: 'center',
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#e2e8f0',
    },
    filterBtnActive: { backgroundColor: colors.primary },
    filterText: { fontSize: 13.5, fontWeight: '700', color: colors.textSecondary },
    filterTextActive: { color: '#fff' },
    card: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 15,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
    },
    cardTop: { flexDirection: 'row', alignItems: 'center' },
    question: { fontSize: 15.5, fontWeight: '800', color: colors.textPrimary },
    meta: { fontSize: 12, color: colors.textSecondary, marginTop: 4 },
    actionsBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 12,
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
      flexWrap: 'wrap',
    },
    chipBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 10,
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
    },
    chipText: { fontSize: 12.5, fontWeight: '700' },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.55)',
      justifyContent: 'flex-end',
    },
    modalSheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 20,
      maxHeight: '80%',
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    modalTitle: { fontSize: 18, fontWeight: '900', color: colors.textPrimary },
    modalQuestion: { fontSize: 16, fontWeight: '800', color: colors.textPrimary, marginBottom: 8 },
    anonNotice: {
      fontSize: 12,
      color: colors.textSecondary,
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f1f5f9',
      padding: 10,
      borderRadius: 10,
      marginBottom: 12,
    },
    noVotesText: { fontSize: 13, color: colors.textSecondary, marginBottom: 10 },
    resItem: { marginBottom: 14 },
    resRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginBottom: 5 },
    resLabel: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, flex: 1 },
    resCount: { fontSize: 13, fontWeight: '800', color: colors.primary },
    resTrack: {
      height: 10,
      borderRadius: 5,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
      overflow: 'hidden',
    },
    resBar: { height: '100%', backgroundColor: colors.primary, borderRadius: 5 },
    votersList: { fontSize: 12, color: colors.textSecondary, marginTop: 5, lineHeight: 17 },
  });
