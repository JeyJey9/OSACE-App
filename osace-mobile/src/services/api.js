import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import { Alert } from 'react-native';
import Toast from 'react-native-toast-message';
import { getCurrentLanguage, tStatic } from '../i18n/LanguageContext';

const API_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (__DEV__ ? 'http://100.124.204.20:3000' : 'https://api.osace.ro');

if (__DEV__) {
  console.log('[API] Base URL:', API_URL);
}
const TOKEN_KEY = 'userToken';

const api = axios.create({
  baseURL: API_URL,
  timeout: 8000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Interceptor-ul pentru REQUEST: citește din memorie (defaults.headers) sau fallback la SecureStore
api.interceptors.request.use(
  async (config) => {
    config.headers['Accept-Language'] = getCurrentLanguage();
    const defaultAuth = api.defaults.headers.common['Authorization'];
    if (defaultAuth) {
      if (!config.headers.Authorization) {
        config.headers.Authorization = defaultAuth;
      }
      return config;
    }

    const token = await SecureStore.getItemAsync(TOKEN_KEY);
    if (token) {
      const bearer = `Bearer ${token}`;
      api.defaults.headers.common['Authorization'] = bearer;
      config.headers.Authorization = bearer;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

let responseInterceptorId = null;

// Funcția de setup pentru interceptorul de RĂSPUNS (evită înregistrarea multiplă)
export const setupAxiosInterceptors = (logoutCallback) => {
  if (responseInterceptorId !== null) {
    api.interceptors.response.eject(responseInterceptorId);
    responseInterceptorId = null;
  }

  let isAlertShown = false;

  responseInterceptorId = api.interceptors.response.use(
    (response) => {
      // Verificăm dacă răspunsul include un badge nou deblocat
      if (response?.data?.unlocked_badge) {
        const badge = response.data.unlocked_badge;
        Toast.show({
          type: 'success',
          text1: tStatic('common.badges.unlockedTitle'),
          text2: tStatic('common.badges.unlockedBody', { name: badge.name }),
          visibilityTime: 4000,
        });
      }
      return response;
    },

    async (error) => {
      const { status } = error.response || {};

      const failedUrl = error.config?.url || '';
      const isAuthUrl = failedUrl.startsWith('/api/auth/') || failedUrl.includes('/auth/');
      const isQrScanUrl = failedUrl.includes('/confirm-presence');
      const serverErrorMsg = error.response?.data?.error || '';

      // Delogăm automat doar dacă token-ul JWT este invalid/expirat (401 sau mesajul explicit de token expirat),
      // nu și pe erori 403 de permisiuni / cont neverificat (student_not_verified) sau cod QR expirat.
      const isSessionExpired =
        status === 401 ||
        (status === 403 && serverErrorMsg === 'Token invalid sau expirat.');

      if (isSessionExpired && !isAlertShown) {
        if (isAuthUrl || isQrScanUrl) {
          // Dacă e traseu de autentificare sau scanare QR, lăsăm componenta apelantă să gestioneze răspunsul.
        } else {
          // Este o eroare de token pe un URL protejat, deci sesiunea CHIAR a expirat
          isAlertShown = true;

          Alert.alert(
            tStatic('common.session.expiredTitle'),
            tStatic('common.session.expiredBody'),
            [
              {
                text: tStatic('common.ok'),
                onPress: () => {
                  isAlertShown = false;
                  logoutCallback();
                },
              },
            ],
            { cancelable: false }
          );
        }
      }

      // Respingem eroarea pentru ca .catch()-ul local să o poată prinde
      return Promise.reject(error);
    }
  );
};

export default api;
