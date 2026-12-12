// src/features/Cosmetics/useSafeIsFocused.js
import { useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { NavigationContext } from '@react-navigation/native';

// Shared singleton AppState listener so all mounted cosmetic components share ONE OS subscription
let sharedAppActive = AppState.currentState === 'active';
const appStateSubscribers = new Set();
let appStateSub = null;

function subscribeAppActive(listener) {
  appStateSubscribers.add(listener);
  if (!appStateSub) {
    appStateSub = AppState.addEventListener('change', (nextState) => {
      const nextActive = nextState === 'active';
      if (nextActive !== sharedAppActive) {
        sharedAppActive = nextActive;
        appStateSubscribers.forEach((cb) => cb(sharedAppActive));
      }
    });
  }
  return () => {
    appStateSubscribers.delete(listener);
    if (appStateSubscribers.size === 0 && appStateSub) {
      appStateSub.remove();
      appStateSub = null;
    }
  };
}

/**
 * Safely tracks whether the enclosing React Navigation screen is focused AND the app is active.
 * Automatically pauses cosmetic animations on backgrounded Tab/Stack screens AND when the app
 * is minimized or the device screen is locked.
 */
export function useSafeIsFocused() {
  const navigation = useContext(NavigationContext);
  const [focused, setFocused] = useState(() =>
    navigation?.isFocused ? navigation.isFocused() : true
  );
  const [appActive, setAppActive] = useState(() => sharedAppActive);

  useEffect(() => {
    setAppActive(sharedAppActive);
    return subscribeAppActive(setAppActive);
  }, []);

  useEffect(() => {
    if (!navigation?.addListener) {
      setFocused(true);
      return undefined;
    }
    setFocused(navigation.isFocused ? navigation.isFocused() : true);
    const unsubFocus = navigation.addListener('focus', () => setFocused(true));
    const unsubBlur = navigation.addListener('blur', () => setFocused(false));
    return () => {
      unsubFocus?.();
      unsubBlur?.();
    };
  }, [navigation]);

  return focused && appActive;
}
