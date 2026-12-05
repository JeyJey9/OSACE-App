<template>
  <div>
    <div
      class="sidebar-backdrop"
      :class="{ 'is-open': isOpen }"
      @click="$emit('close')"
    ></div>

    <aside class="sidebar" :class="{ 'is-mobile-open': isOpen }">
      <div class="sidebar-mobile-head">
        <span class="drawer-title">Meniu Navigare</span>
        <button class="btn btn-ghost btn-icon-only btn-sm" @click="$emit('close')">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      <!-- Arhivă -->
      <div class="sidebar-section">
        <span class="section-label">Arhivă</span>
        <nav class="nav-list">
          <router-link to="/" class="nav-row" :class="{ active: isRootActive }" @click="$emit('close')">
            <svg class="nav-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"></path>
            </svg>
            <span class="nav-label">Toate Directoarele</span>
          </router-link>

          <TransitionGroup name="sidebar-move" tag="div" class="sidebar-folder-list">
            <a
              v-for="folder in localFolders"
              :key="folder.id"
              href="#"
              class="nav-row"
              :class="{
                active: currentFolderId === folder.id || activeRootFolderId === folder.id,
                'is-draggable': canReorderRoot,
                'is-dragging': draggingFolderId === folder.id,
                'is-drag-over': dragOverFolderId === folder.id && draggingFolderId !== folder.id,
                'is-file-drop-target': docDropFolderId === folder.id,
              }"
              :draggable="canReorderRoot"
              @click.prevent="handleFolderClick(folder.id)"
              @dragstart="onFolderDragStart($event, folder)"
              @dragover.prevent="onFolderDragOver($event, folder)"
              @dragleave="onFolderDragLeave(folder)"
              @drop.prevent.stop="onFolderDrop($event, folder)"
              @dragend="onFolderDragEnd"
            >
              <span v-if="canReorderRoot" class="sidebar-grip" title="Trage pentru a reordona" aria-hidden="true">
                <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor">
                  <circle cx="5" cy="3.5" r="1.4" />
                  <circle cx="11" cy="3.5" r="1.4" />
                  <circle cx="5" cy="8" r="1.4" />
                  <circle cx="11" cy="8" r="1.4" />
                  <circle cx="5" cy="12.5" r="1.4" />
                  <circle cx="11" cy="12.5" r="1.4" />
                </svg>
              </span>
              <svg class="nav-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"></path>
              </svg>
              <span class="nav-label">{{ folder.name }}</span>
              <span
                v-if="folder.documents_count || folder.subfolders_count"
                class="nav-badge"
                :title="`${folder.subfolders_count || 0} foldere, ${folder.documents_count || 0} fișiere`"
              >
                {{ folder.documents_count || folder.subfolders_count }}
              </span>
            </a>
          </TransitionGroup>
        </nav>
      </div>

      <!-- Gestiune (Managers) -->
      <div class="sidebar-section" v-if="isManager">
        <span class="section-label">Gestiune</span>
        <nav class="nav-list">
          <router-link
            to="/trash"
            class="nav-row"
            :class="{ active: route.name === 'trash' }"
            @click="$emit('close')"
          >
            <svg class="nav-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            </svg>
            <span class="nav-label">Coș de Reciclare</span>
          </router-link>
        </nav>
      </div>

      <!-- Administrare & Ops Hub (Admin Only) -->
      <div class="sidebar-section" v-if="isAdmin">
        <span class="section-label">Administrare</span>
        <nav class="nav-list">
          <router-link
            to="/admin/activity"
            class="nav-row"
            :class="{ active: route.name === 'admin-activity' }"
            @click="$emit('close')"
          >
            <svg class="nav-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="2"></circle>
              <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"></path>
            </svg>
            <span class="nav-label">Activitate Live VPS</span>
          </router-link>

          <router-link
            to="/admin/permissions"
            class="nav-row"
            :class="{ active: route.name === 'admin-permissions' }"
            @click="$emit('close')"
          >
            <svg class="nav-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
            </svg>
            <span class="nav-label">Permisiuni &amp; Acces</span>
          </router-link>

          <router-link
            to="/admin/errors"
            class="nav-row"
            :class="{ active: route.name === 'admin-errors' }"
            @click="$emit('close')"
          >
            <svg class="nav-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
            <span class="nav-label">Erori &amp; Crash Logs</span>
            <span v-if="unresolvedErrorsCount > 0" class="nav-badge nav-badge-danger">{{ unresolvedErrorsCount }}</span>
          </router-link>

          <router-link
            to="/logs"
            class="nav-row"
            :class="{ active: route.name === 'audit-logs' }"
            @click="$emit('close')"
          >
            <svg class="nav-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="16" y1="13" x2="8" y2="13"></line>
              <line x1="16" y1="17" x2="8" y2="17"></line>
            </svg>
            <span class="nav-label">Jurnal Audit</span>
          </router-link>

          <router-link
            to="/admin/health"
            class="nav-row"
            :class="{ active: route.name === 'admin-health' }"
            @click="$emit('close')"
          >
            <svg class="nav-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>
            </svg>
            <span class="nav-label">System Health &amp; Drive</span>
          </router-link>

          <router-link
            to="/admin/storage"
            class="nav-row"
            :class="{ active: route.name === 'admin-storage' }"
            @click="$emit('close')"
          >
            <svg class="nav-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <ellipse cx="12" cy="5" rx="9" ry="3"></ellipse>
              <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path>
              <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path>
            </svg>
            <span class="nav-label">Analiză Stocare</span>
          </router-link>
        </nav>
      </div>

      <!-- Storage Widget -->
      <div class="sidebar-bottom">
        <StorageMeter :stats="stats" :drive-health="driveHealth" />
      </div>
    </aside>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuth } from '../stores/auth';
import StorageMeter from './StorageMeter.vue';

const route = useRoute();
const router = useRouter();
const { isAdmin, isManager, rootPermissions } = useAuth();

const props = defineProps({
  topFolders: {
    type: Array,
    default: () => [],
  },
  stats: {
    type: Object,
    default: null,
  },
  driveHealth: {
    type: Object,
    default: null,
  },
  unresolvedErrorsCount: {
    type: Number,
    default: 0,
  },
  activeRootFolderId: {
    type: Number,
    default: null,
  },
  isOpen: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['navigate', 'close', 'reorder', 'drop-documents']);

const localFolders = ref([]);
watch(
  () => props.topFolders,
  (val) => {
    localFolders.value = Array.isArray(val) ? [...val] : [];
  },
  { immediate: true, deep: true }
);

const canReorderRoot = computed(
  () => localFolders.value.length > 1 && (isAdmin.value || Boolean(rootPermissions.value?.canManage))
);

const draggingFolderId = ref(null);
const dragOverFolderId = ref(null);
const docDropFolderId = ref(null);
let preDragFolders = null;
let dragSubmitted = false;
let justFinishedDrag = false;

function hasDraggedDocs(e) {
  return Boolean(e?.dataTransfer?.types?.includes('application/x-osace-doc-ids'));
}

function onFolderDragStart(e, folder) {
  if (!canReorderRoot.value) return;
  draggingFolderId.value = folder.id;
  dragOverFolderId.value = folder.id;
  preDragFolders = [...localFolders.value];
  dragSubmitted = false;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-osace-folder-id', String(folder.id));
  }
}

function onFolderDragOver(e, targetFolder) {
  if (hasDraggedDocs(e) && draggingFolderId.value === null) {
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    docDropFolderId.value = targetFolder.id;
    return;
  }
  if (!canReorderRoot.value || draggingFolderId.value === null) return;
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  if (targetFolder.id === draggingFolderId.value) return;
  dragOverFolderId.value = targetFolder.id;

  const fromIdx = localFolders.value.findIndex((f) => f.id === draggingFolderId.value);
  const toIdx = localFolders.value.findIndex((f) => f.id === targetFolder.id);
  if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
    const updated = [...localFolders.value];
    const [moved] = updated.splice(fromIdx, 1);
    updated.splice(toIdx, 0, moved);
    localFolders.value = updated;
  }
}

function onFolderDragLeave(targetFolder) {
  if (docDropFolderId.value === targetFolder.id) {
    docDropFolderId.value = null;
  }
  if (dragOverFolderId.value === targetFolder.id) {
    dragOverFolderId.value = null;
  }
}

function commitSidebarReorder() {
  if (dragSubmitted || !preDragFolders) return;
  dragSubmitted = true;

  const oldIds = preDragFolders.map((f) => f.id);
  const newIds = localFolders.value.map((f) => f.id);
  const changed = oldIds.length === newIds.length && oldIds.some((id, i) => id !== newIds[i]);

  if (changed) {
    emit('reorder', {
      orderedIds: newIds,
      nextFolders: [...localFolders.value],
      rollbackFolders: preDragFolders,
    });
  }
  preDragFolders = null;
}

function onFolderDrop(e, targetFolder) {
  if (hasDraggedDocs(e) && draggingFolderId.value === null) {
    docDropFolderId.value = null;
    try {
      const raw = e.dataTransfer.getData('application/x-osace-doc-ids');
      const docIds = JSON.parse(raw || '[]');
      if (Array.isArray(docIds) && docIds.length > 0 && targetFolder?.id) {
        emit('drop-documents', { folderId: targetFolder.id, folderName: targetFolder.name, docIds });
      }
    } catch (_) {}
    return;
  }
  commitSidebarReorder();
  draggingFolderId.value = null;
  dragOverFolderId.value = null;
  justFinishedDrag = true;
  setTimeout(() => { justFinishedDrag = false; }, 150);
}

function onFolderDragEnd() {
  commitSidebarReorder();
  draggingFolderId.value = null;
  dragOverFolderId.value = null;
  justFinishedDrag = true;
  setTimeout(() => { justFinishedDrag = false; }, 150);
}

const currentFolderId = computed(() => {
  return route.params.id ? parseInt(route.params.id, 10) : null;
});

const isRootActive = computed(() => {
  return route.name === 'root-explorer' && !route.params.id;
});

function handleFolderClick(id) {
  if (justFinishedDrag) return;
  emit('navigate', id);
  router.push(`/folder/${id}`);
  emit('close');
}
</script>

<style scoped>
.sidebar {
  width: 235px;
  min-height: calc(100vh - 54px);
  background: var(--bg-sidebar);
  border-right: 1px solid var(--border-default);
  padding: 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 18px;
  flex-shrink: 0;
}

.sidebar-mobile-head {
  display: none;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border-subtle);
}

.drawer-title {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text-primary);
}

.sidebar-backdrop {
  display: none;
}

.sidebar-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.section-label {
  font-size: 0.65rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-muted);
  padding: 0 8px;
}

.nav-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.nav-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  font-size: 0.8125rem;
  font-weight: 500;
  color: var(--text-secondary);
  text-decoration: none;
  border-radius: var(--radius-sm);
  transition: all 0.15s ease;
}

.nav-row:hover {
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-primary);
}

.nav-row.active {
  background: var(--primary-subtle);
  color: var(--primary);
  font-weight: 600;
}

.nav-svg {
  color: var(--text-muted);
  flex-shrink: 0;
  transition: color 0.15s ease;
}

.nav-row:hover .nav-svg,
.nav-row.active .nav-svg {
  color: inherit;
}

.nav-label {
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nav-badge {
  font-size: 0.6875rem;
  font-weight: 600;
  color: var(--text-muted);
  background: rgba(255, 255, 255, 0.04);
  padding: 1px 5px;
  border-radius: var(--radius-xs);
  font-family: var(--font-mono);
}

.nav-badge-danger {
  background: rgba(244, 63, 94, 0.2);
  color: #fb7185;
}

.sidebar-folder-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sidebar-move-move {
  transition: transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.nav-row.is-draggable {
  cursor: grab;
}

.nav-row.is-dragging {
  opacity: 0.4;
  background: rgba(59, 130, 246, 0.08);
  cursor: grabbing;
}

.nav-row.is-drag-over,
.nav-row.is-file-drop-target {
  outline: 1px dashed var(--primary);
  background: rgba(59, 130, 246, 0.12);
  color: var(--primary);
}

.sidebar-grip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  opacity: 0;
  width: 10px;
  margin-left: -4px;
  margin-right: -2px;
  flex-shrink: 0;
  transition: opacity 0.15s ease;
}

.nav-row:hover .sidebar-grip {
  opacity: 0.75;
}

.sidebar-bottom {
  margin-top: auto;
}

@media (max-width: 768px) {
  .sidebar-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.6);
    backdrop-filter: blur(4px);
    z-index: 150;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.25s ease;
  }

  .sidebar-backdrop.is-open {
    opacity: 1;
    pointer-events: auto;
  }

  .sidebar {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    width: 280px;
    height: 100vh;
    z-index: 160;
    transform: translateX(-100%);
    transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    box-shadow: var(--shadow-lg);
    overflow-y: auto;
    padding-top: calc(16px + env(safe-area-inset-top));
    padding-bottom: calc(16px + env(safe-area-inset-bottom));
  }

  .sidebar.is-mobile-open {
    transform: translateX(0);
  }

  .sidebar-mobile-head {
    display: flex;
  }

  .nav-row {
    padding: 10px 12px;
    font-size: 0.875rem;
  }
}
</style>
