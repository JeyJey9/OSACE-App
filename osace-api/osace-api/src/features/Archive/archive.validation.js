// src/features/Archive/archive.validation.js
const path = require('path');
const {
  ALLOWED_ARCHIVE_MIMES,
  ALLOWED_ARCHIVE_EXTENSIONS,
  DOCUMENT_CATEGORIES,
  ACCESS_MODES,
  FOLDER_STATUSES,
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
 * Valideaza metadata unui fisier (nume, extensie, MIME si dimensiune vs limita maxima)
 */
function validateUploadMetadata({ fileName, mimeType, size, maxUploadMb = null }) {
  if (!fileName) {
    throw new Error('Numele fisierului lipseste.');
  }

  const config = getDriveConfig();
  const limitMb = maxUploadMb || config.maxUploadMb || 150;
  const maxBytes = limitMb * 1024 * 1024;
  const numericSize = Number(size);

  if (!Number.isFinite(numericSize) || numericSize <= 0) {
    const err = new Error('Dimensiunea fisierului este invalida.');
    err.statusCode = 400;
    err.code = 'INVALID_FILE_SIZE';
    throw err;
  }

  if (numericSize > maxBytes) {
    throw new FileSizeExceededError(numericSize, limitMb);
  }

  const ext = path.extname(String(fileName)).toLowerCase();
  const mime = String(mimeType || '').toLowerCase();

  const isExtensionAllowed = ALLOWED_ARCHIVE_EXTENSIONS.includes(ext);
  // Browserele trimit adesea MIME gol sau application/octet-stream pentru formate RAW/editing (.cr3, .arw, .prproj, .aep, .mkv)
  const isMimeAllowed = !mime || ALLOWED_ARCHIVE_MIMES.includes(mime);

  if (!isExtensionAllowed || !isMimeAllowed) {
    throw new InvalidFileTypeError(mime || ext);
  }

  return true;
}

/**
 * Valideaza un fisier Multer pentru upload clasic
 */
function validateUploadFile(file, options = {}) {
  if (!file) {
    throw new Error('Niciun fisier nu a fost transmis pentru incarcare.');
  }

  return validateUploadMetadata({
    fileName: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
    maxUploadMb: options.maxUploadMb || null,
  });
}

/**
 * Valideaza crearea sau modificarea unui folder
 */
function validateFolderInput(data, { isUpdate = false } = {}) {
  const { name, category, accessMode, status } = data || {};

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

  if (status !== undefined && status !== null && status !== '' && !FOLDER_STATUSES.includes(status)) {
    return { valid: false, error: `Status folder invalid. Valori permise: ${FOLDER_STATUSES.join(', ')}` };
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
  validateUploadMetadata,
  validateUploadFile,
  validateFolderInput,
  validateDocumentUpdate,
  validateGrantPermissionInput,
};
