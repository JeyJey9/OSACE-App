import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ImageBackground,
  ActivityIndicator,
  Alert,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';

export default function ProfileBackgroundSelector({
  backgrounds = [],
  activeKey = null,
  savingKey = null,
  onSelect,
}) {
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();

  if (!Array.isArray(backgrounds) || backgrounds.length === 0) {
    return null;
  }

  const resolveUrl = (url) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    return `${api.defaults.baseURL}${url.startsWith('/') ? '' : '/'}${url}`;
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.card,
          borderColor: isDark ? 'rgba(255,255,255,0.05)' : colors.border,
        },
      ]}
    >
      <View style={styles.header}>
        <Ionicons name="image-outline" size={18} color={colors.primary} />
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          {t('profile.backgrounds.title')}
        </Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Implicit (Fără fundal) */}
        <TouchableOpacity
          activeOpacity={0.8}
          disabled={savingKey !== null}
          onPress={() => onSelect?.(null)}
          style={[
            styles.tile,
            {
              backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#F1F5F9',
              borderColor: !activeKey
                ? colors.primary
                : isDark
                  ? 'rgba(255,255,255,0.1)'
                  : '#CBD5E1',
              borderWidth: !activeKey ? 2.5 : 1,
            },
          ]}
        >
          {savingKey === '__default__' ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <>
              <Ionicons
                name="sparkles-outline"
                size={20}
                color={!activeKey ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.defaultTileText,
                  { color: !activeKey ? colors.primary : colors.textSecondary },
                ]}
                numberOfLines={1}
              >
                {t('profile.backgrounds.defaultLabel')}
              </Text>
            </>
          )}
          {!activeKey && (
            <View style={[styles.checkBadge, { backgroundColor: colors.primary }]}>
              <Ionicons name="checkmark" size={12} color="#fff" />
            </View>
          )}
        </TouchableOpacity>

        {/* Fundaluri de pe server */}
        {backgrounds.map((bg) => {
          const isSelected = activeKey === bg.key;
          const isSavingThis = savingKey === bg.key;
          const uri = resolveUrl(bg.image_url);

          return (
            <TouchableOpacity
              key={bg.key}
              activeOpacity={0.85}
              disabled={savingKey !== null}
              onPress={() => {
                if (!bg.unlocked) {
                  Alert.alert(
                    bg.name,
                    bg.description || t('profile.backgrounds.lockedHintTitle')
                  );
                  return;
                }
                onSelect?.(bg.key);
              }}
              style={[
                styles.tile,
                {
                  borderColor: isSelected
                    ? colors.primary
                    : isDark
                      ? 'rgba(255,255,255,0.12)'
                      : '#CBD5E1',
                  borderWidth: isSelected ? 2.5 : 1,
                },
              ]}
            >
              <ImageBackground
                source={{ uri }}
                style={styles.tileImage}
                imageStyle={styles.tileImageInner}
                resizeMode="cover"
              >
                <View
                  style={[
                    styles.tileOverlay,
                    !bg.unlocked && styles.tileOverlayLocked,
                  ]}
                >
                  {isSavingThis ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : !bg.unlocked ? (
                    <View style={styles.lockCenter}>
                      <View style={styles.lockCircle}>
                        <Ionicons name="lock-closed" size={16} color="#ffffff" />
                      </View>
                    </View>
                  ) : null}

                  <View style={styles.tileFooter}>
                    <Text style={styles.tileLabel} numberOfLines={1}>
                      {bg.name}
                    </Text>
                  </View>
                </View>

                {isSelected && bg.unlocked && (
                  <View style={[styles.checkBadge, { backgroundColor: colors.primary }]}>
                    <Ionicons name="checkmark" size={12} color="#fff" />
                  </View>
                )}
              </ImageBackground>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 20,
    marginTop: 12,
    marginBottom: 5,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  title: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  scrollContent: {
    gap: 12,
    alignItems: 'center',
  },
  tile: {
    width: 132,
    height: 78,
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  defaultTileText: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
  tileImageInner: {
    borderRadius: 12,
  },
  tileOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(6, 9, 19, 0.28)',
  },
  tileOverlayLocked: {
    backgroundColor: 'rgba(6, 9, 19, 0.65)',
  },
  lockCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileFooter: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    backgroundColor: 'rgba(6, 9, 19, 0.72)',
  },
  tileLabel: {
    color: '#ffffff',
    fontSize: 11.5,
    fontWeight: '800',
  },
  checkBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
});
