<template>
  <AppShell>
    <div class="page-head">
      <div>
        <h2>Jurnal Unificat de Audit</h2>
        <p class="page-sub">Monitorizare completă pentru acțiunile din Arhivă (Drive) și Aplicația Mobilă O.S.A.C.E.</p>
      </div>

      <div class="head-actions" v-if="activeTab === 'archive'">
        <button class="btn btn-secondary btn-sm" @click="exportCsv" :disabled="isExporting">
          {{ isExporting ? 'Se exportă...' : 'Export CSV' }}
        </button>
      </div>
    </div>

    <!-- Tabs -->
    <div class="tabs-bar">
      <button class="tab-btn" :class="{ active: activeTab === 'archive' }" @click="switchTab('archive')">
        Audit Arhivă &amp; Drive
      </button>
      <button class="tab-btn" :class="{ active: activeTab === 'app' }" @click="switchTab('app')">
        Audit Aplicație Mobilă
      </button>
    </div>

    <!-- Filters -->
    <div class="filters-bar panel">
      <input
        type="text"
        v-model="filters.search"
        @input="debouncedLoad"
        placeholder="Caută utilizator, fișier, IP, acțiune..."
        class="input-control filter-search"
      />

      <select v-if="activeTab === 'archive'" v-model="filters.result" @change="loadLogs(1)" class="input-control filter-sm">
        <option value="">Toate rezultatele</option>
        <option value="success">Succes</option>
        <option value="denied">Refuzat (Denied)</option>
        <option value="error">Eroare</option>
      </select>

      <input
        type="text"
        v-model="filters.action"
        @change="loadLogs(1)"
        placeholder="Filtru acțiune (ex: DOCUMENT_DOWNLOAD)"
        class="input-control filter-md"
      />

      <input type="date" v-model="filters.from" @change="loadLogs(1)" class="input-control filter-date" title="De la data" />
      <input type="date" v-model="filters.to" @change="loadLogs(1)" class="input-control filter-date" title="Până la data" />

      <button class="btn btn-ghost btn-sm" @click="resetFilters">Resetează</button>
    </div>

    <div v-if="isLoading" class="loading-state">
      <div class="spinner"></div>
      <span>Se încarcă înregistrările...</span>
    </div>

    <!-- Archive Audit Table -->
    <div v-else-if="activeTab === 'archive'" class="table-wrap panel">
      <table class="data-table">
        <thead>
          <tr>
            <th>Dată</th>
            <th>Utilizator</th>
            <th>Acțiune</th>
            <th>Obiect</th>
            <th>Rezultat</th>
            <th>IP</th>
            <th>Detalii</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="logs.length === 0">
            <td colspan="7" class="empty-row">Nicio înregistrare găsită cu filtrele curente.</td>
          </tr>
          <tr v-for="log in logs" :key="log.id">
            <td class="mono-cell">{{ formatDate(log.created_at) }}</td>
            <td>
              <div class="user-cell">
                <span class="u-name">{{ log.user_name || 'Sistem' }}</span>
                <span v-if="log.user_email" class="u-email">{{ log.user_email }}</span>
              </div>
            </td>
            <td><span class="badge badge-general">{{ log.action }}</span></td>
            <td>
              <span v-if="log.document_name">📄 {{ log.document_name }}</span>
              <span v-else-if="log.folder_name">📁 {{ log.folder_name }}</span>
              <span v-else class="text-muted">—</span>
            </td>
            <td>
              <span class="badge" :class="resultBadgeClass(log.result)">
                {{ formatResult(log.result) }}
              </span>
            </td>
            <td class="mono-cell">{{ log.ip_address || '—' }}</td>
            <td>
              <button
                v-if="log.details && Object.keys(log.details).length > 0"
                class="btn btn-ghost btn-sm"
                @click="selectedDetails = log"
              >
                Vezi JSON
              </button>
              <span v-else class="text-muted">—</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Mobile App Audit Table -->
    <div v-else class="table-wrap panel">
      <table class="data-table">
        <thead>
          <tr>
            <th>Dată</th>
            <th>Actor</th>
            <th>Acțiune</th>
            <th>Țintă</th>
            <th>Detalii</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="logs.length === 0">
            <td colspan="5" class="empty-row">Nicio înregistrare găsită.</td>
          </tr>
          <tr v-for="log in logs" :key="log.id">
            <td class="mono-cell">{{ formatDate(log.created_at) }}</td>
            <td>
              <div class="user-cell">
                <span class="u-name">{{ log.actor_name || 'Sistem' }}</span>
                <span v-if="log.actor_role" class="u-email">{{ log.actor_role }}</span>
              </div>
            </td>
            <td><span class="badge badge-project">{{ log.action }}</span></td>
            <td>
              <span v-if="log.resolved_target_name">{{ log.resolved_target_name }}</span>
              <span v-else-if="log.target_type">{{ log.target_type }} #{{ log.target_id || '' }}</span>
              <span v-else class="text-muted">—</span>
            </td>
            <td>
              <button
                v-if="log.details && Object.keys(log.details).length > 0"
                class="btn btn-ghost btn-sm"
                @click="selectedDetails = log"
              >
                Vezi JSON
              </button>
              <span v-else class="text-muted">—</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Pagination -->
    <div v-if="totalPages > 1" class="pagination-bar">
      <button class="btn btn-secondary btn-sm" :disabled="page <= 1" @click="loadLogs(page - 1)">Anterior</button>
      <span class="page-info">Pagina {{ page }} din {{ totalPages }} ({{ total }} total)</span>
      <button class="btn btn-secondary btn-sm" :disabled="page >= totalPages" @click="loadLogs(page + 1)">Următor</button>
    </div>

    <!-- Details Modal -->
    <div v-if="selectedDetails" class="modal-overlay" @click.self="selectedDetails = null">
      <div class="modal-dialog panel">
        <div class="modal-head">
          <h3>Detalii Eveniment #{{ selectedDetails.id }}</h3>
          <button class="btn btn-ghost btn-sm" @click="selectedDetails = null">&times;</button>
        </div>
        <div class="modal-body">
          <pre class="json-pre">{{ JSON.stringify(selectedDetails.details, null, 2) }}</pre>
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

const activeTab = ref('archive');
const logs = ref([]);
const page = ref(1);
const total = ref(0);
const totalPages = ref(1);
const isLoading = ref(true);
const isExporting = ref(false);
const selectedDetails = ref(null);

const filters = reactive({
  search: '',
  result: '',
  action: '',
  from: '',
  to: '',
});

let searchTimer = null;

function debouncedLoad() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadLogs(1), 280);
}

function buildParams(targetPage) {
  const params = { page: targetPage };
  if (filters.search.trim()) params.search = filters.search.trim();
  if (filters.action.trim()) params.action = filters.action.trim();
  if (filters.from) params.from = `${filters.from}T00:00:00`;
  if (filters.to) params.to = `${filters.to}T23:59:59`;
  if (activeTab.value === 'archive' && filters.result) params.result = filters.result;
  return params;
}

async function loadLogs(targetPage = 1) {
  isLoading.value = true;
  page.value = targetPage;
  try {
    const endpoint = activeTab.value === 'archive' ? '/archive/access-logs' : '/admin/audit-logs';
    const res = await api.get(endpoint, { params: buildParams(targetPage) });
    logs.value = res.data.logs || [];
    total.value = res.data.total || 0;
    totalPages.value = res.data.totalPages || 1;
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la încărcarea jurnalului.', 'error');
  } finally {
    isLoading.value = false;
  }
}

async function exportCsv() {
  isExporting.value = true;
  try {
    const res = await api.get('/archive/access-logs', {
      params: { ...buildParams(1), format: 'csv' },
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `archive-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  } catch {
    showToast('Eroare la exportul CSV.', 'error');
  } finally {
    isExporting.value = false;
  }
}

function switchTab(tab) {
  activeTab.value = tab;
  loadLogs(1);
}

function resetFilters() {
  filters.search = '';
  filters.result = '';
  filters.action = '';
  filters.from = '';
  filters.to = '';
  loadLogs(1);
}

function formatResult(res) {
  if (res === 'success') return 'Succes';
  if (res === 'denied') return 'Refuzat';
  if (res === 'error') return 'Eroare';
  return res || '—';
}

function resultBadgeClass(res) {
  if (res === 'success') return 'badge-department';
  if (res === 'denied') return 'badge-financial';
  return 'badge-danger-solid';
}

onMounted(() => loadLogs(1));
</script>

<style scoped>
.page-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}
.page-head h2 { font-size: 1.2rem; font-weight: 700; margin-bottom: 2px; }
.page-sub { font-size: 0.78rem; color: var(--text-muted); }

.tabs-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--border-default);
  padding-bottom: 8px;
}

.tab-btn {
  padding: 6px 14px;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 500;
  cursor: pointer;
}

.tab-btn.active {
  background: var(--primary-subtle);
  color: var(--primary);
  border-color: var(--primary-border);
  font-weight: 600;
}

.filters-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px;
  margin-bottom: 16px;
  align-items: center;
}

.filter-search { flex: 1; min-width: 200px; }
.filter-sm { width: 150px; }
.filter-md { width: 210px; }
.filter-date { width: 145px; }

.table-wrap { overflow-x: auto; background: var(--bg-surface); }
.data-table { width: 100%; border-collapse: collapse; font-size: 0.8rem; text-align: left; }
.data-table th {
  padding: 10px 12px;
  border-bottom: 1px solid var(--border-default);
  font-size: 0.65rem;
  text-transform: uppercase;
  color: var(--text-muted);
}
.data-table td { padding: 10px 12px; border-bottom: 1px solid var(--border-subtle); vertical-align: middle; }

.user-cell { display: flex; flex-direction: column; }
.u-name { font-weight: 600; }
.u-email { font-size: 0.7rem; color: var(--text-muted); }
.mono-cell { font-family: var(--font-mono); font-size: 0.74rem; color: var(--text-secondary); white-space: nowrap; }
.text-muted { color: var(--text-muted); }
.empty-row { text-align: center; padding: 32px !important; color: var(--text-muted); }

.badge-danger-solid {
  background: rgba(244, 63, 94, 0.16);
  color: #fb7185;
  border: 1px solid rgba(244, 63, 94, 0.3);
}

.pagination-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-top: 16px;
}

.page-info { font-size: 0.78rem; color: var(--text-secondary); }

.loading-state { display: flex; flex-direction: column; align-items: center; padding: 50px; gap: 10px; color: var(--text-muted); font-size: 0.8rem; }
.spinner { width: 24px; height: 24px; border: 2px solid rgba(255,255,255,0.1); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.6s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 16px;
}

.modal-dialog { width: 100%; max-width: 560px; background: var(--bg-surface); border: 1px solid var(--border-strong); }
.modal-head { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; border-bottom: 1px solid var(--border-default); }
.modal-body { padding: 16px; }
.json-pre {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  background: var(--bg-app);
  padding: 12px;
  border-radius: var(--radius-sm);
  overflow-x: auto;
  color: #a5b4fc;
}
</style>
