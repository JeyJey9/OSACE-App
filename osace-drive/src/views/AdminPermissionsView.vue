<template>
  <AppShell>
    <div class="page-head">
      <div>
        <h2>Permisiuni &amp; Control Acces</h2>
        <p class="page-sub">Administrează rolurile, permisiunile globale și accesul granular pe directoare.</p>
      </div>
      <div class="head-right">
        <div v-if="!isLoading" class="kpi-strip">
          <span class="kpi-pill"><strong>{{ overview.users.length }}</strong> membri</span>
          <span class="kpi-pill"><strong>{{ overview.folders.length }}</strong> foldere</span>
          <span class="kpi-pill kpi-accent"><strong>{{ overview.folderPermissions.length }}</strong> reguli explicite</span>
        </div>
        <button class="btn btn-secondary btn-sm" @click="loadOverview" :disabled="isLoading">
          Reîncarcă
        </button>
      </div>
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

    <!-- =================================================================== -->
    <!-- TAB 1: USERS & GLOBAL PERMISSIONS (Compact Accordion Rows)          -->
    <!-- =================================================================== -->
    <div v-else-if="activeTab === 'global'">
      <div class="filters-bar panel">
        <input
          type="text"
          v-model="userSearch"
          placeholder="Caută membru după nume, email sau ID..."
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
        <label class="toggle-chip" :class="{ active: onlySpecialUsers }">
          <input type="checkbox" v-model="onlySpecialUsers" />
          <span>Doar cu permisiuni speciale</span>
        </label>
      </div>

      <div class="results-meta">
        <span>Afișați {{ filteredUsers.length }} din {{ overview.users.length }} membri</span>
        <div class="meta-actions" v-if="filteredUsers.length > 0">
          <button type="button" class="btn btn-ghost btn-xs" @click="expandAllUsers">Extinde afișați</button>
          <button type="button" class="btn btn-ghost btn-xs" @click="expandedUserIds.clear()">Restrânge tot</button>
        </div>
      </div>

      <div v-if="filteredUsers.length === 0" class="empty-box panel">
        Niciun utilizator nu corespunde filtrelor selectate.
      </div>

      <div v-else class="users-accordion-list">
        <div
          v-for="u in filteredUsers"
          :key="u.id"
          class="user-row-card panel"
          :class="{ 'is-expanded': expandedUserIds.has(u.id) }"
        >
          <div class="user-row-head" @click="toggleUserExpand(u.id)">
            <span class="chevron" :class="{ open: expandedUserIds.has(u.id) }">▸</span>
            <div class="u-avatar" :class="'role-av-' + u.role">
              {{ (u.display_name || u.email || 'U')[0].toUpperCase() }}
            </div>

            <div class="u-main">
              <div class="u-title-row">
                <strong class="u-name">{{ formatUserName(u) }}</strong>
                <span
                  class="badge"
                  :class="u.student_verification_status === 'verified' ? 'badge-department' : 'badge-general'"
                >
                  {{ u.student_verification_status === 'verified' ? 'Verificat' : u.student_verification_status }}
                </span>
                <span v-if="u.role === 'admin'" class="badge badge-admin">Acces total</span>
                <span v-else-if="u.globalPermissions.length > 0" class="badge badge-global-count">
                  {{ u.globalPermissions.length }} {{ u.globalPermissions.length === 1 ? 'perm. globală' : 'perm. globale' }}
                </span>
                <button
                  v-if="u.folderPermissionsCount > 0"
                  type="button"
                  class="badge badge-financial badge-link"
                  title="Vezi folderele acestui utilizator"
                  @click.stop="jumpToUserFolders(u.id)"
                >
                  {{ u.folderPermissionsCount }} {{ u.folderPermissionsCount === 1 ? 'folder special' : 'foldere speciale' }} →
                </button>
              </div>
              <span class="u-email">{{ u.email }} • ID #{{ u.id }}</span>
            </div>

            <div class="user-role-ctrl" @click.stop>
              <select
                :value="u.role"
                :disabled="u.id === currentUser?.id"
                @change="changeUserRole(u, $event.target.value)"
                class="input-control role-select"
                title="Schimbă rolul utilizatorului"
              >
                <option value="user">Voluntar</option>
                <option value="coordonator">Coordonator</option>
                <option value="admin">Admin</option>
              </select>
            </div>
          </div>

          <div v-if="expandedUserIds.has(u.id)" class="user-row-body">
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

            <div class="user-body-foot">
              <button type="button" class="btn btn-secondary btn-xs" @click="jumpToUserFolders(u.id)">
                Gestionează acces pe foldere ({{ u.folderPermissionsCount }}) →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- =================================================================== -->
    <!-- TAB 2: FOLDER PERMISSIONS MATRIX (Tree Per Folder + Split Per User) -->
    <!-- =================================================================== -->
    <div v-else>
      <div class="subtabs-row">
        <div class="subtabs-bar">
          <button
            class="btn btn-sm"
            :class="folderViewMode === 'by-folder' ? 'btn-primary' : 'btn-secondary'"
            @click="folderViewMode = 'by-folder'"
          >
            Per Folder (Arbore)
          </button>
          <button
            class="btn btn-sm"
            :class="folderViewMode === 'by-user' ? 'btn-primary' : 'btn-secondary'"
            @click="folderViewMode = 'by-user'"
          >
            Per Utilizator ({{ usersWithFolderPerms.length }})
          </button>
        </div>

        <div class="perm-legend">
          <span class="fp-chip perm-manage">Manager</span>
          <span class="fp-chip perm-edit">Editor</span>
          <span class="fp-chip perm-upload">Uploader</span>
          <span class="fp-chip perm-view">Viewer</span>
        </div>
      </div>

      <!-- ==================== PER FOLDER (COLLAPSIBLE TREE) ==================== -->
      <div v-if="folderViewMode === 'by-folder'">
        <div class="filters-bar panel">
          <input
            type="text"
            v-model="folderSearch"
            placeholder="Caută folder sau utilizator cu acces..."
            class="input-control filter-search"
          />
          <select v-model="accessModeFilter" class="input-control filter-sm">
            <option value="">Toate modurile</option>
            <option value="restricted">Privat</option>
            <option value="managers_only">Manageri</option>
            <option value="verified_members">Membri Verificați</option>
          </select>
          <label class="toggle-chip" :class="{ active: onlyWithRules }">
            <input type="checkbox" v-model="onlyWithRules" />
            <span>Doar cu reguli explicite</span>
          </label>
          <div class="tree-bulk-btns">
            <button type="button" class="btn btn-ghost btn-xs" @click="expandAllFolders">Extinde tot</button>
            <button type="button" class="btn btn-ghost btn-xs" @click="collapseAllFolders">Restrânge tot</button>
          </div>
        </div>

        <div v-if="visibleFolderTreeRows.length === 0" class="empty-box panel">
          Niciun folder nu corespunde filtrelor curente.
        </div>

        <div v-else class="tree-table panel">
          <div
            v-for="node in visibleFolderTreeRows"
            :key="node.id"
            class="tree-row"
            :class="{
              'is-root-node': node.depth === 0,
              'has-direct-rules': node.directPerms.length > 0,
            }"
          >
            <div class="tree-row-left" :style="{ paddingLeft: `${10 + node.depth * 22}px` }">
              <button
                v-if="node.hasChildren"
                type="button"
                class="tree-toggle-btn"
                :title="isFolderExpanded(node.id) ? 'Restrânge' : 'Extinde'"
                @click="toggleFolderExpand(node.id)"
              >
                <span class="chevron" :class="{ open: isFolderExpanded(node.id) }">▸</span>
              </button>
              <span v-else class="tree-toggle-spacer"></span>

              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" class="tree-folder-icon" :class="'cat-' + (node.category || 'general')">
                <path d="M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2z"/>
              </svg>

              <div class="tree-folder-info">
                <div class="tree-name-line">
                  <router-link :to="`/folder/${node.id}`" class="tree-folder-link" :title="node.logical_path">
                    {{ node.name }}
                  </router-link>
                  <span class="badge badge-xs" :class="accessBadgeClass(node.access_mode)">
                    {{ formatAccessMode(node.access_mode) }}
                  </span>
                  <span
                    v-if="node.hasChildren && !isFolderExpanded(node.id)"
                    class="branch-summary"
                  >
                    {{ node.descendantCount }} {{ node.descendantCount === 1 ? 'subfolder' : 'subfoldere' }}
                    <template v-if="node.subtreeRulesCount > 0">
                      • <strong class="branch-rules-hi">{{ node.subtreeRulesCount }} {{ node.subtreeRulesCount === 1 ? 'regulă' : 'reguli' }}</strong>
                    </template>
                  </span>
                </div>

                <div v-if="node.directPerms.length > 0" class="tree-chips-wrap">
                  <span
                    v-for="fp in node.directPerms"
                    :key="fp.id"
                    class="fp-chip"
                    :class="'perm-' + normalizePermKey(fp.permission)"
                    :title="`${fp.user_email} • ${formatPermLabel(fp.permission)}`"
                  >
                    <button
                      type="button"
                      class="chip-user-btn"
                      @click="jumpToUserFolders(fp.user_id)"
                    >
                      {{ fp.user_name || fp.user_email }}
                    </button>
                    <span class="chip-lvl">{{ formatPermShort(fp.permission) }}</span>
                    <button
                      type="button"
                      class="chip-revoke-btn"
                      title="Revocă accesul"
                      @click.stop="confirmRevokeSingle(fp)"
                    >
                      ×
                    </button>
                  </span>
                </div>
              </div>
            </div>

            <div class="tree-row-right">
              <button class="btn btn-secondary btn-xs" @click="modalFolder = node">
                + Permisiuni
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- ==================== PER USER (SPLIT VIEW) ==================== -->
      <div v-else class="split-layout">
        <!-- Left Pane: Searchable Users List -->
        <aside class="split-sidebar panel">
          <div class="split-side-head">
            <input
              type="text"
              v-model="matrixUserSearch"
              placeholder="Caută utilizator..."
              class="input-control input-sm"
            />
            <label class="toggle-chip toggle-chip-sm" :class="{ active: matrixOnlyWithPerms }">
              <input type="checkbox" v-model="matrixOnlyWithPerms" />
              <span>Doar cu acces special ({{ usersWithFolderPerms.length }})</span>
            </label>
          </div>

          <div class="split-users-list">
            <div v-if="filteredMatrixUsers.length === 0" class="split-empty">
              Niciun utilizator găsit.
            </div>
            <button
              v-for="u in filteredMatrixUsers"
              :key="u.id"
              type="button"
              class="split-user-row"
              :class="{ active: Number(selectedMatrixUserId) === u.id }"
              @click="selectedMatrixUserId = u.id"
            >
              <div class="u-avatar u-avatar-sm" :class="'role-av-' + u.role">
                {{ (u.display_name || u.email || 'U')[0].toUpperCase() }}
              </div>
              <div class="split-user-meta">
                <span class="split-user-name">{{ formatUserName(u) }}</span>
                <span class="split-user-sub">{{ u.email }}</span>
              </div>
              <span
                v-if="u.folderPermissionsCount > 0"
                class="count-pill"
              >
                {{ u.folderPermissionsCount }}
              </span>
            </button>
          </div>
        </aside>

        <!-- Right Pane: Selected User Folder Access + Quick Grant -->
        <section class="split-detail panel">
          <div v-if="!selectedMatrixUser" class="split-placeholder">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" class="text-muted">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="9" cy="7" r="4"></circle>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
            </svg>
            <p>Selectează un utilizator din stânga pentru a vedea sau acorda acces pe foldere.</p>
          </div>

          <template v-else>
            <div class="detail-head">
              <div class="user-ident">
                <div class="u-avatar" :class="'role-av-' + selectedMatrixUser.role">
                  {{ (selectedMatrixUser.display_name || selectedMatrixUser.email || 'U')[0].toUpperCase() }}
                </div>
                <div>
                  <div class="u-title-row">
                    <strong>{{ formatUserName(selectedMatrixUser) }}</strong>
                    <span class="badge badge-general">{{ selectedMatrixUser.role }}</span>
                  </div>
                  <span class="u-email">{{ selectedMatrixUser.email }} • ID #{{ selectedMatrixUser.id }}</span>
                </div>
              </div>

              <div class="detail-head-actions">
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  @click="showQuickGrant = !showQuickGrant"
                >
                  {{ showQuickGrant ? 'Închide formularul' : '+ Acordă acces pe folder' }}
                </button>
                <button
                  v-if="permsForSelectedUser.length > 0"
                  type="button"
                  class="btn btn-danger btn-sm"
                  @click="revokeAllForUser(selectedMatrixUser.id)"
                >
                  Revocă tot ({{ permsForSelectedUser.length }})
                </button>
              </div>
            </div>

            <!-- Quick Grant Folder Access Form -->
            <form v-if="showQuickGrant" @submit.prevent="handleQuickGrant" class="quick-grant-box">
              <div class="qg-top">
                <label class="qg-label">Alege folderul destinație</label>
                <div class="qg-controls">
                  <select v-model="quickGrantLevel" class="input-control input-sm qg-level-select">
                    <option value="view">Viewer (Vizualizare)</option>
                    <option value="upload">Uploader (Upload &amp; View)</option>
                    <option value="edit">Editor (Editare &amp; Ștergere)</option>
                    <option value="manage">Manager (Administrare)</option>
                  </select>
                  <button
                    type="submit"
                    class="btn btn-primary btn-sm"
                    :disabled="!quickGrantFolderId || isGrantingQuick"
                  >
                    {{ isGrantingQuick ? 'Se salvează...' : 'Acordă acces' }}
                  </button>
                </div>
              </div>
              <FolderPicker
                v-model="quickGrantFolderId"
                :folders="pickerFoldersList"
                :allow-root="false"
              />
            </form>

            <div v-if="selectedMatrixUser.role === 'admin'" class="admin-full-note mt-2">
              Acest utilizator este Administrator și are acces complet implicit la toate folderele.
            </div>

            <div v-if="permsForSelectedUser.length === 0" class="empty-detail">
              Nu are nicio permisiune explicită pe foldere momentan.
            </div>

            <div v-else class="user-folders-list">
              <div
                v-for="fp in permsForSelectedUser"
                :key="fp.id"
                class="uf-row"
              >
                <div class="uf-left">
                  <router-link :to="`/folder/${fp.folder_id}`" class="tree-folder-link">
                    {{ fp.logical_path || fp.folder_name }}
                  </router-link>
                  <span class="badge badge-xs" :class="accessBadgeClass(fp.access_mode)">
                    {{ formatAccessMode(fp.access_mode) }}
                  </span>
                </div>

                <div class="uf-right">
                  <select
                    :value="normalizePermKey(fp.permission)"
                    @change="changeUserFolderLevel(fp, $event.target.value)"
                    class="input-control perm-inline-select"
                    :class="'select-perm-' + normalizePermKey(fp.permission)"
                  >
                    <option value="view">Viewer</option>
                    <option value="upload">Uploader</option>
                    <option value="edit">Editor</option>
                    <option value="manage">Manager</option>
                  </select>
                  <button
                    type="button"
                    class="btn btn-ghost btn-xs text-danger"
                    @click="confirmRevokeSingle(fp)"
                  >
                    Revocă
                  </button>
                </div>
              </div>
            </div>
          </template>
        </section>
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
import { ref, reactive, computed, onMounted, watch } from 'vue';
import AppShell from '../components/AppShell.vue';
import FolderPermissionsModal from '../components/FolderPermissionsModal.vue';
import FolderPicker from '../components/FolderPicker.vue';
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

// Tab 1 state
const userSearch = ref('');
const roleFilter = ref('');
const verifiedFilter = ref('');
const onlySpecialUsers = ref(false);
const expandedUserIds = reactive(new Set());

// Tab 2 -> Per Folder state
const folderSearch = ref('');
const accessModeFilter = ref('');
const onlyWithRules = ref(false);
const expandedFolderIds = reactive(new Set());

// Tab 2 -> Per User (Split view) state
const matrixUserSearch = ref('');
const matrixOnlyWithPerms = ref(true);
const selectedMatrixUserId = ref('');
const showQuickGrant = ref(false);
const quickGrantFolderId = ref(null);
const quickGrantLevel = ref('edit');
const isGrantingQuick = ref(false);

async function loadOverview() {
  isLoading.value = true;
  try {
    const res = await api.get('/admin/ops/permissions/overview');
    overview.value = res.data;

    // Auto-selectează primul utilizator cu permisiuni speciale dacă nu e nimic selectat în Split View
    if (!selectedMatrixUserId.value) {
      const firstSpecial = (res.data?.users || []).find((u) => u.folderPermissionsCount > 0);
      if (firstSpecial) selectedMatrixUserId.value = firstSpecial.id;
    }
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la încărcarea permisiunilor.', 'error');
  } finally {
    isLoading.value = false;
  }
}

function formatUserName(u) {
  if (!u) return '';
  return u.display_name || `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email;
}

function normalizePermKey(perm) {
  return perm === 'delete' ? 'edit' : (perm || 'view');
}

function formatPermLabel(perm) {
  const map = { view: 'Viewer', upload: 'Uploader', edit: 'Editor', delete: 'Editor', manage: 'Manager' };
  return map[perm] || perm;
}

function formatPermShort(perm) {
  const map = { view: 'View', upload: 'Upload', edit: 'Edit', delete: 'Edit', manage: 'Manage' };
  return map[perm] || perm;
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

// ==================== TAB 1 COMPUTED & HANDLERS ====================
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
    if (onlySpecialUsers.value) {
      const hasSpecial =
        u.role === 'admin' ||
        u.role === 'coordonator' ||
        (u.globalPermissions && u.globalPermissions.length > 0) ||
        u.folderPermissionsCount > 0;
      if (!hasSpecial) return false;
    }
    if (q) {
      const hay = `${u.display_name || ''} ${u.first_name || ''} ${u.last_name || ''} ${u.email || ''} ${u.id}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
});

function toggleUserExpand(uid) {
  if (expandedUserIds.has(uid)) expandedUserIds.delete(uid);
  else expandedUserIds.add(uid);
}

function expandAllUsers() {
  for (const u of filteredUsers.value.slice(0, 50)) {
    expandedUserIds.add(u.id);
  }
}

function jumpToUserFolders(userId) {
  activeTab.value = 'folders';
  folderViewMode.value = 'by-user';
  selectedMatrixUserId.value = userId;
  const targetUser = (overview.value.users || []).find((u) => u.id === userId);
  if (targetUser && targetUser.folderPermissionsCount === 0) {
    matrixOnlyWithPerms.value = false;
  }
}

// ==================== TAB 2 -> PER FOLDER TREE ====================
const permsByFolderMap = computed(() => {
  const map = new Map();
  for (const fp of overview.value.folderPermissions || []) {
    if (!map.has(fp.folder_id)) map.set(fp.folder_id, []);
    map.get(fp.folder_id).push(fp);
  }
  return map;
});

// Construim arborele ierarhic + statistici per subarbore
const folderTreeData = computed(() => {
  const folders = overview.value.folders || [];
  const byId = new Map();
  const childrenByParent = new Map();

  for (const f of folders) {
    byId.set(f.id, f);
  }

  const roots = [];
  for (const f of folders) {
    if (f.parent_id && byId.has(f.parent_id)) {
      if (!childrenByParent.has(f.parent_id)) childrenByParent.set(f.parent_id, []);
      childrenByParent.get(f.parent_id).push(f);
    } else {
      roots.push(f);
    }
  }

  const sortAlpha = (arr) =>
    arr.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ro', { numeric: true, sensitivity: 'base' }));

  sortAlpha(roots);
  for (const list of childrenByParent.values()) sortAlpha(list);

  // Calculează recursiv descendenți + număr de reguli în subarbore
  const metaById = new Map();
  const computeSubtree = (folder) => {
    const directPerms = permsByFolderMap.value.get(folder.id) || [];
    const kids = childrenByParent.get(folder.id) || [];
    let descendantCount = kids.length;
    let subtreeRulesCount = directPerms.length;
    for (const k of kids) {
      const childMeta = computeSubtree(k);
      descendantCount += childMeta.descendantCount;
      subtreeRulesCount += childMeta.subtreeRulesCount;
    }
    const meta = { directPerms, kids, descendantCount, subtreeRulesCount };
    metaById.set(folder.id, meta);
    return meta;
  };

  for (const r of roots) computeSubtree(r);
  return { roots, metaById, byId };
});

const isFilterActiveOnTree = computed(() =>
  Boolean(folderSearch.value.trim() || accessModeFilter.value || onlyWithRules.value)
);

function isFolderExpanded(id) {
  return isFilterActiveOnTree.value || expandedFolderIds.has(id);
}

function toggleFolderExpand(id) {
  if (expandedFolderIds.has(id)) expandedFolderIds.delete(id);
  else expandedFolderIds.add(id);
}

function expandAllFolders() {
  for (const f of overview.value.folders || []) {
    const meta = folderTreeData.value.metaById.get(f.id);
    if (meta && meta.kids.length > 0) expandedFolderIds.add(f.id);
  }
}

function collapseAllFolders() {
  expandedFolderIds.clear();
}

const visibleFolderTreeRows = computed(() => {
  const { roots, metaById } = folderTreeData.value;
  const q = folderSearch.value.trim().toLowerCase();
  const modeFilter = accessModeFilter.value;
  const rulesOnly = onlyWithRules.value;

  const matchesSelf = (folder, directPerms) => {
    if (rulesOnly && directPerms.length === 0) return false;
    if (modeFilter && folder.access_mode !== modeFilter) return false;
    if (q) {
      const folderText = `${folder.name || ''} ${folder.logical_path || ''}`.toLowerCase();
      const userMatch = directPerms.some((fp) =>
        `${fp.user_name || ''} ${fp.user_email || ''} ${fp.permission || ''}`.toLowerCase().includes(q)
      );
      if (!folderText.includes(q) && !userMatch) return false;
    }
    return true;
  };

  // Filtrare recursivă care păstrează părinții nodurilor potrivite
  const filterTree = (folder) => {
    const meta = metaById.get(folder.id);
    const matchedKids = [];
    for (const k of meta.kids) {
      const res = filterTree(k);
      if (res) matchedKids.push(res);
    }
    const selfMatch = matchesSelf(folder, meta.directPerms);
    if (!selfMatch && matchedKids.length === 0) return null;
    return { folder, meta, matchedKids };
  };

  const rows = [];
  const flatten = (entry, depth) => {
    const { folder, meta, matchedKids } = entry;
    rows.push({
      ...folder,
      depth,
      directPerms: meta.directPerms,
      hasChildren: matchedKids.length > 0,
      descendantCount: meta.descendantCount,
      subtreeRulesCount: meta.subtreeRulesCount,
    });
    if (matchedKids.length > 0 && isFolderExpanded(folder.id)) {
      for (const childEntry of matchedKids) {
        flatten(childEntry, depth + 1);
      }
    }
  };

  for (const r of roots) {
    const filtered = filterTree(r);
    if (filtered) flatten(filtered, 0);
  }
  return rows;
});

// Listă ierarhică aplatizată cu depth pentru FolderPicker din panoul Per Utilizator
const pickerFoldersList = computed(() => {
  const { roots, metaById } = folderTreeData.value;
  const out = [];
  const walk = (f, depth) => {
    out.push({ ...f, depth });
    const meta = metaById.get(f.id);
    if (meta) {
      for (const k of meta.kids) walk(k, depth + 1);
    }
  };
  for (const r of roots) walk(r, 0);
  return out;
});

// ==================== TAB 2 -> PER USER SPLIT VIEW ====================
const usersWithFolderPerms = computed(() => {
  return (overview.value.users || []).filter((u) => u.folderPermissionsCount > 0);
});

const filteredMatrixUsers = computed(() => {
  const base = matrixOnlyWithPerms.value ? usersWithFolderPerms.value : (overview.value.users || []);
  const q = matrixUserSearch.value.trim().toLowerCase();
  if (!q) return base;
  return base.filter((u) =>
    `${u.display_name || ''} ${u.first_name || ''} ${u.last_name || ''} ${u.email || ''}`.toLowerCase().includes(q)
  );
});

const selectedMatrixUser = computed(() => {
  const uid = Number(selectedMatrixUserId.value);
  if (!uid) return null;
  return (overview.value.users || []).find((u) => u.id === uid) || null;
});

const permsForSelectedUser = computed(() => {
  const uid = Number(selectedMatrixUserId.value);
  return (overview.value.folderPermissions || []).filter((fp) => fp.user_id === uid);
});

watch(selectedMatrixUserId, () => {
  showQuickGrant.value = false;
  quickGrantFolderId.value = null;
});

// ==================== API MUTATIONS ====================
async function changeUserRole(targetUser, newRole) {
  try {
    await api.put(`/admin/users/${targetUser.id}/role`, { newRole });
    targetUser.role = newRole;
    showToast(`Rolul pentru ${formatUserName(targetUser)} a fost schimbat în ${newRole}.`, 'success');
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

async function handleQuickGrant() {
  if (!selectedMatrixUser.value || !quickGrantFolderId.value) return;
  isGrantingQuick.value = true;
  try {
    await api.post(`/archive/folders/${quickGrantFolderId.value}/permissions`, {
      targetUserId: selectedMatrixUser.value.id,
      permission: quickGrantLevel.value,
    });
    showToast('Acces acordat pe folder.', 'success');
    quickGrantFolderId.value = null;
    showQuickGrant.value = false;
    await loadOverview();
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la acordarea accesului.', 'error');
  } finally {
    isGrantingQuick.value = false;
  }
}

async function changeUserFolderLevel(fp, newLevel) {
  try {
    await api.post(`/archive/folders/${fp.folder_id}/permissions`, {
      targetUserId: fp.user_id,
      permission: newLevel,
    });
    fp.permission = newLevel;
    showToast('Nivel de acces actualizat.', 'success');
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la actualizarea nivelului.', 'error');
    await loadOverview();
  }
}

async function confirmRevokeSingle(fp) {
  const userName = fp.user_name || fp.user_email || `Utilizator #${fp.user_id}`;
  const folderName = fp.folder_name || fp.logical_path || `Folder #${fp.folder_id}`;
  if (!confirm(`Revoci accesul pentru ${userName} pe „${folderName}”?`)) return;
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
    await loadOverview();
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la revocare.', 'error');
  }
}

onMounted(loadOverview);
</script>

<style scoped>
.page-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 14px;
}
.page-head h2 { font-size: 1.2rem; font-weight: 700; margin-bottom: 2px; }
.page-sub { font-size: 0.78rem; color: var(--text-muted); }
.head-right { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }

.kpi-strip { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.kpi-pill {
  font-size: 0.72rem;
  color: var(--text-secondary);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  padding: 4px 10px;
  border-radius: 999px;
}
.kpi-pill strong { color: var(--text-primary); }
.kpi-accent { border-color: var(--primary-border); background: var(--primary-subtle); color: var(--primary); }
.kpi-accent strong { color: var(--primary); }

.tabs-bar { display: flex; gap: 8px; margin-bottom: 14px; border-bottom: 1px solid var(--border-default); padding-bottom: 8px; flex-wrap: wrap; }
.tab-btn { padding: 6px 14px; border-radius: var(--radius-sm); border: 1px solid transparent; background: transparent; color: var(--text-secondary); font-size: 0.8125rem; cursor: pointer; }
.tab-btn.active { background: var(--primary-subtle); color: var(--primary); border-color: var(--primary-border); font-weight: 600; }

.filters-bar { display: flex; flex-wrap: wrap; gap: 8px; padding: 10px 12px; margin-bottom: 12px; align-items: center; }
.filter-search { flex: 1; min-width: 210px; }
.filter-sm { width: 165px; }
.input-sm { padding: 6px 10px; font-size: 0.78rem; }

.toggle-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 11px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-default);
  background: var(--bg-surface-elevated);
  color: var(--text-secondary);
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  user-select: none;
  transition: all 0.14s ease;
}
.toggle-chip input { width: 14px; height: 14px; accent-color: var(--primary); cursor: pointer; }
.toggle-chip.active { border-color: var(--primary-border); background: var(--primary-subtle); color: var(--primary); }
.toggle-chip-sm { padding: 5px 9px; font-size: 0.72rem; width: 100%; }

.results-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 0.73rem;
  color: var(--text-muted);
  margin-bottom: 8px;
  padding: 0 2px;
}
.meta-actions { display: flex; gap: 4px; }
.btn-xs { padding: 4px 9px; font-size: 0.72rem; }

/* ==================== TAB 1: ACCORDION ==================== */
.users-accordion-list { display: flex; flex-direction: column; gap: 6px; }
.user-row-card { overflow: hidden; transition: border-color 0.15s ease; }
.user-row-card.is-expanded { border-color: var(--border-strong); }

.user-row-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  cursor: pointer;
  transition: background 0.12s ease;
}
.user-row-head:hover { background: rgba(255, 255, 255, 0.025); }

.chevron {
  display: inline-block;
  font-size: 0.78rem;
  color: var(--text-muted);
  transition: transform 0.15s ease;
  width: 14px;
  text-align: center;
  flex-shrink: 0;
}
.chevron.open { transform: rotate(90deg); color: var(--primary); }

.u-avatar {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-xs);
  background: var(--primary-subtle);
  color: var(--primary);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 0.78rem;
  flex-shrink: 0;
}
.u-avatar-sm { width: 26px; height: 26px; font-size: 0.72rem; }
.role-av-admin { background: rgba(244, 63, 94, 0.14); color: #fb7185; }
.role-av-coordonator { background: rgba(139, 92, 246, 0.16); color: #c4b5fd; }

.u-main { flex: 1; min-width: 0; }
.u-title-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 0.84rem; }
.u-name { color: var(--text-primary); }
.u-email { display: block; font-size: 0.7rem; color: var(--text-muted); margin-top: 1px; }

.badge-admin { background: rgba(244, 63, 94, 0.14); color: #fb7185; border: 1px solid rgba(244, 63, 94, 0.3); }
.badge-global-count { background: rgba(16, 185, 129, 0.14); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.32); }
.badge-link { cursor: pointer; transition: filter 0.14s ease; }
.badge-link:hover { filter: brightness(1.15); }
.badge-xs { font-size: 0.65rem; padding: 1px 6px; }

.user-role-ctrl { flex-shrink: 0; }
.role-select { width: 132px; padding: 4px 8px; font-size: 0.75rem; }

.user-row-body {
  padding: 12px 14px 14px 38px;
  border-top: 1px solid var(--border-subtle);
  background: rgba(0, 0, 0, 0.14);
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.user-body-foot { display: flex; justify-content: flex-end; }
.admin-full-note { font-size: 0.76rem; color: var(--text-muted); font-style: italic; }

.perms-groups { display: flex; flex-direction: column; gap: 10px; }
.perm-group { display: flex; flex-direction: column; gap: 5px; }
.group-title { font-size: 0.64rem; font-weight: 700; text-transform: uppercase; color: var(--text-muted); letter-spacing: 0.05em; }
.pills-wrap { display: flex; flex-wrap: wrap; gap: 6px; }

.perm-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: var(--radius-xs);
  font-size: 0.72rem;
  border: 1px solid var(--border-default);
  background: var(--bg-surface-elevated);
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.14s ease;
}
.perm-pill:hover { border-color: var(--border-strong); color: var(--text-primary); }
.perm-pill.granted { background: rgba(16, 185, 129, 0.14); border-color: rgba(16, 185, 129, 0.42); color: #6ee7b7; font-weight: 600; }

/* ==================== TAB 2: SUBTABS & LEGEND ==================== */
.subtabs-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 12px;
}
.subtabs-bar { display: flex; gap: 6px; }
.perm-legend { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.tree-bulk-btns { display: flex; align-items: center; gap: 4px; margin-left: auto; }

/* ==================== TAB 2: PER FOLDER TREE ==================== */
.tree-table { overflow: hidden; }
.tree-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 12px 9px 0;
  border-bottom: 1px solid var(--border-subtle);
  transition: background 0.12s ease;
}
.tree-row:last-child { border-bottom: none; }
.tree-row:hover { background: rgba(255, 255, 255, 0.025); }
.tree-row.is-root-node { background: rgba(255, 255, 255, 0.015); }
.tree-row.has-direct-rules { border-left: 3px solid var(--primary); }

.tree-row-left { display: flex; align-items: flex-start; gap: 8px; flex: 1; min-width: 0; }
.tree-toggle-btn {
  width: 22px;
  height: 22px;
  border: none;
  background: transparent;
  border-radius: var(--radius-xs);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  margin-top: 1px;
}
.tree-toggle-btn:hover { background: rgba(255, 255, 255, 0.07); }
.tree-toggle-spacer { width: 22px; flex-shrink: 0; }

.tree-folder-icon { color: #71717a; flex-shrink: 0; margin-top: 4px; }
.cat-governance { color: #818cf8; }
.cat-financial { color: #fbbf24; }
.cat-department { color: #34d399; }
.cat-project { color: #38bdf8; }

.tree-folder-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.tree-name-line { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; min-height: 22px; }
.tree-folder-link {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--text-primary);
  text-decoration: none;
  word-break: normal;
  overflow-wrap: break-word;
}
.tree-folder-link:hover { color: var(--primary); text-decoration: underline; }

.branch-summary { font-size: 0.71rem; color: var(--text-muted); }
.branch-rules-hi { color: var(--primary); }

.tree-chips-wrap { display: flex; flex-wrap: wrap; gap: 5px; }
.tree-row-right { flex-shrink: 0; }

/* Colored Permission Chips */
.fp-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.71rem;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid transparent;
}
.perm-manage { background: rgba(139, 92, 246, 0.16); border-color: rgba(139, 92, 246, 0.42); color: #c4b5fd; }
.perm-edit { background: rgba(59, 130, 246, 0.16); border-color: rgba(59, 130, 246, 0.42); color: #93c5fd; }
.perm-upload { background: rgba(16, 185, 129, 0.16); border-color: rgba(16, 185, 129, 0.42); color: #6ee7b7; }
.perm-view { background: rgba(148, 163, 184, 0.14); border-color: rgba(148, 163, 184, 0.34); color: #cbd5e1; }

.chip-user-btn {
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  padding: 0;
}
.chip-user-btn:hover { text-decoration: underline; }
.chip-lvl { opacity: 0.75; font-size: 0.64rem; text-transform: uppercase; letter-spacing: 0.03em; }
.chip-revoke-btn {
  border: none;
  background: transparent;
  color: inherit;
  opacity: 0.65;
  cursor: pointer;
  font-size: 0.85rem;
  line-height: 1;
  padding: 0 2px;
}
.chip-revoke-btn:hover { opacity: 1; color: #fb7185; }

/* ==================== TAB 2: PER USER SPLIT VIEW ==================== */
.split-layout {
  display: grid;
  grid-template-columns: 310px 1fr;
  gap: 14px;
  align-items: start;
}

.split-sidebar {
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 230px);
  min-height: 360px;
  overflow: hidden;
}

.split-side-head {
  padding: 10px;
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.split-users-list {
  flex: 1;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.split-user-row {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 8px 9px;
  border-radius: var(--radius-xs);
  border: 1px solid transparent;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: all 0.12s ease;
}
.split-user-row:hover { background: rgba(255, 255, 255, 0.04); }
.split-user-row.active { background: var(--primary-subtle); border-color: var(--primary-border); }

.split-user-meta { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.split-user-name { font-size: 0.8rem; font-weight: 600; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.split-user-sub { font-size: 0.68rem; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.count-pill {
  font-size: 0.68rem;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.16);
  color: #fcd34d;
  border: 1px solid rgba(245, 158, 11, 0.36);
  flex-shrink: 0;
}

.split-detail {
  padding: 16px;
  min-height: 360px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.split-placeholder, .split-empty, .empty-detail, .empty-box {
  padding: 32px 16px;
  text-align: center;
  color: var(--text-muted);
  font-size: 0.8rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.detail-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-subtle);
}
.user-ident { display: flex; align-items: center; gap: 10px; }
.detail-head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

.quick-grant-box {
  padding: 12px;
  border-radius: var(--radius-sm);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-default);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.qg-top { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
.qg-label { font-size: 0.74rem; font-weight: 700; color: var(--text-secondary); }
.qg-controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.qg-level-select { width: 195px; }

.user-folders-list { display: flex; flex-direction: column; gap: 6px; }
.uf-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding: 9px 12px;
  border-radius: var(--radius-xs);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
}
.uf-left { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; flex: 1; }
.uf-right { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }

.perm-inline-select {
  width: 112px;
  padding: 4px 8px;
  font-size: 0.74rem;
  font-weight: 600;
}
.select-perm-manage { border-color: rgba(139, 92, 246, 0.48); color: #c4b5fd; }
.select-perm-edit { border-color: rgba(59, 130, 246, 0.48); color: #93c5fd; }
.select-perm-upload { border-color: rgba(16, 185, 129, 0.48); color: #6ee7b7; }
.select-perm-view { border-color: rgba(148, 163, 184, 0.36); color: #cbd5e1; }

.mt-2 { margin-top: 4px; }
.text-danger { color: #fb7185; }
.loading-state { display: flex; flex-direction: column; align-items: center; padding: 50px; gap: 10px; color: var(--text-muted); font-size: 0.8rem; }
.spinner { width: 24px; height: 24px; border: 2px solid rgba(255,255,255,0.1); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.6s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

@media (max-width: 900px) {
  .split-layout { grid-template-columns: 1fr; }
  .split-sidebar { max-height: 260px; min-height: 200px; }
}
</style>
