import React, { useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import api from '../../../../services/api';
import Ionicons from '@expo/vector-icons/Ionicons';
import ScreenContainer from '../../../../components/layout/ScreenContainer'; 
import { useThemeColor } from '../../../../constants/useThemeColor';
import { useTranslation } from '../../../../i18n/LanguageContext';
import EmptyState from '../../../../components/EmptyState';

const RULE_KEYS = new Set([
  'manual',
  'total_events',
  'total_hours',
  'category_count',
  'category_hours',
  'monthly_events',
  'weekly_hours',
  'perfect_streak',
  'evening_events',
  'diversified',
  'night_owl',
  'early_bird',
  'quick_register',
]);

export default function ManageBadgesScreen() {
  const navigation = useNavigation();
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const [badges, setBadges] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchBadges = async () => {
    try {
      setLoading(true);
      const response = await api.get('/api/admin/badges'); 
      setBadges(response.data);
    } catch (error) {
      Alert.alert(t('common.error'), t('admin.badges.manage.loadError'));
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchBadges();
    }, [])
  );

  React.useLayoutEffect(() => {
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
      headerRight: () => (
        <TouchableOpacity 
          onPress={() => navigation.navigate('BadgeForm', { onGoBack: fetchBadges })}
          activeOpacity={0.7}
          style={{ 
            paddingHorizontal: 8,
            paddingVertical: 4,
            justifyContent: 'center',
            alignItems: 'center',
            marginRight: 5,
          }}
        >
          <Ionicons name="add" size={28} color={colors.primary} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, colors.primary, colors.textPrimary]);

  const handleDelete = (id, name) => {
    Alert.alert(
      t('admin.badges.manage.deleteTitle'),
      t('admin.badges.manage.deleteBody', { name }),
      [
        { text: t('common.cancel'), style: "cancel" },
        { 
          text: t('common.delete'), 
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/admin/badges/${id}`);
              fetchBadges();
            } catch (error) {
              Alert.alert(t('common.error'), error.response?.data?.error || t('admin.badges.manage.deleteError'));
            }
          } 
        }
      ]
    );
  };

  const styles = createStyles(colors, isDark);

  const renderItem = ({ item }) => {
    const ruleLabel = RULE_KEYS.has(item.rule_type)
      ? t(`admin.badges.ruleLabels.${item.rule_type}`)
      : item.rule_type;
    return (
      <View style={styles.itemContainer}>
        <Ionicons name={item.icon_name} size={28} color={colors.primary} style={styles.icon} />
        <View style={styles.textContainer}>
          <Text style={styles.name}>{item.name} <Text style={styles.keyText}>({item.key})</Text></Text>
          <Text style={styles.description} numberOfLines={2}>{item.description}</Text>
          <View style={styles.ruleBadge}>
            <Text style={styles.ruleText}>
              ⚙️ {ruleLabel} 
              {item.rule_value ? ` : ${item.rule_value}` : ''}
            </Text>
          </View>
        </View>
        <View style={styles.actions}>
          <TouchableOpacity onPress={() => navigation.navigate('BadgeForm', { badge: item, onGoBack: fetchBadges })}>
            <Ionicons name="pencil" size={22} color="#E67E22" style={styles.actionIcon} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => handleDelete(item.id, item.name)}>
            <Ionicons name="trash" size={22} color="#C0392B" style={styles.actionIcon} />
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <ScreenContainer scrollable={false}>
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={badges}
          renderItem={renderItem}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={styles.listPadding}
          ListEmptyComponent={
            <EmptyState
            illustration="no_badges"
            title={t('admin.badges.manage.emptyTitle')}
            subtitle={t('admin.badges.manage.emptySub')}
          />
          }
        />
      )}
    </ScreenContainer>
  );
}

const createStyles = (colors, isDark) => StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listPadding: { padding: 15, paddingBottom: 120 },
  itemContainer: { flexDirection: 'row', alignItems: 'center', padding: 16, backgroundColor: colors.card, borderRadius: 12, marginBottom: 10, borderWidth: isDark ? 1 : 0, borderColor: colors.border, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2 },
  icon: { marginRight: 15 },
  textContainer: { flex: 1 },
  name: { fontWeight: 'bold', fontSize: 16, color: colors.textPrimary },
  keyText: { fontSize: 12, color: colors.textSecondary, fontWeight: 'normal' },
  description: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  ruleBadge: {
    alignSelf: 'flex-start',
    marginTop: 6,
    backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#F0F3F4',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  ruleText: { fontSize: 11, color: colors.textSecondary, fontWeight: 'bold' },
  actions: { flexDirection: 'row', alignItems: 'center' },
  actionIcon: { marginLeft: 15 },
  emptyText: { textAlign: 'center', marginTop: 50, color: colors.textSecondary, fontSize: 16 },
});
