// src/features/Archive/archive.service.js
const googleDriveService = require('../../services/googleDriveService');
const { getDriveConfig } = require('../../config/googleDrive');
const { DEFAULT_FOLDER_STRUCTURE, ARCHIVE_ACTIONS, ARCHIVE_PERMISSIONS, ACCESS_MODES, FOLDER_STATUSES, VALID_FOLDER_PERMISSIONS } = require('./archive.constants');
const {
  isUserVerified,
  getUserGlobalArchivePermissions,
  getEffectiveFolderPermissions,
  checkFolderAccess,
  batchFilterViewableFolders,
} = require('./archive.permissions');
const { sanitizeFileName, validateUploadMetadata } = require('./archive.validation');
const { FolderNotFoundError, DocumentNotFoundError, ArchivePermissionDeniedError, FileSizeExceededError } = require('./archive.errors');
const { logSystemError } = require('../../utils/errorLogger');
const path = require('path');
const crypto = require('crypto');
const argon2 = require('argon2');

function escapeLikePattern(str) {
  return String(str ?? '').replace(/[\\%_]/g, '\\$&');
}

let ensureCapturedAtPromise = null;

async function ensureCapturedAtColumn(pool) {
  if (!ensureCapturedAtPromise) {
    ensureCapturedAtPromise = (async () => {
      await pool.query(`
        ALTER TABLE archive_documents
          ADD COLUMN IF NOT EXISTS captured_at TIMESTAMPTZ;
        CREATE INDEX IF NOT EXISTS idx_archive_documents_folder_captured
          ON archive_documents (folder_id, captured_at ASC NULLS LAST, id ASC);
      `);
    })().catch((err) => {
      ensureCapturedAtPromise = null;
      throw err;
    });
  }
  return ensureCapturedAtPromise;
}

function isSaneCaptureDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return false;
  const year = date.getUTCFullYear();
  return year >= 2000 && year <= 2100;
}

function parseExifTime(raw) {
  if (!raw) return null;
  const str = String(raw).trim();
  const exifMatch = str.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/);
  if (exifMatch) {
    const [, y, mo, d, h, mi, s] = exifMatch;
    const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}Z`;
    const parsed = new Date(iso);
    return isSaneCaptureDate(parsed) ? parsed : null;
  }
  const isoParsed = new Date(str);
  return isSaneCaptureDate(isoParsed) ? isoParsed : null;
}

function parseFilenameCaptureTime(fileName) {
  if (!fileName) return null;
  const base = String(fileName).trim();

  // Pattern 1: IMG_20261108_143210, PXL_20261108_143210123, VID_20261108_143210
  let m = base.match(/(?:^|[^0-9])(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[_-]([01]\d|2[0-3])([0-5]\d)([0-5]\d)(?:\d{1,3})?(?:[^0-9]|$)/);
  if (m) {
    const [, y, mo, d, h, mi, s] = m;
    const parsed = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`);
    if (isSaneCaptureDate(parsed)) return parsed;
  }

  // Pattern 2: 2026-11-08_14-32-10, 2026-11-08 14.32.10, WhatsApp Image 2026-11-08 at 14.32.10
  m = base.match(/(20\d{2})[-._](0[1-9]|1[0-2])[-._](0[1-9]|[12]\d|3[01])(?:[ T_-]+| at )([01]\d|2[0-3])[-.:]([0-5]\d)[-.:]([0-5]\d)/i);
  if (m) {
    const [, y, mo, d, h, mi, s] = m;
    const parsed = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`);
    if (isSaneCaptureDate(parsed)) return parsed;
  }

  return null;
}

function extractCapturedAt({ driveFile = null, fileName = '' } = {}) {
  const fromExif = parseExifTime(driveFile?.imageMediaMetadata?.time);
  if (fromExif) return fromExif;
  return parseFilenameCaptureTime(fileName || driveFile?.name || '');
}

async function _syncFolderCapturedDatesInternal(pool, folderId) {
  await ensureCapturedAtColumn(pool);

  const folderRes = await pool.query(
    `SELECT id, drive_folder_id FROM archive_folders WHERE id = $1`,
    [folderId]
  );
  if (folderRes.rowCount === 0) {
    throw new FolderNotFoundError(folderId);
  }
  const driveFolderId = folderRes.rows[0].drive_folder_id;

  const missingRes = await pool.query(
    `SELECT id, drive_file_id, name, original_name
     FROM archive_documents
     WHERE folder_id = $1 AND status = 'active' AND captured_at IS NULL`,
    [folderId]
  );
  if (missingRes.rowCount === 0) {
    return { updated: 0, checked: 0, capturedMap: {} };
  }

  const driveMetaMap = await googleDriveService.listFolderCaptureTimes(driveFolderId);
  const updateIds = [];
  const updateTimestamps = [];
  const capturedMap = {};

  for (const doc of missingRes.rows) {
    const entry = driveMetaMap.get(doc.drive_file_id);
    const parsed = extractCapturedAt({
      driveFile: entry ? { imageMediaMetadata: { time: entry.exifTime }, name: entry.name } : null,
      fileName: doc.original_name || doc.name || '',
    });
    if (parsed) {
      const iso = parsed.toISOString();
      updateIds.push(doc.id);
      updateTimestamps.push(iso);
      capturedMap[doc.id] = iso;
    }
  }

  if (updateIds.length > 0) {
    await pool.query(
      `UPDATE archive_documents AS d
       SET captured_at = v.ts
       FROM unnest($1::int[], $2::timestamptz[]) AS v(id, ts)
       WHERE d.id = v.id`,
      [updateIds, updateTimestamps]
    );
  }

  return {
    updated: updateIds.length,
    checked: missingRes.rowCount,
    capturedMap,
  };
}

async function syncFolderCapturedDates(pool, userOrId, folderId) {
  const user = normalizeUser(userOrId);
  const parsedFolderId = parseInt(folderId, 10);
  if (Number.isNaN(parsedFolderId) || parsedFolderId <= 0) {
    const err = new Error('ID folder invalid.');
    err.statusCode = 400;
    throw err;
  }
  const canView = await checkFolderAccess(pool, user, parsedFolderId, 'view');
  if (!canView) {
    throw new ArchivePermissionDeniedError('sincronizarea datelor EXIF ale acestui folder');
  }
  return _syncFolderCapturedDatesInternal(pool, parsedFolderId);
}

async function syncPublicShareCapturedDates(pool, token, { password = null, folderId = null } = {}) {
  const res = await pool.query('SELECT * FROM archive_share_links WHERE token = $1', [String(token || '')]);
  if (res.rowCount === 0 || !res.rows[0].is_active) {
    const err = new Error('Link-ul de partajare nu există sau a fost revocat.');
    err.statusCode = 404;
    throw err;
  }
  const row = res.rows[0];
  if (row.expires_at && new Date(row.expires_at) < new Date()) {
    const err = new Error('Acest link de partajare a expirat.');
    err.statusCode = 410;
    throw err;
  }
  if (row.password_hash) {
    const provided = password ? String(password).trim() : '';
    if (!provided) {
      const err = new Error('Acest link este protejat cu parolă.');
      err.statusCode = 403;
      throw err;
    }
    const validPass = await argon2.verify(row.password_hash, provided);
    if (!validPass) {
      const err = new Error('Parola introdusă este incorectă.');
      err.statusCode = 403;
      throw err;
    }
  }
  if (!row.folder_id) {
    return { updated: 0, checked: 0, capturedMap: {} };
  }
  let targetFolderId = row.folder_id;
  if (folderId !== null && folderId !== undefined && folderId !== '') {
    const parsedId = parseInt(folderId, 10);
    if (Number.isNaN(parsedId) || parsedId <= 0) {
      const err = new Error('ID folder invalid.');
      err.statusCode = 400;
      throw err;
    }
    const inSubtree = await isFolderWithinSubtree(pool, row.folder_id, parsedId);
    if (!inSubtree) {
      const err = new Error('Folderul solicitat nu face parte din resursa partajată.');
      err.statusCode = 403;
      throw err;
    }
    targetFolderId = parsedId;
  }
  return _syncFolderCapturedDatesInternal(pool, targetFolderId);
}

function normalizeUser(userOrId, roleIfLegacy) {
  if (userOrId && typeof userOrId === 'object') {
    return {
      userId: userOrId.userId ?? userOrId.id,
      role: userOrId.role || 'user',
      studentVerificationStatus: userOrId.studentVerificationStatus || userOrId.student_verification_status || 'unverified',
    };
  }
  return {
    userId: userOrId,
    role: roleIfLegacy || 'user',
    studentVerificationStatus: 'unverified',
  };
}

/**
 * Loghează o acțiune în `archive_access_log`.
 */
async function logArchiveAccess(
  pool,
  { documentId = null, folderId = null, userId = null, action, result = 'success', ip = null, details = {} }
) {
  try {
    await pool.query(
      `INSERT INTO archive_access_log (document_id, folder_id, user_id, action, result, ip_address, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [documentId, folderId, userId, action, result, ip || null, JSON.stringify(details || {})]
    );
  } catch (err) {
    console.error('[ArchiveService] Eroare la logArchiveAccess:', err.message);
  }
}

/**
 * Inițializează structura de foldere standard O.S.A.C.E. în Google Drive și în DB.
 */
async function initDefaultFolderStructure(pool, adminUserId, ip = null) {
  const config = getDriveConfig();
  if (!config.rootFolderId) {
    throw new Error('GOOGLE_DRIVE_ROOT_FOLDER_ID nu este setat in configuratie.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO archive_config (root_folder_id, is_active, last_sync_at)
       VALUES ($1, true, NOW())
       ON CONFLICT (id) DO UPDATE SET root_folder_id = $1, last_sync_at = NOW()`,
      [config.rootFolderId]
    );

    const createdStructure = [];

    for (const topFolder of DEFAULT_FOLDER_STRUCTURE) {
      let topDriveFolder = await googleDriveService.findFolder(topFolder.name, config.rootFolderId);
      if (!topDriveFolder) {
        topDriveFolder = await googleDriveService.createFolder(topFolder.name, config.rootFolderId);
      }

      const topMode = topFolder.accessMode || (topFolder.category === 'financial' ? 'restricted' : 'verified_members');

      const topDbRes = await client.query(
        `INSERT INTO archive_folders (drive_folder_id, parent_id, name, logical_path, category, department_id, access_mode, is_system_folder, created_by)
         VALUES ($1, NULL, $2, $3, $4, $5, $6, true, $7)
         ON CONFLICT (drive_folder_id)
         DO UPDATE SET name = EXCLUDED.name, logical_path = EXCLUDED.logical_path, updated_at = NOW()
         RETURNING id`,
        [
          topDriveFolder.id,
          topFolder.name,
          `/${topFolder.name}`,
          topFolder.category,
          topFolder.department || null,
          topMode,
          adminUserId,
        ]
      );
      const topFolderId = topDbRes.rows[0].id;
      const subResults = [];

      if (topFolder.subfolders && topFolder.subfolders.length > 0) {
        for (const sub of topFolder.subfolders) {
          let subDriveFolder = await googleDriveService.findFolder(sub.name, topDriveFolder.id);
          if (!subDriveFolder) {
            subDriveFolder = await googleDriveService.createFolder(sub.name, topDriveFolder.id);
          }

          const subMode = sub.accessMode || topMode;
          const subDbRes = await client.query(
            `INSERT INTO archive_folders (drive_folder_id, parent_id, name, logical_path, category, department_id, access_mode, is_system_folder, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8)
             ON CONFLICT (drive_folder_id)
             DO UPDATE SET name = EXCLUDED.name, logical_path = EXCLUDED.logical_path, updated_at = NOW()
             RETURNING id`,
            [
              subDriveFolder.id,
              topFolderId,
              sub.name,
              `/${topFolder.name}/${sub.name}`,
              sub.category || topFolder.category,
              sub.department || topFolder.department || null,
              subMode,
              adminUserId,
            ]
          );
          subResults.push({ id: subDbRes.rows[0].id, name: sub.name, driveId: subDriveFolder.id });
        }
      }

      createdStructure.push({
        id: topFolderId,
        name: topFolder.name,
        driveId: topDriveFolder.id,
        subfolders: subResults,
      });
    }

    await client.query('COMMIT');

    await logArchiveAccess(pool, {
      userId: adminUserId,
      action: ARCHIVE_ACTIONS.STRUCTURE_INIT,
      ip,
      details: { foldersCount: createdStructure.length },
    });

    return createdStructure;
  } catch (err) {
    await client.query('ROLLBACK');
    await logArchiveAccess(pool, {
      userId: adminUserId,
      action: ARCHIVE_ACTIONS.STRUCTURE_INIT,
      result: 'error',
      ip,
      details: { error: err.message },
    });
    await logSystemError(pool, { source: 'drive', message: `[initDefaultFolderStructure] ${err.message}`, error: err, userId: adminUserId });
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Returnează lista de foldere accesibile utilizatorului (fără N+1).
 */
async function getFolders(pool, userOrId, parentId = null) {
  const user = normalizeUser(userOrId);
  let query = `
    SELECT f.id, f.drive_folder_id, f.parent_id, f.name, f.logical_path, f.category,
           f.department_id, COALESCE(f.access_mode, 'verified_members') AS access_mode,
           f.status, f.is_system_folder, f.sort_order, f.created_at, f.updated_at,
           (SELECT COUNT(*)::int FROM archive_documents d WHERE d.folder_id = f.id AND d.status = 'active') AS documents_count,
           (SELECT COUNT(*)::int FROM archive_folders sub WHERE sub.parent_id = f.id) AS subfolders_count
    FROM archive_folders f
    WHERE `;

  const params = [];
  if (parentId === null || parentId === undefined) {
    query += `f.parent_id IS NULL`;
  } else {
    params.push(parentId);
    query += `f.parent_id = $${params.length}`;
  }

  query += ` ORDER BY f.sort_order ASC NULLS LAST, f.name ASC`;

  const res = await pool.query(query, params);
  if (res.rowCount === 0) return [];

  const permMap = await batchFilterViewableFolders(
    pool,
    user,
    res.rows.map((r) => r.id)
  );

  const accessibleFolders = [];
  for (const folder of res.rows) {
    const perms = permMap.get(folder.id);
    if (perms && perms.canView) {
      accessibleFolders.push({
        ...folder,
        effective_access_mode: perms.effectiveAccessMode,
        effectivePermissions: perms,
      });
    }
  }

  return accessibleFolders;
}

/**
 * Returnează întregul arbore aplatizat (ordonat DFS cu `depth`) de foldere accesibile utilizatorului.
 */
async function getAllAccessibleFolders(pool, userOrId, { requireUpload = false } = {}) {
  const user = normalizeUser(userOrId);
  const res = await pool.query(
    `SELECT id, parent_id, name, logical_path, category, department_id,
            COALESCE(access_mode, 'verified_members') AS access_mode,
            status, is_system_folder, sort_order
     FROM archive_folders
     ORDER BY sort_order ASC NULLS LAST, name ASC`
  );
  if (res.rowCount === 0) return [];

  const permMap = await batchFilterViewableFolders(
    pool,
    user,
    res.rows.map((r) => r.id)
  );

  const allowedById = new Map();
  for (const row of res.rows) {
    const perms = permMap.get(row.id);
    if (perms && (requireUpload ? perms.canUpload : perms.canView)) {
      allowedById.set(row.id, {
        ...row,
        effective_access_mode: perms.effectiveAccessMode,
        canUpload: Boolean(perms.canUpload),
      });
    }
  }

  const childrenByParent = new Map();
  const topNodes = [];
  for (const folder of allowedById.values()) {
    if (folder.parent_id !== null && allowedById.has(folder.parent_id)) {
      if (!childrenByParent.has(folder.parent_id)) {
        childrenByParent.set(folder.parent_id, []);
      }
      childrenByParent.get(folder.parent_id).push(folder);
    } else {
      topNodes.push(folder);
    }
  }

  const flattened = [];
  const visited = new Set();
  function walk(node, depth) {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    flattened.push({ ...node, depth });
    const children = childrenByParent.get(node.id) || [];
    for (const child of children) {
      walk(child, depth + 1);
    }
  }

  for (const rootNode of topNodes) {
    walk(rootNode, 0);
  }

  return flattened;
}

/**
 * Returnează conținutul rădăcinii: foldere accesibile + documente fără folder + permisiuni root.
 */
async function getRootContents(pool, userOrId) {
  const user = normalizeUser(userOrId);
  await ensureCapturedAtColumn(pool);
  const [folders, effectivePermissions, rootDocsRes] = await Promise.all([
    getFolders(pool, user, null),
    getEffectiveFolderPermissions(pool, user, null),
    pool.query(
      `SELECT d.id, d.drive_file_id, d.folder_id, d.name, d.original_name, d.mime_type,
              d.file_extension, d.size_bytes, d.checksum_sha256, COALESCE(d.version, 1) AS version,
              d.category, d.department_id, d.event_id, d.academic_year, d.status,
              d.uploaded_by, d.description, d.tags, d.created_at, d.updated_at, d.captured_at,
              ${user.role === 'admin' ? 'd.drive_web_view_link,' : 'NULL AS drive_web_view_link,'}
              u.display_name AS uploaded_by_name, u.avatar_url AS uploaded_by_avatar
       FROM archive_documents d
       LEFT JOIN users u ON d.uploaded_by = u.id
       WHERE d.folder_id IS NULL AND d.status = 'active'
       ORDER BY d.created_at DESC`
    ),
  ]);

  const documents = rootDocsRes.rows.filter((doc) => {
    if (user.role === 'admin') return true;
    if (doc.category === 'financial') return false;
    return isUserVerified(user) || doc.uploaded_by === user.userId;
  });

  return {
    folders,
    documents,
    effectivePermissions,
  };
}

/**
 * Returnează detaliile unui folder, breadcrumbs, permisiuni efective, subfoldere și documente.
 */
async function getFolderContents(pool, userOrId, folderId, ip = null) {
  const user = normalizeUser(userOrId);
  const folderRes = await pool.query(
    `SELECT f.*, COALESCE(f.access_mode, 'verified_members') AS access_mode, p.name AS parent_name
     FROM archive_folders f
     LEFT JOIN archive_folders p ON f.parent_id = p.id
     WHERE f.id = $1`,
    [folderId]
  );

  if (folderRes.rows.length === 0) {
    throw new FolderNotFoundError(folderId);
  }

  const folder = folderRes.rows[0];
  const effectivePermissions = await getEffectiveFolderPermissions(pool, user, folder.id);
  if (!effectivePermissions || !effectivePermissions.canView) {
    await logArchiveAccess(pool, {
      folderId: folder.id,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.FOLDER_VIEW,
      result: 'denied',
      ip,
      details: { folderName: folder.name },
    });
    throw new ArchivePermissionDeniedError('vizualizarea acestui folder');
  }

  await ensureCapturedAtColumn(pool);
  const [breadcrumbsRes, subfolders, docsRes] = await Promise.all([
    pool.query(
      `WITH RECURSIVE chain AS (
         SELECT id, parent_id, name, COALESCE(access_mode, 'verified_members') AS access_mode, 0 AS depth
         FROM archive_folders
         WHERE id = $1
         UNION ALL
         SELECT p.id, p.parent_id, p.name, COALESCE(p.access_mode, 'verified_members') AS access_mode, c.depth + 1
         FROM archive_folders p
         JOIN chain c ON c.parent_id = p.id
         WHERE c.depth < 25
       )
       SELECT id, name, access_mode FROM chain ORDER BY depth DESC`,
      [folderId]
    ),
    getFolders(pool, user, folderId),
    pool.query(
      `SELECT d.id, d.drive_file_id, d.folder_id, d.name, d.original_name, d.mime_type,
              d.file_extension, d.size_bytes, d.checksum_sha256, COALESCE(d.version, 1) AS version,
              d.category, d.department_id, d.event_id, d.academic_year, d.status,
              d.uploaded_by, d.description, d.tags, d.created_at, d.updated_at, d.captured_at,
              ${user.role === 'admin' ? 'd.drive_web_view_link,' : 'NULL AS drive_web_view_link,'}
              u.display_name AS uploaded_by_name, u.avatar_url AS uploaded_by_avatar
       FROM archive_documents d
       LEFT JOIN users u ON d.uploaded_by = u.id
       WHERE d.folder_id = $1 AND d.status = 'active'
       ORDER BY d.created_at DESC`,
      [folderId]
    ),
  ]);

  folder.effective_access_mode = effectivePermissions.effectiveAccessMode;

  return {
    folder,
    breadcrumbs: breadcrumbsRes.rows,
    effectivePermissions,
    subfolders,
    documents: docsRes.rows,
  };
}

/**
 * Creează un subfolder nou.
 */
async function createSubfolder(pool, userOrId, { name, parentId = null, category = null, departmentId = null, accessMode = null, status = null }, ip = null) {
  const user = normalizeUser(userOrId);

  if (parentId) {
    const canManageParent = await checkFolderAccess(pool, user, parentId, 'manage');
    const canUploadParent = canManageParent || (user.role === 'coordonator' && await checkFolderAccess(pool, user, parentId, 'upload'));
    if (!canUploadParent && user.role !== 'admin') {
      await logArchiveAccess(pool, {
        folderId: parentId,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.FOLDER_CREATE,
        result: 'denied',
        ip,
        details: { attemptedName: name },
      });
      throw new ArchivePermissionDeniedError('crearea de foldere in aceasta sectiune');
    }
  } else {
    const rootPerms = await getEffectiveFolderPermissions(pool, user, null);
    if (user.role !== 'admin' && !(rootPerms && rootPerms.canManage)) {
      await logArchiveAccess(pool, {
        folderId: null,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.FOLDER_CREATE,
        result: 'denied',
        ip,
        details: { attemptedName: name, atRoot: true },
      });
      throw new ArchivePermissionDeniedError('crearea de foldere in radacina');
    }
  }

  const config = getDriveConfig();
  let parentDriveId = config.rootFolderId;
  let logicalPath = `/${name}`;
  let resolvedAccessMode = ACCESS_MODES.includes(accessMode) ? accessMode : 'verified_members';

  if (parentId) {
    const parentRes = await pool.query(
      `SELECT drive_folder_id, logical_path, category, department_id, COALESCE(access_mode, 'verified_members') AS access_mode
       FROM archive_folders WHERE id = $1`,
      [parentId]
    );
    if (parentRes.rows.length === 0) {
      throw new FolderNotFoundError(parentId);
    }
    const parentRow = parentRes.rows[0];
    parentDriveId = parentRow.drive_folder_id;
    logicalPath = `${parentRow.logical_path}/${name}`;
    if (!category) category = parentRow.category;
    if (!departmentId) departmentId = parentRow.department_id;
    if (!accessMode) {
      resolvedAccessMode = category === 'financial' ? 'restricted' : parentRow.access_mode;
    }
  } else if (!accessMode && category === 'financial') {
    resolvedAccessMode = 'restricted';
  }

  let driveFolder;
  try {
    driveFolder = await googleDriveService.createFolder(name, parentDriveId);
  } catch (driveErr) {
    await logArchiveAccess(pool, {
      folderId: parentId || null,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.FOLDER_CREATE,
      result: 'error',
      ip,
      details: { name, error: driveErr.message },
    });
    await logSystemError(pool, { source: 'drive', message: `[createSubfolder] ${driveErr.message}`, error: driveErr, userId: user.userId });
    throw driveErr;
  }

  const resolvedStatus = status && FOLDER_STATUSES.includes(status) ? status : null;
  const insertRes = await pool.query(
    `INSERT INTO archive_folders (drive_folder_id, parent_id, name, logical_path, category, department_id, access_mode, status, is_system_folder, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false, $9)
     RETURNING *`,
    [driveFolder.id, parentId || null, name, logicalPath, category, departmentId, resolvedAccessMode, resolvedStatus, user.userId]
  );

  await logArchiveAccess(pool, {
    folderId: insertRes.rows[0].id,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.FOLDER_CREATE,
    ip,
    details: { name, parentId, accessMode: resolvedAccessMode, status: resolvedStatus, driveFolderId: driveFolder.id },
  });

  return insertRes.rows[0];
}

/**
 * Modifică un folder existent (redenumire, categorie, departament, access_mode).
 */
async function updateFolder(pool, userOrId, folderId, { name, category, departmentId, accessMode, status }, ip = null) {
  const user = normalizeUser(userOrId);
  const folderRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [folderId]);
  if (folderRes.rows.length === 0) {
    throw new FolderNotFoundError(folderId);
  }

  const folder = folderRes.rows[0];
  const isAdmin = user.role === 'admin';

  if (!isAdmin) {
    if (folder.is_system_folder) {
      await logArchiveAccess(pool, {
        folderId,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.FOLDER_UPDATE,
        result: 'denied',
        ip,
        details: { reason: 'system_folder' },
      });
      throw new ArchivePermissionDeniedError('modificarea folderelor de sistem');
    }
    const canManage = await checkFolderAccess(pool, user, folderId, 'manage');
    if (!canManage) {
      await logArchiveAccess(pool, {
        folderId,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.FOLDER_UPDATE,
        result: 'denied',
        ip,
        details: { reason: 'no_manage_permission' },
      });
      throw new ArchivePermissionDeniedError('modificarea acestui folder');
    }
    if (category && category !== folder.category && (category === 'financial' || folder.category === 'financial')) {
      throw new ArchivePermissionDeniedError('modificarea categoriei financiare');
    }
  }

  const newName = name && name.trim() ? name.trim() : folder.name;
  const newCategory = category || folder.category;
  const newDepartment = departmentId !== undefined ? departmentId : folder.department_id;
  const newAccessMode = accessMode && ACCESS_MODES.includes(accessMode)
    ? accessMode
    : (folder.access_mode || 'verified_members');
  const newStatus =
    status === undefined
      ? (folder.status || null)
      : (status === null || status === '' ? null : (FOLDER_STATUSES.includes(status) ? status : folder.status || null));

  if (newName !== folder.name) {
    try {
      await googleDriveService.renameFolder(folder.drive_folder_id, newName);
    } catch (driveErr) {
      console.warn('[ArchiveService] Eroare la redenumire folder pe Drive:', driveErr.message);
      await logSystemError(pool, { level: 'warn', source: 'drive', message: `[updateFolder:rename] ${driveErr.message}`, error: driveErr, userId: user.userId });
    }
  }

  let parentPath = '';
  if (folder.parent_id) {
    const parentRes = await pool.query('SELECT logical_path FROM archive_folders WHERE id = $1', [folder.parent_id]);
    if (parentRes.rows.length > 0) {
      parentPath = parentRes.rows[0].logical_path;
    }
  }
  const oldPath = folder.logical_path;
  const newPath = parentPath ? `${parentPath}/${newName}` : `/${newName}`;

  const updateRes = await pool.query(
    `UPDATE archive_folders
     SET name = $1, logical_path = $2, category = $3, department_id = $4, access_mode = $5, status = $6, updated_at = NOW()
     WHERE id = $7
     RETURNING *`,
    [newName, newPath, newCategory, newDepartment, newAccessMode, newStatus, folderId]
  );

  if (oldPath && oldPath !== newPath) {
    await pool.query(
      `UPDATE archive_folders
       SET logical_path = $1 || COALESCE(SUBSTR(logical_path, LENGTH($2) + 1), '')
       WHERE logical_path LIKE $3 ESCAPE '\\'`,
      [newPath, oldPath, `${escapeLikePattern(oldPath)}/%`]
    );
  }

  await logArchiveAccess(pool, {
    folderId,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.FOLDER_UPDATE,
    ip,
    details: { oldName: folder.name, newName, oldPath, newPath, accessMode: newAccessMode, status: newStatus },
  });

  return updateRes.rows[0];
}

/**
 * Actualizează rapid doar statusul unui folder (permis Admin, Manager sau Editor pe folder).
 */
async function updateFolderStatus(pool, userOrId, folderId, status, ip = null) {
  const user = normalizeUser(userOrId);
  const folderRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [folderId]);
  if (folderRes.rows.length === 0) {
    throw new FolderNotFoundError(folderId);
  }
  const folder = folderRes.rows[0];

  if (user.role !== 'admin') {
    const canEdit = await checkFolderAccess(pool, user, folderId, 'edit');
    if (!canEdit) {
      await logArchiveAccess(pool, {
        folderId,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.FOLDER_UPDATE,
        result: 'denied',
        ip,
        details: { reason: 'no_edit_permission_for_status', attemptedStatus: status ?? null },
      });
      throw new ArchivePermissionDeniedError('schimbarea statusului acestui folder');
    }
  }

  let normalizedStatus = null;
  if (status !== undefined && status !== null && status !== '') {
    const clean = String(status).trim();
    if (!FOLDER_STATUSES.includes(clean)) {
      const err = new Error(`Status invalid. Valori permise: ${FOLDER_STATUSES.join(', ')}`);
      err.statusCode = 400;
      throw err;
    }
    normalizedStatus = clean;
  }

  const updateRes = await pool.query(
    `UPDATE archive_folders
     SET status = $1, updated_at = NOW()
     WHERE id = $2
     RETURNING *`,
    [normalizedStatus, folderId]
  );

  await logArchiveAccess(pool, {
    folderId,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.FOLDER_UPDATE,
    ip,
    details: { oldStatus: folder.status || null, newStatus: normalizedStatus },
  });

  return updateRes.rows[0];
}

/**
 * Reordonează directoarele de la un nivel dat (parent_id) și persistă `sort_order`.
 */
async function reorderFolders(pool, userOrId, { parentId = null, orderedIds = [] } = {}, ip = null) {
  const user = normalizeUser(userOrId);
  const normalizedParentId =
    parentId === null || parentId === undefined || parentId === '' ? null : parseInt(parentId, 10);

  if (normalizedParentId !== null && Number.isNaN(normalizedParentId)) {
    const err = new Error('parentId invalid.');
    err.statusCode = 400;
    throw err;
  }

  if (user.role !== 'admin') {
    const canManage = await checkFolderAccess(pool, user, normalizedParentId, 'manage');
    if (!canManage) {
      await logArchiveAccess(pool, {
        folderId: normalizedParentId,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.FOLDER_REORDER,
        result: 'denied',
        ip,
        details: { parentId: normalizedParentId },
      });
      throw new ArchivePermissionDeniedError('reordonarea directoarelor');
    }
  }

  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    const err = new Error('orderedIds trebuie sa fie o lista nevida de ID-uri.');
    err.statusCode = 400;
    throw err;
  }

  const parsedIds = orderedIds.map((id) => parseInt(id, 10));
  if (parsedIds.some((id) => Number.isNaN(id) || id <= 0)) {
    const err = new Error('orderedIds contine ID-uri invalide.');
    err.statusCode = 400;
    throw err;
  }

  const uniqueIds = [...new Set(parsedIds)];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingRes = normalizedParentId === null
      ? await client.query(
          'SELECT id FROM archive_folders WHERE parent_id IS NULL AND id = ANY($1::int[])',
          [uniqueIds]
        )
      : await client.query(
          'SELECT id FROM archive_folders WHERE parent_id = $1 AND id = ANY($2::int[])',
          [normalizedParentId, uniqueIds]
        );

    if (existingRes.rowCount !== uniqueIds.length) {
      const err = new Error('Unul sau mai multe directoare nu apartin acestui nivel.');
      err.statusCode = 400;
      throw err;
    }

    const extraRes = normalizedParentId === null
      ? await client.query(
          `SELECT id FROM archive_folders
           WHERE parent_id IS NULL AND NOT (id = ANY($1::int[]))
           ORDER BY sort_order ASC NULLS LAST, name ASC`,
          [uniqueIds]
        )
      : await client.query(
          `SELECT id FROM archive_folders
           WHERE parent_id = $1 AND NOT (id = ANY($2::int[]))
           ORDER BY sort_order ASC NULLS LAST, name ASC`,
          [normalizedParentId, uniqueIds]
        );

    for (let i = 0; i < uniqueIds.length; i += 1) {
      await client.query(
        'UPDATE archive_folders SET sort_order = $1, updated_at = NOW() WHERE id = $2',
        [(i + 1) * 10, uniqueIds[i]]
      );
    }

    for (let j = 0; j < extraRes.rows.length; j += 1) {
      await client.query(
        'UPDATE archive_folders SET sort_order = $1, updated_at = NOW() WHERE id = $2',
        [(uniqueIds.length + 1 + j) * 10, extraRes.rows[j].id]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  await logArchiveAccess(pool, {
    folderId: normalizedParentId,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.FOLDER_REORDER,
    ip,
    details: { parentId: normalizedParentId, orderedIds: uniqueIds },
  });

  return {
    reorderedCount: uniqueIds.length,
    folders: await getFolders(pool, user, normalizedParentId),
  };
}

/**
 * Șterge un folder și mută descendenții/documentele curat în Trash (fără orfanizare în DB).
 */
async function deleteFolder(pool, userOrId, folderId, ip = null) {
  const user = normalizeUser(userOrId);
  const folderRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [folderId]);
  if (folderRes.rows.length === 0) {
    throw new FolderNotFoundError(folderId);
  }

  const folder = folderRes.rows[0];

  if (folder.is_system_folder && user.role !== 'admin') {
    await logArchiveAccess(pool, {
      folderId,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.FOLDER_DELETE,
      result: 'denied',
      ip,
      details: { reason: 'system_folder' },
    });
    throw new ArchivePermissionDeniedError('stergerea folderelor de sistem');
  }

  if (user.role !== 'admin') {
    const canManage = await checkFolderAccess(pool, user, folderId, 'manage');
    if (!canManage) {
      await logArchiveAccess(pool, {
        folderId,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.FOLDER_DELETE,
        result: 'denied',
        ip,
        details: { reason: 'no_manage_permission' },
      });
      throw new ArchivePermissionDeniedError('stergerea acestui folder');
    }
  }

  const client = await pool.connect();
  let deletedDocsCount = 0;
  let deletedSubfoldersCount = 0;
  try {
    await client.query('BEGIN');

    const treeRes = await client.query(
      `WITH RECURSIVE descendants AS (
         SELECT id FROM archive_folders WHERE id = $1
         UNION ALL
         SELECT f.id FROM archive_folders f JOIN descendants d ON f.parent_id = d.id
       )
       SELECT id FROM descendants`,
      [folderId]
    );
    const folderIdsToDelete = treeRes.rows.map((r) => r.id);
    deletedSubfoldersCount = Math.max(0, folderIdsToDelete.length - 1);

    const docSoftDelRes = await client.query(
      `UPDATE archive_documents
       SET status = 'deleted',
           deleted_at = NOW(),
           deleted_by = $1,
           folder_id = NULL,
           metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('deleted_from_folder', $2::text),
           updated_at = NOW()
       WHERE folder_id = ANY($3::int[]) AND status = 'active'`,
      [user.userId, folder.name, folderIdsToDelete]
    );
    deletedDocsCount = docSoftDelRes.rowCount || 0;

    // Curățăm și referința din documentele deja aflate în Trash din aceste foldere
    await client.query(
      `UPDATE archive_documents
       SET folder_id = NULL,
           metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('deleted_from_folder', COALESCE(metadata->>'deleted_from_folder', $1::text))
       WHERE folder_id = ANY($2::int[]) AND status != 'active'`,
      [folder.name, folderIdsToDelete]
    );

    try {
      await googleDriveService.deleteFile(folder.drive_folder_id, false);
    } catch (driveErr) {
      console.warn('[ArchiveService] Nu s-a putut muta folderul in Trash pe Drive:', driveErr.message);
      await logSystemError(pool, { level: 'warn', source: 'drive', message: `[deleteFolder] ${driveErr.message}`, error: driveErr, userId: user.userId });
    }

    await client.query('DELETE FROM archive_folders WHERE id = ANY($1::int[])', [folderIdsToDelete]);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    await logArchiveAccess(pool, {
      folderId,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.FOLDER_DELETE,
      result: 'error',
      ip,
      details: { error: err.message },
    });
    throw err;
  } finally {
    client.release();
  }

  await logArchiveAccess(pool, {
    folderId: null,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.FOLDER_DELETE,
    ip,
    details: {
      deletedFolderId: folderId,
      name: folder.name,
      driveFolderId: folder.drive_folder_id,
      deletedSubfoldersCount,
      softDeletedDocsCount: deletedDocsCount,
    },
  });

  return {
    message: 'Folderul a fost sters cu succes.',
    deletedSubfoldersCount,
    softDeletedDocsCount: deletedDocsCount,
  };
}

/**
 * Încarcă un document în arhivă (Google Drive + DB metadata).
 */
async function uploadDocument(pool, userOrId, file, metadata = {}, ip = null) {
  const user = normalizeUser(userOrId);
  const { folderId, name, category, departmentId, eventId, academicYear, description, tags } = metadata;

  if (folderId) {
    const canUpload = await checkFolderAccess(pool, user, folderId, 'upload');
    if (!canUpload) {
      await logArchiveAccess(pool, {
        folderId,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.DOCUMENT_UPLOAD,
        result: 'denied',
        ip,
        details: { fileName: name || file.originalname },
      });
      throw new ArchivePermissionDeniedError('incarcarea de documente in acest folder');
    }
  } else if (user.role !== 'admin') {
    const canUploadRoot = await checkFolderAccess(pool, user, null, 'upload');
    if (!canUploadRoot || category === 'financial') {
      await logArchiveAccess(pool, {
        folderId: null,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.DOCUMENT_UPLOAD,
        result: 'denied',
        ip,
        details: { fileName: name || file.originalname, atRoot: true },
      });
      throw new ArchivePermissionDeniedError('incarcarea acestui document');
    }
  }

  const config = getDriveConfig();
  let targetDriveFolderId = config.rootFolderId;
  let folderRecord = null;

  if (folderId) {
    const folderRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [folderId]);
    if (folderRes.rows.length === 0) {
      throw new FolderNotFoundError(folderId);
    }
    folderRecord = folderRes.rows[0];
    targetDriveFolderId = folderRecord.drive_folder_id;
    if (user.role !== 'admin' && category === 'financial' && folderRecord.category !== 'financial') {
      throw new ArchivePermissionDeniedError('etichetarea ca document financiar in afara unui folder financiar autorizat');
    }
  }

  const originalName = file.originalname;
  const docName = name && name.trim() ? name.trim() : sanitizeFileName(originalName);
  const ext = path.extname(originalName).toLowerCase();
  const checksumSha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

  let driveFile;
  try {
    driveFile = await googleDriveService.uploadFile({
      name: docName,
      mimeType: file.mimetype,
      body: file.buffer,
      size: file.size,
      parentFolderId: targetDriveFolderId,
      description: description || undefined,
      properties: {
        uploadedByUserId: String(user.userId),
        originalName,
        sha256: checksumSha256,
      },
    });
  } catch (driveErr) {
    await logArchiveAccess(pool, {
      folderId: folderId || null,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_UPLOAD,
      result: 'error',
      ip,
      details: { name: docName, error: driveErr.message },
    });
    await logSystemError(pool, { source: 'drive', message: `[uploadDocument] ${driveErr.message}`, error: driveErr, userId: user.userId });
    throw driveErr;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const docCategory = category || (folderRecord ? folderRecord.category : 'general');
    const docDept = departmentId || (folderRecord ? folderRecord.department_id : null);
    const parsedTags = Array.isArray(tags)
      ? tags
      : (typeof tags === 'string' && tags ? tags.split(',').map((t) => t.trim()).filter(Boolean) : []);

    await ensureCapturedAtColumn(pool);
    const capturedAt = extractCapturedAt({ driveFile, fileName: originalName });
    const docRes = await client.query(
      `INSERT INTO archive_documents (
        drive_file_id, folder_id, name, original_name, mime_type, file_extension,
        size_bytes, checksum_sha256, category, department_id, event_id, academic_year,
        status, version, uploaded_by, drive_web_view_link, description, tags, captured_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'active', 1, $13, $14, $15, $16, $17)
      RETURNING *`,
      [
        driveFile.id,
        folderId || null,
        docName,
        originalName,
        file.mimetype,
        ext,
        file.size,
        checksumSha256,
        docCategory,
        docDept,
        eventId ? parseInt(eventId, 10) : null,
        academicYear || null,
        user.userId,
        driveFile.webViewLink || null,
        description || null,
        parsedTags,
        capturedAt,
      ]
    );

    const newDoc = docRes.rows[0];

    await client.query(
      `INSERT INTO archive_document_versions (document_id, version_number, drive_revision_id, uploaded_by, size_bytes, change_summary)
       VALUES ($1, 1, $2, $3, $4, 'Initial upload')`,
      [newDoc.id, driveFile.id, user.userId, file.size]
    );

    await client.query('COMMIT');

    await logArchiveAccess(pool, {
      documentId: newDoc.id,
      folderId: folderId || null,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_UPLOAD,
      ip,
      details: { driveFileId: driveFile.id, name: docName, size: file.size, mimeType: file.mimetype },
    });

    if (user.role !== 'admin') {
      newDoc.drive_web_view_link = null;
    }

    return newDoc;
  } catch (err) {
    await client.query('ROLLBACK');
    try {
      await googleDriveService.deleteFile(driveFile.id, true);
    } catch (cleanupErr) {
      console.error('[ArchiveService] Cleanup drive file failed:', cleanupErr.message);
    }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Calculează limita maximă de upload per fișier pentru utilizator (150 MB standard, 50 GB cu CAN_UPLOAD_LARGE_ARCHIVE).
 */
async function getUserUploadLimits(pool, userOrId) {
  const user = normalizeUser(userOrId);
  const config = getDriveConfig();
  const standardMb = config.maxUploadMb || 150;
  const largeMb = config.largeMaxUploadMb || 51200;

  let canUploadLarge = user.role === 'admin';
  if (!canUploadLarge && pool && user.userId) {
    const globalPerms = await getUserGlobalArchivePermissions(pool, user.userId);
    canUploadLarge =
      globalPerms.has(ARCHIVE_PERMISSIONS.CAN_MANAGE_ARCHIVE) ||
      globalPerms.has(ARCHIVE_PERMISSIONS.CAN_UPLOAD_LARGE_ARCHIVE);
  }

  const maxUploadMb = canUploadLarge ? largeMb : standardMb;
  return {
    canUploadLarge,
    maxUploadMb,
    maxBytes: maxUploadMb * 1024 * 1024,
  };
}

/**
 * Pasul 1 pentru Direct Resumable Upload: validează permisiunile/limita și returnează session URL Google Drive.
 */
async function initDirectUpload(pool, userOrId, params = {}, ip = null) {
  const user = normalizeUser(userOrId);
  const { fileName, mimeType, size, folderId, name, category, description, origin } = params;

  if (folderId) {
    const canUpload = await checkFolderAccess(pool, user, folderId, 'upload');
    if (!canUpload) {
      await logArchiveAccess(pool, {
        folderId,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.DOCUMENT_UPLOAD,
        result: 'denied',
        ip,
        details: { fileName: name || fileName, directUpload: true },
      });
      throw new ArchivePermissionDeniedError('incarcarea de documente in acest folder');
    }
  } else if (user.role !== 'admin') {
    const canUploadRoot = await checkFolderAccess(pool, user, null, 'upload');
    if (!canUploadRoot || category === 'financial') {
      await logArchiveAccess(pool, {
        folderId: null,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.DOCUMENT_UPLOAD,
        result: 'denied',
        ip,
        details: { fileName: name || fileName, atRoot: true, directUpload: true },
      });
      throw new ArchivePermissionDeniedError('incarcarea acestui document');
    }
  }

  const limits = await getUserUploadLimits(pool, user);
  validateUploadMetadata({
    fileName,
    mimeType,
    size,
    maxUploadMb: limits.maxUploadMb,
  });

  const config = getDriveConfig();
  let targetDriveFolderId = config.rootFolderId;
  if (folderId) {
    const folderRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [folderId]);
    if (folderRes.rows.length === 0) {
      throw new FolderNotFoundError(folderId);
    }
    const folderRecord = folderRes.rows[0];
    targetDriveFolderId = folderRecord.drive_folder_id;
    if (user.role !== 'admin' && category === 'financial' && folderRecord.category !== 'financial') {
      throw new ArchivePermissionDeniedError('etichetarea ca document financiar in afara unui folder financiar autorizat');
    }
  }

  const docName = name && name.trim() ? name.trim() : sanitizeFileName(fileName);

  try {
    const session = await googleDriveService.createResumableUploadSession({
      name: docName,
      mimeType: mimeType || 'application/octet-stream',
      size: Number(size),
      parentFolderId: targetDriveFolderId,
      description: description || undefined,
      properties: {
        uploadedByUserId: String(user.userId),
        originalName: String(fileName).slice(0, 120),
        directUpload: 'true',
      },
      origin,
    });

    return {
      uploadUrl: session.uploadUrl,
      chunkSizeBytes: 16 * 1024 * 1024,
      maxBytes: limits.maxBytes,
      targetFolderId: folderId || null,
    };
  } catch (driveErr) {
    await logArchiveAccess(pool, {
      folderId: folderId || null,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_UPLOAD,
      result: 'error',
      ip,
      details: { name: docName, directUpload: true, error: driveErr.message },
    });
    await logSystemError(pool, { source: 'drive', message: `[initDirectUpload] ${driveErr.message}`, error: driveErr, userId: user.userId });
    throw driveErr;
  }
}

/**
 * Pasul 2 pentru Direct Resumable Upload: verifică fișierul pe Drive și îl indexează în PostgreSQL.
 */
async function finalizeDirectUpload(pool, userOrId, params = {}, ip = null) {
  const user = normalizeUser(userOrId);
  const { driveFileId, folderId, name, originalName, category, departmentId, eventId, academicYear, description, tags } = params;

  if (!driveFileId || typeof driveFileId !== 'string') {
    const err = new Error('driveFileId este obligatoriu.');
    err.statusCode = 400;
    throw err;
  }

  if (folderId) {
    const canUpload = await checkFolderAccess(pool, user, folderId, 'upload');
    if (!canUpload) {
      throw new ArchivePermissionDeniedError('incarcarea de documente in acest folder');
    }
  } else if (user.role !== 'admin') {
    const canUploadRoot = await checkFolderAccess(pool, user, null, 'upload');
    if (!canUploadRoot || category === 'financial') {
      throw new ArchivePermissionDeniedError('incarcarea acestui document');
    }
  }

  const config = getDriveConfig();
  let targetDriveFolderId = config.rootFolderId;
  let folderRecord = null;
  if (folderId) {
    const folderRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [folderId]);
    if (folderRes.rows.length === 0) {
      throw new FolderNotFoundError(folderId);
    }
    folderRecord = folderRes.rows[0];
    targetDriveFolderId = folderRecord.drive_folder_id;
    if (user.role !== 'admin' && category === 'financial' && folderRecord.category !== 'financial') {
      throw new ArchivePermissionDeniedError('etichetarea ca document financiar in afara unui folder financiar autorizat');
    }
  }

  const limits = await getUserUploadLimits(pool, user);
  const driveFile = await googleDriveService.getFileMetadata(driveFileId);
  if (!driveFile || driveFile.trashed) {
    throw new DocumentNotFoundError(driveFileId);
  }

  if (driveFile.properties?.uploadedByUserId !== String(user.userId)) {
    throw new ArchivePermissionDeniedError('inregistrarea acestui fisier');
  }

  if (targetDriveFolderId && Array.isArray(driveFile.parents) && !driveFile.parents.includes(targetDriveFolderId)) {
    throw new ArchivePermissionDeniedError('inregistrarea fisierului in acest folder');
  }

  const realSize = Number(driveFile.size || 0);
  if (realSize > limits.maxBytes) {
    await googleDriveService.deleteFile(driveFile.id, true).catch(() => {});
    throw new FileSizeExceededError(realSize, limits.maxUploadMb);
  }

  const resolvedOriginal = originalName || driveFile.properties?.originalName || driveFile.name || 'document';
  validateUploadMetadata({
    fileName: resolvedOriginal,
    mimeType: driveFile.mimeType,
    size: Math.max(realSize, 1),
    maxUploadMb: limits.maxUploadMb,
  });

  const docName = name && name.trim() ? name.trim() : sanitizeFileName(driveFile.name || resolvedOriginal);
  const ext = path.extname(resolvedOriginal).toLowerCase();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const docCategory = category || (folderRecord ? folderRecord.category : 'general');
    const docDept = departmentId || (folderRecord ? folderRecord.department_id : null);
    const parsedTags = Array.isArray(tags)
      ? tags
      : (typeof tags === 'string' && tags ? tags.split(',').map((t) => t.trim()).filter(Boolean) : []);

    const docMetadata = {
      directUpload: true,
      md5Checksum: driveFile.md5Checksum || null,
    };

    await ensureCapturedAtColumn(pool);
    const capturedAt = extractCapturedAt({ driveFile, fileName: resolvedOriginal });
    const docRes = await client.query(
      `INSERT INTO archive_documents (
        drive_file_id, folder_id, name, original_name, mime_type, file_extension,
        size_bytes, checksum_sha256, category, department_id, event_id, academic_year,
        status, version, uploaded_by, drive_web_view_link, description, tags, metadata, captured_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'active', 1, $13, $14, $15, $16, $17, $18)
      RETURNING *`,
      [
        driveFile.id,
        folderId || null,
        docName,
        resolvedOriginal,
        driveFile.mimeType || 'application/octet-stream',
        ext,
        realSize,
        null,
        docCategory,
        docDept,
        eventId ? parseInt(eventId, 10) : null,
        academicYear || null,
        user.userId,
        driveFile.webViewLink || null,
        description || null,
        parsedTags,
        JSON.stringify(docMetadata),
        capturedAt,
      ]
    );

    const newDoc = docRes.rows[0];

    await client.query(
      `INSERT INTO archive_document_versions (document_id, version_number, drive_revision_id, uploaded_by, size_bytes, change_summary)
       VALUES ($1, 1, $2, $3, $4, 'Initial upload (Direct)')`,
      [newDoc.id, driveFile.id, user.userId, realSize]
    );

    await client.query('COMMIT');

    await logArchiveAccess(pool, {
      documentId: newDoc.id,
      folderId: folderId || null,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_UPLOAD,
      ip,
      details: { driveFileId: driveFile.id, name: docName, size: realSize, mimeType: driveFile.mimeType, directUpload: true },
    });

    if (user.role !== 'admin') {
      newDoc.drive_web_view_link = null;
    }

    return newDoc;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function checkDocumentAccess(pool, userOrId, doc, requiredAction = 'view', cachedFolderPerms = null) {
  const user = normalizeUser(userOrId);
  if (user.role === 'admin') return true;

  if (doc.folder_id) {
    let perms = undefined;
    if (cachedFolderPerms instanceof Map) {
      if (cachedFolderPerms.has(doc.folder_id)) {
        perms = cachedFolderPerms.get(doc.folder_id);
      }
    } else if (cachedFolderPerms && typeof cachedFolderPerms === 'object' && 'canView' in cachedFolderPerms) {
      perms = cachedFolderPerms;
    }

    if (perms !== undefined) {
      if (!perms) return false;
      switch (requiredAction) {
        case 'view': return perms.canView;
        case 'upload': return perms.canUpload;
        case 'edit': return perms.canEdit;
        case 'delete': return perms.canDelete;
        case 'manage': return perms.canManage;
        default: return false;
      }
    }
    return checkFolderAccess(pool, user, doc.folder_id, requiredAction);
  }

  if (doc.category === 'financial') {
    return false;
  }
  if (requiredAction === 'view') {
    return isUserVerified(user) || doc.uploaded_by === user.userId;
  }
  if (requiredAction === 'upload' || requiredAction === 'edit' || requiredAction === 'delete') {
    return user.role === 'coordonator' || doc.uploaded_by === user.userId;
  }
  return false;
}

/**
 * Descarcă un document din Google Drive via backend proxy stream.
 */
async function downloadDocument(pool, userOrId, documentId, ip = null) {
  const user = normalizeUser(userOrId);
  const docRes = await pool.query(
    `SELECT d.*, f.id AS folder_id
     FROM archive_documents d
     LEFT JOIN archive_folders f ON d.folder_id = f.id
     WHERE d.id = $1 AND d.status = 'active'`,
    [documentId]
  );

  if (docRes.rows.length === 0) {
    throw new DocumentNotFoundError(documentId);
  }

  const doc = docRes.rows[0];
  const canView = await checkDocumentAccess(pool, user, doc, 'view');
  if (!canView) {
    await logArchiveAccess(pool, {
      documentId: doc.id,
      folderId: doc.folder_id,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_DOWNLOAD,
      result: 'denied',
      ip,
      details: { name: doc.name },
    });
    throw new ArchivePermissionDeniedError('descarcarea acestui document');
  }

  let stream;
  try {
    stream = await googleDriveService.downloadFileStream(doc.drive_file_id);
  } catch (driveErr) {
    await logArchiveAccess(pool, {
      documentId: doc.id,
      folderId: doc.folder_id,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_DOWNLOAD,
      result: 'error',
      ip,
      details: { name: doc.name, error: driveErr.message },
    });
    await logSystemError(pool, { source: 'drive', message: `[downloadDocument:${doc.id}] ${driveErr.message}`, error: driveErr, userId: user.userId });
    throw driveErr;
  }

  await logArchiveAccess(pool, {
    documentId: doc.id,
    folderId: doc.folder_id,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.DOCUMENT_DOWNLOAD,
    ip,
    details: { driveFileId: doc.drive_file_id, name: doc.name },
  });

  return { stream, document: doc };
}

/**
 * Previzualizează un document inline.
 */
async function previewDocument(pool, userOrId, documentId, ip = null) {
  const user = normalizeUser(userOrId);
  const docRes = await pool.query(
    `SELECT d.*, f.id AS folder_id
     FROM archive_documents d
     LEFT JOIN archive_folders f ON d.folder_id = f.id
     WHERE d.id = $1 AND d.status = 'active'`,
    [documentId]
  );

  if (docRes.rows.length === 0) {
    throw new DocumentNotFoundError(documentId);
  }

  const doc = docRes.rows[0];
  const canView = await checkDocumentAccess(pool, user, doc, 'view');
  if (!canView) {
    await logArchiveAccess(pool, {
      documentId: doc.id,
      folderId: doc.folder_id,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_PREVIEW,
      result: 'denied',
      ip,
      details: { name: doc.name },
    });
    throw new ArchivePermissionDeniedError('previzualizarea acestui document');
  }

  let stream;
  try {
    stream = await googleDriveService.downloadFileStream(doc.drive_file_id);
  } catch (driveErr) {
    await logArchiveAccess(pool, {
      documentId: doc.id,
      folderId: doc.folder_id,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_PREVIEW,
      result: 'error',
      ip,
      details: { name: doc.name, error: driveErr.message },
    });
    await logSystemError(pool, { source: 'drive', message: `[previewDocument:${doc.id}] ${driveErr.message}`, error: driveErr, userId: user.userId });
    throw driveErr;
  }

  await logArchiveAccess(pool, {
    documentId: doc.id,
    folderId: doc.folder_id,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.DOCUMENT_PREVIEW,
    ip,
    details: { driveFileId: doc.drive_file_id, name: doc.name },
  });

  return { stream, document: doc };
}

/**
 * Actualizează metadata sau mută un document în alt folder.
 */
async function updateDocument(pool, userOrId, documentId, updates = {}, ip = null) {
  const user = normalizeUser(userOrId);
  const docRes = await pool.query(
    `SELECT * FROM archive_documents WHERE id = $1 AND status = 'active'`,
    [documentId]
  );
  if (docRes.rows.length === 0) {
    throw new DocumentNotFoundError(documentId);
  }

  const doc = docRes.rows[0];
  const isOwner = doc.uploaded_by === user.userId;
  const canEdit = user.role === 'admin' || isOwner || (await checkDocumentAccess(pool, user, doc, 'edit'));
  if (!canEdit) {
    await logArchiveAccess(pool, {
      documentId: doc.id,
      folderId: doc.folder_id,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_UPDATE,
      result: 'denied',
      ip,
      details: { name: doc.name },
    });
    throw new ArchivePermissionDeniedError('editarea acestui document');
  }

  const config = getDriveConfig();
  const newName = updates.name !== undefined && updates.name.trim() ? updates.name.trim() : doc.name;
  const newDescription = updates.description !== undefined ? (updates.description || null) : doc.description;
  const newCategory = updates.category !== undefined && updates.category !== '' ? updates.category : doc.category;
  const newAcademicYear = updates.academicYear !== undefined ? (updates.academicYear || null) : doc.academic_year;

  let newTags = doc.tags;
  if (updates.tags !== undefined) {
    newTags = Array.isArray(updates.tags)
      ? updates.tags
      : (typeof updates.tags === 'string' && updates.tags.trim() ? updates.tags.split(',').map((t) => t.trim()).filter(Boolean) : []);
  }

  let newFolderId = doc.folder_id;
  if (updates.folderId !== undefined) {
    const targetFolderId = updates.folderId === null || updates.folderId === '' ? null : parseInt(updates.folderId, 10);
    if (targetFolderId !== doc.folder_id) {
      const canUploadTarget = await checkFolderAccess(pool, user, targetFolderId, 'upload');
      if (!canUploadTarget) {
        await logArchiveAccess(pool, {
          documentId: doc.id,
          folderId: targetFolderId,
          userId: user.userId,
          action: ARCHIVE_ACTIONS.DOCUMENT_UPDATE,
          result: 'denied',
          ip,
          details: { reason: 'cannot_move_to_target_folder', targetFolderId },
        });
        throw new ArchivePermissionDeniedError('mutarea documentului in folderul destinatie');
      }

      let oldParentDriveId = config.rootFolderId;
      if (doc.folder_id) {
        const oldF = await pool.query('SELECT drive_folder_id FROM archive_folders WHERE id = $1', [doc.folder_id]);
        if (oldF.rowCount > 0) oldParentDriveId = oldF.rows[0].drive_folder_id;
      }

      let newParentDriveId = config.rootFolderId;
      if (targetFolderId) {
        const newF = await pool.query('SELECT drive_folder_id FROM archive_folders WHERE id = $1', [targetFolderId]);
        if (newF.rowCount === 0) throw new FolderNotFoundError(targetFolderId);
        newParentDriveId = newF.rows[0].drive_folder_id;
      }

      if (oldParentDriveId && newParentDriveId && oldParentDriveId !== newParentDriveId) {
        try {
          await googleDriveService.moveFile(doc.drive_file_id, newParentDriveId, oldParentDriveId);
        } catch (driveErr) {
          console.warn('[ArchiveService] Move file Drive warning:', driveErr.message);
          await logSystemError(pool, { level: 'warn', source: 'drive', message: `[updateDocument:move] ${driveErr.message}`, error: driveErr, userId: user.userId });
        }
      }
      newFolderId = targetFolderId;
    }
  }

  if (newName !== doc.name) {
    try {
      await googleDriveService.renameFile(doc.drive_file_id, newName);
    } catch (driveErr) {
      console.warn('[ArchiveService] Rename file Drive warning:', driveErr.message);
      await logSystemError(pool, { level: 'warn', source: 'drive', message: `[updateDocument:rename] ${driveErr.message}`, error: driveErr, userId: user.userId });
    }
  }

  const updateRes = await pool.query(
    `UPDATE archive_documents
     SET name = $1, description = $2, category = $3, academic_year = $4, tags = $5, folder_id = $6, updated_at = NOW()
     WHERE id = $7
     RETURNING *`,
    [newName, newDescription, newCategory, newAcademicYear, newTags, newFolderId, documentId]
  );

  await logArchiveAccess(pool, {
    documentId: doc.id,
    folderId: newFolderId,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.DOCUMENT_UPDATE,
    ip,
    details: {
      oldName: doc.name,
      newName,
      oldFolderId: doc.folder_id,
      newFolderId,
    },
  });

  const updated = updateRes.rows[0];
  if (user.role !== 'admin') updated.drive_web_view_link = null;
  return updated;
}

/**
 * Returnează istoricul versiunilor unui document.
 */
async function getDocumentVersions(pool, userOrId, documentId) {
  const user = normalizeUser(userOrId);
  const docRes = await pool.query(`SELECT * FROM archive_documents WHERE id = $1`, [documentId]);
  if (docRes.rows.length === 0) {
    throw new DocumentNotFoundError(documentId);
  }
  const doc = docRes.rows[0];
  const canView = await checkDocumentAccess(pool, user, doc, 'view');
  if (!canView) {
    throw new ArchivePermissionDeniedError('vizualizarea istoricului acestui document');
  }

  const versionsRes = await pool.query(
    `SELECT v.*, u.display_name AS uploaded_by_name
     FROM archive_document_versions v
     LEFT JOIN users u ON v.uploaded_by = u.id
     WHERE v.document_id = $1
     ORDER BY v.version_number DESC`,
    [documentId]
  );
  return versionsRes.rows;
}

/**
 * Încarcă o versiune nouă pentru un document existent.
 */
async function uploadDocumentVersion(pool, userOrId, documentId, file, changeSummary = '', ip = null) {
  const user = normalizeUser(userOrId);
  const docRes = await pool.query(`SELECT * FROM archive_documents WHERE id = $1 AND status = 'active'`, [documentId]);
  if (docRes.rows.length === 0) {
    throw new DocumentNotFoundError(documentId);
  }
  const doc = docRes.rows[0];

  const canUpload = await checkDocumentAccess(pool, user, doc, 'upload');
  if (!canUpload) {
    await logArchiveAccess(pool, {
      documentId: doc.id,
      folderId: doc.folder_id,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_VERSION_UPLOAD,
      result: 'denied',
      ip,
      details: { name: doc.name },
    });
    throw new ArchivePermissionDeniedError('incarcarea unei versiuni noi');
  }

  const config = getDriveConfig();
  let targetDriveFolderId = config.rootFolderId;
  if (doc.folder_id) {
    const fRes = await pool.query('SELECT drive_folder_id FROM archive_folders WHERE id = $1', [doc.folder_id]);
    if (fRes.rowCount > 0) targetDriveFolderId = fRes.rows[0].drive_folder_id;
  }

  const checksumSha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
  const nextVersion = (parseInt(doc.version, 10) || 1) + 1;
  const ext = path.extname(file.originalname || '').toLowerCase() || doc.file_extension;

  const driveFile = await googleDriveService.uploadFile({
    name: doc.name,
    mimeType: file.mimetype,
    body: file.buffer,
    size: file.size,
    parentFolderId: targetDriveFolderId,
    description: doc.description || undefined,
    properties: {
      uploadedByUserId: String(user.userId),
      documentId: String(doc.id),
      version: String(nextVersion),
      sha256: checksumSha256,
    },
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const updRes = await client.query(
      `UPDATE archive_documents
       SET drive_file_id = $1,
           original_name = $2,
           mime_type = $3,
           file_extension = $4,
           size_bytes = $5,
           checksum_sha256 = $6,
           drive_web_view_link = $7,
           version = $8,
           updated_at = NOW()
       WHERE id = $9
       RETURNING *`,
      [
        driveFile.id,
        file.originalname,
        file.mimetype,
        ext,
        file.size,
        checksumSha256,
        driveFile.webViewLink || null,
        nextVersion,
        documentId,
      ]
    );

    await client.query(
      `INSERT INTO archive_document_versions (document_id, version_number, drive_revision_id, uploaded_by, size_bytes, change_summary)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [documentId, nextVersion, driveFile.id, user.userId, file.size, changeSummary?.trim() || `Versiunea v${nextVersion}`]
    );

    await client.query('COMMIT');

    await logArchiveAccess(pool, {
      documentId: doc.id,
      folderId: doc.folder_id,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_VERSION_UPLOAD,
      ip,
      details: { version: nextVersion, driveFileId: driveFile.id, size: file.size },
    });

    const updated = updRes.rows[0];
    if (user.role !== 'admin') updated.drive_web_view_link = null;
    return updated;
  } catch (err) {
    await client.query('ROLLBACK');
    try {
      await googleDriveService.deleteFile(driveFile.id, true);
    } catch (_) {}
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Șterge un document (soft delete în DB + mutare în Trash în Google Drive).
 */
async function deleteDocument(pool, userOrId, documentId, ip = null) {
  const user = normalizeUser(userOrId);
  const docRes = await pool.query('SELECT * FROM archive_documents WHERE id = $1', [documentId]);
  if (docRes.rows.length === 0) {
    throw new DocumentNotFoundError(documentId);
  }

  const doc = docRes.rows[0];
  const isOwner = doc.uploaded_by === user.userId;

  if (user.role !== 'admin' && !isOwner) {
    const canDelete = await checkDocumentAccess(pool, user, doc, 'delete');
    if (!canDelete) {
      await logArchiveAccess(pool, {
        documentId: doc.id,
        folderId: doc.folder_id,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.DOCUMENT_DELETE,
        result: 'denied',
        ip,
        details: { name: doc.name },
      });
      throw new ArchivePermissionDeniedError('stergerea acestui document');
    }
  }

  await pool.query(
    `UPDATE archive_documents
     SET status = 'deleted', deleted_at = NOW(), deleted_by = $1, updated_at = NOW()
     WHERE id = $2`,
    [user.userId, documentId]
  );

  try {
    await googleDriveService.deleteFile(doc.drive_file_id, false);
  } catch (driveErr) {
    console.warn('[ArchiveService] Nu s-a putut muta fisierul in Trash pe Drive:', driveErr.message);
    await logSystemError(pool, { level: 'warn', source: 'drive', message: `[deleteDocument] ${driveErr.message}`, error: driveErr, userId: user.userId });
  }

  await logArchiveAccess(pool, {
    documentId: doc.id,
    folderId: doc.folder_id,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.DOCUMENT_DELETE,
    ip,
    details: { driveFileId: doc.drive_file_id, name: doc.name },
  });

  return { message: 'Documentul a fost sters cu succes.' };
}

/**
 * Căutare documente în arhivă (cu filtrare batch fără N+1).
 */
async function searchDocuments(pool, userOrId, { query, category, departmentId, year, limit = 50, offset = 0 }) {
  await ensureCapturedAtColumn(pool);
  const user = normalizeUser(userOrId);
  let sql = `
    SELECT d.id, d.drive_file_id, d.folder_id, d.name, d.original_name, d.mime_type,
           d.file_extension, d.size_bytes, d.checksum_sha256, COALESCE(d.version, 1) AS version,
           d.category, d.department_id, d.academic_year, d.uploaded_by,
           ${user.role === 'admin' ? 'd.drive_web_view_link,' : 'NULL AS drive_web_view_link,'}
           d.description, d.tags, d.created_at, d.captured_at,
           f.name AS folder_name, f.logical_path AS folder_path,
           u.display_name AS uploaded_by_name
    FROM archive_documents d
    LEFT JOIN archive_folders f ON d.folder_id = f.id
    LEFT JOIN users u ON d.uploaded_by = u.id
    WHERE d.status = 'active'
  `;

  const params = [];

  if (query && query.trim()) {
    const cleanQuery = query.trim();
    params.push(`%${escapeLikePattern(cleanQuery)}%`);
    const likeIdx = params.length;
    params.push(cleanQuery);
    const exactIdx = params.length;
    sql += ` AND (d.name ILIKE $${likeIdx} ESCAPE '\\' OR d.original_name ILIKE $${likeIdx} ESCAPE '\\' OR d.description ILIKE $${likeIdx} ESCAPE '\\' OR EXISTS (SELECT 1 FROM unnest(d.tags) AS t WHERE LOWER(t) = LOWER($${exactIdx})))`;
  }

  if (category) {
    params.push(category);
    sql += ` AND d.category = $${params.length}`;
  }

  if (departmentId) {
    params.push(departmentId);
    sql += ` AND d.department_id = $${params.length}`;
  }

  if (year) {
    params.push(year);
    sql += ` AND d.academic_year = $${params.length}`;
  }

  sql += ` ORDER BY d.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(limit, offset);

  const res = await pool.query(sql, params);
  if (res.rowCount === 0) return [];

  const folderIds = res.rows.map((d) => d.folder_id).filter(Boolean);
  const folderPerms = await batchFilterViewableFolders(pool, user, folderIds);

  const accessibleResults = [];
  for (const doc of res.rows) {
    const hasAccess = await checkDocumentAccess(pool, user, doc, 'view', folderPerms);
    if (hasAccess) {
      accessibleResults.push(doc);
    }
  }

  return accessibleResults;
}

/**
 * Returnează documentele din Coșul de Reciclare.
 */
async function getTrashDocuments(pool, userOrId) {
  const user = normalizeUser(userOrId);
  if (user.role !== 'admin' && user.role !== 'coordonator') {
    throw new ArchivePermissionDeniedError('accesarea cosului de reciclare');
  }

  const res = await pool.query(
    `SELECT d.id, d.name, d.original_name, d.mime_type, d.file_extension, d.size_bytes,
            d.category, d.department_id, d.academic_year, d.status, d.uploaded_by,
            d.deleted_at, d.deleted_by, d.metadata, d.created_at, d.updated_at,
            f.name AS folder_name, f.id AS folder_id,
            u.display_name AS uploaded_by_name,
            du.display_name AS deleted_by_name
     FROM archive_documents d
     LEFT JOIN archive_folders f ON d.folder_id = f.id
     LEFT JOIN users u ON d.uploaded_by = u.id
     LEFT JOIN users du ON d.deleted_by = du.id
     WHERE d.status = 'deleted'
     ORDER BY COALESCE(d.deleted_at, d.updated_at) DESC`
  );

  if (user.role === 'admin') {
    return res.rows;
  }

  const folderIds = res.rows.map((d) => d.folder_id).filter(Boolean);
  const folderPerms = await batchFilterViewableFolders(pool, user, folderIds);

  const visible = [];
  for (const doc of res.rows) {
    if (doc.category === 'financial') continue;
    const canView = await checkDocumentAccess(pool, user, doc, 'view', folderPerms);
    if (canView) {
      visible.push(doc);
    }
  }
  return visible;
}

/**
 * Restaurează un document din Coșul de Reciclare.
 */
async function restoreDocument(pool, userOrId, documentId, ip = null) {
  const user = normalizeUser(userOrId);
  const docRes = await pool.query(`SELECT * FROM archive_documents WHERE id = $1 AND status = 'deleted'`, [documentId]);
  if (docRes.rows.length === 0) {
    throw new DocumentNotFoundError(documentId);
  }

  const doc = docRes.rows[0];
  if (user.role !== 'admin') {
    const canRestore = doc.category !== 'financial' && (await checkDocumentAccess(pool, user, doc, 'upload'));
    if (!canRestore && doc.uploaded_by !== user.userId) {
      throw new ArchivePermissionDeniedError('restaurarea acestui document');
    }
    if (doc.category === 'financial' && !(doc.folder_id && await checkFolderAccess(pool, user, doc.folder_id, 'upload'))) {
      throw new ArchivePermissionDeniedError('restaurarea acestui document');
    }
  }

  try {
    await googleDriveService.untrashFile(doc.drive_file_id);
  } catch (driveErr) {
    console.warn('[ArchiveService] Untrash Drive warning:', driveErr.message);
  }

  const updateRes = await pool.query(
    `UPDATE archive_documents
     SET status = 'active', deleted_at = NULL, deleted_by = NULL, updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [documentId]
  );

  await logArchiveAccess(pool, {
    documentId: doc.id,
    folderId: doc.folder_id,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.DOCUMENT_RESTORE,
    ip,
    details: { name: doc.name },
  });

  return updateRes.rows[0];
}

/**
 * Șterge definitiv un document.
 */
async function permanentDeleteDocument(pool, userOrId, documentId, ip = null) {
  const user = normalizeUser(userOrId);
  const docRes = await pool.query('SELECT * FROM archive_documents WHERE id = $1', [documentId]);
  if (docRes.rows.length === 0) {
    throw new DocumentNotFoundError(documentId);
  }

  const doc = docRes.rows[0];
  if (user.role !== 'admin') {
    throw new ArchivePermissionDeniedError('stergerea definitiva');
  }

  try {
    await googleDriveService.deleteFile(doc.drive_file_id, true);
  } catch (driveErr) {
    console.warn('[ArchiveService] Permanent delete Drive warning:', driveErr.message);
  }

  await pool.query('DELETE FROM archive_documents WHERE id = $1', [documentId]);

  await logArchiveAccess(pool, {
    documentId: null,
    folderId: doc.folder_id,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.DOCUMENT_PERMANENT_DELETE,
    ip,
    details: { deletedDocumentId: doc.id, name: doc.name, driveFileId: doc.drive_file_id },
  });

  return { message: 'Documentul a fost sters definitiv.' };
}

/**
 * Golește tot Coșul de Reciclare.
 */
async function emptyTrash(pool, userOrId, ip = null) {
  const user = normalizeUser(userOrId);
  if (user.role !== 'admin') {
    throw new ArchivePermissionDeniedError('golirea cosului de reciclare');
  }

  const trashDocs = await pool.query(`SELECT id, drive_file_id, name FROM archive_documents WHERE status = 'deleted'`);

  for (const doc of trashDocs.rows) {
    try {
      await googleDriveService.deleteFile(doc.drive_file_id, true);
    } catch (e) {
      console.warn(`[ArchiveService] Could not permanently delete ${doc.drive_file_id}:`, e.message);
    }
  }

  await pool.query(`DELETE FROM archive_documents WHERE status = 'deleted'`);

  await logArchiveAccess(pool, {
    userId: user.userId,
    action: ARCHIVE_ACTIONS.TRASH_EMPTY,
    ip,
    details: { count: trashDocs.rowCount },
  });

  return { message: 'Cosul de reciclare a fost golit.', count: trashDocs.rowCount };
}

/**
 * Returnează permisiunile directe și moștenite pe un folder.
 */
async function getFolderPermissions(pool, userOrId, folderId) {
  const user = normalizeUser(userOrId);
  const folderRes = await pool.query(
    `SELECT id, name, category, COALESCE(access_mode, 'verified_members') AS access_mode
     FROM archive_folders WHERE id = $1`,
    [folderId]
  );
  if (folderRes.rowCount === 0) {
    throw new FolderNotFoundError(folderId);
  }

  const canManage = user.role === 'admin' || (await checkFolderAccess(pool, user, folderId, 'manage'));
  if (!canManage) {
    throw new ArchivePermissionDeniedError('vizualizarea permisiunilor');
  }

  const effPerms = await getEffectiveFolderPermissions(pool, user, folderId);

  const [directRes, inheritedRes] = await Promise.all([
    pool.query(
      `SELECT p.id, p.user_id, p.folder_id, p.permission, p.created_at,
              u.display_name, u.first_name, u.last_name, u.email, u.role, u.student_verification_status
       FROM archive_folder_permissions p
       JOIN users u ON p.user_id = u.id
       WHERE p.folder_id = $1
       ORDER BY u.display_name ASC, p.created_at ASC`,
      [folderId]
    ),
    pool.query(
      `WITH RECURSIVE strict_ancestors AS (
         SELECT p.id, p.parent_id, p.name, 1 AS depth
         FROM archive_folders cur
         JOIN archive_folders p ON cur.parent_id = p.id
         WHERE cur.id = $1
         UNION ALL
         SELECT p.id, p.parent_id, p.name, sa.depth + 1
         FROM archive_folders p
         JOIN strict_ancestors sa ON sa.parent_id = p.id
         WHERE sa.depth < 25
       )
       SELECT DISTINCT ON (afp.user_id)
              afp.id, afp.user_id, afp.permission, afp.created_at,
              sa.id AS source_folder_id, sa.name AS source_folder_name,
              u.display_name, u.first_name, u.last_name, u.email, u.role
       FROM strict_ancestors sa
       JOIN archive_folder_permissions afp ON afp.folder_id = sa.id
       JOIN users u ON afp.user_id = u.id
       ORDER BY afp.user_id,
                CASE afp.permission WHEN 'manage' THEN 4 WHEN 'edit' THEN 3 WHEN 'upload' THEN 2 WHEN 'view' THEN 1 ELSE 0 END DESC,
                sa.depth ASC`,
      [folderId]
    ),
  ]);

  return {
    folder: {
      ...folderRes.rows[0],
      effective_access_mode: effPerms?.effectiveAccessMode || folderRes.rows[0].access_mode,
    },
    direct: directRes.rows,
    inherited: inheritedRes.rows,
  };
}

/**
 * Rezolvă un utilizator țintă după ID sau email și acordă/actualizează permisiunea pe folder.
 */
async function grantFolderPermission(pool, userOrId, folderId, targetIdentifier, permission, ip = null) {
  const user = normalizeUser(userOrId);
  const canManage = user.role === 'admin' || (await checkFolderAccess(pool, user, folderId, 'manage'));
  if (!canManage) {
    await logArchiveAccess(pool, {
      folderId,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.PERMISSION_GRANT,
      result: 'denied',
      ip,
      details: { targetIdentifier, permission },
    });
    throw new ArchivePermissionDeniedError('modificarea permisiunilor');
  }

  if (!VALID_FOLDER_PERMISSIONS.includes(permission)) {
    const err = new Error(`Permisiune invalida. Permise: ${VALID_FOLDER_PERMISSIONS.join(', ')}`);
    err.statusCode = 400;
    err.code = 'INVALID_PERMISSION';
    throw err;
  }

  const folderCheck = await pool.query('SELECT id, name FROM archive_folders WHERE id = $1', [folderId]);
  if (folderCheck.rowCount === 0) {
    throw new FolderNotFoundError(folderId);
  }

  const rawTarget = String(targetIdentifier || '').trim();
  let targetUserRes;
  if (/^\d+$/.test(rawTarget)) {
    targetUserRes = await pool.query(
      'SELECT id, display_name, email, role FROM users WHERE id = $1',
      [parseInt(rawTarget, 10)]
    );
  } else {
    targetUserRes = await pool.query(
      'SELECT id, display_name, email, role FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(display_name) = LOWER($1) LIMIT 1',
      [rawTarget]
    );
  }

  if (targetUserRes.rowCount === 0) {
    const err = new Error(`Utilizatorul "${rawTarget}" nu a fost gasit.`);
    err.statusCode = 404;
    err.code = 'TARGET_USER_NOT_FOUND';
    throw err;
  }

  const targetUser = targetUserRes.rows[0];

  const insertRes = await pool.query(
    `INSERT INTO archive_folder_permissions (user_id, folder_id, permission, granted_by)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, folder_id)
     DO UPDATE SET permission = EXCLUDED.permission, granted_by = EXCLUDED.granted_by, created_at = NOW()
     RETURNING *`,
    [targetUser.id, folderId, permission, user.userId]
  );

  await logArchiveAccess(pool, {
    folderId,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.PERMISSION_GRANT,
    ip,
    details: {
      targetUserId: targetUser.id,
      targetName: targetUser.display_name || targetUser.email,
      permission,
      folderName: folderCheck.rows[0].name,
    },
  });

  return {
    ...insertRes.rows[0],
    display_name: targetUser.display_name,
    email: targetUser.email,
    role: targetUser.role,
  };
}

/**
 * Revocă permisiunea unui utilizator pe un folder.
 */
async function revokeFolderPermission(pool, userOrId, folderId, targetUserId, ip = null) {
  const user = normalizeUser(userOrId);
  const canManage = user.role === 'admin' || (await checkFolderAccess(pool, user, folderId, 'manage'));
  if (!canManage) {
    await logArchiveAccess(pool, {
      folderId,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.PERMISSION_REVOKE,
      result: 'denied',
      ip,
      details: { targetUserId },
    });
    throw new ArchivePermissionDeniedError('revocarea permisiunilor');
  }

  await pool.query(
    'DELETE FROM archive_folder_permissions WHERE folder_id = $1 AND user_id = $2',
    [folderId, targetUserId]
  );

  await logArchiveAccess(pool, {
    folderId,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.PERMISSION_REVOKE,
    ip,
    details: { targetUserId },
  });

  return { message: 'Permisiune revocata.' };
}

/**
 * Returnează jurnalele de acces cu filtre complete (pentru /logs și export CSV).
 */
async function getAccessLogs(pool, filters = {}) {
  const page = Math.max(parseInt(filters.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(filters.limit, 10) || 50, 1), 1000);
  const offset = (page - 1) * limit;

  const where = [];
  const params = [];

  if (filters.action) {
    params.push(String(filters.action).trim());
    where.push(`l.action = $${params.length}`);
  }
  if (filters.result && ['success', 'denied', 'error'].includes(filters.result)) {
    params.push(filters.result);
    where.push(`l.result = $${params.length}`);
  }
  if (filters.userId) {
    const uid = parseInt(filters.userId, 10);
    if (!isNaN(uid)) {
      params.push(uid);
      where.push(`l.user_id = $${params.length}`);
    }
  }
  if (filters.from) {
    params.push(filters.from);
    where.push(`l.created_at >= $${params.length}::timestamptz`);
  }
  if (filters.to) {
    params.push(filters.to);
    where.push(`l.created_at <= $${params.length}::timestamptz`);
  }
  if (filters.search && String(filters.search).trim()) {
    params.push(`%${escapeLikePattern(String(filters.search).trim())}%`);
    const idx = params.length;
    where.push(`(
      u.display_name ILIKE $${idx} ESCAPE '\\' OR
      u.email ILIKE $${idx} ESCAPE '\\' OR
      d.name ILIKE $${idx} ESCAPE '\\' OR
      f.name ILIKE $${idx} ESCAPE '\\' OR
      COALESCE(l.ip_address::text, '') ILIKE $${idx} ESCAPE '\\' OR
      COALESCE(l.details::text, '') ILIKE $${idx} ESCAPE '\\'
    )`);
  }

  const whereSQL = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const dataParams = [...params, limit, offset];

  const [logsRes, countRes] = await Promise.all([
    pool.query(
      `SELECT l.*, u.display_name AS user_name, u.email AS user_email,
              d.name AS document_name, f.name AS folder_name
       FROM archive_access_log l
       LEFT JOIN users u ON l.user_id = u.id
       LEFT JOIN archive_documents d ON l.document_id = d.id
       LEFT JOIN archive_folders f ON l.folder_id = f.id
       ${whereSQL}
       ORDER BY l.created_at DESC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams
    ),
    pool.query(
      `SELECT COUNT(*)::int
       FROM archive_access_log l
       LEFT JOIN users u ON l.user_id = u.id
       LEFT JOIN archive_documents d ON l.document_id = d.id
       LEFT JOIN archive_folders f ON l.folder_id = f.id
       ${whereSQL}`,
      params
    ),
  ]);

  const total = countRes.rows[0].count;
  return {
    logs: logsRes.rows,
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

/**
 * Statistici generale despre stocarea arhivei.
 */
async function getArchiveStats(pool, role = 'admin') {
  const isAdmin = role === 'admin';
  const docFinancialFilter = isAdmin ? '' : "AND category != 'financial'";
  const folderFinancialFilter = isAdmin ? '' : "WHERE category != 'financial' AND COALESCE(access_mode, 'verified_members') != 'restricted'";

  const [docStats, folderStats, catStats] = await Promise.all([
    pool.query(`
      SELECT COUNT(*)::int AS total_documents,
             COALESCE(SUM(size_bytes), 0)::bigint AS total_size_bytes
      FROM archive_documents
      WHERE status = 'active' ${docFinancialFilter}
    `),
    pool.query(`SELECT COUNT(*)::int AS total_folders FROM archive_folders ${folderFinancialFilter}`),
    pool.query(`
      SELECT category, COUNT(*)::int AS count, COALESCE(SUM(size_bytes), 0)::bigint AS size_bytes
      FROM archive_documents
      WHERE status = 'active' ${docFinancialFilter}
      GROUP BY category
      ORDER BY count DESC
    `),
  ]);

  return {
    totalDocuments: docStats.rows[0].total_documents,
    totalSizeBytes: docStats.rows[0].total_size_bytes,
    totalFolders: folderStats.rows[0].total_folders,
    categories: catStats.rows,
  };
}

/**
 * Returnează un document activ doar dacă utilizatorul are permisiunea cerută.
 */
async function getAccessibleDocument(pool, userOrId, documentId, requiredAction = 'view') {
  const user = normalizeUser(userOrId);
  const docRes = await pool.query(
    `SELECT d.*, f.id AS folder_id
     FROM archive_documents d
     LEFT JOIN archive_folders f ON d.folder_id = f.id
     WHERE d.id = $1 AND d.status = 'active'`,
    [documentId]
  );

  if (docRes.rows.length === 0) {
    throw new DocumentNotFoundError(documentId);
  }

  const doc = docRes.rows[0];
  const allowed = await checkDocumentAccess(pool, user, doc, requiredAction);
  if (!allowed) {
    throw new ArchivePermissionDeniedError('accesarea acestui document');
  }
  return doc;
}

/**
 * Returnează o listă de documente active accesibile pentru un set de ID-uri (implicit max 2000).
 */
async function getAccessibleDocumentsBatch(pool, userOrId, documentIds = [], options = {}) {
  const user = normalizeUser(userOrId);
  const maxCount = Math.min(Math.max(parseInt(options?.maxCount, 10) || 2000, 1), 5000);
  const ids = [...new Set((Array.isArray(documentIds) ? documentIds : []).map((id) => parseInt(id, 10)).filter((id) => !Number.isNaN(id) && id > 0))].slice(0, maxCount);
  if (ids.length === 0) return [];

  const res = await pool.query(
    `SELECT * FROM archive_documents
     WHERE id = ANY($1::int[]) AND status = 'active'
     ORDER BY id ASC`,
    [ids]
  );

  const accessible = [];
  const folderPermCache = new Map();
  for (const doc of res.rows) {
    if (doc.folder_id && !folderPermCache.has(doc.folder_id)) {
      const perms = await getEffectiveFolderPermissions(pool, user, doc.folder_id);
      folderPermCache.set(doc.folder_id, perms);
    }
    const ok = await checkDocumentAccess(pool, user, doc, 'view', folderPermCache);
    if (ok) accessible.push(doc);
  }
  return accessible;
}

/**
 * Verifică dacă în folderul țintă există deja documente active cu același nume (detectare duplicate).
 */
async function checkDuplicateDocuments(pool, userOrId, folderId = null, items = []) {
  const user = normalizeUser(userOrId);
  const normalizedFolderId =
    folderId === null || folderId === undefined || folderId === '' ? null : parseInt(folderId, 10);

  if (normalizedFolderId !== null && Number.isNaN(normalizedFolderId)) {
    const err = new Error('folderId invalid.');
    err.statusCode = 400;
    throw err;
  }

  if (normalizedFolderId !== null) {
    const canView = await checkFolderAccess(pool, user, normalizedFolderId, 'view');
    const canUpload = canView || (await checkFolderAccess(pool, user, normalizedFolderId, 'upload'));
    if (!canUpload) {
      throw new ArchivePermissionDeniedError('verificarea acestui folder');
    }
  } else if (user.role !== 'admin' && !isUserVerified(user)) {
    const canRoot = await checkFolderAccess(pool, user, null, 'upload');
    if (!canRoot) {
      throw new ArchivePermissionDeniedError('verificarea radacinii');
    }
  }

  const list = (Array.isArray(items) ? items : []).slice(0, 200);
  if (list.length === 0) return {};

  const existingRes = normalizedFolderId === null
    ? await pool.query(
        `SELECT id, name, original_name, size_bytes, COALESCE(version, 1) AS version, created_at
         FROM archive_documents
         WHERE folder_id IS NULL AND status = 'active'`
      )
    : await pool.query(
        `SELECT id, name, original_name, size_bytes, COALESCE(version, 1) AS version, created_at
         FROM archive_documents
         WHERE folder_id = $1 AND status = 'active'`,
        [normalizedFolderId]
      );

  const byLowerName = new Map();
  for (const row of existingRes.rows) {
    if (row.original_name) byLowerName.set(row.original_name.toLowerCase(), row);
    if (row.name) byLowerName.set(row.name.toLowerCase(), row);
  }

  const duplicates = {};
  for (const item of list) {
    const rawName = String(item?.fileName || item?.name || '').trim();
    if (!rawName) continue;
    const sanitized = sanitizeFileName(rawName).toLowerCase();
    const match = byLowerName.get(rawName.toLowerCase()) || byLowerName.get(sanitized);
    if (match) {
      const itemSize = Number(item?.size || 0);
      duplicates[rawName] = {
        id: match.id,
        name: match.name,
        original_name: match.original_name,
        size_bytes: Number(match.size_bytes || 0),
        version: Number(match.version || 1),
        created_at: match.created_at,
        sameSize: itemSize > 0 && Number(match.size_bytes || 0) === itemSize,
      };
    }
  }

  return duplicates;
}

/**
 * Asigură existența unei căi relative de subfoldere (ex. "Balul_2026/Ziua_1/RAW") pentru upload de folder întreg.
 */
async function ensureFolderRelativePath(pool, userOrId, parentId = null, relativePath = '', ip = null) {
  const user = normalizeUser(userOrId);
  const startParentId =
    parentId === null || parentId === undefined || parentId === '' ? null : parseInt(parentId, 10);

  if (startParentId !== null && Number.isNaN(startParentId)) {
    const err = new Error('parentId invalid.');
    err.statusCode = 400;
    throw err;
  }

  const rawSegments = String(relativePath || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '.');

  if (rawSegments.some((s) => s === '..')) {
    const err = new Error('Cale invalida (path traversal nepermis).');
    err.statusCode = 400;
    throw err;
  }

  const segments = rawSegments.map((s) => sanitizeFileName(s)).filter(Boolean);
  if (segments.length === 0) {
    if (startParentId === null) return null;
    const fRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [startParentId]);
    if (fRes.rowCount === 0) throw new FolderNotFoundError(startParentId);
    return fRes.rows[0];
  }

  if (segments.length > 10) {
    const err = new Error('Adancimea maxima a directoarelor este de 10 niveluri.');
    err.statusCode = 400;
    throw err;
  }

  if (user.role !== 'admin') {
    const canUpload = await checkFolderAccess(pool, user, startParentId, 'upload');
    const canManage = await checkFolderAccess(pool, user, startParentId, 'manage');
    if (startParentId === null && !canManage) {
      throw new ArchivePermissionDeniedError('crearea de foldere in radacina');
    }
    if (startParentId !== null && !canUpload && !canManage) {
      throw new ArchivePermissionDeniedError('crearea de subfoldere in aceasta sectiune');
    }
  }

  const config = getDriveConfig();
  let currentParentId = startParentId;
  let currentFolder = null;

  if (startParentId !== null) {
    const pRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [startParentId]);
    if (pRes.rowCount === 0) throw new FolderNotFoundError(startParentId);
    currentFolder = pRes.rows[0];
  }

  for (const segment of segments) {
    const existingRes = currentParentId === null
      ? await pool.query(
          'SELECT * FROM archive_folders WHERE parent_id IS NULL AND LOWER(name) = LOWER($1) LIMIT 1',
          [segment]
        )
      : await pool.query(
          'SELECT * FROM archive_folders WHERE parent_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1',
          [currentParentId, segment]
        );

    if (existingRes.rowCount > 0) {
      currentFolder = existingRes.rows[0];
      currentParentId = currentFolder.id;
      continue;
    }

    const parentDriveId = currentFolder ? currentFolder.drive_folder_id : config.rootFolderId;
    const parentLogicalPath = currentFolder ? currentFolder.logical_path : '';
    const category = currentFolder ? currentFolder.category : 'general';
    const departmentId = currentFolder ? currentFolder.department_id : null;
    const accessMode = currentFolder
      ? (category === 'financial' ? 'restricted' : (currentFolder.access_mode || 'verified_members'))
      : 'verified_members';

    const driveFolder = await googleDriveService.createFolder(segment, parentDriveId);
    const insertRes = await pool.query(
      `INSERT INTO archive_folders (drive_folder_id, parent_id, name, logical_path, category, department_id, access_mode, is_system_folder, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, false, $8)
       RETURNING *`,
      [driveFolder.id, currentParentId, segment, `${parentLogicalPath}/${segment}`, category, departmentId, accessMode, user.userId]
    );

    currentFolder = insertRes.rows[0];
    currentParentId = currentFolder.id;

    await logArchiveAccess(pool, {
      folderId: currentFolder.id,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.FOLDER_CREATE,
      ip,
      details: { name: segment, parentId: currentFolder.parent_id, viaFolderUpload: true },
    });
  }

  return currentFolder;
}

function formatShareRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    token: row.token,
    documentId: row.document_id,
    folderId: row.folder_id,
    label: row.label,
    hasPassword: Boolean(row.password_hash),
    expiresAt: row.expires_at,
    maxDownloads: row.max_downloads,
    downloadCount: Number(row.download_count || 0),
    allowDownload: Boolean(row.allow_download),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    lastAccessedAt: row.last_accessed_at,
  };
}

async function assertShareTargetManageable(pool, user, { documentId = null, folderId = null }) {
  const hasDoc = documentId !== null && documentId !== undefined && documentId !== '';
  const hasFolder = folderId !== null && folderId !== undefined && folderId !== '';

  if (hasDoc === hasFolder) {
    const err = new Error('Specifică exact un documentId sau un folderId.');
    err.statusCode = 400;
    throw err;
  }

  if (hasDoc) {
    const docId = parseInt(documentId, 10);
    if (Number.isNaN(docId)) {
      const err = new Error('documentId invalid.');
      err.statusCode = 400;
      throw err;
    }
    const docRes = await pool.query('SELECT * FROM archive_documents WHERE id = $1 AND status = \'active\'', [docId]);
    if (docRes.rowCount === 0) throw new DocumentNotFoundError(docId);
    const doc = docRes.rows[0];

    if (doc.category === 'financial' && user.role !== 'admin') {
      throw new ArchivePermissionDeniedError('partajarea externa a documentelor financiare');
    }

    const isOwner = doc.uploaded_by === user.userId;
    const canEdit = user.role === 'admin' || isOwner || (await checkDocumentAccess(pool, user, doc, 'edit'));
    if (!canEdit) {
      throw new ArchivePermissionDeniedError('partajarea acestui document');
    }

    if (doc.folder_id && user.role !== 'admin') {
      const perms = await getEffectiveFolderPermissions(pool, user, doc.folder_id);
      if (perms?.effectiveAccessMode === 'restricted') {
        throw new ArchivePermissionDeniedError('partajarea externa din foldere restrictionate');
      }
    }

    return { docId, folderId: null, doc, folder: null };
  }

  const fId = parseInt(folderId, 10);
  if (Number.isNaN(fId)) {
    const err = new Error('folderId invalid.');
    err.statusCode = 400;
    throw err;
  }
  const fRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [fId]);
  if (fRes.rowCount === 0) throw new FolderNotFoundError(fId);
  const folder = fRes.rows[0];

  const perms = await getEffectiveFolderPermissions(pool, user, fId);
  const canManage = user.role === 'admin' || Boolean(perms?.canManage);
  if (!canManage) {
    throw new ArchivePermissionDeniedError('partajarea acestui folder');
  }
  if (user.role !== 'admin' && (folder.category === 'financial' || perms?.effectiveAccessMode === 'restricted')) {
    throw new ArchivePermissionDeniedError('partajarea externa a folderelor financiare sau restrictionate');
  }

  return { docId: null, folderId: fId, doc: null, folder };
}

/**
 * Creează un link public de partajare (cu expirare, parolă opțională și limită de descărcări).
 */
async function createShareLink(
  pool,
  userOrId,
  { documentId = null, folderId = null, label = null, password = null, expiresInDays = 7, maxDownloads = null, allowDownload = true } = {},
  ip = null
) {
  const user = normalizeUser(userOrId);
  const target = await assertShareTargetManageable(pool, user, { documentId, folderId });

  const token = crypto.randomBytes(24).toString('base64url');
  const trimmedPass = password && String(password).trim() ? String(password).trim() : null;
  const passwordHash = trimmedPass ? await argon2.hash(trimmedPass) : null;

  let expiresAt = null;
  if (expiresInDays !== null && expiresInDays !== undefined && expiresInDays !== '' && Number(expiresInDays) > 0) {
    expiresAt = new Date(Date.now() + Number(expiresInDays) * 86400000);
  }

  const parsedMaxDl =
    maxDownloads !== null && maxDownloads !== undefined && maxDownloads !== '' && Number(maxDownloads) > 0
      ? parseInt(maxDownloads, 10)
      : null;

  const insertRes = await pool.query(
    `INSERT INTO archive_share_links
       (token, document_id, folder_id, created_by, label, password_hash, expires_at, max_downloads, allow_download)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      token,
      target.docId,
      target.folderId,
      user.userId,
      label && String(label).trim() ? String(label).trim().slice(0, 160) : null,
      passwordHash,
      expiresAt,
      parsedMaxDl,
      allowDownload !== false,
    ]
  );

  await logArchiveAccess(pool, {
    documentId: target.docId,
    folderId: target.folderId,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.SHARE_CREATE,
    ip,
    details: { shareId: insertRes.rows[0].id, hasPassword: Boolean(passwordHash), expiresAt },
  });

  return formatShareRow(insertRes.rows[0]);
}

async function listShareLinks(pool, userOrId, { documentId = null, folderId = null } = {}) {
  const user = normalizeUser(userOrId);
  const target = await assertShareTargetManageable(pool, user, { documentId, folderId });

  const res = target.docId
    ? await pool.query(
        `SELECT * FROM archive_share_links
         WHERE document_id = $1 AND is_active = true
         ORDER BY created_at DESC`,
        [target.docId]
      )
    : await pool.query(
        `SELECT * FROM archive_share_links
         WHERE folder_id = $1 AND is_active = true
         ORDER BY created_at DESC`,
        [target.folderId]
      );

  return res.rows.map(formatShareRow);
}

async function revokeShareLink(pool, userOrId, shareId, ip = null) {
  const user = normalizeUser(userOrId);
  const id = parseInt(shareId, 10);
  if (Number.isNaN(id)) {
    const err = new Error('ID share invalid.');
    err.statusCode = 400;
    throw err;
  }

  const res = await pool.query('SELECT * FROM archive_share_links WHERE id = $1', [id]);
  if (res.rowCount === 0) {
    const err = new Error('Link-ul de partajare nu a fost găsit.');
    err.statusCode = 404;
    throw err;
  }

  const row = res.rows[0];
  if (user.role !== 'admin' && row.created_by !== user.userId) {
    await assertShareTargetManageable(pool, user, { documentId: row.document_id, folderId: row.folder_id });
  }

  await pool.query('UPDATE archive_share_links SET is_active = false WHERE id = $1', [id]);
  await logArchiveAccess(pool, {
    documentId: row.document_id,
    folderId: row.folder_id,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.SHARE_REVOKE,
    ip,
    details: { shareId: id },
  });

  return { revoked: true, id };
}

/**
 * Returnează lanțul de foldere [rootFolder, ..., targetFolder] doar dacă targetFolderId
 * se află în subarborele lui rootFolderId (inclusiv el însuși). Altfel null.
 */
async function getPublicSubtreeBreadcrumbs(pool, rootFolderId, targetFolderId) {
  if (!rootFolderId || !targetFolderId) return null;
  const res = await pool.query(
    `WITH RECURSIVE chain AS (
       SELECT id, parent_id, name, category, created_at, 0 AS depth
       FROM archive_folders
       WHERE id = $1
       UNION ALL
       SELECT p.id, p.parent_id, p.name, p.category, p.created_at, c.depth + 1
       FROM archive_folders p
       JOIN chain c ON c.parent_id = p.id
       WHERE c.id <> $2 AND c.depth < 50
     )
     SELECT id, parent_id, name, category, created_at, depth
     FROM chain
     ORDER BY depth DESC`,
    [targetFolderId, rootFolderId]
  );

  if (res.rowCount === 0 || Number(res.rows[0].id) !== Number(rootFolderId)) {
    return null;
  }
  return res.rows;
}

/**
 * Verifică dacă targetFolderId se află în subarborele lui rootFolderId.
 */
async function isFolderWithinSubtree(pool, rootFolderId, targetFolderId) {
  if (!rootFolderId || !targetFolderId) return false;
  if (Number(rootFolderId) === Number(targetFolderId)) return true;
  const chain = await getPublicSubtreeBreadcrumbs(
    pool,
    Number(rootFolderId),
    Number(targetFolderId)
  );
  return Boolean(chain);
}

/**
 * Validează și rezolvă un link public de partajare (fără autentificare de cont O.S.A.C.E.).
 */
async function resolvePublicShare(pool, token, password = null, ip = null, requestedFolderId = null) {
  const res = await pool.query('SELECT * FROM archive_share_links WHERE token = $1', [String(token || '')]);
  if (res.rowCount === 0 || !res.rows[0].is_active) {
    const err = new Error('Link-ul de partajare nu există sau a fost revocat.');
    err.statusCode = 404;
    err.code = 'SHARE_NOT_FOUND';
    throw err;
  }

  const row = res.rows[0];
  if (row.expires_at && new Date(row.expires_at) < new Date()) {
    const err = new Error('Acest link de partajare a expirat.');
    err.statusCode = 410;
    err.code = 'SHARE_EXPIRED';
    throw err;
  }

  if (row.max_downloads !== null && row.max_downloads !== undefined && Number(row.download_count) >= Number(row.max_downloads)) {
    const err = new Error('Limita maximă de descărcări pentru acest link a fost atinsă.');
    err.statusCode = 410;
    err.code = 'SHARE_LIMIT_REACHED';
    throw err;
  }

  if (row.password_hash) {
    const provided = password ? String(password).trim() : '';
    if (!provided) {
      const err = new Error('Acest link este protejat cu parolă.');
      err.statusCode = 403;
      err.code = 'SHARE_PASSWORD_REQUIRED';
      throw err;
    }
    const validPass = await argon2.verify(row.password_hash, provided);
    if (!validPass) {
      const err = new Error('Parola introdusă este incorectă.');
      err.statusCode = 403;
      err.code = 'SHARE_PASSWORD_INVALID';
      throw err;
    }
  }

  await ensureCapturedAtColumn(pool);
  let payload;
  let activeSubFolderId = null;
  if (row.document_id) {
    const docRes = await pool.query(
      `SELECT id, folder_id, name, original_name, mime_type, file_extension, size_bytes, COALESCE(version, 1) AS version, category, created_at, captured_at
       FROM archive_documents
       WHERE id = $1 AND status = 'active'`,
      [row.document_id]
    );
    if (docRes.rowCount === 0) {
      const err = new Error('Documentul partajat nu mai este disponibil.');
      err.statusCode = 404;
      throw err;
    }
    payload = {
      share: formatShareRow(row),
      type: 'document',
      document: docRes.rows[0],
    };
  } else {
    const folderRes = await pool.query(
      `SELECT id, name, category, created_at FROM archive_folders WHERE id = $1`,
      [row.folder_id]
    );
    if (folderRes.rowCount === 0) {
      const err = new Error('Folderul partajat nu mai este disponibil.');
      err.statusCode = 404;
      throw err;
    }
    const rootFolder = folderRes.rows[0];
    let targetFolder = rootFolder;
    let breadcrumbs = [{ id: rootFolder.id, name: rootFolder.name }];

    if (requestedFolderId !== null && requestedFolderId !== undefined && requestedFolderId !== '') {
      const parsedId = parseInt(requestedFolderId, 10);
      if (isNaN(parsedId) || parsedId <= 0) {
        const err = new Error('ID folder invalid.');
        err.statusCode = 400;
        throw err;
      }
      const chain = await getPublicSubtreeBreadcrumbs(pool, row.folder_id, parsedId);
      if (!chain) {
        const err = new Error('Folderul solicitat nu face parte din resursa partajată.');
        err.statusCode = 403;
        throw err;
      }
      targetFolder = chain[chain.length - 1];
      breadcrumbs = chain.map((f) => ({ id: f.id, name: f.name }));
    }

    if (Number(targetFolder.id) !== Number(rootFolder.id)) {
      activeSubFolderId = targetFolder.id;
    }

    const [subfoldersRes, docsRes] = await Promise.all([
      pool.query(
        `SELECT f.id, f.parent_id, f.name, f.category, f.created_at,
                (SELECT COUNT(*)::int FROM archive_folders sub WHERE sub.parent_id = f.id) AS subfolders_count,
                (SELECT COUNT(*)::int FROM archive_documents d WHERE d.folder_id = f.id AND d.status = 'active') AS documents_count
         FROM archive_folders f
         WHERE f.parent_id = $1
         ORDER BY f.name ASC`,
        [targetFolder.id]
      ),
      pool.query(
        `SELECT id, folder_id, name, original_name, mime_type, file_extension, size_bytes, COALESCE(version, 1) AS version, category, created_at, captured_at
         FROM archive_documents
         WHERE folder_id = $1 AND status = 'active'
         ORDER BY created_at DESC`,
        [targetFolder.id]
      ),
    ]);

    payload = {
      share: formatShareRow(row),
      type: 'folder',
      folder: rootFolder,
      currentFolder: {
        id: targetFolder.id,
        name: targetFolder.name,
        category: targetFolder.category,
        created_at: targetFolder.created_at,
      },
      breadcrumbs,
      subfolders: subfoldersRes.rows,
      documents: docsRes.rows,
    };
  }

  await pool.query('UPDATE archive_share_links SET last_accessed_at = NOW() WHERE id = $1', [row.id]).catch(() => {});
  await logArchiveAccess(pool, {
    documentId: row.document_id,
    folderId: row.folder_id,
    userId: null,
    action: ARCHIVE_ACTIONS.SHARE_ACCESS,
    ip,
    details: {
      shareId: row.id,
      ...(activeSubFolderId ? { subFolderId: activeSubFolderId } : {}),
    },
  });

  return payload;
}

async function incrementShareDownloadCount(pool, shareId) {
  await pool.query('UPDATE archive_share_links SET download_count = download_count + 1 WHERE id = $1', [shareId]);
}

/**
 * Validează link-ul public și returnează documentele din folderul curent (exclusiv fișierele directe,
 * fără subfoldere) eligibile pentru arhivare ZIP (fie o selecție de ID-uri, fie tot folderul curent).
 */
async function resolvePublicShareZipDocs(pool, token, { password = null, folderId = null, documentIds = [] } = {}) {
  const res = await pool.query('SELECT * FROM archive_share_links WHERE token = $1', [String(token || '')]);
  if (res.rowCount === 0 || !res.rows[0].is_active) {
    const err = new Error('Link-ul de partajare nu există sau a fost revocat.');
    err.statusCode = 404;
    err.code = 'SHARE_NOT_FOUND';
    throw err;
  }

  const row = res.rows[0];
  if (row.expires_at && new Date(row.expires_at) < new Date()) {
    const err = new Error('Acest link de partajare a expirat.');
    err.statusCode = 410;
    err.code = 'SHARE_EXPIRED';
    throw err;
  }

  if (!row.allow_download) {
    const err = new Error('Descărcarea este dezactivată pentru acest link.');
    err.statusCode = 403;
    throw err;
  }

  if (row.max_downloads !== null && row.max_downloads !== undefined && Number(row.download_count) >= Number(row.max_downloads)) {
    const err = new Error('Limita maximă de descărcări pentru acest link a fost atinsă.');
    err.statusCode = 410;
    err.code = 'SHARE_LIMIT_REACHED';
    throw err;
  }

  if (row.password_hash) {
    const provided = password ? String(password).trim() : '';
    if (!provided) {
      const err = new Error('Acest link este protejat cu parolă.');
      err.statusCode = 403;
      err.code = 'SHARE_PASSWORD_REQUIRED';
      throw err;
    }
    const validPass = await argon2.verify(row.password_hash, provided);
    if (!validPass) {
      const err = new Error('Parola introdusă este incorectă.');
      err.statusCode = 403;
      err.code = 'SHARE_PASSWORD_INVALID';
      throw err;
    }
  }

  if (!row.folder_id) {
    const err = new Error('Descărcarea grupată este disponibilă doar pentru foldere partajate.');
    err.statusCode = 400;
    throw err;
  }

  let targetFolderId = row.folder_id;
  if (folderId !== null && folderId !== undefined && folderId !== '') {
    const parsedId = parseInt(folderId, 10);
    if (isNaN(parsedId) || parsedId <= 0) {
      const err = new Error('ID folder invalid.');
      err.statusCode = 400;
      throw err;
    }
    const inSubtree = await isFolderWithinSubtree(pool, row.folder_id, parsedId);
    if (!inSubtree) {
      const err = new Error('Folderul solicitat nu face parte din resursa partajată.');
      err.statusCode = 403;
      throw err;
    }
    targetFolderId = parsedId;
  }

  const folderRes = await pool.query('SELECT id, name FROM archive_folders WHERE id = $1', [targetFolderId]);
  if (folderRes.rowCount === 0) {
    const err = new Error('Folderul partajat nu mai este disponibil.');
    err.statusCode = 404;
    throw err;
  }

  let docsRes;
  if (Array.isArray(documentIds) && documentIds.length > 0) {
    const cleanIds = [...new Set(documentIds.map((x) => parseInt(x, 10)).filter((n) => !isNaN(n) && n > 0))].slice(0, 2000);
    if (cleanIds.length === 0) {
      const err = new Error('Niciun fișier valid selectat.');
      err.statusCode = 400;
      throw err;
    }
    docsRes = await pool.query(
      `SELECT id, folder_id, drive_file_id, name, original_name, size_bytes, created_at
       FROM archive_documents
       WHERE folder_id = $1 AND id = ANY($2::int[]) AND status = 'active'
       ORDER BY created_at DESC`,
      [targetFolderId, cleanIds]
    );
  } else {
    docsRes = await pool.query(
      `SELECT id, folder_id, drive_file_id, name, original_name, size_bytes, created_at
       FROM archive_documents
       WHERE folder_id = $1 AND status = 'active'
       ORDER BY created_at DESC
       LIMIT 2000`,
      [targetFolderId]
    );
  }

  if (docsRes.rowCount === 0) {
    const err = new Error('Nu există fișiere disponibile pentru descărcare în acest folder.');
    err.statusCode = 400;
    throw err;
  }

  const publicZipMaxGb = Number(process.env.ARCHIVE_PUBLIC_ZIP_MAX_GB) || 25;
  const totalBytes = docsRes.rows.reduce((sum, d) => sum + Number(d.size_bytes || 0), 0);
  if (publicZipMaxGb > 0 && totalBytes > publicZipMaxGb * 1024 * 1024 * 1024) {
    const err = new Error(`Arhiva ZIP depășește limita de ${publicZipMaxGb} GB per descărcare publică grupată.`);
    err.statusCode = 413;
    throw err;
  }

  return {
    share: row,
    targetFolder: folderRes.rows[0],
    docs: docsRes.rows,
  };
}

/**
 * Normalizează un ID opțional de folder destinație (null = rădăcină, int > 0 = folder).
 */
function normalizeOptionalFolderId(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const parsed = parseInt(raw, 10);
  if (Number.isNaN(parsed) || parsed <= 0) {
    const err = new Error('ID folder destinație invalid.');
    err.statusCode = 400;
    throw err;
  }
  return parsed;
}

/**
 * Generează un nume unic la copiere (ex. "Raport (copie).pdf", "Raport (copie 2).pdf"),
 * păstrând numele exact dacă nu există coliziune în folderul destinație.
 */
function buildCopyName(originalName, existingLowerSet, isFolder = false) {
  const raw = String(originalName || '').trim() || (isFolder ? 'Folder' : 'Fisier');
  const set = existingLowerSet || new Set();

  if (!set.has(raw.toLowerCase())) {
    set.add(raw.toLowerCase());
    return raw;
  }

  let ext = '';
  let base = raw;
  if (!isFolder) {
    const parsedExt = path.extname(raw);
    if (parsedExt && parsedExt.length <= 16 && parsedExt !== raw) {
      ext = parsedExt;
      base = raw.slice(0, -parsedExt.length);
    }
  }

  for (let i = 1; i <= 999; i += 1) {
    const suffix = i === 1 ? ' (copie)' : ` (copie ${i})`;
    const candidate = `${base}${suffix}${ext}`;
    if (!set.has(candidate.toLowerCase())) {
      set.add(candidate.toLowerCase());
      return candidate;
    }
  }

  const fallback = `${base} (${Date.now()})${ext}`;
  set.add(fallback.toLowerCase());
  return fallback;
}

/**
 * Returnează setul de nume existente (lowercase) într-un folder pentru evitarea coliziunilor la copiere.
 */
async function getExistingSiblingNames(pool, parentFolderId, type = 'document') {
  const res =
    type === 'folder'
      ? parentFolderId === null
        ? await pool.query('SELECT name FROM archive_folders WHERE parent_id IS NULL')
        : await pool.query('SELECT name FROM archive_folders WHERE parent_id = $1', [parentFolderId])
      : parentFolderId === null
        ? await pool.query(`SELECT name FROM archive_documents WHERE folder_id IS NULL AND status = 'active'`)
        : await pool.query(`SELECT name FROM archive_documents WHERE folder_id = $1 AND status = 'active'`, [parentFolderId]);

  const set = new Set();
  for (const row of res.rows) {
    if (row.name) set.add(String(row.name).trim().toLowerCase());
  }
  return set;
}

/**
 * Returnează setul care conține folderId și toți descendenții săi direcți/indirecți (protecție cicluri).
 */
async function getDescendantFolderIds(pool, folderId) {
  const res = await pool.query(
    `WITH RECURSIVE descendants AS (
       SELECT id FROM archive_folders WHERE id = $1
       UNION ALL
       SELECT f.id FROM archive_folders f JOIN descendants d ON f.parent_id = d.id
     )
     SELECT id FROM descendants`,
    [folderId]
  );
  return new Set(res.rows.map((r) => r.id));
}

/**
 * Verifică dacă utilizatorul poate plasa (muta sau copia) un folder în folderul părinte țintă.
 */
async function canPlaceFolderInParent(pool, user, targetParentId) {
  if (user.role === 'admin') return true;
  if (targetParentId === null) {
    const rootPerms = await getEffectiveFolderPermissions(pool, user, null);
    return Boolean(rootPerms && rootPerms.canManage);
  }
  const perms = await getEffectiveFolderPermissions(pool, user, targetParentId);
  return Boolean(
    perms && (perms.canManage || perms.canEdit || (user.role === 'coordonator' && perms.canUpload))
  );
}

/**
 * Mută un folder (împreună cu întregul său subarbore) într-un alt folder părinte sau în rădăcină.
 */
async function moveFolder(pool, userOrId, folderId, targetParentId, ip = null) {
  const user = normalizeUser(userOrId);
  const normalizedTargetId = normalizeOptionalFolderId(targetParentId);
  const isAdmin = user.role === 'admin';

  const folderRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [folderId]);
  if (folderRes.rows.length === 0) {
    throw new FolderNotFoundError(folderId);
  }
  const folder = folderRes.rows[0];

  if (folder.is_system_folder && !isAdmin) {
    await logArchiveAccess(pool, {
      folderId,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.FOLDER_MOVE,
      result: 'denied',
      ip,
      details: { reason: 'system_folder', targetParentId: normalizedTargetId },
    });
    throw new ArchivePermissionDeniedError('mutarea folderelor de sistem');
  }

  if (!isAdmin) {
    const canEditSource = await checkFolderAccess(pool, user, folderId, 'edit');
    if (!canEditSource) {
      await logArchiveAccess(pool, {
        folderId,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.FOLDER_MOVE,
        result: 'denied',
        ip,
        details: { reason: 'no_source_edit_permission', targetParentId: normalizedTargetId },
      });
      throw new ArchivePermissionDeniedError('mutarea acestui folder');
    }
  }

  const currentParentId = folder.parent_id ?? null;
  if (currentParentId === normalizedTargetId) {
    return { folder, unchanged: true };
  }

  if (normalizedTargetId !== null) {
    const descendants = await getDescendantFolderIds(pool, folderId);
    if (descendants.has(normalizedTargetId)) {
      const err = new Error('Nu poți muta un folder în el însuși sau într-un subdirector al său.');
      err.statusCode = 400;
      throw err;
    }
  }

  const canPlaceTarget = await canPlaceFolderInParent(pool, user, normalizedTargetId);
  if (!canPlaceTarget) {
    await logArchiveAccess(pool, {
      folderId,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.FOLDER_MOVE,
      result: 'denied',
      ip,
      details: { reason: 'no_target_permission', targetParentId: normalizedTargetId },
    });
    throw new ArchivePermissionDeniedError('mutarea folderului în destinația aleasă');
  }

  const config = getDriveConfig();
  let targetParent = null;
  let targetDriveFolderId = config.rootFolderId;
  if (normalizedTargetId !== null) {
    const targetRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [normalizedTargetId]);
    if (targetRes.rows.length === 0) {
      throw new FolderNotFoundError(normalizedTargetId);
    }
    targetParent = targetRes.rows[0];
    targetDriveFolderId = targetParent.drive_folder_id;
  }

  if (!isAdmin && folder.category === 'financial' && targetParent?.category !== 'financial') {
    throw new ArchivePermissionDeniedError('mutarea unui folder financiar în afara secțiunii financiare');
  }

  let oldParentDriveId = config.rootFolderId;
  if (currentParentId !== null) {
    const oldParentRes = await pool.query('SELECT drive_folder_id FROM archive_folders WHERE id = $1', [currentParentId]);
    if (oldParentRes.rowCount > 0) {
      oldParentDriveId = oldParentRes.rows[0].drive_folder_id;
    }
  }

  if (oldParentDriveId && targetDriveFolderId && oldParentDriveId !== targetDriveFolderId) {
    try {
      await googleDriveService.moveFile(folder.drive_folder_id, targetDriveFolderId, oldParentDriveId);
    } catch (driveErr) {
      await logArchiveAccess(pool, {
        folderId,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.FOLDER_MOVE,
        result: 'error',
        ip,
        details: { targetParentId: normalizedTargetId, error: driveErr.message },
      });
      await logSystemError(pool, {
        source: 'drive',
        message: `[moveFolder] ${driveErr.message}`,
        error: driveErr,
        userId: user.userId,
      });
      throw driveErr;
    }
  }

  const newLogicalPath = targetParent ? `${targetParent.logical_path}/${folder.name}` : `/${folder.name}`;
  const client = await pool.connect();
  let updatedFolder;
  try {
    await client.query('BEGIN');

    const updateRes = await client.query(
      `UPDATE archive_folders
       SET parent_id = $1, logical_path = $2, updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [normalizedTargetId, newLogicalPath, folderId]
    );
    updatedFolder = updateRes.rows[0];

    await client.query(
      `WITH RECURSIVE tree AS (
         SELECT id, logical_path FROM archive_folders WHERE id = $1
         UNION ALL
         SELECT f.id, t.logical_path || '/' || f.name
         FROM archive_folders f
         JOIN tree t ON f.parent_id = t.id
       )
       UPDATE archive_folders af
       SET logical_path = tree.logical_path, updated_at = NOW()
       FROM tree
       WHERE af.id = tree.id AND af.id <> $1`,
      [folderId]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  await logArchiveAccess(pool, {
    folderId,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.FOLDER_MOVE,
    ip,
    details: {
      name: folder.name,
      oldParentId: currentParentId,
      newParentId: normalizedTargetId,
      oldPath: folder.logical_path,
      newPath: newLogicalPath,
    },
  });

  return { folder: updatedFolder, unchanged: false };
}

/**
 * Mută un document în alt folder sau în rădăcină.
 */
async function moveDocument(pool, userOrId, documentId, targetFolderId, ip = null) {
  const user = normalizeUser(userOrId);
  const normalizedTargetId = normalizeOptionalFolderId(targetFolderId);

  const docRes = await pool.query(
    `SELECT * FROM archive_documents WHERE id = $1 AND status = 'active'`,
    [documentId]
  );
  if (docRes.rows.length === 0) {
    throw new DocumentNotFoundError(documentId);
  }
  const doc = docRes.rows[0];

  const isAdmin = user.role === 'admin';
  const isOwner = doc.uploaded_by === user.userId;
  const canEdit = isAdmin || isOwner || (await checkDocumentAccess(pool, user, doc, 'edit'));
  if (!canEdit) {
    await logArchiveAccess(pool, {
      documentId: doc.id,
      folderId: doc.folder_id,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_MOVE,
      result: 'denied',
      ip,
      details: { name: doc.name, targetFolderId: normalizedTargetId },
    });
    throw new ArchivePermissionDeniedError('mutarea acestui document');
  }

  const currentFolderId = doc.folder_id ?? null;
  if (currentFolderId === normalizedTargetId) {
    const cleanDoc = { ...doc };
    if (!isAdmin) cleanDoc.drive_web_view_link = null;
    return { document: cleanDoc, unchanged: true };
  }

  const canUploadTarget = await checkFolderAccess(pool, user, normalizedTargetId, 'upload');
  if (!canUploadTarget) {
    await logArchiveAccess(pool, {
      documentId: doc.id,
      folderId: normalizedTargetId,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_MOVE,
      result: 'denied',
      ip,
      details: { reason: 'no_target_upload_permission', targetFolderId: normalizedTargetId },
    });
    throw new ArchivePermissionDeniedError('mutarea documentului în folderul destinație');
  }

  const config = getDriveConfig();
  let targetFolder = null;
  let newParentDriveId = config.rootFolderId;
  if (normalizedTargetId !== null) {
    const targetRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [normalizedTargetId]);
    if (targetRes.rows.length === 0) {
      throw new FolderNotFoundError(normalizedTargetId);
    }
    targetFolder = targetRes.rows[0];
    newParentDriveId = targetFolder.drive_folder_id;
  }

  if (!isAdmin && doc.category === 'financial' && targetFolder?.category !== 'financial') {
    throw new ArchivePermissionDeniedError('mutarea unui document financiar în afara unui folder financiar autorizat');
  }

  let oldParentDriveId = config.rootFolderId;
  if (currentFolderId !== null) {
    const oldF = await pool.query('SELECT drive_folder_id FROM archive_folders WHERE id = $1', [currentFolderId]);
    if (oldF.rowCount > 0) oldParentDriveId = oldF.rows[0].drive_folder_id;
  }

  if (oldParentDriveId && newParentDriveId && oldParentDriveId !== newParentDriveId) {
    try {
      await googleDriveService.moveFile(doc.drive_file_id, newParentDriveId, oldParentDriveId);
    } catch (driveErr) {
      await logArchiveAccess(pool, {
        documentId: doc.id,
        folderId: normalizedTargetId,
        userId: user.userId,
        action: ARCHIVE_ACTIONS.DOCUMENT_MOVE,
        result: 'error',
        ip,
        details: { targetFolderId: normalizedTargetId, error: driveErr.message },
      });
      await logSystemError(pool, {
        source: 'drive',
        message: `[moveDocument] ${driveErr.message}`,
        error: driveErr,
        userId: user.userId,
      });
      throw driveErr;
    }
  }

  const updateRes = await pool.query(
    `UPDATE archive_documents
     SET folder_id = $1, updated_at = NOW()
     WHERE id = $2
     RETURNING *`,
    [normalizedTargetId, doc.id]
  );

  await logArchiveAccess(pool, {
    documentId: doc.id,
    folderId: normalizedTargetId,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.DOCUMENT_MOVE,
    ip,
    details: {
      name: doc.name,
      oldFolderId: currentFolderId,
      newFolderId: normalizedTargetId,
    },
  });

  const updated = updateRes.rows[0];
  if (!isAdmin) updated.drive_web_view_link = null;
  return { document: updated, unchanged: false };
}

/**
 * Helper intern pentru copierea unui document deja verificat într-un folder destinație Drive + DB.
 */
async function copyVerifiedDocumentRow(pool, user, doc, targetFolderId, targetDriveFolderId, copyName, changeSummary) {
  const driveCopy = await googleDriveService.copyFile(doc.drive_file_id, {
    name: copyName,
    parentFolderId: targetDriveFolderId,
    description: doc.description || undefined,
    properties: {
      copiedFromDocumentId: String(doc.id),
      copiedByUserId: String(user.userId),
      originalName: doc.original_name || doc.name,
    },
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await ensureCapturedAtColumn(pool);
    const copiedCapturedAt = doc.captured_at || extractCapturedAt({ driveFile: driveCopy, fileName: doc.original_name || copyName });
    const sizeBytes = Number(driveCopy.size || doc.size_bytes || 0);
    const docRes = await client.query(
      `INSERT INTO archive_documents (
        drive_file_id, folder_id, name, original_name, mime_type, file_extension,
        size_bytes, checksum_sha256, category, department_id, event_id, academic_year,
        status, version, uploaded_by, drive_web_view_link, description, tags, captured_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'active', 1, $13, $14, $15, $16, $17)
      RETURNING *`,
      [
        driveCopy.id,
        targetFolderId,
        copyName,
        doc.original_name || copyName,
        driveCopy.mimeType || doc.mime_type,
        doc.file_extension || path.extname(copyName).toLowerCase(),
        sizeBytes,
        doc.checksum_sha256 || null,
        doc.category || 'general',
        doc.department_id || null,
        doc.event_id || null,
        doc.academic_year || null,
        user.userId,
        driveCopy.webViewLink || null,
        doc.description || null,
        Array.isArray(doc.tags) ? doc.tags : [],
        copiedCapturedAt,
      ]
    );

    const newDoc = docRes.rows[0];

    await client.query(
      `INSERT INTO archive_document_versions (document_id, version_number, drive_revision_id, uploaded_by, size_bytes, change_summary)
       VALUES ($1, 1, $2, $3, $4, $5)`,
      [newDoc.id, driveCopy.id, user.userId, sizeBytes, changeSummary || `Copied from document #${doc.id}`]
    );

    await client.query('COMMIT');
    if (user.role !== 'admin') newDoc.drive_web_view_link = null;
    return newDoc;
  } catch (err) {
    await client.query('ROLLBACK');
    try {
      await googleDriveService.deleteFile(driveCopy.id, true);
    } catch (cleanupErr) {
      console.error('[ArchiveService] Cleanup copied drive file failed:', cleanupErr.message);
    }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Copiază un document într-un folder destinație (sau îl duplică în același folder cu sufix "(copie)").
 */
async function copyDocument(pool, userOrId, documentId, targetFolderId, { name = null } = {}, ip = null, existingNamesCache = null) {
  const user = normalizeUser(userOrId);
  const normalizedTargetId = normalizeOptionalFolderId(targetFolderId);
  const isAdmin = user.role === 'admin';

  const docRes = await pool.query(
    `SELECT * FROM archive_documents WHERE id = $1 AND status = 'active'`,
    [documentId]
  );
  if (docRes.rows.length === 0) {
    throw new DocumentNotFoundError(documentId);
  }
  const doc = docRes.rows[0];

  const canView = await checkDocumentAccess(pool, user, doc, 'view');
  if (!canView) {
    await logArchiveAccess(pool, {
      documentId: doc.id,
      folderId: doc.folder_id,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_COPY,
      result: 'denied',
      ip,
      details: { reason: 'no_source_view_permission', targetFolderId: normalizedTargetId },
    });
    throw new ArchivePermissionDeniedError('copierea acestui document');
  }

  const canUploadTarget = await checkFolderAccess(pool, user, normalizedTargetId, 'upload');
  if (!canUploadTarget) {
    await logArchiveAccess(pool, {
      documentId: doc.id,
      folderId: normalizedTargetId,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_COPY,
      result: 'denied',
      ip,
      details: { reason: 'no_target_upload_permission', targetFolderId: normalizedTargetId },
    });
    throw new ArchivePermissionDeniedError('copierea documentului în folderul destinație');
  }

  const config = getDriveConfig();
  let targetFolder = null;
  let targetDriveFolderId = config.rootFolderId;
  if (normalizedTargetId !== null) {
    const targetRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [normalizedTargetId]);
    if (targetRes.rows.length === 0) {
      throw new FolderNotFoundError(normalizedTargetId);
    }
    targetFolder = targetRes.rows[0];
    targetDriveFolderId = targetFolder.drive_folder_id;
  }

  if (!isAdmin && doc.category === 'financial' && targetFolder?.category !== 'financial') {
    throw new ArchivePermissionDeniedError('copierea unui document financiar în afara unui folder financiar autorizat');
  }

  const existingNames = existingNamesCache || (await getExistingSiblingNames(pool, normalizedTargetId, 'document'));
  const desiredName = name && String(name).trim() ? String(name).trim() : doc.name;
  const copyName = buildCopyName(desiredName, existingNames, false);

  let newDoc;
  try {
    newDoc = await copyVerifiedDocumentRow(
      pool,
      user,
      doc,
      normalizedTargetId,
      targetDriveFolderId,
      copyName,
      `Copied from document #${doc.id}`
    );
  } catch (err) {
    await logArchiveAccess(pool, {
      documentId: doc.id,
      folderId: normalizedTargetId,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.DOCUMENT_COPY,
      result: 'error',
      ip,
      details: { targetFolderId: normalizedTargetId, error: err.message },
    });
    await logSystemError(pool, {
      source: 'drive',
      message: `[copyDocument] ${err.message}`,
      error: err,
      userId: user.userId,
    });
    throw err;
  }

  await logArchiveAccess(pool, {
    documentId: newDoc.id,
    folderId: normalizedTargetId,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.DOCUMENT_COPY,
    ip,
    details: {
      sourceDocumentId: doc.id,
      sourceFolderId: doc.folder_id,
      targetFolderId: normalizedTargetId,
      name: newDoc.name,
    },
  });

  return newDoc;
}

const MAX_FOLDER_COPY_ITEMS = 250;
const MAX_FOLDER_COPY_DEPTH = 12;

/**
 * Copiază recursiv un folder (împreună cu subfolderele și documentele accesibile din el)
 * într-un folder destinație sau în rădăcină.
 */
async function copyFolder(pool, userOrId, folderId, targetParentId, { name = null } = {}, ip = null, existingFolderNamesCache = null) {
  const user = normalizeUser(userOrId);
  const normalizedTargetId = normalizeOptionalFolderId(targetParentId);
  const isAdmin = user.role === 'admin';

  const sourceRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [folderId]);
  if (sourceRes.rows.length === 0) {
    throw new FolderNotFoundError(folderId);
  }
  const sourceFolder = sourceRes.rows[0];

  const canViewSource = await checkFolderAccess(pool, user, folderId, 'view');
  if (!canViewSource) {
    await logArchiveAccess(pool, {
      folderId,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.FOLDER_COPY,
      result: 'denied',
      ip,
      details: { reason: 'no_source_view_permission', targetParentId: normalizedTargetId },
    });
    throw new ArchivePermissionDeniedError('copierea acestui folder');
  }

  if (normalizedTargetId !== null) {
    const descendants = await getDescendantFolderIds(pool, folderId);
    if (descendants.has(normalizedTargetId)) {
      const err = new Error('Nu poți copia un folder în el însuși sau într-un subdirector al său.');
      err.statusCode = 400;
      throw err;
    }
  }

  const canPlaceTarget = await canPlaceFolderInParent(pool, user, normalizedTargetId);
  if (!canPlaceTarget) {
    await logArchiveAccess(pool, {
      folderId,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.FOLDER_COPY,
      result: 'denied',
      ip,
      details: { reason: 'no_target_permission', targetParentId: normalizedTargetId },
    });
    throw new ArchivePermissionDeniedError('copierea folderului în destinația aleasă');
  }

  const config = getDriveConfig();
  let targetParent = null;
  let targetParentDriveId = config.rootFolderId;
  if (normalizedTargetId !== null) {
    const targetRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [normalizedTargetId]);
    if (targetRes.rows.length === 0) {
      throw new FolderNotFoundError(normalizedTargetId);
    }
    targetParent = targetRes.rows[0];
    targetParentDriveId = targetParent.drive_folder_id;
  }

  if (!isAdmin && sourceFolder.category === 'financial' && targetParent?.category !== 'financial') {
    throw new ArchivePermissionDeniedError('copierea unui folder financiar în afara secțiunii financiare');
  }

  // Snapshot al întregului subarbore înainte de copiere (previne bucle sau mutații concurente)
  const subtreeRes = await pool.query(
    `WITH RECURSIVE tree AS (
       SELECT *, 0 AS depth FROM archive_folders WHERE id = $1
       UNION ALL
       SELECT f.*, t.depth + 1
       FROM archive_folders f
       JOIN tree t ON f.parent_id = t.id
       WHERE t.depth < $2
     )
     SELECT * FROM tree ORDER BY depth ASC, sort_order ASC NULLS LAST, name ASC`,
    [folderId, MAX_FOLDER_COPY_DEPTH]
  );

  const subtreeFolders = subtreeRes.rows;
  const permMap = await batchFilterViewableFolders(
    pool,
    user,
    subtreeFolders.map((f) => f.id)
  );

  // Păstrăm doar folderele accesibile al căror părinte este tot accesibil
  const viewableFolderById = new Map();
  for (const f of subtreeFolders) {
    const perms = permMap.get(f.id);
    if (!perms || !perms.canView) continue;
    if (f.id !== folderId && !viewableFolderById.has(f.parent_id)) continue;
    if (!isAdmin && f.category === 'financial' && targetParent?.category !== 'financial') continue;
    viewableFolderById.set(f.id, f);
  }

  const viewableFolderIds = Array.from(viewableFolderById.keys());
  const docsRes =
    viewableFolderIds.length > 0
      ? await pool.query(
          `SELECT * FROM archive_documents
           WHERE folder_id = ANY($1::int[]) AND status = 'active'
           ORDER BY created_at ASC`,
          [viewableFolderIds]
        )
      : { rows: [] };

  const viewableDocs = docsRes.rows.filter((d) => {
    if (!isAdmin && d.category === 'financial' && targetParent?.category !== 'financial') return false;
    return true;
  });

  const totalItems = viewableFolderIds.length + viewableDocs.length;
  if (totalItems > MAX_FOLDER_COPY_ITEMS) {
    const err = new Error(
      `Folderul conține prea multe elemente pentru copiere automată (${totalItems}; maxim ${MAX_FOLDER_COPY_ITEMS} fișiere și subfoldere per operațiune).`
    );
    err.statusCode = 400;
    throw err;
  }

  const existingSiblingFolders =
    existingFolderNamesCache || (await getExistingSiblingNames(pool, normalizedTargetId, 'folder'));
  const desiredRootName = name && String(name).trim() ? String(name).trim() : sourceFolder.name;
  const rootCopyName = buildCopyName(desiredRootName, existingSiblingFolders, true);

  // Grupăm subfolderele și documentele după folderul sursă
  const docsBySourceFolder = new Map();
  for (const d of viewableDocs) {
    if (!docsBySourceFolder.has(d.folder_id)) docsBySourceFolder.set(d.folder_id, []);
    docsBySourceFolder.get(d.folder_id).push(d);
  }

  const createdFolderBySourceId = new Map();
  let copiedFoldersCount = 0;
  let copiedDocumentsCount = 0;

  try {
    for (const srcFolder of subtreeFolders) {
      if (!viewableFolderById.has(srcFolder.id)) continue;

      const isRootCopy = srcFolder.id === folderId;
      const newParentRow = isRootCopy ? targetParent : createdFolderBySourceId.get(srcFolder.parent_id);
      const newParentId = isRootCopy ? normalizedTargetId : newParentRow.id;
      const newParentDriveId = isRootCopy ? targetParentDriveId : newParentRow.drive_folder_id;
      const newName = isRootCopy ? rootCopyName : srcFolder.name;
      const newLogicalPath = newParentRow ? `${newParentRow.logical_path}/${newName}` : `/${newName}`;

      const driveFolder = await googleDriveService.createFolder(newName, newParentDriveId);
      const insertRes = await pool.query(
        `INSERT INTO archive_folders (drive_folder_id, parent_id, name, logical_path, category, department_id, access_mode, status, is_system_folder, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false, $9)
         RETURNING *`,
        [
          driveFolder.id,
          newParentId,
          newName,
          newLogicalPath,
          srcFolder.category || (newParentRow ? newParentRow.category : 'general'),
          srcFolder.department_id || (newParentRow ? newParentRow.department_id : null),
          srcFolder.access_mode || 'verified_members',
          srcFolder.status || null,
          user.userId,
        ]
      );
      const createdFolder = insertRes.rows[0];
      createdFolderBySourceId.set(srcFolder.id, createdFolder);
      copiedFoldersCount += 1;

      // Copiem fișierele din acest folder în loturi mici de 3 pentru viteză + stabilitate Drive
      const folderDocs = docsBySourceFolder.get(srcFolder.id) || [];
      for (let i = 0; i < folderDocs.length; i += 3) {
        const batch = folderDocs.slice(i, i + 3);
        await Promise.all(
          batch.map(async (srcDoc) => {
            await copyVerifiedDocumentRow(
              pool,
              user,
              srcDoc,
              createdFolder.id,
              createdFolder.drive_folder_id,
              srcDoc.name,
              `Copied with folder "${sourceFolder.name}"`
            );
            copiedDocumentsCount += 1;
          })
        );
      }
    }
  } catch (err) {
    await logArchiveAccess(pool, {
      folderId,
      userId: user.userId,
      action: ARCHIVE_ACTIONS.FOLDER_COPY,
      result: 'error',
      ip,
      details: {
        targetParentId: normalizedTargetId,
        copiedFoldersCount,
        copiedDocumentsCount,
        error: err.message,
      },
    });
    await logSystemError(pool, {
      source: 'drive',
      message: `[copyFolder] ${err.message}`,
      error: err,
      userId: user.userId,
    });
    throw err;
  }

  const rootCreated = createdFolderBySourceId.get(folderId);
  await logArchiveAccess(pool, {
    folderId: rootCreated?.id || null,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.FOLDER_COPY,
    ip,
    details: {
      sourceFolderId: folderId,
      sourceName: sourceFolder.name,
      targetParentId: normalizedTargetId,
      newName: rootCreated?.name,
      copiedFoldersCount,
      copiedDocumentsCount,
    },
  });

  return {
    folder: rootCreated,
    copiedFoldersCount,
    copiedDocumentsCount,
  };
}

/**
 * Transferă (mută sau copiază) un lot de foldere și/sau documente într-un folder destinație (sau rădăcină).
 */
async function batchTransferItems(
  pool,
  userOrId,
  { mode = 'move', folderIds = [], documentIds = [], targetFolderId = null } = {},
  ip = null
) {
  const user = normalizeUser(userOrId);
  if (mode !== 'move' && mode !== 'copy') {
    const err = new Error('Modul de transfer trebuie să fie "move" sau "copy".');
    err.statusCode = 400;
    throw err;
  }

  const normalizedTargetId = normalizeOptionalFolderId(targetFolderId);
  const cleanFolderIds = [
    ...new Set((Array.isArray(folderIds) ? folderIds : []).map((x) => parseInt(x, 10)).filter((n) => !Number.isNaN(n) && n > 0)),
  ];
  const cleanDocIds = [
    ...new Set((Array.isArray(documentIds) ? documentIds : []).map((x) => parseInt(x, 10)).filter((n) => !Number.isNaN(n) && n > 0)),
  ];

  const totalRequested = cleanFolderIds.length + cleanDocIds.length;
  if (totalRequested === 0) {
    const err = new Error('Selectează cel puțin un fișier sau un folder.');
    err.statusCode = 400;
    throw err;
  }
  if (totalRequested > 100) {
    const err = new Error('Poți transfera cel mult 100 de elemente per operațiune.');
    err.statusCode = 400;
    throw err;
  }

  const succeededFolders = [];
  const succeededDocs = [];
  const failed = [];
  let skippedCount = 0;

  // Pentru copiere în lot, preîncărcăm seturile de nume existente ca să evităm coliziunile între elemente din același lot
  const existingFolderNames =
    mode === 'copy' && cleanFolderIds.length > 0
      ? await getExistingSiblingNames(pool, normalizedTargetId, 'folder')
      : null;
  const existingDocNames =
    mode === 'copy' && cleanDocIds.length > 0
      ? await getExistingSiblingNames(pool, normalizedTargetId, 'document')
      : null;

  for (const fId of cleanFolderIds) {
    try {
      if (mode === 'move') {
        const res = await moveFolder(pool, user, fId, normalizedTargetId, ip);
        if (res.unchanged) skippedCount += 1;
        else succeededFolders.push(res.folder);
      } else {
        const res = await copyFolder(pool, user, fId, normalizedTargetId, {}, ip, existingFolderNames);
        succeededFolders.push(res.folder);
      }
    } catch (err) {
      failed.push({ type: 'folder', id: fId, error: err.message || 'Eroare la transferul folderului.' });
    }
  }

  for (let i = 0; i < cleanDocIds.length; i += 3) {
    const batch = cleanDocIds.slice(i, i + 3);
    await Promise.all(
      batch.map(async (dId) => {
        try {
          if (mode === 'move') {
            const res = await moveDocument(pool, user, dId, normalizedTargetId, ip);
            if (res.unchanged) skippedCount += 1;
            else succeededDocs.push(res.document);
          } else {
            const createdDoc = await copyDocument(pool, user, dId, normalizedTargetId, {}, ip, existingDocNames);
            succeededDocs.push(createdDoc);
          }
        } catch (err) {
          failed.push({ type: 'document', id: dId, error: err.message || 'Eroare la transferul documentului.' });
        }
      })
    );
  }

  return {
    mode,
    targetFolderId: normalizedTargetId,
    succeededCount: succeededFolders.length + succeededDocs.length,
    failedCount: failed.length,
    skippedCount,
    folders: succeededFolders,
    documents: succeededDocs,
    failed,
  };
}

// =========================================================================
// DROPZONE — UPLOAD EXTERN FĂRĂ CONT (File Requests)
// =========================================================================

let dropzonesTableEnsured = false;

async function ensureDropzonesTable(pool) {
  if (dropzonesTableEnsured) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS archive_dropzones (
      id               SERIAL PRIMARY KEY,
      token            VARCHAR(64) UNIQUE NOT NULL,
      folder_id        INTEGER NOT NULL REFERENCES archive_folders(id) ON DELETE CASCADE,
      created_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
      title            VARCHAR(160) NOT NULL,
      description      TEXT,
      password_hash    TEXT,
      expires_at       TIMESTAMPTZ,
      max_files        INTEGER,
      max_file_size_mb INTEGER NOT NULL DEFAULT 150,
      require_name     BOOLEAN NOT NULL DEFAULT TRUE,
      uploads_count    INTEGER NOT NULL DEFAULT 0,
      total_bytes      BIGINT NOT NULL DEFAULT 0,
      is_active        BOOLEAN NOT NULL DEFAULT TRUE,
      last_upload_at   TIMESTAMPTZ,
      created_at       TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_archive_dropzones_token ON archive_dropzones(token);
    CREATE INDEX IF NOT EXISTS idx_archive_dropzones_folder ON archive_dropzones(folder_id);
  `);
  dropzonesTableEnsured = true;
}

function formatDropzoneRow(row) {
  const maxFiles = row.max_files !== null && row.max_files !== undefined ? Number(row.max_files) : null;
  const uploadsCount = Number(row.uploads_count || 0);
  return {
    id: row.id,
    token: row.token,
    folderId: row.folder_id,
    folderName: row.folder_name || null,
    title: row.title,
    description: row.description || null,
    hasPassword: Boolean(row.password_hash),
    expiresAt: row.expires_at || null,
    maxFiles,
    maxFileSizeMb: Number(row.max_file_size_mb || 150),
    requireName: row.require_name !== false,
    uploadsCount,
    remainingFiles: maxFiles !== null ? Math.max(0, maxFiles - uploadsCount) : null,
    totalBytes: Number(row.total_bytes || 0),
    isActive: row.is_active !== false,
    lastUploadAt: row.last_upload_at || null,
    createdAt: row.created_at,
  };
}

/**
 * Creează un link Dropzone (upload extern fără cont) asociat unui folder.
 */
async function createDropzone(
  pool,
  userOrId,
  {
    folderId,
    title = '',
    description = null,
    expiresInDays = 7,
    maxFiles = null,
    maxFileSizeMb = 150,
    password = null,
    requireName = true,
  } = {},
  ip = null
) {
  await ensureDropzonesTable(pool);
  const user = normalizeUser(userOrId);
  const parsedFolderId = parseInt(folderId, 10);
  if (Number.isNaN(parsedFolderId) || parsedFolderId <= 0) {
    const err = new Error('folderId este obligatoriu pentru crearea unui Dropzone.');
    err.statusCode = 400;
    throw err;
  }

  const folderRes = await pool.query('SELECT * FROM archive_folders WHERE id = $1', [parsedFolderId]);
  if (folderRes.rowCount === 0) {
    throw new FolderNotFoundError(parsedFolderId);
  }
  const folder = folderRes.rows[0];

  if (folder.category === 'financial' && user.role !== 'admin') {
    throw new ArchivePermissionDeniedError('crearea unui Dropzone pe un folder financiar');
  }

  if (user.role !== 'admin') {
    const canEdit = await checkFolderAccess(pool, user, parsedFolderId, 'edit');
    if (!canEdit) {
      throw new ArchivePermissionDeniedError('crearea unui Dropzone pentru acest folder');
    }
  }

  const cleanTitle = String(title || '').trim() || `Upload în ${folder.name}`;
  const cleanDescription = description && String(description).trim() ? String(description).trim().slice(0, 1000) : null;

  let expiresAt = null;
  if (expiresInDays !== null && expiresInDays !== undefined && expiresInDays !== '' && Number(expiresInDays) > 0) {
    const days = Math.min(Number(expiresInDays), 365);
    expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  let parsedMaxFiles = null;
  if (maxFiles !== null && maxFiles !== undefined && maxFiles !== '') {
    const n = parseInt(maxFiles, 10);
    if (!Number.isNaN(n) && n > 0) {
      parsedMaxFiles = Math.min(n, 5000);
    }
  }

  const limits = await getUserUploadLimits(pool, user);
  const allowedMaxMb = limits.canUploadLarge ? 2048 : 150;
  let parsedMaxSizeMb = parseInt(maxFileSizeMb, 10);
  if (Number.isNaN(parsedMaxSizeMb) || parsedMaxSizeMb <= 0) {
    parsedMaxSizeMb = 150;
  }
  parsedMaxSizeMb = Math.min(Math.max(parsedMaxSizeMb, 5), allowedMaxMb);

  let passwordHash = null;
  if (password && String(password).trim()) {
    passwordHash = await argon2.hash(String(password).trim());
  }

  const token = crypto.randomBytes(24).toString('base64url');
  const insertRes = await pool.query(
    `INSERT INTO archive_dropzones (
       token, folder_id, created_by, title, description, password_hash,
       expires_at, max_files, max_file_size_mb, require_name
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      token,
      parsedFolderId,
      user.userId,
      cleanTitle.slice(0, 160),
      cleanDescription,
      passwordHash,
      expiresAt,
      parsedMaxFiles,
      parsedMaxSizeMb,
      requireName !== false,
    ]
  );

  const row = { ...insertRes.rows[0], folder_name: folder.name };
  await logArchiveAccess(pool, {
    folderId: parsedFolderId,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.DROPZONE_CREATE,
    ip,
    details: {
      dropzoneId: row.id,
      title: row.title,
      hasPassword: Boolean(passwordHash),
      expiresAt,
      maxFiles: parsedMaxFiles,
      maxFileSizeMb: parsedMaxSizeMb,
    },
  });

  return formatDropzoneRow(row);
}

/**
 * Listează link-urile Dropzone active pentru un folder.
 */
async function listDropzones(pool, userOrId, { folderId } = {}) {
  await ensureDropzonesTable(pool);
  const user = normalizeUser(userOrId);
  const parsedFolderId = parseInt(folderId, 10);
  if (Number.isNaN(parsedFolderId) || parsedFolderId <= 0) {
    const err = new Error('folderId este obligatoriu.');
    err.statusCode = 400;
    throw err;
  }

  if (user.role !== 'admin') {
    const canEdit = await checkFolderAccess(pool, user, parsedFolderId, 'edit');
    if (!canEdit) {
      throw new ArchivePermissionDeniedError('vizualizarea link-urilor Dropzone pentru acest folder');
    }
  }

  const res = await pool.query(
    `SELECT d.*, f.name AS folder_name
     FROM archive_dropzones d
     JOIN archive_folders f ON f.id = d.folder_id
     WHERE d.folder_id = $1 AND d.is_active = TRUE
     ORDER BY d.created_at DESC`,
    [parsedFolderId]
  );

  return res.rows.map(formatDropzoneRow);
}

/**
 * Revocă un link Dropzone.
 */
async function revokeDropzone(pool, userOrId, dropzoneId, ip = null) {
  await ensureDropzonesTable(pool);
  const user = normalizeUser(userOrId);
  const parsedId = parseInt(dropzoneId, 10);
  if (Number.isNaN(parsedId) || parsedId <= 0) {
    const err = new Error('ID Dropzone invalid.');
    err.statusCode = 400;
    throw err;
  }

  const res = await pool.query('SELECT * FROM archive_dropzones WHERE id = $1', [parsedId]);
  if (res.rowCount === 0) {
    const err = new Error('Link-ul Dropzone nu a fost găsit.');
    err.statusCode = 404;
    throw err;
  }
  const row = res.rows[0];

  if (user.role !== 'admin' && row.created_by !== user.userId) {
    const canManage = await checkFolderAccess(pool, user, row.folder_id, 'manage');
    if (!canManage) {
      throw new ArchivePermissionDeniedError('revocarea acestui link Dropzone');
    }
  }

  await pool.query('UPDATE archive_dropzones SET is_active = FALSE WHERE id = $1', [parsedId]);

  await logArchiveAccess(pool, {
    folderId: row.folder_id,
    userId: user.userId,
    action: ARCHIVE_ACTIONS.DROPZONE_REVOKE,
    ip,
    details: { dropzoneId: parsedId, title: row.title },
  });

  return { message: 'Link-ul Dropzone a fost revocat.' };
}

/**
 * Verifică validitatea unui link Dropzone (activ, neexpirat, în limita de fișiere, parolă).
 */
async function verifyDropzoneAccess(pool, token, { password = null, sessionVerified = false } = {}) {
  await ensureDropzonesTable(pool);
  const res = await pool.query(
    `SELECT d.*, f.name AS folder_name, f.drive_folder_id, f.category AS folder_category, f.department_id AS folder_department_id
     FROM archive_dropzones d
     JOIN archive_folders f ON f.id = d.folder_id
     WHERE d.token = $1`,
    [String(token || '')]
  );

  if (res.rowCount === 0 || !res.rows[0].is_active) {
    const err = new Error('Link-ul de încărcare (Dropzone) nu există sau a fost dezactivat.');
    err.statusCode = 404;
    err.code = 'DROPZONE_NOT_FOUND';
    throw err;
  }

  const row = res.rows[0];
  if (row.expires_at && new Date(row.expires_at) < new Date()) {
    const err = new Error('Acest link de încărcare a expirat.');
    err.statusCode = 410;
    err.code = 'DROPZONE_EXPIRED';
    throw err;
  }

  if (row.max_files !== null && row.max_files !== undefined && Number(row.uploads_count) >= Number(row.max_files)) {
    const err = new Error('Limita maximă de fișiere pentru acest Dropzone a fost atinsă.');
    err.statusCode = 410;
    err.code = 'DROPZONE_LIMIT_REACHED';
    throw err;
  }

  if (row.password_hash && !sessionVerified) {
    const provided = password ? String(password).trim() : '';
    if (!provided) {
      const err = new Error('Acest Dropzone este protejat cu parolă.');
      err.statusCode = 403;
      err.code = 'DROPZONE_PASSWORD_REQUIRED';
      throw err;
    }
    const validPass = await argon2.verify(row.password_hash, provided);
    if (!validPass) {
      const err = new Error('Parola introdusă este incorectă.');
      err.statusCode = 403;
      err.code = 'DROPZONE_PASSWORD_INVALID';
      throw err;
    }
  }

  return row;
}

/**
 * Rezolvă metadata publică (write-only, fără a expune fișierele existente) pentru pagina /drop/:token.
 */
async function resolvePublicDropzone(pool, token, password = null) {
  const row = await verifyDropzoneAccess(pool, token, { password, sessionVerified: false });
  return {
    dropzone: {
      id: row.id,
      token: row.token,
      title: row.title,
      description: row.description || null,
      folderName: row.folder_name,
      expiresAt: row.expires_at || null,
      maxFiles: row.max_files !== null && row.max_files !== undefined ? Number(row.max_files) : null,
      uploadsCount: Number(row.uploads_count || 0),
      remainingFiles:
        row.max_files !== null && row.max_files !== undefined
          ? Math.max(0, Number(row.max_files) - Number(row.uploads_count || 0))
          : null,
      maxFileSizeMb: Number(row.max_file_size_mb || 150),
      requireName: row.require_name !== false,
    },
  };
}

function buildDropzoneUploadMeta(row, uploaderName, note) {
  const cleanName = uploaderName ? String(uploaderName).trim().slice(0, 120) : '';
  const cleanNote = note ? String(note).trim().slice(0, 500) : '';
  if (row.require_name !== false && !cleanName) {
    const err = new Error('Te rugăm să introduci numele tău înainte de a încărca fișiere.');
    err.statusCode = 400;
    throw err;
  }
  const descParts = [];
  if (cleanName) descParts.push(`[Dropzone: ${cleanName}]`);
  else descParts.push('[Dropzone extern]');
  if (cleanNote) descParts.push(cleanNote);

  return {
    cleanName: cleanName || 'Extern',
    cleanNote: cleanNote || null,
    description: descParts.join(' '),
    tags: ['dropzone'],
    metadata: {
      uploaded_via: 'dropzone',
      dropzone_id: row.id,
      dropzone_title: row.title,
      external_uploader_name: cleanName || 'Extern',
      external_uploader_note: cleanNote || null,
    },
  };
}

/**
 * Pasul 1 Direct Upload pentru Dropzone public (pentru fișiere mari / RAW / video).
 */
async function initPublicDropzoneDirectUpload(
  pool,
  token,
  { password = null, sessionVerified = false, fileName, mimeType, size, uploaderName = '', note = '', origin = undefined } = {},
  ip = null
) {
  const row = await verifyDropzoneAccess(pool, token, { password, sessionVerified });
  const uploadMeta = buildDropzoneUploadMeta(row, uploaderName, note);

  const maxUploadMb = Number(row.max_file_size_mb || 150);
  validateUploadMetadata({
    fileName,
    mimeType,
    size,
    maxUploadMb,
  });

  const docName = sanitizeFileName(fileName);
  try {
    const session = await googleDriveService.createResumableUploadSession({
      name: docName,
      mimeType: mimeType || 'application/octet-stream',
      size: Number(size),
      parentFolderId: row.drive_folder_id,
      description: uploadMeta.description,
      properties: {
        dropzoneId: String(row.id),
        originalName: String(fileName).slice(0, 120),
        uploaderName: uploadMeta.cleanName.slice(0, 100),
        directUpload: 'true',
      },
      origin,
    });

    return {
      uploadUrl: session.uploadUrl,
      chunkSizeBytes: 16 * 1024 * 1024,
      maxBytes: maxUploadMb * 1024 * 1024,
    };
  } catch (driveErr) {
    await logArchiveAccess(pool, {
      folderId: row.folder_id,
      userId: null,
      action: ARCHIVE_ACTIONS.DROPZONE_UPLOAD,
      result: 'error',
      ip,
      details: { dropzoneId: row.id, fileName: docName, directUpload: true, error: driveErr.message },
    });
    await logSystemError(pool, {
      source: 'drive',
      message: `[initPublicDropzoneDirectUpload] ${driveErr.message}`,
      error: driveErr,
    });
    throw driveErr;
  }
}

/**
 * Pasul 2 Direct Upload pentru Dropzone public: verifică fișierul în Drive și îl indexează în DB.
 */
async function finalizePublicDropzoneDirectUpload(
  pool,
  token,
  { password = null, sessionVerified = false, driveFileId, originalName = '', uploaderName = '', note = '' } = {},
  ip = null
) {
  const row = await verifyDropzoneAccess(pool, token, { password, sessionVerified });
  const uploadMeta = buildDropzoneUploadMeta(row, uploaderName, note);

  if (!driveFileId || typeof driveFileId !== 'string') {
    const err = new Error('driveFileId este obligatoriu.');
    err.statusCode = 400;
    throw err;
  }

  const maxUploadMb = Number(row.max_file_size_mb || 150);
  const maxBytes = maxUploadMb * 1024 * 1024;
  const driveFile = await googleDriveService.getFileMetadata(driveFileId);
  if (!driveFile || driveFile.trashed) {
    throw new DocumentNotFoundError(driveFileId);
  }

  if (driveFile.properties?.dropzoneId !== String(row.id)) {
    throw new ArchivePermissionDeniedError('înregistrarea acestui fișier în Dropzone');
  }
  if (row.drive_folder_id && Array.isArray(driveFile.parents) && !driveFile.parents.includes(row.drive_folder_id)) {
    throw new ArchivePermissionDeniedError('înregistrarea fișierului în folderul Dropzone');
  }

  const realSize = Number(driveFile.size || 0);
  if (realSize > maxBytes) {
    await googleDriveService.deleteFile(driveFile.id, true).catch(() => {});
    throw new FileSizeExceededError(realSize, maxUploadMb);
  }

  const resolvedOriginal = originalName || driveFile.properties?.originalName || driveFile.name || 'fisier';
  validateUploadMetadata({
    fileName: resolvedOriginal,
    mimeType: driveFile.mimeType,
    size: Math.max(realSize, 1),
    maxUploadMb,
  });

  const docName = sanitizeFileName(resolvedOriginal);
  const ext = path.extname(resolvedOriginal).toLowerCase();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await ensureCapturedAtColumn(pool);
    const dzDirectCapturedAt = extractCapturedAt({ driveFile, fileName: resolvedOriginal });
    const docRes = await client.query(
      `INSERT INTO archive_documents (
         drive_file_id, folder_id, name, original_name, mime_type, file_extension,
         size_bytes, checksum_sha256, category, department_id, status, version,
         uploaded_by, drive_web_view_link, description, tags, metadata, captured_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'active', 1, $11, $12, $13, $14, $15, $16)
       RETURNING id, name, size_bytes, created_at, captured_at`,
      [
        driveFile.id,
        row.folder_id,
        docName,
        resolvedOriginal,
        driveFile.mimeType || 'application/octet-stream',
        ext,
        realSize,
        driveFile.md5Checksum || null,
        row.folder_category || 'general',
        row.folder_department_id || null,
        row.created_by || null,
        driveFile.webViewLink || null,
        uploadMeta.description,
        uploadMeta.tags,
        JSON.stringify(uploadMeta.metadata),
        dzDirectCapturedAt,
      ]
    );
    const newDoc = docRes.rows[0];

    await client.query(
      `INSERT INTO archive_document_versions (document_id, version_number, drive_revision_id, uploaded_by, size_bytes, change_summary)
       VALUES ($1, 1, $2, $3, $4, $5)`,
      [newDoc.id, driveFile.id, row.created_by || null, realSize, `Dropzone upload by ${uploadMeta.cleanName}`]
    );

    await client.query(
      `UPDATE archive_dropzones
       SET uploads_count = uploads_count + 1,
           total_bytes = total_bytes + $1,
           last_upload_at = NOW()
       WHERE id = $2`,
      [realSize, row.id]
    );

    await client.query('COMMIT');

    await logArchiveAccess(pool, {
      documentId: newDoc.id,
      folderId: row.folder_id,
      userId: null,
      action: ARCHIVE_ACTIONS.DROPZONE_UPLOAD,
      ip,
      details: {
        dropzoneId: row.id,
        dropzoneTitle: row.title,
        uploaderName: uploadMeta.cleanName,
        name: newDoc.name,
        size: realSize,
        directUpload: true,
      },
    });

    return newDoc;
  } catch (err) {
    await client.query('ROLLBACK');
    await googleDriveService.deleteFile(driveFile.id, true).catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Upload clasic multipart pentru Dropzone public (fișiere <= 20 MB sau fallback).
 */
async function uploadPublicDropzoneFile(
  pool,
  token,
  file,
  { password = null, sessionVerified = false, uploaderName = '', note = '' } = {},
  ip = null
) {
  const row = await verifyDropzoneAccess(pool, token, { password, sessionVerified });
  const uploadMeta = buildDropzoneUploadMeta(row, uploaderName, note);

  if (!file) {
    const err = new Error('Niciun fișier nu a fost transmis.');
    err.statusCode = 400;
    throw err;
  }

  const maxUploadMb = Number(row.max_file_size_mb || 150);
  validateUploadMetadata({
    fileName: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
    maxUploadMb,
  });

  const docName = sanitizeFileName(file.originalname);
  const ext = path.extname(file.originalname).toLowerCase();
  const checksumSha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

  let driveFile;
  try {
    driveFile = await googleDriveService.uploadFile({
      name: docName,
      mimeType: file.mimetype,
      body: file.buffer,
      size: file.size,
      parentFolderId: row.drive_folder_id,
      description: uploadMeta.description,
      properties: {
        dropzoneId: String(row.id),
        originalName: String(file.originalname).slice(0, 120),
        uploaderName: uploadMeta.cleanName.slice(0, 100),
      },
    });
  } catch (driveErr) {
    await logArchiveAccess(pool, {
      folderId: row.folder_id,
      userId: null,
      action: ARCHIVE_ACTIONS.DROPZONE_UPLOAD,
      result: 'error',
      ip,
      details: { dropzoneId: row.id, fileName: docName, error: driveErr.message },
    });
    await logSystemError(pool, {
      source: 'drive',
      message: `[uploadPublicDropzoneFile] ${driveErr.message}`,
      error: driveErr,
    });
    throw driveErr;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await ensureCapturedAtColumn(pool);
    const dzCapturedAt = extractCapturedAt({ driveFile, fileName: file.originalname });
    const docRes = await client.query(
      `INSERT INTO archive_documents (
         drive_file_id, folder_id, name, original_name, mime_type, file_extension,
         size_bytes, checksum_sha256, category, department_id, status, version,
         uploaded_by, drive_web_view_link, description, tags, metadata, captured_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'active', 1, $11, $12, $13, $14, $15, $16)
       RETURNING id, name, size_bytes, created_at, captured_at`,
      [
        driveFile.id,
        row.folder_id,
        docName,
        file.originalname,
        file.mimetype || 'application/octet-stream',
        ext,
        file.size,
        checksumSha256,
        row.folder_category || 'general',
        row.folder_department_id || null,
        row.created_by || null,
        driveFile.webViewLink || null,
        uploadMeta.description,
        uploadMeta.tags,
        JSON.stringify(uploadMeta.metadata),
        dzCapturedAt,
      ]
    );
    const newDoc = docRes.rows[0];

    await client.query(
      `INSERT INTO archive_document_versions (document_id, version_number, drive_revision_id, uploaded_by, size_bytes, change_summary)
       VALUES ($1, 1, $2, $3, $4, $5)`,
      [newDoc.id, driveFile.id, row.created_by || null, file.size, `Dropzone upload by ${uploadMeta.cleanName}`]
    );

    await client.query(
      `UPDATE archive_dropzones
       SET uploads_count = uploads_count + 1,
           total_bytes = total_bytes + $1,
           last_upload_at = NOW()
       WHERE id = $2`,
      [file.size, row.id]
    );

    await client.query('COMMIT');

    await logArchiveAccess(pool, {
      documentId: newDoc.id,
      folderId: row.folder_id,
      userId: null,
      action: ARCHIVE_ACTIONS.DROPZONE_UPLOAD,
      ip,
      details: {
        dropzoneId: row.id,
        dropzoneTitle: row.title,
        uploaderName: uploadMeta.cleanName,
        name: newDoc.name,
        size: file.size,
      },
    });

    return newDoc;
  } catch (err) {
    await client.query('ROLLBACK');
    await googleDriveService.deleteFile(driveFile.id, true).catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  logArchiveAccess,
  buildCopyName,
  parseExifTime,
  parseFilenameCaptureTime,
  extractCapturedAt,
  syncFolderCapturedDates,
  syncPublicShareCapturedDates,
  initDefaultFolderStructure,
  getFolders,
  getAllAccessibleFolders,
  getRootContents,
  getFolderContents,
  createSubfolder,
  updateFolder,
  updateFolderStatus,
  moveFolder,
  copyFolder,
  reorderFolders,
  deleteFolder,
  getUserUploadLimits,
  initDirectUpload,
  finalizeDirectUpload,
  uploadDocument,
  getAccessibleDocument,
  getAccessibleDocumentsBatch,
  checkDuplicateDocuments,
  ensureFolderRelativePath,
  createShareLink,
  listShareLinks,
  revokeShareLink,
  resolvePublicShare,
  resolvePublicShareZipDocs,
  isFolderWithinSubtree,
  incrementShareDownloadCount,
  createDropzone,
  listDropzones,
  revokeDropzone,
  resolvePublicDropzone,
  initPublicDropzoneDirectUpload,
  finalizePublicDropzoneDirectUpload,
  uploadPublicDropzoneFile,
  downloadDocument,
  previewDocument,
  updateDocument,
  moveDocument,
  copyDocument,
  batchTransferItems,
  getDocumentVersions,
  uploadDocumentVersion,
  deleteDocument,
  getTrashDocuments,
  restoreDocument,
  permanentDeleteDocument,
  emptyTrash,
  getFolderPermissions,
  grantFolderPermission,
  revokeFolderPermission,
  getAccessLogs,
  searchDocuments,
  getArchiveStats,
};
