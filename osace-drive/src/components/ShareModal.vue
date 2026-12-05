<template>
  <div class="modal-overlay" @click.self="$emit('close')">
    <div class="modal-dialog panel animate-fade-in share-dialog">
      <div class="modal-head">
        <div class="modal-title-wrap">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-primary">
            <circle cx="18" cy="5" r="3"></circle>
            <circle cx="6" cy="12" r="3"></circle>
            <circle cx="18" cy="19" r="3"></circle>
            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
            <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
          </svg>
          <div>
            <h3>Partajare Externă</h3>
            <span class="modal-sub" :title="target?.name">{{ targetType === 'folder' ? 'Folder' : 'Document' }}: {{ target?.name }}</span>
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
        <form @submit.prevent="createLink" class="share-form">
          <div class="form-grid">
            <div class="form-field">
              <label>Expirare Link</label>
              <select v-model="expiresInDays" class="input-control" :disabled="isCreating">
                <option :value="1">24 ore</option>
                <option :value="7">7 zile</option>
                <option :value="30">30 zile</option>
                <option :value="null">Fără expirare</option>
              </select>
            </div>

            <div class="form-field">
              <label>Limită descărcări (opțional)</label>
              <input
                type="number"
                min="1"
                v-model.number="maxDownloads"
                placeholder="Nelimitat"
                class="input-control"
                :disabled="isCreating"
              />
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

            <div class="form-field">
              <label>Etichetă internă (opțional)</label>
              <input
                type="text"
                v-model="label"
                placeholder="Ex: Sponsor Principal / Press Kit"
                class="input-control"
                :disabled="isCreating"
              />
            </div>
          </div>

          <label class="checkbox-row">
            <input type="checkbox" v-model="allowDownload" :disabled="isCreating" />
            <span>Permite descărcarea fișierelor (nu doar previzualizare)</span>
          </label>

          <button type="submit" class="btn btn-primary" :disabled="isCreating">
            {{ isCreating ? 'Se generează...' : 'Generează Link de Partajare' }}
          </button>
        </form>

        <div class="shares-list-wrap">
          <div class="list-head">
            <span>Link-uri active ({{ shares.length }})</span>
          </div>

          <div v-if="isLoading" class="loading-text">Se încarcă link-urile...</div>
          <div v-else-if="shares.length === 0" class="empty-text">Nu există niciun link activ momentan.</div>

          <div v-else class="shares-list">
            <div v-for="s in shares" :key="s.id" class="share-row">
              <div class="share-row-info">
                <div class="share-url-line">
                  <code class="share-url">{{ buildShareUrl(s.token) }}</code>
                </div>
                <div class="share-meta">
                  <span v-if="s.label" class="badge badge-general">{{ s.label }}</span>
                  <span v-if="s.hasPassword" class="badge badge-warning">Cu parolă</span>
                  <span v-if="!s.allowDownload" class="badge badge-general">Doar vizualizare</span>
                  <span>{{ s.expiresAt ? 'Expiră: ' + formatDate(s.expiresAt, false) : 'Nu expiră' }}</span>
                  <span>• {{ s.downloadCount }}{{ s.maxDownloads ? '/' + s.maxDownloads : '' }} descărcări</span>
                </div>
              </div>

              <div class="share-row-actions">
                <button type="button" class="btn btn-secondary btn-sm" @click="copyShareUrl(s.token)">
                  Copiază
                </button>
                <button type="button" class="btn btn-ghost btn-sm text-danger" @click="revokeLink(s.id)">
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
import { ref, onMounted } from 'vue';
import api from '../services/api';
import { formatDate } from '../utils/formatters';
import { showToast } from '../stores/toast';

const props = defineProps({
  targetType: { type: String, required: true }, // 'document' | 'folder'
  target: { type: Object, required: true },
});

defineEmits(['close']);

const expiresInDays = ref(7);
const maxDownloads = ref(null);
const password = ref('');
const label = ref('');
const allowDownload = ref(true);

const shares = ref([]);
const isLoading = ref(true);
const isCreating = ref(false);

function buildShareUrl(token) {
  return `${window.location.origin}/share/${token}`;
}

async function fetchShares() {
  isLoading.value = true;
  try {
    const params = props.targetType === 'folder' ? { folderId: props.target.id } : { documentId: props.target.id };
    const res = await api.get('/archive/shares', { params });
    shares.value = Array.isArray(res.data) ? res.data : [];
  } catch (err) {
    showToast(err.response?.data?.error || 'Nu s-au putut încărca link-urile de partajare.', 'error');
  } finally {
    isLoading.value = false;
  }
}

async function createLink() {
  isCreating.value = true;
  try {
    const payload = {
      documentId: props.targetType === 'document' ? props.target.id : null,
      folderId: props.targetType === 'folder' ? props.target.id : null,
      expiresInDays: expiresInDays.value,
      maxDownloads: maxDownloads.value || null,
      password: password.value.trim() || null,
      label: label.value.trim() || null,
      allowDownload: allowDownload.value,
    };
    const res = await api.post('/archive/shares', payload);
    if (res.data?.share) {
      shares.value.unshift(res.data.share);
      await copyShareUrl(res.data.share.token, true);
      password.value = '';
      label.value = '';
      maxDownloads.value = null;
    }
  } catch (err) {
    showToast(err.response?.data?.error || 'Nu s-a putut genera link-ul.', 'error');
  } finally {
    isCreating.value = false;
  }
}

async function copyShareUrl(token, auto = false) {
  const url = buildShareUrl(token);
  try {
    await navigator.clipboard.writeText(url);
    showToast(auto ? 'Link creat și copiat în clipboard!' : 'Link copiat în clipboard!', 'success');
  } catch {
    showToast(`Link: ${url}`, 'info');
  }
}

async function revokeLink(shareId) {
  try {
    await api.delete(`/archive/shares/${shareId}`);
    shares.value = shares.value.filter((s) => s.id !== shareId);
    showToast('Link revocat.', 'success');
  } catch (err) {
    showToast(err.response?.data?.error || 'Nu s-a putut revoca link-ul.', 'error');
  }
}

onMounted(fetchShares);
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

.share-dialog {
  width: 100%;
  max-width: 600px;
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
.modal-sub { display: block; font-size: 0.72rem; color: var(--text-muted); max-width: 420px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.text-primary { color: var(--primary); }

.modal-body { padding: 18px; display: flex; flex-direction: column; gap: 18px; }
.share-form { display: flex; flex-direction: column; gap: 12px; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.form-field { display: flex; flex-direction: column; gap: 4px; }
.form-field label { font-size: 0.75rem; font-weight: 600; color: var(--text-secondary); }
.checkbox-row { display: flex; align-items: center; gap: 8px; font-size: 0.78rem; color: var(--text-secondary); cursor: pointer; }
.checkbox-row input { width: 15px; height: 15px; accent-color: var(--primary); }

.shares-list-wrap { border-top: 1px solid var(--border-default); padding-top: 14px; display: flex; flex-direction: column; gap: 10px; }
.list-head { font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); }
.loading-text, .empty-text { font-size: 0.8rem; color: var(--text-muted); }
.shares-list { display: flex; flex-direction: column; gap: 8px; max-height: 220px; overflow-y: auto; }

.share-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.share-row-info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 5px; }
.share-url-line { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.share-url { font-size: 0.74rem; color: var(--primary); font-family: var(--font-mono); }
.share-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 0.68rem; color: var(--text-muted); }
.share-row-actions { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
.badge-warning { background: rgba(245, 158, 11, 0.14); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.3); }

@media (max-width: 600px) {
  .form-grid { grid-template-columns: 1fr; }
  .share-row { flex-direction: column; align-items: flex-start; }
}
</style>
