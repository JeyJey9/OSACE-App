// src/stores/toast.js
import { reactive } from 'vue';

const toasts = reactive([]);
let nextId = 1;

export function showToast(message, type = 'info', duration = 4000) {
  const id = nextId++;
  toasts.push({ id, message: String(message || ''), type });
  if (duration > 0) {
    setTimeout(() => {
      dismissToast(id);
    }, duration);
  }
  return id;
}

export function dismissToast(id) {
  const idx = toasts.findIndex((t) => t.id === id);
  if (idx !== -1) toasts.splice(idx, 1);
}

export function useToasts() {
  return { toasts, showToast, dismissToast };
}
