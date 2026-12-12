// src/utils/networkState.js
import { useEffect, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';

/**
 * Shared singleton NetInfo subscription so CustomHeader (mounted across every screen)
 * and NetworkBanner share ONE native OS connectivity listener instead of 8+ duplicates.
 */
let currentOnline = true;
const listeners = new Set();
let netInfoUnsub = null;

function isStateOnline(state) {
  return state?.isConnected !== false && state?.isInternetReachable !== false;
}

function ensureSubscribed() {
  if (netInfoUnsub) return;
  netInfoUnsub = NetInfo.addEventListener((state) => {
    const nextOnline = isStateOnline(state);
    if (nextOnline !== currentOnline) {
      currentOnline = nextOnline;
      listeners.forEach((cb) => cb(currentOnline));
    }
  });
}

export function subscribeNetworkOnline(callback) {
  listeners.add(callback);
  ensureSubscribed();
  return () => {
    listeners.delete(callback);
    if (listeners.size === 0 && netInfoUnsub) {
      netInfoUnsub();
      netInfoUnsub = null;
    }
  };
}

export function getNetworkOnline() {
  return currentOnline;
}

export function useNetworkOnline() {
  const [online, setOnline] = useState(() => currentOnline);

  useEffect(() => {
    setOnline(currentOnline);
    return subscribeNetworkOnline(setOnline);
  }, []);

  return online;
}
