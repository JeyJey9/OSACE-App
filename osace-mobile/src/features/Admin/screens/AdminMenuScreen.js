import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Alert,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import Toast from 'react-native-toast-message';
import { useAuth } from '../../Auth/AuthContext';
import { usePermissions } from '../../Auth/PermissionContext';
import api from '../../../services/api';
import ScreenContainer from '../../../components/layout/ScreenContainer';
import { useThemeColor } from '../../../constants/useThemeColor';
import {
  DEFAULT_PRESIDENT_NAME,
  getPresidentName,
  savePresidentName,
} from '../../../constants/orgConfig';

export default function AdminMenuScreen({ navigation }) {
  const { user } = useAuth();
  const { hasManagementAccess } = usePermissions();
  const { colors, isDark } = useThemeColor();

  const [counts, setCounts] = useState({
    hourRequests: 0,
    reportedComments: 0,
    contributionRequests: 0,
    studentVerifications: 0,
  });

  const [orgModalVisible, setOrgModalVisible] = useState(false);
  const [presidentNameInput, setPresidentNameInput] = useState(DEFAULT_PRESIDENT_NAME);
  const [loadingOrgSettings, setLoadingOrgSettings] = useState(false);
  const [savingOrgSettings, setSavingOrgSettings] = useState(false);

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const fetchCounts = async () => {
    try {
      const response = await api.get('/api/admin/pending-counts');
      if (response && response.data) {
        setCounts(response.data);
      }
    } catch (error) {
      console.error('Eroare la preluarea numerelor de cereri pending:', error);
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      if (user && (user.role === 'admin' || user.role === 'coordonator')) {
        fetchCounts();
      }
    }, [user])
  );

  const openOrgSettingsModal = async () => {
    setOrgModalVisible(true);
    setLoadingOrgSettings(true);
    try {
      const currentName = await getPresidentName();
      setPresidentNameInput(currentName || DEFAULT_PRESIDENT_NAME);
    } finally {
      setLoadingOrgSettings(false);
    }
  };

  const handleSaveOrgSettings = async () => {
    const trimmed = presidentNameInput.trim();
    if (trimmed.length < 2 || trimmed.length > 120) {
      Alert.alert('Eroare', 'Numele președintelui trebuie să aibă între 2 și 120 de caractere.');
      return;
    }

    setSavingOrgSettings(true);
    try {
      const savedName = await savePresidentName(trimmed);
      setPresidentNameInput(savedName);
      setOrgModalVisible(false);
      Toast.show({
        type: 'success',
        text1: 'Salvat',
        text2: 'Numele președintelui pentru documentele PDF a fost actualizat.',
      });
    } catch (error) {
      Alert.alert(
        'Eroare',
        error.response?.data?.error || error.message || 'Nu s-au putut salva setările.'
      );
    } finally {
      setSavingOrgSettings(false);
    }
  };

  const renderMenuItem = (title, iconName, targetScreen, badgeCount = 0, onPressOverride = null) => (
    <TouchableOpacity
      style={styles.menuItem}
      onPress={onPressOverride || (() => navigation.navigate(targetScreen))}
    >
      {badgeCount > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badgeCount}</Text>
        </View>
      )}
      <View style={styles.iconContainer}>
        <Ionicons name={iconName} size={32} color={colors.primary} />
      </View>
      <Text style={styles.menuText} numberOfLines={2} textAlign="center">{title}</Text>
    </TouchableOpacity>
  );

  const isAdmin = user?.role === 'admin';
  const isCoordinator = user?.role === 'coordonator';

  if (!user || (!isAdmin && !isCoordinator && !hasManagementAccess)) {
    return (
      <ScreenContainer>
        <Text style={styles.loadingTitle}>Se încarcă / Acces interzis...</Text>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scrollable={true}>
      <View style={styles.menuList}>
        {/* --- VIZIBIL PENTRU TOȚI (Admin + Coordonator + Permisiuni) --- */}
        {(isAdmin || isCoordinator || hasManagementAccess) && (
          renderMenuItem('Activități', 'calendar-outline', 'AdminManageEvents')
        )}
        {(isAdmin || isCoordinator) && (
          <>
            {renderMenuItem('Aprobări Ore', 'time-outline', 'HourRequests', counts.hourRequests)}
            {renderMenuItem('Cerere Contribuție', 'star-outline', 'AssignContribution')}
            {renderMenuItem('Rapoarte', 'flag-outline', 'ReportedComments', counts.reportedComments)}
            {renderMenuItem('Statistici', 'stats-chart-outline', 'Statistics')}
          </>
        )}

        {/* --- VIZIBIL DOAR PENTRU ADMIN --- */}
        {isAdmin && (
          <>
            {renderMenuItem('Aprobări Contribuții', 'shield-checkmark-outline', 'ContributionRequests', counts.contributionRequests)}
            {renderMenuItem('Gestionează Contribuții', 'list-outline', 'ManageContributions')}
            {renderMenuItem('Verificări Studenți', 'card-outline', 'StudentVerificationRequests', counts.studentVerifications)}
            {renderMenuItem('Utilizatori', 'people-circle-outline', 'AdminUserList')}
            {renderMenuItem('Anunțuri / Bannere', 'megaphone-outline', 'ManageBanners')}
            {renderMenuItem('Notificare', 'notifications-outline', 'SendNotification')}
            {renderMenuItem('Badge-uri', 'ribbon-outline', 'ManageBadges')}
            {renderMenuItem('Jurnale', 'document-text-outline', 'AuditLog')}
            {renderMenuItem('Setări Organizație', 'business-outline', null, 0, openOrgSettingsModal)}
          </>
        )}
      </View>

      <Modal
        visible={orgModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => !savingOrgSettings && setOrgModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => !savingOrgSettings && setOrgModalVisible(false)}
          >
            <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
              <View style={styles.modalHeader}>
                <View style={styles.modalTitleRow}>
                  <View style={styles.modalIconBadge}>
                    <Ionicons name="business-outline" size={20} color={colors.primary} />
                  </View>
                  <Text style={styles.modalTitle}>Setări Organizație</Text>
                </View>
                <TouchableOpacity
                  onPress={() => !savingOrgSettings && setOrgModalVisible(false)}
                  disabled={savingOrgSettings}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close" size={22} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <Text style={styles.modalLabel}>Nume Președinte O.S.A.C.E.</Text>
              <Text style={styles.modalHint}>
                Apare în semnătura adeverințelor de voluntariat și a fișelor de prezență PDF.
              </Text>

              {loadingOrgSettings ? (
                <View style={styles.modalLoader}>
                  <ActivityIndicator size="small" color={colors.primary} />
                </View>
              ) : (
                <TextInput
                  style={styles.modalInput}
                  value={presidentNameInput}
                  onChangeText={setPresidentNameInput}
                  placeholder={DEFAULT_PRESIDENT_NAME}
                  placeholderTextColor={colors.textSecondary}
                  maxLength={120}
                  autoCapitalize="words"
                  editable={!savingOrgSettings}
                />
              )}

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={[styles.modalBtn, styles.modalCancelBtn]}
                  onPress={() => setOrgModalVisible(false)}
                  disabled={savingOrgSettings}
                >
                  <Text style={styles.modalCancelText}>Anulează</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.modalBtn, styles.modalSaveBtn, (loadingOrgSettings || savingOrgSettings) && { opacity: 0.6 }]}
                  onPress={handleSaveOrgSettings}
                  disabled={loadingOrgSettings || savingOrgSettings}
                >
                  {savingOrgSettings ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Text style={styles.modalSaveText}>Salvează</Text>
                  )}
                </TouchableOpacity>
              </View>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </ScreenContainer>
  );
}

const createStyles = (colors, isDark) => StyleSheet.create({
  loadingTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    padding: 20,
    color: colors.textPrimary,
  },
  menuList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 15,
    justifyContent: 'space-between',
  },
  menuItem: {
    width: '48%',
    backgroundColor: colors.card,
    borderRadius: 16,
    paddingVertical: 24,
    paddingHorizontal: 10,
    alignItems: 'center',
    marginBottom: 15,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'transparent',
    position: 'relative',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: isDark ? 0.3 : 0.1,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
  },
  badge: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: '#e74c3c',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 5,
    zIndex: 10,
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },
  iconContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: isDark ? 'rgba(52, 152, 219, 0.15)' : '#eaf4fc',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  menuText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
    textAlign: 'center',
    lineHeight: 20,
  },
  modalOverlay: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.1)' : colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primary + '18',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  modalLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  modalHint: {
    fontSize: 12.5,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: 14,
  },
  modalLoader: {
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 18,
  },
  modalInput: {
    borderWidth: 1.5,
    borderColor: isDark ? 'rgba(255,255,255,0.14)' : colors.border,
    backgroundColor: colors.background,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 20,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  modalBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtn: {
    backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#f1f5f9',
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  modalSaveBtn: {
    backgroundColor: colors.primary,
  },
  modalSaveText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#ffffff',
  },
});
