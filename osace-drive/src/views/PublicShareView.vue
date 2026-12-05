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
        <form @submit.prevent="loadShare" class="password-form">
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
                Folder partajat • {{ shareData.documents?.length || 0 }} fișiere
              </template>
              <template v-else>
                {{ formatBytes(shareData.document?.size_bytes) }} • {{ formatDate(shareData.document?.created_at, false) }}
              </template>
              <template v-if="shareData.share?.expiresAt">
                • Expiră la {{ formatDate(shareData.share.expiresAt, false) }}
              </template>
            </p>
          </div>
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

        <!-- Folder Gallery -->
        <div v-else-if="shareData.type === 'folder'" class="public-grid">
          <div v-for="doc in shareData.documents" :key="doc.id" class="public-card panel" @click="previewingDoc = doc">
            <div class="public-thumb-box">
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
    </main>

    <DocumentPreviewModal
      v-if="previewingDoc"
      :doc="previewingDoc"
      :items="shareData?.type === 'folder' ? shareData.documents : []"
      :is-public-mode="true"
      @select="doc => (previewingDoc = doc)"
      @close="previewingDoc = null"
    />
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import api from '../services/api';
import DocumentPreviewModal from '../components/DocumentPreviewModal.vue';
import { formatBytes, formatDate, buildApiUrl, triggerUrlDownload } from '../utils/formatters';

const route = useRoute();
const isLoading = ref(true);
const needsPassword = ref(false);
const passwordInput = ref('');
const passwordError = ref('');
const errorMessage = ref('');
const shareData = ref(null);
const previewingDoc = ref(null);
const thumbFailed = reactive({});

const shareTitle = computed(() => {
  if (!shareData.value) return '';
  if (shareData.value.share?.label) return shareData.value.share.label;
  if (shareData.value.type === 'folder') return shareData.value.folder?.name || 'Folder Partajat';
  return shareData.value.document?.name || 'Document Partajat';
});

async function loadShare() {
  isLoading.value = true;
  passwordError.value = '';
  errorMessage.value = '';
  try {
    const res = await api.post(`/archive/public/share/${route.params.token}`, {
      password: passwordInput.value || undefined,
    });
    needsPassword.value = false;
    shareData.value = res.data;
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
  }
}

function downloadPublicDoc(doc) {
  if (!doc?.downloadUrl) return;
  triggerUrlDownload(buildApiUrl(doc.downloadUrl), doc.original_name || doc.name);
}

onMounted(loadShare);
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
}
.share-hero h2 { font-size: 1.1rem; font-weight: 700; margin-bottom: 4px; }
.hero-meta { font-size: 0.78rem; color: var(--text-muted); }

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
  aspect-ratio: 16 / 10;
  background: #0b0c10;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-bottom: 1px solid var(--border-subtle);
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

.spinner { width: 28px; height: 28px; border: 2px solid rgba(255,255,255,0.1); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.6s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
