<template>
  <div class="app-layout">
    <Navbar
      :unresolved-errors-count="sharedState.unresolvedErrorsCount"
      @search="$emit('search', $event)"
      @toggle-sidebar="isSidebarOpen = !isSidebarOpen"
    />

    <div class="layout-body">
      <Sidebar
        :top-folders="sharedState.topFolders"
        :stats="sharedState.stats"
        :drive-health="sharedState.driveHealth"
        :unresolved-errors-count="sharedState.unresolvedErrorsCount"
        :active-root-folder-id="activeRootFolderId"
        :is-open="isSidebarOpen"
        @close="isSidebarOpen = false"
        @navigate="$emit('navigate', $event)"
        @reorder="handleSidebarReorder"
        @drop-documents="$emit('drop-documents', $event)"
      />

      <main class="main-content">
        <slot />
      </main>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue';
import api from '../services/api';
import { useAuth } from '../stores/auth';
import { showToast } from '../stores/toast';
import Navbar from './Navbar.vue';
import Sidebar from './Sidebar.vue';

const sharedState = reactive({
  topFolders: [],
  stats: null,
  driveHealth: null,
  unresolvedErrorsCount: 0,
  loadedAt: 0,
});

defineProps({
  activeRootFolderId: {
    type: Number,
    default: null,
  },
});

const emit = defineEmits(['search', 'navigate', 'folders-reordered', 'drop-documents']);

const isSidebarOpen = ref(false);
const { isAdmin, isManager, fetchMe } = useAuth();

async function handleSidebarReorder({ orderedIds, nextFolders, rollbackFolders }) {
  sharedState.topFolders = nextFolders;
  emit('folders-reordered', nextFolders);

  try {
    const res = await api.put('/archive/folders/reorder', { parentId: null, orderedIds });
    if (Array.isArray(res.data?.folders)) {
      sharedState.topFolders = res.data.folders;
      emit('folders-reordered', res.data.folders);
    }
    showToast('Ordinea directoarelor a fost salvată.', 'success');
  } catch (err) {
    sharedState.topFolders = rollbackFolders;
    emit('folders-reordered', rollbackFolders);
    showToast(err.response?.data?.error || 'Nu s-a putut salva ordinea directoarelor.', 'error');
  }
}

async function refreshShellData(force = false) {
  if (!force && sharedState.loadedAt && Date.now() - sharedState.loadedAt < 30000) {
    return;
  }
  try {
    await fetchMe();

    const tasks = [
      api.get('/archive/folders').then((r) => {
        sharedState.topFolders = Array.isArray(r.data) ? r.data : [];
      }).catch(() => {}),
    ];

    if (isManager.value) {
      tasks.push(
        api.get('/archive/stats').then((r) => {
          sharedState.stats = r.data;
        }).catch(() => {}),
        api.get('/archive/health').then((r) => {
          sharedState.driveHealth = r.data?.diagnostics || null;
        }).catch(() => {})
      );
    }

    if (isAdmin.value) {
      tasks.push(
        api.get('/admin/ops/errors', { params: { limit: 1 } }).then((r) => {
          sharedState.unresolvedErrorsCount = r.data?.summary?.unresolved || 0;
        }).catch(() => {})
      );
    }

    await Promise.all(tasks);
    sharedState.loadedAt = Date.now();
  } catch (err) {
    console.error('[AppShell] Refresh error:', err);
  }
}

defineExpose({ refreshShellData });

onMounted(() => {
  refreshShellData();
});
</script>

<style scoped>
.app-layout {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.layout-body {
  display: flex;
  flex: 1;
}

.main-content {
  flex: 1;
  padding: 20px 28px;
  background: var(--bg-app);
  min-width: 0;
}

@media (max-width: 768px) {
  .main-content {
    padding: 16px;
  }
}
</style>
