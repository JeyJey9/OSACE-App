<template>
  <AppShell ref="shellRef">
    <div class="page-head">
      <div>
        <h2>Centru de Erori &amp; Crash Logs</h2>
        <p class="page-sub">Excepții server API, Google Drive, worker-e de background și crash-uri client.</p>
      </div>
      <div class="head-actions">
        <button class="btn btn-secondary btn-sm" @click="resolveAllVisible" :disabled="summary.unresolved === 0">
          Marchează toate rezolvate
        </button>
        <button class="btn btn-ghost btn-sm" @click="cleanupOld">
          Curăță (&gt;30 zile)
        </button>
      </div>
    </div>

    <!-- KPIs -->
    <div class="kpi-grid">
      <div class="kpi-card panel">
        <span class="kpi-label">Erori ultimele 24h</span>
        <strong class="kpi-value">{{ summary.last24h }}</strong>
      </div>
      <div class="kpi-card panel">
        <span class="kpi-label">Nerezolvate</span>
        <strong class="kpi-value" :class="{ 'text-warn': summary.unresolved > 0 }">{{ summary.unresolved }}</strong>
      </div>
      <div class="kpi-card panel">
        <span class="kpi-label">Critice nerezolvate</span>
        <strong class="kpi-value" :class="{ 'text-danger': summary.criticalUnresolved > 0 }">{{ summary.criticalUnresolved }}</strong>
      </div>
      <div class="kpi-card panel">
        <span class="kpi-label">Cel mai afectat endpoint (7z)</span>
        <strong class="kpi-endpoint">{{ summary.topEndpoint ? `${summary.topEndpoint.method || ''} ${summary.topEndpoint.path} (${summary.topEndpoint.hits})` : 'Niciunul' }}</strong>
      </div>
    </div>

    <!-- Filters -->
    <div class="filters-bar panel">
      <input
        type="text"
        v-model="filters.search"
        @input="debouncedLoad"
        placeholder="Caută mesaj, path, utilizator..."
        class="input-control filter-search"
      />
      <select v-model="filters.level" @change="loadErrors(1)" class="input-control filter-sm">
        <option value="">Toate nivelurile</option>
        <option value="critical">Critical</option>
        <option value="error">Error</option>
        <option value="warn">Warning</option>
      </select>
      <select v-model="filters.source" @change="loadErrors(1)" class="input-control filter-sm">
        <option value="">Toate sursele</option>
        <option value="api">API Server</option>
        <option value="drive">Google Drive</option>
        <option value="worker">Workers</option>
        <option value="web">Web Client</option>
        <option value="mobile">Mobile Client</option>
      </select>
      <select v-model="filters.resolved" @change="loadErrors(1)" class="input-control filter-sm">
        <option value="all">Toate statusurile</option>
        <option value="false">Nerezolvate</option>
        <option value="true">Rezolvate</option>
      </select>
    </div>

    <div v-if="isLoading" class="loading-state">
      <div class="spinner"></div>
      <span>Se încarcă erorile...</span>
    </div>

    <div v-else class="table-wrap panel">
      <table class="data-table">
        <thead>
          <tr>
            <th>Dată</th>
            <th>Nivel</th>
            <th>Sursă</th>
            <th>Endpoint / Mesaj</th>
            <th>Utilizator</th>
            <th>Status</th>
            <th>Acțiuni</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="errors.length === 0">
            <td colspan="7" class="empty-row">Nu există erori înregistrate pentru filtrele selectate.</td>
          </tr>
          <tr v-for="errRow in errors" :key="errRow.id" class="clickable-row" @click="selectedError = errRow">
            <td class="mono-cell">{{ formatDate(errRow.created_at) }}</td>
            <td>
              <span class="badge" :class="levelBadgeClass(errRow.level)">{{ errRow.level }}</span>
            </td>
            <td><span class="badge badge-general">{{ errRow.source }}</span></td>
            <td>
              <div class="msg-cell">
                <span v-if="errRow.path" class="endpoint-tag">{{ errRow.method }} {{ errRow.path }} <template v-if="errRow.status_code">({{ errRow.status_code }})</template></span>
                <span class="err-msg">{{ errRow.message }}</span>
              </div>
            </td>
            <td>
              <span v-if="errRow.user_name">{{ errRow.user_name }}</span>
              <span v-else class="text-muted">Anonim</span>
            </td>
            <td>
              <span class="badge" :class="errRow.is_resolved ? 'badge-department' : 'badge-financial'">
                {{ errRow.is_resolved ? 'Rezolvat' : 'Deschis' }}
              </span>
            </td>
            <td @click.stop>
              <button class="btn btn-secondary btn-sm" @click="toggleResolve(errRow)">
                {{ errRow.is_resolved ? 'Redeschide' : 'Rezolvă' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="totalPages > 1" class="pagination-bar">
      <button class="btn btn-secondary btn-sm" :disabled="page <= 1" @click="loadErrors(page - 1)">Anterior</button>
      <span class="page-info">Pagina {{ page }} din {{ totalPages }}</span>
      <button class="btn btn-secondary btn-sm" :disabled="page >= totalPages" @click="loadErrors(page + 1)">Următor</button>
    </div>

    <!-- Error Detail Modal -->
    <div v-if="selectedError" class="modal-overlay" @click.self="selectedError = null">
      <div class="modal-dialog panel detail-modal">
        <div class="modal-head">
          <div class="title-row">
            <span class="badge" :class="levelBadgeClass(selectedError.level)">{{ selectedError.level }}</span>
            <h3>Eroare #{{ selectedError.id }} ({{ selectedError.source }})</h3>
          </div>
          <button class="btn btn-ghost btn-sm" @click="selectedError = null">&times;</button>
        </div>

        <div class="modal-body">
          <p class="detail-message">{{ selectedError.message }}</p>

          <div class="detail-meta-grid">
            <div><span class="meta-k">Dată:</span> {{ formatDate(selectedError.created_at) }}</div>
            <div><span class="meta-k">Endpoint:</span> {{ selectedError.method || '—' }} {{ selectedError.path || '—' }}</div>
            <div><span class="meta-k">Status HTTP:</span> {{ selectedError.status_code || '—' }}</div>
            <div><span class="meta-k">Utilizator:</span> {{ selectedError.user_name || selectedError.user_email || '—' }}</div>
            <div><span class="meta-k">IP:</span> {{ selectedError.ip_address || '—' }}</div>
            <div><span class="meta-k">User-Agent:</span> {{ selectedError.user_agent || '—' }}</div>
          </div>

          <div v-if="selectedError.stack" class="code-block-wrap">
            <span class="meta-k">Stack Trace</span>
            <pre class="code-pre">{{ selectedError.stack }}</pre>
          </div>

          <div v-if="selectedError.context && Object.keys(selectedError.context).length > 0" class="code-block-wrap">
            <span class="meta-k">Context Sanitizat</span>
            <pre class="code-pre">{{ JSON.stringify(selectedError.context, null, 2) }}</pre>
          </div>

          <div class="detail-actions">
            <button class="btn btn-primary btn-sm" @click="toggleResolve(selectedError)">
              {{ selectedError.is_resolved ? 'Marchează Nerezolvat' : 'Marchează Rezolvat' }}
            </button>
            <button class="btn btn-secondary btn-sm" @click="selectedError = null">Închide</button>
          </div>
        </div>
      </div>
    </div>
  </AppShell>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue';
import AppShell from '../components/AppShell.vue';
import api from '../services/api';
import { showToast } from '../stores/toast';
import { formatDate } from '../utils/formatters';

const shellRef = ref(null);
const errors = ref([]);
const summary = ref({ last24h: 0, unresolved: 0, criticalUnresolved: 0, topEndpoint: null });
const page = ref(1);
const totalPages = ref(1);
const isLoading = ref(true);
const selectedError = ref(null);

const filters = reactive({
  search: '',
  level: '',
  source: '',
  resolved: 'false',
});

let timer = null;
function debouncedLoad() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => loadErrors(1), 280);
}

async function loadErrors(targetPage = 1) {
  isLoading.value = true;
  page.value = targetPage;
  try {
    const params = { page: targetPage, resolved: filters.resolved };
    if (filters.level) params.level = filters.level;
    if (filters.source) params.source = filters.source;
    if (filters.search.trim()) params.search = filters.search.trim();

    const res = await api.get('/admin/ops/errors', { params });
    errors.value = res.data.logs || [];
    totalPages.value = res.data.totalPages || 1;
    if (res.data.summary) summary.value = res.data.summary;
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la încărcarea log-urilor.', 'error');
  } finally {
    isLoading.value = false;
  }
}

async function toggleResolve(errRow) {
  try {
    const nextState = !errRow.is_resolved;
    const res = await api.patch(`/admin/ops/errors/${errRow.id}/resolve`, { isResolved: nextState });
    Object.assign(errRow, res.data.log);
    if (selectedError.value?.id === errRow.id) {
      selectedError.value = { ...errRow };
    }
    showToast(nextState ? 'Eroare marcată ca rezolvată.' : 'Eroare redeschisă.', 'success');
    await loadErrors(page.value);
    shellRef.value?.refreshShellData(true);
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la actualizare.', 'error');
  }
}

async function resolveAllVisible() {
  if (!confirm('Marchezi toate erorile nerezolvate curente ca rezolvate?')) return;
  try {
    await api.post('/admin/ops/errors/resolve-all', {
      source: filters.source || undefined,
      level: filters.level || undefined,
    });
    showToast('Toate erorile au fost marcate ca rezolvate.', 'success');
    await loadErrors(1);
    shellRef.value?.refreshShellData(true);
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la actualizare.', 'error');
  }
}

async function cleanupOld() {
  try {
    const res = await api.delete('/admin/ops/errors/cleanup?days=30');
    showToast(res.data.message, 'success');
    await loadErrors(1);
  } catch {
    showToast('Eroare la curățare.', 'error');
  }
}

function levelBadgeClass(level) {
  if (level === 'critical') return 'badge-danger-solid';
  if (level === 'error') return 'badge-financial';
  return 'badge-general';
}

onMounted(() => loadErrors(1));
</script>

<style scoped>
.page-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }
.page-head h2 { font-size: 1.2rem; font-weight: 700; margin-bottom: 2px; }
.page-sub { font-size: 0.78rem; color: var(--text-muted); }
.head-actions { display: flex; gap: 8px; }

.kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; margin-bottom: 14px; }
.kpi-card { padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; }
.kpi-label { font-size: 0.68rem; text-transform: uppercase; color: var(--text-muted); font-weight: 600; }
.kpi-value { font-size: 1.35rem; font-weight: 700; font-family: var(--font-display); }
.kpi-endpoint { font-size: 0.78rem; font-family: var(--font-mono); color: var(--text-secondary); word-break: break-all; }
.text-warn { color: #fbbf24; }
.text-danger { color: #fb7185; }

.filters-bar { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px; margin-bottom: 14px; }
.filter-search { flex: 1; min-width: 200px; }
.filter-sm { width: 155px; }

.table-wrap { overflow-x: auto; background: var(--bg-surface); }
.data-table { width: 100%; border-collapse: collapse; font-size: 0.8rem; text-align: left; }
.data-table th { padding: 10px 12px; border-bottom: 1px solid var(--border-default); font-size: 0.65rem; text-transform: uppercase; color: var(--text-muted); }
.data-table td { padding: 10px 12px; border-bottom: 1px solid var(--border-subtle); vertical-align: middle; }
.clickable-row { cursor: pointer; }
.clickable-row:hover { background: var(--bg-surface-elevated); }

.msg-cell { display: flex; flex-direction: column; gap: 2px; max-width: 420px; }
.endpoint-tag { font-family: var(--font-mono); font-size: 0.7rem; color: #93c5fd; }
.err-msg { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mono-cell { font-family: var(--font-mono); font-size: 0.74rem; color: var(--text-secondary); white-space: nowrap; }
.empty-row { text-align: center; padding: 32px !important; color: var(--text-muted); }
.text-muted { color: var(--text-muted); }

.badge-danger-solid { background: rgba(244, 63, 94, 0.18); color: #fb7185; border: 1px solid rgba(244, 63, 94, 0.35); }
.pagination-bar { display: flex; justify-content: center; align-items: center; gap: 12px; margin-top: 14px; }
.page-info { font-size: 0.78rem; color: var(--text-secondary); }

.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.75); display: flex; align-items: center; justify-content: center; z-index: 1000; padding: 16px; }
.detail-modal { width: 100%; max-width: 720px; max-height: 90vh; overflow-y: auto; background: var(--bg-surface); border: 1px solid var(--border-strong); }
.modal-head { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; border-bottom: 1px solid var(--border-default); }
.title-row { display: flex; align-items: center; gap: 10px; }
.modal-body { padding: 18px; display: flex; flex-direction: column; gap: 14px; }
.detail-message { font-weight: 600; font-size: 0.9rem; word-break: break-word; }
.detail-meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 0.78rem; background: var(--bg-surface-elevated); padding: 10px 12px; border-radius: var(--radius-xs); }
.meta-k { font-size: 0.68rem; font-weight: 700; text-transform: uppercase; color: var(--text-muted); margin-right: 4px; }
.code-block-wrap { display: flex; flex-direction: column; gap: 4px; }
.code-pre { font-family: var(--font-mono); font-size: 0.72rem; background: var(--bg-app); padding: 12px; border-radius: var(--radius-sm); overflow-x: auto; max-height: 240px; color: #e4e4e7; }
.detail-actions { display: flex; justify-content: flex-end; gap: 8px; }

.loading-state { display: flex; flex-direction: column; align-items: center; padding: 50px; gap: 10px; color: var(--text-muted); font-size: 0.8rem; }
.spinner { width: 24px; height: 24px; border: 2px solid rgba(255,255,255,0.1); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.6s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
