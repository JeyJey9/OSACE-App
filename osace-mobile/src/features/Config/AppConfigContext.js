import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../../services/api';
import { useAuth } from '../Auth/AuthContext';

const FEATURES_CACHE_KEY = '@app_features_cache';
const FOREGROUND_FEATURES_THROTTLE_MS = 60 * 1000;

const DEFAULT_FEATURES = {
  secret_santa_enabled: false,
  secret_santa: null,
  merch_shop_enabled: false,
};

const AppConfigContext = createContext({
  features: DEFAULT_FEATURES,
  loadingFeatures: false,
  refreshFeatures: async () => DEFAULT_FEATURES,
});

export function AppConfigProvider({ children }) {
  const { user } = useAuth();
  const [features, setFeatures] = useState(DEFAULT_FEATURES);
  const [loadingFeatures, setLoadingFeatures] = useState(false);
  const lastFetchRef = useRef(0);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(FEATURES_CACHE_KEY)
      .then((raw) => {
        if (!mounted || !raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          setFeatures({ ...DEFAULT_FEATURES, ...parsed });
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const refreshFeatures = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoadingFeatures(true);
    try {
      const res = await api.get('/api/config/features');
      const next = {
        ...DEFAULT_FEATURES,
        ...(res?.data || {}),
      };
      lastFetchRef.current = Date.now();
      setFeatures((prev) => {
        try {
          const nextJson = JSON.stringify(next);
          if (nextJson === JSON.stringify(prev)) return prev;
          AsyncStorage.setItem(FEATURES_CACHE_KEY, nextJson).catch(() => {});
        } catch {
          AsyncStorage.setItem(FEATURES_CACHE_KEY, JSON.stringify(next)).catch(() => {});
        }
        return next;
      });
      return next;
    } catch (err) {
      return null;
    } finally {
      if (!silent) setLoadingFeatures(false);
    }
  }, []);

  useEffect(() => {
    refreshFeatures({ silent: true });
  }, [refreshFeatures, user?.id, user?.role]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        const now = Date.now();
        if (now - lastFetchRef.current >= FOREGROUND_FEATURES_THROTTLE_MS) {
          refreshFeatures({ silent: true });
        }
      }
    });
    return () => sub.remove();
  }, [refreshFeatures]);

  const value = useMemo(
    () => ({
      features,
      loadingFeatures,
      refreshFeatures,
    }),
    [features, loadingFeatures, refreshFeatures]
  );

  return (
    <AppConfigContext.Provider value={value}>
      {children}
    </AppConfigContext.Provider>
  );
}

export function useAppConfig() {
  return useContext(AppConfigContext);
}
