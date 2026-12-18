// src/features/Archive/archive.routes.js
const express = require('express');
const router = express.Router();
const multer = require('multer');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { checkDriveConnection, getDriveConfig } = require('../../config/googleDrive');
const archiveService = require('./archive.service');
const googleDriveService = require('../../services/googleDriveService');
const { StreamingZipWriter } = require('../../utils/zipStream');
const { ARCHIVE_PERMISSIONS, ARCHIVE_ACTIONS } = require('./archive.constants');
const {
  isUserVerified,
  getUserGlobalArchivePermissions,
  getEffectiveFolderPermissions,
  checkGlobalPermission,
} = require('./archive.permissions');
const {
  validateUploadFile,
  validateFolderInput,
  validateDocumentUpdate,
  validateGrantPermissionInput,
  sanitizeFileName,
} = require('./archive.validation');

const config = getDriveConfig();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: Math.max(config.maxUploadMb || 150, 150) * 1024 * 1024,
    files: 1,
  },
});

const ALLOWED_DIRECT_ORIGINS = [
  'https://drive.osace.ro',
  'https://app.osace.ro',
  'https://osace.ro',
];

function isAllowedDirectOrigin(origin) {
  if (!origin) return true;
  if (ALLOWED_DIRECT_ORIGINS.includes(origin)) return true;
  if (process.env.NODE_ENV !== 'production') {
    return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
  }
  return false;
}

function getClientIp(req) {
  return req.ip || req.headers['x-forwarded-for'] || req.connection?.remoteAddress || null;
}

function escapeCsvCell(val) {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const publicShareLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Prea multe cereri. Încearcă din nou în câteva minute.' },
});

const publicShareFileLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Prea multe cereri de fișiere. Încearcă din nou în câteva minute.' },
});

const publicDropzoneUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Prea multe încărcări într-un timp scurt. Încearcă din nou în câteva minute.' },
});

function signArchiveTicket(payload, expiresIn = '10m') {
  return jwt.sign(payload, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn,
  });
}

function verifyArchiveTicket(token, expectedPurpose) {
  try {
    const decoded = jwt.verify(String(token || ''), process.env.JWT_SECRET, {
      algorithms: ['HS256'],
    });
    if (!decoded || decoded.purpose !== expectedPurpose) {
      const err = new Error('Ticket de acces invalid.');
      err.statusCode = 403;
      throw err;
    }
    return decoded;
  } catch (err) {
    if (!err.statusCode) {
      err.statusCode = 401;
      err.message = 'Ticket-ul de acces a expirat sau este invalid.';
    }
    throw err;
  }
}

async function streamDocumentModeResponse({ pool, req, res, doc, mode, actorUserId = null, ip = null, extraAuditDetails = {} }) {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  if (mode === 'thumbnail') {
    const thumb = await googleDriveService.getFileThumbnail(doc.drive_file_id, 480);
    if (!thumb || !thumb.buffer) {
      return res.status(404).json({ error: 'Thumbnail indisponibil pentru acest document.' });
    }
    res.setHeader('Content-Type', thumb.contentType || 'image/jpeg');
    res.setHeader('Content-Length', String(thumb.buffer.length));
    res.setHeader('Cache-Control', 'private, max-age=600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(thumb.buffer);
  }

  if (mode === 'preview') {
    const hdPreview = await googleDriveService.getFileThumbnail(doc.drive_file_id, 1600);
    if (hdPreview && hdPreview.buffer) {
      res.setHeader('Content-Type', hdPreview.contentType || 'image/jpeg');
      res.setHeader('Content-Length', String(hdPreview.buffer.length));
      res.setHeader('Cache-Control', 'private, max-age=900');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      archiveService.logArchiveAccess(pool, {
        documentId: doc.id,
        folderId: doc.folder_id || null,
        userId: actorUserId,
        action: ARCHIVE_ACTIONS.DOCUMENT_PREVIEW,
        ip,
        details: { name: doc.name, mode: 'preview-hd', ...extraAuditDetails },
      });
      return res.send(hdPreview.buffer);
    }
    // Fallback to raw stream if Google Drive has no preview thumbnail for this file
    mode = 'stream';
  }

  const safeFilename = sanitizeFileName(doc.original_name || doc.name || `document-${doc.id}`);

  if (mode === 'stream') {
    const rangeHeader = req.headers.range;
    const driveRes = await googleDriveService.downloadFileStream(doc.drive_file_id, {
      headers: rangeHeader ? { Range: rangeHeader } : undefined,
      fullResponse: true,
    });

    const status = driveRes.status === 206 ? 206 : 200;
    const upstreamHeaders = driveRes.headers || {};
    res.status(status);
    res.setHeader('Content-Type', doc.mime_type || upstreamHeaders['content-type'] || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(safeFilename)}"`);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const isImageDoc = String(doc.mime_type || '').toLowerCase().startsWith('image/');
    res.setHeader('Cache-Control', isImageDoc ? 'private, max-age=300' : 'private, no-store, max-age=0');
    res.removeHeader('X-Frame-Options');
    res.setHeader(
      'Content-Security-Policy',
      "frame-ancestors 'self' https://drive.osace.ro https://app.osace.ro https://osace.ro http://localhost:5174 http://localhost:5173"
    );

    if (upstreamHeaders['content-range']) {
      res.setHeader('Content-Range', upstreamHeaders['content-range']);
    }
    if (upstreamHeaders['content-length']) {
      res.setHeader('Content-Length', upstreamHeaders['content-length']);
    } else if (status === 200 && doc.size_bytes) {
      res.setHeader('Content-Length', String(doc.size_bytes));
    }

    if (!rangeHeader || rangeHeader.startsWith('bytes=0-')) {
      archiveService.logArchiveAccess(pool, {
        documentId: doc.id,
        folderId: doc.folder_id || null,
        userId: actorUserId,
        action: ARCHIVE_ACTIONS.DOCUMENT_PREVIEW,
        ip,
        details: { name: doc.name, mode: 'stream', ...extraAuditDetails },
      });
    }

    res.on('close', () => {
      if (typeof driveRes.stream?.destroy === 'function') {
        driveRes.stream.destroy();
      }
    });
    driveRes.stream.on('error', (streamErr) => {
      console.error('[ArchiveRoute] Stream error:', streamErr.message);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Eroare la transmiterea fluxului media.' });
      }
    });
    return driveRes.stream.pipe(res);
  }

  // Default: 'download' (native streaming download with 0 MB browser RAM)
  const fileStream = await googleDriveService.downloadFileStream(doc.drive_file_id);
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(safeFilename)}"`);
  res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
  if (doc.size_bytes) {
    res.setHeader('Content-Length', String(doc.size_bytes));
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');

  archiveService.logArchiveAccess(pool, {
    documentId: doc.id,
    folderId: doc.folder_id || null,
    userId: actorUserId,
    action: ARCHIVE_ACTIONS.DOCUMENT_DOWNLOAD,
    ip,
    details: { name: doc.name, mode: 'ticket-download', ...extraAuditDetails },
  });

  res.on('close', () => {
    if (typeof fileStream?.destroy === 'function') {
      fileStream.destroy();
    }
  });
  fileStream.on('error', (streamErr) => {
    console.error('[ArchiveRoute] Download ticket stream error:', streamErr.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Eroare la descărcarea fluxului.' });
    }
  });
  return fileStream.pipe(res);
}

module.exports = (pool, verifyToken, verifyAdmin, verifyManager) => {
  // Middleware pre-upload: permite Admin, Coordonator, CAN_UPLOAD_ARCHIVE sau orice user cu permisiune explicita de scriere pe folder
  const requireArchiveUploadAccess = async (req, res, next) => {
    try {
      const { userId, role } = req.user;
      if (role === 'admin' || role === 'coordonator') return next();

      const [hasGlobalUpload, hasLargeUpload, folderUploadRes] = await Promise.all([
        checkGlobalPermission(pool, userId, role, ARCHIVE_PERMISSIONS.CAN_UPLOAD_ARCHIVE),
        checkGlobalPermission(pool, userId, role, ARCHIVE_PERMISSIONS.CAN_UPLOAD_LARGE_ARCHIVE),
        pool.query(
          `SELECT 1 FROM archive_folder_permissions
           WHERE user_id = $1 AND permission IN ('upload', 'edit', 'manage')
           LIMIT 1`,
          [userId]
        ),
      ]);

      if (!hasGlobalUpload && !hasLargeUpload && folderUploadRes.rowCount === 0) {
        return res.status(403).json({ error: 'Nu ai permisiunea de a incarca documente in arhiva.' });
      }
      next();
    } catch (err) {
      console.error('[ArchiveRoute] Error checking upload permission:', err);
      return res.status(500).json({ error: 'Eroare la verificarea permisiunilor de incarcare.' });
    }
  };

  // =========================================================================
  // 0. PROFIL & PERMISIUNI CURENTE IN ARHIVA
  // GET /api/archive/me
  // =========================================================================
  router.get('/me', verifyToken, async (req, res) => {
    try {
      const { userId } = req.user;
      const [userRes, globalPerms, rootPerms, uploadLimits] = await Promise.all([
        pool.query(
          `SELECT id, display_name, first_name, last_name, email, role, avatar_url,
                  COALESCE(student_verification_status, 'unverified') AS student_verification_status
           FROM users WHERE id = $1`,
          [userId]
        ),
        getUserGlobalArchivePermissions(pool, userId),
        getEffectiveFolderPermissions(pool, req.user, null),
        archiveService.getUserUploadLimits(pool, req.user),
      ]);

      if (userRes.rowCount === 0) {
        return res.status(404).json({ error: 'Utilizator negasit.' });
      }

      const dbUser = userRes.rows[0];
      return res.json({
        user: {
          ...dbUser,
          isVerified: isUserVerified({
            role: dbUser.role,
            studentVerificationStatus: dbUser.student_verification_status,
          }),
        },
        globalPermissions: Array.from(globalPerms),
        rootPermissions: rootPerms,
        uploadLimits,
      });
    } catch (err) {
      console.error('[ArchiveRoute] Error in GET /me:', err);
      return res.status(500).json({ error: 'Eroare la preluarea profilului de arhiva.' });
    }
  });

  // =========================================================================
  // 0B. CAUTARE UTILIZATORI PENTRU USER PICKER PERMISIUNI
  // GET /api/archive/users/search?q=...
  // =========================================================================
  router.get('/users/search', verifyToken, async (req, res) => {
    try {
      const { userId, role } = req.user;
      if (role !== 'admin' && role !== 'coordonator') {
        const manageCheck = await pool.query(
          `SELECT 1 FROM archive_folder_permissions WHERE user_id = $1 AND permission = 'manage' LIMIT 1`,
          [userId]
        );
        if (manageCheck.rowCount === 0) {
          return res.status(403).json({ error: 'Nu ai permisiunea de a cauta utilizatori.' });
        }
      }

      const rawQ = String(req.query.q || '').trim();
      const escaped = rawQ.replace(/[\\%_]/g, '\\$&');
      const pattern = `%${escaped}%`;

      const usersRes = await pool.query(
        `SELECT id, display_name, first_name, last_name, email, role,
                COALESCE(student_verification_status, 'unverified') AS student_verification_status
         FROM users
         WHERE ($1 = '' OR display_name ILIKE $2 ESCAPE '\\' OR email ILIKE $2 ESCAPE '\\'
                OR first_name ILIKE $2 ESCAPE '\\' OR last_name ILIKE $2 ESCAPE '\\'
                OR CAST(id AS TEXT) = $1)
         ORDER BY CASE WHEN role = 'admin' THEN 1 WHEN role = 'coordonator' THEN 2 ELSE 3 END,
                  display_name ASC NULLS LAST, email ASC
         LIMIT 20`,
        [rawQ, pattern]
      );

      return res.json(usersRes.rows);
    } catch (err) {
      console.error('[ArchiveRoute] Error in GET /users/search:', err);
      return res.status(500).json({ error: 'Eroare la cautarea utilizatorilor.' });
    }
  });

  // =========================================================================
  // 1. HEALTH & DIAGNOSTICS (Admin & Manager)
  // =========================================================================
  router.get('/health', [verifyToken, verifyManager], async (req, res) => {
    try {
      const status = await checkDriveConnection();
      return res.json({
        status: status.connected ? 'ok' : 'error',
        diagnostics: status,
      });
    } catch (err) {
      console.error('[ArchiveRoute] Error in /health:', err);
      return res.status(500).json({ error: 'Eroare la verificarea conexiunii Google Drive.' });
    }
  });

  // =========================================================================
  // 2. INITIALIZARE STRUCTURA FOLDERE (Admin Only)
  // =========================================================================
  router.post('/init-structure', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const structure = await archiveService.initDefaultFolderStructure(pool, req.user.userId, getClientIp(req));
      return res.status(201).json({
        message: 'Structura de foldere a fost initializata cu succes!',
        structure,
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in /init-structure:', err);
      return res.status(500).json({ error: 'Eroare la initializarea structurii de foldere.' });
    }
  });

  // =========================================================================
  // 3. STATISTICI GENERALE ARHIVA (Admin & Manager)
  // =========================================================================
  router.get('/stats', [verifyToken, verifyManager], async (req, res) => {
    try {
      const stats = await archiveService.getArchiveStats(pool, req.user.role);
      return res.json(stats);
    } catch (err) {
      console.error('[ArchiveRoute] Error in /stats:', err);
      return res.status(500).json({ error: 'Eroare la preluarea statisticilor.' });
    }
  });

  // =========================================================================
  // 3B. CONTINUT RADACINA (Foldere + Documente root + Permisiuni root)
  // GET /api/archive/root
  // =========================================================================
  router.get('/root', verifyToken, async (req, res) => {
    try {
      const rootContents = await archiveService.getRootContents(pool, req.user);
      return res.json(rootContents);
    } catch (err) {
      console.error('[ArchiveRoute] Error in GET /root:', err);
      return res.status(500).json({ error: 'Eroare la incarcarea arhivei.' });
    }
  });

  // =========================================================================
  // 4. LISTARE FOLDERE
  // GET /api/archive/folders?parentId=123  sau ?all=true(&uploadable=true)
  // =========================================================================
  router.get('/folders', verifyToken, async (req, res) => {
    try {
      if (String(req.query.all || '').toLowerCase() === 'true') {
        const requireUpload = String(req.query.uploadable || '').toLowerCase() === 'true';
        const allFolders = await archiveService.getAllAccessibleFolders(pool, req.user, { requireUpload });
        return res.json(allFolders);
      }

      const parentId = req.query.parentId ? parseInt(req.query.parentId, 10) : null;
      if (req.query.parentId && isNaN(parentId)) {
        return res.status(400).json({ error: 'Parametrul parentId este invalid.' });
      }

      const folders = await archiveService.getFolders(pool, req.user, parentId);
      return res.json(folders);
    } catch (err) {
      console.error('[ArchiveRoute] Error in GET /folders:', err);
      return res.status(500).json({ error: 'Eroare la listarea folderelor.' });
    }
  });

  // =========================================================================
  // 5. DETALII FOLDER & CONTINUT (Subfoldere + Documente + Breadcrumbs + Permisiuni)
  // GET /api/archive/folders/:id
  // =========================================================================
  router.get('/folders/:id', verifyToken, async (req, res) => {
    try {
      const folderId = parseInt(req.params.id, 10);
      if (isNaN(folderId)) {
        return res.status(400).json({ error: 'ID-ul folderului este invalid.' });
      }

      const contents = await archiveService.getFolderContents(pool, req.user, folderId, getClientIp(req));
      return res.json(contents);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error(`[ArchiveRoute] Error in GET /folders/${req.params.id}:`, err);
      return res.status(500).json({ error: 'Eroare la preluarea continutului folderului.' });
    }
  });

  // =========================================================================
  // 6. CREARE SUBFOLDER NOU
  // POST /api/archive/folders
  // =========================================================================
  router.post('/folders', verifyToken, async (req, res) => {
    try {
      const validation = validateFolderInput(req.body || {});
      if (!validation.valid) {
        return res.status(400).json({ error: validation.error });
      }

      const { name, parentId, category, departmentId, accessMode, status } = req.body;
      const parsedParentId = parentId ? parseInt(parentId, 10) : null;

      const folder = await archiveService.createSubfolder(
        pool,
        req.user,
        {
          name: name.trim(),
          parentId: parsedParentId,
          category: category || null,
          departmentId: departmentId || null,
          accessMode: accessMode || null,
          status: status || null,
        },
        getClientIp(req)
      );

      return res.status(201).json({
        message: 'Folder creat cu succes.',
        folder,
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /folders:', err);
      return res.status(500).json({ error: 'Eroare la crearea folderului.' });
    }
  });

  // =========================================================================
  // 6A-bis. REORDONARE DIRECTOARE (Drag & Drop)
  // PUT /api/archive/folders/reorder
  // NOTA: Trebuie declarata INAINTE de PUT /folders/:id!
  // =========================================================================
  router.put('/folders/reorder', verifyToken, async (req, res) => {
    try {
      const { parentId = null, orderedIds } = req.body || {};
      const result = await archiveService.reorderFolders(
        pool,
        req.user,
        { parentId, orderedIds },
        getClientIp(req)
      );

      return res.json({
        message: 'Ordinea directoarelor a fost salvată.',
        ...result,
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in PUT /folders/reorder:', err);
      return res.status(500).json({ error: 'Eroare la reordonarea directoarelor.' });
    }
  });

  // =========================================================================
  // 6A-ter. ASIGURARE STRUCTURA SUBFOLDERE PENTRU FOLDER UPLOAD
  // POST /api/archive/folders/ensure-path
  // =========================================================================
  router.post('/folders/ensure-path', [verifyToken, requireArchiveUploadAccess], async (req, res) => {
    try {
      const { parentId = null, relativePath = '' } = req.body || {};
      const parsedParentId = parentId ? parseInt(parentId, 10) : null;
      const folder = await archiveService.ensureFolderRelativePath(
        pool,
        req.user,
        parsedParentId,
        relativePath,
        getClientIp(req)
      );
      return res.json({ folder });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /folders/ensure-path:', err);
      return res.status(500).json({ error: 'Eroare la crearea structurii de subfoldere.' });
    }
  });

  // =========================================================================
  // 6B. EDITARE FOLDER
  // PUT /api/archive/folders/:id
  // =========================================================================
  router.put('/folders/:id', verifyToken, async (req, res) => {
    try {
      const folderId = parseInt(req.params.id, 10);
      if (isNaN(folderId)) {
        return res.status(400).json({ error: 'ID folder invalid.' });
      }

      const validation = validateFolderInput(req.body || {}, { isUpdate: true });
      if (!validation.valid) {
        return res.status(400).json({ error: validation.error });
      }

      const { name, category, departmentId, accessMode, status } = req.body || {};
      const updatedFolder = await archiveService.updateFolder(
        pool,
        req.user,
        folderId,
        { name, category, departmentId, accessMode, status },
        getClientIp(req)
      );

      return res.json({
        message: 'Folderul a fost actualizat cu succes.',
        folder: updatedFolder,
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in PUT /folders/:id:', err);
      return res.status(500).json({ error: 'Eroare la modificarea folderului.' });
    }
  });

  // =========================================================================
  // 6B-bis. ACTUALIZARE RAPIDA STATUS FOLDER
  // PATCH /api/archive/folders/:id/status
  // =========================================================================
  router.patch('/folders/:id/status', verifyToken, async (req, res) => {
    try {
      const folderId = parseInt(req.params.id, 10);
      if (isNaN(folderId)) {
        return res.status(400).json({ error: 'ID folder invalid.' });
      }

      const { status = null } = req.body || {};
      const updatedFolder = await archiveService.updateFolderStatus(
        pool,
        req.user,
        folderId,
        status,
        getClientIp(req)
      );

      return res.json({
        message: 'Statusul folderului a fost actualizat.',
        folder: updatedFolder,
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in PATCH /folders/:id/status:', err);
      return res.status(500).json({ error: 'Eroare la actualizarea statusului folderului.' });
    }
  });

  // =========================================================================
  // 6C. STERGERE FOLDER
  // DELETE /api/archive/folders/:id
  // =========================================================================
  router.delete('/folders/:id', verifyToken, async (req, res) => {
    try {
      const folderId = parseInt(req.params.id, 10);
      if (isNaN(folderId)) {
        return res.status(400).json({ error: 'ID folder invalid.' });
      }

      const result = await archiveService.deleteFolder(pool, req.user, folderId, getClientIp(req));
      return res.json(result);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in DELETE /folders/:id:', err);
      return res.status(500).json({ error: 'Eroare la stergerea folderului.' });
    }
  });

  // =========================================================================
  // 6D. MUTARE & COPIERE FOLDER
  // POST /api/archive/folders/:id/move
  // POST /api/archive/folders/:id/copy
  // =========================================================================
  router.post('/folders/:id/move', verifyToken, async (req, res) => {
    try {
      const folderId = parseInt(req.params.id, 10);
      if (isNaN(folderId)) {
        return res.status(400).json({ error: 'ID folder invalid.' });
      }

      const targetParentId =
        req.body?.targetParentId !== undefined ? req.body.targetParentId : req.body?.targetFolderId;
      const result = await archiveService.moveFolder(pool, req.user, folderId, targetParentId ?? null, getClientIp(req));
      return res.json({
        message: result.unchanged ? 'Folderul se află deja în această locație.' : 'Folderul a fost mutat cu succes.',
        ...result,
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /folders/:id/move:', err);
      return res.status(500).json({ error: 'Eroare la mutarea folderului.' });
    }
  });

  router.post('/folders/:id/copy', verifyToken, async (req, res) => {
    try {
      const folderId = parseInt(req.params.id, 10);
      if (isNaN(folderId)) {
        return res.status(400).json({ error: 'ID folder invalid.' });
      }

      const targetParentId =
        req.body?.targetParentId !== undefined ? req.body.targetParentId : req.body?.targetFolderId;
      const result = await archiveService.copyFolder(
        pool,
        req.user,
        folderId,
        targetParentId ?? null,
        { name: req.body?.name || null },
        getClientIp(req)
      );
      return res.status(201).json({
        message: 'Folderul a fost copiat cu succes.',
        ...result,
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /folders/:id/copy:', err);
      return res.status(500).json({ error: 'Eroare la copierea folderului.' });
    }
  });

  // =========================================================================
  // 6E. TRANSFER UNIFICAT (MUTARE / COPIERE SINGLE SAU BULK: FOLDERE + DOCUMENTE)
  // POST /api/archive/transfer
  // =========================================================================
  router.post('/transfer', verifyToken, async (req, res) => {
    try {
      const { mode = 'move', folderIds = [], documentIds = [], targetFolderId = null } = req.body || {};
      const result = await archiveService.batchTransferItems(
        pool,
        req.user,
        { mode, folderIds, documentIds, targetFolderId },
        getClientIp(req)
      );
      return res.json(result);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /transfer:', err);
      return res.status(500).json({ error: 'Eroare la transferul elementelor selectate.' });
    }
  });

  // =========================================================================
  // 7. DIRECT RESUMABLE UPLOAD (Init + Finalize direct catre Google Drive)
  // =========================================================================
  router.post('/documents/direct-init', [verifyToken, requireArchiveUploadAccess], async (req, res) => {
    try {
      const reqOrigin = req.headers.origin;
      if (reqOrigin && !isAllowedDirectOrigin(reqOrigin)) {
        return res.status(403).json({ error: 'Origin neautorizat pentru upload direct.' });
      }

      const { fileName, mimeType, size, folderId, name, category, description } = req.body || {};
      const parsedFolderId = folderId ? parseInt(folderId, 10) : null;

      const session = await archiveService.initDirectUpload(
        pool,
        req.user,
        {
          fileName,
          mimeType,
          size,
          folderId: parsedFolderId,
          name,
          category,
          description,
          origin: reqOrigin || undefined,
        },
        getClientIp(req)
      );

      return res.status(201).json(session);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /documents/direct-init:', err);
      return res.status(500).json({ error: 'Eroare la initializarea transferului direct.' });
    }
  });

  router.post('/documents/direct-finalize', [verifyToken, requireArchiveUploadAccess], async (req, res) => {
    try {
      const { driveFileId, folderId, name, originalName, category, departmentId, eventId, academicYear, description, tags } = req.body || {};
      const parsedFolderId = folderId ? parseInt(folderId, 10) : null;

      const doc = await archiveService.finalizeDirectUpload(
        pool,
        req.user,
        {
          driveFileId,
          folderId: parsedFolderId,
          name,
          originalName,
          category,
          departmentId,
          eventId,
          academicYear,
          description,
          tags,
        },
        getClientIp(req)
      );

      return res.status(201).json({
        message: 'Documentul a fost salvat si arhivat cu succes!',
        document: doc,
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /documents/direct-finalize:', err);
      return res.status(500).json({ error: 'Eroare la finalizarea transferului direct.' });
    }
  });

  // =========================================================================
  // 7A. INCARCARE DOCUMENT NOU (Multipart form-data)
  // POST /api/archive/documents/upload
  // =========================================================================
  router.post('/documents/upload', [verifyToken, requireArchiveUploadAccess, upload.single('file')], async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Niciun fisier atasat pentru incarcare.' });
      }

      validateUploadFile(req.file);

      const metadata = {
        folderId: req.body.folderId ? parseInt(req.body.folderId, 10) : null,
        name: req.body.name,
        category: req.body.category,
        departmentId: req.body.departmentId,
        eventId: req.body.eventId,
        academicYear: req.body.academicYear,
        description: req.body.description,
        tags: req.body.tags,
      };

      const doc = await archiveService.uploadDocument(pool, req.user, req.file, metadata, getClientIp(req));

      return res.status(201).json({
        message: 'Documentul a fost salvat si arhivat cu succes!',
        document: doc,
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /documents/upload:', err);
      return res.status(500).json({ error: 'Eroare la incarcarea documentului.' });
    }
  });

  // =========================================================================
  // 7B. EDITARE / MUTARE DOCUMENT
  // PUT /api/archive/documents/:id
  // =========================================================================
  router.put('/documents/:id', verifyToken, async (req, res) => {
    try {
      const documentId = parseInt(req.params.id, 10);
      if (isNaN(documentId)) {
        return res.status(400).json({ error: 'ID document invalid.' });
      }

      const validation = validateDocumentUpdate(req.body || {});
      if (!validation.valid) {
        return res.status(400).json({ error: validation.error });
      }

      const updated = await archiveService.updateDocument(pool, req.user, documentId, req.body || {}, getClientIp(req));
      return res.json({
        message: 'Document actualizat cu succes.',
        document: updated,
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error(`[ArchiveRoute] Error in PUT /documents/${req.params.id}:`, err);
      return res.status(500).json({ error: 'Eroare la actualizarea documentului.' });
    }
  });

  // =========================================================================
  // 7C. VERSIUNI DOCUMENT (Istoric & Upload versiune noua)
  // =========================================================================
  router.get('/documents/:id/versions', verifyToken, async (req, res) => {
    try {
      const documentId = parseInt(req.params.id, 10);
      if (isNaN(documentId)) {
        return res.status(400).json({ error: 'ID document invalid.' });
      }
      const versions = await archiveService.getDocumentVersions(pool, req.user, documentId);
      return res.json(versions);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error(`[ArchiveRoute] Error in GET /documents/${req.params.id}/versions:`, err);
      return res.status(500).json({ error: 'Eroare la preluarea versiunilor.' });
    }
  });

  router.post('/documents/:id/versions', [verifyToken, requireArchiveUploadAccess, upload.single('file')], async (req, res) => {
    try {
      const documentId = parseInt(req.params.id, 10);
      if (isNaN(documentId)) {
        return res.status(400).json({ error: 'ID document invalid.' });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'Niciun fisier atasat.' });
      }
      validateUploadFile(req.file);

      const updatedDoc = await archiveService.uploadDocumentVersion(
        pool,
        req.user,
        documentId,
        req.file,
        req.body?.changeSummary || '',
        getClientIp(req)
      );
      return res.status(201).json({
        message: 'Versiunea noua a fost incarcata cu succes.',
        document: updatedDoc,
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error(`[ArchiveRoute] Error in POST /documents/${req.params.id}/versions:`, err);
      return res.status(500).json({ error: 'Eroare la incarcarea versiunii noi.' });
    }
  });

  // =========================================================================
  // 8. DESCARCARE DOCUMENT (Secure Proxy Stream)
  // =========================================================================
  router.get('/documents/:id/download', verifyToken, async (req, res) => {
    try {
      const documentId = parseInt(req.params.id, 10);
      if (isNaN(documentId)) {
        return res.status(400).json({ error: 'ID document invalid.' });
      }

      const { stream, document } = await archiveService.downloadDocument(pool, req.user, documentId, getClientIp(req));

      const safeFilename = sanitizeFileName(document.name || document.original_name);
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(safeFilename)}"`);
      res.setHeader('Content-Type', document.mime_type || 'application/octet-stream');
      if (document.size_bytes) {
        res.setHeader('Content-Length', document.size_bytes);
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');

      stream.on('error', (streamErr) => {
        console.error('[ArchiveRoute] Error in download stream:', streamErr);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Eroare la transmiterea fluxului de date.' });
        }
      });

      stream.pipe(res);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error(`[ArchiveRoute] Error in download document ${req.params.id}:`, err);
      return res.status(500).json({ error: 'Eroare la descarcarea documentului.' });
    }
  });

  // =========================================================================
  // 8B. PREVIZUALIZARE DOCUMENT INLINE
  // =========================================================================
  router.get('/documents/:id/preview', verifyToken, async (req, res) => {
    try {
      const documentId = parseInt(req.params.id, 10);
      if (isNaN(documentId)) {
        return res.status(400).json({ error: 'ID document invalid.' });
      }

      const { stream, document } = await archiveService.previewDocument(pool, req.user, documentId, getClientIp(req));

      const safeFilename = sanitizeFileName(document.name || document.original_name);
      res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(safeFilename)}"`);
      res.setHeader('Content-Type', document.mime_type || 'application/octet-stream');
      if (document.size_bytes) {
        res.setHeader('Content-Length', document.size_bytes);
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline';");
      const isImageDoc = String(document.mime_type || '').toLowerCase().startsWith('image/');
      res.setHeader('Cache-Control', isImageDoc ? 'private, max-age=300' : 'private, no-store, max-age=0');

      stream.on('error', (streamErr) => {
        console.error('[ArchiveRoute] Error in preview stream:', streamErr);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Eroare la transmiterea fluxului de previzualizare.' });
        }
      });

      stream.pipe(res);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error(`[ArchiveRoute] Error in preview document ${req.params.id}:`, err);
      return res.status(500).json({ error: 'Eroare la previzualizarea documentului.' });
    }
  });

  // =========================================================================
  // 9. STERGERE DOCUMENT (Soft Delete -> Cos de Reciclare)
  // =========================================================================
  router.delete('/documents/:id', verifyToken, async (req, res) => {
    try {
      const documentId = parseInt(req.params.id, 10);
      if (isNaN(documentId)) {
        return res.status(400).json({ error: 'ID document invalid.' });
      }

      const result = await archiveService.deleteDocument(pool, req.user, documentId, getClientIp(req));
      return res.json(result);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error(`[ArchiveRoute] Error in DELETE /documents/${req.params.id}:`, err);
      return res.status(500).json({ error: 'Eroare la stergerea documentului.' });
    }
  });

  // =========================================================================
  // 9B. COS DE RECICLARE (Trash Management)
  // =========================================================================
  router.get('/trash', [verifyToken, verifyManager], async (req, res) => {
    try {
      const docs = await archiveService.getTrashDocuments(pool, req.user);
      return res.json(docs);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in GET /trash:', err);
      return res.status(500).json({ error: 'Eroare la preluarea documentelor din cos.' });
    }
  });

  router.post('/documents/:id/move', verifyToken, async (req, res) => {
    try {
      const documentId = parseInt(req.params.id, 10);
      if (isNaN(documentId)) {
        return res.status(400).json({ error: 'ID document invalid.' });
      }

      const targetFolderId =
        req.body?.targetFolderId !== undefined ? req.body.targetFolderId : req.body?.folderId;
      const result = await archiveService.moveDocument(pool, req.user, documentId, targetFolderId ?? null, getClientIp(req));
      return res.json({
        message: result.unchanged ? 'Documentul se află deja în acest folder.' : 'Documentul a fost mutat cu succes.',
        ...result,
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error(`[ArchiveRoute] Error in POST /documents/${req.params.id}/move:`, err);
      return res.status(500).json({ error: 'Eroare la mutarea documentului.' });
    }
  });

  router.post('/documents/:id/copy', verifyToken, async (req, res) => {
    try {
      const documentId = parseInt(req.params.id, 10);
      if (isNaN(documentId)) {
        return res.status(400).json({ error: 'ID document invalid.' });
      }

      const targetFolderId =
        req.body?.targetFolderId !== undefined ? req.body.targetFolderId : req.body?.folderId;
      const document = await archiveService.copyDocument(
        pool,
        req.user,
        documentId,
        targetFolderId ?? null,
        { name: req.body?.name || null },
        getClientIp(req)
      );
      return res.status(201).json({
        message: 'Documentul a fost copiat cu succes.',
        document,
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error(`[ArchiveRoute] Error in POST /documents/${req.params.id}/copy:`, err);
      return res.status(500).json({ error: 'Eroare la copierea documentului.' });
    }
  });

  router.post('/documents/:id/restore', [verifyToken, verifyManager], async (req, res) => {
    try {
      const documentId = parseInt(req.params.id, 10);
      if (isNaN(documentId)) {
        return res.status(400).json({ error: 'ID document invalid.' });
      }

      const restored = await archiveService.restoreDocument(pool, req.user, documentId, getClientIp(req));
      return res.json({ message: 'Documentul a fost restaurat cu succes.', document: restored });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error(`[ArchiveRoute] Error restoring document ${req.params.id}:`, err);
      return res.status(500).json({ error: 'Eroare la restaurarea documentului.' });
    }
  });

  router.delete('/documents/:id/permanent', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const documentId = parseInt(req.params.id, 10);
      if (isNaN(documentId)) {
        return res.status(400).json({ error: 'ID document invalid.' });
      }

      const result = await archiveService.permanentDeleteDocument(pool, req.user, documentId, getClientIp(req));
      return res.json(result);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error(`[ArchiveRoute] Error permanent deleting document ${req.params.id}:`, err);
      return res.status(500).json({ error: 'Eroare la stergerea definitiva.' });
    }
  });

  router.delete('/trash/empty', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const result = await archiveService.emptyTrash(pool, req.user, getClientIp(req));
      return res.json(result);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error emptying trash:', err);
      return res.status(500).json({ error: 'Eroare la golirea cosului de reciclare.' });
    }
  });

  // =========================================================================
  // 9C. PERMISIUNI GRANULARE FOLDERE (Admin sau Folder Manager)
  // =========================================================================
  router.get('/folders/:id/permissions', verifyToken, async (req, res) => {
    try {
      const folderId = parseInt(req.params.id, 10);
      if (isNaN(folderId)) {
        return res.status(400).json({ error: 'ID folder invalid.' });
      }

      const permissions = await archiveService.getFolderPermissions(pool, req.user, folderId);
      return res.json(permissions);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in GET /folders/:id/permissions:', err);
      return res.status(500).json({ error: 'Eroare la preluarea permisiunilor folderului.' });
    }
  });

  router.post('/folders/:id/permissions', verifyToken, async (req, res) => {
    try {
      const folderId = parseInt(req.params.id, 10);
      if (isNaN(folderId)) {
        return res.status(400).json({ error: 'ID folder invalid.' });
      }

      const validation = validateGrantPermissionInput(req.body || {});
      if (!validation.valid) {
        return res.status(400).json({ error: validation.error });
      }

      const { targetUserId, targetEmail, identifier, permission } = req.body || {};
      const target = targetEmail || identifier || targetUserId;

      const perm = await archiveService.grantFolderPermission(
        pool,
        req.user,
        folderId,
        target,
        permission,
        getClientIp(req)
      );
      return res.status(201).json({ message: 'Permisiune acordata cu succes.', permission: perm });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /folders/:id/permissions:', err);
      return res.status(500).json({ error: 'Eroare la acordarea permisiunii.' });
    }
  });

  router.delete('/folders/:id/permissions/:targetUserId', verifyToken, async (req, res) => {
    try {
      const folderId = parseInt(req.params.id, 10);
      const targetUserId = parseInt(req.params.targetUserId, 10);

      if (isNaN(folderId) || isNaN(targetUserId)) {
        return res.status(400).json({ error: 'Parametri invalizi.' });
      }

      const result = await archiveService.revokeFolderPermission(pool, req.user, folderId, targetUserId, getClientIp(req));
      return res.json(result);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in DELETE /folders/:id/permissions:', err);
      return res.status(500).json({ error: 'Eroare la revocarea permisiunii.' });
    }
  });

  // =========================================================================
  // 10. CAUTARE DOCUMENT
  // =========================================================================
  router.get('/search', verifyToken, async (req, res) => {
    try {
      const { q, category, departmentId, year, limit, offset } = req.query;

      const parsedLimit = Math.min(parseInt(limit, 10) || 50, 100);
      const parsedOffset = Math.max(parseInt(offset, 10) || 0, 0);

      const results = await archiveService.searchDocuments(pool, req.user, {
        query: q,
        category,
        departmentId,
        year,
        limit: parsedLimit,
        offset: parsedOffset,
      });

      return res.json(results);
    } catch (err) {
      console.error('[ArchiveRoute] Error in /search:', err);
      return res.status(500).json({ error: 'Eroare la cautarea documentelor.' });
    }
  });

  // =========================================================================
  // 11. AUDIT ACCESS LOGS (Admin Only) + FILTRE + CSV EXPORT
  // =========================================================================
  router.get('/access-logs', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const { action, result, userId, search, from, to, page, limit, format } = req.query;
      const isCsv = String(format || '').toLowerCase() === 'csv';

      const data = await archiveService.getAccessLogs(pool, {
        action,
        result,
        userId,
        search,
        from,
        to,
        page: isCsv ? 1 : page,
        limit: isCsv ? 1000 : (limit || 50),
      });

      if (isCsv) {
        const headers = ['ID', 'Data', 'Utilizator', 'Email', 'Actiune', 'Rezultat', 'Document', 'Folder', 'IP', 'Detalii'];
        const lines = [
          headers.join(','),
          ...data.logs.map((row) =>
            [
              row.id,
              row.created_at ? new Date(row.created_at).toISOString() : '',
              row.user_name || '',
              row.user_email || '',
              row.action || '',
              row.result || '',
              row.document_name || '',
              row.folder_name || '',
              row.ip_address || '',
              row.details ? JSON.stringify(row.details) : '',
            ]
              .map(escapeCsvCell)
              .join(',')
          ),
        ];

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="archive-audit-logs.csv"');
        return res.send('\uFEFF' + lines.join('\r\n'));
      }

      return res.json(data);
    } catch (err) {
      console.error('[ArchiveRoute] Error in /access-logs:', err);
      return res.status(500).json({ error: 'Eroare la preluarea jurnalelor de acces.' });
    }
  });

  // =========================================================================
  // 12. DUPLICATE CHECK, STREAMING TICKETS, THUMBNAILS & BULK ZIP
  // =========================================================================
  router.post('/documents/check-duplicates', verifyToken, async (req, res) => {
    try {
      const { folderId = null, items = [] } = req.body || {};
      const parsedFolderId = folderId ? parseInt(folderId, 10) : null;
      const duplicates = await archiveService.checkDuplicateDocuments(pool, req.user, parsedFolderId, items);
      return res.json({ duplicates });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /documents/check-duplicates:', err);
      return res.status(500).json({ error: 'Eroare la verificarea duplicatelor.' });
    }
  });

  const resolveTicketUser = async (decoded) => {
    if (decoded.studentVerificationStatus) {
      return {
        userId: decoded.userId,
        role: decoded.role,
        studentVerificationStatus: decoded.studentVerificationStatus,
      };
    }
    const uRes = await pool.query(
      `SELECT role, COALESCE(student_verification_status, 'unverified') AS svs
       FROM users WHERE id = $1`,
      [decoded.userId]
    );
    const row = uRes.rows[0];
    return {
      userId: decoded.userId,
      role: row?.role || decoded.role,
      studentVerificationStatus: row?.svs || 'unverified',
    };
  };

  router.post('/documents/:id/ticket', verifyToken, async (req, res) => {
    try {
      const documentId = parseInt(req.params.id, 10);
      if (isNaN(documentId)) {
        return res.status(400).json({ error: 'ID document invalid.' });
      }
      const mode = ['download', 'stream', 'thumbnail', 'preview'].includes(req.body?.mode) ? req.body.mode : 'download';
      const doc = await archiveService.getAccessibleDocument(pool, req.user, documentId, 'view');

      const ttl = mode === 'stream' || mode === 'preview' ? '20m' : (mode === 'thumbnail' ? '15m' : '2m');
      const ticket = signArchiveTicket(
        {
          purpose: 'archive_stream_ticket',
          documentId: doc.id,
          userId: req.user.userId,
          role: req.user.role,
          studentVerificationStatus: req.user.studentVerificationStatus || 'unverified',
          mode,
        },
        ttl
      );

      return res.json({ ticket, url: `/archive/stream/${ticket}`, mode });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /documents/:id/ticket:', err);
      return res.status(500).json({ error: 'Eroare la generarea ticketului de acces.' });
    }
  });

  router.post('/thumbnails/tickets', verifyToken, async (req, res) => {
    try {
      const { documentIds = [] } = req.body || {};
      const docs = await archiveService.getAccessibleDocumentsBatch(pool, req.user, documentIds);
      const urls = {};
      for (const doc of docs) {
        const ticket = signArchiveTicket(
          {
            purpose: 'archive_stream_ticket',
            documentId: doc.id,
            userId: req.user.userId,
            role: req.user.role,
            studentVerificationStatus: req.user.studentVerificationStatus || 'unverified',
            mode: 'thumbnail',
          },
          '15m'
        );
        urls[doc.id] = `/archive/stream/${ticket}`;
      }
      return res.json({ urls });
    } catch (err) {
      console.error('[ArchiveRoute] Error in POST /thumbnails/tickets:', err);
      return res.status(500).json({ error: 'Eroare la generarea thumbnail-urilor.' });
    }
  });

  router.get('/stream/:ticket', async (req, res) => {
    try {
      const decoded = verifyArchiveTicket(req.params.ticket, 'archive_stream_ticket');
      const ticketUser = await resolveTicketUser(decoded);
      const doc = await archiveService.getAccessibleDocument(
        pool,
        ticketUser,
        decoded.documentId,
        'view'
      );

      return await streamDocumentModeResponse({
        pool,
        req,
        res,
        doc,
        mode: decoded.mode || 'download',
        actorUserId: decoded.userId,
        ip: getClientIp(req),
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in GET /stream/:ticket:', err);
      if (!res.headersSent) {
        return res.status(500).json({ error: 'Eroare la transmiterea fișierului.' });
      }
    }
  });

  router.post('/documents/bulk-zip-ticket', verifyToken, async (req, res) => {
    try {
      const { documentIds = [], zipName = 'osace-arhiva.zip' } = req.body || {};
      const docs = await archiveService.getAccessibleDocumentsBatch(pool, req.user, documentIds);
      if (docs.length === 0) {
        return res.status(400).json({ error: 'Niciun document accesibil selectat pentru arhivare.' });
      }

      const totalBytes = docs.reduce((sum, d) => sum + Number(d.size_bytes || 0), 0);
      if (totalBytes > 2 * 1024 * 1024 * 1024) {
        return res.status(413).json({ error: 'Arhiva ZIP depășește limita de 2 GB per descărcare grupată.' });
      }

      const cleanZipName = sanitizeFileName(String(zipName || 'osace-arhiva.zip').replace(/\.zip$/i, '')) + '.zip';
      const ticket = signArchiveTicket(
        {
          purpose: 'archive_zip_ticket',
          documentIds: docs.map((d) => d.id),
          userId: req.user.userId,
          role: req.user.role,
          studentVerificationStatus: req.user.studentVerificationStatus || 'unverified',
          zipName: cleanZipName,
        },
        '3m'
      );

      return res.json({ ticket, url: `/archive/zip/${ticket}`, count: docs.length });
    } catch (err) {
      console.error('[ArchiveRoute] Error in POST /documents/bulk-zip-ticket:', err);
      return res.status(500).json({ error: 'Eroare la pregătirea arhivei ZIP.' });
    }
  });

  router.get('/zip/:ticket', async (req, res) => {
    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    try {
      const decoded = verifyArchiveTicket(req.params.ticket, 'archive_zip_ticket');
      const ticketUser = await resolveTicketUser(decoded);
      const docs = await archiveService.getAccessibleDocumentsBatch(
        pool,
        ticketUser,
        decoded.documentIds
      );

      if (docs.length === 0) {
        return res.status(404).json({ error: 'Documentele nu mai sunt disponibile.' });
      }

      const zipFilename = sanitizeFileName(decoded.zipName || 'osace-arhiva.zip');
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(zipFilename)}"`);
      res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const zipWriter = new StreamingZipWriter(res);
      for (const doc of docs) {
        if (clientClosed) break;
        const docStream = await googleDriveService.downloadFileStream(doc.drive_file_id);
        await zipWriter.addStream(doc.original_name || doc.name || `document-${doc.id}`, docStream, doc.created_at);
      }

      if (!clientClosed) {
        await zipWriter.finalize();
      }

      await archiveService.logArchiveAccess(pool, {
        userId: decoded.userId,
        action: ARCHIVE_ACTIONS.DOCUMENT_DOWNLOAD,
        ip: getClientIp(req),
        details: { bulkZip: true, count: docs.length, documentIds: docs.map((d) => d.id) },
      });
    } catch (err) {
      console.error('[ArchiveRoute] Error in GET /zip/:ticket:', err);
      if (!res.headersSent) {
        return res.status(err.statusCode || 500).json({ error: err.message || 'Eroare la generarea arhivei ZIP.' });
      }
      if (!res.writableEnded) res.end();
    }
  });

  // =========================================================================
  // 13. LINK-URI PUBLICE DE PARTAJARE (Cu expirare & parolă opțională)
  // =========================================================================
  router.post('/shares', verifyToken, async (req, res) => {
    try {
      const share = await archiveService.createShareLink(pool, req.user, req.body || {}, getClientIp(req));
      return res.status(201).json({ share });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /shares:', err);
      return res.status(500).json({ error: 'Eroare la crearea link-ului de partajare.' });
    }
  });

  router.get('/shares', verifyToken, async (req, res) => {
    try {
      const { documentId, folderId } = req.query;
      const shares = await archiveService.listShareLinks(pool, req.user, { documentId, folderId });
      return res.json(shares);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in GET /shares:', err);
      return res.status(500).json({ error: 'Eroare la preluarea link-urilor de partajare.' });
    }
  });

  router.delete('/shares/:id', verifyToken, async (req, res) => {
    try {
      const result = await archiveService.revokeShareLink(pool, req.user, req.params.id, getClientIp(req));
      return res.json(result);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in DELETE /shares/:id:', err);
      return res.status(500).json({ error: 'Eroare la revocarea link-ului de partajare.' });
    }
  });

  router.post('/public/share/:token', publicShareLimiter, async (req, res) => {
    try {
      const result = await archiveService.resolvePublicShare(
        pool,
        req.params.token,
        req.body?.password || null,
        getClientIp(req),
        req.body?.folderId ?? null
      );

      const attachPublicUrls = (doc) => {
        const basePayload = {
          purpose: 'archive_share_file',
          shareToken: req.params.token,
          shareId: result.share.id,
          documentId: doc.id,
        };
        const streamTicket = signArchiveTicket({ ...basePayload, mode: 'stream' }, '30m');
        const thumbTicket = signArchiveTicket({ ...basePayload, mode: 'thumbnail' }, '30m');
        const downloadTicket = result.share.allowDownload
          ? signArchiveTicket({ ...basePayload, mode: 'download' }, '30m')
          : null;

        return {
          ...doc,
          streamUrl: `/archive/public/share-file/${streamTicket}`,
          thumbnailUrl: `/archive/public/share-file/${thumbTicket}`,
          downloadUrl: downloadTicket ? `/archive/public/share-file/${downloadTicket}` : null,
        };
      };

      if (result.type === 'document' && result.document) {
        result.document = attachPublicUrls(result.document);
      } else if (result.type === 'folder' && Array.isArray(result.documents)) {
        result.documents = result.documents.map(attachPublicUrls);
      }

      return res.json(result);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /public/share/:token:', err);
      return res.status(500).json({ error: 'Eroare la accesarea link-ului de partajare.' });
    }
  });

  router.get('/public/share-file/:ticket', publicShareFileLimiter, async (req, res) => {
    try {
      const decoded = verifyArchiveTicket(req.params.ticket, 'archive_share_file');
      const mode = ['download', 'stream', 'thumbnail'].includes(decoded.mode) ? decoded.mode : 'stream';

      const shareRes = await pool.query('SELECT * FROM archive_share_links WHERE id = $1 AND token = $2', [
        decoded.shareId,
        decoded.shareToken,
      ]);
      if (shareRes.rowCount === 0 || !shareRes.rows[0].is_active) {
        return res.status(404).json({ error: 'Link-ul de partajare a fost revocat.' });
      }
      const share = shareRes.rows[0];
      if (share.expires_at && new Date(share.expires_at) < new Date()) {
        return res.status(410).json({ error: 'Acest link de partajare a expirat.' });
      }
      if (mode === 'download' && !share.allow_download) {
        return res.status(403).json({ error: 'Descărcarea este dezactivată pentru acest link.' });
      }
      if (
        mode === 'download' &&
        share.max_downloads !== null &&
        share.max_downloads !== undefined &&
        Number(share.download_count) >= Number(share.max_downloads)
      ) {
        return res.status(410).json({ error: 'Limita maximă de descărcări a fost atinsă.' });
      }

      const docRes = await pool.query(
        `SELECT * FROM archive_documents WHERE id = $1 AND status = 'active'`,
        [decoded.documentId]
      );
      if (docRes.rowCount === 0) {
        return res.status(404).json({ error: 'Documentul nu mai este disponibil.' });
      }
      const doc = docRes.rows[0];

      if (share.document_id && share.document_id !== doc.id) {
        return res.status(403).json({ error: 'Acces neautorizat.' });
      }
      if (share.folder_id) {
        const inSubtree = await archiveService.isFolderWithinSubtree(
          pool,
          share.folder_id,
          doc.folder_id
        );
        if (!inSubtree) {
          return res.status(403).json({ error: 'Documentul nu aparține folderului partajat.' });
        }
      }

      if (mode === 'download') {
        await archiveService.incrementShareDownloadCount(pool, share.id);
      }

      return await streamDocumentModeResponse({
        pool,
        req,
        res,
        doc,
        mode,
        actorUserId: null,
        ip: getClientIp(req),
        extraAuditDetails: { viaShareId: share.id },
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in GET /public/share-file/:ticket:', err);
      if (!res.headersSent) {
        return res.status(500).json({ error: 'Eroare la servirea fișierului partajat.' });
      }
    }
  });

  router.post('/public/share/:token/zip-ticket', publicShareLimiter, async (req, res) => {
    try {
      const { share, targetFolder, docs } = await archiveService.resolvePublicShareZipDocs(
        pool,
        req.params.token,
        {
          password: req.body?.password || null,
          folderId: req.body?.folderId ?? null,
          documentIds: Array.isArray(req.body?.documentIds) ? req.body.documentIds : [],
        }
      );

      const cleanZipName =
        sanitizeFileName(String(req.body?.zipName || targetFolder.name || 'osace-share').replace(/\.zip$/i, '')) +
        '.zip';

      const ticket = signArchiveTicket(
        {
          purpose: 'archive_public_zip_ticket',
          shareId: share.id,
          shareToken: req.params.token,
          folderId: targetFolder.id,
          documentIds: docs.map((d) => d.id),
          zipName: cleanZipName,
        },
        '5m'
      );

      return res.json({
        ticket,
        url: `/archive/public/share-zip/${ticket}`,
        count: docs.length,
        zipName: cleanZipName,
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /public/share/:token/zip-ticket:', err);
      return res.status(500).json({ error: 'Eroare la pregătirea arhivei ZIP.' });
    }
  });

  router.get('/public/share-zip/:ticket', publicShareFileLimiter, async (req, res) => {
    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    try {
      const decoded = verifyArchiveTicket(req.params.ticket, 'archive_public_zip_ticket');
      const shareRes = await pool.query('SELECT * FROM archive_share_links WHERE id = $1 AND token = $2', [
        decoded.shareId,
        decoded.shareToken,
      ]);
      if (shareRes.rowCount === 0 || !shareRes.rows[0].is_active) {
        return res.status(404).json({ error: 'Link-ul de partajare a fost revocat.' });
      }
      const share = shareRes.rows[0];
      if (share.expires_at && new Date(share.expires_at) < new Date()) {
        return res.status(410).json({ error: 'Acest link de partajare a expirat.' });
      }
      if (!share.allow_download) {
        return res.status(403).json({ error: 'Descărcarea este dezactivată pentru acest link.' });
      }
      if (
        share.max_downloads !== null &&
        share.max_downloads !== undefined &&
        Number(share.download_count) >= Number(share.max_downloads)
      ) {
        return res.status(410).json({ error: 'Limita maximă de descărcări a fost atinsă.' });
      }

      if (!share.folder_id) {
        return res.status(400).json({ error: 'Arhiva ZIP este disponibilă doar pentru foldere.' });
      }
      const inSubtree = await archiveService.isFolderWithinSubtree(pool, share.folder_id, decoded.folderId);
      if (!inSubtree) {
        return res.status(403).json({ error: 'Folderul nu aparține resursei partajate.' });
      }

      const cleanIds = Array.isArray(decoded.documentIds)
        ? decoded.documentIds.map((x) => parseInt(x, 10)).filter((n) => !isNaN(n) && n > 0)
        : [];
      if (cleanIds.length === 0) {
        return res.status(400).json({ error: 'Niciun fișier selectat.' });
      }

      const docsRes = await pool.query(
        `SELECT id, folder_id, drive_file_id, name, original_name, size_bytes, created_at
         FROM archive_documents
         WHERE folder_id = $1 AND id = ANY($2::int[]) AND status = 'active'
         ORDER BY created_at DESC`,
        [decoded.folderId, cleanIds]
      );
      if (docsRes.rowCount === 0) {
        return res.status(404).json({ error: 'Documentele nu mai sunt disponibile.' });
      }

      const docs = docsRes.rows;
      await archiveService.incrementShareDownloadCount(pool, share.id);

      const zipFilename = sanitizeFileName(decoded.zipName || 'osace-share.zip');
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(zipFilename)}"`);
      res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

      const zipWriter = new StreamingZipWriter(res);
      for (const doc of docs) {
        if (clientClosed) break;
        const docStream = await googleDriveService.downloadFileStream(doc.drive_file_id);
        await zipWriter.addStream(doc.original_name || doc.name || `document-${doc.id}`, docStream, doc.created_at);
      }

      if (!clientClosed) {
        await zipWriter.finalize();
      }

      await archiveService.logArchiveAccess(pool, {
        folderId: decoded.folderId,
        userId: null,
        action: ARCHIVE_ACTIONS.DOCUMENT_DOWNLOAD,
        ip: getClientIp(req),
        details: { bulkZip: true, viaShareId: share.id, count: docs.length, documentIds: docs.map((d) => d.id) },
      });
    } catch (err) {
      if (err.statusCode && !res.headersSent) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in GET /public/share-zip/:ticket:', err);
      if (!res.headersSent) {
        return res.status(500).json({ error: 'Eroare la generarea arhivei ZIP.' });
      }
      res.destroy(err);
    }
  });

  // =========================================================================
  // 14. DROPZONE — UPLOAD EXTERN FĂRĂ CONT (File Request Links)
  // =========================================================================
  const verifyDropzoneSessionToken = (sessionToken, expectedToken) => {
    if (!sessionToken) return false;
    try {
      const decoded = verifyArchiveTicket(sessionToken, 'archive_dropzone_session');
      return decoded.dropzoneToken === String(expectedToken || '');
    } catch {
      return false;
    }
  };

  router.post('/dropzones', verifyToken, async (req, res) => {
    try {
      const dropzone = await archiveService.createDropzone(pool, req.user, req.body || {}, getClientIp(req));
      return res.status(201).json({ dropzone });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /dropzones:', err);
      return res.status(500).json({ error: 'Eroare la crearea link-ului Dropzone.' });
    }
  });

  router.get('/dropzones', verifyToken, async (req, res) => {
    try {
      const dropzones = await archiveService.listDropzones(pool, req.user, { folderId: req.query.folderId });
      return res.json(dropzones);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in GET /dropzones:', err);
      return res.status(500).json({ error: 'Eroare la preluarea link-urilor Dropzone.' });
    }
  });

  router.delete('/dropzones/:id', verifyToken, async (req, res) => {
    try {
      const result = await archiveService.revokeDropzone(pool, req.user, req.params.id, getClientIp(req));
      return res.json(result);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in DELETE /dropzones/:id:', err);
      return res.status(500).json({ error: 'Eroare la revocarea link-ului Dropzone.' });
    }
  });

  router.post('/public/dropzone/:token', publicShareLimiter, async (req, res) => {
    try {
      const result = await archiveService.resolvePublicDropzone(pool, req.params.token, req.body?.password || null);
      const uploadSessionToken = signArchiveTicket(
        {
          purpose: 'archive_dropzone_session',
          dropzoneId: result.dropzone.id,
          dropzoneToken: result.dropzone.token,
        },
        '2h'
      );
      return res.json({ ...result, uploadSessionToken });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /public/dropzone/:token:', err);
      return res.status(500).json({ error: 'Eroare la accesarea link-ului Dropzone.' });
    }
  });

  router.post('/public/dropzone/:token/direct-init', publicDropzoneUploadLimiter, async (req, res) => {
    try {
      const reqOrigin = req.headers.origin;
      if (reqOrigin && !isAllowedDirectOrigin(reqOrigin)) {
        return res.status(403).json({ error: 'Origin neautorizat pentru upload direct.' });
      }

      const { uploadSessionToken, password, fileName, mimeType, size, uploaderName, note } = req.body || {};
      const sessionVerified = verifyDropzoneSessionToken(uploadSessionToken, req.params.token);

      const session = await archiveService.initPublicDropzoneDirectUpload(
        pool,
        req.params.token,
        {
          password: password || null,
          sessionVerified,
          fileName,
          mimeType,
          size,
          uploaderName,
          note,
          origin: reqOrigin || undefined,
        },
        getClientIp(req)
      );
      return res.status(201).json(session);
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /public/dropzone/:token/direct-init:', err);
      return res.status(500).json({ error: 'Eroare la inițializarea încărcării directe.' });
    }
  });

  router.post('/public/dropzone/:token/direct-finalize', publicDropzoneUploadLimiter, async (req, res) => {
    try {
      const { uploadSessionToken, password, driveFileId, originalName, uploaderName, note } = req.body || {};
      const sessionVerified = verifyDropzoneSessionToken(uploadSessionToken, req.params.token);

      const document = await archiveService.finalizePublicDropzoneDirectUpload(
        pool,
        req.params.token,
        {
          password: password || null,
          sessionVerified,
          driveFileId,
          originalName,
          uploaderName,
          note,
        },
        getClientIp(req)
      );
      return res.status(201).json({ message: 'Fișier încărcat cu succes.', document });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /public/dropzone/:token/direct-finalize:', err);
      return res.status(500).json({ error: 'Eroare la finalizarea încărcării.' });
    }
  });

  router.post('/public/dropzone/:token/upload', publicDropzoneUploadLimiter, upload.single('file'), async (req, res) => {
    try {
      const { uploadSessionToken, password, uploaderName, note } = req.body || {};
      const sessionVerified = verifyDropzoneSessionToken(uploadSessionToken, req.params.token);

      const document = await archiveService.uploadPublicDropzoneFile(
        pool,
        req.params.token,
        req.file,
        {
          password: password || null,
          sessionVerified,
          uploaderName,
          note,
        },
        getClientIp(req)
      );
      return res.status(201).json({ message: 'Fișier încărcat cu succes.', document });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('[ArchiveRoute] Error in POST /public/dropzone/:token/upload:', err);
      return res.status(500).json({ error: 'Eroare la încărcarea fișierului.' });
    }
  });

  return router;
};
