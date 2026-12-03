// src/features/Auth/PermissionContext.js
import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { AppState } from 'react-native';
import api from '../../services/api';
import { useAuth } from './AuthContext';
import { PERMISSIONS } from '../../constants/permissions';

const PermissionContext = createContext({});
const FOREGROUND_SYNC_INTERVAL_MS = 30 * 1000;

export const PermissionProvider = ({ children }) => {
  const { user } = useAuth();
  const [globalPermissions, setGlobalPermissions] = useState([]);
  const [teamEvents, setTeamEvents] = useState([]);
  const lastFetchRef = useRef(0);
  const userId = user?.id || user?.userId || null;
  const userRole = user?.role || null;

  // Preluăm datele de acces de la server
  const fetchAccess = useCallback(async () => {
    if (!userId) {
      setGlobalPermissions([]);
      setTeamEvents([]);
      return;
    }
    try {
      const res = await api.get('/api/events/my-access');
      setGlobalPermissions(res.data.globalPermissions || []);
      setTeamEvents(res.data.teamEvents || []);
      lastFetchRef.current = Date.now();
    } catch (error) {
      console.error('[PermissionContext] Eroare la preluarea permisiunilor:', error);
    }
  }, [userId]);

  // Se rulează automat când se schimbă userId sau rolul (ex: promovare/retrogradare în timp real)
  useEffect(() => {
    fetchAccess();
  }, [fetchAccess, userRole]);

  // Re-sincronizare la revenirea în prim-plan (throttled la 30s)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && userId) {
        const now = Date.now();
        if (now - lastFetchRef.current >= FOREGROUND_SYNC_INTERVAL_MS) {
          lastFetchRef.current = now;
          fetchAccess();
        }
      }
    });

    return () => {
      subscription.remove();
    };
  }, [userId, fetchAccess]);

  const can = useCallback((actionKey, event = null) => {
    if (!user) return false;

    // Adminul poate face absolut orice
    if (user.role === 'admin') return true;

    // Verificăm dacă are permisiunea globală "bifată" în panou
    const hasGlobal = globalPermissions.includes(actionKey);

    // Dacă acțiunea este legată de un eveniment specific (Editare, Scanare QR etc.)
    if (event) {
      const isCreator = String(event.created_by) === String(user.id || user.userId);
      const isTeamMember = teamEvents.map(String).includes(String(event.id));

      const teamAllowedActions = [PERMISSIONS.SCAN_QR, PERMISSIONS.EDIT_EVENTS, PERMISSIONS.MANAGE_PARTICIPANTS];

      if (isCreator) return true;
      if (isTeamMember && teamAllowedActions.includes(actionKey)) return true;
    }

    return hasGlobal;
  }, [user, globalPermissions, teamEvents]);

  const hasManagementAccess = Boolean(
    user && (
      user.role === 'admin' ||
      user.role === 'coordonator' ||
      (globalPermissions && globalPermissions.length > 0) ||
      (teamEvents && teamEvents.length > 0)
    )
  );

  return (
    <PermissionContext.Provider value={{
      can,
      refreshPermissions: fetchAccess,
      globalPermissions,
      teamEvents,
      hasManagementAccess,
    }}>
      {children}
    </PermissionContext.Provider>
  );
};

export const usePermissions = () => useContext(PermissionContext);
