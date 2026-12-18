// src/utils/folderStatus.js
export const FOLDER_STATUS_OPTIONS = [
  {
    key: 'done',
    label: 'Terminat',
    color: '#10b981',
    textColor: '#34d399',
    bg: 'rgba(16, 185, 129, 0.14)',
    border: 'rgba(16, 185, 129, 0.34)',
  },
  {
    key: 'in_progress',
    label: 'În pregătire',
    color: '#f59e0b',
    textColor: '#fbbf24',
    bg: 'rgba(245, 158, 11, 0.15)',
    border: 'rgba(245, 158, 11, 0.36)',
  },
  {
    key: 'unfinished',
    label: 'Neterminat',
    color: '#ef4444',
    textColor: '#f87171',
    bg: 'rgba(239, 68, 68, 0.14)',
    border: 'rgba(239, 68, 68, 0.34)',
  },
  {
    key: 'dormant',
    label: 'Dormant',
    color: '#94a3b8',
    textColor: '#cbd5e1',
    bg: 'rgba(148, 163, 184, 0.16)',
    border: 'rgba(148, 163, 184, 0.34)',
  },
];

export const FOLDER_STATUS_MAP = Object.fromEntries(
  FOLDER_STATUS_OPTIONS.map((opt) => [opt.key, opt])
);

export function getFolderStatusMeta(status) {
  if (!status) return null;
  return FOLDER_STATUS_MAP[status] || null;
}
