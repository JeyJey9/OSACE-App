<template>
  <div class="modal-overlay" @click.self="$emit('close')">
    <div class="modal-dialog panel animate-fade-in">
      <div class="modal-head">
        <div class="modal-title-wrap">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-primary">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
            <polyline points="14 2 14 8 20 8"></polyline>
          </svg>
          <h3>Inspecție &amp; Integritate Document</h3>
        </div>
        <button class="btn btn-ghost btn-sm btn-icon-only" @click="$emit('close')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      <div class="modal-body" v-if="doc">
        <div class="doc-header">
          <div class="doc-title-row">
            <h4>{{ doc.name }}</h4>
            <span class="badge badge-project">v{{ doc.version || 1 }}</span>
          </div>
          <span class="original-filename" v-if="doc.original_name && doc.original_name !== doc.name">
            Fișier sursă: <code>{{ doc.original_name }}</code>
          </span>
        </div>

        <div class="meta-grid">
          <div class="meta-item">
            <span class="meta-key">Tip MIME</span>
            <span class="meta-val">{{ doc.mime_type }}</span>
          </div>

          <div class="meta-item">
            <span class="meta-key">Dimensiune</span>
            <span class="meta-val">{{ formatBytes(doc.size_bytes) }}</span>
          </div>

          <div class="meta-item">
            <span class="meta-key">Departament</span>
            <span class="meta-val">{{ doc.department_id || 'N/A' }}</span>
          </div>

          <div class="meta-item">
            <span class="meta-key">An Academic</span>
            <span class="meta-val">{{ doc.academic_year || 'N/A' }}</span>
          </div>
        </div>

        <div v-if="doc.description" class="note-box">
          <span class="note-label">Descriere / Note</span>
          <p>{{ doc.description }}</p>
        </div>

        <div class="integrity-panel">
          <div class="integrity-row" v-if="isAdmin">
            <span class="int-label">Drive File ID</span>
            <code class="int-code">{{ doc.drive_file_id }}</code>
          </div>
          <div class="integrity-row">
            <div class="checksum-head">
              <span class="int-label">Integritate SHA-256</span>
              <button v-if="doc.checksum_sha256" class="btn btn-ghost btn-sm" @click="copyChecksum">
                <span>{{ copied ? 'Copiat!' : 'Copiază Hash' }}</span>
              </button>
            </div>
            <code class="int-code sha-code">{{ doc.checksum_sha256 || 'Indisponibil' }}</code>
          </div>
        </div>

        <!-- Version History -->
        <div class="versions-panel">
          <div class="versions-head">
            <span class="meta-key">Istoric Versiuni ({{ versions.length }})</span>
            <button
              v-if="canUpload"
              type="button"
              class="btn btn-secondary btn-sm"
              @click="showVersionUpload = !showVersionUpload"
            >
              {{ showVersionUpload ? 'Anulează' : '+ Versiune Nouă' }}
            </button>
          </div>

          <form v-if="showVersionUpload" @submit.prevent="handleVersionUpload" class="version-upload-box">
            <input type="file" ref="versionFileInput" @change="e => versionFile = e.target.files[0]" required class="input-control" />
            <input type="text" v-model="changeSummary" placeholder="Descriere modificări (opțional)" class="input-control" />
            <button type="submit" class="btn btn-primary btn-sm" :disabled="!versionFile || isUploadingVersion">
              {{ isUploadingVersion ? 'Se încarcă...' : 'Încarcă Versiunea' }}
            </button>
          </form>

          <div v-if="loadingVersions" class="ver-empty">Se încarcă istoricul...</div>
          <div v-else-if="versions.length === 0" class="ver-empty">Nicio versiune înregistrată.</div>
          <div v-else class="versions-list">
            <div v-for="v in versions" :key="v.id" class="version-row">
              <span class="badge badge-general">v{{ v.version_number }}</span>
              <span class="ver-summary">{{ v.change_summary || 'Update' }}</span>
              <span class="ver-meta">{{ formatBytes(v.size_bytes) }} • {{ formatDate(v.created_at, false) }}</span>
            </div>
          </div>
        </div>

        <div class="modal-actions">
          <button v-if="canEdit" class="btn btn-secondary" @click="$emit('edit', doc)">
            Editează / Mută
          </button>

          <a
            v-if="isAdmin && doc.drive_web_view_link"
            :href="doc.drive_web_view_link"
            target="_blank"
            rel="noopener noreferrer"
            class="btn btn-secondary"
          >
            <span>Deschide în Drive</span>
          </a>

          <button class="btn btn-primary" @click="handleDownload">
            <span>Descarcă Fișier</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import api from '../services/api';
import { useAuth } from '../stores/auth';
import { showToast } from '../stores/toast';
import { formatBytes, formatDate, downloadDocument, parseBlobError } from '../utils/formatters';

const props = defineProps({
  doc: { type: Object, required: true },
  canUpload: { type: Boolean, default: false },
  canEdit: { type: Boolean, default: false },
});

const emit = defineEmits(['close', 'edit', 'updated']);
const { isAdmin } = useAuth();

const copied = ref(false);
const versions = ref([]);
const loadingVersions = ref(true);
const showVersionUpload = ref(false);
const versionFile = ref(null);
const changeSummary = ref('');
const isUploadingVersion = ref(false);

async function loadVersions() {
  loadingVersions.value = true;
  try {
    const res = await api.get(`/archive/documents/${props.doc.id}/versions`);
    versions.value = Array.isArray(res.data) ? res.data : [];
  } catch {
    versions.value = [];
  } finally {
    loadingVersions.value = false;
  }
}

async function handleVersionUpload() {
  if (!versionFile.value) return;
  isUploadingVersion.value = true;
  try {
    const fd = new FormData();
    fd.append('file', versionFile.value);
    if (changeSummary.value.trim()) fd.append('changeSummary', changeSummary.value.trim());

    const res = await api.post(`/archive/documents/${props.doc.id}/versions`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 0,
    });
    showToast('Versiunea nouă a fost încărcată.', 'success');
    showVersionUpload.value = false;
    versionFile.value = null;
    changeSummary.value = '';
    emit('updated', res.data.document);
    await loadVersions();
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la încărcarea versiunii noi.', 'error');
  } finally {
    isUploadingVersion.value = false;
  }
}

function copyChecksum() {
  if (!props.doc?.checksum_sha256) return;
  navigator.clipboard.writeText(props.doc.checksum_sha256);
  copied.value = true;
  setTimeout(() => { copied.value = false; }, 2000);
}

async function handleDownload() {
  try {
    await downloadDocument(props.doc);
  } catch (err) {
    showToast(await parseBlobError(err, 'Nu s-a putut descărca documentul.'), 'error');
  }
}

onMounted(loadVersions);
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
  max-width: 560px;
  max-height: 90vh;
  overflow-y: auto;
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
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

.modal-title-wrap h3 { font-size: 0.95rem; font-weight: 600; }
.text-primary { color: var(--primary); }

.modal-body {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.doc-header {
  padding: 10px 12px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.doc-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.doc-header h4 {
  font-size: 0.95rem;
  font-weight: 600;
  word-break: break-all;
}

.original-filename { font-size: 0.75rem; color: var(--text-muted); }

.meta-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.meta-item {
  padding: 8px 10px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-xs);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.meta-key {
  font-size: 0.65rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-muted);
}

.meta-val { font-size: 0.8125rem; font-weight: 500; word-break: break-word; }

.note-box {
  padding: 10px 12px;
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-xs);
  font-size: 0.8125rem;
  color: var(--text-secondary);
}

.note-label {
  display: block;
  font-size: 0.65rem;
  font-weight: 600;
  text-transform: uppercase;
  color: var(--text-muted);
  margin-bottom: 2px;
}

.integrity-panel {
  padding: 10px 12px;
  background: rgba(59, 130, 246, 0.04);
  border: 1px solid var(--primary-border);
  border-radius: var(--radius-xs);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.integrity-row { display: flex; flex-direction: column; gap: 2px; }
.int-label { font-size: 0.65rem; font-weight: 600; text-transform: uppercase; color: var(--primary); }
.checksum-head { display: flex; justify-content: space-between; align-items: center; }
.int-code { font-size: 0.75rem; color: var(--text-secondary); font-family: var(--font-mono); word-break: break-all; }
.sha-code { color: #93c5fd; }

.versions-panel {
  padding: 10px 12px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-xs);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.versions-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.version-upload-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-xs);
}

.versions-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 140px;
  overflow-y: auto;
}

.version-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.75rem;
}

.ver-summary { flex: 1; color: var(--text-primary); }
.ver-meta { color: var(--text-muted); font-family: var(--font-mono); font-size: 0.6875rem; }
.ver-empty { font-size: 0.75rem; color: var(--text-muted); }

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}
</style>
