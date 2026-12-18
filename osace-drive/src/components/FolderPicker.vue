<template>
  <div class="folder-picker">
    <div class="picker-search-wrap">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="picker-search-icon">
        <circle cx="11" cy="11" r="8"></circle>
        <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
      </svg>
      <input
        type="text"
        v-model="query"
        placeholder="Caută folder sau subdirector..."
        class="input-control picker-search-input"
      />
    </div>

    <div class="picker-list">
      <div v-if="loading" class="picker-empty">Se încarcă structura de foldere...</div>

      <template v-else>
        <button
          v-if="showRootOption"
          type="button"
          class="picker-row"
          :class="{ 'is-selected': modelValue === null }"
          @click="$emit('update:modelValue', null)"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="folder-svg">
            <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"></path>
          </svg>
          <span class="picker-name">/ (Rădăcină Arhivă)</span>
          <span v-if="currentFolderId === null" class="badge badge-general">Actual</span>
          <span v-if="modelValue === null" class="selected-mark">✓</span>
        </button>

        <button
          v-for="folder in filteredFolders"
          :key="folder.id"
          type="button"
          class="picker-row"
          :class="{
            'is-selected': modelValue === folder.id,
            'is-disabled': disabledSet.has(folder.id),
          }"
          :disabled="disabledSet.has(folder.id)"
          :style="{ paddingLeft: query.trim() ? '10px' : `${10 + (folder.depth || 0) * 18}px` }"
          @click="!disabledSet.has(folder.id) && $emit('update:modelValue', folder.id)"
        >
          <span v-if="!query.trim() && (folder.depth || 0) > 0" class="branch-glyph" aria-hidden="true">└</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" class="folder-svg" :class="'cat-' + (folder.category || 'general')">
            <path d="M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2z"/>
          </svg>
          <span class="picker-name-wrap">
            <span class="picker-name" :title="folder.logical_path || folder.name">{{ folder.name }}</span>
            <span v-if="query.trim() && folder.logical_path" class="picker-path">{{ folder.logical_path }}</span>
          </span>
          <span v-if="disabledSet.has(folder.id)" class="badge badge-general">Indisponibil</span>
          <span v-else-if="folder.id === currentFolderId" class="badge badge-general">Actual</span>
          <span v-if="modelValue === folder.id && !disabledSet.has(folder.id)" class="selected-mark">✓</span>
        </button>

        <div v-if="!showRootOption && filteredFolders.length === 0" class="picker-empty">
          Niciun folder nu corespunde căutării.
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';

const props = defineProps({
  modelValue: {
    type: Number,
    default: null,
  },
  folders: {
    type: Array,
    default: () => [],
  },
  currentFolderId: {
    type: Number,
    default: null,
  },
  allowRoot: {
    type: Boolean,
    default: true,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  disabledIds: {
    type: Array,
    default: () => [],
  },
});

defineEmits(['update:modelValue']);

const query = ref('');

const disabledSet = computed(() => new Set((props.disabledIds || []).map((id) => Number(id))));

const showRootOption = computed(() => {
  if (!props.allowRoot) return false;
  const q = query.value.trim().toLowerCase();
  if (!q) return true;
  return 'radacina rădăcină root /'.includes(q);
});

const filteredFolders = computed(() => {
  const q = query.value.trim().toLowerCase();
  const list = Array.isArray(props.folders) ? props.folders : [];
  if (!q) return list;
  return list.filter(
    (f) =>
      String(f.name || '').toLowerCase().includes(q) ||
      String(f.logical_path || '').toLowerCase().includes(q)
  );
});
</script>

<style scoped>
.folder-picker {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.picker-search-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.picker-search-icon {
  position: absolute;
  left: 10px;
  color: var(--text-muted);
  pointer-events: none;
}

.picker-search-input {
  padding-left: 30px;
  font-size: 0.78rem;
}

.picker-list {
  max-height: 220px;
  overflow-y: auto;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  background: var(--bg-surface-elevated);
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.picker-row {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 6px 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.78rem;
  text-align: left;
  cursor: pointer;
  transition: all 0.12s ease;
}

.picker-row:hover {
  background: rgba(255, 255, 255, 0.05);
  color: var(--text-primary);
}

.picker-row.is-selected {
  background: var(--primary-subtle);
  border-color: var(--primary-border);
  color: var(--primary);
  font-weight: 600;
}

.picker-row.is-disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.picker-row.is-disabled:hover {
  background: transparent;
  color: var(--text-secondary);
}

.branch-glyph {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  opacity: 0.65;
  flex-shrink: 0;
}

.folder-svg {
  color: #71717a;
  flex-shrink: 0;
}
.cat-governance { color: #818cf8; }
.cat-financial { color: #fbbf24; }
.cat-department { color: #34d399; }
.cat-project { color: #38bdf8; }

.picker-name-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.picker-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.picker-path {
  font-size: 0.66rem;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.selected-mark {
  font-weight: 700;
  color: var(--primary);
  flex-shrink: 0;
}

.picker-empty {
  padding: 16px;
  text-align: center;
  font-size: 0.76rem;
  color: var(--text-muted);
}
</style>
