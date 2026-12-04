import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { format } from 'date-fns';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';

export function PollFeedCard({ poll, isVerified, onPollUpdated, onPressVerify }) {
  const { colors, isDark } = useThemeColor();
  const { t, dateLocale } = useTranslation();

  const [selectedIds, setSelectedIds] = useState(poll.my_votes || []);
  const [editingVote, setEditingVote] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSelectedIds(poll.my_votes || []);
    setEditingVote(false);
  }, [poll.id, poll.has_voted, poll.my_votes]);

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const showVotingControls =
    isVerified &&
    !poll.effective_closed &&
    (!poll.has_voted || editingVote);

  const showResults = !showVotingControls && poll.can_see_results;

  const toggleOption = (optionId) => {
    if (!showVotingControls || submitting) return;
    try {
      Haptics.selectionAsync();
    } catch {}
    if (poll.allow_multiple) {
      setSelectedIds((prev) =>
        prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId]
      );
    } else {
      setSelectedIds([optionId]);
    }
  };

  const handleSubmitVote = async () => {
    if (selectedIds.length === 0) {
      Alert.alert(t('common.attention'), t('polls.feed.selectOption'));
      return;
    }
    setSubmitting(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}

    try {
      const res = await api.post(`/api/polls/${poll.id}/vote`, {
        option_ids: selectedIds,
      });
      if (res.data?.poll) {
        onPollUpdated?.(res.data.poll);
      }
      setEditingVote(false);
      Toast.show({
        type: 'success',
        text1: t('polls.feed.voteSaved'),
      });
    } catch (err) {
      if (err.response?.data?.error === 'student_not_verified') {
        Alert.alert(t('common.verificationGate.title'), t('polls.feed.verifyToVote'));
      } else {
        Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const closesLabel = poll.closes_at
    ? format(new Date(String(poll.closes_at).replace(' ', 'T')), 'dd MMM HH:mm', { locale: dateLocale })
    : null;

  const voterCountText =
    poll.total_voters === 1
      ? t('polls.feed.votersCountOne')
      : t('polls.feed.votersCountMany', { count: poll.total_voters || 0 });

  return (
    <View style={styles.card}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.eyebrowRow}>
          <Ionicons name="bar-chart" size={14} color={colors.primary} />
          <Text style={styles.eyebrow}>{t('polls.feed.sectionTitle')}</Text>
        </View>
        <View
          style={[
            styles.statusBadge,
            poll.effective_closed ? styles.statusClosed : styles.statusOpen,
          ]}
        >
          <Text
            style={[
              styles.statusText,
              { color: poll.effective_closed ? '#ef4444' : '#10b981' },
            ]}
          >
            {poll.effective_closed ? t('polls.feed.closedBadge') : t('polls.feed.openBadge')}
          </Text>
        </View>
      </View>

      <Text style={styles.question}>{poll.question}</Text>
      {!!poll.description && <Text style={styles.description}>{poll.description}</Text>}

      {/* Options */}
      <View style={styles.optionsList}>
        {(poll.options || []).map((opt) => {
          const isChosen = (poll.my_votes || []).includes(opt.id);
          const isSelected = selectedIds.includes(opt.id);
          const pct = opt.percentage ?? 0;

          if (showResults) {
            return (
              <View
                key={opt.id}
                style={[styles.resultRow, isChosen && styles.resultRowChosen]}
              >
                <View
                  style={[
                    styles.resultFill,
                    {
                      width: `${Math.max(0, Math.min(100, pct))}%`,
                      backgroundColor: isChosen
                        ? colors.primary + (isDark ? '38' : '24')
                        : isDark
                        ? 'rgba(255,255,255,0.08)'
                        : 'rgba(0,0,0,0.06)',
                    },
                  ]}
                />
                <View style={styles.resultContent}>
                  <View style={styles.resultLeft}>
                    {isChosen && (
                      <Ionicons
                        name="checkmark-circle"
                        size={16}
                        color={colors.primary}
                        style={{ marginRight: 6 }}
                      />
                    )}
                    <Text
                      style={[
                        styles.optionLabel,
                        isChosen && { fontWeight: '800', color: colors.primary },
                      ]}
                      numberOfLines={2}
                    >
                      {opt.label}
                    </Text>
                  </View>
                  <Text style={styles.pctText}>
                    {pct}% ({opt.vote_count ?? 0})
                  </Text>
                </View>
              </View>
            );
          }

          return (
            <TouchableOpacity
              key={opt.id}
              style={[
                styles.optionBtn,
                isSelected && styles.optionBtnSelected,
                !isVerified && styles.optionBtnDisabled,
              ]}
              onPress={() => toggleOption(opt.id)}
              disabled={!showVotingControls}
              activeOpacity={0.75}
            >
              <Ionicons
                name={
                  poll.allow_multiple
                    ? isSelected
                      ? 'checkbox'
                      : 'square-outline'
                    : isSelected
                    ? 'radio-button-on'
                    : 'radio-button-off'
                }
                size={20}
                color={isSelected ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.optionLabel,
                  isSelected && { color: colors.primary, fontWeight: '700' },
                ]}
              >
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Verification Gate for Unverified Users */}
      {!isVerified && !poll.effective_closed && (
        <View style={styles.gateRow}>
          <Ionicons name="lock-closed" size={15} color="#ea580c" />
          <Text style={styles.gateText}>{t('polls.feed.verifyToVote')}</Text>
          <TouchableOpacity style={styles.gateBtn} onPress={onPressVerify}>
            <Text style={styles.gateBtnText}>{t('polls.feed.verifyBtn')}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Vote Action Buttons */}
      {showVotingControls && (
        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={[
              styles.voteBtn,
              (selectedIds.length === 0 || submitting) && { opacity: 0.55 },
            ]}
            onPress={handleSubmitVote}
            disabled={selectedIds.length === 0 || submitting}
            activeOpacity={0.85}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.voteBtnText}>{t('polls.feed.submitVote')}</Text>
            )}
          </TouchableOpacity>

          {editingVote && (
            <TouchableOpacity
              style={styles.cancelChangeBtn}
              onPress={() => {
                setSelectedIds(poll.my_votes || []);
                setEditingVote(false);
              }}
            >
              <Text style={styles.cancelChangeText}>{t('polls.feed.cancelChange')}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Footer metadata */}
      <View style={styles.footerRow}>
        <Text style={styles.metaText}>
          {voterCountText}
          {' · '}
          {poll.is_anonymous ? t('polls.feed.anonymousTag') : t('polls.feed.publicTag')}
          {poll.allow_multiple ? ` · ${t('polls.feed.multipleTag')}` : ''}
        </Text>

        {isVerified && poll.has_voted && poll.allow_vote_change && !poll.effective_closed && !editingVote && (
          <TouchableOpacity onPress={() => setEditingVote(true)}>
            <Text style={styles.changeVoteLink}>{t('polls.feed.changeVote')}</Text>
          </TouchableOpacity>
        )}
      </View>

      {!!closesLabel && !poll.effective_closed && (
        <Text style={styles.closesText}>
          {t('polls.feed.closesAt', { date: closesLabel })}
        </Text>
      )}
    </View>
  );
}

export function ActivePollsSection({ polls, isVerified, onPollUpdated, onPressVerify }) {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (activeIndex >= (polls?.length || 0)) {
      setActiveIndex(0);
    }
  }, [polls?.length, activeIndex]);

  if (!Array.isArray(polls) || polls.length === 0) return null;

  const currentPoll = polls[activeIndex] || polls[0];

  return (
    <View style={{ marginBottom: 12 }}>
      {polls.length > 1 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, paddingHorizontal: 2 }}>
          <Text style={{ fontSize: 11, fontWeight: '800', color: colors.textSecondary }}>
            {t('polls.feed.morePollsHint', { current: activeIndex + 1, total: polls.length })}
          </Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <TouchableOpacity
              onPress={() => setActiveIndex((i) => (i - 1 + polls.length) % polls.length)}
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="chevron-back" size={16} color={colors.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setActiveIndex((i) => (i + 1) % polls.length)}
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="chevron-forward" size={16} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      <PollFeedCard
        poll={currentPoll}
        isVerified={isVerified}
        onPollUpdated={onPollUpdated}
        onPressVerify={onPressVerify}
      />
    </View>
  );
}

const createStyles = (colors, isDark) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 15,
      borderWidth: 1.5,
      borderColor: isDark ? 'rgba(59, 130, 246, 0.35)' : 'rgba(21, 102, 185, 0.2)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0.25 : 0.07,
      shadowRadius: 8,
      elevation: 3,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8,
    },
    eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    eyebrow: {
      fontSize: 10.5,
      fontWeight: '800',
      letterSpacing: 0.7,
      color: colors.primary,
    },
    statusBadge: {
      paddingHorizontal: 8,
      paddingVertical: 2.5,
      borderRadius: 10,
    },
    statusOpen: { backgroundColor: 'rgba(16, 185, 129, 0.14)' },
    statusClosed: { backgroundColor: 'rgba(239, 68, 68, 0.14)' },
    statusText: { fontSize: 10.5, fontWeight: '800' },
    question: { fontSize: 16, fontWeight: '800', color: colors.textPrimary, lineHeight: 22 },
    description: { fontSize: 13, color: colors.textSecondary, marginTop: 4, lineHeight: 18 },
    optionsList: { marginTop: 12, gap: 8 },
    optionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 11,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
    },
    optionBtnSelected: {
      backgroundColor: colors.primary + (isDark ? '22' : '12'),
      borderColor: colors.primary,
    },
    optionBtnDisabled: { opacity: 0.8 },
    optionLabel: { fontSize: 14, color: colors.textPrimary, fontWeight: '600', flex: 1 },
    resultRow: {
      position: 'relative',
      overflow: 'hidden',
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
    },
    resultRowChosen: {
      borderColor: colors.primary,
    },
    resultFill: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      borderRadius: 11,
    },
    resultContent: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 11,
      paddingHorizontal: 12,
      gap: 8,
    },
    resultLeft: { flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0 },
    pctText: { fontSize: 12.5, fontWeight: '800', color: colors.textSecondary },
    gateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 12,
      backgroundColor: isDark ? 'rgba(234, 88, 12, 0.16)' : '#fff7ed',
      borderRadius: 10,
      padding: 10,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(251, 146, 60, 0.35)' : '#fed7aa',
    },
    gateText: { flex: 1, fontSize: 12, fontWeight: '600', color: isDark ? '#fdba74' : '#9a3412' },
    gateBtn: {
      backgroundColor: '#ea580c',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
    },
    gateBtnText: { color: '#fff', fontSize: 11.5, fontWeight: '800' },
    actionsRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
    voteBtn: {
      flex: 1,
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 11,
      alignItems: 'center',
    },
    voteBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
    cancelChangeBtn: {
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
      justifyContent: 'center',
    },
    cancelChangeText: { fontSize: 13, fontWeight: '700', color: colors.textSecondary },
    footerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 12,
      gap: 8,
    },
    metaText: { fontSize: 11.5, color: colors.textSecondary, fontWeight: '600', flex: 1 },
    changeVoteLink: { fontSize: 12, fontWeight: '800', color: colors.primary },
    closesText: { fontSize: 11, color: colors.textSecondary, marginTop: 4 },
  });
