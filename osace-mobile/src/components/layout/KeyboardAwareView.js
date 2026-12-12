import React, { useContext, useEffect, useRef, useState, useCallback, forwardRef } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  View,
  Platform,
  Keyboard,
  TextInput,
  StyleSheet,
} from 'react-native';
import { HeaderHeightContext } from '@react-navigation/elements';

/**
 * Calculează suprapunerea reală a tastaturii necompensată deja de sistemul de operare.
 * Pe Android (cu adjustResize activ) măsoară cât a micșorat OS-ul containerul (osShrunk)
 * și aplică doar diferența rămasă, eliminând dubla-compenare și banda neagră.
 */
function useKeyboardOverlap(enabled) {
  const restingHeightRef = useRef(0);
  const restingWidthRef = useRef(0);
  const currentHeightRef = useRef(0);
  const activeKbHeightRef = useRef(0);
  const pendingShrinkTimerRef = useRef(null);
  const applyTimerRef = useRef(null);

  const [overlap, setOverlap] = useState(0);
  const overlapRef = useRef(0);

  const updateOverlapState = useCallback((next) => {
    overlapRef.current = next;
    setOverlap((prev) => (Math.abs(prev - next) > 1 ? next : prev));
  }, []);

  const recomputeOverlap = useCallback(() => {
    if (!enabled || activeKbHeightRef.current <= 0) {
      updateOverlapState(0);
      return 0;
    }

    let next = activeKbHeightRef.current;
    if (Platform.OS === 'android') {
      const osShrunk =
        restingHeightRef.current > 0
          ? Math.max(0, restingHeightRef.current - currentHeightRef.current)
          : 0;
      next = Math.max(0, activeKbHeightRef.current - osShrunk);
      if (osShrunk > 40 && next < 24) {
        next = 0;
      }
    }

    updateOverlapState(next);
    return next;
  }, [enabled, updateOverlapState]);

  const handleLayout = useCallback(
    (event) => {
      const layout = event?.nativeEvent?.layout;
      const width = layout?.width;
      const height = layout?.height;
      if (typeof height !== 'number' || height <= 0 || Number.isNaN(height)) {
        return;
      }

      currentHeightRef.current = height;

      if (typeof width === 'number' && Math.abs(width - restingWidthRef.current) > 1) {
        restingWidthRef.current = width;
        restingHeightRef.current = height;
      } else if (restingHeightRef.current === 0 || height >= restingHeightRef.current) {
        if (pendingShrinkTimerRef.current) {
          clearTimeout(pendingShrinkTimerRef.current);
          pendingShrinkTimerRef.current = null;
        }
        restingHeightRef.current = height;
      } else if (activeKbHeightRef.current === 0) {
        if (restingHeightRef.current - height > 100) {
          if (pendingShrinkTimerRef.current) {
            clearTimeout(pendingShrinkTimerRef.current);
          }
          pendingShrinkTimerRef.current = setTimeout(() => {
            pendingShrinkTimerRef.current = null;
            if (activeKbHeightRef.current === 0 && currentHeightRef.current > 0) {
              restingHeightRef.current = currentHeightRef.current;
            }
          }, 450);
        } else {
          restingHeightRef.current = height;
        }
      }

      if (activeKbHeightRef.current > 0) {
        recomputeOverlap();
      }
    },
    [recomputeOverlap]
  );

  useEffect(() => {
    if (!enabled) {
      activeKbHeightRef.current = 0;
      updateOverlapState(0);
      return undefined;
    }

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      const kbHeight = event?.endCoordinates?.height || 0;
      if (kbHeight <= 0) return;

      if (pendingShrinkTimerRef.current) {
        clearTimeout(pendingShrinkTimerRef.current);
        pendingShrinkTimerRef.current = null;
      }

      activeKbHeightRef.current = kbHeight;

      if (Platform.OS === 'ios') {
        recomputeOverlap();
      } else {
        if (applyTimerRef.current) {
          clearTimeout(applyTimerRef.current);
        }
        applyTimerRef.current = setTimeout(() => {
          applyTimerRef.current = null;
          recomputeOverlap();
        }, 80);
      }
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      if (applyTimerRef.current) {
        clearTimeout(applyTimerRef.current);
        applyTimerRef.current = null;
      }
      activeKbHeightRef.current = 0;
      updateOverlapState(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
      if (pendingShrinkTimerRef.current) {
        clearTimeout(pendingShrinkTimerRef.current);
        pendingShrinkTimerRef.current = null;
      }
      if (applyTimerRef.current) {
        clearTimeout(applyTimerRef.current);
        applyTimerRef.current = null;
      }
    };
  }, [enabled, recomputeOverlap, updateOverlapState]);

  return { overlap, overlapRef, handleLayout };
}

function AndroidKeyboardAwareView({
  children,
  style,
  enabled = true,
  onLayout,
  ...rest
}) {
  const { overlap, handleLayout } = useKeyboardOverlap(enabled);
  const flatStyle = StyleSheet.flatten(style);
  const basePaddingBottom =
    typeof flatStyle?.paddingBottom === 'number' ? flatStyle.paddingBottom : 0;

  const combinedOnLayout = useCallback(
    (event) => {
      handleLayout(event);
      if (typeof onLayout === 'function') {
        onLayout(event);
      }
    },
    [handleLayout, onLayout]
  );

  return (
    <View
      style={[
        { flex: 1 },
        style,
        overlap > 0 ? { paddingBottom: basePaddingBottom + overlap } : null,
      ]}
      onLayout={combinedOnLayout}
      {...rest}
    >
      {children}
    </View>
  );
}

/**
 * Wrapper global pentru evitarea tastaturii pe iOS și Android (inclusiv edgeToEdgeEnabled și Modal).
 */
export function KeyboardAwareView({
  children,
  style,
  isModal = false,
  keyboardVerticalOffset,
  enabled = true,
  onLayout,
  ...rest
}) {
  const headerHeight = useContext(HeaderHeightContext) ?? 0;

  if (Platform.OS === 'ios') {
    const resolvedOffset =
      keyboardVerticalOffset !== undefined
        ? keyboardVerticalOffset
        : isModal
          ? 0
          : headerHeight;

    return (
      <KeyboardAvoidingView
        behavior="padding"
        enabled={enabled}
        keyboardVerticalOffset={resolvedOffset}
        style={[{ flex: 1 }, style]}
        onLayout={onLayout}
        {...rest}
      >
        {children}
      </KeyboardAvoidingView>
    );
  }

  return (
    <AndroidKeyboardAwareView style={style} enabled={enabled} onLayout={onLayout} {...rest}>
      {children}
    </AndroidKeyboardAwareView>
  );
}

/**
 * ScrollView care evită tastatura fără padding exterior pe container și derulează automat
 * până când câmpul activ este complet vizibil deasupra tastaturii.
 */
export const KeyboardAwareScrollView = forwardRef(function KeyboardAwareScrollView(
  {
    children,
    style,
    contentContainerStyle,
    isModal = false,
    keyboardVerticalOffset,
    extraScrollHeight = 36,
    enabled = true,
    onScroll,
    scrollEventThrottle = 16,
    keyboardShouldPersistTaps = 'handled',
    keyboardDismissMode,
    ...scrollProps
  },
  ref
) {
  const containerRef = useRef(null);
  const scrollRef = useRef(null);
  const scrollYRef = useRef(0);
  const scrollTimerRef = useRef(null);

  const { overlap, overlapRef, handleLayout } = useKeyboardOverlap(enabled);

  const setMergedRef = useCallback(
    (node) => {
      scrollRef.current = node;
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref && typeof ref === 'object') {
        ref.current = node;
      }
    },
    [ref]
  );

  const handleScroll = useCallback(
    (e) => {
      const y = e?.nativeEvent?.contentOffset?.y;
      if (typeof y === 'number') {
        scrollYRef.current = y;
      }
      if (typeof onScroll === 'function') {
        onScroll(e);
      }
    },
    [onScroll]
  );

  useEffect(() => {
    if (!enabled) return undefined;

    const eventName = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const sub = Keyboard.addListener(eventName, (event) => {
      const kbHeight = event?.endCoordinates?.height || 0;
      if (!kbHeight) return;

      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      const delayMs = Platform.OS === 'ios' ? 60 : 140;

      scrollTimerRef.current = setTimeout(() => {
        scrollTimerRef.current = null;
        const focused = TextInput.State?.currentlyFocusedInput?.();
        if (
          !focused ||
          typeof focused.measureInWindow !== 'function' ||
          !containerRef.current ||
          typeof containerRef.current.measureInWindow !== 'function'
        ) {
          return;
        }

        try {
          containerRef.current.measureInWindow((_cx, containerY, _cw, containerH) => {
            if (typeof containerY !== 'number' || typeof containerH !== 'number') return;

            focused.measureInWindow((_ix, inputY, _iw, inputH) => {
              if (typeof inputY !== 'number' || typeof inputH !== 'number') return;

              const currentOverlap = overlapRef.current;
              const visibleBottom = containerY + containerH - currentOverlap;
              const inputBottom = inputY + inputH + extraScrollHeight;

              if (inputBottom > visibleBottom && scrollRef.current?.scrollTo) {
                const delta = inputBottom - visibleBottom;
                scrollRef.current.scrollTo({
                  y: Math.max(0, scrollYRef.current + delta),
                  animated: true,
                });
              }
            });
          });
        } catch (_) {}
      }, delayMs);
    });

    return () => {
      sub.remove();
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    };
  }, [enabled, extraScrollHeight, overlapRef]);

  const flatContentStyle = StyleSheet.flatten(contentContainerStyle);
  const basePaddingBottom =
    typeof flatContentStyle?.paddingBottom === 'number' ? flatContentStyle.paddingBottom : 0;

  const needsScrollTracking = Boolean(enabled || typeof onScroll === 'function');

  return (
    <View ref={containerRef} style={{ flex: 1 }} onLayout={enabled ? handleLayout : undefined}>
      <ScrollView
        ref={setMergedRef}
        style={style}
        contentContainerStyle={[
          contentContainerStyle,
          overlap > 0 ? { paddingBottom: basePaddingBottom + overlap + 16 } : null,
        ]}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        keyboardDismissMode={
          keyboardDismissMode || (Platform.OS === 'ios' ? 'interactive' : 'on-drag')
        }
        onScroll={needsScrollTracking ? handleScroll : undefined}
        scrollEventThrottle={needsScrollTracking ? scrollEventThrottle : 0}
        {...scrollProps}
      >
        {children}
      </ScrollView>
    </View>
  );
});

export default KeyboardAwareView;
