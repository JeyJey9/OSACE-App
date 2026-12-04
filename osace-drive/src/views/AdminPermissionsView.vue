<template>
  <AppShell>
    <div class="page-head">
      <div>
        <h2>Permisiuni &amp; Control Acces</h2>
        <p class="page-sub">Administrează rolurile, permisiunile globale și accesul granular pe directoare.</p>
      </div>
      <button class="btn btn-secondary btn-sm" @click="loadOverview" :disabled="isLoading">
        Reîncarcă
      </button>
    </div>

    <div class="tabs-bar">
      <button class="tab-btn" :class="{ active: activeTab === 'global' }" @click="activeTab = 'global'">
        Utilizatori &amp; Permisiuni Globale ({{ overview.users.length }})
      </button>
      <button class="tab-btn" :class="{ active: activeTab === 'folders' }" @click="activeTab = 'folders'">
        Matrice Acces Foldere ({{ overview.folderPermissions.length }})
      </button>
    </div>

    <div v-if="isLoading" class="loading-state">
      <div class="spinner"></div>
      <span>Se încarcă matricea de permisiuni...</span>
    </div>

    <!-- Tab 1: Users & Global Permissions -->
    <div v-else-if="activeTab === 'global'">
      <div class="filters-bar panel">
        <input
          type="text"
          v-model="userSearch"
          placeholder="Caută membru după nume sau email..."
          class="input-control filter-search"
        />
        <select v-model="roleFilter" class="input-control filter-sm">
          <option value="">Toate rolurile</option>
          <option value="admin">Admin</option>
          <option value="coordonator">Coordonator</option>
          <option value="user">Voluntar</option>
        </select>
        <select v-model="verifiedFilter" class="input-control filter-sm">
          <option value="">Toate statusurile</option>
          <option value="verified">Verificați</option>
          <option value="unverified">Neverificați / Pending</option>
        </select>
      </div>

      <div class="users-cards">
        <div v-for="u in filteredUsers" :key="u.id" class="user-perm-card panel">
          <div class="user-card-top">
            <div class="user-ident">
              <div class="u-avatar">{{ (u.display_name || u.email || 'U')[0].toUpperCase() }}</div>
              <div>
                <div class="u-title-row">
                  <strong>{{ u.display_name || `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email }}</strong>
                  <span
                    class="badge"
                    :class="u.student_verification_status === 'verified' ? 'badge-department' : 'badge-general'"
                  >
                    {{ u.student_verification_status === 'verified' ? 'Verificat' : u.student_verification_status }}
                  </span>
                  <span v-if="u.folderPermissionsCount > 0" class="badge badge-financial">
                    {{ u.folderPermissionsCount }} foldere speciale
                  </span>
                </div>
                <span class="u-email">{{ u.email }} • ID #{{ u.id }}</span>
              </div>
            </div>

            <div class="user-role-ctrl">
              <label class="role-label">Rol:</label>
              <select
                :value="u.role"
                :disabled="u.id === currentUser?.id"
                @change="changeUserRole(u, $event.target.value)"
                class="input-control role-select"
              >
                <option value="user">Voluntar</option>
                <option value="coordonator">Coordonator</option>
                <option value="admin">Admin</option>
              </select>
            </div>
          </div>

          <div v-if="u.role === 'admin'" class="admin-full-note">
            Administratorii au implicit toate permisiunile globale și pe foldere.
          </div>
          <div v-else class="perms-groups">
            <div class="perm-group" v-for="grp in groupedAllowedPerms" :key="grp.name">
              <span class="group-title">{{ grp.name }}</span>
              <div class="pills-wrap">
                <button
                  v-for="p in grp.items"
                  :key="p.key"
                  type="button"
                  class="perm-pill"
                  :class="{ granted: u.globalPermissions.includes(p.key) }"
                  @click="toggleGlobalPerm(u, p.key)"
                >
                  <span>{{ u.globalPermissions.includes(p.key) ? '✓' : '+' }}</span>
                  <span>{{ p.label }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Tab 2: Folder Permissions Matrix -->
    <div v-else>
      <div class="subtabs-bar">
        <button class="btn btn-sm" :class="folderViewMode === 'by-folder' ? 'btn-primary' : 'btn-secondary'" @click="folderViewMode = 'by-folder'">
          Per Folder
        </button>
        <button class="btn btn-sm" :class="folderViewMode === 'by-user' ? 'btn-primary' : 'btn-secondary'" @click="folderViewMode = 'by-user'">
          Per Utilizator
        </button>
      </div>

      <!-- Per Folder -->
      <div v-if="folderViewMode === 'by-folder'" class="folder-matrix-list">
        <div v-for="f in overview.folders" :key="f.id" class="matrix-card panel">
          <div class="matrix-card-head">
            <div>
              <strong>{{ f.logical_path || f.name }}</strong>
              <span class="badge ml-2" :class="accessBadgeClass(f.access_mode)">
                {{ formatAccessMode(f.access_mode) }}
              </span>
            </div>
            <button class="btn btn-secondary btn-sm" @click="modalFolder = f">
              Gestionează Permisiuni
            </button>
          </div>
          <div class="matrix-users" v-if="permsByFolder(f.id).length > 0">
            <span v-for="fp in permsByFolder(f.id)" :key="fp.id" class="fp-chip">
              {{ fp.user_name || fp.user_email }} ({{ fp.permission }})
            </span>
          </div>
          <span v-else class="text-muted small-note">Nicio permisiune explicită individuală.</span>
        </div>
      </div>

      <!-- Per User -->
      <div v-else>
        <div class="filters-bar panel">
          <select v-model="selectedMatrixUserId" class="input-control filter-search">
            <option value="">Alege un utilizator cu acces special pe foldere...</option>
            <option v-for="u in usersWithFolderPerms" :key="u.id" :value="u.id">
              {{ u.display_name || u.email }} ({{ u.folderPermissionsCount }} foldere)
            </option>
          </select>

          <button
            v-if="selectedMatrixUserId"
            class="btn btn-danger btn-sm"
            @click="revokeAllForUser(selectedMatrixUserId)"
          >
            Revocă tot accesul special
          </button>
        </div>

        <div v-if="selectedMatrixUserId" class="folder-matrix-list">
          <div
            v-for="fp in permsForSelectedUser"
            :key="fp.id"
            class="matrix-card panel matrix-row-card"
          >
            <div>
              <strong>{{ fp.logical_path || fp.folder_name }}</strong>
              <span class="badge badge-project ml-2">{{ fp.permission }}</span>
            </div>
            <button class="btn btn-ghost btn-sm text-danger" @click="revokeSingle(fp)">Revocă</button>
          </div>
        </div>
      </div>
    </div>

    <FolderPermissionsModal
      v-if="modalFolder"
      :folder="modalFolder"
      @close="modalFolder = null"
      @updated="loadOverview"
    />
  </AppShell>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import AppShell from '../components/AppShell.vue';
import FolderPermissionsModal from '../components/FolderPermissionsModal.vue';
import api from '../services/api';
import { useAuth } from '../stores/auth';
import { showToast } from '../stores/toast';

const { user: currentUser } = useAuth();
const isLoading = ref(true);
const activeTab = ref('global');
const folderViewMode = ref('by-folder');
const modalFolder = ref(null);

const overview = ref({
  users: [],
  folderPermissions: [],
  folders: [],
  allowedGlobalPermissions: [],
});

const userSearch = ref('');
const roleFilter = ref('');
const verifiedFilter = ref('');
const selectedMatrixUserId = ref('');

async function loadOverview() {
  isLoading.value = true;
  try {
    const res = await api.get('/admin/ops/permissions/overview');
    overview.value = res.data;
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la încărcarea permisiunilor.', 'error');
  } finally {
    isLoading.value = false;
  }
}

const groupedAllowedPerms = computed(() => {
  const groups = {};
  for (const p of overview.value.allowedGlobalPermissions || []) {
    if (!groups[p.group]) groups[p.group] = { name: p.group, items: [] };
    groups[p.group].items.push(p);
  }
  return Object.values(groups);
});

const filteredUsers = computed(() => {
  const q = userSearch.value.trim().toLowerCase();
  return (overview.value.users || []).filter((u) => {
    if (roleFilter.value && u.role !== roleFilter.value) return false;
    if (verifiedFilter.value === 'verified' && u.student_verification_status !== 'verified') return false;
    if (verifiedFilter.value === 'unverified' && u.student_verification_status === 'verified') return false;
    if (q) {
      const hay = `${u.display_name || ''} ${u.first_name || ''} ${u.last_name || ''} ${u.email || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
});

const usersWithFolderPerms = computed(() => {
  return (overview.value.users || []).filter((u) => u.folderPermissionsCount > 0);
});

const permsForSelectedUser = computed(() => {
  const uid = Number(selectedMatrixUserId.value);
  return (overview.value.folderPermissions || []).filter((fp) => fp.user_id === uid);
});

function permsByFolder(folderId) {
  return (overview.value.folderPermissions || []).filter((fp) => fp.folder_id === folderId);
}

async function changeUserRole(targetUser, newRole) {
  try {
    await api.put(`/admin/users/${targetUser.id}/role`, { newRole });
    targetUser.role = newRole;
    showToast(`Rolul pentru ${targetUser.display_name || targetUser.email} a fost schimbat în ${newRole}.`, 'success');
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la schimbarea rolului.', 'error');
    await loadOverview();
  }
}

async function toggleGlobalPerm(targetUser, permissionKey) {
  const currentlyGranted = targetUser.globalPermissions.includes(permissionKey);
  const nextState = !currentlyGranted;
  try {
    await api.post(`/admin/users/${targetUser.id}/permissions/toggle`, {
      permissionKey,
      isGranted: nextState,
    });
    if (nextState) {
      targetUser.globalPermissions.push(permissionKey);
    } else {
      targetUser.globalPermissions = targetUser.globalPermissions.filter((k) => k !== permissionKey);
    }
    showToast('Permisiune actualizată.', 'success');
  } catch (err) {
    showToast(err.response?.data?.error || 'Nu s-a putut actualiza permisiunea.', 'error');
  }
}

async function revokeSingle(fp) {
  try {
    await api.delete(`/archive/folders/${fp.folder_id}/permissions/${fp.user_id}`);
    showToast('Permisiune revocată.', 'success');
    await loadOverview();
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la revocare.', 'error');
  }
}

async function revokeAllForUser(userId) {
  if (!confirm('Sigur dorești să revoci toate permisiunile speciale pe foldere pentru acest utilizator?')) return;
  try {
    await api.delete(`/admin/ops/permissions/user/${userId}/folders`);
    showToast('Toate permisiunile speciale au fost revocate.', 'success');
    selectedMatrixUserId.value = '';
    await loadOverview();
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la revocare.', 'error');
  }
}

function formatAccessMode(mode) {
  if (mode === 'restricted') return 'Privat';
  if (mode === 'managers_only') return 'Manageri';
  return 'Membri Verificați';
}

function accessBadgeClass(mode) {
  if (mode === 'restricted') return 'badge-financial';
  if (mode === 'managers_only') return 'badge-governance';
  return 'badge-general';
}

onMounted(loadOverview);
</script>

<style scoped>
.page-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px; }
.page-head h2 { font-size: 1.2rem; font-weight: 700; margin-bottom: 2px; }
.page-sub { font-size: 0.78rem; color: var(--text-muted); }

.tabs-bar { display: flex; gap: 8px; margin-bottom: 14px; border-bottom: 1px solid var(--border-default); padding-bottom: 8px; }
.tab-btn { padding: 6px 14px; border-radius: var(--radius-sm); border: 1px solid transparent; background: transparent; color: var(--text-secondary); font-size: 0.8125rem; cursor: pointer; }
.tab-btn.active { background: var(--primary-subtle); color: var(--primary); border-color: var(--primary-border); font-weight: 600; }

.subtabs-bar { display: flex; gap: 8px; margin-bottom: 14px; }
.filters-bar { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px; margin-bottom: 14px; align-items: center; }
.filter-search { flex: 1; min-width: 220px; }
.filter-sm { width: 170px; }

.users-cards { display: flex; flex-direction: column; gap: 10px; }
.user-perm-card { padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; }
.user-card-top { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; }
.user-ident { display: flex; align-items: center; gap: 12px; }
.u-avatar { width: 32px; height: 32px; border-radius: var(--radius-xs); background: var(--primary-subtle); color: var(--primary); display: flex; align-items: center; justify-content: center; font-weight: 700; }
.u-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 0.875rem; }
.u-email { font-size: 0.72rem; color: var(--text-muted); }

.user-role-ctrl { display: flex; align-items: center; gap: 8px; }
.role-label { font-size: 0.75rem; color: var(--text-muted); }
.role-select { width: 140px; padding: 5px 8px; font-size: 0.78rem; }

.admin-full-note { font-size: 0.75rem; color: var(--text-muted); font-style: italic; }
.perms-groups { display: flex; flex-direction: column; gap: 10px; }
.perm-group { display: flex; flex-direction: column; gap: 6px; }
.group-title { font-size: 0.65rem; font-weight: 700; text-transform: uppercase; color: var(--text-muted); letter-spacing: 0.05em; }
.pills-wrap { display: flex; flex-wrap: wrap; gap: 6px; }

.perm-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: var(--radius-xs);
  font-size: 0.73rem;
  border: 1px solid var(--border-default);
  background: var(--bg-surface-elevated);
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.15s ease;
}

.perm-pill:hover { border-color: var(--border-strong); color: var(--text-primary); }
.perm-pill.granted { background: rgba(16, 185, 129, 0.14); border-color: rgba(16, 185, 129, 0.4); color: #6ee7b7; font-weight: 600; }

.folder-matrix-list { display: flex; flex-direction: column; gap: 8px; }
.matrix-card { padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
.matrix-row-card { flex-direction: row; align-items: center; justify-content: space-between; }
.matrix-card-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
.matrix-users { display: flex; flex-wrap: wrap; gap: 6px; }
.fp-chip { font-size: 0.72rem; padding: 2px 8px; background: var(--bg-surface-elevated); border: 1px solid var(--border-subtle); border-radius: var(--radius-xs); color: var(--text-secondary); }
.small-note { font-size: 0.73rem; }
.ml-2 { margin-left: 8px; }
.text-danger { color: #fb7185; }
.loading-state { display: flex; flex-direction: column; align-items: center; padding: 50px; gap: 10px; color: var(--text-muted); font-size: 0.8rem; }
.spinner { width: 24px; height: 24px; border: 2px solid rgba(255,255,255,0.1); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.6s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
