// src/features/BadgeCatalog/badgeToastBus.js
const listeners = new Set();

export function enqueueUnlockedBadge(badge) {
  if (!badge) return;
  listeners.forEach((listener) => {
    try {
      listener({ type: 'enqueue', badge });
    } catch {}
  });
}

export function scheduleUnseenBadgeCheck(delayMs = 750) {
  listeners.forEach((listener) => {
    try {
      listener({ type: 'check', delayMs });
    } catch {}
  });
}

export function subscribeBadgeToastEvents(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
