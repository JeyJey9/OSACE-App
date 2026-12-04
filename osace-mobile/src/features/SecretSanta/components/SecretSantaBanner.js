import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';

export default function SecretSantaBanner({ edition, onPress }) {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  if (!edition) return null;

  const statusKey =
    edition.status === 'drawn'
      ? 'secretSanta.banner.statusDrawn'
      : edition.status === 'finished'
      ? 'secretSanta.banner.statusFinished'
      : 'secretSanta.banner.statusRegistration';

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.85}>
      <View style={styles.iconBox}>
        <Ionicons name="gift" size={24} color="#fff" />
      </View>

      <View style={styles.content}>
        <View style={styles.topRow}>
          <Text style={styles.eyebrow}>{t('secretSanta.banner.badge')}</Text>
          <View style={styles.statusPill}>
            <Text style={styles.statusPillText}>{t(statusKey)}</Text>
          </View>
        </View>

        <Text style={styles.title} numberOfLines={1}>
          {edition.title || 'Secret Santa O.S.A.C.E.'}
        </Text>

        <View style={styles.bottomRow}>
          {edition.budget_text ? (
            <Text style={styles.metaText} numberOfLines={1}>
              {edition.budget_text} · {t('secretSanta.banner.tapHint')}
            </Text>
          ) : (
            <Text style={styles.metaText} numberOfLines={1}>
              {t('secretSanta.banner.tapHint')}
            </Text>
          )}
        </View>
      </View>

      <Ionicons name="chevron-forward" size={20} color={isDark ? '#fca5a5' : '#b91c1c'} />
    </TouchableOpacity>
  );
}

const createStyles = (colors, isDark) =>
  StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 16,
      padding: 13,
      marginBottom: 12,
      backgroundColor: isDark ? '#2a1215' : '#fef2f2',
      borderWidth: 1.5,
      borderColor: isDark ? 'rgba(248, 113, 113, 0.42)' : 'rgba(220, 38, 38, 0.28)',
      shadowColor: '#dc2626',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0.3 : 0.1,
      shadowRadius: 8,
      elevation: 3,
      gap: 12,
    },
    iconBox: {
      width: 46,
      height: 46,
      borderRadius: 14,
      backgroundColor: '#dc2626',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#dc2626',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.35,
      shadowRadius: 4,
      elevation: 3,
    },
    content: {
      flex: 1,
      minWidth: 0,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 3,
      flexWrap: 'wrap',
    },
    eyebrow: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.8,
      color: isDark ? '#fca5a5' : '#b91c1c',
    },
    statusPill: {
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.18)' : 'rgba(16, 185, 129, 0.14)',
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 8,
    },
    statusPillText: {
      fontSize: 10,
      fontWeight: '700',
      color: isDark ? '#34d399' : '#047857',
    },
    title: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    metaText: {
      fontSize: 12,
      color: isDark ? '#fecaca' : '#7f1d1d',
      marginTop: 2,
      fontWeight: '500',
    },
    bottomRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
  });
