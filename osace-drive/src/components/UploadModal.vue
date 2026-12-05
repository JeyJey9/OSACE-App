<template>
  <div class="modal-overlay" @click.self="!isUploading && $emit('close')">
    <div class="modal-dialog panel animate-fade-in upload-dialog">
      <div class="modal-head">
        <div class="modal-title-wrap">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-primary">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
            <polyline points="17 8 12 3 7 8"></polyline>
            <line x1="12" y1="3" x2="12" y2="15"></line>
          </svg>
          <h3>Încărcare Documente în Arhivă</h3>
        </div>
        <button class="btn btn-ghost btn-sm btn-icon-only" @click="$emit('close')" :disabled="isUploading">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      <form @submit.prevent="handleBatchUpload" class="modal-body">
        <div
          class="dropzone-area"
          :class="{ 'is-dragging': isDragging }"
          @dragover.prevent="isDragging = true"
          @dragleave.prevent="isDragging = false"
          @drop.prevent="handleDrop"
          @click="$refs.fileInput.click()"
        >
          <input
            type="file"
            ref="fileInput"
            multiple
            class="hidden-file-input"
            @change="handleFileSelect"
          />
          <input
            type="file"
            ref="folderInput"
            webkitdirectory
            directory
            multiple
            class="hidden-file-input"
            @change="handleFolderSelect"
          />

          <svg class="dropzone-svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"></path>
            <path d="M12 12v9"></path>
            <path d="m16 16-4-4-4 4"></path>
          </svg>
          <p class="dropzone-prompt">
            Trage fișiere sau foldere aici,
            <span class="highlight">alege fișiere</span>
            sau
            <button type="button" class="link-btn" @click.stop="$refs.folderInput.click()" :disabled="isUploading">
              alege un folder întreg
            </button>
          </p>
          <span class="dropzone-hint">PDF, Word, Excel, PowerPoint, ZIP, Imagini, Video (MP4/MOV/MKV), Audio, RAW/Design (PSD/AI/DNG)</span>
          <span class="upload-limit-badge" :class="{ 'is-large': uploadLimits.canUploadLarge }">
            <template v-if="uploadLimits.canUploadLarge">
              Upload Media Activ — până la {{ formatLimit(uploadLimits.maxBytes) }} / fișier (direct cu reluare)
            </template>
            <template v-else>
              Limită maximă: {{ formatLimit(uploadLimits.maxBytes) }} / fișier
            </template>
          </span>
        </div>

        <div v-if="fileQueue.length > 0" class="file-queue-box">
          <div class="queue-head">
            <span class="queue-label">
              Fișiere selectate ({{ fileQueue.length }})
              <template v-if="subfoldersCount > 0"> • {{ subfoldersCount }} subfoldere</template>
            </span>
            <button type="button" class="btn btn-ghost btn-sm text-danger" @click="clearQueue" :disabled="isUploading">
              Golește lista
            </button>
          </div>

          <div class="queue-list">
            <div v-for="(item, idx) in fileQueue" :key="idx" class="queue-item">
              <div class="queue-item-info">
                <span class="queue-filename" :title="displayQueuePath(item)">{{ displayQueuePath(item) }}</span>
                <span class="queue-filesize">{{ formatBytes(item.file.size) }}</span>
                <span v-if="item.duplicate" class="dup-badge" :title="duplicateTitle(item.duplicate)">
                  Există (v{{ item.duplicate.version }})
                </span>
              </div>

              <div class="queue-item-status">
                <select
                  v-if="item.duplicate && item.status === 'pending'"
                  v-model="item.duplicateAction"
                  class="dup-select"
                  :disabled="isUploading"
                  @click.stop
                >
                  <option value="keep_both">Păstrează ambele</option>
                  <option v-if="!item.isDirect" value="version">Versiune nouă</option>
                  <option value="skip">Sari peste</option>
                </select>

                <span v-if="item.status === 'pending'" class="status-pill status-pending">Așteptare</span>
                <span v-else-if="item.status === 'uploading'" class="status-pill status-uploading">
                  {{ item.progress || 0 }}%<template v-if="item.isDirect"> • Direct</template>
                </span>
                <span v-else-if="item.status === 'done'" class="status-pill status-done">✓ Finalizat</span>
                <span v-else-if="item.status === 'skipped'" class="status-pill status-pending">Sărit</span>
                <span v-else-if="item.status === 'cancelled'" class="status-pill status-cancelled">Oprit</span>
                <span v-else-if="item.status === 'error'" class="status-pill status-error" :title="item.error">✕ Eroare</span>

                <button
                  v-if="item.status === 'pending' || item.status === 'cancelled'"
                  type="button"
                  class="btn btn-ghost btn-sm btn-icon-only remove-btn"
                  @click="removeFile(idx)"
                  :disabled="isUploading"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="form-grid">
          <div class="form-field">
            <label>Departament</label>
            <select v-model="department" class="input-control" :disabled="isUploading">
              <option value="">(Moștenit din folder)</option>
              <option value="Board">Board / Conducere</option>
              <option value="IT">IT</option>
              <option value="HR">HR</option>
              <option value="PR">PR</option>
              <option value="FR">FR</option>
              <option value="Logistica">Logistică</option>
            </select>
          </div>

          <div class="form-field">
            <label>An Academic</label>
            <input
              type="text"
              v-model="academicYear"
              placeholder="Ex: 2026-2027"
              class="input-control"
              :disabled="isUploading"
            />
          </div>
        </div>

        <div class="form-field">
          <label>Tag-uri comune de căutare</label>
          <input
            type="text"
            v-model="tags"
            placeholder="statut, regulament, raport"
            class="input-control"
            :disabled="isUploading"
          />
        </div>

        <div v-if="isUploading" class="upload-meter">
          <div class="upload-meter-bar" :style="{ width: overallProgress + '%' }"></div>
          <span class="upload-meter-text">
            Se transmite către Google Drive... {{ currentFileIndex }} / {{ fileQueue.length }} ({{ overallProgress }}%<template v-if="activeTransferLabel"> • {{ activeTransferLabel }}</template>)
          </span>
        </div>

        <div class="modal-actions">
          <button
            v-if="isUploading"
            type="button"
            class="btn btn-danger"
            @click="cancelActiveUpload"
          >
            Oprește Upload-ul
          </button>
          <button v-else type="button" class="btn btn-secondary" @click="$emit('close')">
            Anulează
          </button>

          <button type="submit" class="btn btn-primary" :disabled="pendingCount === 0 || isUploading">
            <span v-if="isUploading">Se încarcă ({{ currentFileIndex }}/{{ fileQueue.length }})...</span>
            <span v-else>Încarcă {{ pendingCount }} {{ pendingCount === 1 ? 'fișier' : 'fișiere' }}</span>
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import api from '../services/api';
import { useAuth } from '../stores/auth';
import { formatBytes, formatDate, getCurrentAcademicYear, readDroppedFilesWithPaths } from '../utils/formatters';
import { showToast } from '../stores/toast';

const DIRECT_UPLOAD_THRESHOLD = 20 * 1024 * 1024;
const DEFAULT_CHUNK_SIZE = 16 * 1024 * 1024;
const MAX_CHUNK_RETRIES = 3;

const props = defineProps({
  folderId: {
    type: Number,
    default: null,
  },
  initialFiles: {
    type: Array,
    default: () => [],
  },
});

const emit = defineEmits(['close', 'uploaded']);

const { uploadLimits } = useAuth();
const fileQueue = ref([]);
const department = ref('');
const academicYear = ref(getCurrentAcademicYear());
const tags = ref('');
const isDragging = ref(false);
const isUploading = ref(false);
const currentFileIndex = ref(0);
const overallProgress = ref(0);
const activeTransferLabel = ref('');

let activeXhr = null;
let activeAbortController = null;
let activeDirectSessionUrl = null;
let cancelRequested = false;

const subfoldersCount = computed(() => {
  const dirs = new Set(fileQueue.value.map((i) => i.relativePath).filter(Boolean));
  return dirs.size;
});

const pendingCount = computed(() =>
  fileQueue.value.filter((i) => i.status === 'pending' && i.duplicateAction !== 'skip').length
);

function formatLimit(bytes) {
  return formatBytes(bytes || 150 * 1024 * 1024);
}

function displayQueuePath(item) {
  return item.relativePath ? `${item.relativePath}/${item.file.name}` : item.file.name;
}

function duplicateTitle(dup) {
  return `Există deja „${dup.name}” (v${dup.version}, ${formatBytes(dup.size_bytes)}, urcat ${formatDate(dup.created_at, false)})`;
}

function extractRelativeDir(file) {
  if (file._relativePath) return String(file._relativePath).replace(/^\/+|\/+$/g, '');
  if (file.webkitRelativePath && file.webkitRelativePath.includes('/')) {
    const parts = file.webkitRelativePath.split('/');
    parts.pop();
    return parts.join('/');
  }
  return '';
}

function handleFileSelect(e) {
  if (e.target.files && e.target.files.length > 0) {
    addFiles(Array.from(e.target.files));
    e.target.value = '';
  }
}

function handleFolderSelect(e) {
  if (e.target.files && e.target.files.length > 0) {
    addFiles(Array.from(e.target.files));
    e.target.value = '';
  }
}

async function handleDrop(e) {
  isDragging.value = false;
  const dropped = await readDroppedFilesWithPaths(e.dataTransfer);
  if (dropped.length > 0) {
    await addFiles(dropped);
  }
}

async function addFiles(files) {
  const maxBytes = uploadLimits.value?.maxBytes || 150 * 1024 * 1024;
  const addedItems = [];

  files.forEach((file) => {
    if (file.size > maxBytes) {
      showToast(`${file.name} (${formatBytes(file.size)}) depășește limita permisă de ${formatLimit(maxBytes)}.`, 'error');
      return;
    }
    const relPath = extractRelativeDir(file);
    const alreadyInQueue = fileQueue.value.some(
      (item) => item.file.name === file.name && item.file.size === file.size && item.relativePath === relPath
    );
    if (!alreadyInQueue) {
      const entry = {
        file,
        relativePath: relPath,
        status: 'pending',
        progress: 0,
        uploadedBytes: 0,
        isDirect: file.size > DIRECT_UPLOAD_THRESHOLD,
        duplicate: null,
        duplicateAction: 'keep_both',
        error: null,
      };
      fileQueue.value.push(entry);
      if (!relPath) {
        addedItems.push(entry);
      }
    }
  });

  if (addedItems.length > 0) {
    try {
      const checkRes = await api.post('/archive/documents/check-duplicates', {
        folderId: props.folderId || null,
        items: addedItems.map((i) => ({ fileName: i.file.name, size: i.file.size })),
      });
      const dupMap = checkRes.data?.duplicates || {};
      addedItems.forEach((entry) => {
        const match = dupMap[entry.file.name];
        if (match) {
          entry.duplicate = match;
          entry.duplicateAction = !entry.isDirect ? 'version' : 'keep_both';
        }
      });
    } catch (_) {}
  }
}

function removeFile(idx) {
  fileQueue.value.splice(idx, 1);
}

function clearQueue() {
  fileQueue.value = [];
}

function cancelActiveUpload() {
  cancelRequested = true;
  if (activeXhr) {
    activeXhr.__userCancelled = true;
    activeXhr.abort();
    activeXhr = null;
  }
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  if (activeDirectSessionUrl) {
    fetch(activeDirectSessionUrl, { method: 'DELETE' }).catch(() => {});
    activeDirectSessionUrl = null;
  }
  showToast('Upload-ul a fost oprit.', 'info');
}

function updateQueueProgress(activeIdx, loadedBytes) {
  const item = fileQueue.value[activeIdx];
  if (item && item.file.size > 0) {
    const clamped = Math.min(loadedBytes, item.file.size);
    item.uploadedBytes = clamped;
    item.progress = Math.min(100, Math.round((clamped * 100) / item.file.size));
    activeTransferLabel.value = `${formatBytes(clamped)} / ${formatBytes(item.file.size)}`;
  }
  const activeQueue = fileQueue.value.filter((q) => q.duplicateAction !== 'skip' && q.status !== 'skipped');
  const totalQueueBytes = activeQueue.reduce((sum, q) => sum + (q.file?.size || 0), 0);
  if (totalQueueBytes > 0) {
    const doneQueueBytes = activeQueue.reduce((sum, q) => {
      if (q.status === 'done') return sum + q.file.size;
      if (q.status === 'uploading') return sum + (q.uploadedBytes || 0);
      return sum;
    }, 0);
    overallProgress.value = Math.min(100, Math.round((doneQueueBytes * 100) / totalQueueBytes));
  }
}

function parseRangeNextOffset(rangeHeader, fallbackOffset) {
  if (!rangeHeader) return fallbackOffset;
  const match = /bytes=\d+-(\d+)/i.exec(rangeHeader);
  return match ? Number(match[1]) + 1 : fallbackOffset;
}

function sendChunkXhr({ uploadUrl, chunk, startByte, endByteInclusive, totalBytes, contentType, onProgress }) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    activeXhr = xhr;
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Range', `bytes ${startByte}-${endByteInclusive}/${totalBytes}`);
    if (contentType) {
      xhr.setRequestHeader('Content-Type', contentType);
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && typeof onProgress === 'function') {
        onProgress(ev.loaded);
      }
    };

    xhr.onload = () => {
      if (activeXhr === xhr) activeXhr = null;
      if (xhr.status === 308) {
        const nextOffset = parseRangeNextOffset(xhr.getResponseHeader('Range'), endByteInclusive + 1);
        resolve({ done: false, nextOffset });
        return;
      }
      if (xhr.status === 200 || xhr.status === 201) {
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          resolve({ done: true, driveFile: parsed });
        } catch {
          reject(Object.assign(new Error('Răspuns invalid de la Google Drive.'), { isRetryable: false }));
        }
        return;
      }
      const isRetryable = xhr.status >= 500 || xhr.status === 429;
      reject(Object.assign(new Error(`Google Drive a răspuns cu HTTP ${xhr.status}`), { isRetryable, status: xhr.status }));
    };

    xhr.onabort = () => {
      if (activeXhr === xhr) activeXhr = null;
      reject(Object.assign(new Error('Upload oprit de utilizator.'), { isRetryable: false, isCancelled: true }));
    };

    xhr.onerror = () => {
      if (activeXhr === xhr) activeXhr = null;
      if (cancelRequested || xhr.__userCancelled) {
        reject(Object.assign(new Error('Upload oprit de utilizator.'), { isRetryable: false, isCancelled: true }));
        return;
      }
      reject(Object.assign(new Error('Eroare de rețea în timpul transmiterii către Google Drive.'), { isRetryable: true }));
    };

    xhr.ontimeout = () => {
      if (activeXhr === xhr) activeXhr = null;
      reject(Object.assign(new Error('Timeout la transmiterea bucății către Google Drive.'), { isRetryable: true }));
    };

    xhr.send(chunk);
  });
}

function queryUploadedOffset(uploadUrl, totalBytes, currentOffset) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Range', `bytes */${totalBytes}`);
    xhr.onload = () => {
      if (xhr.status === 308) {
        resolve({ done: false, nextOffset: parseRangeNextOffset(xhr.getResponseHeader('Range'), currentOffset) });
      } else if (xhr.status === 200 || xhr.status === 201) {
        try {
          resolve({ done: true, driveFile: JSON.parse(xhr.responseText || '{}') });
        } catch {
          reject(new Error('Răspuns invalid la reluarea uploadului.'));
        }
      } else {
        reject(new Error(`Sesiunea de upload a expirat (HTTP ${xhr.status}).`));
      }
    };
    xhr.onerror = () => reject(new Error('Nu s-a putut verifica progresul pe Google Drive.'));
    xhr.send();
  });
}

async function uploadFileDirect(item, idx, targetFolderId) {
  const mimeType = item.file.type || 'application/octet-stream';
  const initRes = await api.post('/archive/documents/direct-init', {
    fileName: item.file.name,
    mimeType,
    size: item.file.size,
    folderId: targetFolderId || null,
  });

  const { uploadUrl, chunkSizeBytes } = initRes.data;
  activeDirectSessionUrl = uploadUrl;
  const chunkSize = chunkSizeBytes || DEFAULT_CHUNK_SIZE;
  const totalBytes = item.file.size;

  let offset = 0;
  let driveFile = null;

  try {
    while (offset < totalBytes && !driveFile) {
      if (cancelRequested) {
        throw Object.assign(new Error('Upload oprit de utilizator.'), { isCancelled: true });
      }

      const end = Math.min(offset + chunkSize, totalBytes);
      const chunk = item.file.slice(offset, end);

      let attempt = 0;
      let chunkFinished = false;
      while (!chunkFinished) {
        if (cancelRequested) {
          throw Object.assign(new Error('Upload oprit de utilizator.'), { isCancelled: true });
        }
        try {
          const res = await sendChunkXhr({
            uploadUrl,
            chunk,
            startByte: offset,
            endByteInclusive: end - 1,
            totalBytes,
            contentType: mimeType,
            onProgress: (chunkLoaded) => updateQueueProgress(idx, offset + chunkLoaded),
          });
          chunkFinished = true;
          if (res.done) {
            driveFile = res.driveFile;
            updateQueueProgress(idx, totalBytes);
          } else {
            offset = res.nextOffset;
            updateQueueProgress(idx, offset);
          }
        } catch (err) {
          if (err.isCancelled || cancelRequested) throw err;
          attempt += 1;
          if (!err.isRetryable || attempt >= MAX_CHUNK_RETRIES) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, 1000 * attempt));
          if (cancelRequested) {
            throw Object.assign(new Error('Upload oprit de utilizator.'), { isCancelled: true });
          }
          try {
            const probe = await queryUploadedOffset(uploadUrl, totalBytes, offset);
            if (probe.done) {
              driveFile = probe.driveFile;
              chunkFinished = true;
              updateQueueProgress(idx, totalBytes);
            } else {
              offset = probe.nextOffset;
              updateQueueProgress(idx, offset);
              break;
            }
          } catch (probeErr) {
            if (attempt >= MAX_CHUNK_RETRIES) throw probeErr;
          }
        }
      }
    }
  } finally {
    activeDirectSessionUrl = null;
  }

  const finalizeRes = await api.post('/archive/documents/direct-finalize', {
    driveFileId: driveFile.id,
    folderId: targetFolderId || null,
    name: item.file.name,
    originalName: item.file.name,
    departmentId: department.value || null,
    academicYear: academicYear.value.trim() || null,
    tags: tags.value.trim() || null,
  });

  return finalizeRes.data.document;
}

async function uploadFileStandard(item, idx, targetFolderId) {
  const controller = new AbortController();
  activeAbortController = controller;

  try {
    if (item.duplicate && item.duplicateAction === 'version' && item.duplicate.id) {
      const formData = new FormData();
      formData.append('file', item.file);
      formData.append('changeSummary', 'Actualizat prin înlocuire la upload');
      const res = await api.post(`/archive/documents/${item.duplicate.id}/versions`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        signal: controller.signal,
        timeout: 0,
        onUploadProgress: (progressEvent) => {
          if (progressEvent.loaded) updateQueueProgress(idx, progressEvent.loaded);
        },
      });
      return { ...res.data.document, _isVersionUpdate: true };
    }

    const formData = new FormData();
    formData.append('file', item.file);
    if (targetFolderId) formData.append('folderId', targetFolderId);
    if (department.value) formData.append('departmentId', department.value);
    if (academicYear.value.trim()) formData.append('academicYear', academicYear.value.trim());
    if (tags.value.trim()) formData.append('tags', tags.value.trim());

    const res = await api.post('/archive/documents/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      signal: controller.signal,
      timeout: 0,
      onUploadProgress: (progressEvent) => {
        if (progressEvent.loaded) {
          updateQueueProgress(idx, progressEvent.loaded);
        }
      },
    });
    return res.data.document;
  } finally {
    if (activeAbortController === controller) activeAbortController = null;
  }
}

async function resolveFolderForQueueItem(item, folderCache) {
  if (!item.relativePath) return props.folderId || null;
  if (folderCache.has(item.relativePath)) return folderCache.get(item.relativePath);

  const res = await api.post('/archive/folders/ensure-path', {
    parentId: props.folderId || null,
    relativePath: item.relativePath,
  });
  const folderId = res.data?.folder?.id || props.folderId || null;
  folderCache.set(item.relativePath, folderId);
  return folderId;
}

async function handleBatchUpload() {
  if (fileQueue.value.length === 0) return;

  isUploading.value = true;
  cancelRequested = false;
  currentFileIndex.value = 0;
  overallProgress.value = 0;
  activeTransferLabel.value = '';

  const folderCache = new Map();
  let uploadedCount = 0;

  for (let i = 0; i < fileQueue.value.length; i++) {
    const item = fileQueue.value[i];
    if (item.status === 'done') {
      uploadedCount += 1;
      continue;
    }
    if (item.duplicateAction === 'skip') {
      item.status = 'skipped';
      continue;
    }
    if (cancelRequested) {
      break;
    }

    currentFileIndex.value = i + 1;
    item.status = 'uploading';
    item.progress = 0;
    item.uploadedBytes = 0;
    item.error = null;

    try {
      const targetFolderId = await resolveFolderForQueueItem(item, folderCache);
      const doc = item.isDirect
        ? await uploadFileDirect(item, i, targetFolderId)
        : await uploadFileStandard(item, i, targetFolderId);

      item.status = 'done';
      item.progress = 100;
      item.uploadedBytes = item.file.size;
      uploadedCount += 1;
      emit('uploaded', { doc, inSubfolder: Boolean(item.relativePath) });
    } catch (err) {
      const isCancelled = err?.isCancelled || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED' || cancelRequested;
      if (isCancelled) {
        item.status = 'cancelled';
        item.error = 'Oprit de utilizator';
        break;
      }
      console.error('Upload error for', item.file.name, err);
      item.status = 'error';
      if (err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
        item.error = 'Timpul de încărcare a expirat';
      } else {
        item.error = err.response?.data?.error || err.message || 'Eroare la upload';
      }
      showToast(`${item.file.name}: ${item.error}`, 'error');
    }

    updateQueueProgress(i, item.status === 'done' ? item.file.size : item.uploadedBytes);
  }

  isUploading.value = false;
  cancelRequested = false;
  activeTransferLabel.value = '';

  if (fileQueue.value.every((item) => item.status === 'done' || item.status === 'skipped')) {
    if (uploadedCount > 0) {
      showToast(`${uploadedCount} ${uploadedCount === 1 ? 'document încărcat' : 'documente încărcate'}.`, 'success');
    }
    emit('close');
  }
}

onMounted(() => {
  if (Array.isArray(props.initialFiles) && props.initialFiles.length > 0) {
    addFiles(props.initialFiles);
  }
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

.upload-dialog {
  width: 100%;
  max-width: 580px;
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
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

.text-primary {
  color: var(--primary);
}

.modal-body {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.dropzone-area {
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-sm);
  padding: 20px;
  text-align: center;
  cursor: pointer;
  background: rgba(255, 255, 255, 0.01);
  transition: all 0.15s ease;
}

.dropzone-area:hover,
.dropzone-area.is-dragging {
  border-color: var(--primary);
  background: var(--primary-subtle);
}

.hidden-file-input {
  display: none;
}

.dropzone-svg {
  color: var(--text-muted);
  margin-bottom: 6px;
}

.dropzone-prompt {
  font-size: 0.8125rem;
  color: var(--text-primary);
  font-weight: 500;
}

.highlight,
.link-btn {
  color: var(--primary);
  text-decoration: underline;
  background: none;
  border: none;
  padding: 0;
  font: inherit;
  cursor: pointer;
}

.dropzone-hint {
  display: block;
  font-size: 0.6875rem;
  color: var(--text-muted);
  margin-top: 3px;
}

.upload-limit-badge {
  display: inline-block;
  margin-top: 8px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 0.6875rem;
  font-weight: 600;
  color: var(--text-secondary);
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid var(--border-subtle);
}

.upload-limit-badge.is-large {
  color: #34d399;
  background: rgba(16, 185, 129, 0.1);
  border-color: rgba(16, 185, 129, 0.3);
}

.file-queue-box {
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.queue-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.queue-label {
  font-size: 0.6875rem;
  font-weight: 700;
  text-transform: uppercase;
  color: var(--text-muted);
}

.queue-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 185px;
  overflow-y: auto;
}

.queue-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-xs);
}

.queue-item-info {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.queue-filename {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.queue-filesize {
  font-size: 0.6875rem;
  color: var(--text-muted);
  font-family: var(--font-mono);
  flex-shrink: 0;
}

.dup-badge {
  font-size: 0.625rem;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 3px;
  background: rgba(245, 158, 11, 0.14);
  color: #fbbf24;
  border: 1px solid rgba(245, 158, 11, 0.3);
  flex-shrink: 0;
}

.dup-select {
  font-size: 0.6875rem;
  background: var(--bg-surface-elevated);
  color: var(--text-primary);
  border: 1px solid var(--border-default);
  border-radius: 4px;
  padding: 2px 6px;
}

.queue-item-status {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.status-pill {
  font-size: 0.625rem;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 3px;
}

.status-pending { background: rgba(255, 255, 255, 0.05); color: var(--text-muted); }
.status-uploading { background: var(--primary-subtle); color: var(--primary); }
.status-done { background: rgba(16, 185, 129, 0.1); color: #34d399; }
.status-cancelled { background: rgba(245, 158, 11, 0.12); color: #fbbf24; }
.status-error { background: rgba(244, 63, 94, 0.1); color: #fb7185; }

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

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.upload-meter {
  position: relative;
  height: 24px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: var(--radius-xs);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}

.upload-meter-bar {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  background: var(--primary);
  transition: width 0.2s ease;
}

.upload-meter-text {
  position: relative;
  z-index: 2;
  font-size: 0.6875rem;
  font-weight: 700;
  color: #ffffff;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}
</style>
