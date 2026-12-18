<template>
  <div
    class="folder-card"
    :class="[
      'category-' + (folder.category || 'general'),
      {
        'is-selected': selected,
        'has-status': Boolean(statusMeta),
        'is-draggable': draggable,
        'is-dragging': isDragging,
        'is-drag-over': isDragOver,
        'is-file-drop-target': isFileDropTarget,
      }
    ]"
    :style="statusMeta ? { borderLeftColor: statusMeta.color } : undefined"
    :draggable="draggable"
    @click="$emit('open', folder)"
  >
    <label v-if="selectable" class="folder-select-box" @click.stop title="Selectează director">
      <input type="checkbox" :checked="selected" @change="$emit('toggle-select', folder)" />
    </label>

    <span v-if="draggable" class="drag-grip" title="Trage pentru a reordona" aria-hidden="true">
      <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
        <circle cx="5" cy="3.5" r="1.3" />
        <circle cx="11" cy="3.5" r="1.3" />
        <circle cx="5" cy="8" r="1.3" />
        <circle cx="11" cy="8" r="1.3" />
        <circle cx="5" cy="12.5" r="1.3" />
        <circle cx="11" cy="12.5" r="1.3" />
      </svg>
    </span>

    <div class="folder-icon-box">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" class="folder-svg">
        <path d="M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm0 12H4V8h16v10z"/>
      </svg>
    </div>

    <div class="folder-content">
      <div class="folder-title-row">
        <span class="folder-name" :title="folder.name">{{ folder.name }}</span>
        <span
          v-if="effectiveAccessMode === 'restricted'"
          class="access-chip access-restricted"
          title="Acces restricționat (doar utilizatori cu acces explicit)"
        >
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
          </svg>
        </span>
        <span
          v-else-if="effectiveAccessMode === 'managers_only'"
          class="access-chip access-managers"
          title="Doar Admin & Coordonatori"
        >
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
          </svg>
        </span>
      </div>

      <div class="folder-sub-row">
        <span class="folder-count">{{ itemsSummary }}</span>
        <button
          v-if="statusMeta"
          type="button"
          class="folder-status-pill"
          :class="{ 'is-clickable': canChangeStatus }"
          :style="{ background: statusMeta.bg, borderColor: statusMeta.border, color: statusMeta.textColor }"
          :title="canChangeStatus ? 'Schimbă statusul directorului' : `Status: ${statusMeta.label}`"
          @click.stop="canChangeStatus && $emit('status', folder)"
        >
          <span class="status-pill-dot" :style="{ background: statusMeta.color }"></span>
          <span>{{ statusMeta.label }}</span>
        </button>
        <span v-if="folder.department_id" class="badge badge-department">{{ folder.department_id }}</span>
        <span v-else-if="folder.category && folder.category !== 'general'" :class="['badge', `badge-${folder.category}`]">
          {{ formatCategory(folder.category) }}
        </span>
      </div>
    </div>

    <div v-if="canChangeStatus || canCopy || canMove || canEdit" class="folder-card-actions" @click.stop>
      <button
        v-if="canChangeStatus"
        class="btn btn-ghost btn-sm btn-icon-only folder-action-btn"
        :title="statusMeta ? `Status: ${statusMeta.label} (Click pentru schimbare)` : 'Setează status director'"
        @click="$emit('status', folder)"
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" :stroke="statusMeta ? statusMeta.color : 'currentColor'" stroke-width="2">
          <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path>
          <line x1="4" y1="22" x2="4" y2="15"></line>
        </svg>
      </button>
      <button
        v-if="canCopy"
        class="btn btn-ghost btn-sm btn-icon-only folder-action-btn"
        title="Copiază director"
        @click="$emit('copy', folder)"
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
        </svg>
      </button>
      <button
        v-if="canMove"
        class="btn btn-ghost btn-sm btn-icon-only folder-action-btn"
        title="Mută director"
        @click="$emit('move', folder)"
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
          <path d="M12 11l3 3-3 3"></path>
          <path d="M9 14h6"></path>
        </svg>
      </button>
      <button
        v-if="canEdit"
        class="btn btn-ghost btn-sm btn-icon-only edit-folder-btn"
        title="Editează / Permisiuni / Șterge Director"
        @click="$emit('edit', folder)"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="1"></circle>
          <circle cx="19" cy="12" r="1"></circle>
          <circle cx="5" cy="12" r="1"></circle>
        </svg>
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { getFolderStatusMeta } from '../utils/folderStatus';

const props = defineProps({
  folder: {
    type: Object,
    required: true,
  },
  canEdit: {
    type: Boolean,
    default: false,
  },
  canChangeStatus: {
    type: Boolean,
    default: false,
  },
  canMove: {
    type: Boolean,
    default: false,
  },
  canCopy: {
    type: Boolean,
    default: false,
  },
  selectable: {
    type: Boolean,
    default: false,
  },
  selected: {
    type: Boolean,
    default: false,
  },
  draggable: {
    type: Boolean,
    default: false,
  },
  isDragging: {
    type: Boolean,
    default: false,
  },
  isDragOver: {
    type: Boolean,
    default: false,
  },
  isFileDropTarget: {
    type: Boolean,
    default: false,
  },
});

defineEmits(['open', 'edit', 'status', 'move', 'copy', 'toggle-select']);

const statusMeta = computed(() => getFolderStatusMeta(props.folder?.status));

const effectiveAccessMode = computed(() => {
  return props.folder?.effective_access_mode || props.folder?.access_mode || 'verified_members';
});

const itemsSummary = computed(() => {
  const sub = Number(props.folder?.subfolders_count) || 0;
  const docs = Number(props.folder?.documents_count) || 0;

  if (sub > 0 && docs > 0) {
    return `${sub} ${sub === 1 ? 'folder' : 'foldere'} • ${docs} ${docs === 1 ? 'fișier' : 'fișiere'}`;
  }
  if (sub > 0) {
    return `${sub} ${sub === 1 ? 'folder' : 'foldere'}`;
  }
  if (docs > 0) {
    return `${docs} ${docs === 1 ? 'fișier' : 'fișiere'}`;
  }
  return 'Gol';
});

function formatCategory(cat) {
  const map = {
    governance: 'Guvernanță',
    financial: 'Financiar',
    department: 'Departament',
    project: 'Proiect',
    event: 'Eveniment',
    export: 'Export',
  };
  return map[cat] || cat;
}
</script>

<style scoped>
.folder-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 13px 14px;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.15s ease;
  user-select: none;
}

.folder-card:hover {
  background: var(--bg-surface-elevated);
  border-color: var(--border-strong);
  transform: translateY(-1px);
}

.folder-card.is-draggable {
  cursor: grab;
}

.folder-card.is-dragging {
  opacity: 0.42;
  transform: scale(0.98);
  border-style: dashed;
  border-color: var(--primary);
  cursor: grabbing;
}

.folder-card.is-drag-over,
.folder-card.is-file-drop-target {
  border-color: var(--primary);
  box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.28);
  background: rgba(59, 130, 246, 0.12);
}

.folder-card.is-file-drop-target {
  transform: scale(1.015);
}

.drag-grip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  opacity: 0.28;
  flex-shrink: 0;
  margin-left: -4px;
  margin-right: -4px;
  margin-top: 10px;
  transition: opacity 0.15s ease, color 0.15s ease;
}

.folder-card:hover .drag-grip {
  opacity: 0.85;
  color: var(--text-secondary);
}

.folder-icon-box {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-xs);
  flex-shrink: 0;
  margin-top: 1px;
}

.folder-svg {
  color: #71717a;
  transition: color 0.15s ease;
}

.category-governance .folder-svg { color: #818cf8; }
.category-financial .folder-svg { color: #fbbf24; }
.category-department .folder-svg { color: #34d399; }
.category-project .folder-svg { color: #38bdf8; }
.category-export .folder-svg { color: #a1a1aa; }

.folder-content {
  flex: 1;
  min-width: 0;
}

.folder-title-row {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-bottom: 5px;
}

.folder-name {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--text-primary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  word-break: break-word;
  line-height: 1.3;
  flex: 1;
  min-width: 0;
}

.access-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 17px;
  height: 17px;
  border-radius: 3px;
  flex-shrink: 0;
  margin-top: 1px;
}

.access-restricted {
  background: rgba(245, 158, 11, 0.14);
  color: #fbbf24;
  border: 1px solid rgba(245, 158, 11, 0.3);
}

.access-managers {
  background: rgba(99, 102, 241, 0.14);
  color: #a5b4fc;
  border: 1px solid rgba(99, 102, 241, 0.3);
}

.folder-sub-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 0.7rem;
  color: var(--text-muted);
}

.folder-card.has-status {
  border-left-width: 3px;
}

.folder-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-size: 0.66rem;
  font-weight: 700;
  line-height: 1.25;
  cursor: default;
  transition: filter 0.15s ease, transform 0.15s ease;
}

.folder-status-pill.is-clickable {
  cursor: pointer;
}

.folder-status-pill.is-clickable:hover {
  filter: brightness(1.12);
}

.status-pill-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

.folder-card.is-selected {
  border-color: var(--primary);
  background: rgba(59, 130, 246, 0.08);
}

.folder-select-box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  margin-top: 10px;
}

.folder-select-box input {
  width: 15px;
  height: 15px;
  accent-color: var(--primary);
  cursor: pointer;
}

.folder-card-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.folder-action-btn {
  flex-shrink: 0;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.folder-card:hover .folder-action-btn,
.folder-card.is-selected .folder-action-btn {
  opacity: 0.85;
}

.folder-action-btn:hover {
  opacity: 1 !important;
}

.edit-folder-btn {
  flex-shrink: 0;
  opacity: 0.65;
  transition: opacity 0.15s ease;
}

.folder-card:hover .edit-folder-btn {
  opacity: 1;
}

@media (max-width: 768px) {
  .folder-action-btn {
    opacity: 0.78;
  }
}
</style>
