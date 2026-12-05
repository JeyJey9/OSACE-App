import React, { useState, useCallback, useMemo, useLayoutEffect } from 'react';
import { 
  View, Text, StyleSheet, FlatList, ActivityIndicator, Alert, TouchableOpacity, TextInput, Modal 
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import api from '../../../../services/api';
import Ionicons from '@expo/vector-icons/Ionicons';
import Toast from 'react-native-toast-message';
import ScreenContainer from '../../../../components/layout/ScreenContainer';
import KeyboardAwareView from '../../../../components/layout/KeyboardAwareView';
import { useThemeColor } from '../../../../constants/useThemeColor';
import { useTranslation } from '../../../../i18n/LanguageContext';

export default function AssignHoursScreen() {
  const [users, setUsers] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  
  const [selectedUserIds, setSelectedUserIds] = useState(new Set());
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState(null);
  const [hoursToGrant, setHoursToGrant] = useState('');
  const [submitLoading, setSubmitLoading] = useState(false);

  const navigation = useNavigation();
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();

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

  const fetchData = async () => {
    setLoading(true);
    try {
      const [usersRes, eventsRes] = await Promise.all([
        api.get('/api/admin/users/managed'),   // coordinator-accessible
        api.get('/api/admin/events/all'),
      ]);
      setUsers(usersRes.data);
      setEvents(eventsRes.data);
    } catch (error) {
      Toast.show({ type: 'error', text1: t('admin.users.assignHours.loadError') });
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(useCallback(() => { fetchData(); }, []));

  const toggleUserSelection = (userId) => {
    const newSelection = new Set(selectedUserIds);
    if (newSelection.has(userId)) newSelection.delete(userId);
    else newSelection.add(userId);
    setSelectedUserIds(newSelection);
  };

  const filteredUsers = useMemo(() => {
    if (!searchQuery) return users;
    const query = searchQuery.toLowerCase();
    return users.filter(user => 
      (user.first_name?.toLowerCase().includes(query) || 
       user.last_name?.toLowerCase().includes(query) || 
       user.display_name?.toLowerCase().includes(query))
    );
  }, [users, searchQuery]);

  const allFilteredSelected = filteredUsers.length > 0 && filteredUsers.every(u => selectedUserIds.has(u.id));

  const selectAll = () => {
    const next = new Set(selectedUserIds);
    if (allFilteredSelected) {
      filteredUsers.forEach(u => next.delete(u.id));
    } else {
      filteredUsers.forEach(u => next.add(u.id));
    }
    setSelectedUserIds(next);
  };

  const handleBulkSubmit = async () => {
    const numericHours = parseFloat(hoursToGrant.replace(',', '.'));
    if (!selectedEventId || isNaN(numericHours) || numericHours <= 0) {
      Alert.alert(t('common.error'), t('admin.users.assignHours.validationError'));
      return;
    }

    setSubmitLoading(true);
    try {
      await api.post('/api/admin/bulk-request-hours', {
        userIds: Array.from(selectedUserIds),
        eventId: selectedEventId,
        hours: numericHours,
      });
      Toast.show({ type: 'success', text1: t('admin.users.assignHours.submitSuccess') });
      setModalVisible(false);
      setSelectedUserIds(new Set());
      setHoursToGrant('');
      setSelectedEventId(null);
      navigation.goBack();
    } catch (error) {
      Alert.alert(t('common.error'), t('admin.users.assignHours.submitError'));
    } finally {
      setSubmitLoading(false);
    }
  };

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const renderUserItem = ({ item }) => {
    const isSelected = selectedUserIds.has(item.id);

    return (
      <TouchableOpacity 
        style={[styles.userItem, isSelected && styles.userItemSelected]}
        onPress={() => toggleUserSelection(item.id)}
      >
        <Ionicons 
          name={isSelected ? "checkbox" : "square-outline"} 
          size={24} 
          color={isSelected ? colors.primary : colors.textSecondary} 
          style={{ marginRight: 15 }}
        />
        <View style={styles.infoContainer}>
          <Text style={styles.userName}>{item.last_name} {item.first_name}</Text>
          <Text style={styles.userEmail}>@{item.display_name}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <ScreenContainer scrollable={false}>
      <View style={styles.headerRow}>
        <Text style={styles.listHeader}>{t('admin.users.assignHours.title')}</Text>
        <TouchableOpacity onPress={selectAll}>
          <Text style={styles.selectAllText}>
            {allFilteredSelected ? t('admin.users.assignHours.deselectAll') : t('admin.users.assignHours.selectAll')}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchContainer}>
        <Ionicons name="search-outline" size={20} color={colors.textSecondary} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder={t('admin.users.assignHours.searchPlaceholder')}
          placeholderTextColor={colors.textSecondary}
          value={searchQuery}
          onChangeText={setSearchQuery} 
        />
      </View>
      
      {loading ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 20 }} />
      ) : (
        <FlatList
          data={filteredUsers} 
          renderItem={renderUserItem}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={styles.listContent}
        />
      )}

      {selectedUserIds.size > 0 && (
        <View style={styles.bottomBar}>
          <Text style={styles.bottomBarText}>{t('admin.users.assignHours.selectedCount', { count: selectedUserIds.size })}</Text>
          <TouchableOpacity style={styles.continueButton} onPress={() => setModalVisible(true)}>
            <Text style={styles.continueButtonText}>{t('admin.users.assignHours.createRequestsBtn')}</Text>
            <Ionicons name="arrow-forward" size={18} color="white" />
          </TouchableOpacity>
        </View>
      )}

      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => !submitLoading && setModalVisible(false)}
      >
        <KeyboardAwareView isModal style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>{t('admin.users.assignHours.modalTitle')}</Text>
            
            <Text style={styles.inputLabel}>{t('admin.users.assignHours.eventLabel')}</Text>
            <View style={styles.eventsListContainer}>
              <FlatList 
                data={events}
                keyExtractor={item => item.id.toString()}
                renderItem={({item}) => (
                  <TouchableOpacity 
                    style={[styles.eventSelectBtn, selectedEventId === item.id && { borderColor: colors.primary, backgroundColor: colors.primary + '10' }]}
                    onPress={() => setSelectedEventId(item.id)}
                  >
                    <Text style={{color: selectedEventId === item.id ? colors.primary : colors.textPrimary, fontWeight: selectedEventId === item.id ? 'bold' : 'normal'}}>
                      {item.title}
                    </Text>
                  </TouchableOpacity>
                )}
                style={{ maxHeight: 200 }}
                nestedScrollEnabled
              />
            </View>

            <Text style={styles.inputLabel}>{t('admin.users.assignHours.hoursLabel')}</Text>
            <TextInput
              style={styles.hoursInput}
              keyboardType="numeric"
              value={hoursToGrant}
              onChangeText={setHoursToGrant}
              placeholder={t('admin.users.assignHours.hoursPlaceholder')}
              placeholderTextColor={colors.textSecondary}
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: colors.border }]}
                onPress={() => setModalVisible(false)}
                disabled={submitLoading}
              >
                <Text style={{color: colors.textPrimary, fontWeight: 'bold'}}>{t('common.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: colors.primary, opacity: submitLoading ? 0.7 : 1 }]}
                onPress={handleBulkSubmit}
                disabled={submitLoading}
              >
                {submitLoading ? <ActivityIndicator color="white" /> : <Text style={{color: 'white', fontWeight: 'bold'}}>{t('admin.users.assignHours.submitBtn')}</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAwareView>
      </Modal>
    </ScreenContainer>
  );
}

const createStyles = (colors, isDark) => StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginTop: 15 },
  listHeader: { fontSize: 18, fontWeight: 'bold', color: colors.textPrimary },
  selectAllText: { color: colors.primary, fontWeight: 'bold' },
  searchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 8, borderWidth: 1, borderColor: colors.border, marginHorizontal: 20, marginTop: 15, marginBottom: 15, paddingHorizontal: 10 },
  searchIcon: { marginRight: 10 },
  searchInput: { flex: 1, height: 45, fontSize: 16, color: colors.textPrimary },
  listContent: { paddingBottom: 200 }, // Space for bottomBar + floating tab bar
  userItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 12, padding: 15, marginHorizontal: 20, marginBottom: 8, borderWidth: 1, borderColor: colors.border },
  userItemSelected: { borderColor: colors.primary, backgroundColor: isDark ? colors.primary + '30' : colors.primary + '10' },
  infoContainer: { flex: 1 },
  userName: { fontSize: 16, fontWeight: 'bold', color: colors.textPrimary },
  userEmail: { fontSize: 13, color: colors.textSecondary },
  bottomBar: { 
    position: 'absolute', 
    bottom: 95, 
    left: 15, 
    right: 15, 
    borderRadius: 14,
    backgroundColor: colors.card, 
    padding: 16, 
    borderWidth: 1, 
    borderColor: colors.border, 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    elevation: 10,
    zIndex: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: isDark ? 0.3 : 0.1,
    shadowRadius: 8,
  },
  bottomBarText: { fontSize: 16, fontWeight: 'bold', color: colors.textPrimary },
  continueButton: { flexDirection: 'row', backgroundColor: colors.primary, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  continueButtonText: { color: 'white', fontWeight: 'bold', marginRight: 8 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { 
    width: '90%', 
    backgroundColor: colors.background, 
    borderRadius: 12, 
    padding: 20, 
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: isDark ? 0.3 : 0.1,
    shadowRadius: 10,
  },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: colors.textPrimary, marginBottom: 15, textAlign: 'center' },
  inputLabel: { fontSize: 14, fontWeight: 'bold', color: colors.textSecondary, marginBottom: 5, marginTop: 10 },
  eventsListContainer: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 5, marginBottom: 10, backgroundColor: colors.card },
  eventSelectBtn: { padding: 15, borderBottomWidth: 1, borderBottomColor: colors.border, borderRadius: 6 },
  hoursInput: { borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.card, borderRadius: 8, padding: 15, fontSize: 18, color: colors.textPrimary, textAlign: 'center', marginBottom: 20 },
  modalButtons: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  modalBtn: { flex: 1, padding: 15, borderRadius: 8, alignItems: 'center' },
});
