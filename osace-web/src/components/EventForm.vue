<template>
  <form @submit.prevent="$emit('submit')">
    <div class="form-group">
      <label>Titlu Eveniment</label>
      <input v-model="form.title" type="text" class="input-field" required />
    </div>
    <div class="form-group">
      <label>Categorie</label>
      <select v-model="form.category" class="input-field" required>
        <option value="social">Social</option>
        <option value="proiect">Proiect</option>
        <option value="sedinta">Ședință</option>
      </select>
    </div>
    <div class="form-group">
      <label>Descriere</label>
      <textarea v-model="form.description" class="input-field" rows="3" required></textarea>
    </div>
    <div class="form-group">
      <label>Locație</label>
      <input v-model="form.location" type="text" class="input-field" required />
    </div>
    <div class="form-row">
      <div class="form-group">
        <label>Ore Alocate (Durată)</label>
        <input v-model="form.duration_hours" type="number" step="0.5" min="0.5" class="input-field" required />
      </div>
      <div class="form-group">
        <label>Multiplicator Ore (0.5 – 10)</label>
        <input v-model="form.hours_multiplier" type="number" step="0.25" min="0.5" max="10" class="input-field" required />
      </div>
    </div>
    <div class="multiplier-presets">
      <button
        v-for="preset in MULTIPLIER_PRESETS"
        :key="preset"
        type="button"
        class="preset-chip"
        :class="{ active: Number(form.hours_multiplier) === preset, bonus: preset > 1 }"
        @click="form.hours_multiplier = preset"
      >
        {{ preset > 1 ? `⚡ ${preset}×` : `${preset}×` }}
      </button>
      <span v-if="effectivePreview" class="multiplier-preview">
        ⚡ {{ formatNum(form.duration_hours) }}h × {{ formatNum(form.hours_multiplier) }} = <strong>{{ effectivePreview }} ore</strong>
      </span>
    </div>
    <div class="form-row">
      <div class="form-group">
        <label>Data și Ora de Început</label>
        <input v-model="form.start_time" type="datetime-local" class="input-field" required />
      </div>
      <div class="form-group">
        <label>Data și Ora de Final</label>
        <input v-model="form.end_time" type="datetime-local" class="input-field" required />
      </div>
    </div>
    <div v-if="!isEditMode" class="form-group checkbox-group">
      <label class="checkbox-label">
        <input v-model="form.send_notification" type="checkbox" />
        Anunță voluntarii printr-o notificare push
      </label>
    </div>
    <div class="form-actions">
      <button type="button" class="btn-cancel" @click="$emit('cancel')">Anulează</button>
      <button type="submit" class="btn-primary" :disabled="submitting">
        {{ submitting ? 'Se salvează...' : 'Salvează' }}
      </button>
    </div>
  </form>
</template>

<script setup>
import { computed } from 'vue';

const MULTIPLIER_PRESETS = [1, 1.5, 2, 3];

const props = defineProps({
  form: { type: Object, required: true },
  submitting: { type: Boolean, default: false },
  isEditMode: { type: Boolean, default: false }
});
defineEmits(['submit', 'cancel']);

const formatNum = (val) => {
  const n = Number(val);
  if (!Number.isFinite(n)) return '0';
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(r);
};

const effectivePreview = computed(() => {
  const dur = Number(props.form.duration_hours);
  const mult = Number(props.form.hours_multiplier);
  if (!Number.isFinite(dur) || dur <= 0 || !Number.isFinite(mult) || mult === 1 || mult < 0.5 || mult > 10) {
    return null;
  }
  return formatNum(dur * mult);
});
</script>

<style scoped>
.form-group {
  margin-bottom: 1.25rem;
}

.form-group label {
  display: block;
  margin-bottom: 0.4rem;
  color: var(--color-text-secondary);
  font-size: 0.9rem;
}

.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
}

.form-actions {
  display: flex;
  gap: 1rem;
  margin-top: 1.5rem;
}

.form-actions .btn-primary {
  flex: 1;
  padding: 0.75rem;
  font-weight: 600;
}

.btn-cancel {
  flex: 0 0 auto;
  padding: 0.75rem 1.25rem;
  background: transparent;
  border: 1px solid var(--border-color);
  color: var(--color-text-secondary);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-cancel:hover {
  background: rgba(255,255,255,0.05);
  color: var(--color-text-primary);
}

textarea.input-field {
  resize: vertical;
}

.checkbox-group {
  margin-top: 1rem;
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.95rem;
  color: var(--color-text-primary);
  cursor: pointer;
}

.checkbox-label input[type="checkbox"] {
  width: 1.2rem;
  height: 1.2rem;
  cursor: pointer;
  accent-color: var(--color-primary);
}

.multiplier-presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-top: -0.5rem;
  margin-bottom: 1.25rem;
}

.preset-chip {
  padding: 0.3rem 0.75rem;
  border-radius: 8px;
  border: 1px solid var(--border-color);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}

.preset-chip:hover {
  border-color: var(--color-primary);
  color: var(--color-text-primary);
}

.preset-chip.active {
  background: rgba(59, 130, 246, 0.18);
  border-color: var(--color-primary);
  color: #60a5fa;
}

.preset-chip.active.bonus {
  background: rgba(245, 158, 11, 0.2);
  border-color: #f59e0b;
  color: #fbbf24;
}

.multiplier-preview {
  margin-left: auto;
  font-size: 0.82rem;
  font-weight: 600;
  color: #fbbf24;
  background: rgba(245, 158, 11, 0.14);
  border: 1px solid rgba(245, 158, 11, 0.4);
  padding: 0.28rem 0.7rem;
  border-radius: 8px;
}
</style>
