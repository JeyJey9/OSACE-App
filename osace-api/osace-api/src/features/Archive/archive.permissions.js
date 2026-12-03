// src/features/Archive/archive.permissions.js
const { ARCHIVE_PERMISSIONS } = require('./archive.constants');

/**
 * Verifica daca un utilizator are o permisiune globala in user_permissions
 */
async function checkGlobalPermission(pool, userId, role, permissionKey) {
  if (role === 'admin') return true;

  const res = await pool.query(
    'SELECT 1 FROM user_permissions WHERE user_id = $1 AND permission_key = $2',
    [userId, permissionKey]
  );
  return res.rowCount > 0;
}

/**
 * Verifica daca un utilizator are acces la un folder specific din arhiva (cu mostenire ierarhica de restrictii)
 * @param {Object} pool - PG pool
 * @param {number} userId - ID utilizator
 * @param {string} role - Rol utilizator (admin, coordonator, user)
 * @param {number} folderId - ID folder din archive_folders
 * @param {string} requiredAction - 'view' | 'upload' | 'delete' | 'manage'
 * @returns {Promise<boolean>}
 */
async function checkFolderAccess(pool, userId, role, folderId, requiredAction = 'view') {
  // 1. Administratorii au acces total
  if (role === 'admin') return true;

  // 2. Daca este folder radacina / general (null)
  if (!folderId) {
    if (requiredAction === 'view') {
      return true;
    }
    if (requiredAction === 'upload') {
      return role === 'coordonator' || await checkGlobalPermission(pool, userId, role, ARCHIVE_PERMISSIONS.CAN_UPLOAD_ARCHIVE);
    }
    return false;
  }

  // 3. Preluam folderul si toti stramosii sai pentru a aplica restrictiile ierarhic
  const ancestorsRes = await pool.query(
    `WITH RECURSIVE ancestors AS (
       SELECT id, parent_id, category, required_permission, 0 AS depth
       FROM archive_folders
       WHERE id = $1
       UNION ALL
       SELECT p.id, p.parent_id, p.category, p.required_permission, a.depth + 1
       FROM archive_folders p
       JOIN ancestors a ON a.parent_id = p.id
       WHERE a.depth < 25
     )
     SELECT id, category, required_permission FROM ancestors`,
    [folderId]
  );

  if (ancestorsRes.rows.length === 0) {
    return false;
  }

  const ancestors = ancestorsRes.rows;
  const ancestorIds = ancestors.map((a) => a.id);

  // Verificam permisiunile explicite pe folder sau pe oricare dintre folderele parinte
  const explicitCheck = await pool.query(
    `SELECT 1 FROM archive_folder_permissions
     WHERE user_id = $1 AND folder_id = ANY($2::int[]) AND permission IN ($3, 'manage')
     LIMIT 1`,
    [userId, ancestorIds, requiredAction]
  );
  const hasExplicitPerm = explicitCheck.rowCount > 0;

  // 4. Daca folderul sau orice parinte este financiar/confidential, doar admin sau permisiune explicita are acces
  const hasFinancialAncestor = ancestors.some((a) => a.category === 'financial');
  if (hasFinancialAncestor) {
    return hasExplicitPerm;
  }

  // 5. Daca folderul sau un parinte cere o permisiune globala anume (ex: CAN_MANAGE_ARCHIVE)
  for (const anc of ancestors) {
    if (anc.required_permission) {
      const hasGlobal = await checkGlobalPermission(pool, userId, role, anc.required_permission);
      if (!hasGlobal) return false;
    }
  }

  // 6. Permisiunea explicita pe folder acorda accesul cerut
  if (hasExplicitPerm) return true;

  // 7. Drepturi de vizualizare: oricare membru autentificat are acces view la foldere non-financiare
  if (requiredAction === 'view') {
    return true;
  }

  // 8. Drepturi de upload/scriere: coordonatorii sau cei cu permisiune
  if (requiredAction === 'upload') {
    return role === 'coordonator' || await checkGlobalPermission(pool, userId, role, ARCHIVE_PERMISSIONS.CAN_UPLOAD_ARCHIVE);
  }

  // 9. Drepturi de stergere / management: doar admin, coordonator cu CAN_DELETE sau permisiune explicita
  if (requiredAction === 'delete' || requiredAction === 'manage') {
    return role === 'coordonator' && await checkGlobalPermission(pool, userId, role, ARCHIVE_PERMISSIONS.CAN_DELETE_ARCHIVE);
  }

  return false;
}

/**
 * Middleware express pentru a proteja accesul la nivel de arhiva
 */
function requireArchivePermission(pool, permissionKey) {
  return async (req, res, next) => {
    try {
      const { userId, role } = req.user;
      const hasPermission = await checkGlobalPermission(pool, userId, role, permissionKey);
      if (!hasPermission) {
        return res.status(403).json({
          error: 'Nu ai permisiunea necesara pentru a accesa arhiva.',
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
  checkGlobalPermission,
  checkFolderAccess,
  requireArchivePermission,
};
