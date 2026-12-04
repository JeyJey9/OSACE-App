<template>
  <AppShell ref="shellRef" @search="handleSearch">
    <!-- Verification Notice for Unverified Accounts -->
    <div v-if="!isVerified" class="unverified-banner panel animate-fade-in">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="12" y1="8" x2="12" y2="12"></line>
        <line x1="12" y1="16" x2="12.01" y2="16"></line>
      </svg>
      <span>
        Contul tău nu este încă verificat ca student O.S.A.C.E. Poți accesa doar folderele la care ai primit permisiune explicită de la un administrator.
      </span>
    </div>

    <!-- Breadcrumbs & Action Toolbar -->
    <div class="main-header-toolbar">
      <Breadcrumbs :path-crumbs="breadcrumbsList" />

      <div class="toolbar-actions">
        <button
          v-if="canCreateSubfolder"
          class="btn btn-secondary btn-sm"
          @click="showNewFolderModal = true"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
            <line x1="12" y1="11" x2="12" y2="17"></line>
            <line x1="9" y1="14" x2="15" y2="14"></line>
          </svg>
          <span>Folder Nou</span>
        </button>

        <button
          v-if="canUploadHere"
          class="btn btn-primary btn-sm"
          @click="showUploadModal = true"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
            <polyline points="17 8 12 3 7 8"></polyline>
            <line x1="12" y1="3" x2="12" y2="15"></line>
          </svg>
          <span>Încarcă Document</span>
        </button>
      </div>
    </div>

    <!-- Search Active Banner -->
    <div v-if="searchQuery" class="search-banner panel animate-fade-in">
      <span>Rezultate căutare pentru: <strong>"{{ searchQuery }}"</strong> ({{ searchResults.length }} găsite)</span>
      <button class="btn btn-ghost btn-sm" @click="clearSearch">Resetează căutarea</button>
    </div>

    <!-- Error state -->
    <div v-if="loadError" class="empty-placeholder panel">
      <h4>Acces restricționat sau eroare la încărcare</h4>
      <p>{{ loadError }}</p>
      <router-link v-if="!isRoot" to="/" class="btn btn-secondary btn-sm">Înapoi la Rădăcină</router-link>
    </div>

    <!-- Loading state -->
    <div v-else-if="isLoading" class="loading-state">
      <div class="spinner"></div>
      <span>Se accesează arhiva...</span>
    </div>

    <!-- Main Content -->
    <div v-else class="content-scrollable">
      <!-- Search Results View -->
      <div v-if="searchQuery" class="section-block">
        <div v-if="searchResults.length === 0" class="empty-placeholder panel">
          <h4>Niciun document găsit</h4>
          <p>Încearcă un alt cuvânt cheie sau verifică ortografia.</p>
        </div>
        <div v-else class="documents-list">
          <DocumentItem
            v-for="doc in searchResults"
            :key="doc.id"
            :doc="doc"
            :can-edit="canEditSearchDoc(doc)"
            :can-delete="canDeleteSearchDoc(doc)"
            @preview="previewDocument(doc)"
            @inspect="inspectDocument(doc)"
            @edit="editingDoc = doc"
            @delete="deleteDocument(doc)"
          />
        </div>
      </div>

      <!-- Normal Explorer View -->
      <div v-else>
        <div v-if="folders.length > 0" class="section-block">
          <div class="section-head">
            <span class="section-title">{{ isRoot ? 'Directoare' : 'Subdirectoare' }}</span>
            <span class="section-count">{{ folders.length }}</span>
          </div>
          <div class="folders-grid">
            <FolderCard
              v-for="folder in folders"
              :key="folder.id"
              :folder="folder"
              :can-edit="Boolean(folder.effectivePermissions?.canManage || isAdmin)"
              @open="openFolder(folder)"
              @edit="editingFolder = folder"
            />
          </div>
        </div>

        <div v-if="documents.length > 0" class="section-block">
          <div class="section-head">
            <span class="section-title">Fișiere &amp; Documente</span>
            <span class="section-count">{{ documents.length }}</span>
          </div>
          <div class="documents-list">
            <DocumentItem
              v-for="doc in documents"
              :key="doc.id"
              :doc="doc"
              :can-edit="canEditDocument(doc)"
              :can-delete="canDeleteDocument(doc)"
              @preview="previewDocument(doc)"
              @inspect="inspectDocument(doc)"
              @edit="editingDoc = doc"
              @delete="deleteDocument(doc)"
            />
          </div>
        </div>

        <div v-if="folders.length === 0 && documents.length === 0" class="empty-placeholder panel">
          <svg class="empty-svg" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
            <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"></path>
          </svg>
          <h4 v-if="isRoot">Niciun director disponibil</h4>
          <h4 v-else>Acest director este gol</h4>

          <p v-if="isRoot && !isVerified">Momentan nu ai acces la niciun folder. Solicită verificarea contului sau acces explicit din partea Board-ului.</p>
          <p v-else-if="isRoot">Nu există încă directoare create.</p>
          <p v-else>Nu există încă documente sau subdirectoare în acest folder.</p>

          <div class="empty-actions" v-if="canUploadHere || canCreateSubfolder">
            <button v-if="canCreateSubfolder" class="btn btn-secondary" @click="showNewFolderModal = true">
              Creează Director
            </button>
            <button v-if="canUploadHere" class="btn btn-primary" @click="showUploadModal = true">
              Încarcă Document
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modals -->
    <UploadModal
      v-if="showUploadModal"
      :folder-id="currentFolderId"
      @close="showUploadModal = false"
      @uploaded="handleDocumentUploaded"
    />

    <NewFolderModal
      v-if="showNewFolderModal"
      :parent-id="currentFolderId"
      :default-access-mode="currentFolder?.effective_access_mode || currentFolder?.access_mode || 'verified_members'"
      @close="showNewFolderModal = false"
      @created="handleFolderCreated"
    />

    <EditFolderModal
      v-if="editingFolder"
      :folder="editingFolder"
      @close="editingFolder = null"
      @updated="handleFolderUpdated"
      @deleted="handleFolderDeleted"
      @permissions="folder => { editingFolder = null; permissionsFolder = folder; }"
    />

    <EditDocumentModal
      v-if="editingDoc"
      :doc="editingDoc"
      :folders-list="folders"
      @close="editingDoc = null"
      @updated="handleDocumentUpdated"
    />

    <DocumentDetailsModal
      v-if="inspectedDoc"
      :doc="inspectedDoc"
      :can-upload="canUploadHere"
      :can-edit="canEditDocument(inspectedDoc)"
      @close="inspectedDoc = null"
      @edit="doc => { inspectedDoc = null; editingDoc = doc; }"
      @updated="handleDocumentUpdated"
    />

    <DocumentPreviewModal
      v-if="previewingDoc"
      :doc="previewingDoc"
      @close="previewingDoc = null"
    />

    <FolderPermissionsModal
      v-if="permissionsFolder"
      :folder="permissionsFolder"
      @close="permissionsFolder = null"
      @updated="loadData"
    />
  </AppShell>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppShell from '../components/AppShell.vue';
import Breadcrumbs from '../components/Breadcrumbs.vue';
import FolderCard from '../components/FolderCard.vue';
import DocumentItem from '../components/DocumentItem.vue';
import UploadModal from '../components/UploadModal.vue';
import NewFolderModal from '../components/NewFolderModal.vue';
import EditFolderModal from '../components/EditFolderModal.vue';
import EditDocumentModal from '../components/EditDocumentModal.vue';
import DocumentDetailsModal from '../components/DocumentDetailsModal.vue';
import DocumentPreviewModal from '../components/DocumentPreviewModal.vue';
import FolderPermissionsModal from '../components/FolderPermissionsModal.vue';
import api from '../services/api';
import { useAuth } from '../stores/auth';
import { showToast } from '../stores/toast';

const route = useRoute();
const router = useRouter();
const { user, isAdmin, isManager, isVerified } = useAuth();

const shellRef = ref(null);
const isLoading = ref(true);
const loadError = ref('');
const folders = ref([]);
const documents = ref([]);
const currentFolder = ref(null);
const breadcrumbs = ref([]);
const effectivePermissions = ref(null);

const searchQuery = ref('');
const searchResults = ref([]);

const showUploadModal = ref(false);
const showNewFolderModal = ref(false);
const editingFolder = ref(null);
const editingDoc = ref(null);
const inspectedDoc = ref(null);
const previewingDoc = ref(null);
const permissionsFolder = ref(null);

const currentFolderId = computed(() => (route.params.id ? parseInt(route.params.id, 10) : null));
const isRoot = computed(() => !currentFolderId.value);

const breadcrumbsList = computed(() => {
  if (!currentFolder.value) return [];
  if (breadcrumbs.value.length > 0) return breadcrumbs.value;
  return [{ id: currentFolder.value.id, name: currentFolder.value.name }];
});

const canUploadHere = computed(() => {
  if (isAdmin.value) return true;
  return Boolean(effectivePermissions.value?.canUpload);
});

const canCreateSubfolder = computed(() => {
  if (isAdmin.value) return true;
  if (isRoot.value) return Boolean(effectivePermissions.value?.canManage);
  return Boolean(
    effectivePermissions.value?.canManage ||
      (isManager.value && effectivePermissions.value?.canUpload)
  );
});

function canEditDocument(doc) {
  if (!doc) return false;
  if (isAdmin.value) return true;
  if (doc.uploaded_by && user.value?.id && doc.uploaded_by === user.value.id) return true;
  return Boolean(effectivePermissions.value?.canEdit);
}

function canDeleteDocument(doc) {
  if (!doc) return false;
  if (isAdmin.value) return true;
  if (doc.uploaded_by && user.value?.id && doc.uploaded_by === user.value.id) return true;
  return Boolean(effectivePermissions.value?.canDelete);
}

function canEditSearchDoc(doc) {
  return isAdmin.value || (doc.uploaded_by && user.value?.id && doc.uploaded_by === user.value.id);
}

function canDeleteSearchDoc(doc) {
  return canEditSearchDoc(doc);
}

async function loadData() {
  isLoading.value = true;
  loadError.value = '';
  try {
    if (currentFolderId.value) {
      const folderRes = await api.get(`/archive/folders/${currentFolderId.value}`);
      currentFolder.value = folderRes.data.folder;
      breadcrumbs.value = folderRes.data.breadcrumbs || [];
      effectivePermissions.value = folderRes.data.effectivePermissions || null;
      folders.value = folderRes.data.subfolders || [];
      documents.value = folderRes.data.documents || [];
    } else {
      const rootRes = await api.get('/archive/root');
      currentFolder.value = null;
      breadcrumbs.value = [];
      effectivePermissions.value = rootRes.data.effectivePermissions || null;
      folders.value = rootRes.data.folders || [];
      documents.value = rootRes.data.documents || [];
    }
  } catch (err) {
    console.error('Eroare la incarcarea arhivei:', err);
    loadError.value = err.response?.data?.error || 'Nu s-a putut accesa această secțiune a arhivei.';
    folders.value = [];
    documents.value = [];
  } finally {
    isLoading.value = false;
  }
}

function openFolder(folder) {
  router.push(`/folder/${folder.id}`);
}

function inspectDocument(doc) {
  inspectedDoc.value = doc;
}

function previewDocument(doc) {
  previewingDoc.value = doc;
}

async function deleteDocument(doc) {
  if (!confirm(`Sigur dorești să muți documentul „${doc.name}” în Coșul de Reciclare?`)) return;
  try {
    await api.delete(`/archive/documents/${doc.id}`);
    documents.value = documents.value.filter((d) => d.id !== doc.id);
    searchResults.value = searchResults.value.filter((d) => d.id !== doc.id);
    showToast(`„${doc.name}” a fost mutat în Coșul de Reciclare.`, 'success');
    shellRef.value?.refreshShellData(true);
  } catch (err) {
    showToast(err.response?.data?.error || 'Nu s-a putut șterge documentul.', 'error');
  }
}

function handleDocumentUploaded(newDoc) {
  documents.value.unshift(newDoc);
  shellRef.value?.refreshShellData(true);
}

function handleDocumentUpdated(updatedDoc) {
  const replaceInList = (arr) => {
    const idx = arr.findIndex((d) => d.id === updatedDoc.id);
    if (idx !== -1) {
      if ((updatedDoc.folder_id ?? null) !== (currentFolderId.value ?? null) && !searchQuery.value) {
        arr.splice(idx, 1);
      } else {
        arr[idx] = { ...arr[idx], ...updatedDoc };
      }
    }
  };
  replaceInList(documents.value);
  replaceInList(searchResults.value);
  if (inspectedDoc.value?.id === updatedDoc.id) {
    inspectedDoc.value = { ...inspectedDoc.value, ...updatedDoc };
  }
  shellRef.value?.refreshShellData(true);
}

function handleFolderCreated(newFolder) {
  folders.value.push(newFolder);
  shellRef.value?.refreshShellData(true);
}

function handleFolderUpdated(updatedFolder) {
  const idx = folders.value.findIndex((f) => f.id === updatedFolder.id);
  if (idx !== -1) folders.value[idx] = { ...folders.value[idx], ...updatedFolder };
  shellRef.value?.refreshShellData(true);
}

function handleFolderDeleted(deletedId) {
  folders.value = folders.value.filter((f) => f.id !== deletedId);
  shellRef.value?.refreshShellData(true);
}

async function handleSearch(q) {
  searchQuery.value = q;
  if (!q || !q.trim()) {
    searchResults.value = [];
    return;
  }
  try {
    const res = await api.get(`/archive/search?q=${encodeURIComponent(q.trim())}`);
    searchResults.value = Array.isArray(res.data) ? res.data : [];
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la căutare.', 'error');
  }
}

function clearSearch() {
  searchQuery.value = '';
  searchResults.value = [];
  if (route.query.q) {
    router.replace({ query: {} });
  }
}

watch(
  () => route.params.id,
  () => {
    clearSearch();
    loadData();
  }
);

onMounted(async () => {
  await loadData();
  if (typeof route.query.q === 'string' && route.query.q.trim()) {
    await handleSearch(route.query.q.trim());
  }
});
</script>

<style scoped>
.unverified-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  margin-bottom: 16px;
  background: rgba(245, 158, 11, 0.08);
  border: 1px solid rgba(245, 158, 11, 0.3);
  color: #fcd34d;
  font-size: 0.8125rem;
}

.main-header-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.search-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 14px;
  margin-bottom: 16px;
  font-size: 0.8125rem;
  background: var(--bg-surface-elevated);
}

.section-block { margin-bottom: 24px; }

.section-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.section-title {
  font-size: 0.6875rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted);
}

.section-count {
  font-size: 0.6875rem;
  font-weight: 600;
  color: var(--text-muted);
  background: rgba(255, 255, 255, 0.05);
  padding: 1px 5px;
  border-radius: var(--radius-xs);
  font-family: var(--font-mono);
}

.folders-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 10px;
}

.documents-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px 20px;
  gap: 12px;
  font-size: 0.8125rem;
  color: var(--text-muted);
}

.spinner {
  width: 24px;
  height: 24px;
  border: 2px solid rgba(255, 255, 255, 0.1);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.empty-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px 24px;
  text-align: center;
}

.empty-svg {
  color: var(--text-muted);
  margin-bottom: 12px;
  opacity: 0.6;
}

.empty-placeholder h4 { font-size: 0.95rem; font-weight: 600; margin-bottom: 4px; }
.empty-placeholder p { font-size: 0.8125rem; color: var(--text-muted); max-width: 420px; margin-bottom: 16px; }
.empty-actions { display: flex; gap: 8px; }

@media (max-width: 768px) {
  .main-header-toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    margin-bottom: 14px;
  }

  .toolbar-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    width: 100%;
  }

  .toolbar-actions .btn { width: 100%; }
  .folders-grid { grid-template-columns: 1fr; gap: 8px; }
}
</style>
