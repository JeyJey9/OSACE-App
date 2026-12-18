// src/utils/folderStatus.js
export const FOLDER_STATUS_OPTIONS = [
  {
    key: 'done',
    label: 'Terminat',
    color: '#10b981',
    textColor: '#6ee7b7',
    bg: 'rgba(16, 185, 129, 0.22)',
    border: 'rgba(16, 185, 129, 0.52)',
    cardBg: 'linear-gradient(105deg, rgba(16, 185, 129, 0.14) 0%, rgba(16, 185, 129, 0.03) 55%, var(--bg-surface) 100%)',
    cardBorder: 'rgba(16, 185, 129, 0.36)',
    iconBg: 'rgba(16, 185, 129, 0.16)',
  },
  {
    key: 'in_progress',
    label: 'În pregătire',
    color: '#f59e0b',
    textColor: '#fcd34d',
    bg: 'rgba(245, 158, 11, 0.22)',
    border: 'rgba(245, 158, 11, 0.55)',
    cardBg: 'linear-gradient(105deg, rgba(245, 158, 11, 0.15) 0%, rgba(245, 158, 11, 0.03) 55%, var(--bg-surface) 100%)',
    cardBorder: 'rgba(245, 158, 11, 0.38)',
    iconBg: 'rgba(245, 158, 11, 0.16)',
  },
  {
    key: 'unfinished',
    label: 'Neterminat',
    color: '#ef4444',
    textColor: '#fca5a5',
    bg: 'rgba(239, 68, 68, 0.22)',
    border: 'rgba(239, 68, 68, 0.52)',
    cardBg: 'linear-gradient(105deg, rgba(239, 68, 68, 0.14) 0%, rgba(239, 68, 68, 0.03) 55%, var(--bg-surface) 100%)',
    cardBorder: 'rgba(239, 68, 68, 0.38)',
    iconBg: 'rgba(239, 68, 68, 0.16)',
  },
  {
    key: 'dormant',
    label: 'Dormant',
    color: '#8b5cf6',
    textColor: '#c4b5fd',
    bg: 'rgba(139, 92, 246, 0.22)',
    border: 'rgba(139, 92, 246, 0.52)',
    cardBg: 'linear-gradient(105deg, rgba(139, 92, 246, 0.14) 0%, rgba(139, 92, 246, 0.03) 55%, var(--bg-surface) 100%)',
    cardBorder: 'rgba(139, 92, 246, 0.36)',
    iconBg: 'rgba(139, 92, 246, 0.16)',
  },
];

export const FOLDER_STATUS_MAP = Object.fromEntries(
  FOLDER_STATUS_OPTIONS.map((opt) => [opt.key, opt])
);

export function getFolderStatusMeta(status) {
  if (!status) return null;
  return FOLDER_STATUS_MAP[status] || null;
}
