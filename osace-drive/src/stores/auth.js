// src/stores/auth.js
import { reactive, computed } from 'vue';
import api from '../services/api';

function readCachedUser() {
  try {
    const raw = localStorage.getItem('userData');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const DEFAULT_UPLOAD_LIMITS = {
  canUploadLarge: false,
  maxUploadMb: 150,
  maxBytes: 150 * 1024 * 1024,
};

const state = reactive({
  user: readCachedUser(),
  globalPermissions: [],
  rootPermissions: null,
  uploadLimits: { ...DEFAULT_UPLOAD_LIMITS },
  loaded: false,
  loading: false,
});

let inflightPromise = null;

export function useAuth() {
  const isAdmin = computed(() => state.user?.role === 'admin');
  const isCoordinator = computed(() => state.user?.role === 'coordonator');
  const isManager = computed(() => ['admin', 'coordonator'].includes(state.user?.role));
  const isVerified = computed(() => {
    if (!state.user) return false;
    if (isManager.value) return true;
    return state.user.isVerified === true || state.user.student_verification_status === 'verified';
  });

  function hasGlobalPerm(key) {
    if (isAdmin.value) return true;
    return state.globalPermissions.includes(key);
  }

  async function fetchMe(force = false) {
    const token = localStorage.getItem('userToken');
    if (!token) {
      state.user = null;
      state.globalPermissions = [];
      state.rootPermissions = null;
      state.uploadLimits = { ...DEFAULT_UPLOAD_LIMITS };
      state.loaded = true;
      return null;
    }

    if (state.loaded && !force) {
      return state.user;
    }
    if (inflightPromise && !force) {
      return inflightPromise;
    }

    state.loading = true;
    inflightPromise = api
      .get('/archive/me')
      .then((res) => {
        const data = res.data || {};
        if (data.user) {
          state.user = data.user;
          localStorage.setItem('userData', JSON.stringify(data.user));
        }
        state.globalPermissions = Array.isArray(data.globalPermissions) ? data.globalPermissions : [];
        state.rootPermissions = data.rootPermissions || null;
        if (data.uploadLimits && typeof data.uploadLimits.maxBytes === 'number') {
          state.uploadLimits = {
            canUploadLarge: Boolean(data.uploadLimits.canUploadLarge),
            maxUploadMb: Number(data.uploadLimits.maxUploadMb) || DEFAULT_UPLOAD_LIMITS.maxUploadMb,
            maxBytes: Number(data.uploadLimits.maxBytes) || DEFAULT_UPLOAD_LIMITS.maxBytes,
          };
        } else {
          state.uploadLimits = { ...DEFAULT_UPLOAD_LIMITS };
        }
        state.loaded = true;
        return state.user;
      })
      .catch((err) => {
        // Fallback la userData din localStorage dacă e doar eroare tranzitorie non-401
        if (!state.user) {
          state.user = readCachedUser();
        }
        state.loaded = true;
        throw err;
      })
      .finally(() => {
        state.loading = false;
        inflightPromise = null;
      });

    return inflightPromise;
  }

  function setSession(token, userObj) {
    if (token) localStorage.setItem('userToken', token);
    if (userObj) {
      localStorage.setItem('userData', JSON.stringify(userObj));
      state.user = userObj;
    }
    state.loaded = false;
  }

  function logout() {
    localStorage.removeItem('userToken');
    localStorage.removeItem('userData');
    state.user = null;
    state.globalPermissions = [];
    state.rootPermissions = null;
    state.uploadLimits = { ...DEFAULT_UPLOAD_LIMITS };
    state.loaded = false;
  }

  return {
    state,
    user: computed(() => state.user),
    globalPermissions: computed(() => state.globalPermissions),
    rootPermissions: computed(() => state.rootPermissions),
    uploadLimits: computed(() => state.uploadLimits),
    loaded: computed(() => state.loaded),
    isAdmin,
    isCoordinator,
    isManager,
    isVerified,
    hasGlobalPerm,
    fetchMe,
    setSession,
    logout,
  };
}
