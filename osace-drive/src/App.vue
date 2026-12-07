<template>
  <div class="app-root">
    <router-view />
    <ToastContainer />
  </div>
</template>

<script setup>
import { onMounted, onUnmounted } from 'vue';
import ToastContainer from './components/ToastContainer.vue';
import api from './services/api';

const EXTENSION_PATTERN = /(chrome|moz|safari|safari-web|edge)-extension:\/\//i;
let lastReportedAt = 0;

function isExtensionError(message, stack, filename) {
  return (
    (typeof filename === 'string' && EXTENSION_PATTERN.test(filename)) ||
    (typeof stack === 'string' && EXTENSION_PATTERN.test(stack)) ||
    (typeof message === 'string' && EXTENSION_PATTERN.test(message))
  );
}

function reportClientError(message, stack, component, filename) {
  const token = localStorage.getItem('userToken');
  if (!token || !message) return;
  if (isExtensionError(message, stack, filename)) return;
  const now = Date.now();
  if (now - lastReportedAt < 5000) return;
  lastReportedAt = now;

  api
    .post('/admin/ops/client-error', {
      source: 'web',
      level: 'error',
      message: String(message).slice(0, 1500),
      stack: stack ? String(stack).slice(0, 6000) : null,
      url: window.location.href,
      component: component || 'global',
    })
    .catch(() => {});
}

function onWindowError(event) {
  if (!event?.message) return;
  reportClientError(event.message, event.error?.stack, 'window.onerror', event.filename);
}

function onUnhandledRejection(event) {
  const reason = event?.reason;
  const msg = reason?.message || (typeof reason === 'string' ? reason : null);
  if (!msg || reason?.isAxiosError) return; // Erorile HTTP 500 sunt deja logate pe backend
  reportClientError(msg, reason?.stack, 'unhandledrejection');
}

onMounted(() => {
  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);
});

onUnmounted(() => {
  window.removeEventListener('error', onWindowError);
  window.removeEventListener('unhandledrejection', onUnhandledRejection);
});
</script>

<style scoped>
.app-root {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
</style>
