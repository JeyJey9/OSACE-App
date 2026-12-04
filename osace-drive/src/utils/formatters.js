// src/utils/formatters.js
import api from '../services/api';

export function formatBytes(bytes) {
  if (!bytes || Number(bytes) === 0) return '0 B';
  const num = Number(bytes);
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(num) / Math.log(k)));
  return parseFloat((num / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export function formatDate(dateStr, includeTime = true) {
  if (!dateStr) return '—';
  const opts = includeTime
    ? {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }
    : {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      };
  try {
    return new Date(dateStr).toLocaleDateString('ro-RO', opts);
  } catch {
    return String(dateStr);
  }
}

export function getCurrentAcademicYear() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1; // 1..12
  const startYear = m >= 9 ? y : y - 1;
  return `${startYear}-${startYear + 1}`;
}

export async function parseBlobError(err, fallbackMsg = 'Eroare la procesarea fișierului.') {
  const raw = err?.response?.data;
  if (raw instanceof Blob) {
    try {
      const text = await raw.text();
      const parsed = JSON.parse(text);
      if (parsed?.error) return parsed.error;
    } catch {}
  } else if (raw?.error) {
    return raw.error;
  }
  return err?.message || fallbackMsg;
}

export async function downloadDocument(doc) {
  if (!doc?.id) return;
  const response = await api.get(`/archive/documents/${doc.id}/download`, {
    responseType: 'blob',
  });
  const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.setAttribute('download', doc.original_name || doc.name || `document-${doc.id}`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
}
