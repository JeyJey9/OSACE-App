<template>
  <div class="modal-overlay" @click.self="!isSubmitting && $emit('close')">
    <div class="modal-dialog panel animate-fade-in">
      <div class="modal-head">
        <div class="modal-title-wrap">
          <svg
            v-if="activeMode === 'copy'"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            class="text-primary"
          >
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
          </svg>
          <svg
            v-else
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            class="text-primary"
          >
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
            <path d="M12 11l3 3-3 3"></path>
            <path d="M9 14h6"></path>
          </svg>
          <h3>{{ modalTitle }}</h3>
        </div>
        <button class="btn btn-ghost btn-sm btn-icon-only" :disabled="isSubmitting" @click="$emit('close')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      <form @submit.prevent="handleSubmit" class="modal-body">
        <!-- Mode Switcher (Mută / Copiază) -->
        <div v-if="canMove" class="mode-switch" role="tablist">
          <button
            type="button"
            class="mode-tab"
            :class="{ active: activeMode === 'move' }"
            :disabled="isSubmitting"
            @click="activeMode = 'move'"
          >
            Mută
          </button>
          <button
            type="button"
            class="mode-tab"
            :class="{ active: activeMode === 'copy' }"
            :disabled="isSubmitting"
            @click="activeMode = 'copy'"
          >
            Copiază
          </button>
        </div>

        <!-- Summary of items being transferred -->
        <div class="transfer-summary">
          <span class="summary-label">Selectate:</span>
          <span class="summary-value" :title="summaryTooltip">{{ itemsSummary }}</span>
        </div>

        <div class="form-field">
          <label>Director Destinație</label>
          <FolderPicker
            v-model="targetFolderId"
            :folders="availableFolders"
            :current-folder-id="currentFolderId"
            :allow-root="allowRoot"
            :loading="isLoadingFolders"
            :disabled-ids="disabledFolderIds"
          />
        </div>

        <p v-if="activeMode === 'move' && isSameLocationForAll" class="hint-text">
          Elementele selectate se află deja în această locație. Alege alt director sau comută pe „Copiază” pentru a crea o copie.
        </p>
        <p v-else-if="activeMode === 'copy' && folders.length > 0" class="hint-text">
          Folderele vor fi copiate împreună cu subdirectoarele și fișierele accesibile din interior (maxim 250 elemente/folder).
        </p>

        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" @click="$emit('close')" :disabled="isSubmitting">
            Anulează
          </button>
          <button
            type="submit"
            class="btn btn-primary"
            :disabled="isSubmitting || isLoadingFolders || isSubmitDisabled"
          >
            <span v-if="isSubmitting">{{ activeMode === 'copy' ? 'Se copiază...' : 'Se mută...' }}</span>
            <span v-else>{{ activeMode === 'copy' ? 'Copiază aici' : 'Mută aici' }}</span>
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import api from '../services/api';
import { showToast } from '../stores/toast';
import FolderPicker from './FolderPicker.vue';

const props = defineProps({
  mode: {
    type: String,
    default: 'move', // 'move' | 'copy'
  },
  folders: {
    type: Array,
    default: () => [],
  },
  documents: {
    type: Array,
    default: () => [],
  },
  currentFolderId: {
    type: Number,
    default: null,
  },
  canMove: {
    type: Boolean,
    default: true,
  },
  allowRoot: {
    type: Boolean,
    default: true,
  },
});

const emit = defineEmits(['close', 'transferred']);

const activeMode = ref(props.mode === 'copy' || !props.canMove ? 'copy' : 'move');
const targetFolderId = ref(props.currentFolderId ?? null);
const availableFolders = ref([]);
const isLoadingFolders = ref(true);
const isSubmitting = ref(false);

const folderIds = computed(() => props.folders.map((f) => Number(f.id)).filter(Boolean));
const documentIds = computed(() => props.documents.map((d) => Number(d.id)).filter(Boolean));

const modalTitle = computed(() => {
  const verb = activeMode.value === 'copy' ? 'Copiază' : 'Mută';
  const fCount = folderIds.value.length;
  const dCount = documentIds.value.length;
  if (fCount === 1 && dCount === 0) return `${verb} director`;
  if (dCount === 1 && fCount === 0) return `${verb} document`;
  return `${verb} ${fCount + dCount} elemente`;
});

const itemsSummary = computed(() => {
  const fCount = props.folders.length;
  const dCount = props.documents.length;
  if (fCount === 1 && dCount === 0) return `📁 ${props.folders[0].name}`;
  if (dCount === 1 && fCount === 0) return `📄 ${props.documents[0].name}`;
  const parts = [];
  if (fCount > 0) parts.push(`${fCount} ${fCount === 1 ? 'director' : 'directoare'}`);
  if (dCount > 0) parts.push(`${dCount} ${dCount === 1 ? 'fișier' : 'fișiere'}`);
  return parts.join(' • ');
});

const summaryTooltip = computed(() => {
  return [...props.folders.map((f) => f.name), ...props.documents.map((d) => d.name)].join(', ');
});

// Blochează mutarea/copierea unui folder în el însuși sau în orice subdirector al său
const disabledFolderIds = computed(() => {
  if (folderIds.value.length === 0) return [];
  const blocked = new Set(folderIds.value);
  const childrenMap = new Map();
  for (const f of availableFolders.value) {
    const pid = f.parent_id ?? null;
    if (pid !== null) {
      if (!childrenMap.has(pid)) childrenMap.set(pid, []);
      childrenMap.get(pid).push(f.id);
    }
  }
  const queue = [...folderIds.value];
  while (queue.length > 0) {
    const cur = queue.shift();
    const children = childrenMap.get(cur) || [];
    for (const childId of children) {
      if (!blocked.has(childId)) {
        blocked.add(childId);
        queue.push(childId);
      }
    }
  }
  return Array.from(blocked);
});

const isSameLocationForAll = computed(() => {
  const target = targetFolderId.value ?? null;
  const foldersMatch = props.folders.every((f) => (f.parent_id ?? null) === target);
  const docsMatch = props.documents.every((d) => (d.folder_id ?? null) === target);
  return (props.folders.length > 0 || props.documents.length > 0) && foldersMatch && docsMatch;
});

const isSubmitDisabled = computed(() => {
  if (targetFolderId.value === null && !props.allowRoot) return true;
  if (targetFolderId.value !== null && disabledFolderIds.value.includes(targetFolderId.value)) return true;
  if (activeMode.value === 'move' && isSameLocationForAll.value) return true;
  return false;
});

async function loadFolderChoices() {
  isLoadingFolders.value = true;
  try {
    const res = await api.get('/archive/folders', { params: { all: 'true', uploadable: 'true' } });
    availableFolders.value = Array.isArray(res.data) ? res.data : [];

    // Dacă destinația implicită nu e validă (ex. nu are acces root sau e blocată), selectăm primul folder valid
    if (
      (targetFolderId.value === null && !props.allowRoot) ||
      (targetFolderId.value !== null && disabledFolderIds.value.includes(targetFolderId.value))
    ) {
      const firstValid = availableFolders.value.find((f) => !disabledFolderIds.value.includes(f.id));
      targetFolderId.value = firstValid ? firstValid.id : props.allowRoot ? null : null;
    }
  } catch {
    availableFolders.value = [];
  } finally {
    isLoadingFolders.value = false;
  }
}

async function handleSubmit() {
  if (isSubmitDisabled.value || isSubmitting.value) return;
  isSubmitting.value = true;
  try {
    const res = await api.post(
      '/archive/transfer',
      {
        mode: activeMode.value,
        folderIds: folderIds.value,
        documentIds: documentIds.value,
        targetFolderId: targetFolderId.value,
      },
      { timeout: 180000 }
    );

    const data = res.data || {};
    const ok = Number(data.succeededCount) || 0;
    const fail = Number(data.failedCount) || 0;
    const skipped = Number(data.skippedCount) || 0;

    if (ok > 0) {
      const verb = activeMode.value === 'copy'
        ? (ok === 1 ? 'element copiat' : 'elemente copiate')
        : (ok === 1 ? 'element mutat' : 'elemente mutate');
      showToast(`${ok} ${verb} cu succes.`, 'success');
    } else if (skipped > 0 && fail === 0) {
      showToast('Elementele se află deja în această locație.', 'info');
    }

    if (fail > 0) {
      const reason = data.failed?.[0]?.error || 'Eroare la transfer.';
      showToast(fail === 1 ? reason : `${fail} elemente au eșuat: ${reason}`, 'error');
    }

    emit('transferred', { ...data, mode: activeMode.value, targetFolderId: targetFolderId.value });
    if (ok > 0 || fail === 0) {
      emit('close');
    }
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la transferul elementelor.', 'error');
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(loadFolderChoices);
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 16px;
}

.modal-dialog {
  width: 100%;
  max-width: 500px;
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
  padding: 16px 20px;
  border-bottom: 1px solid var(--border-default);
}

.modal-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.modal-title-wrap h3 {
  font-size: 0.95rem;
  font-weight: 600;
}

.text-primary {
  color: var(--primary);
}

.modal-body {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.mode-switch {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 3px;
  border-radius: var(--radius-sm);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-default);
}

.mode-tab {
  border: none;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.8rem;
  font-weight: 600;
  padding: 7px 10px;
  border-radius: var(--radius-xs);
  cursor: pointer;
  transition: all 0.15s ease;
}

.mode-tab:hover:not(.active) {
  color: var(--text-primary);
}

.mode-tab.active {
  background: var(--primary);
  color: #fff;
}

.transfer-summary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  font-size: 0.78rem;
}

.summary-label {
  color: var(--text-muted);
  font-weight: 600;
  flex-shrink: 0;
}

.summary-value {
  color: var(--text-primary);
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.form-field label {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.hint-text {
  font-size: 0.74rem;
  color: var(--text-muted);
  margin: 0;
  line-height: 1.4;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
}
</style>
