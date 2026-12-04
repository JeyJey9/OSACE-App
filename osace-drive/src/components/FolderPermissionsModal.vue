<template>
  <div class="modal-overlay" @click.self="$emit('close')">
    <div class="modal-dialog panel animate-fade-in">
      <div class="modal-head">
        <div class="modal-title-wrap">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-primary">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
            <circle cx="9" cy="7" r="4"></circle>
            <path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
          </svg>
          <div>
            <h3>Permisiuni &amp; Acces: {{ folder.name }}</h3>
            <span class="mode-sub">Mod efectiv: {{ formatAccessMode(effectiveMode) }}</span>
          </div>
        </div>
        <button class="btn btn-ghost btn-sm btn-icon-only" @click="$emit('close')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      <div class="modal-body">
        <!-- Autocomplete User Picker + Level Form -->
        <form @submit.prevent="handleGrantPermission" class="grant-form panel">
          <div class="form-row">
            <div class="form-field flex-1 picker-wrap">
              <label>Caută Utilizator (Nume sau Email)</label>
              <input
                type="text"
                v-model="searchText"
                @focus="showDropdown = true"
                @input="handleSearchInput"
                placeholder="Ex: Andrei Popescu sau email..."
                class="input-control"
                autocomplete="off"
              />

              <div v-if="showDropdown && (searchResults.length > 0 || isSearching)" class="picker-dropdown">
                <div v-if="isSearching" class="picker-empty">Se caută...</div>
                <button
                  v-else
                  v-for="u in searchResults"
                  :key="u.id"
                  type="button"
                  class="picker-option"
                  @click="selectUser(u)"
                >
                  <div class="picker-user-main">
                    <span class="picker-name">{{ u.display_name || `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email }}</span>
                    <span class="picker-email">{{ u.email }}</span>
                  </div>
                  <span class="badge" :class="roleBadge(u.role)">{{ u.role }}</span>
                </button>
              </div>
            </div>

            <div class="form-field">
              <label>Nivel Acces</label>
              <select v-model="permission" class="input-control">
                <option value="view">Viewer (Vizualizare)</option>
                <option value="upload">Uploader (Upload &amp; View)</option>
                <option value="edit">Editor (Editare &amp; Ștergere)</option>
                <option value="manage">Manager (Administrare)</option>
              </select>
            </div>

            <button
              type="submit"
              class="btn btn-primary align-end-btn"
              :disabled="isSubmitting || !canSubmitGrant"
            >
              <span>{{ isSubmitting ? '...' : 'Acordă' }}</span>
            </button>
          </div>
          <p v-if="selectedUser" class="selected-hint">
            Selectat: <strong>{{ selectedUser.display_name || selectedUser.email }}</strong> ({{ selectedUser.email }})
          </p>
        </form>

        <!-- Direct Permissions -->
        <div class="permissions-section">
          <span class="section-label">Permisiuni Directe ({{ directPermissions.length }})</span>

          <div v-if="isLoading" class="loading-perms">
            <div class="spinner-sm"></div>
            <span>Se încarcă permisiunile...</span>
          </div>

          <div v-else-if="directPermissions.length === 0" class="empty-perms">
            <span>Nu există reguli directe pe acest folder.</span>
          </div>

          <div v-else class="perms-list">
            <div v-for="p in directPermissions" :key="p.id" class="perm-row">
              <div class="perm-user">
                <div class="perm-avatar">
                  {{ (p.display_name || p.email || 'U')[0].toUpperCase() }}
                </div>
                <div class="perm-meta">
                  <span class="perm-name">{{ p.display_name || 'Utilizator #' + p.user_id }}</span>
                  <span class="perm-email">{{ p.email }}</span>
                </div>
              </div>

              <div class="perm-right">
                <select
                  :value="p.permission"
                  @change="handleLevelChange(p, $event.target.value)"
                  class="input-control perm-select-inline"
                >
                  <option value="view">Viewer</option>
                  <option value="upload">Uploader</option>
                  <option value="edit">Editor</option>
                  <option value="manage">Manager</option>
                </select>
                <button
                  class="btn btn-ghost btn-sm btn-icon-only text-danger"
                  @click="handleRevokePermission(p.user_id)"
                  title="Revocă accesul"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Inherited Permissions -->
        <div v-if="inheritedPermissions.length > 0" class="permissions-section">
          <span class="section-label">Moștenite din foldere părinte ({{ inheritedPermissions.length }})</span>
          <div class="perms-list inherited-list">
            <div v-for="p in inheritedPermissions" :key="`inh-${p.user_id}`" class="perm-row is-inherited">
              <div class="perm-user">
                <div class="perm-avatar">
                  {{ (p.display_name || p.email || 'U')[0].toUpperCase() }}
                </div>
                <div class="perm-meta">
                  <span class="perm-name">{{ p.display_name || p.email }}</span>
                  <span class="perm-email">Din: {{ p.source_folder_name }}</span>
                </div>
              </div>
              <span class="badge badge-general">{{ formatPerm(p.permission) }}</span>
            </div>
          </div>
        </div>

        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" @click="$emit('close')">
            Închide
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import api from '../services/api';
import { showToast } from '../stores/toast';

const props = defineProps({
  folder: {
    type: Object,
    required: true,
  },
});

const emit = defineEmits(['close', 'updated']);

const directPermissions = ref([]);
const inheritedPermissions = ref([]);
const effectiveMode = ref(props.folder?.effective_access_mode || props.folder?.access_mode || 'verified_members');

const searchText = ref('');
const selectedUser = ref(null);
const searchResults = ref([]);
const showDropdown = ref(false);
const isSearching = ref(false);
let searchTimer = null;

const permission = ref('view');
const isLoading = ref(true);
const isSubmitting = ref(false);

const canSubmitGrant = computed(() => Boolean(selectedUser.value || searchText.value.trim().length > 0));

async function loadPermissions() {
  isLoading.value = true;
  try {
    const res = await api.get(`/archive/folders/${props.folder.id}/permissions`);
    if (Array.isArray(res.data)) {
      directPermissions.value = res.data;
      inheritedPermissions.value = [];
    } else {
      directPermissions.value = res.data.direct || [];
      inheritedPermissions.value = res.data.inherited || [];
      if (res.data.folder?.effective_access_mode) {
        effectiveMode.value = res.data.folder.effective_access_mode;
      }
    }
  } catch (err) {
    console.error('Eroare la incarcare permisiuni:', err);
    showToast(err.response?.data?.error || 'Nu s-au putut încărca permisiunile.', 'error');
  } finally {
    isLoading.value = false;
  }
}

function handleSearchInput() {
  selectedUser.value = null;
  showDropdown.value = true;
  if (searchTimer) clearTimeout(searchTimer);

  const q = searchText.value.trim();
  if (!q) {
    searchResults.value = [];
    return;
  }

  searchTimer = setTimeout(async () => {
    isSearching.value = true;
    try {
      const res = await api.get('/archive/users/search', { params: { q } });
      searchResults.value = Array.isArray(res.data) ? res.data : [];
    } catch {
      searchResults.value = [];
    } finally {
      isSearching.value = false;
    }
  }, 220);
}

function selectUser(userObj) {
  selectedUser.value = userObj;
  searchText.value = userObj.display_name || userObj.email;
  showDropdown.value = false;
}

async function handleGrantPermission() {
  const target = selectedUser.value ? String(selectedUser.value.id) : searchText.value.trim();
  if (!target) return;

  try {
    isSubmitting.value = true;
    await api.post(`/archive/folders/${props.folder.id}/permissions`, {
      identifier: target,
      permission: permission.value,
    });
    showToast('Permisiunea a fost acordată.', 'success');
    searchText.value = '';
    selectedUser.value = null;
    searchResults.value = [];
    await loadPermissions();
    emit('updated');
  } catch (err) {
    console.error('Eroare grant perm:', err);
    showToast(err.response?.data?.error || 'Eroare la acordarea permisiunii.', 'error');
  } finally {
    isSubmitting.value = false;
  }
}

async function handleLevelChange(permRow, newLevel) {
  try {
    await api.post(`/archive/folders/${props.folder.id}/permissions`, {
      targetUserId: permRow.user_id,
      permission: newLevel,
    });
    permRow.permission = newLevel;
    showToast('Nivelul de acces a fost actualizat.', 'success');
    emit('updated');
  } catch (err) {
    showToast(err.response?.data?.error || 'Nu s-a putut actualiza nivelul.', 'error');
    await loadPermissions();
  }
}

async function handleRevokePermission(userId) {
  if (!confirm('Sigur dorești să revoci această permisiune?')) return;

  try {
    await api.delete(`/archive/folders/${props.folder.id}/permissions/${userId}`);
    directPermissions.value = directPermissions.value.filter((p) => p.user_id !== userId);
    showToast('Permisiunea a fost revocată.', 'success');
    emit('updated');
  } catch (err) {
    console.error('Eroare revoke perm:', err);
    showToast(err.response?.data?.error || 'Nu s-a putut revoca permisiunea.', 'error');
  }
}

function formatPerm(perm) {
  switch (perm) {
    case 'view': return 'Viewer';
    case 'upload': return 'Uploader';
    case 'edit':
    case 'delete': return 'Editor';
    case 'manage': return 'Manager';
    default: return perm;
  }
}

function formatAccessMode(mode) {
  switch (mode) {
    case 'restricted': return 'Privat (acces explicit)';
    case 'managers_only': return 'Doar Admin & Coordonatori';
    default: return 'Membri Verificați';
  }
}

function roleBadge(role) {
  if (role === 'admin') return 'badge-governance';
  if (role === 'coordonator') return 'badge-department';
  return 'badge-general';
}

onMounted(() => {
  loadPermissions();
});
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
  z-index: 999;
  padding: 16px;
}

.modal-dialog {
  width: 100%;
  max-width: 580px;
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  overflow: visible;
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

.mode-sub {
  font-size: 0.7rem;
  color: var(--text-muted);
}

.text-primary {
  color: var(--primary);
}

.modal-body {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.grant-form {
  padding: 14px;
  background: var(--bg-surface-elevated);
}

.form-row {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  flex-wrap: wrap;
}

.flex-1 {
  flex: 1;
  min-width: 200px;
}

.picker-wrap {
  position: relative;
}

.picker-dropdown {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  margin-top: 4px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-dropdown);
  z-index: 30;
  max-height: 220px;
  overflow-y: auto;
}

.picker-empty {
  padding: 10px 12px;
  font-size: 0.75rem;
  color: var(--text-muted);
}

.picker-option {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  background: transparent;
  border: none;
  border-bottom: 1px solid var(--border-subtle);
  text-align: left;
  cursor: pointer;
  color: var(--text-primary);
}

.picker-option:hover {
  background: rgba(255, 255, 255, 0.05);
}

.picker-user-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.picker-name {
  font-size: 0.8125rem;
  font-weight: 600;
}

.picker-email {
  font-size: 0.6875rem;
  color: var(--text-muted);
}

.selected-hint {
  margin-top: 8px;
  font-size: 0.75rem;
  color: var(--text-secondary);
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.form-field label {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.align-end-btn {
  margin-bottom: 1px;
}

.permissions-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.section-label {
  font-size: 0.6875rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted);
}

.loading-perms,
.empty-perms {
  padding: 16px;
  text-align: center;
  font-size: 0.8125rem;
  color: var(--text-muted);
}

.perms-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 200px;
  overflow-y: auto;
}

.inherited-list {
  max-height: 130px;
}

.perm-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-xs);
}

.perm-row.is-inherited {
  opacity: 0.85;
}

.perm-user {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.perm-avatar {
  width: 26px;
  height: 26px;
  border-radius: var(--radius-xs);
  background: var(--primary-subtle);
  color: var(--primary);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 0.75rem;
  flex-shrink: 0;
}

.perm-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.perm-name {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--text-primary);
}

.perm-email {
  font-size: 0.6875rem;
  color: var(--text-muted);
}

.perm-right {
  display: flex;
  align-items: center;
  gap: 6px;
}

.perm-select-inline {
  width: auto;
  padding: 4px 8px;
  font-size: 0.75rem;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
}

.text-danger:hover {
  color: var(--danger);
  background: var(--danger-subtle);
}

.spinner-sm {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(255, 255, 255, 0.1);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
  display: inline-block;
  margin-right: 6px;
  vertical-align: middle;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>
