<template>
  <div class="modal-overlay preview-overlay" @click.self="$emit('close')">
    <div class="preview-dialog panel animate-fade-in">
      <div class="preview-header">
        <div class="preview-title-wrap">
          <div class="file-type-pill" :class="'type-' + getFileCategory(doc.file_extension)">
            {{ (doc.file_extension || 'DOC').replace('.', '').toUpperCase() }}
          </div>
          <div class="preview-title-meta">
            <h3 :title="doc.name">{{ doc.name }}</h3>
            <span class="preview-sub">
              {{ formatBytes(doc.size_bytes) }} • {{ formatDate(doc.captured_at || doc.created_at, Boolean(doc.captured_at)) }}
              <template v-if="hasCarousel"> • {{ currentIndex + 1 }} / {{ items.length }}</template>
            </span>
          </div>
        </div>

        <div class="preview-actions">
          <div
            v-if="fileType === 'video' && !isLoading && fastPreviewUrl"
            class="quality-switch"
            title="Comută între preview-ul rapid 480p (cache server) și fișierul original"
          >
            <button
              type="button"
              class="quality-pill"
              :class="{ active: videoQuality === 'fast' }"
              @click="switchVideoQuality('fast')"
            >
              480p Rapid
            </button>
            <button
              type="button"
              class="quality-pill"
              :class="{ active: videoQuality === 'original' }"
              @click="switchVideoQuality('original')"
            >
              Original
            </button>
          </div>

          <button
            v-else-if="fileType === 'video' && !isLoading && !isPublicMode && fastPreviewAvailable"
            type="button"
            class="btn btn-ghost btn-sm fast-preview-btn"
            :disabled="fastPreviewStatus === 'queued' || fastPreviewStatus === 'processing'"
            @click="requestFastVideoPreview"
            title="Generează o versiune comprimată 480p (se salvează în cache pe server pentru încărcare instant)"
          >
            <span v-if="fastPreviewStatus === 'processing'" class="btn-inline-status">
              <span class="spinner spinner-xs"></span>
              <span>Se generează 480p...</span>
            </span>
            <span v-else-if="fastPreviewStatus === 'queued'" class="btn-inline-status">
              <span class="spinner spinner-xs"></span>
              <span>În coadă ({{ fastQueuePosition ? `#${fastQueuePosition}` : '...' }})</span>
            </span>
            <span v-else>Preview 480p (Rapid)</span>
          </button>

          <button
            v-if="fileType === 'image' && !isLoading && !errorMessage"
            type="button"
            class="btn btn-ghost btn-sm desktop-only"
            @click="isZoomed = !isZoomed"
            :title="isZoomed ? 'Potrivește în ecran' : 'Zoom 100%'"
          >
            {{ isZoomed ? 'Fit' : 'Zoom 100%' }}
          </button>

          <button
            v-if="canDownloadDoc"
            class="btn btn-secondary btn-sm"
            @click="handleDownload"
            title="Descarcă pe dispozitiv"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="7 10 12 15 17 10"></polyline>
              <line x1="12" y1="15" x2="12" y2="3"></line>
            </svg>
            <span class="desktop-only">Descarcă</span>
          </button>

          <a
            v-if="!isPublicMode && isAdmin && doc.drive_web_view_link"
            :href="doc.drive_web_view_link"
            target="_blank"
            rel="noopener noreferrer"
            class="btn btn-ghost btn-sm btn-icon-only desktop-only"
            title="Deschide în Google Drive (Admin)"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
              <polyline points="15 3 21 3 21 9"></polyline>
              <line x1="10" y1="14" x2="21" y2="3"></line>
            </svg>
          </a>

          <button class="btn btn-ghost btn-sm btn-icon-only close-btn" @click="$emit('close')" title="Închide previzualizarea (Esc)">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
      </div>

      <div class="preview-body">
        <!-- Lightbox Prev / Next Navigation -->
        <button
          v-if="hasPrev"
          type="button"
          class="lightbox-nav lightbox-prev"
          title="Anteriorul (←)"
          @click.stop="goPrev"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <polyline points="15 18 9 12 15 6"></polyline>
          </svg>
        </button>

        <button
          v-if="hasNext"
          type="button"
          class="lightbox-nav lightbox-next"
          title="Următorul (→)"
          @click.stop="goNext"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <polyline points="9 18 15 12 9 6"></polyline>
          </svg>
        </button>

        <div v-if="isLoading" class="preview-loading">
          <div class="spinner"></div>
          <span>Se generează previzualizarea...</span>
        </div>

        <div v-else-if="errorMessage" class="preview-error">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
          <h4>Nu s-a putut genera previzualizarea</h4>
          <p>{{ errorMessage }}</p>
          <div class="preview-error-actions">
            <button
              v-if="fileType === 'video' && !isPublicMode && fastPreviewAvailable && !fastPreviewUrl"
              type="button"
              class="btn btn-secondary btn-sm"
              :disabled="fastPreviewStatus === 'queued' || fastPreviewStatus === 'processing'"
              @click="requestFastVideoPreview"
            >
              {{
                fastPreviewStatus === 'processing'
                  ? 'Se generează 480p...'
                  : fastPreviewStatus === 'queued'
                    ? `În coadă (#${fastQueuePosition || 1})...`
                    : 'Generează Preview 480p (Compatibil Browser)'
              }}
            </button>
            <button v-if="canDownloadDoc" class="btn btn-primary btn-sm" @click="handleDownload">Descarcă Fișierul Direct</button>
          </div>
        </div>

        <div v-else-if="fileType === 'pdf' && !isMobile" class="preview-container pdf-container">
          <object :data="mediaSrc" type="application/pdf" class="preview-iframe">
            <iframe :src="mediaSrc" class="preview-iframe" title="PDF Preview"></iframe>
          </object>
        </div>

        <div v-else-if="fileType === 'pdf' && isMobile" class="preview-fallback mobile-pdf-card">
          <div class="fallback-icon-box type-pdf">
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
            </svg>
          </div>
          <h4>{{ doc.name }}</h4>
          <p>Dispozitivele mobile deschid documentele PDF în cititorul nativ al telefonului.</p>
          <div class="mobile-pdf-actions">
            <button class="btn btn-primary btn-full" @click="openNativePdf">Deschide PDF pe Ecran Complet</button>
            <button v-if="canDownloadDoc" class="btn btn-secondary btn-full" @click="handleDownload">Descarcă în Fișiere</button>
          </div>
        </div>

        <div v-else-if="fileType === 'image'" class="preview-container image-container" :class="{ 'is-zoomed': isZoomed }">
          <img
            :src="mediaSrc"
            :alt="doc.name"
            class="preview-img"
            :class="{ 'is-zoomed': isZoomed }"
            @click="isZoomed = !isZoomed"
            @error="onMediaError"
          />
        </div>

        <div v-else-if="fileType === 'video'" class="preview-container video-container">
          <div v-if="isVideoLoading" class="video-buffering-badge">
            <div class="spinner spinner-sm"></div>
            <span>{{ videoQuality === 'fast' ? 'Se încarcă preview 480p...' : 'Se încarcă fluxul video...' }}</span>
          </div>
          <video
            ref="videoEl"
            :key="activeVideoSrc"
            :src="activeVideoSrc"
            :poster="videoPosterUrl || undefined"
            controls
            playsinline
            preload="metadata"
            class="preview-video"
            @loadedmetadata="onVideoMetadataLoaded"
            @canplay="isVideoLoading = false"
            @waiting="isVideoLoading = true"
            @playing="isVideoLoading = false"
            @error="onMediaError"
          >
            Browserul tău nu suportă redarea acestui format video.
          </video>
        </div>

        <div v-else-if="fileType === 'audio'" class="preview-container audio-container">
          <div class="audio-card panel">
            <div class="fallback-icon-box type-audio">
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                <path d="M9 18V5l12-2v13"></path>
                <circle cx="6" cy="18" r="3"></circle>
                <circle cx="18" cy="16" r="3"></circle>
              </svg>
            </div>
            <h4>{{ doc.name }}</h4>
            <audio :key="streamUrl" :src="streamUrl" controls preload="metadata" class="preview-audio" @error="onMediaError"></audio>
          </div>
        </div>

        <div v-else-if="fileType === 'text'" class="preview-container text-container">
          <pre class="preview-text"><code>{{ textContent }}</code></pre>
        </div>

        <div v-else class="preview-fallback">
          <div class="fallback-icon-box" :class="'type-' + getFileCategory(doc.file_extension)">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
            </svg>
          </div>
          <h4>Previzualizare indisponibilă direct în browser</h4>
          <p>Fișierele {{ (doc.file_extension || '').toUpperCase() }} pot fi vizualizate descărcându-le pe dispozitiv.</p>
          <div class="fallback-actions" v-if="canDownloadDoc">
            <button class="btn btn-primary" @click="handleDownload">Descarcă Fișierul</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import api from '../services/api';
import { useAuth } from '../stores/auth';
import { showToast } from '../stores/toast';
import { formatBytes, formatDate, downloadDocument, parseBlobError, buildApiUrl, triggerUrlDownload } from '../utils/formatters';

const props = defineProps({
  doc: { type: Object, required: true },
  items: { type: Array, default: () => [] },
  isPublicMode: { type: Boolean, default: false },
});

const emit = defineEmits(['close', 'select']);
const { isAdmin } = useAuth();

const isLoading = ref(true);
const errorMessage = ref('');
const blobUrl = ref(null);
const streamUrl = ref(null);
const fastPreviewUrl = ref(null);
const fastPreviewAvailable = ref(false);
const fastPreviewStatus = ref('idle'); // 'idle' | 'queued' | 'processing' | 'ready' | 'failed'
const fastQueuePosition = ref(0);
const videoQuality = ref('original'); // 'fast' | 'original'
const videoEl = ref(null);
const videoPosterUrl = ref(null);
const isVideoLoading = ref(false);
const textContent = ref('');
const fileType = ref('unsupported');
const isZoomed = ref(false);

let fastPollTimer = null;
let pendingSeekTime = null;
let pendingAutoResume = false;
let activeLoadToken = 0;

const activeVideoSrc = computed(() =>
  videoQuality.value === 'fast' && fastPreviewUrl.value ? fastPreviewUrl.value : streamUrl.value
);
const mediaSrc = computed(() => streamUrl.value || blobUrl.value);
const canDownloadDoc = computed(() => !props.isPublicMode || Boolean(props.doc?.downloadUrl));

const currentIndex = computed(() => {
  if (!Array.isArray(props.items) || props.items.length === 0) return -1;
  return props.items.findIndex((item) => item.id === props.doc?.id);
});
const hasCarousel = computed(() => currentIndex.value !== -1 && props.items.length > 1);
const hasPrev = computed(() => hasCarousel.value && currentIndex.value > 0);
const hasNext = computed(() => hasCarousel.value && currentIndex.value < props.items.length - 1);

const isMobile = computed(() => {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 768 || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
});

function getFileCategory(ext) {
  if (!ext) return 'generic';
  const clean = ext.toLowerCase().replace('.', '');
  if (['pdf'].includes(clean)) return 'pdf';
  if (['doc', 'docx'].includes(clean)) return 'word';
  if (['xls', 'xlsx', 'csv'].includes(clean)) return 'excel';
  if (['ppt', 'pptx'].includes(clean)) return 'ppt';
  if (['zip', 'rar', '7z', 'gz'].includes(clean)) return 'archive';
  if (['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif', 'heic', 'heif'].includes(clean)) return 'image';
  if (['mp4', 'mov', 'mkv', 'avi', 'webm', 'm4v'].includes(clean)) return 'video';
  if (['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg'].includes(clean)) return 'audio';
  if (['psd', 'ai', 'prproj', 'aep', 'indd', 'eps', 'tif', 'tiff', 'dng', 'cr2', 'cr3', 'nef', 'arw', 'raf', 'orf'].includes(clean)) return 'design';
  return 'generic';
}

function goPrev() {
  if (hasPrev.value) {
    emit('select', props.items[currentIndex.value - 1]);
  }
}

function goNext() {
  if (hasNext.value) {
    emit('select', props.items[currentIndex.value + 1]);
  }
}

function onKeyDown(e) {
  if (e.key === 'Escape') {
    emit('close');
  } else if (e.key === 'ArrowLeft') {
    goPrev();
  } else if (e.key === 'ArrowRight') {
    goNext();
  }
}

function stopFastPreviewPolling() {
  if (fastPollTimer) {
    clearInterval(fastPollTimer);
    fastPollTimer = null;
  }
}

function onVideoMetadataLoaded() {
  isVideoLoading.value = false;
  if (pendingSeekTime !== null && videoEl.value) {
    try {
      const target = Math.min(pendingSeekTime, Number(videoEl.value.duration || pendingSeekTime));
      if (!Number.isNaN(target) && target > 0) {
        videoEl.value.currentTime = target;
      }
      if (pendingAutoResume) {
        videoEl.value.play().catch(() => {});
      }
    } catch {}
  }
  pendingSeekTime = null;
  pendingAutoResume = false;
}

function switchVideoQuality(targetQuality) {
  if (targetQuality === videoQuality.value) return;
  if (targetQuality === 'fast' && !fastPreviewUrl.value) return;
  if (videoEl.value) {
    pendingSeekTime = Number(videoEl.value.currentTime || 0);
    pendingAutoResume = !videoEl.value.paused;
  }
  errorMessage.value = '';
  isVideoLoading.value = true;
  videoQuality.value = targetQuality;
}

function startFastPreviewPolling(docId, loadToken) {
  stopFastPreviewPolling();
  fastPollTimer = setInterval(async () => {
    if (loadToken !== activeLoadToken) {
      stopFastPreviewPolling();
      return;
    }
    try {
      const res = await api.get(`/archive/documents/${docId}/video-preview/status`);
      if (loadToken !== activeLoadToken) return;
      const data = res.data || {};
      fastPreviewAvailable.value = Boolean(data.available);
      fastPreviewStatus.value = data.status || 'idle';
      fastQueuePosition.value = Number(data.queuePosition || 0);

      if (data.status === 'ready' && data.url) {
        stopFastPreviewPolling();
        fastPreviewUrl.value = buildApiUrl(data.url);
        errorMessage.value = '';
        switchVideoQuality('fast');
        showToast('Preview-ul rapid 480p este gata!', 'success');
      } else if (data.status === 'failed') {
        stopFastPreviewPolling();
        showToast(data.error || 'Nu s-a putut genera preview-ul rapid 480p.', 'error');
      }
    } catch {
      // Ignorăm erorile temporare de rețea în timpul polling-ului
    }
  }, 3000);
}

async function requestFastVideoPreview() {
  if (!props.doc?.id || props.isPublicMode) return;
  const loadToken = activeLoadToken;
  try {
    fastPreviewStatus.value = 'processing';
    const res = await api.post(`/archive/documents/${props.doc.id}/video-preview/prepare`);
    if (loadToken !== activeLoadToken) return;
    const data = res.data || {};
    fastPreviewStatus.value = data.status || 'queued';
    fastQueuePosition.value = Number(data.queuePosition || 0);

    if (data.status === 'ready' && data.url) {
      fastPreviewUrl.value = buildApiUrl(data.url);
      errorMessage.value = '';
      switchVideoQuality('fast');
      return;
    }

    showToast('Generăm versiunea rapidă 480p pe server (va comuta automat când e gata)...', 'info');
    startFastPreviewPolling(props.doc.id, loadToken);
  } catch (err) {
    if (loadToken !== activeLoadToken) return;
    fastPreviewStatus.value = 'idle';
    showToast(err.response?.data?.error || 'Nu s-a putut porni generarea preview-ului 480p.', 'error');
  }
}

function onMediaError(e) {
  isVideoLoading.value = false;
  const mediaErr = e?.target?.error;
  if (mediaErr?.code === 1) {
    // MEDIA_ERR_ABORTED (ex. utilizatorul a schimbat fișierul înainte de încărcare)
    return;
  }
  if (mediaErr?.code === 2) {
    errorMessage.value = 'Conexiunea la fluxul video a fost întreruptă. Reîncearcă sau descarcă fișierul direct.';
    return;
  }
  if (mediaErr?.code === 3 || mediaErr?.code === 4) {
    errorMessage.value =
      'Codec-ul acestui fișier video (ex. HEVC/H.265 10-bit sau ProRes) nu poate fi decodat direct în browser. Poți genera un preview compatibil 480p sau descărca fișierul direct.';
    return;
  }
  errorMessage.value = 'Formatul nu poate fi redat direct în acest browser. Poți descărca fișierul pe dispozitiv.';
}

async function loadPreview() {
  if (!props.doc) return;
  activeLoadToken += 1;
  const loadToken = activeLoadToken;
  stopFastPreviewPolling();
  pendingSeekTime = null;
  pendingAutoResume = false;

  if (blobUrl.value) {
    window.URL.revokeObjectURL(blobUrl.value);
    blobUrl.value = null;
  }
  streamUrl.value = null;
  fastPreviewUrl.value = null;
  fastPreviewAvailable.value = false;
  fastPreviewStatus.value = 'idle';
  fastQueuePosition.value = 0;
  videoQuality.value = 'original';
  videoPosterUrl.value = null;
  isVideoLoading.value = false;
  textContent.value = '';
  isZoomed.value = false;
  isLoading.value = true;
  errorMessage.value = '';

  const ext = (props.doc.file_extension || '').toLowerCase().replace('.', '');
  const mime = (props.doc.mime_type || '').toLowerCase();

  if (ext === 'pdf' || mime.includes('pdf')) {
    fileType.value = 'pdf';
  } else if (['mp4', 'webm', 'mov', 'm4v', 'mkv'].includes(ext) || mime.startsWith('video/')) {
    fileType.value = 'video';
  } else if (['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(ext) || mime.startsWith('audio/')) {
    fileType.value = 'audio';
  } else if (['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif'].includes(ext) || mime.startsWith('image/')) {
    fileType.value = 'image';
  } else if (['txt', 'md', 'json', 'csv', 'log', 'js', 'ts', 'html', 'css', 'sql'].includes(ext) || mime.startsWith('text/')) {
    fileType.value = 'text';
  } else {
    fileType.value = 'unsupported';
    isLoading.value = false;
    return;
  }

  try {
    // Public share link mode: streamUrl is already signed
    if (props.isPublicMode && props.doc.streamUrl) {
      if (fileType.value === 'text') {
        const res = await api.get(props.doc.streamUrl, { responseType: 'text' });
        textContent.value = typeof res.data === 'string' ? res.data : JSON.stringify(res.data, null, 2);
      } else if (fileType.value === 'pdf' && Number(props.doc.size_bytes || 0) <= 35 * 1024 * 1024) {
        const res = await api.get(props.doc.streamUrl, { responseType: 'blob' });
        const detectedMime = res.headers['content-type'] || 'application/pdf';
        blobUrl.value = window.URL.createObjectURL(new Blob([res.data], { type: detectedMime }));
      } else {
        if (fileType.value === 'video') {
          isVideoLoading.value = true;
          if (props.doc.thumbnailUrl) {
            videoPosterUrl.value = buildApiUrl(props.doc.thumbnailUrl);
          }
          if (props.doc.fastStreamUrl) {
            fastPreviewUrl.value = buildApiUrl(props.doc.fastStreamUrl);
            videoQuality.value = 'fast';
          }
        }
        streamUrl.value = buildApiUrl(props.doc.streamUrl);
      }
      isLoading.value = false;
      return;
    }

    // Video / Audio always use HTTP Range ticket streaming (0 MB RAM)
    if (fileType.value === 'video' || fileType.value === 'audio') {
      if (fileType.value === 'video') {
        isVideoLoading.value = true;
        const [ticketRes, posterRes, fastStatusRes] = await Promise.allSettled([
          api.post(`/archive/documents/${props.doc.id}/ticket`, { mode: 'stream' }),
          api.post(`/archive/documents/${props.doc.id}/ticket`, { mode: 'thumbnail' }),
          api.get(`/archive/documents/${props.doc.id}/video-preview/status`),
        ]);
        if (loadToken !== activeLoadToken) return;
        if (ticketRes.status !== 'fulfilled') {
          throw ticketRes.reason;
        }
        streamUrl.value = buildApiUrl(ticketRes.value.data.url);
        if (posterRes.status === 'fulfilled' && posterRes.value?.data?.url) {
          videoPosterUrl.value = buildApiUrl(posterRes.value.data.url);
        }
        if (fastStatusRes.status === 'fulfilled' && fastStatusRes.value?.data) {
          const fastData = fastStatusRes.value.data;
          fastPreviewAvailable.value = Boolean(fastData.available);
          fastPreviewStatus.value = fastData.status || 'idle';
          fastQueuePosition.value = Number(fastData.queuePosition || 0);
          if (fastData.status === 'ready' && fastData.url) {
            fastPreviewUrl.value = buildApiUrl(fastData.url);
            videoQuality.value = 'fast';
          } else if (fastData.status === 'queued' || fastData.status === 'processing') {
            startFastPreviewPolling(props.doc.id, loadToken);
          }
        }
      } else {
        const ticketRes = await api.post(`/archive/documents/${props.doc.id}/ticket`, { mode: 'stream' });
        if (loadToken !== activeLoadToken) return;
        streamUrl.value = buildApiUrl(ticketRes.data.url);
      }
      isLoading.value = false;
      return;
    }

    // Large images/PDFs (> 35 MB) stream via ticket directly to avoid RAM spike
    if (Number(props.doc.size_bytes || 0) > 35 * 1024 * 1024 && (fileType.value === 'image' || fileType.value === 'pdf')) {
      const ticketRes = await api.post(`/archive/documents/${props.doc.id}/ticket`, { mode: 'stream' });
      streamUrl.value = buildApiUrl(ticketRes.data.url);
      isLoading.value = false;
      return;
    }

    const response = await api.get(`/archive/documents/${props.doc.id}/preview`, {
      responseType: fileType.value === 'text' ? 'text' : 'blob',
    });

    if (fileType.value === 'text') {
      textContent.value = typeof response.data === 'string' ? response.data : JSON.stringify(response.data, null, 2);
    } else {
      const detectedMime = response.headers['content-type'] || mime || (fileType.value === 'pdf' ? 'application/pdf' : 'image/jpeg');
      blobUrl.value = window.URL.createObjectURL(new Blob([response.data], { type: detectedMime }));
    }
  } catch (err) {
    console.error('Eroare preview document:', err);
    errorMessage.value = await parseBlobError(err, 'Nu s-a putut încărca fluxul documentului.');
  } finally {
    isLoading.value = false;
  }
}

function openNativePdf() {
  const target = mediaSrc.value;
  if (target) {
    window.open(target, '_blank');
  } else {
    handleDownload();
  }
}

async function handleDownload() {
  try {
    if (props.isPublicMode && props.doc?.downloadUrl) {
      triggerUrlDownload(buildApiUrl(props.doc.downloadUrl), props.doc.original_name || props.doc.name);
      return;
    }
    await downloadDocument(props.doc);
  } catch (err) {
    showToast(await parseBlobError(err, 'Nu s-a putut descărca fișierul.'), 'error');
  }
}

watch(() => props.doc?.id, loadPreview);

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
  loadPreview();
});

onUnmounted(() => {
  activeLoadToken += 1;
  stopFastPreviewPolling();
  window.removeEventListener('keydown', onKeyDown);
  if (blobUrl.value) window.URL.revokeObjectURL(blobUrl.value);
});
</script>

<style scoped>
.preview-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.88);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 20px;
}

.preview-dialog {
  width: 100%;
  max-width: 1100px;
  height: 90vh;
  height: 90dvh;
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.preview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 18px;
  background: var(--bg-surface-elevated);
  border-bottom: 1px solid var(--border-default);
  flex-shrink: 0;
  gap: 12px;
}

.preview-title-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  flex: 1;
}

.file-type-pill {
  padding: 4px 8px;
  border-radius: var(--radius-xs);
  font-size: 0.65rem;
  font-weight: 700;
  font-family: var(--font-mono);
  flex-shrink: 0;
}

.type-pdf { background: rgba(244, 63, 94, 0.15); color: #fb7185; border: 1px solid rgba(244, 63, 94, 0.3); }
.type-word { background: rgba(59, 130, 246, 0.15); color: #60a5fa; border: 1px solid rgba(59, 130, 246, 0.3); }
.type-excel { background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.3); }
.type-image { background: rgba(236, 72, 153, 0.15); color: #f472b6; border: 1px solid rgba(236, 72, 153, 0.3); }
.type-video { background: rgba(139, 92, 246, 0.15); color: #a78bfa; border: 1px solid rgba(139, 92, 246, 0.3); }
.type-audio { background: rgba(6, 182, 212, 0.15); color: #22d3ee; border: 1px solid rgba(6, 182, 212, 0.3); }
.type-design { background: rgba(249, 115, 22, 0.15); color: #fb923c; border: 1px solid rgba(249, 115, 22, 0.3); }
.type-generic { background: rgba(113, 113, 122, 0.15); color: #a1a1aa; border: 1px solid rgba(113, 113, 122, 0.3); }

.preview-title-meta { min-width: 0; flex: 1; }
.preview-title-meta h3 {
  font-size: 0.95rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.preview-sub { font-size: 0.6875rem; color: var(--text-muted); }
.preview-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }

.close-btn {
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid var(--border-default);
}

.preview-body {
  position: relative;
  flex: 1;
  background: #09090b;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}

.lightbox-nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  z-index: 10;
  width: 40px;
  height: 54px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(255, 255, 255, 0.15);
  background: rgba(15, 15, 18, 0.72);
  color: #ffffff;
  cursor: pointer;
  transition: all 0.15s ease;
}
.lightbox-nav:hover {
  background: rgba(59, 130, 246, 0.78);
  border-color: var(--primary);
}
.lightbox-prev { left: 12px; }
.lightbox-next { right: 12px; }

.preview-container { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
.preview-iframe { width: 100%; height: 100%; border: none; background: #fff; }
.image-container { padding: 20px; overflow: auto; }
.image-container.is-zoomed { align-items: flex-start; justify-content: flex-start; }
.preview-img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: var(--radius-sm); cursor: zoom-in; }
.preview-img.is-zoomed { max-width: none; max-height: none; cursor: zoom-out; }

.video-container { position: relative; padding: 16px 54px; }
.preview-video { max-width: 100%; max-height: 100%; border-radius: var(--radius-sm); outline: none; background: #000; }
.video-buffering-badge {
  position: absolute;
  top: 24px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 5;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  border-radius: 999px;
  background: rgba(9, 9, 11, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #e4e4e7;
  font-size: 0.78rem;
  pointer-events: none;
}
.spinner-sm { width: 14px; height: 14px; border-width: 2px; }
.spinner-xs { width: 12px; height: 12px; border-width: 2px; display: inline-block; }

.quality-switch {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: var(--radius-sm);
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid var(--border-default);
  gap: 2px;
}

.quality-pill {
  padding: 4px 10px;
  border: none;
  border-radius: calc(var(--radius-sm) - 2px);
  background: transparent;
  color: var(--text-muted);
  font-size: 0.72rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.quality-pill:hover {
  color: var(--text-primary);
}

.quality-pill.active {
  background: rgba(59, 130, 246, 0.22);
  color: #93c5fd;
  box-shadow: inset 0 0 0 1px rgba(59, 130, 246, 0.45);
}

.fast-preview-btn {
  border: 1px solid rgba(59, 130, 246, 0.35);
  background: rgba(59, 130, 246, 0.12);
  color: #93c5fd;
  font-size: 0.74rem;
}

.fast-preview-btn:hover:not(:disabled) {
  background: rgba(59, 130, 246, 0.22);
}

.btn-inline-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.preview-error-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.audio-container { padding: 24px; }
.audio-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 28px 32px;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  width: 100%;
  max-width: 460px;
  text-align: center;
}
.audio-card h4 { font-size: 0.9rem; word-break: break-word; }
.preview-audio { width: 100%; }

.text-container { padding: 20px 56px; overflow: auto; align-items: flex-start; justify-content: flex-start; }
.preview-text { font-family: var(--font-mono); font-size: 0.8125rem; line-height: 1.6; color: #e4e4e7; white-space: pre-wrap; word-break: break-word; width: 100%; }

.preview-fallback, .preview-error, .preview-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
  text-align: center;
  gap: 12px;
}

.fallback-icon-box { width: 64px; height: 64px; display: flex; align-items: center; justify-content: center; border-radius: var(--radius-md); }
.preview-fallback p, .preview-error p { font-size: 0.8125rem; color: var(--text-muted); max-width: 440px; }
.mobile-pdf-actions { display: flex; flex-direction: column; gap: 10px; width: 100%; }
.btn-full { width: 100%; justify-content: center; padding: 12px; }
.spinner { width: 28px; height: 28px; border: 2px solid rgba(255,255,255,0.1); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.6s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (max-width: 768px) {
  .preview-overlay { padding: 0; }
  .preview-dialog { height: 100dvh; border-radius: 0; max-width: 100%; }
  .desktop-only { display: none !important; }
  .video-container, .text-container { padding: 12px; }
}
</style>
