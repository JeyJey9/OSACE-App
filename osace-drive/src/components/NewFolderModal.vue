<template>
  <div class="modal-overlay" @click.self="$emit('close')">
    <div class="modal-dialog panel animate-fade-in">
      <div class="modal-head">
        <div class="modal-title-wrap">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-primary">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
            <line x1="12" y1="11" x2="12" y2="17"></line>
            <line x1="9" y1="14" x2="15" y2="14"></line>
          </svg>
          <h3>Director Nou</h3>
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
          <label>Nume Director *</label>
          <input
            type="text"
            v-model="name"
            required
            placeholder="Ex: Proiect_Gala_2026"
            class="input-control"
            autofocus
          />
        </div>

        <div class="form-grid">
          <div class="form-field">
            <label>Categorie</label>
            <select v-model="category" class="input-control">
              <option value="project">Proiect</option>
              <option value="department">Departament</option>
              <option value="governance">Guvernanță</option>
              <option value="financial">Financiar</option>
              <option value="event">Eveniment</option>
              <option value="general">General</option>
            </select>
          </div>

          <div class="form-field">
            <label>Departament (Opțional)</label>
            <select v-model="departmentId" class="input-control">
              <option value="">Fără departament specific</option>
              <option value="Board">Board / Conducere</option>
              <option value="IT">IT</option>
              <option value="HR">HR</option>
              <option value="PR">PR</option>
              <option value="FR">FR</option>
              <option value="Logistica">Logistică</option>
            </select>
          </div>
        </div>

        <div class="form-field">
          <label>Nivel de Acces</label>
          <select v-model="accessMode" class="input-control">
            <option value="verified_members">Membri Verificați O.S.A.C.E. (Implicit)</option>
            <option value="managers_only">Doar Admin &amp; Coordonatori</option>
            <option value="restricted">Privat (Doar utilizatori cu acces explicit)</option>
          </select>
        </div>

        <div class="form-field">
          <label>Status Director (Opțional)</label>
          <div class="status-pills-grid">
            <button
              type="button"
              class="status-choice-pill"
              :class="{ active: status === null }"
              @click="status = null"
            >
              <span class="choice-dot choice-dot-none"></span>
              <span>Fără status</span>
            </button>
            <button
              v-for="opt in FOLDER_STATUS_OPTIONS"
              :key="opt.key"
              type="button"
              class="status-choice-pill"
              :class="{ active: status === opt.key }"
              :style="status === opt.key ? { background: opt.bg, borderColor: opt.border, color: opt.textColor } : {}"
              @click="status = opt.key"
            >
              <span class="choice-dot" :style="{ background: opt.color }"></span>
              <span>{{ opt.label }}</span>
            </button>
          </div>
        </div>

        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" @click="$emit('close')" :disabled="isSubmitting">
            Anulează
          </button>
          <button type="submit" class="btn btn-primary" :disabled="!name.trim() || isSubmitting">
            <span v-if="isSubmitting">Se creează...</span>
            <span v-else>Creează Director</span>
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import api from '../services/api';
import { showToast } from '../stores/toast';
import { FOLDER_STATUS_OPTIONS } from '../utils/folderStatus';

const props = defineProps({
  parentId: {
    type: Number,
    default: null,
  },
  defaultAccessMode: {
    type: String,
    default: 'verified_members',
  },
});

const emit = defineEmits(['close', 'created']);

const name = ref('');
const category = ref('project');
const departmentId = ref('');
const accessMode = ref(props.defaultAccessMode || 'verified_members');
const status = ref(null);
const isSubmitting = ref(false);

watch(category, (val) => {
  if (val === 'financial') {
    accessMode.value = 'restricted';
  }
});

async function handleSubmit() {
  if (!name.value.trim()) return;

  try {
    isSubmitting.value = true;
    const response = await api.post('/archive/folders', {
      name: name.value.trim(),
      parentId: props.parentId,
      category: category.value,
      departmentId: departmentId.value || null,
      accessMode: accessMode.value,
      status: status.value,
    });

    showToast('Directorul a fost creat cu succes.', 'success');
    emit('created', response.data.folder);
    emit('close');
  } catch (err) {
    console.error('Eroare la creare folder:', err);
    showToast(err.response?.data?.error || 'Eroare la crearea folderului.', 'error');
  } finally {
    isSubmitting.value = false;
  }
}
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
  z-index: 999;
  padding: 16px;
}

.modal-dialog {
  width: 100%;
  max-width: 460px;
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

.text-primary {
  color: var(--primary);
}

.modal-body {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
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

.status-pills-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 2px;
}

.status-choice-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid var(--border-default);
  background: var(--bg-surface-elevated);
  color: var(--text-secondary);
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.14s ease;
}

.status-choice-pill:hover {
  border-color: var(--border-strong);
  color: var(--text-primary);
}

.status-choice-pill.active {
  border-color: var(--primary);
  color: var(--text-primary);
}

.choice-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.choice-dot-none {
  border: 1.5px dashed var(--text-muted);
}
</style>
