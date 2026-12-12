// src/features/Profile/components/ProfileHeader.js
import React, { useState, useMemo, useId } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { useResponsiveLayout, MAX_UI_FONT_SCALE } from '../../../utils/responsive';
import FramedAvatar from '../../Cosmetics/components/FramedAvatar';
import ProfileEffectOverlay from '../../Cosmetics/components/ProfileEffectOverlay';
import ProfileTitlePill from '../../Cosmetics/components/ProfileTitlePill';
import ProfileBackgroundLayer from '../../Cosmetics/components/ProfileBackgroundLayer';
import { useSafeIsFocused } from '../../Cosmetics/useSafeIsFocused';
import {
  resolveBackgroundCosmetic,
  resolveThemePalette,
} from '../../Cosmetics/cosmeticPresets';

function ProfileHeader({
  user,
  roleText,
  avatarLoading = false,
  onAvatarPress,
  email,
  compactPreview = false,
  animated = true,
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const isFocused = useSafeIsFocused();
  const isLive = Boolean(animated && (compactPreview || isFocused));
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const { isSmallPhone, isCompact, isTablet, height: screenHeight } = useResponsiveLayout();
  const isShortScreen = screenHeight < 700;
  const STANDARD_BLUE = colors.primary;

  const [boxSize, setBoxSize] = useState({
    width: 360,
    height: compactPreview ? 210 : 290,
  });

  const getRoleColor = (role) => {
    if (role === 'admin') return '#E74C3C';
    if (role === 'coordonator') return '#F39C12';
    return STANDARD_BLUE; // Voluntar
  };
  const roleColor = getRoleColor(user?.role);

  const bgCosmetic = useMemo(() => resolveBackgroundCosmetic(user), [
    user?.profile_background,
    user?.profile_background_key,
    user?.profile_background_url,
    user?.profile_background_name,
  ]);
  const sceneType = bgCosmetic?.style_config?.sceneType || null;
  const hasBg = Boolean(bgCosmetic && (sceneType || bgCosmetic.asset_url));
  const isDvdScene = sceneType === 'osace_dvd';

  const palette = useMemo(
    () => resolveThemePalette(user?.profile_theme || user?.profile_theme_key),
    [user?.profile_theme, user?.profile_theme_key]
  );

  const isDarkSurface = hasBg || Boolean(palette?.canvas) || isDark;
  const themePrimary = palette?.primary || null;
  const themeBorder = palette?.border || null;
  const themeNameColor = palette
    ? isDarkSurface
      ? palette.nameColor || '#FFFFFF'
      : palette.nameColorLight || colors.textPrimary
    : null;
  const themeMutedColor = palette?.muted || null;
  const headerBaseBg = hasBg
    ? '#060913'
    : palette?.canvas || colors.card;

  const canEdit = typeof onAvatarPress === 'function' && !compactPreview;
  const avatarSize = compactPreview
    ? isSmallPhone || isShortScreen
      ? 60
      : isCompact
        ? 68
        : 76
    : isSmallPhone
      ? 86
      : isCompact
        ? 96
        : isTablet
          ? 120
          : 110;
  const avatarRadius = Math.round(avatarSize * 0.31);

  const styles = useMemo(
    () =>
      createStyles(
        colors,
        isDark,
        STANDARD_BLUE,
        roleColor,
        hasBg,
        isDarkSurface,
        headerBaseBg,
        themeBorder,
        themeNameColor,
        themeMutedColor,
        palette?.accent || null,
        compactPreview,
        isSmallPhone,
        isCompact,
        isShortScreen
      ),
    [
      colors,
      isDark,
      STANDARD_BLUE,
      roleColor,
      hasBg,
      isDarkSurface,
      headerBaseBg,
      themeBorder,
      themeNameColor,
      themeMutedColor,
      palette?.accent,
      compactPreview,
      isSmallPhone,
      isCompact,
      isShortScreen,
    ]
  );

  const equippedFrame = user?.avatar_frame || user?.avatar_frame_key || null;
  const equippedTitle = user?.profile_title || user?.profile_title_key || null;
  const equippedEffect = user?.profile_effect || user?.profile_effect_key || null;

  const bottomScrimColor = palette?.canvas || '#060913';

  const handleLayout = (e) => {
    const w = Math.round(e.nativeEvent.layout.width);
    const h = Math.round(e.nativeEvent.layout.height);
    if (w > 0 && h > 0 && (w !== boxSize.width || h !== boxSize.height)) {
      setBoxSize({ width: w, height: h });
    }
  };

  return (
    <View
      style={[styles.profileHeader, hasBg && styles.profileHeaderWithBg]}
      onLayout={handleLayout}
    >
      {/* Animated / Vector or Raster Profile Background */}
      {hasBg && (
        <ProfileBackgroundLayer
          background={bgCosmetic}
          width={boxSize.width}
          height={boxSize.height}
          compact={compactPreview}
          animated={isLive}
        />
      )}

      {/* Scrim or Palette Gradient Wash */}
      {hasBg ? (
        <View
          style={styles.scrimOverlay}
          pointerEvents="none"
          renderToHardwareTextureAndroid
          shouldRasterizeIOS
        >
          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={`${uid}_bgScrim`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#060913" stopOpacity={isDvdScene ? '0.14' : '0.24'} />
                <Stop offset="0.58" stopColor="#060913" stopOpacity={isDvdScene ? '0.32' : '0.48'} />
                <Stop offset="1" stopColor={bottomScrimColor} stopOpacity={isDvdScene ? '0.76' : '0.86'} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100" height="100" fill={`url(#${uid}_bgScrim)`} />
          </Svg>
        </View>
      ) : themePrimary ? (
        <View
          style={styles.scrimOverlay}
          pointerEvents="none"
          renderToHardwareTextureAndroid
          shouldRasterizeIOS
        >
          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={`${uid}_themeWash`} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={themePrimary} stopOpacity="0.28" />
                <Stop offset="0.52" stopColor={palette?.secondary || themePrimary} stopOpacity="0.14" />
                <Stop offset="1" stopColor={palette?.accent || themePrimary} stopOpacity="0.18" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100" height="100" fill={`url(#${uid}_themeWash)`} />
          </Svg>
        </View>
      ) : null}

      {/* Particle / Vector Overlay Effect */}
      <ProfileEffectOverlay
        effect={equippedEffect}
        width={boxSize.width}
        height={boxSize.height}
        compact={compactPreview}
        animated={isLive}
      />

      <TouchableOpacity
        onPress={onAvatarPress}
        disabled={avatarLoading || !canEdit}
        activeOpacity={canEdit ? 0.8 : 1}
        style={styles.avatarContainer}
      >
        {avatarLoading ? (
          <View
            style={[
              styles.avatarLoadingBox,
              {
                width: avatarSize,
                height: avatarSize,
                borderRadius: avatarRadius,
              },
            ]}
          >
            <ActivityIndicator size="large" color={isDarkSurface ? '#FFFFFF' : STANDARD_BLUE} />
          </View>
        ) : (
          <FramedAvatar
            uri={user?.avatar_url}
            size={avatarSize}
            borderRadius={avatarRadius}
            frame={equippedFrame}
            fallbackIcon="person"
            fallbackIconSize={compactPreview ? 38 : 56}
            fallbackColor={hasBg ? '#FFFFFF' : themePrimary || STANDARD_BLUE}
            fallbackBg={
              hasBg
                ? 'rgba(15, 23, 42, 0.72)'
                : palette?.card || (themePrimary || STANDARD_BLUE) + '15'
            }
            fallbackBorderColor={
              hasBg
                ? 'rgba(255,255,255,0.38)'
                : themeBorder || (themePrimary || STANDARD_BLUE) + '30'
            }
            avatarBorderWidth={hasBg ? 3 : 2}
            avatarBorderColor={hasBg ? 'rgba(255,255,255,0.88)' : palette?.card || colors.card}
            innerBg={hasBg ? '#0F172A' : palette?.card || colors.card}
            animated={isLive}
          />
        )}

        {canEdit && !avatarLoading && (
          <View
            style={[
              styles.editAvatarOverlay,
              equippedFrame && { bottom: 8, right: 8 },
            ]}
          >
            <Ionicons name="camera" size={16} color="#fff" />
          </View>
        )}
      </TouchableOpacity>

      <Text
        style={styles.profileName}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.76}
        maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
      >
        {user?.display_name || ''}
      </Text>

      {!!equippedTitle && (
        <ProfileTitlePill
          title={equippedTitle}
          size={compactPreview || isSmallPhone ? 'sm' : 'md'}
          animated={isLive}
          style={{ marginTop: compactPreview ? 5 : 8 }}
        />
      )}

      {(user?.first_name || user?.last_name) && (
        <Text
          style={styles.profileFullName}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
        >
          {user?.first_name || ''} {user?.last_name || ''}
        </Text>
      )}
      {email && !compactPreview && (
        <Text
          style={styles.profileEmail}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
        >
          {email}
        </Text>
      )}

      <View style={styles.roleBadge}>
        <Text
          style={styles.roleText}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
        >
          {(roleText || t('common.volunteerFallback')).toUpperCase()}
        </Text>
      </View>
    </View>
  );
}

const createStyles = (
  colors,
  isDark,
  STANDARD_BLUE,
  roleColor,
  hasBg,
  isDarkSurface,
  headerBaseBg,
  themeBorder,
  themeNameColor,
  themeMutedColor,
  themeAccent,
  compactPreview,
  isSmallPhone,
  isCompact,
  isShortScreen
) =>
  StyleSheet.create({
    profileHeader: {
      alignItems: 'center',
      paddingTop: compactPreview
        ? isSmallPhone || isShortScreen
          ? 16
          : 22
        : isSmallPhone
          ? 28
          : isCompact
            ? 34
            : 44,
      paddingBottom: compactPreview
        ? isSmallPhone || isShortScreen
          ? 14
          : 20
        : isSmallPhone
          ? 24
          : isCompact
            ? 28
            : 36,
      paddingHorizontal: isSmallPhone ? 12 : 16,
      backgroundColor: headerBaseBg,
      borderBottomWidth: themeBorder ? 2 : 1,
      borderBottomColor: themeBorder || (isDark ? 'rgba(255,255,255,0.05)' : colors.border),
      overflow: 'hidden',
      position: 'relative',
    },
    profileHeaderWithBg: {
      backgroundColor: '#060913',
      borderBottomColor: themeBorder || 'rgba(255,255,255,0.14)',
    },
    scrimOverlay: {
      ...StyleSheet.absoluteFillObject,
    },
    avatarContainer: {
      marginBottom: compactPreview ? (isSmallPhone ? 8 : 11) : isSmallPhone ? 12 : 16,
      position: 'relative',
      shadowColor: hasBg ? '#000' : themeAccent || STANDARD_BLUE,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: hasBg ? 0.45 : 0.2,
      shadowRadius: 15,
      elevation: 8,
    },
    avatarLoadingBox: {
      backgroundColor: isDarkSurface ? 'rgba(15, 23, 42, 0.72)' : STANDARD_BLUE + '15',
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 2,
      borderColor: isDarkSurface ? 'rgba(255,255,255,0.38)' : STANDARD_BLUE + '30',
    },
    editAvatarOverlay: {
      position: 'absolute',
      bottom: -4,
      right: -4,
      zIndex: 10,
      backgroundColor: themeAccent || STANDARD_BLUE,
      width: isSmallPhone ? 32 : 36,
      height: isSmallPhone ? 32 : 36,
      borderRadius: isSmallPhone ? 12 : 14,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 3,
      borderColor: isDarkSurface ? '#0F172A' : colors.card,
    },
    profileName: {
      fontSize: compactPreview
        ? isSmallPhone
          ? 18
          : 21
        : isSmallPhone
          ? 22
          : isCompact
            ? 25
            : 28,
      fontWeight: '900',
      color: themeNameColor || (hasBg ? '#FFFFFF' : colors.textPrimary),
      textAlign: 'center',
      letterSpacing: -0.5,
      maxWidth: '100%',
      ...(hasBg
        ? {
            textShadowColor: 'rgba(0,0,0,0.75)',
            textShadowOffset: { width: 0, height: 1 },
            textShadowRadius: 6,
          }
        : {}),
    },
    profileFullName: {
      fontSize: compactPreview ? (isSmallPhone ? 12 : 13) : isSmallPhone ? 13.5 : 15,
      color: hasBg
        ? 'rgba(255,255,255,0.88)'
        : themeMutedColor || colors.textSecondary,
      marginTop: 5,
      fontWeight: '600',
      textAlign: 'center',
    },
    profileEmail: {
      fontSize: isSmallPhone ? 12.5 : 14,
      color: hasBg
        ? 'rgba(255,255,255,0.8)'
        : themeMutedColor || colors.textSecondary,
      marginTop: 2,
      textAlign: 'center',
    },
    roleBadge: {
      marginTop: 8,
      backgroundColor: isDarkSurface ? 'rgba(15, 23, 42, 0.72)' : roleColor + '18',
      paddingHorizontal: 12,
      paddingVertical: compactPreview ? 4 : 6,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: isDarkSurface ? (themeAccent || roleColor) + '90' : roleColor + '30',
    },
    roleText: {
      fontSize: isSmallPhone ? 10 : 11,
      color: themeAccent && isDarkSurface ? themeAccent : roleColor,
      fontWeight: '800',
      letterSpacing: 1.5,
    },
  });

export default React.memo(ProfileHeader);
