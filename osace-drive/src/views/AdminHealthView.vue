<template>
  <AppShell>
    <div class="page-head">
      <div>
        <h2>System Health &amp; Google Drive Diagnostics</h2>
        <p class="page-sub">Stare live pentru Google Drive, PostgreSQL, disc VPS, worker-e și token Instagram.</p>
      </div>
      <button class="btn btn-secondary btn-sm" @click="loadHealth" :disabled="isLoading">
        {{ isLoading ? 'Se verifică...' : 'Testează Conexiunile' }}
      </button>
    </div>

    <div v-if="isLoading && !health" class="loading-state">
      <div class="spinner"></div>
      <span>Se colectează metricile de sistem...</span>
    </div>

    <div v-else-if="health" class="health-grid">
      <!-- Google Drive Card -->
      <section class="health-card panel">
        <div class="card-head">
          <h3>Google Drive API</h3>
          <span class="badge" :class="health.drive?.connected ? 'badge-department' : 'badge-danger-solid'">
            {{ health.drive?.connected ? 'Conectat' : 'Deconectat' }}
          </span>
        </div>

        <div v-if="health.drive?.connected" class="kv-list">
          <div class="kv-row"><span>Cont Google</span><strong>{{ health.drive.user?.emailAddress || health.drive.user?.displayName || '—' }}</strong></div>
          <div class="kv-row"><span>Root Folder</span><strong>{{ health.drive.rootFolder?.name || 'Configurat' }} ({{ health.drive.rootFolder?.id }})</strong></div>
          <div class="kv-row" v-if="health.drive.storageQuota">
            <span>Spațiu Utilizat</span>
            <strong>{{ formatBytes(health.drive.storageQuota.usage) }} <template v-if="health.drive.storageQuota.limit">/ {{ formatBytes(health.drive.storageQuota.limit) }}</template></strong>
          </div>
        </div>
        <p v-else class="err-note">{{ health.drive?.reason || health.drive?.error || 'Conexiune indisponibilă.' }}</p>

        <div class="card-actions">
          <button class="btn btn-secondary btn-sm" @click="initStructure" :disabled="isBusy">
            Inițializează Structură OSACE
          </button>
          <button class="btn btn-primary btn-sm" @click="runReconcile" :disabled="isReconciling">
            {{ isReconciling ? 'Se scanează Drive...' : 'Reconciliere DB ↔ Drive' }}
          </button>
        </div>
      </section>

      <!-- Server & PostgreSQL -->
      <section class="health-card panel">
        <div class="card-head">
          <h3>Server API &amp; PostgreSQL</h3>
          <span class="badge badge-project">{{ health.server?.env }}</span>
        </div>
        <div class="kv-list">
          <div class="kv-row"><span>Node.js</span><strong>{{ health.server?.nodeVersion }}</strong></div>
          <div class="kv-row"><span>Uptime Server</span><strong>{{ formatUptime(health.server?.uptimeSeconds) }}</strong></div>
          <div class="kv-row"><span>Memorie RSS / Heap</span><strong>{{ formatBytes(health.server?.memory?.rss) }} / {{ formatBytes(health.server?.memory?.heapUsed) }}</strong></div>
          <div class="kv-row"><span>DB Pool (Total / Idle / Waiting)</span><strong>{{ health.database?.totalCount }} / {{ health.database?.idleCount }} / {{ health.database?.waitingCount }}</strong></div>
          <div class="kv-row"><span>Latență PostgreSQL</span><strong>{{ health.database?.latencyMs }} ms</strong></div>
        </div>
      </section>

      <!-- Disk & Uploads -->
      <section class="health-card panel">
        <div class="card-head">
          <h3>Disc VPS &amp; Upload-uri Locale</h3>
          <span class="badge badge-general">{{ health.disk?.uploadDirectory }}</span>
        </div>
        <div class="kv-list">
          <div class="kv-row" v-if="health.disk?.filesystem">
            <span>Spațiu Liber / Total Disc</span>
            <strong>{{ formatBytes(health.disk.filesystem.freeBytes) }} / {{ formatBytes(health.disk.filesystem.totalBytes) }}</strong>
          </div>
          <div class="kv-row"><span>Avatars</span><strong>{{ formatBytes(health.disk?.directories?.avatars?.bytes) }} ({{ health.disk?.directories?.avatars?.files || 0 }} fișiere)</strong></div>
          <div class="kv-row"><span>Posts</span><strong>{{ formatBytes(health.disk?.directories?.posts?.bytes) }} ({{ health.disk?.directories?.posts?.files || 0 }} fișiere)</strong></div>
          <div class="kv-row"><span>Student IDs (.private)</span><strong>{{ formatBytes(health.disk?.directories?.studentIds?.bytes) }} ({{ health.disk?.directories?.studentIds?.files || 0 }} fișiere)</strong></div>
        </div>
      </section>

      <!-- Workers & Instagram Token -->
      <section class="health-card panel">
        <div class="card-head">
          <h3>Workers &amp; Token Instagram</h3>
          <button class="btn btn-secondary btn-sm" @click="refreshIgToken" :disabled="isBusy">
            Refresh Token IG
          </button>
        </div>

        <div class="kv-list mb-3">
          <div class="kv-row">
            <span>Status Instagram</span>
            <strong v-if="health.instagram?.configured">
              Expiră în ~{{ health.instagram.estimatedExpiresInDays }} zile (auto-refresh în {{ health.instagram.nextAutoRefreshInDays }}z)
            </strong>
            <strong v-else class="text-muted">Neconfigurat</strong>
          </div>
        </div>

        <div class="workers-list">
          <div v-for="w in health.workers || []" :key="w.name" class="worker-row">
            <div>
              <strong>{{ w.name }}</strong>
              <span class="w-sub">Rulări: {{ w.runsCount }} • Ultimul succes: {{ formatDate(w.lastSuccessAt) }}</span>
              <span v-if="w.lastError" class="w-err">Ultima eroare: {{ w.lastError }}</span>
            </div>
            <span class="badge" :class="w.lastError ? 'badge-financial' : 'badge-department'">
              {{ w.isRunning ? 'Rulează' : (w.lastError ? 'Atenție' : 'OK') }}
            </span>
          </div>
        </div>
      </section>
    </div>

    <!-- Reconcile Report -->
    <div v-if="reconcileReport" class="reconcile-panel panel">
      <div class="card-head">
        <h3>Raport Reconciliere DB ↔ Google Drive</h3>
        <span class="badge badge-general">
          {{ reconcileReport.scannedFolders }} foldere scanate • {{ reconcileReport.scannedDocuments }} documente DB
        </span>
      </div>

      <p v-if="reconcileReport.truncated" class="warn-note">
        Scanarea a fost limitată la primele 150 de foldere; fișierele lipsă nu au fost afișate complet.
      </p>

      <div class="reconcile-cols">
        <div>
          <h4>Fișiere în DB lipsă pe Drive ({{ reconcileReport.missingInDrive.length }})</h4>
          <ul v-if="reconcileReport.missingInDrive.length > 0" class="rec-list">
            <li v-for="m in reconcileReport.missingInDrive" :key="m.id">
              #{{ m.id }} — {{ m.name }} (<code>{{ m.driveFileId }}</code>)
            </li>
          </ul>
          <p v-else class="text-muted small-note">Toate documentele din DB există pe Google Drive.</p>
        </div>

        <div>
          <h4>Elemente pe Drive neindexate în DB ({{ reconcileReport.untrackedInDrive.length }})</h4>
          <ul v-if="reconcileReport.untrackedInDrive.length > 0" class="rec-list">
            <li v-for="u in reconcileReport.untrackedInDrive" :key="u.driveId">
              [{{ u.type }}] {{ u.fullPath || (u.parentPath === '/' ? '/' + u.name : u.parentPath + '/' + u.name) }}
            </li>
          </ul>
          <p v-else class="text-muted small-note">Nu există fișiere neindexate în folderele monitorizate.</p>
        </div>
      </div>

      <div v-if="reconcileReport.ignoredIntegrations?.length > 0" class="ignored-strip">
        <strong>Integrări automate (ignorate intenționat):</strong>
        <span v-for="ig in reconcileReport.ignoredIntegrations" :key="ig.driveId" class="ig-chip">
          <code>{{ ig.fullPath }}</code> — {{ ig.reason }}
        </span>
      </div>
    </div>
  </AppShell>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import AppShell from '../components/AppShell.vue';
import api from '../services/api';
import { showToast } from '../stores/toast';
import { formatBytes, formatDate } from '../utils/formatters';

const health = ref(null);
const isLoading = ref(true);
const isBusy = ref(false);
const isReconciling = ref(false);
const reconcileReport = ref(null);

async function loadHealth() {
  isLoading.value = true;
  try {
    const res = await api.get('/admin/ops/health');
    health.value = res.data;
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la încărcarea stării sistemului.', 'error');
  } finally {
    isLoading.value = false;
  }
}

async function initStructure() {
  if (!confirm('Inițializezi / sincronizezi structura standard de foldere O.S.A.C.E. în Google Drive?')) return;
  isBusy.value = true;
  try {
    const res = await api.post('/archive/init-structure');
    showToast(res.data.message || 'Structură inițializată.', 'success');
    await loadHealth();
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la inițializarea structurii.', 'error');
  } finally {
    isBusy.value = false;
  }
}

async function runReconcile() {
  isReconciling.value = true;
  try {
    const res = await api.post('/admin/ops/drive/reconcile');
    reconcileReport.value = res.data;
    showToast('Reconciliere finalizată.', 'success');
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la reconcilierea cu Drive.', 'error');
  } finally {
    isReconciling.value = false;
  }
}

async function refreshIgToken() {
  isBusy.value = true;
  try {
    const res = await api.post('/admin/ops/instagram/refresh');
    showToast(res.data.message || 'Verificat.', res.data.success ? 'success' : 'error');
    await loadHealth();
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la refresh IG token.', 'error');
  } finally {
    isBusy.value = false;
  }
}

function formatUptime(sec) {
  if (!sec && sec !== 0) return '—';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d > 0 ? `${d}z ${h}h ${m}m` : `${h}h ${m}m`;
}

onMounted(loadHealth);
</script>

<style scoped>
.page-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px; }
.page-head h2 { font-size: 1.2rem; font-weight: 700; margin-bottom: 2px; }
.page-sub { font-size: 0.78rem; color: var(--text-muted); }

.health-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 14px; }
.health-card { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.card-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.card-head h3 { font-size: 0.95rem; font-weight: 600; }

.kv-list { display: flex; flex-direction: column; gap: 8px; }
.kv-row { display: flex; justify-content: space-between; gap: 10px; font-size: 0.8rem; border-bottom: 1px solid var(--border-subtle); padding-bottom: 6px; }
.kv-row span { color: var(--text-muted); }
.kv-row strong { color: var(--text-primary); text-align: right; word-break: break-word; }

.card-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; padding-top: 6px; }
.err-note { font-size: 0.8rem; color: #fb7185; }
.warn-note { font-size: 0.8rem; color: #fbbf24; margin-bottom: 8px; }
.badge-danger-solid { background: rgba(244, 63, 94, 0.18); color: #fb7185; border: 1px solid rgba(244, 63, 94, 0.35); }

.workers-list { display: flex; flex-direction: column; gap: 8px; }
.worker-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 10px; background: var(--bg-surface-elevated); border-radius: var(--radius-xs); font-size: 0.78rem; }
.w-sub { display: block; font-size: 0.7rem; color: var(--text-muted); }
.w-err { display: block; font-size: 0.7rem; color: #fb7185; }
.mb-3 { margin-bottom: 4px; }

.reconcile-panel { margin-top: 16px; padding: 16px; }
.reconcile-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 12px; }
.reconcile-cols h4 { font-size: 0.85rem; margin-bottom: 8px; }
.rec-list { padding-left: 18px; font-size: 0.78rem; color: var(--text-secondary); max-height: 220px; overflow-y: auto; }
.ignored-strip {
  margin-top: 14px;
  padding: 10px 12px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-xs);
  font-size: 0.75rem;
  color: var(--text-secondary);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.ig-chip { color: var(--text-muted); }
.small-note { font-size: 0.78rem; }
.text-muted { color: var(--text-muted); }

.loading-state { display: flex; flex-direction: column; align-items: center; padding: 50px; gap: 10px; color: var(--text-muted); font-size: 0.8rem; }
.spinner { width: 24px; height: 24px; border: 2px solid rgba(255,255,255,0.1); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.6s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

@media (max-width: 768px) {
  .reconcile-cols { grid-template-columns: 1fr; }
}
</style>
