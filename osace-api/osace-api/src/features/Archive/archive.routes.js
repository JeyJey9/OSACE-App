// src/features/Archive/archive.routes.js
const express = require('express');
const router = express.Router();
const multer = require('multer');
const { checkDriveConnection, getDriveConfig } = require('../../config/googleDrive');
const archiveService = require('./archive.service');
const { ARCHIVE_PERMISSIONS } = require('./archive.constants');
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
    fileSize: (config.maxUploadMb || 50) * 1024 * 1024,
    files: 1,
  },
});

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

module.exports = (pool, verifyToken, verifyAdmin, verifyManager) => {
  // Middleware pre-upload: permite Admin, Coordonator, CAN_UPLOAD_ARCHIVE sau orice user cu permisiune explicita de scriere pe folder
  const requireArchiveUploadAccess = async (req, res, next) => {
    try {
      const { userId, role } = req.user;
      if (role === 'admin' || role === 'coordonator') return next();

      const [hasGlobalUpload, folderUploadRes] = await Promise.all([
        checkGlobalPermission(pool, userId, role, ARCHIVE_PERMISSIONS.CAN_UPLOAD_ARCHIVE),
        pool.query(
          `SELECT 1 FROM archive_folder_permissions
           WHERE user_id = $1 AND permission IN ('upload', 'edit', 'manage')
           LIMIT 1`,
          [userId]
        ),
      ]);

      if (!hasGlobalUpload && folderUploadRes.rowCount === 0) {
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
      const [userRes, globalPerms, rootPerms] = await Promise.all([
        pool.query(
          `SELECT id, display_name, first_name, last_name, email, role, avatar_url,
                  COALESCE(student_verification_status, 'unverified') AS student_verification_status
           FROM users WHERE id = $1`,
          [userId]
        ),
        getUserGlobalArchivePermissions(pool, userId),
        getEffectiveFolderPermissions(pool, req.user, null),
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
  // GET /api/archive/folders?parentId=123
  // =========================================================================
  router.get('/folders', verifyToken, async (req, res) => {
    try {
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

      const { name, parentId, category, departmentId, accessMode } = req.body;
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

      const { name, category, departmentId, accessMode } = req.body || {};
      const updatedFolder = await archiveService.updateFolder(
        pool,
        req.user,
        folderId,
        { name, category, departmentId, accessMode },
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
  // 7. INCARCARE DOCUMENT NOU (Multipart form-data)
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
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');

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

  return router;
};
