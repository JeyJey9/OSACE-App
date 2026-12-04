// src/features/Archive/archive.validation.js
const path = require('path');
const {
  ALLOWED_ARCHIVE_MIMES,
  DOCUMENT_CATEGORIES,
  ACCESS_MODES,
  VALID_FOLDER_PERMISSIONS,
} = require('./archive.constants');
const { InvalidFileTypeError, FileSizeExceededError } = require('./archive.errors');
const { getDriveConfig } = require('../../config/googleDrive');

/**
 * Curata si sanitizeaza numele unui fisier
 */
function sanitizeFileName(fileName) {
  if (!fileName) return 'document-fara-nume';
  const base = path.basename(fileName);
  return base.replace(/[/\\?%*:|"<>]/g, '_').trim();
}

/**
 * Valideaza un fisier pentru upload
 */
function validateUploadFile(file) {
  if (!file) {
    throw new Error('Niciun fisier nu a fost transmis pentru incarcare.');
  }

  const mime = (file.mimetype || '').toLowerCase();
  const config = getDriveConfig();
  const maxBytes = config.maxUploadMb * 1024 * 1024;

  if (file.size > maxBytes) {
    throw new FileSizeExceededError(file.size, config.maxUploadMb);
  }

  const ext = path.extname(file.originalname || '').toLowerCase();
  const allowedExtensions = [
    '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
    '.txt', '.csv', '.md',
    '.zip', '.rar', '.7z', '.gz',
    '.jpg', '.jpeg', '.png', '.webp',
  ];

  const isExtensionAllowed = allowedExtensions.includes(ext);
  const isMimeAllowed = ALLOWED_ARCHIVE_MIMES.includes(mime) || mime === 'application/octet-stream';

  if (!isExtensionAllowed || !isMimeAllowed) {
    throw new InvalidFileTypeError(mime || ext);
  }

  return true;
}

/**
 * Valideaza crearea sau modificarea unui folder
 */
function validateFolderInput(data, { isUpdate = false } = {}) {
  const { name, category, accessMode } = data || {};

  if (!isUpdate) {
    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return { valid: false, error: 'Numele folderului este obligatoriu.' };
    }
  } else if (name !== undefined && (typeof name !== 'string' || name.trim().length === 0)) {
    return { valid: false, error: 'Numele folderului nu poate fi gol.' };
  }

  if (name && name.length > 200) {
    return { valid: false, error: 'Numele folderului nu poate depasi 200 de caractere.' };
  }

  if (category && !DOCUMENT_CATEGORIES.includes(category)) {
    return { valid: false, error: `Categorie invalida. Valori permise: ${DOCUMENT_CATEGORIES.join(', ')}` };
  }

  if (accessMode && !ACCESS_MODES.includes(accessMode)) {
    return { valid: false, error: `Nivel de acces invalid. Valori permise: ${ACCESS_MODES.join(', ')}` };
  }

  return { valid: true };
}

/**
 * Valideaza actualizarea metadata sau mutarea unui document
 */
function validateDocumentUpdate(data) {
  const { name, category, academicYear, folderId } = data || {};

  if (name !== undefined && (typeof name !== 'string' || name.trim().length === 0 || name.length > 300)) {
    return { valid: false, error: 'Numele documentului trebuie sa aiba intre 1 si 300 de caractere.' };
  }

  if (category !== undefined && category !== null && category !== '' && !DOCUMENT_CATEGORIES.includes(category)) {
    return { valid: false, error: `Categorie invalida. Valori permise: ${DOCUMENT_CATEGORIES.join(', ')}` };
  }

  if (academicYear !== undefined && academicYear !== null && academicYear !== '') {
    if (typeof academicYear !== 'string' || academicYear.length > 15) {
      return { valid: false, error: 'An universitar invalid.' };
    }
  }

  if (folderId !== undefined && folderId !== null && folderId !== '') {
    const parsed = parseInt(folderId, 10);
    if (isNaN(parsed) || parsed <= 0) {
      return { valid: false, error: 'ID folder destinatie invalid.' };
    }
  }

  return { valid: true };
}

/**
 * Valideaza acordarea unei permisiuni pe folder
 */
function validateGrantPermissionInput(data) {
  const { targetUserId, targetEmail, identifier, permission } = data || {};
  const target = targetEmail || identifier || targetUserId;

  if (!target || String(target).trim().length === 0) {
    return { valid: false, error: 'Selecteaza un utilizator sau introdu adresa de email / ID-ul.' };
  }

  if (!permission || !VALID_FOLDER_PERMISSIONS.includes(permission)) {
    return { valid: false, error: `Permisiune invalida. Valori permise: ${VALID_FOLDER_PERMISSIONS.join(', ')}` };
  }

  return { valid: true };
}

module.exports = {
  sanitizeFileName,
  validateUploadFile,
  validateFolderInput,
  validateDocumentUpdate,
  validateGrantPermissionInput,
};
