<template>
  <div class="modal-overlay" @click.self="$emit('close')">
    <div class="modal-dialog panel animate-fade-in">
      <div class="modal-head">
        <div class="modal-title-wrap">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-primary">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
          </svg>
          <h3>Editare / Mutare Document</h3>
        </div>
        <button class="btn btn-ghost btn-sm btn-icon-only" @click="$emit('close')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      <form @submit.prevent="handleSubmit" class="modal-body">
        <div class="form-field">
          <label>Nume Document *</label>
          <input type="text" v-model="name" required class="input-control" autofocus />
        </div>

        <div class="form-grid">
          <div class="form-field">
            <label>Categorie</label>
            <select v-model="category" class="input-control">
              <option value="general">General</option>
              <option value="governance">Guvernanță</option>
              <option value="department">Departament</option>
              <option value="project">Proiect</option>
              <option value="event">Eveniment</option>
              <option value="financial">Financiar</option>
              <option value="export">Export</option>
            </select>
          </div>

          <div class="form-field">
            <label>An Academic</label>
            <input type="text" v-model="academicYear" placeholder="Ex: 2026-2027" class="input-control" />
          </div>
        </div>

        <div class="form-field">
          <label>Director Destinație</label>
          <FolderPicker
            v-model="folderId"
            :folders="availableFolders"
            :current-folder-id="doc.folder_id ?? null"
            :loading="isLoadingFolders"
          />
        </div>

        <div class="form-field">
          <label>Tag-uri (separate prin virgulă)</label>
          <input type="text" v-model="tagsText" placeholder="statut, raport" class="input-control" />
        </div>

        <div class="form-field">
          <label>Descriere</label>
          <textarea v-model="description" rows="3" class="input-control" placeholder="Note despre document..."></textarea>
        </div>

        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" @click="$emit('close')" :disabled="isSubmitting">
            Anulează
          </button>
          <button type="submit" class="btn btn-primary" :disabled="!name.trim() || isSubmitting">
            {{ isSubmitting ? 'Se salvează...' : 'Salvează Modificările' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import api from '../services/api';
import { showToast } from '../stores/toast';
import FolderPicker from './FolderPicker.vue';

const props = defineProps({
  doc: { type: Object, required: true },
  foldersList: { type: Array, default: () => [] },
});

const emit = defineEmits(['close', 'updated']);

const name = ref(props.doc.name || '');
const category = ref(props.doc.category || 'general');
const academicYear = ref(props.doc.academic_year || '');
const folderId = ref(props.doc.folder_id ?? null);
const tagsText = ref(Array.isArray(props.doc.tags) ? props.doc.tags.join(', ') : '');
const description = ref(props.doc.description || '');
const availableFolders = ref([...props.foldersList]);
const isLoadingFolders = ref(true);
const isSubmitting = ref(false);

async function loadFolderChoices() {
  isLoadingFolders.value = true;
  try {
    const res = await api.get('/archive/folders', { params: { all: 'true', uploadable: 'true' } });
    const tree = Array.isArray(res.data) ? res.data : [];
    const seen = new Set(tree.map((f) => f.id));

    const combined = [...tree];
    for (const f of props.foldersList) {
      if (f?.id && !seen.has(f.id)) {
        seen.add(f.id);
        combined.push(f);
      }
    }
    if (props.doc.folder_id && !seen.has(props.doc.folder_id)) {
      combined.push({
        id: props.doc.folder_id,
        name: props.doc.folder_name || `Director #${props.doc.folder_id}`,
        logical_path: props.doc.folder_path || props.doc.folder_name || `Director #${props.doc.folder_id}`,
        depth: 0,
      });
    }
    availableFolders.value = combined;
  } catch {
  } finally {
    isLoadingFolders.value = false;
  }
}

async function handleSubmit() {
  if (!name.value.trim()) return;
  isSubmitting.value = true;
  try {
    const res = await api.put(`/archive/documents/${props.doc.id}`, {
      name: name.value.trim(),
      category: category.value,
      academicYear: academicYear.value.trim() || null,
      folderId: folderId.value,
      tags: tagsText.value,
      description: description.value.trim() || null,
    });
    showToast('Documentul a fost actualizat.', 'success');
    emit('updated', res.data.document);
    emit('close');
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la actualizarea documentului.', 'error');
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(loadFolderChoices);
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
  z-index: 1000;
  padding: 16px;
}

.modal-dialog {
  width: 100%;
  max-width: 500px;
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

.text-primary { color: var(--primary); }

.modal-body {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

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

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}
</style>
