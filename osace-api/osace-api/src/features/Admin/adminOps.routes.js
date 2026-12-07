// src/features/Admin/adminOps.routes.js
const express = require('express');
const fs = require('fs');
const path = require('path');
const { checkDriveConnection, getDriveConfig } = require('../../config/googleDrive');
const googleDriveService = require('../../services/googleDriveService');
const { UPLOAD_DIRECTORY, STUDENT_IDS_DIR } = require('../../config/multer');
const { getInstagramTokenStatus, refreshInstagramToken } = require('../../services/instagramTokenService');
const { getWorkersStatus } = require('../../utils/workerStatus');
const { logSystemError, pruneOldErrorLogs } = require('../../utils/errorLogger');
const { logAction } = require('../../utils/auditLog');

const ALLOWED_GLOBAL_PERMISSIONS = [
  { key: 'CAN_VIEW_ARCHIVE', group: 'Arhivă & Drive', label: 'Vizualizare Arhivă' },
  { key: 'CAN_UPLOAD_ARCHIVE', group: 'Arhivă & Drive', label: 'Încărcare Arhivă' },
  { key: 'CAN_UPLOAD_LARGE_ARCHIVE', group: 'Arhivă & Drive', label: 'Upload Fișiere Mari (Media, >150 MB)' },
  { key: 'CAN_DELETE_ARCHIVE', group: 'Arhivă & Drive', label: 'Ștergere Arhivă' },
  { key: 'CAN_MANAGE_ARCHIVE', group: 'Arhivă & Drive', label: 'Administrare Completă Arhivă' },
  { key: 'CAN_CREATE_EVENTS', group: 'Aplicație Mobilă', label: 'Creare Evenimente' },
  { key: 'CAN_EDIT_EVENTS', group: 'Aplicație Mobilă', label: 'Editare Evenimente' },
  { key: 'CAN_DELETE_EVENTS', group: 'Aplicație Mobilă', label: 'Ștergere Evenimente' },
  { key: 'CAN_SCAN_QR_ANYWHERE', group: 'Aplicație Mobilă', label: 'Scanare QR Oriunde' },
  { key: 'CAN_MANAGE_PARTICIPANTS', group: 'Aplicație Mobilă', label: 'Gestiune Participanți' },
  { key: 'CAN_MANAGE_EVENT_TEAMS', group: 'Aplicație Mobilă', label: 'Gestiune Echipe Evenimente' },
];

const clientErrorRateMap = new Map();
function checkClientErrorRate(userId) {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const entry = clientErrorRateMap.get(userId);
  if (!entry || now - entry.windowStart > windowMs) {
    clientErrorRateMap.set(userId, { windowStart: now, count: 1 });
    return true;
  }
  if (entry.count >= 10) return false;
  entry.count += 1;
  return true;
}

async function getDirectoryStats(dirPath, maxFiles = 15000) {
  let bytes = 0;
  let files = 0;
  try {
    await fs.promises.access(dirPath);
  } catch (_) {
    return { exists: false, bytes: 0, files: 0 };
  }

  async function walk(current) {
    if (files >= maxFiles) return;
    const entries = await fs.promises.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (files >= maxFiles) break;
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        try {
          const st = await fs.promises.stat(fullPath);
          bytes += st.size;
          files += 1;
        } catch (_) {}
      }
    }
  }

  await walk(dirPath);
  return { exists: true, bytes, files };
}

function escapeLikePattern(str) {
  return String(str ?? '').replace(/[\\%_]/g, '\\$&');
}

const EXTENSION_ERROR_REGEX = /(chrome|moz|safari|safari-web|edge)-extension:\/\//i;

function isBrowserExtensionError(message, stack) {
  return (
    (typeof stack === 'string' && EXTENSION_ERROR_REGEX.test(stack)) ||
    (typeof message === 'string' && EXTENSION_ERROR_REGEX.test(message))
  );
}

module.exports = (pool, verifyToken, verifyAdmin) => {
  const router = express.Router();

  // =========================================================================
  // 1. RAPORTARE ERORI CLIENT (Web / Mobile - orice user autentificat, rate-limited)
  // POST /api/admin/ops/client-error
  // =========================================================================
  router.post('/client-error', verifyToken, async (req, res) => {
    const userId = req.user.userId;
    if (!checkClientErrorRate(userId)) {
      return res.status(429).json({ error: 'Prea multe rapoarte de eroare într-un minut.' });
    }

    const { source = 'web', level = 'error', message, stack, url, component, context } = req.body || {};
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'Mesajul erorii este obligatoriu.' });
    }

    // Ignoră silențios erorile injectate de extensiile de browser ale utilizatorului
    if (isBrowserExtensionError(message, stack)) {
      return res.status(200).json({ ok: true, ignored: true });
    }

    const allowedSources = ['web', 'mobile'];
    const cleanSource = allowedSources.includes(source) ? source : 'web';
    const cleanLevel = ['warn', 'error', 'critical'].includes(level) ? level : 'error';

    await logSystemError(pool, {
      level: cleanLevel,
      source: cleanSource,
      message: message.slice(0, 2000),
      stack: typeof stack === 'string' ? stack.slice(0, 8000) : null,
      req,
      userId,
      context: {
        clientUrl: typeof url === 'string' ? url.slice(0, 500) : null,
        component: typeof component === 'string' ? component.slice(0, 120) : null,
        ...(context && typeof context === 'object' ? context : {}),
      },
    });

    return res.status(201).json({ ok: true });
  });

  // =========================================================================
  // 2. CENTRU DE ERORI & CRASH LOGS (Admin Only)
  // GET /api/admin/ops/errors
  // =========================================================================
  router.get('/errors', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 40, 1), 100);
      const offset = (page - 1) * limit;
      const { level, source, resolved = 'all', search, from, to } = req.query;

      const where = [];
      const params = [];

      if (level && ['warn', 'error', 'critical'].includes(level)) {
        params.push(level);
        where.push(`e.level = $${params.length}`);
      }
      if (source) {
        params.push(String(source).trim());
        where.push(`e.source = $${params.length}`);
      }
      if (resolved === 'true' || resolved === 'false') {
        params.push(resolved === 'true');
        where.push(`e.is_resolved = $${params.length}`);
      }
      if (from) {
        params.push(from);
        where.push(`e.created_at >= $${params.length}::timestamptz`);
      }
      if (to) {
        params.push(to);
        where.push(`e.created_at <= $${params.length}::timestamptz`);
      }
      if (search && String(search).trim()) {
        params.push(`%${escapeLikePattern(String(search).trim())}%`);
        const idx = params.length;
        where.push(`(
          e.message ILIKE $${idx} ESCAPE '\\' OR
          COALESCE(e.path, '') ILIKE $${idx} ESCAPE '\\' OR
          COALESCE(u.display_name, '') ILIKE $${idx} ESCAPE '\\' OR
          COALESCE(u.email, '') ILIKE $${idx} ESCAPE '\\'
        )`);
      }

      const whereSQL = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const dataParams = [...params, limit, offset];

      const [logsRes, countRes, kpiRes, topEndpointRes] = await Promise.all([
        pool.query(
          `SELECT e.*, u.display_name AS user_name, u.email AS user_email,
                  ru.display_name AS resolved_by_name
           FROM system_error_logs e
           LEFT JOIN users u ON e.user_id = u.id
           LEFT JOIN users ru ON e.resolved_by = ru.id
           ${whereSQL}
           ORDER BY e.created_at DESC
           LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
          dataParams
        ),
        pool.query(
          `SELECT COUNT(*)::int
           FROM system_error_logs e
           LEFT JOIN users u ON e.user_id = u.id
           ${whereSQL}`,
          params
        ),
        pool.query(`
          SELECT
            COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS last_24h,
            COUNT(*) FILTER (WHERE is_resolved = false)::int AS unresolved,
            COUNT(*) FILTER (WHERE is_resolved = false AND level = 'critical')::int AS critical_unresolved
          FROM system_error_logs
        `),
        pool.query(`
          SELECT path, method, COUNT(*)::int AS hits
          FROM system_error_logs
          WHERE created_at >= NOW() - INTERVAL '7 days' AND path IS NOT NULL
          GROUP BY path, method
          ORDER BY hits DESC
          LIMIT 1
        `),
      ]);

      const total = countRes.rows[0].count;
      const kpi = kpiRes.rows[0] || { last_24h: 0, unresolved: 0, critical_unresolved: 0 };

      return res.json({
        logs: logsRes.rows,
        total,
        page,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        summary: {
          last24h: kpi.last_24h,
          unresolved: kpi.unresolved,
          criticalUnresolved: kpi.critical_unresolved,
          topEndpoint: topEndpointRes.rows[0] || null,
        },
      });
    } catch (err) {
      console.error('[AdminOps] Error fetching system_error_logs:', err);
      return res.status(500).json({ error: 'Eroare la preluarea log-urilor de erori.' });
    }
  });

  router.patch('/errors/:id/resolve', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return res.status(400).json({ error: 'ID invalid.' });

      const { isResolved } = req.body || {};
      const resolvedBool = isResolved !== undefined ? !!isResolved : true;

      const upd = await pool.query(
        `UPDATE system_error_logs
         SET is_resolved = $1,
             resolved_by = CASE WHEN $1 THEN $2 ELSE NULL END,
             resolved_at = CASE WHEN $1 THEN NOW() ELSE NULL END
         WHERE id = $3
         RETURNING *`,
        [resolvedBool, req.user.userId, id]
      );

      if (upd.rowCount === 0) return res.status(404).json({ error: 'Eroarea nu a fost găsită.' });
      return res.json({ log: upd.rows[0] });
    } catch (err) {
      console.error('[AdminOps] Error resolving log:', err);
      return res.status(500).json({ error: 'Eroare la actualizarea statusului.' });
    }
  });

  router.post('/errors/resolve-all', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const { source, level } = req.body || {};
      const where = ['is_resolved = false'];
      const params = [req.user.userId];

      if (source) {
        params.push(String(source));
        where.push(`source = $${params.length}`);
      }
      if (level && ['warn', 'error', 'critical'].includes(level)) {
        params.push(level);
        where.push(`level = $${params.length}`);
      }

      const upd = await pool.query(
        `UPDATE system_error_logs
         SET is_resolved = true, resolved_by = $1, resolved_at = NOW()
         WHERE ${where.join(' AND ')}`,
        params
      );

      return res.json({ message: 'Erorile selectate au fost marcate ca rezolvate.', updatedCount: upd.rowCount || 0 });
    } catch (err) {
      console.error('[AdminOps] Error resolve-all:', err);
      return res.status(500).json({ error: 'Eroare la marcarea erorilor.' });
    }
  });

  router.delete('/errors/cleanup', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const days = Math.max(parseInt(req.query.days, 10) || 30, 1);
      const deletedCount = await pruneOldErrorLogs(pool, days);
      return res.json({ message: `Au fost șterse ${deletedCount} erori rezolvate mai vechi de ${days} zile.`, deletedCount });
    } catch (err) {
      console.error('[AdminOps] Error cleanup:', err);
      return res.status(500).json({ error: 'Eroare la curățarea log-urilor.' });
    }
  });

  // =========================================================================
  // 3. SYSTEM HEALTH & DIAGNOSTICS (Admin Only)
  // GET /api/admin/ops/health
  // =========================================================================
  router.get('/health', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const t0 = Date.now();
      await pool.query('SELECT 1');
      const dbLatencyMs = Date.now() - t0;

      const [drive, instagram, avatarsStats, postsStats, studentIdsStats] = await Promise.all([
        checkDriveConnection(),
        getInstagramTokenStatus(pool),
        getDirectoryStats(path.join(UPLOAD_DIRECTORY, 'avatars')),
        getDirectoryStats(path.join(UPLOAD_DIRECTORY, 'posts')),
        getDirectoryStats(STUDENT_IDS_DIR),
      ]);

      let fsStats = null;
      try {
        if (typeof fs.promises.statfs === 'function') {
          const checkTarget = fs.existsSync(UPLOAD_DIRECTORY) ? UPLOAD_DIRECTORY : process.cwd();
          const st = await fs.promises.statfs(checkTarget);
          const totalBytes = Number(st.bsize) * Number(st.blocks);
          const freeBytes = Number(st.bsize) * Number(st.bavail);
          fsStats = { totalBytes, freeBytes, usedBytes: Math.max(0, totalBytes - freeBytes), mountPath: checkTarget };
        }
      } catch (_) {}

      const mem = process.memoryUsage();
      return res.json({
        drive,
        server: {
          nodeVersion: process.version,
          uptimeSeconds: Math.floor(process.uptime()),
          env: process.env.NODE_ENV || 'development',
          startedAt: req.app?.locals?.serverStartedAt || null,
          memory: {
            rss: mem.rss,
            heapUsed: mem.heapUsed,
            heapTotal: mem.heapTotal,
          },
        },
        database: {
          totalCount: pool.totalCount,
          idleCount: pool.idleCount,
          waitingCount: pool.waitingCount,
          latencyMs: dbLatencyMs,
        },
        disk: {
          uploadDirectory: UPLOAD_DIRECTORY,
          filesystem: fsStats,
          directories: {
            avatars: avatarsStats,
            posts: postsStats,
            studentIds: studentIdsStats,
          },
        },
        instagram,
        workers: getWorkersStatus(),
      });
    } catch (err) {
      console.error('[AdminOps] Error in GET /health:', err);
      return res.status(500).json({ error: 'Eroare la preluarea stării sistemului.' });
    }
  });

  router.post('/instagram/refresh', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const result = await refreshInstagramToken(pool, { force: true });
      return res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      console.error('[AdminOps] Error refreshing IG token:', err);
      return res.status(500).json({ error: 'Eroare la reînnoirea token-ului Instagram.' });
    }
  });

  // =========================================================================
  // 4. RECONCILIERE DB <-> GOOGLE DRIVE (Admin Only)
  // POST /api/admin/ops/drive/reconcile
  // =========================================================================
  router.post('/drive/reconcile', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const config = getDriveConfig();
      if (!config.enabled || !config.rootFolderId) {
        return res.status(400).json({ error: 'Google Drive nu este activat sau lipsește GOOGLE_DRIVE_ROOT_FOLDER_ID.' });
      }

      const [foldersRes, docsRes] = await Promise.all([
        pool.query(`SELECT id, name, drive_folder_id, logical_path FROM archive_folders ORDER BY id ASC`),
        pool.query(`SELECT id, name, drive_file_id, folder_id, size_bytes FROM archive_documents WHERE status = 'active'`),
      ]);

      const dbFolderIds = new Set(foldersRes.rows.map((f) => f.drive_folder_id));
      const dbDocIds = new Set(docsRes.rows.map((d) => d.drive_file_id));

      const IGNORED_INTEGRATION_FOLDERS = new Map([
        ['04_Instagram_Media', 'Instagram Sync (automat)'],
      ]);

      const driveItemsSeen = new Set();
      const untrackedInDrive = [];
      const ignoredIntegrations = [];
      const driveScanQueue = [
        { driveId: config.rootFolderId, path: '/' },
        ...foldersRes.rows.map((f) => ({ driveId: f.drive_folder_id, path: f.logical_path })),
      ];

      const MAX_FOLDERS_TO_SCAN = 150;
      let scannedFolders = 0;
      let truncated = false;
      const folderScanErrors = [];

      for (const target of driveScanQueue) {
        if (scannedFolders >= MAX_FOLDERS_TO_SCAN) {
          truncated = true;
          break;
        }
        scannedFolders += 1;
        try {
          let pageToken = undefined;
          do {
            const listRes = await googleDriveService.listFolder(target.driveId, { pageSize: 100, pageToken });
            const files = listRes.files || [];
            for (const item of files) {
              driveItemsSeen.add(item.id);
              const isFolder = item.mimeType === 'application/vnd.google-apps.folder';
              const fullPath = target.path === '/' ? `/${item.name}` : `${target.path}/${item.name}`;

              if (isFolder && !dbFolderIds.has(item.id)) {
                if (target.path === '/' && IGNORED_INTEGRATION_FOLDERS.has(item.name)) {
                  ignoredIntegrations.push({
                    driveId: item.id,
                    name: item.name,
                    fullPath,
                    reason: IGNORED_INTEGRATION_FOLDERS.get(item.name),
                  });
                } else {
                  untrackedInDrive.push({
                    driveId: item.id,
                    name: item.name,
                    type: 'folder',
                    parentPath: target.path,
                    fullPath,
                    webViewLink: item.webViewLink || null,
                  });
                }
              } else if (!isFolder && !dbDocIds.has(item.id)) {
                untrackedInDrive.push({
                  driveId: item.id,
                  name: item.name,
                  type: 'file',
                  mimeType: item.mimeType,
                  sizeBytes: item.size ? parseInt(item.size, 10) : 0,
                  parentPath: target.path,
                  fullPath,
                  webViewLink: item.webViewLink || null,
                });
              }
            }
            pageToken = listRes.nextPageToken;
          } while (pageToken);
        } catch (scanErr) {
          folderScanErrors.push({ path: target.path, driveId: target.driveId, error: scanErr.message });
        }
      }

      const missingInDrive = [];
      if (!truncated && folderScanErrors.length === 0) {
        for (const doc of docsRes.rows) {
          if (!driveItemsSeen.has(doc.drive_file_id)) {
            missingInDrive.push({
              id: doc.id,
              name: doc.name,
              driveFileId: doc.drive_file_id,
              folderId: doc.folder_id,
              sizeBytes: doc.size_bytes,
            });
          }
        }
      }

      return res.json({
        scannedFolders,
        totalDbFolders: foldersRes.rowCount,
        scannedDocuments: docsRes.rowCount,
        truncated,
        folderScanErrors,
        missingInDrive,
        untrackedInDrive: untrackedInDrive.slice(0, 200),
        ignoredIntegrations,
      });
    } catch (err) {
      console.error('[AdminOps] Error in /drive/reconcile:', err);
      await logSystemError(pool, { source: 'drive', message: `[reconcile] ${err.message}`, error: err, req });
      return res.status(500).json({ error: 'Eroare la reconcilierea cu Google Drive.' });
    }
  });

  // =========================================================================
  // 5. ANALIZA STOCARE & DUPLICATE (Admin Only)
  // GET /api/admin/ops/storage-analytics
  // =========================================================================
  router.get('/storage-analytics', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const [totalsRes, trashRes, byCatRes, byDeptRes, byYearRes, largestRes, duplicatesRes] = await Promise.all([
        pool.query(`
          SELECT COUNT(*)::int AS total_files, COALESCE(SUM(size_bytes), 0)::bigint AS total_bytes
          FROM archive_documents WHERE status = 'active'
        `),
        pool.query(`
          SELECT COUNT(*)::int AS trash_files, COALESCE(SUM(size_bytes), 0)::bigint AS trash_bytes
          FROM archive_documents WHERE status = 'deleted'
        `),
        pool.query(`
          SELECT COALESCE(category, 'general') AS label, COUNT(*)::int AS count, COALESCE(SUM(size_bytes), 0)::bigint AS bytes
          FROM archive_documents WHERE status = 'active'
          GROUP BY COALESCE(category, 'general')
          ORDER BY bytes DESC
        `),
        pool.query(`
          SELECT COALESCE(department_id, 'General / Fără dep.') AS label, COUNT(*)::int AS count, COALESCE(SUM(size_bytes), 0)::bigint AS bytes
          FROM archive_documents WHERE status = 'active'
          GROUP BY COALESCE(department_id, 'General / Fără dep.')
          ORDER BY bytes DESC
        `),
        pool.query(`
          SELECT COALESCE(academic_year, 'Nespecificat') AS label, COUNT(*)::int AS count, COALESCE(SUM(size_bytes), 0)::bigint AS bytes
          FROM archive_documents WHERE status = 'active'
          GROUP BY COALESCE(academic_year, 'Nespecificat')
          ORDER BY label DESC
        `),
        pool.query(`
          SELECT d.id, d.name, d.mime_type, d.size_bytes, d.category, d.department_id, d.created_at,
                 f.name AS folder_name, f.id AS folder_id, u.display_name AS uploaded_by_name
          FROM archive_documents d
          LEFT JOIN archive_folders f ON d.folder_id = f.id
          LEFT JOIN users u ON d.uploaded_by = u.id
          WHERE d.status = 'active'
          ORDER BY COALESCE(d.size_bytes, 0) DESC
          LIMIT 20
        `),
        pool.query(`
          SELECT checksum_sha256,
                 COUNT(*)::int AS copies,
                 MAX(size_bytes)::bigint AS file_size,
                 ((COUNT(*) - 1) * COALESCE(MAX(size_bytes), 0))::bigint AS wasted_bytes,
                 JSON_AGG(
                   JSON_BUILD_OBJECT(
                     'id', d.id,
                     'name', d.name,
                     'folder_id', d.folder_id,
                     'folder_name', f.name,
                     'created_at', d.created_at
                   ) ORDER BY d.created_at ASC
                 ) AS documents
          FROM archive_documents d
          LEFT JOIN archive_folders f ON d.folder_id = f.id
          WHERE d.status = 'active' AND d.checksum_sha256 IS NOT NULL AND d.checksum_sha256 != ''
          GROUP BY checksum_sha256
          HAVING COUNT(*) > 1
          ORDER BY wasted_bytes DESC
          LIMIT 50
        `),
      ]);

      return res.json({
        totalFiles: totalsRes.rows[0].total_files,
        totalBytes: Number(totalsRes.rows[0].total_bytes) || 0,
        trashFiles: trashRes.rows[0].trash_files,
        trashBytes: Number(trashRes.rows[0].trash_bytes) || 0,
        byCategory: byCatRes.rows,
        byDepartment: byDeptRes.rows,
        byAcademicYear: byYearRes.rows,
        largestFiles: largestRes.rows,
        duplicates: duplicatesRes.rows,
      });
    } catch (err) {
      console.error('[AdminOps] Error in /storage-analytics:', err);
      return res.status(500).json({ error: 'Eroare la calcularea statisticilor de stocare.' });
    }
  });

  // =========================================================================
  // 6. MATRICE CENTRALIZATA PERMISIUNI & ACCES (Admin Only)
  // GET /api/admin/ops/permissions/overview
  // DELETE /api/admin/ops/permissions/user/:userId/folders
  // =========================================================================
  router.get('/permissions/overview', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const [usersRes, globalPermsRes, folderPermsRes, foldersRes] = await Promise.all([
        pool.query(`
          SELECT id, display_name, first_name, last_name, email, role,
                 COALESCE(student_verification_status, 'unverified') AS student_verification_status,
                 created_at
          FROM users
          ORDER BY CASE WHEN role = 'admin' THEN 1 WHEN role = 'coordonator' THEN 2 ELSE 3 END,
                   display_name ASC NULLS LAST, email ASC
        `),
        pool.query(`SELECT user_id, permission_key FROM user_permissions`),
        pool.query(`
          SELECT afp.id, afp.user_id, afp.folder_id, afp.permission, afp.created_at,
                 u.display_name AS user_name, u.email AS user_email, u.role AS user_role,
                 f.name AS folder_name, f.logical_path, COALESCE(f.access_mode, 'verified_members') AS access_mode
          FROM archive_folder_permissions afp
          JOIN users u ON afp.user_id = u.id
          JOIN archive_folders f ON afp.folder_id = f.id
          ORDER BY f.logical_path ASC, u.display_name ASC
        `),
        pool.query(`
          SELECT id, name, parent_id, logical_path, category, department_id,
                 COALESCE(access_mode, 'verified_members') AS access_mode, is_system_folder
          FROM archive_folders
          ORDER BY logical_path ASC
        `),
      ]);

      const globalByUser = new Map();
      for (const row of globalPermsRes.rows) {
        if (!globalByUser.has(row.user_id)) globalByUser.set(row.user_id, []);
        globalByUser.get(row.user_id).push(row.permission_key);
      }

      const folderCountByUser = new Map();
      for (const row of folderPermsRes.rows) {
        folderCountByUser.set(row.user_id, (folderCountByUser.get(row.user_id) || 0) + 1);
      }

      const users = usersRes.rows.map((u) => ({
        ...u,
        globalPermissions: globalByUser.get(u.id) || [],
        folderPermissionsCount: folderCountByUser.get(u.id) || 0,
      }));

      return res.json({
        users,
        folderPermissions: folderPermsRes.rows,
        folders: foldersRes.rows,
        allowedGlobalPermissions: ALLOWED_GLOBAL_PERMISSIONS,
      });
    } catch (err) {
      console.error('[AdminOps] Error in /permissions/overview:', err);
      return res.status(500).json({ error: 'Eroare la preluarea matricei de permisiuni.' });
    }
  });

  router.delete('/permissions/user/:userId/folders', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const targetUserId = parseInt(req.params.userId, 10);
      if (isNaN(targetUserId)) {
        return res.status(400).json({ error: 'ID utilizator invalid.' });
      }

      const delRes = await pool.query(
        `DELETE FROM archive_folder_permissions WHERE user_id = $1 RETURNING folder_id`,
        [targetUserId]
      );

      await logAction(pool, req.user.userId, 'USER_ARCHIVE_PERMS_REVOKED_ALL', 'user', targetUserId, {
        revokedCount: delRes.rowCount || 0,
      });

      return res.json({
        message: 'Toate permisiunile speciale pe foldere au fost revocate.',
        revokedCount: delRes.rowCount || 0,
      });
    } catch (err) {
      console.error('[AdminOps] Error revoking all folder perms:', err);
      return res.status(500).json({ error: 'Eroare la revocarea permisiunilor.' });
    }
  });

  // =========================================================================
  // 7. FLUX VIZUAL ACTIVITATE LIVE VPS (Admin Only)
  // GET /api/admin/ops/activity-stream
  // DELETE /api/admin/ops/activity-stream/cleanup
  // =========================================================================
  router.get('/activity-stream', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);
      const offset = (page - 1) * limit;
      const { category, status = 'all', search, from, to } = req.query;

      const where = [];
      const params = [];

      if (category && category !== 'all') {
        params.push(String(category).trim());
        where.push(`v.category = $${params.length}`);
      }
      if (status === 'success') {
        where.push(`v.status_code < 400`);
      } else if (status === 'failed') {
        where.push(`v.status_code >= 400`);
      }
      if (from) {
        params.push(from);
        where.push(`v.created_at >= $${params.length}::timestamptz`);
      }
      if (to) {
        params.push(to);
        where.push(`v.created_at <= $${params.length}::timestamptz`);
      }
      if (search && String(search).trim()) {
        params.push(`%${escapeLikePattern(String(search).trim())}%`);
        const idx = params.length;
        where.push(`(
          v.summary ILIKE $${idx} ESCAPE '\\' OR
          v.action ILIKE $${idx} ESCAPE '\\' OR
          v.path ILIKE $${idx} ESCAPE '\\' OR
          COALESCE(v.actor_label, '') ILIKE $${idx} ESCAPE '\\' OR
          COALESCE(u.display_name, '') ILIKE $${idx} ESCAPE '\\' OR
          COALESCE(u.email, '') ILIKE $${idx} ESCAPE '\\' OR
          COALESCE(v.ip_address, '') ILIKE $${idx} ESCAPE '\\'
        )`);
      }

      const whereSQL = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const dataParams = [...params, limit, offset];

      const [logsRes, countRes, kpiRes, byCatRes] = await Promise.all([
        pool.query(
          `SELECT v.*, u.display_name AS user_name, u.email AS user_email, u.role AS user_role
           FROM vps_activity_log v
           LEFT JOIN users u ON v.user_id = u.id
           ${whereSQL}
           ORDER BY v.created_at DESC
           LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
          dataParams
        ),
        pool.query(
          `SELECT COUNT(*)::int
           FROM vps_activity_log v
           LEFT JOIN users u ON v.user_id = u.id
           ${whereSQL}`,
          params
        ),
        pool.query(`
          SELECT
            COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '1 hour')::int AS last_hour,
            COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS last_24h,
            COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours' AND status_code >= 400)::int AS failed_24h,
            COUNT(DISTINCT user_id) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours' AND user_id IS NOT NULL)::int AS active_users_24h
          FROM vps_activity_log
        `),
        pool.query(`
          SELECT category, COUNT(*)::int AS count
          FROM vps_activity_log
          WHERE created_at >= NOW() - INTERVAL '24 hours'
          GROUP BY category
          ORDER BY count DESC
        `),
      ]);

      const total = countRes.rows[0].count;
      const kpi = kpiRes.rows[0] || { last_hour: 0, last_24h: 0, failed_24h: 0, active_users_24h: 0 };

      return res.json({
        logs: logsRes.rows,
        total,
        page,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        stats: {
          lastHour: kpi.last_hour,
          last24h: kpi.last_24h,
          failed24h: kpi.failed_24h,
          activeUsers24h: kpi.active_users_24h,
          byCategory24h: byCatRes.rows,
        },
      });
    } catch (err) {
      console.error('[AdminOps] Error fetching vps_activity_log:', err);
      return res.status(500).json({ error: 'Eroare la preluarea fluxului de activitate VPS.' });
    }
  });

  router.delete('/activity-stream/cleanup', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const days = Math.max(parseInt(req.query.days, 10) || 14, 1);
      const delRes = await pool.query(
        `DELETE FROM vps_activity_log WHERE created_at < NOW() - ($1::int || ' days')::interval`,
        [days]
      );
      return res.json({
        message: `Au fost șterse ${delRes.rowCount || 0} înregistrări mai vechi de ${days} zile.`,
        deletedCount: delRes.rowCount || 0,
      });
    } catch (err) {
      console.error('[AdminOps] Error cleaning activity stream:', err);
      return res.status(500).json({ error: 'Eroare la curățarea activității.' });
    }
  });

  return router;
};
