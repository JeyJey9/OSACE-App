import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useColorScheme as useSystemColorScheme, Appearance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors, ACCENT_PRESETS } from './theme';

const ThemeContext = createContext();

export const ThemeProvider = ({ children }) => {
  const systemTheme = useSystemColorScheme();
  const [theme, setTheme] = useState(systemTheme === 'dark' ? 'dark' : 'light');
  const [accentPresetId, setAccentPresetIdState] = useState('royal_blue');
  const [isLoaded, setIsLoaded] = useState(false);
  const hasUserThemeRef = useRef(false);

  // La pornirea aplicației, verificăm preferințele salvate o singură dată
  useEffect(() => {
    let isMounted = true;
    const loadSavedSettings = async () => {
      try {
        const [savedTheme, savedPreset] = await Promise.all([
          AsyncStorage.getItem('@app_theme'),
          AsyncStorage.getItem('@app_accent_preset'),
        ]);

        if (!isMounted) return;

        if (savedTheme === 'light' || savedTheme === 'dark') {
          hasUserThemeRef.current = true;
          setTheme(savedTheme);
          Appearance.setColorScheme(savedTheme);
        } else {
          hasUserThemeRef.current = false;
          setTheme(systemTheme === 'dark' ? 'dark' : 'light');
        }

        if (savedPreset && ACCENT_PRESETS.some((p) => p.id === savedPreset)) {
          setAccentPresetIdState(savedPreset);
        }
      } catch (error) {
        console.error('Eroare la încărcarea setărilor de temă:', error);
      } finally {
        if (isMounted) setIsLoaded(true);
      }
    };
    loadSavedSettings();
    return () => {
      isMounted = false;
    };
  }, []);

  // Dacă utilizatorul nu a setat manual tema, urmărim tema sistemului
  useEffect(() => {
    if (!hasUserThemeRef.current && (systemTheme === 'light' || systemTheme === 'dark')) {
      setTheme(systemTheme);
    }
  }, [systemTheme]);

  // Funcția pentru schimbarea modului Light/Dark
  const toggleTheme = useCallback(async () => {
    setTheme((prev) => {
      const newTheme = prev === 'light' ? 'dark' : 'light';
      hasUserThemeRef.current = true;
      Appearance.setColorScheme(newTheme);
      AsyncStorage.setItem('@app_theme', newTheme).catch(() => {});
      return newTheme;
    });
  }, []);

  // Funcția pentru schimbarea paletei de accent
  const setAccentPreset = useCallback(async (presetId) => {
    if (!ACCENT_PRESETS.some((p) => p.id === presetId)) return;
    setAccentPresetIdState(presetId);
    await AsyncStorage.setItem('@app_accent_preset', presetId);
  }, []);

  // Calculăm culorile active cu paleta de accent aplicată
  const activeColors = useMemo(() => {
    const baseColors = { ...(Colors[theme] || Colors.light) };
    const preset = ACCENT_PRESETS.find((p) => p.id === accentPresetId) || ACCENT_PRESETS[0];
    baseColors.primary = theme === 'dark' ? preset.darkPrimary : preset.lightPrimary;
    return baseColors;
  }, [theme, accentPresetId]);

  const contextValue = useMemo(
    () => ({
      theme,
      colors: activeColors,
      isDark: theme === 'dark',
      isProfileThemed: false,
      toggleTheme,
      accentPresetId,
      setAccentPreset,
      ACCENT_PRESETS,
    }),
    [theme, activeColors, toggleTheme, accentPresetId, setAccentPreset]
  );

  if (!isLoaded) return null;

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
};

export function applyProfilePalette(baseColors, baseIsDark, palette) {
  if (!palette) {
    return { colors: baseColors, isDark: baseIsDark, isProfileThemed: false };
  }
  return {
    isDark: true,
    isProfileThemed: true,
    colors: {
      ...baseColors,
      background: palette.canvas || baseColors.background,
      card: palette.card || '#1E293B',
      surface: palette.card || '#1E293B',
      border: palette.border || 'rgba(255,255,255,0.16)',
      textPrimary: '#F8FAFC',
      textSecondary: palette.muted || '#CBD5E1',
      primary: palette.primary || baseColors.primary,
    },
  };
}

export const ProfileThemeScope = ({ palette, children }) => {
  const parent = useContext(ThemeContext);
  const scopedValue = useMemo(() => {
    if (!parent || !palette) return parent;
    const themed = applyProfilePalette(parent.colors, parent.isDark, palette);
    return {
      ...parent,
      theme: 'dark',
      isDark: themed.isDark,
      isProfileThemed: true,
      colors: themed.colors,
    };
  }, [parent, palette]);

  if (!palette || !parent) return children;
  return (
    <ThemeContext.Provider value={scopedValue}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useThemeColor() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useThemeColor trebuie folosit în interiorul unui ThemeProvider');
  }
  return context;
}
