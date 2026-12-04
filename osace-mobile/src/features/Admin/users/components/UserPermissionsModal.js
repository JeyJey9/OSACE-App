import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  Modal, 
  TouchableOpacity, 
  ActivityIndicator, 
  Switch, 
  Alert,
  ScrollView 
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../../../services/api';
import { useThemeColor } from '../../../../constants/useThemeColor';
import { useTranslation } from '../../../../i18n/LanguageContext';

const PERMISSION_KEYS = [
  'CAN_CREATE_EVENTS',
  'CAN_EDIT_EVENTS',
  'CAN_DELETE_EVENTS',
  'CAN_SCAN_QR_ANYWHERE',
  'CAN_MANAGE_PARTICIPANTS',
  'CAN_MANAGE_EVENT_TEAMS',
];

export default function UserPermissionsModal({ isVisible, onClose, userId, userName }) {
  const [activePermissions, setActivePermissions] = useState([]);
  const [loading, setLoading] = useState(false);

  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();

  useEffect(() => {
    if (isVisible && userId) {
      fetchPermissions();
    }
  }, [isVisible, userId]);

  const fetchPermissions = async () => {
    setLoading(true);
    try {
      const response = await api.get(`/api/admin/users/${userId}/permissions`);
      setActivePermissions(response.data); 
    } catch (error) {
      Alert.alert(t('common.error'), t('admin.users.permissionsModal.loadError'));
    } finally {
      setLoading(false);
    }
  };

  const togglePermission = async (permissionKey, currentValue) => {
    const newValue = !currentValue;
    setActivePermissions(prev => 
      newValue ? [...prev, permissionKey] : prev.filter(p => p !== permissionKey)
    );

    try {
      await api.post(`/api/admin/users/${userId}/permissions/toggle`, {
        permissionKey: permissionKey,
        isGranted: newValue,
      });
    } catch (error) {
      Alert.alert(t('common.error'), t('admin.users.permissionsModal.saveError'));
      fetchPermissions(); 
    }
  };

  const styles = createStyles(colors, isDark);

  return (
    <Modal visible={isVisible} animationType="fade" transparent={true} onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>{t('admin.users.permissionsModal.title')}</Text>
              <Text style={styles.subtitle}>{userName}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={26} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          {loading ? (
            <ActivityIndicator size="large" color={colors.primary} style={{ marginVertical: 40 }} />
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} style={styles.permissionsList}>
              {PERMISSION_KEYS.map((permKey) => {
                const isGranted = activePermissions.includes(permKey);
                return (
                  <View key={permKey} style={styles.permissionRow}>
                    <View style={styles.permissionInfo}>
                      <Text style={styles.permissionLabel}>{t(`admin.users.permissionsModal.items.${permKey}.label`)}</Text>
                      <Text style={styles.permissionDesc}>{t(`admin.users.permissionsModal.items.${permKey}.description`)}</Text>
                    </View>
                    <Switch
                      trackColor={{ false: isDark ? "#333" : "#d3d3d3", true: colors.primary }}
                      thumbColor={"#f4f3f4"}
                      ios_backgroundColor={isDark ? "#333" : "#d3d3d3"}
                      onValueChange={() => togglePermission(permKey, isGranted)}
                      value={isGranted}
                    />
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors, isDark) => StyleSheet.create({
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { backgroundColor: colors.card, borderRadius: 16, padding: 24, width: '90%', maxHeight: '80%', borderWidth: isDark ? 1 : 0, borderColor: colors.border, elevation: 10, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 10 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 15 },
  title: { fontSize: 20, fontWeight: 'bold', color: colors.textPrimary },
  subtitle: { fontSize: 14, color: colors.textSecondary, marginTop: 2, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 12, marginBottom: 5 },
  closeBtn: { padding: 2 },
  permissionsList: { marginTop: 10 },
  permissionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border },
  permissionInfo: { flex: 1, paddingRight: 15 },
  permissionLabel: { fontSize: 16, fontWeight: '600', color: colors.textPrimary },
  permissionDesc: { fontSize: 12, color: colors.textSecondary, marginTop: 4, lineHeight: 16 },
});
