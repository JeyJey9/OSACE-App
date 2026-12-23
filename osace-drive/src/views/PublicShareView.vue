<template>
  <div class="public-share-page">
    <header class="public-header">
      <div class="brand">
        <div class="brand-mark">O</div>
        <div>
          <span class="brand-name">O.S.A.C.E. Drive</span>
          <span class="brand-sub">Resursă partajată extern</span>
        </div>
      </div>
      <router-link to="/" class="btn btn-secondary btn-sm">Autentificare Membri</router-link>
    </header>

    <main class="public-main">
      <div v-if="isLoading" class="center-card panel">
        <div class="spinner"></div>
        <p>Se verifică link-ul de partajare...</p>
      </div>

      <div v-else-if="needsPassword" class="center-card panel">
        <h3>Link protejat cu parolă</h3>
        <p>Introdu parola primită pentru a accesa fișierele.</p>
        <form @submit.prevent="loadShare(null, false)" class="password-form">
          <input
            type="password"
            v-model="passwordInput"
            placeholder="Parola de acces"
            class="input-control"
            autofocus
          />
          <p v-if="passwordError" class="error-inline">{{ passwordError }}</p>
          <button type="submit" class="btn btn-primary" :disabled="!passwordInput.trim()">Deblochează</button>
        </form>
      </div>

      <div v-else-if="errorMessage" class="center-card panel">
        <h3>Link indisponibil</h3>
        <p>{{ errorMessage }}</p>
      </div>

      <div v-else-if="shareData" class="share-content-wrap">
        <div class="share-hero panel">
          <div>
            <h2>{{ shareTitle }}</h2>
            <p class="hero-meta">
              <template v-if="shareData.type === 'folder'">
                Folder partajat
                <template v-if="subfoldersCount > 0"> • {{ subfoldersCount }} foldere</template>
                • {{ documentsCount }} fișiere
              </template>
              <template v-else>
                {{ formatBytes(shareData.document?.size_bytes) }} • {{ formatDate(shareData.document?.created_at, false) }}
              </template>
              <template v-if="shareData.share?.expiresAt">
                • Expiră la {{ formatDate(shareData.share.expiresAt, false) }}
              </template>
            </p>
          </div>
          <button
            v-if="canDownloadFolder"
            class="btn btn-primary btn-sm hero-download-btn"
            :disabled="isPreparingZip || isNavigating"
            :title="subfoldersCount > 0 ? 'Descarcă toate fișierele din folderul curent (fără subfoldere)' : 'Descarcă toate fișierele din folder'"
            @click="downloadCurrentFolderDocs"
          >
            <Download :size="15" />
            <span>{{ isPreparingZip ? 'Se pregătește ZIP...' : `Descarcă folderul (${documentsCount})` }}</span>
          </button>
        </div>

        <!-- Single Document -->
        <div v-if="shareData.type === 'document' && shareData.document" class="single-doc-card panel">
          <div class="single-doc-info">
            <h3>{{ shareData.document.name }}</h3>
            <span>{{ formatBytes(shareData.document.size_bytes) }}</span>
          </div>
          <div class="single-doc-actions">
            <button class="btn btn-secondary" @click="previewingDoc = shareData.document">Previzualizează</button>
            <button v-if="shareData.document.downloadUrl" class="btn btn-primary" @click="downloadPublicDoc(shareData.document)">
              Descarcă Fișierul
            </button>
          </div>
        </div>

        <!-- Folder Gallery (with Subfolders & Breadcrumbs) -->
        <div v-else-if="shareData.type === 'folder'" :class="{ 'is-navigating': isNavigating }">
          <div v-if="shareData.breadcrumbs?.length > 1" class="public-breadcrumbs panel">
            <button class="btn btn-ghost btn-sm crumb-back-btn" @click="goParentFolder" :disabled="isNavigating">
              <ArrowLeft :size="15" />
              <span>Înapoi</span>
            </button>
            <div class="crumb-trail">
              <template v-for="(crumb, idx) in shareData.breadcrumbs" :key="crumb.id">
                <ChevronRight v-if="idx > 0" :size="14" class="crumb-sep" />
                <button
                  class="crumb-pill"
                  :class="{ active: idx === shareData.breadcrumbs.length - 1 }"
                  :disabled="idx === shareData.breadcrumbs.length - 1 || isNavigating"
                  @click="openFolder(idx === 0 ? null : crumb.id)"
                >
                  {{ idx === 0 && shareData.share?.label ? shareData.share.label : crumb.name }}
                </button>
              </template>
            </div>
          </div>

          <div v-if="shareData.subfolders?.length > 0" class="public-folders-section">
            <div class="public-section-label">Foldere ({{ shareData.subfolders.length }})</div>
            <div class="public-folders-grid">
              <button
                v-for="sub in shareData.subfolders"
                :key="sub.id"
                class="public-folder-card panel"
                :disabled="isNavigating"
                @click="openFolder(sub.id)"
              >
                <div class="public-folder-icon">
                  <Folder :size="20" />
                </div>
                <div class="public-folder-info">
                  <div class="public-folder-name" :title="sub.name">{{ sub.name }}</div>
                  <div class="public-folder-meta">
                    {{ sub.subfolders_count || 0 }} foldere • {{ sub.documents_count || 0 }} fișiere
                  </div>
                </div>
                <ChevronRight :size="16" class="public-folder-arrow" />
              </button>
            </div>
          </div>

          <div v-if="shareData.documents?.length > 0">
            <div v-if="shareData.subfolders?.length > 0 || canDownloadFolder || shareData.documents.length > 1" class="public-files-toolbar">
              <div class="public-toolbar-left">
                <span class="public-section-label public-section-label-inline">
                  Fișiere ({{ shareData.documents.length }})
                </span>
                <button
                  v-if="canDownloadFolder"
                  class="btn btn-ghost btn-sm select-all-btn"
                  :disabled="isPreparingZip || isNavigating"
                  @click="toggleSelectAll"
                >
                  <CheckSquare v-if="allDocsSelected" :size="15" />
                  <Square v-else :size="15" />
                  <span>{{ allDocsSelected ? 'Deselectează toate' : 'Selectează toate' }}</span>
                </button>
              </div>

              <div class="public-toolbar-right">
                <select
                  v-if="shareData.documents.length > 1"
                  v-model="sortBy"
                  class="input-control public-sort-select"
                  aria-label="Sortare fișiere"
                >
                  <option value="newest">Cele mai noi (upload)</option>
                  <option value="captured_asc">Cronologic — data pozei (Vechi → Noi)</option>
                  <option value="captured_desc">Cronologic — data pozei (Noi → Vechi)</option>
                  <option value="name_asc">Nume (A–Z)</option>
                </select>

                <div v-if="canDownloadFolder && selectedCount > 0" class="public-selection-bar">
                  <span class="selected-count-pill">{{ selectedCount }} selectate</span>
                  <button
                    class="btn btn-primary btn-sm"
                    :disabled="isPreparingZip || isNavigating"
                    @click="downloadSelectedDocs"
                  >
                    <Download :size="14" />
                    <span>{{ isPreparingZip ? 'Se pregătește...' : `Descarcă (${selectedCount})` }}</span>
                  </button>
                  <button
                    class="btn btn-ghost btn-sm"
                    :disabled="isPreparingZip"
                    title="Anulează selecția"
                    @click="clearSelection"
                  >
                    <X :size="14" />
                    <span>Anulează</span>
                  </button>
                </div>
              </div>
            </div>

            <div class="public-grid">
              <div
                v-for="doc in displayedDocuments"
                :key="doc.id"
                class="public-card panel"
                :class="{ 'is-selected': selectedDocIds.has(doc.id) }"
                @click="handleCardClick(doc)"
              >
                <div class="public-thumb-box">
                  <button
                    v-if="canDownloadFolder"
                    type="button"
                    class="public-select-check"
                    :class="{ checked: selectedDocIds.has(doc.id) }"
                    :aria-label="selectedDocIds.has(doc.id) ? 'Deselectează fișierul' : 'Selectează fișierul'"
                    @click.stop="toggleDocSelection(doc.id)"
                  >
                    <Check v-if="selectedDocIds.has(doc.id)" :size="14" />
                  </button>
                  <img
                    v-if="doc.thumbnailUrl && !thumbFailed[doc.id]"
                    :src="buildApiUrl(doc.thumbnailUrl)"
                    :alt="doc.name"
                    loading="lazy"
                    @error="thumbFailed[doc.id] = true"
                  />
                  <span v-else class="ext-pill">{{ (doc.file_extension || 'DOC').replace('.', '').toUpperCase() }}</span>
                </div>
                <div class="public-card-body">
                  <div class="public-doc-name" :title="doc.name">{{ doc.name }}</div>
                  <div class="public-doc-meta">{{ formatBytes(doc.size_bytes) }}</div>
                </div>
                <div class="public-card-foot" @click.stop>
                  <button class="btn btn-ghost btn-sm" @click="previewingDoc = doc">Vezi</button>
                  <button v-if="doc.downloadUrl" class="btn btn-secondary btn-sm" @click="downloadPublicDoc(doc)">Descarcă</button>
                </div>
              </div>
            </div>
          </div>

          <div v-if="!shareData.subfolders?.length && !shareData.documents?.length" class="center-card panel empty-folder-panel">
            <p>Acest folder este gol.</p>
          </div>
        </div>
      </div>
    </main>

    <DocumentPreviewModal
      v-if="previewingDoc"
      :doc="previewingDoc"
      :items="shareData?.type === 'folder' ? displayedDocuments : []"
      :is-public-mode="true"
      @select="doc => (previewingDoc = doc)"
      @close="previewingDoc = null"
    />
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { Folder, ChevronRight, ArrowLeft, Download, Check, CheckSquare, Square, X } from 'lucide-vue-next';
import api from '../services/api';
import DocumentPreviewModal from '../components/DocumentPreviewModal.vue';
import { showToast } from '../stores/toast';
import { formatBytes, formatDate, buildApiUrl, triggerUrlDownload } from '../utils/formatters';

const route = useRoute();
const isLoading = ref(true);
const isNavigating = ref(false);
const isPreparingZip = ref(false);
const currentFolderId = ref(null);
const selectedDocIds = ref(new Set());
const needsPassword = ref(false);
const passwordInput = ref('');
const passwordError = ref('');
const errorMessage = ref('');
const shareData = ref(null);
const previewingDoc = ref(null);
const thumbFailed = reactive({});
const sortBy = ref('newest');
const syncedExifFolders = new Set();
const isSyncingExif = ref(false);

const displayedDocuments = computed(() => {
  const raw = Array.isArray(shareData.value?.documents) ? [...shareData.value.documents] : [];
  if (sortBy.value === 'name_asc') {
    raw.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ro', { numeric: true }));
  } else if (sortBy.value === 'captured_asc' || sortBy.value === 'captured_desc') {
    const dir = sortBy.value === 'captured_asc' ? 1 : -1;
    raw.sort((a, b) => {
      const ta = new Date(a.captured_at || a.created_at || 0).getTime();
      const tb = new Date(b.captured_at || b.created_at || 0).getTime();
      if (ta !== tb) return (ta - tb) * dir;
      return (a.name || '').localeCompare(b.name || '', 'ro', { numeric: true }) * dir;
    });
  } else {
    raw.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  }
  return raw;
});

async function maybeSyncPublicExif() {
  if (sortBy.value !== 'captured_asc' && sortBy.value !== 'captured_desc') return;
  if (shareData.value?.type !== 'folder' || isSyncingExif.value) return;
  const folderId = Number(currentFolderId.value || shareData.value?.currentFolder?.id || shareData.value?.folder?.id || 0);
  if (!folderId || syncedExifFolders.has(folderId)) return;
  const docs = shareData.value?.documents || [];
  if (!docs.some((d) => !d.captured_at)) {
    syncedExifFolders.add(folderId);
    return;
  }

  syncedExifFolders.add(folderId);
  isSyncingExif.value = true;
  try {
    const res = await api.post(`/archive/public/share/${route.params.token}/sync-exif`, {
      password: passwordInput.value || undefined,
      folderId: currentFolderId.value || undefined,
    });
    const capturedMap = res.data?.capturedMap || {};
    if (Object.keys(capturedMap).length > 0 && Array.isArray(shareData.value?.documents)) {
      shareData.value = {
        ...shareData.value,
        documents: shareData.value.documents.map((d) =>
          capturedMap[d.id] ? { ...d, captured_at: capturedMap[d.id] } : d
        ),
      };
      showToast(`S-a citit data realizării pentru ${res.data.updated} fișiere.`, 'success');
    }
  } catch (err) {
    console.warn('Nu s-au putut sincroniza datele EXIF:', err);
  } finally {
    isSyncingExif.value = false;
  }
}

watch([sortBy, currentFolderId], () => {
  maybeSyncPublicExif();
});

const subfoldersCount = computed(() => shareData.value?.subfolders?.length || 0);
const documentsCount = computed(() => shareData.value?.documents?.length || 0);
const canDownloadFolder = computed(
  () =>
    shareData.value?.type === 'folder' &&
    Boolean(shareData.value?.share?.allowDownload) &&
    (shareData.value?.documents?.length || 0) > 0
);
const selectedCount = computed(() => selectedDocIds.value.size);
const allDocsSelected = computed(
  () => canDownloadFolder.value && selectedCount.value === shareData.value.documents.length
);

const shareTitle = computed(() => {
  if (!shareData.value) return '';
  if (shareData.value.currentFolder && Number(shareData.value.currentFolder.id) !== Number(shareData.value.folder?.id)) {
    return shareData.value.currentFolder.name || 'Subfolder Partajat';
  }
  if (shareData.value.share?.label) return shareData.value.share.label;
  if (shareData.value.type === 'folder') return shareData.value.folder?.name || 'Folder Partajat';
  return shareData.value.document?.name || 'Document Partajat';
});

async function loadShare(targetFolderId = currentFolderId.value, isSubNav = false) {
  if (isSubNav) {
    isNavigating.value = true;
  } else {
    isLoading.value = true;
  }
  passwordError.value = '';
  errorMessage.value = '';
  try {
    const res = await api.post(`/archive/public/share/${route.params.token}`, {
      password: passwordInput.value || undefined,
      folderId: targetFolderId || undefined,
    });
    needsPassword.value = false;
    shareData.value = res.data;
    currentFolderId.value = targetFolderId;
    selectedDocIds.value = new Set();
    if (isSubNav) {
      previewingDoc.value = null;
    }
  } catch (err) {
    const code = err.response?.data?.code;
    if (code === 'SHARE_PASSWORD_REQUIRED') {
      needsPassword.value = true;
    } else if (code === 'SHARE_PASSWORD_INVALID') {
      needsPassword.value = true;
      passwordError.value = err.response?.data?.error || 'Parolă incorectă.';
    } else {
      needsPassword.value = false;
      errorMessage.value = err.response?.data?.error || 'Link-ul de partajare nu este valid sau a expirat.';
    }
  } finally {
    isLoading.value = false;
    isNavigating.value = false;
  }
}

function openFolder(folderId) {
  loadShare(folderId, true);
}

function goParentFolder() {
  const crumbs = shareData.value?.breadcrumbs || [];
  if (crumbs.length <= 2) {
    openFolder(null);
  } else {
    openFolder(crumbs[crumbs.length - 2].id);
  }
}

function downloadPublicDoc(doc) {
  if (!doc?.downloadUrl) return;
  triggerUrlDownload(buildApiUrl(doc.downloadUrl), doc.original_name || doc.name);
}

function toggleDocSelection(docId) {
  const next = new Set(selectedDocIds.value);
  if (next.has(docId)) {
    next.delete(docId);
  } else {
    next.add(docId);
  }
  selectedDocIds.value = next;
}

function toggleSelectAll() {
  if (!canDownloadFolder.value) return;
  if (allDocsSelected.value) {
    selectedDocIds.value = new Set();
  } else {
    selectedDocIds.value = new Set(shareData.value.documents.map((d) => d.id));
  }
}

function clearSelection() {
  selectedDocIds.value = new Set();
}

function handleCardClick(doc) {
  if (canDownloadFolder.value && selectedCount.value > 0) {
    toggleDocSelection(doc.id);
    return;
  }
  previewingDoc.value = doc;
}

async function downloadZip({ documentIds = [], zipName }) {
  if (isPreparingZip.value) return;
  isPreparingZip.value = true;
  try {
    const res = await api.post(`/archive/public/share/${route.params.token}/zip-ticket`, {
      password: passwordInput.value || undefined,
      folderId: currentFolderId.value || undefined,
      documentIds,
      zipName,
    });
    triggerUrlDownload(buildApiUrl(res.data.url), res.data.zipName || 'osace-share.zip');
    const sizeInfo = res.data?.totalBytes ? ` • ${formatBytes(res.data.totalBytes)}` : '';
    showToast(`Se descarcă arhiva ZIP (${res.data.count} fișiere${sizeInfo})...`, 'success');
  } catch (err) {
    showToast(err.response?.data?.error || 'Nu s-a putut pregăti arhiva ZIP.', 'error');
  } finally {
    isPreparingZip.value = false;
  }
}

function downloadSelectedDocs() {
  if (selectedCount.value === 0) return;
  if (selectedCount.value === 1) {
    const [onlyId] = Array.from(selectedDocIds.value);
    const doc = shareData.value?.documents?.find((d) => d.id === onlyId);
    if (doc) downloadPublicDoc(doc);
    return;
  }
  downloadZip({
    documentIds: Array.from(selectedDocIds.value),
    zipName: `${shareTitle.value}-selectie`,
  });
}

function downloadCurrentFolderDocs() {
  if (!canDownloadFolder.value) return;
  if (shareData.value.documents.length === 1) {
    downloadPublicDoc(shareData.value.documents[0]);
    return;
  }
  downloadZip({
    documentIds: [],
    zipName: shareTitle.value,
  });
}

onMounted(() => loadShare(null, false));
</script>

<style scoped>
.public-share-page {
  min-height: 100vh;
  background: var(--bg-app);
  color: var(--text-primary);
  display: flex;
  flex-direction: column;
}

.public-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 24px;
  background: var(--bg-sidebar);
  border-bottom: 1px solid var(--border-default);
}

.brand { display: flex; align-items: center; gap: 10px; }
.brand-mark {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-xs);
  background: var(--primary);
  color: #fff;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
}
.brand-name { display: block; font-size: 0.9rem; font-weight: 700; }
.brand-sub { display: block; font-size: 0.68rem; color: var(--text-muted); }

.public-main {
  flex: 1;
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: 28px 20px;
}

.center-card {
  max-width: 440px;
  margin: 48px auto;
  padding: 28px;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: center;
}

.center-card p { font-size: 0.84rem; color: var(--text-muted); }
.password-form { display: flex; flex-direction: column; gap: 10px; width: 100%; margin-top: 6px; }
.error-inline { color: #fb7185; font-size: 0.78rem; }

.share-hero {
  padding: 18px 20px;
  margin-bottom: 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}
.share-hero h2 { font-size: 1.1rem; font-weight: 700; margin-bottom: 4px; }
.hero-meta { font-size: 0.78rem; color: var(--text-muted); }
.hero-download-btn { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; }

.single-doc-card {
  padding: 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.single-doc-info h3 { font-size: 0.95rem; margin-bottom: 4px; }
.single-doc-info span { font-size: 0.78rem; color: var(--text-muted); }
.single-doc-actions { display: flex; gap: 10px; }

.public-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 12px;
}

.public-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  cursor: pointer;
  transition: border-color 0.15s ease, transform 0.15s ease;
}
.public-card:hover { border-color: var(--border-strong); transform: translateY(-1px); }

.public-thumb-box {
  position: relative;
  aspect-ratio: 16 / 10;
  background: #0b0c10;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-bottom: 1px solid var(--border-subtle);
}
.public-card.is-selected {
  border-color: var(--primary);
  box-shadow: 0 0 0 1px var(--primary);
}
.public-select-check {
  position: absolute;
  top: 8px;
  left: 8px;
  width: 24px;
  height: 24px;
  border-radius: 7px;
  border: 1.5px solid rgba(255, 255, 255, 0.75);
  background: rgba(11, 12, 16, 0.62);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 2;
  transition: background 0.15s ease, border-color 0.15s ease;
}
.public-select-check:hover {
  border-color: var(--primary);
}
.public-select-check.checked {
  background: var(--primary);
  border-color: var(--primary);
}
.public-thumb-box img { width: 100%; height: 100%; object-fit: cover; }
.ext-pill { font-family: var(--font-mono); font-size: 0.78rem; font-weight: 700; color: var(--text-muted); }

.public-card-body { padding: 10px 12px; flex: 1; }
.public-doc-name { font-size: 0.82rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.public-doc-meta { font-size: 0.7rem; color: var(--text-muted); margin-top: 3px; }

.public-card-foot {
  display: flex;
  justify-content: space-between;
  padding: 8px 12px;
  border-top: 1px solid var(--border-subtle);
}

.is-navigating {
  opacity: 0.65;
  pointer-events: none;
  transition: opacity 0.15s ease;
}

.public-breadcrumbs {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 14px;
  margin-bottom: 16px;
}

.crumb-back-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.crumb-trail {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}

.crumb-sep {
  color: var(--text-muted);
  flex-shrink: 0;
}

.crumb-pill {
  background: transparent;
  border: none;
  color: var(--text-muted);
  font-size: 0.8rem;
  font-weight: 600;
  padding: 4px 8px;
  border-radius: var(--radius-xs);
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.crumb-pill:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.06);
  color: var(--text-primary);
}

.crumb-pill.active {
  color: var(--text-primary);
  cursor: default;
}

.public-section-label {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted);
  margin-bottom: 10px;
}

.public-folders-section {
  margin-bottom: 22px;
}

.public-folders-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 10px;
}

.public-folder-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  text-align: left;
  cursor: pointer;
  width: 100%;
  transition: border-color 0.15s ease, transform 0.15s ease;
}

.public-folder-card:hover:not(:disabled) {
  border-color: var(--border-strong);
  transform: translateY(-1px);
}

.public-folder-icon {
  width: 38px;
  height: 38px;
  border-radius: var(--radius-xs);
  background: rgba(56, 189, 248, 0.12);
  color: var(--primary);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.public-folder-info {
  flex: 1;
  min-width: 0;
}

.public-folder-name {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.public-folder-meta {
  font-size: 0.7rem;
  color: var(--text-muted);
  margin-top: 2px;
}

.public-folder-arrow {
  color: var(--text-muted);
  flex-shrink: 0;
}

.empty-folder-panel {
  margin: 24px auto;
}

.public-files-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.public-toolbar-left {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.public-toolbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.public-sort-select {
  width: auto;
  min-width: 190px;
  height: 34px;
  padding: 0 10px;
  font-size: 0.78rem;
}

.public-section-label-inline {
  margin-bottom: 0;
}

.select-all-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.public-selection-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.selected-count-pill {
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--primary);
  padding: 4px 10px;
  border-radius: var(--radius-xs);
  background: rgba(56, 189, 248, 0.12);
}

.public-selection-bar .btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.spinner { width: 28px; height: 28px; border: 2px solid rgba(255,255,255,0.1); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.6s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
