// src/features/Profile/components/ProfileHeader.js
import React from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, Image, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';

export default function ProfileHeader({ user, roleText, avatarLoading = false, onAvatarPress, email }) {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const STANDARD_BLUE = colors.primary;
  
  const getRoleColor = (role) => {
    if (role === 'admin') return '#E74C3C';
    if (role === 'coordonator') return '#F39C12';
    return STANDARD_BLUE; // Voluntar
  };
  const roleColor = getRoleColor(user?.role);
  
  const styles = createStyles(colors, isDark, STANDARD_BLUE, roleColor);
  
  const canEdit = typeof onAvatarPress === 'function';

  return (
    <View style={styles.profileHeader}>
      <TouchableOpacity 
        onPress={onAvatarPress} 
        disabled={avatarLoading || !canEdit} 
        style={styles.avatarContainer}
      >
        {avatarLoading ? (
          <View style={styles.avatarPlaceholder}>
            <ActivityIndicator size="large" color={STANDARD_BLUE} />
          </View>
        ) : user?.avatar_url ? (
          <Image 
            source={{ 
              uri: `${api.defaults.baseURL}${user.avatar_url}` 
            }} 
            style={styles.avatarImage} 
          />
        ) : (
          <View style={styles.avatarPlaceholder}>
            <Ionicons name="person" size={60} color={STANDARD_BLUE} />
          </View>
        )}
        
        {canEdit && !avatarLoading && (
          <View style={styles.editAvatarOverlay}>
            <Ionicons name="camera" size={16} color={isDark ? '#fff' : '#fff'} />
          </View>
        )}
      </TouchableOpacity>

      <Text style={styles.profileName} numberOfLines={1}>{user?.display_name || ''}</Text>
      {(user?.first_name || user?.last_name) && (
        <Text style={styles.profileFullName} numberOfLines={1}>
          {user?.first_name || ''} {user?.last_name || ''}
        </Text>
      )}
      {email && (
        <Text style={styles.profileEmail} numberOfLines={1}>
          {email}
        </Text>
      )}
      
      <View style={styles.roleBadge}>
        <Text style={styles.roleText}>{(roleText || t('common.volunteerFallback')).toUpperCase()}</Text>
      </View>
    </View>
  );
}

const createStyles = (colors, isDark, STANDARD_BLUE, roleColor) => StyleSheet.create({
  profileHeader: {
    alignItems: 'center',
    paddingVertical: 40,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: isDark ? 'rgba(255,255,255,0.05)' : colors.border,
  },
  avatarContainer: {
    marginBottom: 20,
    position: 'relative',
    shadowColor: STANDARD_BLUE,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 15,
    elevation: 8,
  },
  avatarPlaceholder: {
    width: 110,
    height: 110,
    borderRadius: 35,
    backgroundColor: STANDARD_BLUE + '15',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: STANDARD_BLUE + '30',
  },
  avatarImage: {
    width: 110,
    height: 110,
    borderRadius: 35,
    borderWidth: 3,
    borderColor: colors.card,
  },
  editAvatarOverlay: {
    position: 'absolute',
    bottom: -5, 
    right: -5, 
    backgroundColor: STANDARD_BLUE,
    width: 36,
    height: 36,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: colors.card,
  },
  profileName: {
    fontSize: 28,
    fontWeight: '900',
    color: colors.textPrimary,
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  profileFullName: {
    fontSize: 15,
    color: colors.textSecondary,
    marginTop: 4,
    fontWeight: '600',
    textAlign: 'center',
  },
  profileEmail: {
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: 2,
    textAlign: 'center',
  },
  roleBadge: {
    marginTop: 8,
    backgroundColor: roleColor + '18',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: roleColor + '30',
  },
  roleText: {
    fontSize: 11,
    color: roleColor,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
});