<template>
  <!-- GRID CARD MODE -->
  <div
    v-if="viewMode === 'grid'"
    class="doc-grid-card"
    :class="{ 'is-selected': selected, 'is-downloading': isDownloading, 'is-doc-draggable': draggableDoc }"
    :draggable="draggableDoc"
    @dragstart="onDragStart"
    @dragend="$emit('doc-drag-end')"
    @click="$emit('inspect', doc)"
  >
    <div class="grid-card-top">
      <div class="grid-top-left">
        <label v-if="selectable" class="select-box" @click.stop>
          <input type="checkbox" :checked="selected" @change="$emit('toggle-select', doc)" />
        </label>
        <div class="doc-icon-badge" :class="'type-' + fileCategory">
          <span class="ext-label">{{ formatExtension(doc.file_extension) }}</span>
        </div>
      </div>
      <span v-if="doc.version && doc.version > 1" class="badge badge-project">v{{ doc.version }}</span>
    </div>

    <div
      v-if="showThumbPreview"
      class="grid-thumb-box"
      @click.stop="$emit('preview', doc)"
      title="Deschide previzualizarea"
    >
      <img
        :src="resolvedThumbnailUrl"
        :alt="doc.name"
        class="grid-thumb-img"
        loading="lazy"
        @error="thumbError = true"
      />
      <span v-if="fileCategory === 'video'" class="thumb-play-badge" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <polygon points="6 4 20 12 6 20 6 4"></polygon>
        </svg>
      </span>
    </div>

    <div class="grid-card-body">
      <div class="doc-name grid-doc-name" :title="doc.name">{{ doc.name }}</div>
      <div class="grid-meta">
        <span>{{ formatBytes(doc.size_bytes) }}</span>
        <span class="sep">•</span>
        <span>{{ formatDate(doc.created_at, false) }}</span>
      </div>
      <div class="grid-badges" v-if="doc.department_id || doc.academic_year">
        <span v-if="doc.department_id" class="badge badge-department">{{ doc.department_id }}</span>
        <span v-if="doc.academic_year" class="badge badge-general">{{ doc.academic_year }}</span>
      </div>
    </div>

    <div class="grid-card-foot" @click.stop>
      <div class="grid-icon-actions">
        <button class="btn btn-ghost btn-sm btn-icon-only" title="Previzualizează" @click="$emit('preview', doc)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
            <circle cx="12" cy="12" r="3"></circle>
          </svg>
        </button>
        <button v-if="canShare" class="btn btn-ghost btn-sm btn-icon-only" title="Partajează link" @click="$emit('share', doc)">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="18" cy="5" r="3"></circle>
            <circle cx="6" cy="12" r="3"></circle>
            <circle cx="18" cy="19" r="3"></circle>
            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
            <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
          </svg>
        </button>
        <button v-if="canCopy" class="btn btn-ghost btn-sm btn-icon-only" title="Copiază în folder" @click="$emit('copy', doc)">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
          </svg>
        </button>
        <button v-if="canMove" class="btn btn-ghost btn-sm btn-icon-only" title="Mută în folder" @click="$emit('move', doc)">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
            <path d="M12 11l3 3-3 3"></path>
            <path d="M9 14h6"></path>
          </svg>
        </button>
        <button v-if="canEdit" class="btn btn-ghost btn-sm btn-icon-only" title="Editează Document" @click="$emit('edit', doc)">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
          </svg>
        </button>
        <button v-if="canDelete" class="btn btn-ghost btn-sm btn-icon-only text-danger" title="Șterge" @click="$emit('delete', doc)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
        </button>
      </div>

      <button class="btn btn-secondary btn-sm" :disabled="isDownloading" @click="handleDownload">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
          <polyline points="7 10 12 15 17 10"></polyline>
          <line x1="12" y1="15" x2="12" y2="3"></line>
        </svg>
        <span>{{ isDownloading ? '...' : 'Descarcă' }}</span>
      </button>
    </div>
  </div>

  <!-- LIST ROW MODE -->
  <div
    v-else
    class="doc-row"
    :class="{ 'is-downloading': isDownloading, 'is-selected': selected, 'is-doc-draggable': draggableDoc }"
    :draggable="draggableDoc"
    @dragstart="onDragStart"
    @dragend="$emit('doc-drag-end')"
  >
    <label v-if="selectable" class="select-box" @click.stop>
      <input type="checkbox" :checked="selected" @change="$emit('toggle-select', doc)" />
    </label>

    <div class="doc-icon-badge" :class="'type-' + fileCategory">
      <span class="ext-label">{{ formatExtension(doc.file_extension) }}</span>
    </div>

    <div class="doc-info" @click="$emit('inspect', doc)">
      <div class="doc-name-line">
        <span class="doc-name" :title="doc.name">{{ doc.name }}</span>
      </div>

      <div class="doc-meta-line">
        <span>{{ formatBytes(doc.size_bytes) }}</span>
        <span class="sep">•</span>
        <span v-if="doc.uploaded_by_name">De {{ doc.uploaded_by_name }}</span>
        <span v-if="doc.uploaded_by_name" class="sep">•</span>
        <span>{{ formatDate(doc.created_at, false) }}</span>
        <span v-if="doc.version && doc.version > 1" class="badge badge-project">v{{ doc.version }}</span>
        <span v-if="doc.academic_year" class="badge badge-general">{{ doc.academic_year }}</span>
        <span v-if="doc.department_id" class="badge badge-department">{{ doc.department_id }}</span>
        <template v-if="doc.tags && doc.tags.length > 0">
          <span v-for="tag in doc.tags" :key="tag" class="doc-tag">#{{ tag }}</span>
        </template>
      </div>
    </div>

    <div class="doc-actions">
      <div class="secondary-actions">
        <button
          class="btn btn-ghost btn-sm btn-icon-only"
          title="Previzualizează"
          @click.stop="$emit('preview', doc)"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
            <circle cx="12" cy="12" r="3"></circle>
          </svg>
        </button>

        <button
          class="btn btn-ghost btn-sm btn-icon-only"
          title="Detalii, Versiuni & Integritate"
          @click.stop="$emit('inspect', doc)"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="16" x2="12" y2="12"></line>
            <line x1="12" y1="8" x2="12.01" y2="8"></line>
          </svg>
        </button>

        <button
          v-if="canShare"
          class="btn btn-ghost btn-sm btn-icon-only"
          title="Partajează link"
          @click.stop="$emit('share', doc)"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="18" cy="5" r="3"></circle>
            <circle cx="6" cy="12" r="3"></circle>
            <circle cx="18" cy="19" r="3"></circle>
            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
            <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
          </svg>
        </button>

        <button
          v-if="canCopy"
          class="btn btn-ghost btn-sm btn-icon-only"
          title="Copiază în folder"
          @click.stop="$emit('copy', doc)"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
          </svg>
        </button>

        <button
          v-if="canMove"
          class="btn btn-ghost btn-sm btn-icon-only"
          title="Mută în folder"
          @click.stop="$emit('move', doc)"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
            <path d="M12 11l3 3-3 3"></path>
            <path d="M9 14h6"></path>
          </svg>
        </button>

        <button
          v-if="canEdit"
          class="btn btn-ghost btn-sm btn-icon-only"
          title="Editează Document"
          @click.stop="$emit('edit', doc)"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
          </svg>
        </button>

        <a
          v-if="isAdmin && doc.drive_web_view_link"
          :href="doc.drive_web_view_link"
          target="_blank"
          rel="noopener noreferrer"
          class="btn btn-ghost btn-sm btn-icon-only"
          title="Deschide în Google Drive (Admin)"
          @click.stop
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
            <polyline points="15 3 21 3 21 9"></polyline>
            <line x1="10" y1="14" x2="21" y2="3"></line>
          </svg>
        </a>

        <button
          v-if="canDelete"
          class="btn btn-ghost btn-sm btn-icon-only text-danger"
          title="Șterge document"
          @click.stop="$emit('delete', doc)"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
        </button>
      </div>

      <button
        class="btn btn-secondary btn-sm"
        :disabled="isDownloading"
        @click.stop="handleDownload"
        title="Descarcă pe calculator"
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
          <polyline points="7 10 12 15 17 10"></polyline>
          <line x1="12" y1="15" x2="12" y2="3"></line>
        </svg>
        <span>{{ isDownloading ? 'Se descarcă...' : 'Descarcă' }}</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { useAuth } from '../stores/auth';
import { showToast } from '../stores/toast';
import { formatBytes, formatDate, downloadDocument, parseBlobError, buildApiUrl } from '../utils/formatters';

const props = defineProps({
  doc: { type: Object, required: true },
  canDelete: { type: Boolean, default: false },
  canEdit: { type: Boolean, default: false },
  canMove: { type: Boolean, default: false },
  canCopy: { type: Boolean, default: false },
  canShare: { type: Boolean, default: false },
  viewMode: { type: String, default: 'list' },
  selectable: { type: Boolean, default: false },
  selected: { type: Boolean, default: false },
  thumbnailUrl: { type: String, default: '' },
  draggableDoc: { type: Boolean, default: false },
});

const emit = defineEmits(['inspect', 'preview', 'share', 'delete', 'edit', 'move', 'copy', 'toggle-select', 'doc-drag-start', 'doc-drag-end']);

const { isAdmin } = useAuth();
const isDownloading = ref(false);
const thumbError = ref(false);

const fileCategory = computed(() => getFileCategory(props.doc?.file_extension));
const resolvedThumbnailUrl = computed(() => (props.thumbnailUrl ? buildApiUrl(props.thumbnailUrl) : ''));
const showThumbPreview = computed(
  () =>
    props.viewMode === 'grid' &&
    Boolean(resolvedThumbnailUrl.value) &&
    !thumbError.value &&
    ['image', 'video', 'pdf', 'design'].includes(fileCategory.value)
);

watch(
  () => props.thumbnailUrl,
  () => {
    thumbError.value = false;
  }
);

function onDragStart(e) {
  if (!props.draggableDoc) return;
  emit('doc-drag-start', { event: e, doc: props.doc });
}

function formatExtension(ext) {
  if (!ext) return 'DOC';
  const clean = ext.replace('.', '').toUpperCase();
  return clean.length > 4 ? clean.substring(0, 4) : clean;
}

function getFileCategory(ext) {
  if (!ext) return 'generic';
  const clean = ext.toLowerCase().replace('.', '');
  if (['pdf'].includes(clean)) return 'pdf';
  if (['doc', 'docx'].includes(clean)) return 'word';
  if (['xls', 'xlsx', 'csv'].includes(clean)) return 'excel';
  if (['ppt', 'pptx'].includes(clean)) return 'ppt';
  if (['zip', 'rar', '7z', 'gz'].includes(clean)) return 'archive';
  if (['png', 'jpg', 'jpeg', 'webp', 'svg', 'heic', 'heif'].includes(clean)) return 'image';
  if (['mp4', 'mov', 'mkv', 'avi', 'webm', 'm4v'].includes(clean)) return 'video';
  if (['mp3', 'wav', 'flac', 'aac', 'm4a'].includes(clean)) return 'audio';
  if (['psd', 'ai', 'prproj', 'aep', 'indd', 'eps', 'tif', 'tiff', 'dng', 'cr2', 'cr3', 'nef', 'arw', 'raf', 'orf'].includes(clean)) return 'design';
  return 'generic';
}

async function handleDownload() {
  try {
    isDownloading.value = true;
    await downloadDocument(props.doc);
  } catch (err) {
    showToast(await parseBlobError(err, 'Nu s-a putut descărca documentul.'), 'error');
  } finally {
    isDownloading.value = false;
  }
}
</script>

<style scoped>
.doc-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  transition: all 0.15s ease;
}

.doc-row:hover {
  background: var(--bg-surface-elevated);
  border-color: var(--border-strong);
}

.doc-row.is-selected,
.doc-grid-card.is-selected {
  border-color: var(--primary);
  background: rgba(59, 130, 246, 0.06);
}

.select-box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  opacity: 0.45;
  transition: opacity 0.15s ease;
}

.doc-row:hover .select-box,
.doc-row.is-selected .select-box,
.doc-grid-card:hover .select-box,
.doc-grid-card.is-selected .select-box {
  opacity: 1;
}

.select-box input {
  width: 14px;
  height: 14px;
  accent-color: var(--primary);
  cursor: pointer;
}

.doc-icon-badge {
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-xs);
  flex-shrink: 0;
  font-weight: 700;
  font-size: 0.625rem;
  letter-spacing: 0.04em;
  font-family: var(--font-mono);
}

.type-pdf { background: rgba(244, 63, 94, 0.1); color: #fb7185; border: 1px solid rgba(244, 63, 94, 0.2); }
.type-word { background: rgba(59, 130, 246, 0.1); color: #60a5fa; border: 1px solid rgba(59, 130, 246, 0.2); }
.type-excel { background: rgba(16, 185, 129, 0.1); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.2); }
.type-ppt { background: rgba(245, 158, 11, 0.1); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.2); }
.type-archive { background: rgba(168, 85, 247, 0.1); color: #c084fc; border: 1px solid rgba(168, 85, 247, 0.2); }
.type-image { background: rgba(236, 72, 153, 0.1); color: #f472b6; border: 1px solid rgba(236, 72, 153, 0.2); }
.type-video { background: rgba(139, 92, 246, 0.12); color: #a78bfa; border: 1px solid rgba(139, 92, 246, 0.25); }
.type-audio { background: rgba(6, 182, 212, 0.12); color: #22d3ee; border: 1px solid rgba(6, 182, 212, 0.25); }
.type-design { background: rgba(249, 115, 22, 0.12); color: #fb923c; border: 1px solid rgba(249, 115, 22, 0.25); }
.type-generic { background: rgba(113, 113, 122, 0.1); color: #a1a1aa; border: 1px solid rgba(113, 113, 122, 0.2); }

.doc-info {
  flex: 1;
  min-width: 0;
  cursor: pointer;
}

.doc-name-line {
  margin-bottom: 4px;
}

.doc-name {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--text-primary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  word-break: normal;
  overflow-wrap: break-word;
  line-height: 1.35;
}

.doc-name:hover {
  color: var(--primary);
}

.doc-meta-line {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.7rem;
  color: var(--text-muted);
  flex-wrap: wrap;
}

.sep { opacity: 0.4; }
.doc-tag { color: #a5b4fc; font-size: 0.6875rem; }

.doc-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.secondary-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  opacity: 0.55;
  transition: opacity 0.15s ease;
}

.doc-row:hover .secondary-actions {
  opacity: 1;
}

.text-danger:hover {
  color: var(--danger);
  background: var(--danger-subtle);
}

/* GRID CARD STYLES */
.doc-grid-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 12px;
  padding: 14px;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.15s ease;
}

.doc-grid-card:hover {
  background: var(--bg-surface-elevated);
  border-color: var(--border-strong);
  transform: translateY(-1px);
}

.grid-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.grid-top-left {
  display: flex;
  align-items: center;
  gap: 8px;
}

.grid-card-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.grid-doc-name {
  min-height: 2.2em;
}

.grid-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.7rem;
  color: var(--text-muted);
}

.grid-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.grid-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid var(--border-subtle);
}

.grid-icon-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 1px;
}

.is-doc-draggable {
  cursor: grab;
}

.grid-thumb-box {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 10;
  border-radius: var(--radius-xs);
  overflow: hidden;
  background: #0d0e12;
  border: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
}

.grid-thumb-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.thumb-play-badge {
  position: absolute;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.25);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  padding-left: 2px;
}

@media (max-width: 768px) {
  .secondary-actions { opacity: 1; }
  .doc-row { padding: 10px; gap: 10px; }
  .doc-actions .btn span { display: none; }
  .doc-actions .btn { padding: 6px; }
}
</style>
