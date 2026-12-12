import React, { createContext, useState, useContext, useEffect, useRef, useCallback, useMemo } from 'react';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api, { setupAxiosInterceptors } from '../../services/api';
import { Alert, AppState } from 'react-native';
import screenCache from '../../services/screenCache';

const TOKEN_KEY = 'userToken';
const CACHED_USER_KEY = '@cached_user';
export const EXPO_PUSH_TOKEN_KEY = '@expo_push_token';
const FOREGROUND_SYNC_INTERVAL_MS = 30 * 1000;

const AuthContext = createContext({
  user: null,
  loading: true,
  login: async () => {},
  logout: async () => {},
  updateUser: () => {},
  reloadUser: async () => {},
  updateToken: async () => {},
});

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const userRef = useRef(user);
  const lastSyncRef = useRef(0);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const updateToken = useCallback(async (newToken) => {
    if (!newToken) return;
    await SecureStore.setItemAsync(TOKEN_KEY, newToken);
    api.defaults.headers.common['Authorization'] = `Bearer ${newToken}`;
  }, []);

  // --- Funcția de Logout ---
  const logout = useCallback(async () => {
    try {
      // Dezactivăm token-ul push pe server înainte de a șterge JWT-ul
      try {
        const pushToken = await AsyncStorage.getItem(EXPO_PUSH_TOKEN_KEY);
        if (pushToken) {
          await api.post(
            '/api/profile/push-token/delete',
            { token: pushToken },
            { timeout: 3000 }
          ).catch(() => {});
          await AsyncStorage.removeItem(EXPO_PUSH_TOKEN_KEY).catch(() => {});
        }
      } catch {}

      await SecureStore.deleteItemAsync(TOKEN_KEY);
      await AsyncStorage.removeItem(CACHED_USER_KEY).catch(() => {});
      delete api.defaults.headers.common['Authorization'];
      // Șterge cache-ul de date al ecranelor la logout — următorul user începe curat
      screenCache.clear();
    } catch (e) {
      console.error('[AuthContext] Eroare la ștergerea token-ului:', e);
    } finally {
      setUser(null);
    }
  }, []);

  // Hook pentru a seta interceptorul global
  useEffect(() => {
    setupAxiosInterceptors(logout);
  }, [logout]);

  // Hook-ul de încărcare a aplicației
  useEffect(() => {
    async function loadToken() {
      try {
        const storedToken = await SecureStore.getItemAsync(TOKEN_KEY);

        if (storedToken) {
          api.defaults.headers.common['Authorization'] = `Bearer ${storedToken}`;
          const profileResponse = await api.get('/api/profile/me');
          setUser(profileResponse.data);
          lastSyncRef.current = Date.now();
          AsyncStorage.setItem(CACHED_USER_KEY, JSON.stringify(profileResponse.data)).catch(() => {});
          console.log('[AuthContext] Token valid, restaurare sesiune reușită.');
        }
      } catch (e) {
        console.error('[AuthContext] Restaurare sesiune eșuată:', e.message);

        const isAuthRejected =
          e.response && (e.response.status === 401 || e.response.status === 403);

        if (isAuthRejected) {
          // Token expirat sau invalid pe server → curățăm sesiunea locală
          await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
          await AsyncStorage.removeItem(CACHED_USER_KEY).catch(() => {});
          delete api.defaults.headers.common['Authorization'];
          setUser(null);
        } else {
          // Eroare de rețea/timeout/server temporar → PĂSTRĂM token-ul și încercăm snapshot-ul local
          try {
            const cachedRaw = await AsyncStorage.getItem(CACHED_USER_KEY);
            if (cachedRaw) {
              const cachedUser = JSON.parse(cachedRaw);
              if (cachedUser && (cachedUser.id || cachedUser.userId)) {
                setUser(cachedUser);
                console.log('[AuthContext] Sesiune restaurată din cache offline.');
                return;
              }
            }
          } catch {}

          if (e.message?.includes('Network Error') || e.message?.includes('timeout') || e.code === 'ECONNABORTED') {
            Alert.alert('Eroare de Conexiune', 'Nu s-a putut contacta serverul API. Verifică conexiunea.');
          }
          setUser(null);
        }
      } finally {
        setLoading(false);
      }
    }

    loadToken();
  }, []);

  // --- Funcția de Login ---
  const login = useCallback(async (token) => {
    try {
      await SecureStore.setItemAsync(TOKEN_KEY, token);
      api.defaults.headers.common['Authorization'] = `Bearer ${token}`;

      const profileResponse = await api.get('/api/profile/me');
      setUser(profileResponse.data);
      lastSyncRef.current = Date.now();
      AsyncStorage.setItem(CACHED_USER_KEY, JSON.stringify(profileResponse.data)).catch(() => {});
    } catch (e) {
      console.error('[AuthContext] Eroare la login:', e);
      setUser(null);
      await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
      await AsyncStorage.removeItem(CACHED_USER_KEY).catch(() => {});
      delete api.defaults.headers.common['Authorization'];
      throw e;
    }
  }, []);

  // --- Actualizare locală a datelor utilizatorului ---
  const updateUser = useCallback((newUserData) => {
    if (!newUserData || typeof newUserData !== 'object') return;
    setUser((currentUser) => {
      if (!currentUser) return null;
      const updatedUser = { ...currentUser, ...newUserData };
      try {
        const nextJson = JSON.stringify(updatedUser);
        if (nextJson === JSON.stringify(currentUser)) {
          return currentUser;
        }
        AsyncStorage.setItem(CACHED_USER_KEY, nextJson).catch(() => {});
      } catch {
        AsyncStorage.setItem(CACHED_USER_KEY, JSON.stringify(updatedUser)).catch(() => {});
      }
      return updatedUser;
    });
  }, []);

  // --- Reîmprospătare din server (rol, verificare student, profil) ---
  const reloadUser = useCallback(async () => {
    try {
      const response = await api.get('/api/profile/me');
      const nextData = response.data;
      lastSyncRef.current = Date.now();
      setUser((currentUser) => {
        try {
          const nextJson = JSON.stringify(nextData);
          if (currentUser && nextJson === JSON.stringify(currentUser)) {
            return currentUser;
          }
          AsyncStorage.setItem(CACHED_USER_KEY, nextJson).catch(() => {});
        } catch {
          AsyncStorage.setItem(CACHED_USER_KEY, JSON.stringify(nextData)).catch(() => {});
        }
        return nextData;
      });
      return nextData;
    } catch (error) {
      console.error('Eroare la reîncărcarea utilizatorului:', error);
      return null;
    }
  }, []);

  // Sincronizare silențioasă la revenirea în aplicație (pentru promovări de rol / verificare în timp real)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && userRef.current) {
        const now = Date.now();
        if (now - lastSyncRef.current >= FOREGROUND_SYNC_INTERVAL_MS) {
          lastSyncRef.current = now;
          reloadUser();
        }
      }
    });

    return () => {
      subscription.remove();
    };
  }, [reloadUser]);

  const authValue = useMemo(
    () => ({ user, loading, login, logout, updateUser, reloadUser, updateToken }),
    [user, loading, login, logout, updateUser, reloadUser, updateToken]
  );

  return (
    <AuthContext.Provider value={authValue}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  return useContext(AuthContext);
};
