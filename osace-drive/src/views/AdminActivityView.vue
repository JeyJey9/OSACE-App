<template>
  <AppShell>
    <div class="page-head">
      <div>
        <h2>Activitate Live VPS</h2>
        <p class="page-sub">Flux vizual în timp real cu acțiunile de pe server (autentificări, like-uri, înscrieri, sondaje, Secret Santa, Drive).</p>
      </div>

      <div class="head-actions">
        <button
          type="button"
          class="btn btn-sm live-toggle-btn"
          :class="isLive ? 'is-live' : 'btn-secondary'"
          @click="toggleLive"
        >
          <span class="live-dot" :class="{ pulsing: isLive }"></span>
          <span>{{ isLive ? 'LIVE (5s)' : 'Pauză Live' }}</span>
        </button>

        <button class="btn btn-secondary btn-sm" @click="loadActivity(page)" :disabled="isLoading">
          Reîncarcă
        </button>

        <button class="btn btn-ghost btn-sm" @click="cleanupOld">
          Curăță (&gt;14 zile)
        </button>
      </div>
    </div>

    <!-- KPIs -->
    <div class="kpi-grid">
      <div class="kpi-card panel">
        <span class="kpi-label">Evenimente ultima oră</span>
        <strong class="kpi-value text-primary">{{ stats.lastHour }}</strong>
      </div>
      <div class="kpi-card panel">
        <span class="kpi-label">Total ultimele 24h</span>
        <strong class="kpi-value">{{ stats.last24h }}</strong>
      </div>
      <div class="kpi-card panel">
        <span class="kpi-label">Utilizatori activi (24h)</span>
        <strong class="kpi-value text-success">{{ stats.activeUsers24h }}</strong>
      </div>
      <div class="kpi-card panel">
        <span class="kpi-label">Cereri eșuate (24h)</span>
        <strong class="kpi-value" :class="{ 'text-warn': stats.failed24h > 0 }">{{ stats.failed24h }}</strong>
      </div>
    </div>

    <!-- Category Pills -->
    <div class="cat-pills-bar">
      <button
        v-for="cat in categories"
        :key="cat.key"
        type="button"
        class="cat-pill"
        :class="[`cat-${cat.key}`, { active: filters.category === cat.key }]"
        @click="selectCategory(cat.key)"
      >
        <span class="cat-dot"></span>
        <span>{{ cat.label }}</span>
        <span v-if="cat.key !== 'all' && catCount24h(cat.key) > 0" class="cat-count">{{ catCount24h(cat.key) }}</span>
      </button>
    </div>

    <!-- Search & Status Filter -->
    <div class="filters-bar panel">
      <input
        type="text"
        v-model="filters.search"
        @input="debouncedLoad"
        placeholder="Caută utilizator, email, acțiune, path, IP..."
        class="input-control filter-search"
      />
      <select v-model="filters.status" @change="loadActivity(1)" class="input-control filter-sm">
        <option value="all">Toate statusurile</option>
        <option value="success">Succes (&lt;400)</option>
        <option value="failed">Eșuate (4xx / 5xx)</option>
      </select>
    </div>

    <div v-if="isLoading" class="loading-state">
      <div class="spinner"></div>
      <span>Se încarcă fluxul de activitate...</span>
    </div>

    <!-- Visual Timeline Feed -->
    <div v-else class="timeline-list">
      <div v-if="logs.length === 0" class="empty-panel panel">
        <span>Nicio activitate înregistrată pentru filtrele curente.</span>
      </div>

      <div
        v-for="item in logs"
        :key="item.id"
        class="timeline-row panel"
        :class="{ 'is-failed': item.status_code >= 400 }"
        @click="selectedItem = item"
      >
        <div class="tl-indicator" :class="`ind-${item.category}`"></div>

        <div class="tl-main">
          <div class="tl-top">
            <span class="badge" :class="categoryBadgeClass(item.category)">{{ formatCategory(item.category) }}</span>
            <strong class="tl-summary">{{ item.summary }}</strong>
            <span class="badge mono" :class="statusBadgeClass(item.status_code)">{{ item.status_code }}</span>
          </div>

          <div class="tl-meta">
            <span class="tl-actor">
              {{ item.user_name || item.actor_label || 'Anonim' }}
              <template v-if="item.user_email && item.user_name"> ({{ item.user_email }})</template>
            </span>
            <span class="sep">•</span>
            <code class="tl-route">{{ item.method }} {{ item.path }}</code>
            <template v-if="item.duration_ms !== null">
              <span class="sep">•</span>
              <span class="mono">{{ item.duration_ms }}ms</span>
            </template>
            <template v-if="item.ip_address">
              <span class="sep">•</span>
              <span class="mono">{{ item.ip_address }}</span>
            </template>
          </div>
        </div>

        <div class="tl-time" :title="formatDate(item.created_at)">
          {{ formatRelative(item.created_at) }}
        </div>
      </div>
    </div>

    <!-- Pagination -->
    <div v-if="totalPages > 1" class="pagination-bar">
      <button class="btn btn-secondary btn-sm" :disabled="page <= 1" @click="loadActivity(page - 1)">Anterior</button>
      <span class="page-info">Pagina {{ page }} din {{ totalPages }} ({{ total }} total)</span>
      <button class="btn btn-secondary btn-sm" :disabled="page >= totalPages" @click="loadActivity(page + 1)">Următor</button>
    </div>

    <!-- Detail Modal -->
    <div v-if="selectedItem" class="modal-overlay" @click.self="selectedItem = null">
      <div class="modal-dialog panel">
        <div class="modal-head">
          <h3>Eveniment VPS #{{ selectedItem.id }} ({{ selectedItem.action }})</h3>
          <button class="btn btn-ghost btn-sm" @click="selectedItem = null">&times;</button>
        </div>
        <div class="modal-body">
          <p class="detail-summary">{{ selectedItem.summary }}</p>
          <div class="detail-grid">
            <div><span class="meta-k">Dată:</span> {{ formatDate(selectedItem.created_at) }}</div>
            <div><span class="meta-k">Status / Durată:</span> {{ selectedItem.status_code }} ({{ selectedItem.duration_ms }}ms)</div>
            <div><span class="meta-k">Actor:</span> {{ selectedItem.user_name || selectedItem.actor_label || 'Anonim' }}</div>
            <div><span class="meta-k">IP:</span> {{ selectedItem.ip_address || '—' }}</div>
            <div class="full-col"><span class="meta-k">Rută:</span> <code>{{ selectedItem.method }} {{ selectedItem.path }}</code></div>
            <div class="full-col"><span class="meta-k">Client:</span> {{ selectedItem.user_agent || '—' }}</div>
          </div>
          <div v-if="selectedItem.details && Object.keys(selectedItem.details).length > 0">
            <span class="meta-k">Payload Sanitizat</span>
            <pre class="json-pre">{{ JSON.stringify(selectedItem.details, null, 2) }}</pre>
          </div>
        </div>
      </div>
    </div>
  </AppShell>
</template>

<script setup>
import { ref, reactive, onMounted, onUnmounted } from 'vue';
import AppShell from '../components/AppShell.vue';
import api from '../services/api';
import { showToast } from '../stores/toast';
import { formatDate } from '../utils/formatters';

const logs = ref([]);
const stats = ref({ lastHour: 0, last24h: 0, failed24h: 0, activeUsers24h: 0, byCategory24h: [] });
const page = ref(1);
const total = ref(0);
const totalPages = ref(1);
const isLoading = ref(true);
const isLive = ref(true);
const selectedItem = ref(null);

const filters = reactive({
  category: 'all',
  status: 'all',
  search: '',
});

const categories = [
  { key: 'all', label: 'Toate' },
  { key: 'auth', label: 'Autentificare' },
  { key: 'social', label: 'Feed & Social' },
  { key: 'events', label: 'Evenimente & QR' },
  { key: 'community', label: 'Polls & Secret Santa' },
  { key: 'archive', label: 'Drive & Arhivă' },
  { key: 'profile', label: 'Profil & Verificări' },
  { key: 'admin', label: 'Admin' },
  { key: 'system', label: 'Sistem' },
];

let pollTimer = null;
let searchTimer = null;

function catCount24h(key) {
  const found = (stats.value.byCategory24h || []).find((c) => c.category === key);
  return found ? found.count : 0;
}

function debouncedLoad() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadActivity(1), 260);
}

function selectCategory(cat) {
  filters.category = cat;
  loadActivity(1);
}

async function loadActivity(targetPage = 1, { silent = false } = {}) {
  if (!silent) isLoading.value = true;
  page.value = targetPage;
  try {
    const params = {
      page: targetPage,
      status: filters.status,
    };
    if (filters.category !== 'all') params.category = filters.category;
    if (filters.search.trim()) params.search = filters.search.trim();

    const res = await api.get('/admin/ops/activity-stream', { params });
    logs.value = res.data.logs || [];
    total.value = res.data.total || 0;
    totalPages.value = res.data.totalPages || 1;
    if (res.data.stats) stats.value = res.data.stats;
  } catch (err) {
    if (!silent) {
      showToast(err.response?.data?.error || 'Eroare la încărcarea activității VPS.', 'error');
    }
  } finally {
    if (!silent) isLoading.value = false;
  }
}

function startPolling() {
  stopPolling();
  pollTimer = setInterval(() => {
    if (page.value === 1 && !selectedItem.value) {
      loadActivity(1, { silent: true });
    }
  }, 5000);
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function toggleLive() {
  isLive.value = !isLive.value;
  if (isLive.value) {
    loadActivity(1, { silent: true });
    startPolling();
  } else {
    stopPolling();
  }
}

async function cleanupOld() {
  try {
    const res = await api.delete('/admin/ops/activity-stream/cleanup?days=14');
    showToast(res.data.message, 'success');
    await loadActivity(1);
  } catch {
    showToast('Eroare la curățarea activității.', 'error');
  }
}

function formatCategory(cat) {
  const found = categories.find((c) => c.key === cat);
  return found ? found.label : cat;
}

function categoryBadgeClass(cat) {
  if (cat === 'auth') return 'badge-governance';
  if (cat === 'social') return 'badge-project';
  if (cat === 'events') return 'badge-department';
  if (cat === 'community') return 'badge-financial';
  if (cat === 'admin') return 'badge-danger-soft';
  return 'badge-general';
}

function statusBadgeClass(code) {
  if (code >= 500) return 'badge-danger-soft';
  if (code >= 400) return 'badge-financial';
  return 'badge-department';
}

function formatRelative(dateStr) {
  if (!dateStr) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000));
  if (diffSec < 60) return `acum ${diffSec}s`;
  const m = Math.floor(diffSec / 60);
  if (m < 60) return `acum ${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `acum ${h}h`;
  return formatDate(dateStr, true);
}

onMounted(async () => {
  await loadActivity(1);
  if (isLive.value) startPolling();
});

onUnmounted(stopPolling);
</script>

<style scoped>
.page-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }
.page-head h2 { font-size: 1.2rem; font-weight: 700; margin-bottom: 2px; }
.page-sub { font-size: 0.78rem; color: var(--text-muted); }
.head-actions { display: flex; gap: 8px; flex-wrap: wrap; }

.live-toggle-btn { display: inline-flex; align-items: center; gap: 6px; }
.live-toggle-btn.is-live { background: rgba(16, 185, 129, 0.14); color: #6ee7b7; border-color: rgba(16, 185, 129, 0.35); }
.live-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--text-muted); }
.live-dot.pulsing { background: #10b981; box-shadow: 0 0 8px #10b981; animation: pulseDot 1.6s infinite; }

@keyframes pulseDot {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.5; transform: scale(1.25); }
}

.kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; margin-bottom: 14px; }
.kpi-card { padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; }
.kpi-label { font-size: 0.68rem; text-transform: uppercase; color: var(--text-muted); font-weight: 600; }
.kpi-value { font-size: 1.3rem; font-weight: 700; font-family: var(--font-display); }
.text-primary { color: var(--primary); }
.text-success { color: #34d399; }
.text-warn { color: #fbbf24; }

.cat-pills-bar { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
.cat-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-default);
  background: var(--bg-surface);
  color: var(--text-secondary);
  font-size: 0.75rem;
  cursor: pointer;
  transition: all 0.15s ease;
}
.cat-pill:hover { border-color: var(--border-strong); color: var(--text-primary); }
.cat-pill.active { background: var(--primary-subtle); border-color: var(--primary-border); color: var(--primary); font-weight: 600; }
.cat-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--text-muted); }
.cat-auth .cat-dot { background: #818cf8; }
.cat-social .cat-dot { background: #38bdf8; }
.cat-events .cat-dot { background: #34d399; }
.cat-community .cat-dot { background: #fbbf24; }
.cat-archive .cat-dot { background: #60a5fa; }
.cat-profile .cat-dot { background: #f472b6; }
.cat-admin .cat-dot { background: #fb7185; }
.cat-count { font-family: var(--font-mono); font-size: 0.68rem; opacity: 0.8; }

.filters-bar { display: flex; gap: 8px; padding: 10px 12px; margin-bottom: 14px; flex-wrap: wrap; }
.filter-search { flex: 1; min-width: 220px; }
.filter-sm { width: 180px; }

.timeline-list { display: flex; flex-direction: column; gap: 6px; }
.empty-panel { padding: 40px; text-align: center; color: var(--text-muted); font-size: 0.85rem; }

.timeline-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.timeline-row:hover { background: var(--bg-surface-elevated); border-color: var(--border-strong); }
.timeline-row.is-failed { border-left: 3px solid var(--danger); }

.tl-indicator { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; background: #71717a; }
.ind-auth { background: #818cf8; }
.ind-social { background: #38bdf8; }
.ind-events { background: #34d399; }
.ind-community { background: #fbbf24; }
.ind-archive { background: #60a5fa; }
.ind-profile { background: #f472b6; }
.ind-admin { background: #fb7185; }

.tl-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.tl-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tl-summary { font-size: 0.84rem; color: var(--text-primary); }
.tl-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 0.72rem; color: var(--text-muted); }
.tl-actor { color: var(--text-secondary); font-weight: 500; }
.tl-route { font-family: var(--font-mono); font-size: 0.7rem; color: #93c5fd; }
.sep { opacity: 0.4; }
.mono { font-family: var(--font-mono); }

.tl-time { font-size: 0.72rem; color: var(--text-muted); font-family: var(--font-mono); white-space: nowrap; flex-shrink: 0; }
.badge-danger-soft { background: rgba(244, 63, 94, 0.16); color: #fb7185; border: 1px solid rgba(244, 63, 94, 0.35); }

.pagination-bar { display: flex; justify-content: center; align-items: center; gap: 12px; margin-top: 14px; }
.page-info { font-size: 0.78rem; color: var(--text-secondary); }

.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.75); display: flex; align-items: center; justify-content: center; z-index: 1000; padding: 16px; }
.modal-dialog { width: 100%; max-width: 640px; max-height: 90vh; overflow-y: auto; background: var(--bg-surface); border: 1px solid var(--border-strong); }
.modal-head { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; border-bottom: 1px solid var(--border-default); }
.modal-body { padding: 18px; display: flex; flex-direction: column; gap: 12px; }
.detail-summary { font-size: 0.92rem; font-weight: 600; }
.detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 10px 12px; background: var(--bg-surface-elevated); border-radius: var(--radius-xs); font-size: 0.78rem; }
.full-col { grid-column: 1 / -1; word-break: break-all; }
.meta-k { font-size: 0.68rem; text-transform: uppercase; font-weight: 700; color: var(--text-muted); margin-right: 4px; }
.json-pre { font-family: var(--font-mono); font-size: 0.72rem; background: var(--bg-app); padding: 12px; border-radius: var(--radius-sm); overflow-x: auto; max-height: 240px; color: #a5b4fc; margin-top: 4px; }

.loading-state { display: flex; flex-direction: column; align-items: center; padding: 50px; gap: 10px; color: var(--text-muted); font-size: 0.8rem; }
.spinner { width: 24px; height: 24px; border: 2px solid rgba(255,255,255,0.1); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.6s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
