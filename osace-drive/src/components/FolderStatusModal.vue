<template>
  <div class="modal-overlay" @click.self="!isSaving && $emit('close')">
    <div class="status-dialog panel animate-fade-in">
      <div class="modal-head">
        <div class="modal-title-wrap">
          <span class="status-head-dot" :style="{ background: currentMeta?.color || '#71717a' }"></span>
          <div class="head-texts">
            <h3>Status Director</h3>
            <span class="head-sub" :title="folder.name">{{ folder.name }}</span>
          </div>
        </div>
        <button class="btn btn-ghost btn-sm btn-icon-only" :disabled="isSaving" @click="$emit('close')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      <div class="status-options-list">
        <button
          v-for="opt in FOLDER_STATUS_OPTIONS"
          :key="opt.key"
          type="button"
          class="status-option-row"
          :class="{ 'is-active': folder.status === opt.key }"
          :style="
            folder.status === opt.key
              ? { background: opt.bg, borderColor: opt.border }
              : {}
          "
          :disabled="isSaving"
          @click="selectStatus(opt.key)"
        >
          <span class="opt-dot" :style="{ background: opt.color, boxShadow: `0 0 8px ${opt.color}88` }"></span>
          <span class="opt-label" :style="{ color: opt.textColor }">{{ opt.label }}</span>
          <span v-if="folder.status === opt.key" class="opt-check" :style="{ color: opt.textColor }">✓</span>
        </button>

        <button
          type="button"
          class="status-option-row status-clear-row"
          :class="{ 'is-active': !folder.status }"
          :disabled="isSaving"
          @click="selectStatus(null)"
        >
          <span class="opt-dot opt-dot-empty"></span>
          <span class="opt-label">Fără status</span>
          <span v-if="!folder.status" class="opt-check">✓</span>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import api from '../services/api';
import { showToast } from '../stores/toast';
import { FOLDER_STATUS_OPTIONS, getFolderStatusMeta } from '../utils/folderStatus';

const props = defineProps({
  folder: {
    type: Object,
    required: true,
  },
});

const emit = defineEmits(['close', 'updated']);
const isSaving = ref(false);

const currentMeta = computed(() => getFolderStatusMeta(props.folder?.status));

async function selectStatus(nextStatus) {
  if ((props.folder?.status || null) === (nextStatus || null)) {
    emit('close');
    return;
  }
  isSaving.value = true;
  try {
    const res = await api.patch(`/archive/folders/${props.folder.id}/status`, {
      status: nextStatus,
    });
    const meta = getFolderStatusMeta(nextStatus);
    showToast(
      meta ? `Status actualizat: ${meta.label}` : 'Statusul folderului a fost eliminat.',
      'success'
    );
    emit('updated', res.data.folder);
    emit('close');
  } catch (err) {
    showToast(err.response?.data?.error || 'Nu s-a putut actualiza statusul.', 'error');
  } finally {
    isSaving.value = false;
  }
}
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.65);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 16px;
}

.status-dialog {
  width: 100%;
  max-width: 360px;
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}

.modal-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border-default);
}

.modal-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.status-head-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

.head-texts {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.head-texts h3 {
  font-size: 0.9rem;
  font-weight: 600;
  margin: 0;
}

.head-sub {
  font-size: 0.72rem;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.status-options-list {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.status-option-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 14px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-default);
  background: var(--bg-surface-elevated);
  color: var(--text-primary);
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
  text-align: left;
}

.status-option-row:hover:not(:disabled) {
  border-color: var(--border-strong);
  transform: translateY(-1px);
}

.status-option-row:disabled {
  opacity: 0.6;
  cursor: wait;
}

.opt-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

.opt-dot-empty {
  background: transparent;
  border: 1.5px dashed var(--text-muted);
}

.opt-label {
  flex: 1;
}

.opt-check {
  font-weight: 700;
  font-size: 0.9rem;
}

.status-clear-row {
  color: var(--text-secondary);
  margin-top: 2px;
}
</style>
