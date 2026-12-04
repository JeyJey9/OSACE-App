<template>
  <div class="folder-card" :class="'category-' + (folder.category || 'general')" @click="$emit('open', folder)">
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
        <span class="folder-count">
          {{ folder.documents_count || 0 }} {{ (folder.documents_count === 1) ? 'fișier' : 'fișiere' }}
        </span>
        <span v-if="folder.department_id" class="badge badge-department">{{ folder.department_id }}</span>
        <span v-else-if="folder.category && folder.category !== 'general'" :class="['badge', `badge-${folder.category}`]">
          {{ formatCategory(folder.category) }}
        </span>
      </div>
    </div>

    <button
      v-if="canEdit"
      class="btn btn-ghost btn-sm btn-icon-only edit-folder-btn"
      title="Editează / Permisiuni / Șterge Director"
      @click.stop="$emit('edit', folder)"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="1"></circle>
        <circle cx="19" cy="12" r="1"></circle>
        <circle cx="5" cy="12" r="1"></circle>
      </svg>
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  folder: {
    type: Object,
    required: true,
  },
  canEdit: {
    type: Boolean,
    default: false,
  },
});

defineEmits(['open', 'edit']);

const effectiveAccessMode = computed(() => {
  return props.folder?.effective_access_mode || props.folder?.access_mode || 'verified_members';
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
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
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
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
}

.folder-name {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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
  gap: 8px;
  font-size: 0.6875rem;
  color: var(--text-muted);
}
</style>
