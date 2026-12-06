// src/features/Profile/components/ProfileHeader.js
import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  ImageBackground,
  StyleSheet,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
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

  const bgRaw = user?.profile_background_url;
  const bgUrl = bgRaw
    ? bgRaw.startsWith('http://') || bgRaw.startsWith('https://')
      ? bgRaw
      : `${api.defaults.baseURL}${bgRaw.startsWith('/') ? '' : '/'}${bgRaw}`
    : null;

  const hasBg = Boolean(bgUrl);
  const styles = createStyles(colors, isDark, STANDARD_BLUE, roleColor, hasBg);
  const canEdit = typeof onAvatarPress === 'function';

  const headerInner = (
    <>
      {hasBg && (
        <View style={styles.scrimOverlay} pointerEvents="none">
          <Svg width="100%" height="100%" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="profileBgScrim" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#060913" stopOpacity="0.38" />
                <Stop offset="0.55" stopColor="#060913" stopOpacity="0.62" />
                <Stop offset="1" stopColor="#060913" stopOpacity="0.82" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#profileBgScrim)" />
          </Svg>
        </View>
      )}

      <TouchableOpacity
        onPress={onAvatarPress}
        disabled={avatarLoading || !canEdit}
        style={styles.avatarContainer}
      >
        {avatarLoading ? (
          <View style={styles.avatarPlaceholder}>
            <ActivityIndicator size="large" color={hasBg ? '#FFFFFF' : STANDARD_BLUE} />
          </View>
        ) : user?.avatar_url ? (
          <Image
            source={{
              uri: `${api.defaults.baseURL}${user.avatar_url}`,
            }}
            style={styles.avatarImage}
          />
        ) : (
          <View style={styles.avatarPlaceholder}>
            <Ionicons name="person" size={60} color={hasBg ? '#FFFFFF' : STANDARD_BLUE} />
          </View>
        )}

        {canEdit && !avatarLoading && (
          <View style={styles.editAvatarOverlay}>
            <Ionicons name="camera" size={16} color="#fff" />
          </View>
        )}
      </TouchableOpacity>

      <Text style={styles.profileName} numberOfLines={1}>
        {user?.display_name || ''}
      </Text>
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
    </>
  );

  if (hasBg) {
    return (
      <ImageBackground
        source={{ uri: bgUrl }}
        style={[styles.profileHeader, styles.profileHeaderWithBg]}
        imageStyle={styles.profileHeaderBgImage}
        resizeMode="cover"
      >
        {headerInner}
      </ImageBackground>
    );
  }

  return <View style={styles.profileHeader}>{headerInner}</View>;
}

const createStyles = (colors, isDark, STANDARD_BLUE, roleColor, hasBg) =>
  StyleSheet.create({
    profileHeader: {
      alignItems: 'center',
      paddingVertical: 40,
      backgroundColor: colors.card,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? 'rgba(255,255,255,0.05)' : colors.border,
      overflow: 'hidden',
      position: 'relative',
    },
    profileHeaderWithBg: {
      backgroundColor: '#060913',
      borderBottomColor: 'rgba(255,255,255,0.12)',
    },
    profileHeaderBgImage: {
      opacity: 1,
    },
    scrimOverlay: {
      ...StyleSheet.absoluteFillObject,
    },
    avatarContainer: {
      marginBottom: 20,
      position: 'relative',
      shadowColor: hasBg ? '#000' : STANDARD_BLUE,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: hasBg ? 0.45 : 0.15,
      shadowRadius: 15,
      elevation: 8,
    },
    avatarPlaceholder: {
      width: 110,
      height: 110,
      borderRadius: 35,
      backgroundColor: hasBg ? 'rgba(15, 23, 42, 0.72)' : STANDARD_BLUE + '15',
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 2,
      borderColor: hasBg ? 'rgba(255,255,255,0.38)' : STANDARD_BLUE + '30',
    },
    avatarImage: {
      width: 110,
      height: 110,
      borderRadius: 35,
      borderWidth: 3,
      borderColor: hasBg ? 'rgba(255,255,255,0.88)' : colors.card,
      backgroundColor: hasBg ? '#0F172A' : colors.card,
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
      borderColor: hasBg ? '#0F172A' : colors.card,
    },
    profileName: {
      fontSize: 28,
      fontWeight: '900',
      color: hasBg ? '#FFFFFF' : colors.textPrimary,
      textAlign: 'center',
      letterSpacing: -0.5,
      ...(hasBg
        ? {
            textShadowColor: 'rgba(0,0,0,0.75)',
            textShadowOffset: { width: 0, height: 1 },
            textShadowRadius: 6,
          }
        : {}),
    },
    profileFullName: {
      fontSize: 15,
      color: hasBg ? 'rgba(255,255,255,0.88)' : colors.textSecondary,
      marginTop: 4,
      fontWeight: '600',
      textAlign: 'center',
    },
    profileEmail: {
      fontSize: 14,
      color: hasBg ? 'rgba(255,255,255,0.8)' : colors.textSecondary,
      marginTop: 2,
      textAlign: 'center',
    },
    roleBadge: {
      marginTop: 8,
      backgroundColor: hasBg ? 'rgba(15, 23, 42, 0.72)' : roleColor + '18',
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: hasBg ? roleColor + '90' : roleColor + '30',
    },
    roleText: {
      fontSize: 11,
      color: roleColor,
      fontWeight: '800',
      letterSpacing: 1.5,
    },
  });
