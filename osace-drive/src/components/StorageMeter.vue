<template>
  <div class="storage-widget" v-if="hasAnyData">
    <div class="widget-top">
      <div class="quota-meta">
        <span class="quota-title">Stocare Cloud</span>
        <span class="quota-figures">
          <strong>{{ formattedUsage }}</strong>
          <template v-if="formattedLimit"> / {{ formattedLimit }}</template>
          <template v-else-if="stats"> ({{ stats.totalDocuments || 0 }} fișiere)</template>
        </span>
      </div>
      <span v-if="percentUsage !== null" class="quota-pct">{{ percentUsage }}%</span>
    </div>

    <div class="progress-track" v-if="percentUsage !== null">
      <div class="progress-bar" :style="{ width: percentUsage + '%' }"></div>
    </div>

    <div class="quota-footer">
      <span class="status-indicator" v-if="isConnected">
        <span class="status-dot is-online"></span> Google Drive Conectat
      </span>
      <span class="status-indicator is-offline-text" v-else-if="driveHealth">
        <span class="status-dot is-offline"></span> Drive Deconectat
      </span>
      <span class="status-indicator" v-else>
        <span class="status-dot is-neutral"></span> Arhivă O.S.A.C.E.
      </span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { formatBytes } from '../utils/formatters';

const props = defineProps({
  stats: {
    type: Object,
    default: null,
  },
  driveHealth: {
    type: Object,
    default: null,
  },
});

const isConnected = computed(() => Boolean(props.driveHealth?.connected));

const quota = computed(() => props.driveHealth?.storageQuota || null);

const usageBytes = computed(() => {
  if (quota.value?.usageInDrive) return Number(quota.value.usageInDrive);
  if (quota.value?.usage) return Number(quota.value.usage);
  if (props.stats?.totalSizeBytes) return Number(props.stats.totalSizeBytes);
  return 0;
});

const limitBytes = computed(() => {
  if (quota.value?.limit && Number(quota.value.limit) > 0) {
    return Number(quota.value.limit);
  }
  return null;
});

const hasAnyData = computed(() => Boolean(props.stats || props.driveHealth));

const formattedUsage = computed(() => formatBytes(usageBytes.value));
const formattedLimit = computed(() => (limitBytes.value ? formatBytes(limitBytes.value) : null));

const percentUsage = computed(() => {
  if (!limitBytes.value) return null;
  const pct = (usageBytes.value / limitBytes.value) * 100;
  return Math.min(Math.max(pct, 0.1), 100).toFixed(1);
});
</script>

<style scoped>
.storage-widget {
  padding: 12px 14px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
}

.widget-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 8px;
}

.quota-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.quota-title {
  font-size: 0.6875rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-muted);
}

.quota-figures {
  font-size: 0.75rem;
  color: var(--text-secondary);
}

.quota-figures strong {
  color: var(--text-primary);
  font-weight: 600;
}

.quota-pct {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text-secondary);
  font-family: var(--font-mono);
}

.progress-track {
  width: 100%;
  height: 4px;
  background: rgba(255, 255, 255, 0.08);
  border-radius: var(--radius-full);
  overflow: hidden;
  margin-bottom: 8px;
}

.progress-bar {
  height: 100%;
  background: var(--primary);
  border-radius: var(--radius-full);
  transition: width 0.3s ease;
}

.quota-footer {
  display: flex;
  align-items: center;
}

.status-indicator {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.6875rem;
  color: var(--text-muted);
}

.is-offline-text {
  color: #fb7185;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.status-dot.is-online {
  background: #10b981;
  box-shadow: 0 0 6px #10b981;
}

.status-dot.is-offline {
  background: #f43f5e;
  box-shadow: 0 0 6px #f43f5e;
}

.status-dot.is-neutral {
  background: var(--primary);
}
</style>
