import { useState, useEffect, useCallback, useMemo } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { getRoomById } from '../data/buildingData';

const MAX_RECENT_ROOMS = 5;

function getStorageKeys(userId) {
  const userKey = userId ? String(userId) : 'guest';
  return {
    favoritesKey: `@osace_map_favorites_v1_${userKey}`,
    recentsKey: `@osace_map_recents_v1_${userKey}`,
  };
}

export default function useSavedRooms(userId) {
  const [favoriteIds, setFavoriteIds] = useState([]);
  const [recentIds, setRecentIds] = useState([]);

  const { favoritesKey, recentsKey } = useMemo(() => getStorageKeys(userId), [userId]);

  useEffect(() => {
    let active = true;
    const loadSaved = async () => {
      try {
        const [favRaw, recRaw] = await Promise.all([
          AsyncStorage.getItem(favoritesKey),
          AsyncStorage.getItem(recentsKey),
        ]);
        if (!active) return;

        const parsedFav = favRaw ? JSON.parse(favRaw) : [];
        const parsedRec = recRaw ? JSON.parse(recRaw) : [];
        setFavoriteIds(Array.isArray(parsedFav) ? parsedFav.filter((id) => typeof id === 'string') : []);
        setRecentIds(
          Array.isArray(parsedRec)
            ? parsedRec.filter((id) => typeof id === 'string').slice(0, MAX_RECENT_ROOMS)
            : []
        );
      } catch {
        if (!active) return;
        setFavoriteIds([]);
        setRecentIds([]);
      }
    };

    loadSaved();
    return () => {
      active = false;
    };
  }, [favoritesKey, recentsKey]);

  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const favoriteRooms = useMemo(
    () => favoriteIds.map((id) => getRoomById(id)).filter(Boolean),
    [favoriteIds]
  );

  const recentRooms = useMemo(
    () => recentIds.map((id) => getRoomById(id)).filter(Boolean),
    [recentIds]
  );

  const isFavorite = useCallback(
    (roomId) => Boolean(roomId && favoriteIdSet.has(roomId)),
    [favoriteIdSet]
  );

  const toggleFavorite = useCallback(
    (roomOrId) => {
      if (!roomOrId) return;
      if (typeof roomOrId === 'object' && roomOrId.isSchematic) return;
      const roomId = typeof roomOrId === 'string' ? roomOrId : roomOrId.id;
      if (!roomId) return;

      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }

      setFavoriteIds((prev) => {
        const exists = prev.includes(roomId);
        const next = exists ? prev.filter((id) => id !== roomId) : [roomId, ...prev];
        AsyncStorage.setItem(favoritesKey, JSON.stringify(next)).catch(() => {});
        return next;
      });
    },
    [favoritesKey]
  );

  const addRecentRoom = useCallback(
    (roomOrId) => {
      if (!roomOrId) return;
      if (typeof roomOrId === 'object' && roomOrId.isSchematic) return;
      const roomId = typeof roomOrId === 'string' ? roomOrId : roomOrId.id;
      if (!roomId || !getRoomById(roomId)) return;

      setRecentIds((prev) => {
        const next = [roomId, ...prev.filter((id) => id !== roomId)].slice(0, MAX_RECENT_ROOMS);
        AsyncStorage.setItem(recentsKey, JSON.stringify(next)).catch(() => {});
        return next;
      });
    },
    [recentsKey]
  );

  const clearRecentRooms = useCallback(() => {
    setRecentIds([]);
    AsyncStorage.removeItem(recentsKey).catch(() => {});
  }, [recentsKey]);

  return {
    favoriteIds,
    recentIds,
    favoriteRooms,
    recentRooms,
    isFavorite,
    toggleFavorite,
    addRecentRoom,
    clearRecentRooms,
  };
}
