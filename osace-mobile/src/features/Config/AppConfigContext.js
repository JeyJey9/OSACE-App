import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../../services/api';
import { useAuth } from '../Auth/AuthContext';

const FEATURES_CACHE_KEY = '@app_features_cache';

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

  const refreshFeatures = useCallback(async () => {
    setLoadingFeatures(true);
    try {
      const res = await api.get('/api/config/features');
      const next = {
        ...DEFAULT_FEATURES,
        ...(res?.data || {}),
      };
      setFeatures(next);
      AsyncStorage.setItem(FEATURES_CACHE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    } catch (err) {
      return null;
    } finally {
      setLoadingFeatures(false);
    }
  }, []);

  useEffect(() => {
    refreshFeatures();
  }, [refreshFeatures, user?.id, user?.role]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshFeatures();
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
