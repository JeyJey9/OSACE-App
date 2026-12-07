import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import api from '../../../services/api';

export function formatBytes(bytes) {
  const num = parseInt(bytes, 10) || 0;
  if (num < 1024) return `${num} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let val = num / 1024;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 10 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function getFileMeta(doc) {
  const mime = (doc?.mime_type || '').toLowerCase();
  const ext = (doc?.file_extension || '').toLowerCase().replace(/^\./, '');

  if (mime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'bmp'].includes(ext)) {
    return { kind: 'image', icon: 'image-outline', color: '#0ea5e9', supportsThumb: true };
  }
  if (mime.startsWith('video/') || ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi'].includes(ext)) {
    return { kind: 'video', icon: 'videocam-outline', color: '#8b5cf6', supportsThumb: true };
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return { kind: 'pdf', icon: 'document-text-outline', color: '#ef4444', supportsThumb: true };
  }
  if (mime.includes('word') || ['doc', 'docx', 'odt', 'rtf', 'txt', 'md'].includes(ext)) {
    return { kind: 'doc', icon: 'document-outline', color: '#2563eb', supportsThumb: false };
  }
  if (mime.includes('sheet') || mime.includes('excel') || ['xls', 'xlsx', 'csv', 'ods'].includes(ext)) {
    return { kind: 'sheet', icon: 'grid-outline', color: '#10b981', supportsThumb: false };
  }
  if (mime.includes('presentation') || mime.includes('powerpoint') || ['ppt', 'pptx', 'odp'].includes(ext)) {
    return { kind: 'slide', icon: 'easel-outline', color: '#f59e0b', supportsThumb: false };
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'aac', 'm4a', 'ogg'].includes(ext)) {
    return { kind: 'audio', icon: 'musical-notes-outline', color: '#ec4899', supportsThumb: false };
  }
  if (mime.includes('zip') || mime.includes('rar') || ['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    return { kind: 'archive', icon: 'archive-outline', color: '#64748b', supportsThumb: false };
  }
  return { kind: 'other', icon: 'document-attach-outline', color: '#64748b', supportsThumb: false };
}

/**
 * Construiește URL-ul complet spre `/api/archive/stream/<ticket>` evitând dublarea `/api`.
 */
export function buildArchiveStreamUrl(relativeTicketUrl) {
  if (!relativeTicketUrl) return null;
  if (relativeTicketUrl.startsWith('http://') || relativeTicketUrl.startsWith('https://')) {
    return relativeTicketUrl;
  }
  const base = (api.defaults.baseURL || '').replace(/\/+$/, '');
  const cleanRel = relativeTicketUrl.startsWith('/') ? relativeTicketUrl : `/${relativeTicketUrl}`;
  if (cleanRel.startsWith('/api/')) {
    return `${base}${cleanRel}`;
  }
  return `${base}/api${cleanRel}`;
}

export async function downloadAndShareArchiveDoc(doc) {
  const ticketRes = await api.post(`/api/archive/documents/${doc.id}/ticket`, {
    mode: 'download',
  });
  const streamUrl = buildArchiveStreamUrl(ticketRes?.data?.url);
  if (!streamUrl) {
    throw new Error('Ticket URL lipsă');
  }

  const rawName = (doc.original_name || doc.name || `document-${doc.id}`)
    .replace(/[^a-zA-Z0-9._-]/g, '_');
  const extSuffix = doc.file_extension && !rawName.toLowerCase().endsWith(`.${doc.file_extension.toLowerCase()}`)
    ? `.${doc.file_extension}`
    : '';
  const localUri = `${FileSystem.cacheDirectory}${Date.now()}-${rawName}${extSuffix}`;

  const dlResult = await FileSystem.downloadAsync(streamUrl, localUri);
  if (dlResult.status >= 400) {
    throw new Error(`HTTP ${dlResult.status}`);
  }

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(dlResult.uri, {
      mimeType: doc.mime_type || undefined,
      dialogTitle: doc.name,
    });
  }
  return dlResult.uri;
}
