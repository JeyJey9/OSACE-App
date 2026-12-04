import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ro, enGB } from 'date-fns/locale';
import roDict from './locales/ro';
import enDict from './locales/en';

export const LANGUAGE_STORAGE_KEY = '@app_language';

const DICTIONARIES = {
  ro: roDict,
  en: enDict,
};

let currentLanguage = 'ro';
const listeners = new Set();

function resolveNested(obj, keyPath) {
  if (!obj || typeof keyPath !== 'string') return undefined;
  const parts = keyPath.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length; i += 1) {
    if (cur === null || cur === undefined || typeof cur !== 'object') {
      return undefined;
    }
    cur = cur[parts[i]];
  }
  return cur;
}

function interpolate(str, params) {
  if (typeof str !== 'string' || !params) return str;
  return str.replace(/\{(\w+)\}/g, (match, token) =>
    Object.prototype.hasOwnProperty.call(params, token) && params[token] !== undefined && params[token] !== null
      ? String(params[token])
      : match
  );
}

export function getCurrentLanguage() {
  return currentLanguage;
}

export function subscribeLanguage(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function tStatic(key, params = null, langOverride = null) {
  const lang = langOverride && DICTIONARIES[langOverride] ? langOverride : currentLanguage;
  let value = resolveNested(DICTIONARIES[lang], key);
  if (value === undefined && lang !== 'ro') {
    value = resolveNested(DICTIONARIES.ro, key);
  }
  if (value === undefined) return key;
  return typeof value === 'string' ? interpolate(value, params) : value;
}

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(currentLanguage);

  useEffect(() => {
    let mounted = true;
    const loadSavedLanguage = async () => {
      try {
        const saved = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
        if (!mounted) return;
        if (saved === 'ro' || saved === 'en') {
          currentLanguage = saved;
          setLanguageState(saved);
          listeners.forEach((cb) => cb(saved));
        }
      } catch (err) {
        console.warn('[i18n] Eroare la încărcarea limbii salvate:', err.message);
      }
    };
    loadSavedLanguage();
    return () => {
      mounted = false;
    };
  }, []);

  const setLanguage = useCallback(async (nextLang) => {
    const normalized = nextLang === 'en' ? 'en' : 'ro';
    currentLanguage = normalized;
    setLanguageState(normalized);
    listeners.forEach((cb) => cb(normalized));
    try {
      await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
    } catch (err) {
      console.warn('[i18n] Eroare la salvarea limbii:', err.message);
    }
  }, []);

  const toggleLanguage = useCallback(() => {
    return setLanguage(currentLanguage === 'ro' ? 'en' : 'ro');
  }, [setLanguage]);

  const t = useCallback(
    (key, params = null) => tStatic(key, params, language),
    [language]
  );

  const dateLocale = language === 'en' ? enGB : ro;
  const intlLocale = language === 'en' ? 'en-GB' : 'ro-RO';

  const translateBadge = useCallback(
    (badge) => {
      if (!badge) return { name: '', description: '' };
      if (language === 'en' && badge.key) {
        const mapped = enDict?.badges?.items?.[badge.key];
        if (mapped) {
          return {
            name: mapped.name || badge.name,
            description: mapped.description || badge.description,
          };
        }
      }
      return {
        name: badge.name || '',
        description: badge.description || '',
      };
    },
    [language]
  );

  const value = useMemo(
    () => ({
      language,
      isEnglish: language === 'en',
      setLanguage,
      toggleLanguage,
      t,
      dateLocale,
      intlLocale,
      translateBadge,
    }),
    [language, setLanguage, toggleLanguage, t, dateLocale, intlLocale, translateBadge]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useTranslation() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      language: currentLanguage,
      isEnglish: currentLanguage === 'en',
      setLanguage: () => {},
      toggleLanguage: () => {},
      t: (key, params) => tStatic(key, params),
      dateLocale: currentLanguage === 'en' ? enGB : ro,
      intlLocale: currentLanguage === 'en' ? 'en-GB' : 'ro-RO',
      translateBadge: (badge) => ({ name: badge?.name || '', description: badge?.description || '' }),
    };
  }
  return ctx;
}
