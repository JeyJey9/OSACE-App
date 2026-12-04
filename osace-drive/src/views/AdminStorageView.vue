<template>
  <AppShell>
    <div class="page-head">
      <div>
        <h2>Analiză Stocare &amp; Duplicate</h2>
        <p class="page-sub">Distribuția spațiului pe categorii, departamente, cele mai mari fișiere și detecție SHA-256.</p>
      </div>
      <button class="btn btn-secondary btn-sm" @click="loadAnalytics" :disabled="isLoading">
        Reîmprospătează
      </button>
    </div>

    <div v-if="isLoading" class="loading-state">
      <div class="spinner"></div>
      <span>Se analizează arhiva...</span>
    </div>

    <div v-else-if="data" class="analytics-wrap">
      <!-- KPIs -->
      <div class="kpi-grid">
        <div class="kpi-card panel">
          <span class="kpi-label">Fișiere Active</span>
          <strong class="kpi-value">{{ data.totalFiles }}</strong>
        </div>
        <div class="kpi-card panel">
          <span class="kpi-label">Spațiu Activ Total</span>
          <strong class="kpi-value">{{ formatBytes(data.totalBytes) }}</strong>
        </div>
        <div class="kpi-card panel">
          <span class="kpi-label">În Coșul de Reciclare</span>
          <strong class="kpi-value">{{ data.trashFiles }} ({{ formatBytes(data.trashBytes) }})</strong>
        </div>
        <div class="kpi-card panel">
          <span class="kpi-label">Grupuri Duplicate (SHA-256)</span>
          <strong class="kpi-value" :class="{ 'text-warn': data.duplicates.length > 0 }">{{ data.duplicates.length }}</strong>
        </div>
      </div>

      <!-- Breakdown Grid -->
      <div class="breakdown-grid">
        <div class="panel b-card">
          <h3>Pe Categorii</h3>
          <div v-for="row in data.byCategory" :key="row.label" class="bar-row">
            <div class="bar-head">
              <span>{{ row.label }} ({{ row.count }})</span>
              <span class="mono">{{ formatBytes(row.bytes) }}</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" :style="{ width: pctOfTotal(row.bytes) + '%' }"></div>
            </div>
          </div>
        </div>

        <div class="panel b-card">
          <h3>Pe Departamente</h3>
          <div v-for="row in data.byDepartment" :key="row.label" class="bar-row">
            <div class="bar-head">
              <span>{{ row.label }} ({{ row.count }})</span>
              <span class="mono">{{ formatBytes(row.bytes) }}</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill fill-dept" :style="{ width: pctOfTotal(row.bytes) + '%' }"></div>
            </div>
          </div>
        </div>

        <div class="panel b-card">
          <h3>Pe Ani Academici</h3>
          <div v-for="row in data.byAcademicYear" :key="row.label" class="bar-row">
            <div class="bar-head">
              <span>{{ row.label }} ({{ row.count }})</span>
              <span class="mono">{{ formatBytes(row.bytes) }}</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill fill-year" :style="{ width: pctOfTotal(row.bytes) + '%' }"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Duplicates -->
      <section class="panel section-card" v-if="data.duplicates.length > 0">
        <h3>Fișiere Duplicate Detectate (același SHA-256)</h3>
        <div class="dup-list">
          <div v-for="dup in data.duplicates" :key="dup.checksum_sha256" class="dup-group">
            <div class="dup-head">
              <code>SHA256: {{ dup.checksum_sha256.slice(0, 16) }}...</code>
              <span>{{ dup.copies }} copii • {{ formatBytes(dup.wasted_bytes) }} irosiți</span>
            </div>
            <div class="dup-copies">
              <div v-for="copy in dup.documents" :key="copy.id" class="dup-copy-row">
                <span>
                  <router-link v-if="copy.folder_id" :to="`/folder/${copy.folder_id}`" class="folder-link">
                    {{ copy.folder_name || `Folder #${copy.folder_id}` }}
                  </router-link>
                  <span v-else class="text-muted">Rădăcină</span>
                  / <strong>{{ copy.name }}</strong>
                </span>
                <button class="btn btn-ghost btn-sm text-danger" @click="softDeleteCopy(copy)">
                  Mută în Coș
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Top 20 Largest Files -->
      <section class="panel section-card">
        <h3>Top 20 Cele Mai Mari Fișiere</h3>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Fișier</th>
                <th>Director</th>
                <th>Categorie</th>
                <th>Dimensiune</th>
                <th>Încărcat de</th>
                <th>Acțiuni</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="f in data.largestFiles" :key="f.id">
                <td><strong>{{ f.name }}</strong></td>
                <td>
                  <router-link v-if="f.folder_id" :to="`/folder/${f.folder_id}`" class="folder-link">{{ f.folder_name }}</router-link>
                  <span v-else class="text-muted">Rădăcină</span>
                </td>
                <td><span class="badge badge-general">{{ f.category || 'general' }}</span></td>
                <td class="mono">{{ formatBytes(f.size_bytes) }}</td>
                <td>{{ f.uploaded_by_name || '—' }}</td>
                <td>
                  <button class="btn btn-ghost btn-sm text-danger" @click="softDeleteCopy(f)">Șterge</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  </AppShell>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import AppShell from '../components/AppShell.vue';
import api from '../services/api';
import { showToast } from '../stores/toast';
import { formatBytes } from '../utils/formatters';

const data = ref(null);
const isLoading = ref(true);

async function loadAnalytics() {
  isLoading.value = true;
  try {
    const res = await api.get('/admin/ops/storage-analytics');
    data.value = res.data;
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la analiza stocării.', 'error');
  } finally {
    isLoading.value = false;
  }
}

function pctOfTotal(bytes) {
  if (!data.value?.totalBytes || data.value.totalBytes <= 0) return 0;
  return Math.max(2, Math.min(100, Math.round((Number(bytes) / Number(data.value.totalBytes)) * 100)));
}

async function softDeleteCopy(doc) {
  if (!confirm(`Muți fișierul „${doc.name}” în Coșul de Reciclare?`)) return;
  try {
    await api.delete(`/archive/documents/${doc.id}`);
    showToast('Fișier mutat în Coșul de Reciclare.', 'success');
    await loadAnalytics();
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la ștergere.', 'error');
  }
}

onMounted(loadAnalytics);
</script>

<style scoped>
.page-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px; }
.page-head h2 { font-size: 1.2rem; font-weight: 700; margin-bottom: 2px; }
.page-sub { font-size: 0.78rem; color: var(--text-muted); }

.analytics-wrap { display: flex; flex-direction: column; gap: 16px; }
.kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; }
.kpi-card { padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; }
.kpi-label { font-size: 0.68rem; text-transform: uppercase; color: var(--text-muted); font-weight: 600; }
.kpi-value { font-size: 1.2rem; font-weight: 700; }
.text-warn { color: #fbbf24; }

.breakdown-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.b-card { padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
.b-card h3 { font-size: 0.9rem; font-weight: 600; }
.bar-row { display: flex; flex-direction: column; gap: 4px; font-size: 0.78rem; }
.bar-head { display: flex; justify-content: space-between; }
.bar-track { height: 5px; background: rgba(255,255,255,0.08); border-radius: var(--radius-full); overflow: hidden; }
.bar-fill { height: 100%; background: var(--primary); }
.fill-dept { background: #10b981; }
.fill-year { background: #a855f7; }
.mono { font-family: var(--font-mono); font-size: 0.74rem; color: var(--text-secondary); }

.section-card { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.section-card h3 { font-size: 0.95rem; font-weight: 600; }

.dup-list { display: flex; flex-direction: column; gap: 10px; }
.dup-group { padding: 10px 12px; background: var(--bg-surface-elevated); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); }
.dup-head { display: flex; justify-content: space-between; font-size: 0.75rem; color: var(--text-muted); margin-bottom: 6px; }
.dup-copy-row { display: flex; justify-content: space-between; align-items: center; padding: 4px 0; font-size: 0.8rem; border-top: 1px solid var(--border-subtle); }

.table-wrap { overflow-x: auto; }
.data-table { width: 100%; border-collapse: collapse; font-size: 0.8rem; text-align: left; }
.data-table th { padding: 8px 10px; border-bottom: 1px solid var(--border-default); font-size: 0.65rem; text-transform: uppercase; color: var(--text-muted); }
.data-table td { padding: 8px 10px; border-bottom: 1px solid var(--border-subtle); }
.folder-link { color: var(--primary); text-decoration: none; }
.text-danger { color: #fb7185; }
.text-muted { color: var(--text-muted); }

.loading-state { display: flex; flex-direction: column; align-items: center; padding: 50px; gap: 10px; color: var(--text-muted); font-size: 0.8rem; }
.spinner { width: 24px; height: 24px; border: 2px solid rgba(255,255,255,0.1); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.6s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
