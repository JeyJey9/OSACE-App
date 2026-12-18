<template>
  <div class="dropzone-page">
    <header class="dz-header">
      <div class="brand">
        <div class="brand-badge">O.S.A.C.E.</div>
        <div>
          <h1>OSACE Drive — Dropzone</h1>
          <span>Încărcare securizată fără cont</span>
        </div>
      </div>
      <div class="secure-pill">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
          <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
        </svg>
        <span>Doar încărcare (Privat)</span>
      </div>
    </header>

    <main class="dz-main">
      <!-- Loading -->
      <div v-if="isLoading" class="center-card panel">
        <div class="spinner"></div>
        <p>Se verifică link-ul de încărcare...</p>
      </div>

      <!-- Password Gate -->
      <div v-else-if="needsPassword" class="center-card panel">
        <div class="lock-icon">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
          </svg>
        </div>
        <h2>Dropzone protejat cu parolă</h2>
        <p class="sub-text">Introdu parola primită de la echipa O.S.A.C.E. pentru a putea încărca fișiere.</p>
        <form @submit.prevent="unlockDropzone" class="pass-form">
          <input
            type="password"
            v-model="password"
            placeholder="Introdu parola..."
            class="input-control"
            autofocus
            required
          />
          <p v-if="errorMsg" class="error-text">{{ errorMsg }}</p>
          <button type="submit" class="btn btn-primary" :disabled="!password.trim() || isUnlocking">
            {{ isUnlocking ? 'Se verifică...' : 'Continuă' }}
          </button>
        </form>
      </div>

      <!-- Fatal Error / Expired / Limit Reached -->
      <div v-else-if="errorMsg && !dropzone" class="center-card panel">
        <div class="error-icon">!</div>
        <h2>Link indisponibil</h2>
        <p class="sub-text">{{ errorMsg }}</p>
      </div>

      <!-- Active Dropzone Upload Experience -->
      <div v-else-if="dropzone" class="dz-card panel animate-fade-in">
        <div class="dz-hero">
          <h2>{{ dropzone.title }}</h2>
          <p v-if="dropzone.description" class="dz-desc">{{ dropzone.description }}</p>
          <div class="dz-pills">
            <span class="info-pill">
              Max. {{ formatMaxMb(dropzone.maxFileSizeMb) }} / fișier
            </span>
            <span v-if="dropzone.maxFiles" class="info-pill">
              {{ remainingFilesCount }} {{ remainingFilesCount === 1 ? 'loc rămas' : 'locuri rămase' }} din {{ dropzone.maxFiles }}
            </span>
            <span v-if="dropzone.expiresAt" class="info-pill">
              Activ până la {{ formatDate(dropzone.expiresAt, false) }}
            </span>
          </div>
        </div>

        <!-- Upload Complete Banner -->
        <div v-if="finishedBannerCount > 0 && !isUploading && pendingCount === 0" class="success-banner">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
            <polyline points="22 4 12 14.01 9 11.01"></polyline>
          </svg>
          <div>
            <strong>{{ finishedBannerCount }} {{ finishedBannerCount === 1 ? 'fișier a fost transmis' : 'fișiere au fost transmise' }} cu succes către O.S.A.C.E.!</strong>
            <p>Mulțumim! Poți închide această pagină sau poți adăuga și alte fișiere mai jos.</p>
          </div>
        </div>

        <form @submit.prevent="startUpload" novalidate class="upload-form">
          <div class="sender-grid">
            <div class="form-field">
              <label>
                Numele tău / Organizație <span v-if="dropzone.requireName" class="req">*</span>
              </label>
              <input
                ref="nameInputRef"
                type="text"
                v-model="uploaderName"
                @input="nameError = ''"
                maxlength="120"
                placeholder="Ex: Alex Popescu / Foto Studio"
                class="input-control"
                :class="{ 'input-error': Boolean(nameError) }"
                :disabled="isUploading"
              />
              <span v-if="nameError" class="field-error">{{ nameError }}</span>
            </div>

            <div class="form-field">
              <label>Mesaj scurt (opțional)</label>
              <input
                type="text"
                v-model="note"
                maxlength="500"
                placeholder="Ex: Poze Ziua 1 — selecție finală"
                class="input-control"
                :disabled="isUploading"
              />
            </div>
          </div>

          <!-- Drag & Drop Zone -->
          <div
            class="drop-target"
            :class="{ 'is-dragging': isDragging, 'is-disabled': isUploading || isLimitReached }"
            @dragenter.prevent="!isUploading && (isDragging = true)"
            @dragover.prevent="!isUploading && (isDragging = true)"
            @dragleave.prevent="isDragging = false"
            @drop.prevent="onDrop"
            @click="!isUploading && !isLimitReached && fileInputRef?.click()"
          >
            <input
              ref="fileInputRef"
              type="file"
              multiple
              class="hidden-input"
              :disabled="isUploading || isLimitReached"
              @change="onFileSelect"
            />
            <div class="drop-icon">
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"></path>
                <path d="M12 12v9"></path>
                <path d="m16 16-4-4-4 4"></path>
              </svg>
            </div>
            <p class="drop-title">
              {{ isLimitReached ? 'Limita maximă de fișiere a fost atinsă.' : 'Trage fișierele aici sau apasă pentru a selecta' }}
            </p>
            <p class="drop-sub">
              Poze (JPG, PNG, RAW), Video (MP4, MOV), PDF, Office, Arhive • Până la {{ formatMaxMb(dropzone.maxFileSizeMb) }} per fișier
            </p>
          </div>

          <!-- File Queue -->
          <div v-if="queue.length > 0" class="queue-box">
            <div class="queue-head">
              <span>Fișiere selectate ({{ queue.length }})</span>
              <button
                v-if="!isUploading"
                type="button"
                class="btn btn-ghost btn-sm"
                @click="queue = []"
              >
                Golește lista
              </button>
            </div>

            <div class="queue-list">
              <div v-for="(item, idx) in queue" :key="item.uid" class="queue-item" :class="'status-' + item.status">
                <div class="queue-item-info">
                  <span class="queue-name" :title="item.file.name">{{ item.file.name }}</span>
                  <span class="queue-meta">
                    {{ formatBytes(item.file.size) }}
                    <template v-if="item.status === 'uploading'"> • {{ item.progress }}%</template>
                    <template v-else-if="item.status === 'done'"> • Încărcat</template>
                    <template v-else-if="item.status === 'error'"> • {{ item.error }}</template>
                  </span>
                  <div v-if="item.status === 'uploading'" class="mini-progress">
                    <div class="mini-progress-bar" :style="{ width: item.progress + '%' }"></div>
                  </div>
                </div>

                <span v-if="item.status === 'done'" class="status-check">✓</span>
                <button
                  v-else-if="!isUploading"
                  type="button"
                  class="btn btn-ghost btn-sm btn-icon-only"
                  @click="queue.splice(idx, 1)"
                  title="Elimină"
                >
                  &times;
                </button>
              </div>
            </div>
          </div>

          <div v-if="isUploading" class="overall-meter">
            <div class="overall-meter-bar" :style="{ width: overallProgress + '%' }"></div>
            <span class="overall-meter-text">
              Se încarcă {{ activeIndex }} / {{ totalBatchCount }} ({{ overallProgress }}%)
            </span>
          </div>

          <p v-if="submitError" class="error-text submit-error">{{ submitError }}</p>

          <div class="form-actions">
            <button
              type="submit"
              class="btn btn-primary btn-upload"
              :disabled="isUploading || pendingCount === 0 || isLimitReached"
            >
              <span v-if="isUploading">Se încarcă ({{ activeIndex }}/{{ totalBatchCount }})...</span>
              <span v-else>
                Trimite {{ pendingCount }} {{ pendingCount === 1 ? 'fișier' : 'fișiere' }} către O.S.A.C.E.
              </span>
            </button>
          </div>
        </form>
      </div>
    </main>

    <footer class="dz-footer">
      <span>Securizat de O.S.A.C.E. Drive • Fișierele încărcate ajung direct în arhiva oficială a organizației.</span>
    </footer>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import api from '../services/api';
import { formatBytes, formatDate } from '../utils/formatters';

const DIRECT_UPLOAD_THRESHOLD = 20 * 1024 * 1024; // > 20 MB -> Direct Resumable Upload to Google Drive
const DEFAULT_CHUNK_SIZE = 16 * 1024 * 1024;
const MAX_CHUNK_RETRIES = 3;

const route = useRoute();
const token = computed(() => String(route.params.token || ''));

const isLoading = ref(true);
const isUnlocking = ref(false);
const needsPassword = ref(false);
const password = ref('');
const errorMsg = ref('');

const dropzone = ref(null);
const uploadSessionToken = ref('');

const uploaderName = ref('');
const nameInputRef = ref(null);
const nameError = ref('');
const submitError = ref('');
const note = ref('');
const fileInputRef = ref(null);
const isDragging = ref(false);
const queue = ref([]);
const isUploading = ref(false);
const activeIndex = ref(0);
const totalBatchCount = ref(0);
const overallProgress = ref(0);
const finishedBannerCount = ref(0);

const remainingFilesCount = computed(() => {
  if (!dropzone.value || dropzone.value.maxFiles == null) return null;
  return Math.max(0, Number(dropzone.value.maxFiles) - Number(dropzone.value.uploadsCount || 0));
});

const isLimitReached = computed(() => remainingFilesCount.value !== null && remainingFilesCount.value <= 0);
const pendingCount = computed(() => queue.value.filter((i) => i.status === 'pending' || i.status === 'error').length);

function formatMaxMb(mb) {
  if (!mb) return '150 MB';
  return mb >= 1024 ? `${(mb / 1024).toFixed(mb % 1024 === 0 ? 0 : 1)} GB` : `${mb} MB`;
}

async function fetchDropzone(pass = null) {
  errorMsg.value = '';
  try {
    const res = await api.post(`/archive/public/dropzone/${encodeURIComponent(token.value)}`, {
      password: pass || undefined,
    });
    dropzone.value = res.data.dropzone;
    uploadSessionToken.value = res.data.uploadSessionToken || '';
    needsPassword.value = false;
  } catch (err) {
    const code = err.response?.data?.code;
    const msg = err.response?.data?.error || 'Link-ul de încărcare nu este disponibil.';
    if (code === 'DROPZONE_PASSWORD_REQUIRED' || code === 'DROPZONE_PASSWORD_INVALID') {
      needsPassword.value = true;
      errorMsg.value = code === 'DROPZONE_PASSWORD_INVALID' ? msg : '';
    } else {
      needsPassword.value = false;
      dropzone.value = null;
      errorMsg.value = msg;
    }
  } finally {
    isLoading.value = false;
    isUnlocking.value = false;
  }
}

async function unlockDropzone() {
  if (!password.value.trim()) return;
  isUnlocking.value = true;
  await fetchDropzone(password.value.trim());
}

function addFiles(fileList) {
  if (!dropzone.value || isLimitReached.value) return;
  const maxBytes = (dropzone.value.maxFileSizeMb || 150) * 1024 * 1024;
  const files = Array.from(fileList || []);

  for (const file of files) {
    const tooLarge = file.size > maxBytes;
    queue.value.push({
      uid: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      status: tooLarge ? 'error' : 'pending',
      progress: 0,
      error: tooLarge ? `Depășește limita de ${formatMaxMb(dropzone.value.maxFileSizeMb)}` : '',
    });
  }
}

function onFileSelect(e) {
  addFiles(e.target?.files);
  if (e.target) e.target.value = '';
}

function onDrop(e) {
  isDragging.value = false;
  if (isUploading.value || isLimitReached.value) return;
  addFiles(e.dataTransfer?.files);
}

function uploadChunkWithXhr(uploadUrl, chunkBlob, startByte, endByte, totalSize, mimeType, onChunkProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', mimeType || 'application/octet-stream');
    xhr.setRequestHeader('Content-Range', `bytes ${startByte}-${endByte}/${totalSize}`);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && typeof onChunkProgress === 'function') {
        onChunkProgress(ev.loaded);
      }
    };

    xhr.onload = () => {
      if (xhr.status === 308) {
        resolve({ done: false });
      } else if (xhr.status >= 200 && xhr.status < 300) {
        let parsed = null;
        try {
          parsed = JSON.parse(xhr.responseText || '{}');
        } catch {}
        resolve({ done: true, data: parsed });
      } else {
        reject(new Error(`Google Drive a răspuns cu status ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error('Eroare de rețea la transmiterea fișierului.'));
    xhr.send(chunkBlob);
  });
}

async function uploadDirectToDrive(item, onFileProgress) {
  const file = item.file;
  const mimeType = file.type || 'application/octet-stream';

  const initRes = await api.post(`/archive/public/dropzone/${encodeURIComponent(token.value)}/direct-init`, {
    uploadSessionToken: uploadSessionToken.value,
    password: password.value || undefined,
    fileName: file.name,
    mimeType,
    size: file.size,
    uploaderName: uploaderName.value.trim(),
    note: note.value.trim() || undefined,
  });

  const { uploadUrl, chunkSizeBytes = DEFAULT_CHUNK_SIZE } = initRes.data;
  const totalSize = file.size;
  let offset = 0;
  let driveFile = null;

  while (offset < totalSize) {
    const end = Math.min(offset + chunkSizeBytes, totalSize);
    const chunk = file.slice(offset, end);
    let attempt = 0;
    let res = null;

    while (attempt < MAX_CHUNK_RETRIES) {
      attempt += 1;
      try {
        res = await uploadChunkWithXhr(uploadUrl, chunk, offset, end - 1, totalSize, mimeType, (loaded) => {
          onFileProgress(Math.min(100, Math.round(((offset + loaded) / totalSize) * 100)));
        });
        break;
      } catch (err) {
        if (attempt >= MAX_CHUNK_RETRIES) throw err;
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }

    offset = end;
    onFileProgress(Math.min(100, Math.round((offset / totalSize) * 100)));
    if (res?.done && res.data?.id) {
      driveFile = res.data;
      break;
    }
  }

  if (!driveFile?.id) {
    throw new Error('Nu am primit confirmarea ID-ului de fișier din Google Drive.');
  }

  await api.post(`/archive/public/dropzone/${encodeURIComponent(token.value)}/direct-finalize`, {
    uploadSessionToken: uploadSessionToken.value,
    password: password.value || undefined,
    driveFileId: driveFile.id,
    originalName: file.name,
    uploaderName: uploaderName.value.trim(),
    note: note.value.trim() || undefined,
  });
}

async function uploadMultipart(item, onFileProgress) {
  const formData = new FormData();
  formData.append('file', item.file);
  if (uploadSessionToken.value) formData.append('uploadSessionToken', uploadSessionToken.value);
  if (password.value) formData.append('password', password.value);
  if (uploaderName.value.trim()) formData.append('uploaderName', uploaderName.value.trim());
  if (note.value.trim()) formData.append('note', note.value.trim());

  await api.post(`/archive/public/dropzone/${encodeURIComponent(token.value)}/upload`, formData, {
    timeout: 300000,
    onUploadProgress: (ev) => {
      if (ev.total) {
        onFileProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
      }
    },
  });
}

async function startUpload() {
  submitError.value = '';
  nameError.value = '';
  if (isUploading.value || !dropzone.value) return;

  if (dropzone.value.requireName && !uploaderName.value.trim()) {
    nameError.value = 'Te rugăm să introduci numele tău înainte de a trimite fișierele.';
    submitError.value = 'Completează câmpul „Numele tău / Organizație” pentru a putea trimite.';
    nameInputRef.value?.focus();
    return;
  }

  const toUpload = queue.value.filter((i) => i.status === 'pending' || i.status === 'error');
  if (toUpload.length === 0) return;

  isUploading.value = true;
  totalBatchCount.value = toUpload.length;
  activeIndex.value = 0;
  overallProgress.value = 0;
  let succeededNow = 0;
  let failedNow = 0;

  for (let i = 0; i < toUpload.length; i += 1) {
    const item = toUpload[i];
    if (isLimitReached.value) {
      item.status = 'error';
      item.error = 'Limita maximă de fișiere a fost atinsă.';
      failedNow += 1;
      continue;
    }

    activeIndex.value = i + 1;
    item.status = 'uploading';
    item.progress = 0;
    item.error = '';

    const updateProgress = (pct) => {
      item.progress = pct;
      overallProgress.value = Math.round(((i + pct / 100) / toUpload.length) * 100);
    };

    try {
      if (item.file.size > DIRECT_UPLOAD_THRESHOLD) {
        await uploadDirectToDrive(item, updateProgress);
      } else {
        await uploadMultipart(item, updateProgress);
      }
      item.status = 'done';
      item.progress = 100;
      succeededNow += 1;
      dropzone.value.uploadsCount = Number(dropzone.value.uploadsCount || 0) + 1;
    } catch (err) {
      item.status = 'error';
      item.error = err.response?.data?.error || err.message || 'Eroare la încărcare.';
      failedNow += 1;
    }
  }

  if (succeededNow > 0) {
    finishedBannerCount.value += succeededNow;
  }
  if (failedNow > 0) {
    submitError.value =
      failedNow === 1
        ? 'Un fișier nu a putut fi încărcat. Verifică mesajul din listă și poți reîncerca.'
        : `${failedNow} fișiere nu au putut fi încărcate. Verifică mesajele din listă.`;
  }
  overallProgress.value = 100;
  isUploading.value = false;
}

onMounted(() => {
  fetchDropzone();
});
</script>

<style scoped>
.dropzone-page {
  min-height: 100vh;
  background: var(--bg-app);
  color: var(--text-primary);
  display: flex;
  flex-direction: column;
}

.dz-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 16px 28px;
  background: var(--bg-sidebar);
  border-bottom: 1px solid var(--border-subtle);
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-badge {
  padding: 6px 10px;
  border-radius: var(--radius-xs);
  background: var(--primary);
  color: #fff;
  font-weight: 800;
  font-size: 0.78rem;
  letter-spacing: 0.04em;
}

.brand h1 { font-size: 1rem; margin: 0; }
.brand span { font-size: 0.74rem; color: var(--text-muted); }

.secure-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 600;
  color: #34d399;
  background: rgba(16, 185, 129, 0.12);
  border: 1px solid rgba(16, 185, 129, 0.3);
}

.dz-main {
  flex: 1;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 32px 16px 48px;
}

.center-card {
  width: 100%;
  max-width: 440px;
  margin-top: 32px;
  padding: 32px 26px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.lock-icon, .error-icon {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-size: 1.4rem;
}

.lock-icon {
  background: var(--primary-subtle);
  color: var(--primary);
  border: 1px solid var(--primary-border);
}

.error-icon {
  background: var(--danger-subtle);
  color: var(--danger);
  border: 1px solid rgba(244, 63, 94, 0.3);
}

.sub-text { font-size: 0.84rem; color: var(--text-secondary); line-height: 1.5; }
.pass-form { width: 100%; display: flex; flex-direction: column; gap: 10px; margin-top: 6px; }
.error-text { font-size: 0.78rem; color: var(--danger); margin: 0; }

.spinner {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 3px solid var(--border-default);
  border-top-color: var(--primary);
  animation: spin 0.7s linear infinite;
}

@keyframes spin { to { transform: rotate(360deg); } }

.dz-card {
  width: 100%;
  max-width: 680px;
  padding: 26px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.dz-hero h2 { font-size: 1.25rem; margin-bottom: 6px; }
.dz-desc { font-size: 0.86rem; color: var(--text-secondary); line-height: 1.55; margin-bottom: 10px; white-space: pre-line; }

.dz-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.info-pill {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 600;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-default);
  color: var(--text-secondary);
}

.success-banner {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 16px;
  border-radius: var(--radius-sm);
  background: rgba(16, 185, 129, 0.12);
  border: 1px solid rgba(16, 185, 129, 0.35);
  color: #34d399;
}

.success-banner strong { display: block; font-size: 0.88rem; margin-bottom: 2px; }
.success-banner p { font-size: 0.78rem; color: var(--text-secondary); margin: 0; }

.upload-form { display: flex; flex-direction: column; gap: 14px; }
.sender-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.form-field { display: flex; flex-direction: column; gap: 5px; }
.form-field label { font-size: 0.76rem; font-weight: 600; color: var(--text-secondary); }
.req { color: var(--danger); }
.input-error { border-color: var(--danger) !important; box-shadow: 0 0 0 2px rgba(244, 63, 94, 0.2); }
.field-error { font-size: 0.72rem; color: var(--danger); font-weight: 500; }
.submit-error { text-align: center; }

.drop-target {
  border: 2px dashed var(--border-strong);
  border-radius: var(--radius-md);
  background: var(--bg-surface-elevated);
  padding: 34px 20px;
  text-align: center;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  transition: all 0.16s ease;
}

.drop-target:hover:not(.is-disabled),
.drop-target.is-dragging {
  border-color: var(--primary);
  background: rgba(59, 130, 246, 0.08);
}

.drop-target.is-disabled { opacity: 0.55; cursor: not-allowed; }
.hidden-input { display: none; }
.drop-icon { color: var(--primary); }
.drop-title { font-size: 0.92rem; font-weight: 600; color: var(--text-primary); }
.drop-sub { font-size: 0.76rem; color: var(--text-muted); max-width: 480px; }

.queue-box {
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  background: var(--bg-surface-elevated);
  overflow: hidden;
}

.queue-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border-subtle);
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.queue-list { max-height: 240px; overflow-y: auto; display: flex; flex-direction: column; }

.queue-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 12px;
  border-bottom: 1px solid var(--border-subtle);
}

.queue-item:last-child { border-bottom: none; }
.queue-item-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.queue-name { font-size: 0.82rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.queue-meta { font-size: 0.72rem; color: var(--text-muted); }
.status-error .queue-meta { color: var(--danger); }
.status-done .queue-meta { color: #34d399; }
.status-check { color: #34d399; font-weight: 800; font-size: 0.95rem; padding: 0 6px; }

.mini-progress {
  width: 100%;
  height: 4px;
  background: rgba(255, 255, 255, 0.08);
  border-radius: 999px;
  overflow: hidden;
  margin-top: 2px;
}

.mini-progress-bar {
  height: 100%;
  background: var(--primary);
  transition: width 0.15s ease;
}

.overall-meter {
  position: relative;
  height: 30px;
  border-radius: var(--radius-sm);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-default);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}

.overall-meter-bar {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  background: rgba(59, 130, 246, 0.28);
  transition: width 0.2s ease;
}

.overall-meter-text {
  position: relative;
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--text-primary);
}

.form-actions { display: flex; justify-content: flex-end; }
.btn-upload { width: 100%; justify-content: center; padding: 11px 16px; font-size: 0.88rem; }

.dz-footer {
  padding: 14px 20px;
  text-align: center;
  font-size: 0.74rem;
  color: var(--text-muted);
  border-top: 1px solid var(--border-subtle);
}

@media (max-width: 600px) {
  .dz-header { padding: 14px 16px; }
  .dz-card { padding: 18px; }
  .sender-grid { grid-template-columns: 1fr; }
}
</style>
