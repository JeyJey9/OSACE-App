<template>
  <div class="toast-container" aria-live="polite">
    <div
      v-for="toast in toasts"
      :key="toast.id"
      class="toast-item"
      :class="`toast-${toast.type}`"
      @click="dismissToast(toast.id)"
    >
      <span class="toast-dot"></span>
      <span class="toast-msg">{{ toast.message }}</span>
      <button class="toast-close" type="button" aria-label="Închide">&times;</button>
    </div>
  </div>
</template>

<script setup>
import { useToasts } from '../stores/toast';
const { toasts, dismissToast } = useToasts();
</script>

<style scoped>
.toast-container {
  position: fixed;
  bottom: 20px;
  right: 20px;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 380px;
  pointer-events: none;
}

.toast-item {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: var(--radius-md);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-strong);
  box-shadow: var(--shadow-lg);
  color: var(--text-primary);
  font-size: 0.8125rem;
  cursor: pointer;
  animation: fadeIn 0.15s ease;
}

.toast-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--primary);
}

.toast-success { border-color: rgba(16, 185, 129, 0.4); }
.toast-success .toast-dot { background: #10b981; }

.toast-error { border-color: rgba(244, 63, 94, 0.45); }
.toast-error .toast-dot { background: #f43f5e; }

.toast-warning { border-color: rgba(245, 158, 11, 0.45); }
.toast-warning .toast-dot { background: #f59e0b; }

.toast-msg {
  flex: 1;
  line-height: 1.4;
}

.toast-close {
  background: none;
  border: none;
  color: var(--text-muted);
  font-size: 1rem;
  cursor: pointer;
  padding: 0 2px;
}

@media (max-width: 640px) {
  .toast-container {
    left: 12px;
    right: 12px;
    bottom: 12px;
    max-width: none;
  }
}
</style>
