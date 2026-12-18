<template>
  <div class="modal-overlay" @click.self="$emit('close')">
    <div class="modal-dialog panel animate-fade-in dropzone-dialog">
      <div class="modal-head">
        <div class="modal-title-wrap">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-primary">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
            <polyline points="17 8 12 3 7 8"></polyline>
            <line x1="12" y1="3" x2="12" y2="15"></line>
          </svg>
          <div>
            <h3>Dropzone — Upload Extern</h3>
            <span class="modal-sub" :title="folder?.name">
              Folder destinație: {{ folder?.name }} • Persoanele externe pot doar încărca, fără să vadă conținutul.
            </span>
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
        <form @submit.prevent="createDropzone" class="dz-form">
          <div class="form-field">
            <label>Titlu afișat pe pagina publică *</label>
            <input
              type="text"
              v-model="title"
              required
              maxlength="160"
              placeholder="Ex: Poze ZTS 2026 — Fotograf Extern"
              class="input-control"
              :disabled="isCreating"
            />
          </div>

          <div class="form-field">
            <label>Instrucțiuni pentru expeditor (opțional)</label>
            <textarea
              v-model="description"
              rows="2"
              maxlength="1000"
              placeholder="Ex: Vă rugăm să încărcați pozele în format JPG sau RAW, grupate pe zile."
              class="input-control"
              :disabled="isCreating"
            ></textarea>
          </div>

          <div class="form-grid-3">
            <div class="form-field">
              <label>Expirare</label>
              <select v-model="expiresInDays" class="input-control" :disabled="isCreating">
                <option :value="1">24 ore</option>
                <option :value="7">7 zile</option>
                <option :value="30">30 zile</option>
                <option :value="null">Fără expirare</option>
              </select>
            </div>

            <div class="form-field">
              <label>Max. fișiere (opțional)</label>
              <input
                type="number"
                min="1"
                max="5000"
                v-model.number="maxFiles"
                placeholder="Nelimitat"
                class="input-control"
                :disabled="isCreating"
              />
            </div>

            <div class="form-field">
              <label>Dimensiune max./fișier</label>
              <select v-model.number="maxFileSizeMb" class="input-control" :disabled="isCreating">
                <option :value="50">50 MB</option>
                <option :value="150">150 MB</option>
                <option v-if="canLargeUpload" :value="500">500 MB</option>
                <option v-if="canLargeUpload" :value="1024">1 GB</option>
                <option v-if="canLargeUpload" :value="2048">2 GB</option>
              </select>
            </div>
          </div>

          <div class="form-grid">
            <div class="form-field">
              <label>Parolă opțională</label>
              <input
                type="password"
                v-model="password"
                placeholder="Lasă gol pentru acces liber"
                class="input-control"
                :disabled="isCreating"
              />
            </div>

            <div class="form-field checkbox-align">
              <label class="checkbox-row">
                <input type="checkbox" v-model="requireName" :disabled="isCreating" />
                <span>Cere numele expeditorului înainte de upload</span>
              </label>
            </div>
          </div>

          <button type="submit" class="btn btn-primary" :disabled="!title.trim() || isCreating">
            {{ isCreating ? 'Se generează...' : 'Generează Link Dropzone' }}
          </button>
        </form>

        <div class="dz-list-wrap">
          <div class="list-head">
            <span>Link-uri Dropzone active ({{ dropzones.length }})</span>
          </div>

          <div v-if="isLoading" class="loading-text">Se încarcă link-urile...</div>
          <div v-else-if="dropzones.length === 0" class="empty-text">
            Nu există niciun link Dropzone activ pentru acest folder.
          </div>

          <div v-else class="dz-list">
            <div v-for="dz in dropzones" :key="dz.id" class="dz-row">
              <div class="dz-row-info">
                <div class="dz-title-line">
                  <span class="dz-row-title">{{ dz.title }}</span>
                  <span v-if="dz.hasPassword" class="badge badge-warning">Cu parolă</span>
                </div>
                <div class="dz-url-line">
                  <code class="dz-url">{{ buildDropUrl(dz.token) }}</code>
                </div>
                <div class="dz-meta">
                  <span>{{ dz.uploadsCount }}{{ dz.maxFiles ? '/' + dz.maxFiles : '' }} fișiere</span>
                  <span v-if="dz.totalBytes > 0">• {{ formatBytes(dz.totalBytes) }}</span>
                  <span>• max {{ dz.maxFileSizeMb >= 1024 ? (dz.maxFileSizeMb / 1024) + ' GB' : dz.maxFileSizeMb + ' MB' }}/fișier</span>
                  <span>• {{ dz.expiresAt ? 'Expiră: ' + formatDate(dz.expiresAt, false) : 'Nu expiră' }}</span>
                </div>
              </div>

              <div class="dz-row-actions">
                <button type="button" class="btn btn-secondary btn-sm" @click="copyDropUrl(dz.token)">
                  Copiază
                </button>
                <button type="button" class="btn btn-ghost btn-sm text-danger" @click="revokeDropzone(dz.id)">
                  Revocă
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import api from '../services/api';
import { useAuth } from '../stores/auth';
import { formatBytes, formatDate } from '../utils/formatters';
import { showToast } from '../stores/toast';

const props = defineProps({
  folder: { type: Object, required: true },
});

defineEmits(['close']);

const { isAdmin, uploadLimits } = useAuth();
const canLargeUpload = computed(() => Boolean(isAdmin.value || uploadLimits.value?.canUploadLarge));

const title = ref(props.folder?.name ? `Încărcare fișiere — ${props.folder.name}` : '');
const description = ref('');
const expiresInDays = ref(7);
const maxFiles = ref(null);
const maxFileSizeMb = ref(150);
const password = ref('');
const requireName = ref(true);

const dropzones = ref([]);
const isLoading = ref(true);
const isCreating = ref(false);

function buildDropUrl(token) {
  return `${window.location.origin}/drop/${token}`;
}

async function fetchDropzones() {
  isLoading.value = true;
  try {
    const res = await api.get('/archive/dropzones', { params: { folderId: props.folder.id } });
    dropzones.value = Array.isArray(res.data) ? res.data : [];
  } catch (err) {
    showToast(err.response?.data?.error || 'Nu s-au putut încărca link-urile Dropzone.', 'error');
  } finally {
    isLoading.value = false;
  }
}

async function createDropzone() {
  if (!title.value.trim()) return;
  isCreating.value = true;
  try {
    const res = await api.post('/archive/dropzones', {
      folderId: props.folder.id,
      title: title.value.trim(),
      description: description.value.trim() || null,
      expiresInDays: expiresInDays.value,
      maxFiles: maxFiles.value || null,
      maxFileSizeMb: maxFileSizeMb.value,
      password: password.value.trim() || null,
      requireName: requireName.value,
    });
    if (res.data?.dropzone) {
      dropzones.value.unshift(res.data.dropzone);
      await copyDropUrl(res.data.dropzone.token, true);
      description.value = '';
      password.value = '';
      maxFiles.value = null;
    }
  } catch (err) {
    showToast(err.response?.data?.error || 'Nu s-a putut genera link-ul Dropzone.', 'error');
  } finally {
    isCreating.value = false;
  }
}

async function copyDropUrl(token, auto = false) {
  const url = buildDropUrl(token);
  try {
    await navigator.clipboard.writeText(url);
    showToast(auto ? 'Link Dropzone creat și copiat în clipboard!' : 'Link Dropzone copiat!', 'success');
  } catch {
    showToast(`Link: ${url}`, 'info');
  }
}

async function revokeDropzone(id) {
  try {
    await api.delete(`/archive/dropzones/${id}`);
    dropzones.value = dropzones.value.filter((d) => d.id !== id);
    showToast('Link Dropzone revocat.', 'success');
  } catch (err) {
    showToast(err.response?.data?.error || 'Nu s-a putut revoca link-ul.', 'error');
  }
}

onMounted(fetchDropzones);
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 16px;
}

.dropzone-dialog {
  width: 100%;
  max-width: 640px;
  max-height: 90vh;
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.modal-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border-default);
}

.modal-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.modal-title-wrap h3 { font-size: 0.95rem; font-weight: 600; }
.modal-sub { display: block; font-size: 0.72rem; color: var(--text-muted); max-width: 480px; }
.text-primary { color: var(--primary); }

.modal-body {
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  overflow-y: auto;
}

.dz-form { display: flex; flex-direction: column; gap: 11px; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.form-grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; }
.form-field { display: flex; flex-direction: column; gap: 4px; }
.form-field label { font-size: 0.75rem; font-weight: 600; color: var(--text-secondary); }
.checkbox-align { justify-content: flex-end; padding-bottom: 6px; }
.checkbox-row { display: flex; align-items: center; gap: 8px; font-size: 0.76rem; color: var(--text-secondary); cursor: pointer; }
.checkbox-row input { width: 15px; height: 15px; accent-color: var(--primary); }

.dz-list-wrap { border-top: 1px solid var(--border-default); padding-top: 14px; display: flex; flex-direction: column; gap: 10px; }
.list-head { font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); }
.loading-text, .empty-text { font-size: 0.8rem; color: var(--text-muted); }
.dz-list { display: flex; flex-direction: column; gap: 8px; max-height: 220px; overflow-y: auto; }

.dz-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.dz-row-info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4px; }
.dz-title-line { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.dz-row-title { font-size: 0.82rem; font-weight: 600; color: var(--text-primary); }
.dz-url-line { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dz-url { font-size: 0.72rem; color: var(--primary); font-family: var(--font-mono); }
.dz-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 0.68rem; color: var(--text-muted); }
.dz-row-actions { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
.badge-warning { background: rgba(245, 158, 11, 0.14); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.3); }

@media (max-width: 640px) {
  .form-grid, .form-grid-3 { grid-template-columns: 1fr; }
  .dz-row { flex-direction: column; align-items: flex-start; }
}
</style>
