// src/features/Archive/archive.constants.js

// Permisiuni globale in user_permissions pentru modulul Arhiva
const ARCHIVE_PERMISSIONS = {
  CAN_VIEW_ARCHIVE: 'CAN_VIEW_ARCHIVE',
  CAN_UPLOAD_ARCHIVE: 'CAN_UPLOAD_ARCHIVE',
  CAN_UPLOAD_LARGE_ARCHIVE: 'CAN_UPLOAD_LARGE_ARCHIVE',
  CAN_DELETE_ARCHIVE: 'CAN_DELETE_ARCHIVE',
  CAN_MANAGE_ARCHIVE: 'CAN_MANAGE_ARCHIVE',
};

const ACCESS_MODES = [
  'verified_members', // Toti membrii verificati pot vizualiza
  'managers_only',    // Doar Admin & Coordonatori (+ permisiuni explicite)
  'restricted',       // Doar Admin + utilizatori cu permisiune explicita
];

const FOLDER_STATUSES = [
  'done',        // Terminat
  'in_progress', // In pregatire
  'unfinished',  // Neterminat
  'dormant',     // Dormant
];

const FOLDER_PERMISSION_LEVELS = {
  view: 1,
  upload: 2,
  edit: 3,
  delete: 3, // alias retroactiv
  manage: 4,
};

const VALID_FOLDER_PERMISSIONS = ['view', 'upload', 'edit', 'manage'];

// Actiuni de log in archive_access_log
const ARCHIVE_ACTIONS = {
  FOLDER_CREATE: 'FOLDER_CREATE',
  FOLDER_VIEW: 'FOLDER_VIEW',
  FOLDER_UPDATE: 'FOLDER_UPDATE',
  FOLDER_MOVE: 'FOLDER_MOVE',
  FOLDER_COPY: 'FOLDER_COPY',
  FOLDER_REORDER: 'FOLDER_REORDER',
  FOLDER_DELETE: 'FOLDER_DELETE',
  DOCUMENT_UPLOAD: 'DOCUMENT_UPLOAD',
  DOCUMENT_VERSION_UPLOAD: 'DOCUMENT_VERSION_UPLOAD',
  DOCUMENT_DOWNLOAD: 'DOCUMENT_DOWNLOAD',
  DOCUMENT_VIEW: 'DOCUMENT_VIEW',
  DOCUMENT_PREVIEW: 'DOCUMENT_PREVIEW',
  DOCUMENT_DELETE: 'DOCUMENT_DELETE',
  DOCUMENT_RESTORE: 'DOCUMENT_RESTORE',
  DOCUMENT_PERMANENT_DELETE: 'DOCUMENT_PERMANENT_DELETE',
  TRASH_EMPTY: 'TRASH_EMPTY',
  DOCUMENT_UPDATE: 'DOCUMENT_UPDATE',
  DOCUMENT_MOVE: 'DOCUMENT_MOVE',
  DOCUMENT_COPY: 'DOCUMENT_COPY',
  PERMISSION_GRANT: 'PERMISSION_GRANT',
  PERMISSION_REVOKE: 'PERMISSION_REVOKE',
  STRUCTURE_INIT: 'STRUCTURE_INIT',
  SHARE_CREATE: 'SHARE_CREATE',
  SHARE_REVOKE: 'SHARE_REVOKE',
  SHARE_ACCESS: 'SHARE_ACCESS',
  DROPZONE_CREATE: 'DROPZONE_CREATE',
  DROPZONE_REVOKE: 'DROPZONE_REVOKE',
  DROPZONE_UPLOAD: 'DROPZONE_UPLOAD',
};

// Categorii de documente
const DOCUMENT_CATEGORIES = [
  'governance',      // Statut, PV-uri CD, Hotarari, Rapoarte
  'department',      // IT, HR, PR, FR, Logistica
  'project',         // Documente per proiect
  'financial',       // Bugete, deconturi, facturi
  'event',           // Documente evenimente
  'export',          // Exporturi aplicatie
  'general',         // General
];

// Departamente recunoscute in organizatie
const DEPARTMENTS = [
  'IT',
  'HR',
  'PR',
  'FR',
  'Logistica',
  'Board',
];

// Structura ierarhica implicita de foldere O.S.A.C.E.
const DEFAULT_FOLDER_STRUCTURE = [
  {
    name: '00_Governance',
    category: 'governance',
    department: 'Board',
    subfolders: [
      { name: '01_Statut_si_Regulamente', category: 'governance' },
      { name: '02_Procese_Verbale_CD', category: 'governance' },
      { name: '03_Hotarari', category: 'governance' },
      { name: '04_Rapoarte_Anuale', category: 'governance' },
      { name: '05_Adunarea_Generala', category: 'governance' },
    ],
  },
  {
    name: '01_Departamente',
    category: 'department',
    subfolders: [
      { name: 'IT', category: 'department', department: 'IT' },
      { name: 'HR', category: 'department', department: 'HR' },
      { name: 'PR', category: 'department', department: 'PR' },
      { name: 'FR', category: 'department', department: 'FR' },
      { name: 'Logistica', category: 'department', department: 'Logistica' },
    ],
  },
  {
    name: '02_Proiecte',
    category: 'project',
    subfolders: [],
  },
  {
    name: '03_Financial',
    category: 'financial',
    accessMode: 'restricted',
    department: 'Board',
    subfolders: [
      { name: 'Bugete', category: 'financial', accessMode: 'restricted' },
      { name: 'Deconturi', category: 'financial', accessMode: 'restricted' },
    ],
  },
  {
    name: '04_Evenimente',
    category: 'event',
    subfolders: [],
  },
  {
    name: '10_Exports',
    category: 'export',
    subfolders: [],
  },
  {
    name: '99_System',
    category: 'general',
    subfolders: [],
  },
];

// Extensii si MIME types acceptate pentru upload in arhiva
const ALLOWED_ARCHIVE_MIMES = [
  // Documente & Office
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'text/markdown',
  // Arhive
  'application/zip',
  'application/x-zip-compressed',
  'application/x-rar-compressed',
  'application/vnd.rar',
  'application/x-7z-compressed',
  'application/gzip',
  // Imagini & RAW
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/tiff',
  'image/heic',
  'image/heif',
  'image/x-adobe-dng',
  'image/x-canon-cr2',
  'image/x-canon-cr3',
  'image/x-nikon-nef',
  'image/x-sony-arw',
  // Design & Editing
  'image/vnd.adobe.photoshop',
  'application/photoshop',
  'application/postscript',
  'application/illustrator',
  'application/x-indesign',
  // Video
  'video/mp4',
  'video/quicktime',
  'video/x-matroska',
  'video/x-msvideo',
  'video/webm',
  'video/x-m4v',
  // Audio
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/flac',
  'audio/aac',
  'audio/mp4',
  'application/octet-stream',
];

const ALLOWED_ARCHIVE_EXTENSIONS = [
  // Documente & Office & Text
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.csv', '.md',
  // Arhive
  '.zip', '.rar', '.7z', '.gz',
  // Imagini & RAW
  '.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.tif', '.tiff',
  '.dng', '.cr2', '.cr3', '.nef', '.arw', '.raf', '.orf',
  // Video
  '.mp4', '.mov', '.mkv', '.avi', '.webm', '.m4v',
  // Audio
  '.mp3', '.wav', '.flac', '.aac', '.m4a',
  // Design & Editing
  '.psd', '.ai', '.prproj', '.aep', '.indd', '.eps',
];

module.exports = {
  ARCHIVE_PERMISSIONS,
  ACCESS_MODES,
  FOLDER_STATUSES,
  FOLDER_PERMISSION_LEVELS,
  VALID_FOLDER_PERMISSIONS,
  ARCHIVE_ACTIONS,
  DOCUMENT_CATEGORIES,
  DEPARTMENTS,
  DEFAULT_FOLDER_STRUCTURE,
  ALLOWED_ARCHIVE_MIMES,
  ALLOWED_ARCHIVE_EXTENSIONS,
};
