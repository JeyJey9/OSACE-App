import React, { useEffect, useRef, useState } from 'react';
import { Text, StyleSheet, Animated } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from '../i18n/LanguageContext';

export default function NetworkBanner() {
  const { t } = useTranslation();
  const [isOffline, setIsOffline] = useState(false);
  const [showRestoredMsg, setShowRestoredMsg] = useState(false);
  const slideAnim = useRef(new Animated.Value(80)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const restoredTimer = useRef(null);
  const hideResetTimer = useRef(null);
  const insets = useSafeAreaInsets();

  const showBanner = () => {
    Animated.parallel([
      Animated.spring(slideAnim, { toValue: 0, useNativeDriver: true, tension: 80, friction: 10 }),
      Animated.timing(opacityAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
    ]).start();
  };

  const hideBanner = () => {
    Animated.parallel([
      Animated.spring(slideAnim, { toValue: 80, useNativeDriver: true, tension: 80, friction: 10 }),
      Animated.timing(opacityAnim, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start();
  };

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      // Nu tratăm isInternetReachable === null (stare tranzitorie la pornire) ca offline
      const offline = state.isConnected === false || state.isInternetReachable === false;

      setIsOffline((prev) => {
        if (prev && !offline) {
          setShowRestoredMsg(true);
          showBanner();

          if (restoredTimer.current) clearTimeout(restoredTimer.current);
          if (hideResetTimer.current) clearTimeout(hideResetTimer.current);

          restoredTimer.current = setTimeout(() => {
            hideBanner();
            hideResetTimer.current = setTimeout(() => setShowRestoredMsg(false), 350);
          }, 2500);
        } else if (!prev && offline) {
          setShowRestoredMsg(false);
          if (restoredTimer.current) clearTimeout(restoredTimer.current);
          if (hideResetTimer.current) clearTimeout(hideResetTimer.current);
          showBanner();
        } else if (!offline) {
          hideBanner();
        }
        return offline;
      });
    });

    return () => {
      unsubscribe();
      if (restoredTimer.current) clearTimeout(restoredTimer.current);
      if (hideResetTimer.current) clearTimeout(hideResetTimer.current);
    };
  }, []);

  const bgColor = showRestoredMsg ? '#27ae60' : '#e74c3c';
  const iconName = showRestoredMsg ? 'wifi' : 'wifi-outline';
  const message = showRestoredMsg ? t('common.network.restored') : t('common.network.offline');

  if (!isOffline && !showRestoredMsg) return null;

  return (
    <Animated.View
      style={[
        styles.banner,
        {
          backgroundColor: bgColor,
          paddingBottom: Math.max(insets?.bottom || 0, 4),
          minHeight: 40 + (insets?.bottom || 0),
          transform: [{ translateY: slideAnim }],
          opacity: opacityAnim,
        },
      ]}
    >
      <Ionicons name={iconName} size={16} color="white" />
      <Text style={styles.text}>{message}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
    elevation: 99,
    paddingTop: 6,
  },
  text: {
    color: 'white',
    fontWeight: '700',
    fontSize: 13,
    marginLeft: 8,
    letterSpacing: 0.2,
  },
});
