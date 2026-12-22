// src/utils/formatters.js
import api, { API_BASE } from '../services/api';

export function buildApiUrl(relativePath) {
  if (!relativePath) return '';
  if (/^https?:\/\//i.test(relativePath)) return relativePath;
  const normalized = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
  return `${API_BASE}${normalized}`;
}

export function triggerUrlDownload(url, filename = null) {
  const link = document.createElement('a');
  link.href = url;
  if (filename) link.setAttribute('download', filename);
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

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
  try {
    const res = await api.post(`/archive/documents/${doc.id}/ticket`, { mode: 'download' });
    if (res.data?.url) {
      triggerUrlDownload(buildApiUrl(res.data.url), doc.original_name || doc.name || `document-${doc.id}`);
      return;
    }
  } catch (err) {
    // Dacă serverul nu suportă încă ticketul sau e eroare de rețea non-permisiune, reîncercăm clasic pentru fișiere mici
    if (err?.response?.status === 403 || err?.response?.status === 404) {
      throw err;
    }
  }

  const response = await api.get(`/archive/documents/${doc.id}/download`, {
    responseType: 'blob',
  });
  const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
  triggerUrlDownload(blobUrl, doc.original_name || doc.name || `document-${doc.id}`);
  window.URL.revokeObjectURL(blobUrl);
}

export async function downloadDocumentsAsZip(documentIds, zipName = 'osace-arhiva.zip') {
  if (!Array.isArray(documentIds) || documentIds.length === 0) return null;
  const res = await api.post('/archive/documents/bulk-zip-ticket', {
    documentIds,
    zipName,
  });
  if (res.data?.url) {
    triggerUrlDownload(buildApiUrl(res.data.url), zipName);
  }
  return res.data || null;
}

async function readAllDirectoryEntries(reader) {
  const entries = [];
  let batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
  while (batch && batch.length > 0) {
    entries.push(...batch);
    batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
  }
  return entries;
}

async function traverseFileSystemEntry(entry, parentRelPath = '') {
  if (!entry) return [];
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
    if (parentRelPath) {
      file._relativePath = parentRelPath;
    }
    return [file];
  }
  if (entry.isDirectory) {
    const dirRel = parentRelPath ? `${parentRelPath}/${entry.name}` : entry.name;
    const reader = entry.createReader();
    const children = await readAllDirectoryEntries(reader);
    const collected = [];
    for (const child of children) {
      const subFiles = await traverseFileSystemEntry(child, dirRel);
      collected.push(...subFiles);
    }
    return collected;
  }
  return [];
}

export async function readDroppedFilesWithPaths(dataTransfer) {
  const items = Array.from(dataTransfer?.items || []);
  if (items.length > 0 && typeof items[0]?.webkitGetAsEntry === 'function') {
    const entries = items.map((i) => i.webkitGetAsEntry()).filter(Boolean);
    if (entries.length > 0) {
      const result = [];
      for (const entry of entries) {
        const list = await traverseFileSystemEntry(entry, '');
        result.push(...list);
      }
      if (result.length > 0) return result;
    }
  }
  return Array.from(dataTransfer?.files || []);
}
