// src/features/Archive/archive.permissions.js
const { ARCHIVE_PERMISSIONS, FOLDER_PERMISSION_LEVELS } = require('./archive.constants');

const ACCESS_MODE_RANK = {
  verified_members: 1,
  managers_only: 2,
  restricted: 3,
};

function normalizeUserArg(userOrId, roleIfLegacy) {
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
 * Verifică dacă utilizatorul are cont verificat (Admin și Coordonator sunt considerați verificați).
 */
function isUserVerified(user) {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'coordonator') return true;
  return (user.studentVerificationStatus || user.student_verification_status) === 'verified';
}

/**
 * Returnează Set-ul cu permisiunile globale din `user_permissions` pentru modulul Arhivă.
 */
async function getUserGlobalArchivePermissions(pool, userId) {
  if (!userId) return new Set();
  const res = await pool.query(
    `SELECT permission_key FROM user_permissions
     WHERE user_id = $1 AND permission_key LIKE 'CAN_%_ARCHIVE'`,
    [userId]
  );
  return new Set(res.rows.map((r) => r.permission_key));
}

/**
 * Verifică dacă un utilizator are o permisiune globală în user_permissions.
 */
async function checkGlobalPermission(pool, userId, role, permissionKey) {
  if (role === 'admin') return true;
  const res = await pool.query(
    'SELECT 1 FROM user_permissions WHERE user_id = $1 AND permission_key = $2',
    [userId, permissionKey]
  );
  return res.rowCount > 0;
}

function strictestMode(modeA, modeB) {
  const rankA = ACCESS_MODE_RANK[modeA] || 1;
  const rankB = ACCESS_MODE_RANK[modeB] || 1;
  return rankA >= rankB ? (modeA || 'verified_members') : (modeB || 'verified_members');
}

function maxPermissionLevel(levelA, levelB) {
  const rankA = FOLDER_PERMISSION_LEVELS[levelA] || 0;
  const rankB = FOLDER_PERMISSION_LEVELS[levelB] || 0;
  if (rankA === 0 && rankB === 0) return null;
  const normalizedA = levelA === 'delete' ? 'edit' : levelA;
  const normalizedB = levelB === 'delete' ? 'edit' : levelB;
  return rankA >= rankB ? normalizedA : normalizedB;
}

/**
 * Calculează permisiunile efective plecând de la access_mode, permisiunile globale,
 * verificarea de student și nivelul explicit (direct sau moștenit).
 */
function computeEffectivePermissions(user, globalPerms, { effectiveAccessMode, highestExplicitLevel, requiredPermissions = [] }) {
  const verified = isUserVerified(user);
  const isAdmin = user.role === 'admin' || globalPerms.has(ARCHIVE_PERMISSIONS.CAN_MANAGE_ARCHIVE);

  if (isAdmin) {
    return {
      canView: true,
      canUpload: true,
      canEdit: true,
      canDelete: true,
      canManage: true,
      effectiveAccessMode: effectiveAccessMode || 'verified_members',
      explicitLevel: highestExplicitLevel || 'manage',
      isVerified: true,
    };
  }

  const explicitRank = FOLDER_PERMISSION_LEVELS[highestExplicitLevel] || 0;

  // Dacă vreun strămoș are o permisiune globală obligatorie moștenită (legacy required_permission)
  // și utilizatorul nu o are, accesul necesită permisiune explicită >= 1 pentru override.
  for (const reqPerm of requiredPermissions) {
    if (reqPerm && !globalPerms.has(reqPerm) && explicitRank === 0) {
      return {
        canView: false,
        canUpload: false,
        canEdit: false,
        canDelete: false,
        canManage: false,
        effectiveAccessMode: effectiveAccessMode || 'verified_members',
        explicitLevel: null,
        isVerified: verified,
      };
    }
  }

  const mode = effectiveAccessMode || 'verified_members';
  const isCoord = user.role === 'coordonator';

  if (mode === 'restricted') {
    return {
      canView: explicitRank >= 1,
      canUpload: explicitRank >= 2,
      canEdit: explicitRank >= 3,
      canDelete: explicitRank >= 3,
      canManage: explicitRank >= 4,
      effectiveAccessMode: 'restricted',
      explicitLevel: highestExplicitLevel || null,
      isVerified: verified,
    };
  }

  if (mode === 'managers_only') {
    return {
      canView: isCoord || explicitRank >= 1,
      canUpload: isCoord || explicitRank >= 2,
      canEdit: isCoord || explicitRank >= 3,
      canDelete: (isCoord && globalPerms.has(ARCHIVE_PERMISSIONS.CAN_DELETE_ARCHIVE)) || explicitRank >= 3,
      canManage: isCoord || explicitRank >= 4,
      effectiveAccessMode: 'managers_only',
      explicitLevel: highestExplicitLevel || null,
      isVerified: verified,
    };
  }

  // 'verified_members'
  return {
    canView: verified || globalPerms.has(ARCHIVE_PERMISSIONS.CAN_VIEW_ARCHIVE) || explicitRank >= 1,
    canUpload: isCoord || (verified && globalPerms.has(ARCHIVE_PERMISSIONS.CAN_UPLOAD_ARCHIVE)) || explicitRank >= 2,
    canEdit: isCoord || explicitRank >= 3,
    canDelete: (verified && globalPerms.has(ARCHIVE_PERMISSIONS.CAN_DELETE_ARCHIVE)) || explicitRank >= 3,
    canManage: isCoord || explicitRank >= 4,
    effectiveAccessMode: 'verified_members',
    explicitLevel: highestExplicitLevel || null,
    isVerified: verified,
  };
}

/**
 * Returnează informațiile de ierarhie și permisiune explicită pentru un singur folder.
 */
async function getFolderAncestryInfo(pool, folderId, userId) {
  const res = await pool.query(
    `WITH RECURSIVE ancestors AS (
       SELECT id, parent_id, name, category, COALESCE(access_mode, 'verified_members') AS access_mode,
              required_permission, 0 AS depth
       FROM archive_folders
       WHERE id = $1
       UNION ALL
       SELECT p.id, p.parent_id, p.name, p.category, COALESCE(p.access_mode, 'verified_members') AS access_mode,
              p.required_permission, a.depth + 1
       FROM archive_folders p
       JOIN ancestors a ON a.parent_id = p.id
       WHERE a.depth < 25
     )
     SELECT a.id, a.parent_id, a.name, a.category, a.access_mode, a.required_permission, a.depth,
            afp.permission AS explicit_permission
     FROM ancestors a
     LEFT JOIN archive_folder_permissions afp
       ON afp.folder_id = a.id AND afp.user_id = $2
     ORDER BY a.depth ASC`,
    [folderId, userId]
  );

  if (res.rowCount === 0) return null;

  let effectiveAccessMode = 'verified_members';
  let directLevel = null;
  let inheritedLevel = null;
  let inheritedFromFolderId = null;
  let inheritedFromFolderName = null;
  const requiredPermissions = [];

  for (const row of res.rows) {
    const rowMode = row.category === 'financial' && row.access_mode === 'verified_members'
      ? 'restricted'
      : row.access_mode;
    effectiveAccessMode = strictestMode(effectiveAccessMode, rowMode);

    if (row.required_permission) {
      requiredPermissions.push(row.required_permission);
    }

    if (row.explicit_permission) {
      if (row.depth === 0) {
        directLevel = maxPermissionLevel(directLevel, row.explicit_permission);
      } else {
        const nextInherited = maxPermissionLevel(inheritedLevel, row.explicit_permission);
        if (nextInherited !== inheritedLevel) {
          inheritedLevel = nextInherited;
          inheritedFromFolderId = row.id;
          inheritedFromFolderName = row.name;
        }
      }
    }
  }

  return {
    effectiveAccessMode,
    directLevel,
    inheritedLevel,
    inheritedFromFolderId,
    inheritedFromFolderName,
    highestExplicitLevel: maxPermissionLevel(directLevel, inheritedLevel),
    requiredPermissions,
  };
}

/**
 * Calculează toate permisiunile efective pentru un utilizator pe un folder (sau rădăcina null).
 */
async function getEffectiveFolderPermissions(pool, userOrId, folderId, cachedGlobalPerms = null, roleIfLegacy = null) {
  const user = normalizeUserArg(userOrId, roleIfLegacy);
  const globalPerms = cachedGlobalPerms || await getUserGlobalArchivePermissions(pool, user.userId);
  const verified = isUserVerified(user);
  const isAdmin = user.role === 'admin' || globalPerms.has(ARCHIVE_PERMISSIONS.CAN_MANAGE_ARCHIVE);

  if (folderId === null || folderId === undefined) {
    if (isAdmin) {
      return {
        canView: true,
        canUpload: true,
        canEdit: true,
        canDelete: true,
        canManage: true,
        effectiveAccessMode: 'verified_members',
        explicitLevel: 'manage',
        isVerified: true,
      };
    }
    const isCoord = user.role === 'coordonator';
    return {
      canView: verified || globalPerms.has(ARCHIVE_PERMISSIONS.CAN_VIEW_ARCHIVE),
      canUpload: isCoord || (verified && globalPerms.has(ARCHIVE_PERMISSIONS.CAN_UPLOAD_ARCHIVE)),
      canEdit: isCoord,
      canDelete: verified && globalPerms.has(ARCHIVE_PERMISSIONS.CAN_DELETE_ARCHIVE),
      canManage: isCoord,
      effectiveAccessMode: 'verified_members',
      explicitLevel: null,
      isVerified: verified,
    };
  }

  const ancestry = await getFolderAncestryInfo(pool, folderId, user.userId);
  if (!ancestry) {
    return null;
  }

  return computeEffectivePermissions(user, globalPerms, ancestry);
}

/**
 * Verifică dacă utilizatorul are acces pentru o acțiune pe folder (`view` | `upload` | `edit` | `delete` | `manage`).
 * Suportă atât semnătura nouă `(pool, user, folderId, action)` cât și cea veche `(pool, userId, role, folderId, action)`.
 */
async function checkFolderAccess(pool, userOrId, arg3, arg4, arg5) {
  let user;
  let folderId;
  let action;

  if (userOrId && typeof userOrId === 'object') {
    user = normalizeUserArg(userOrId);
    folderId = arg3 ?? null;
    action = arg4 || 'view';
  } else {
    user = normalizeUserArg(userOrId, arg3);
    folderId = arg4 ?? null;
    action = arg5 || 'view';
  }

  const perms = await getEffectiveFolderPermissions(pool, user, folderId);
  if (!perms) return false;

  switch (action) {
    case 'view': return perms.canView;
    case 'upload': return perms.canUpload;
    case 'edit': return perms.canEdit;
    case 'delete': return perms.canDelete;
    case 'manage': return perms.canManage;
    default: return false;
  }
}

/**
 * Evaluează eficient permisiunile efective pentru o listă de foldere fără N+1 query-uri.
 * Returnează Map<folderId, effectivePerms>.
 */
async function batchFilterViewableFolders(pool, user, folderIds) {
  const resultMap = new Map();
  if (!Array.isArray(folderIds) || folderIds.length === 0) return resultMap;

  const uniqueIds = [...new Set(folderIds.map((id) => parseInt(id, 10)).filter((id) => !isNaN(id)))];
  if (uniqueIds.length === 0) return resultMap;

  const normUser = normalizeUserArg(user);
  const globalPerms = await getUserGlobalArchivePermissions(pool, normUser.userId);

  if (normUser.role === 'admin' || globalPerms.has(ARCHIVE_PERMISSIONS.CAN_MANAGE_ARCHIVE)) {
    const foldersRes = await pool.query(
      `SELECT id, COALESCE(access_mode, 'verified_members') AS access_mode FROM archive_folders WHERE id = ANY($1::int[])`,
      [uniqueIds]
    );
    for (const r of foldersRes.rows) {
      resultMap.set(r.id, {
        canView: true,
        canUpload: true,
        canEdit: true,
        canDelete: true,
        canManage: true,
        effectiveAccessMode: r.access_mode,
        explicitLevel: 'manage',
        isVerified: true,
      });
    }
    return resultMap;
  }

  const [allFoldersRes, userFolderPermsRes] = await Promise.all([
    pool.query(
      `SELECT id, parent_id, category, COALESCE(access_mode, 'verified_members') AS access_mode, required_permission
       FROM archive_folders`
    ),
    pool.query(
      `SELECT folder_id, permission FROM archive_folder_permissions WHERE user_id = $1`,
      [normUser.userId]
    ),
  ]);

  const folderById = new Map();
  for (const f of allFoldersRes.rows) {
    folderById.set(f.id, f);
  }

  const explicitByFolder = new Map();
  for (const p of userFolderPermsRes.rows) {
    explicitByFolder.set(p.folder_id, maxPermissionLevel(explicitByFolder.get(p.folder_id), p.permission));
  }

  for (const fid of uniqueIds) {
    if (!folderById.has(fid)) continue;

    let cursor = folderById.get(fid);
    let effectiveAccessMode = 'verified_members';
    let highestExplicitLevel = null;
    const requiredPermissions = [];
    let guard = 0;

    while (cursor && guard < 25) {
      const rowMode = cursor.category === 'financial' && cursor.access_mode === 'verified_members'
        ? 'restricted'
        : cursor.access_mode;
      effectiveAccessMode = strictestMode(effectiveAccessMode, rowMode);

      if (cursor.required_permission) {
        requiredPermissions.push(cursor.required_permission);
      }

      const exp = explicitByFolder.get(cursor.id);
      if (exp) {
        highestExplicitLevel = maxPermissionLevel(highestExplicitLevel, exp);
      }

      cursor = cursor.parent_id ? folderById.get(cursor.parent_id) : null;
      guard += 1;
    }

    resultMap.set(
      fid,
      computeEffectivePermissions(normUser, globalPerms, {
        effectiveAccessMode,
        highestExplicitLevel,
        requiredPermissions,
      })
    );
  }

  return resultMap;
}

/**
 * Middleware Express pentru a proteja accesul la nivel de arhivă.
 */
function requireArchivePermission(pool, permissionKey) {
  return async (req, res, next) => {
    try {
      const { userId, role } = req.user;
      const hasPermission = await checkGlobalPermission(pool, userId, role, permissionKey);
      if (!hasPermission) {
        return res.status(403).json({
          error: 'Nu ai permisiunea necesară pentru a accesa arhiva.',
          required_permission: permissionKey,
        });
      }
      next();
    } catch (err) {
      console.error('[ArchivePerms] Error checking permission:', err);
      res.status(500).json({ error: 'Eroare la verificarea permisiunilor.' });
    }
  };
}

module.exports = {
  isUserVerified,
  getUserGlobalArchivePermissions,
  checkGlobalPermission,
  getFolderAncestryInfo,
  getEffectiveFolderPermissions,
  checkFolderAccess,
  batchFilterViewableFolders,
  requireArchivePermission,
};
