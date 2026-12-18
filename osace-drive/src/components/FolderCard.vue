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
    :style="
      statusMeta
        ? {
            background: statusMeta.cardBg,
            borderColor: statusMeta.cardBorder,
            borderLeftColor: statusMeta.color,
          }
        : undefined
    "
    :draggable="draggable"
    @click="$emit('open', folder)"
  >
    <span v-if="draggable" class="drag-grip" title="Trage pentru a reordona" aria-hidden="true">
      <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor">
        <circle cx="5" cy="3.5" r="1.3" />
        <circle cx="11" cy="3.5" r="1.3" />
        <circle cx="5" cy="8" r="1.3" />
        <circle cx="11" cy="8" r="1.3" />
        <circle cx="5" cy="12.5" r="1.3" />
        <circle cx="11" cy="12.5" r="1.3" />
      </svg>
    </span>

    <div class="folder-card-top">
      <label
        v-if="selectable"
        class="folder-select-box"
        :class="{ 'is-checked': selected }"
        @click.stop
        title="Selectează director"
      >
        <input type="checkbox" :checked="selected" @change="$emit('toggle-select', folder)" />
      </label>

      <div
        class="folder-icon-box"
        :style="
          statusMeta
            ? { background: statusMeta.iconBg, borderColor: statusMeta.cardBorder }
            : undefined
        "
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="currentColor"
          class="folder-svg"
          :style="statusMeta ? { color: statusMeta.color } : undefined"
        >
          <path d="M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm0 12H4V8h16v10z"/>
        </svg>
      </div>

      <div class="folder-title-row">
        <span class="folder-name" :title="folder.name">{{ folder.name }}</span>
      </div>
    </div>

    <div v-if="statusMeta" class="folder-status-row">
      <button
        type="button"
        class="folder-status-pill"
        :class="{ 'is-clickable': canChangeStatus }"
        :style="{ background: statusMeta.bg, borderColor: statusMeta.border, color: statusMeta.textColor }"
        :title="canChangeStatus ? 'Click pentru a schimba statusul directorului' : `Status: ${statusMeta.label}`"
        @click.stop="canChangeStatus && $emit('status', folder)"
      >
        <span
          class="status-pill-dot"
          :style="{ background: statusMeta.color, boxShadow: `0 0 7px ${statusMeta.color}` }"
        ></span>
        <span>{{ statusMeta.label }}</span>
      </button>
    </div>

    <div class="folder-sub-row">
      <span class="folder-count">{{ itemsSummary }}</span>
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
      <span v-if="folder.department_id" class="badge badge-department">{{ folder.department_id }}</span>
      <span v-else-if="folder.category && folder.category !== 'general'" :class="['badge', `badge-${folder.category}`]">
        {{ formatCategory(folder.category) }}
      </span>
    </div>

    <div v-if="canChangeStatus || canCopy || canMove || canEdit" class="folder-card-actions" @click.stop>
      <div class="folder-hover-actions">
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
      </div>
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
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 13px 14px 12px 16px;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.15s ease;
  user-select: none;
  min-width: 0;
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
  position: absolute;
  left: 3px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s ease, color 0.15s ease;
}

.folder-card:hover .drag-grip {
  opacity: 0.65;
  color: var(--text-secondary);
}

.folder-card-top {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding-right: 28px;
}

.folder-icon-box {
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-xs);
  flex-shrink: 0;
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

.folder-title-row {
  flex: 1;
  min-width: 0;
}

.folder-name {
  font-size: 0.87rem;
  font-weight: 600;
  color: var(--text-primary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  word-break: normal;
  overflow-wrap: break-word;
  line-height: 1.32;
}

.access-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 17px;
  height: 17px;
  border-radius: 3px;
  flex-shrink: 0;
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
  font-size: 0.72rem;
  color: var(--text-muted);
  min-width: 0;
}

.folder-count {
  white-space: nowrap;
}

.folder-card.has-status {
  border-left-width: 4px;
}

.folder-card.has-status:hover {
  filter: brightness(1.06);
}

.folder-status-row {
  display: flex;
  align-items: center;
}

.folder-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3.5px 10px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  line-height: 1.25;
  cursor: default;
  transition: filter 0.15s ease, transform 0.15s ease;
}

.folder-status-pill.is-clickable {
  cursor: pointer;
}

.folder-status-pill.is-clickable:hover {
  filter: brightness(1.15);
  transform: translateY(-0.5px);
}

.status-pill-dot {
  width: 7px;
  height: 7px;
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
  opacity: 0.38;
  transition: opacity 0.15s ease;
}

.folder-card:hover .folder-select-box,
.folder-select-box.is-checked {
  opacity: 1;
}

.folder-select-box input {
  width: 14px;
  height: 14px;
  accent-color: var(--primary);
  cursor: pointer;
}

.folder-card-actions {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: var(--radius-xs);
  transition: background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
  border: 1px solid transparent;
}

.folder-card:hover .folder-card-actions,
.folder-card:focus-within .folder-card-actions {
  background: var(--bg-surface-elevated);
  border-color: var(--border-default);
  box-shadow: var(--shadow-sm);
}

.folder-hover-actions {
  display: none;
  align-items: center;
  gap: 2px;
}

.folder-card:hover .folder-hover-actions,
.folder-card:focus-within .folder-hover-actions {
  display: flex;
}

.folder-action-btn {
  flex-shrink: 0;
  opacity: 0.85;
  transition: opacity 0.15s ease;
}

.folder-action-btn:hover {
  opacity: 1;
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
  .folder-hover-actions {
    display: flex;
  }
  .folder-card-top {
    padding-right: 112px;
  }
  .folder-select-box {
    opacity: 0.85;
  }
}
</style>
