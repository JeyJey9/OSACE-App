// src/utils/authCache.js
const MAX_ENTRIES = 2000;
const TTL_MS = 30 * 1000;

const authCache = new Map();

/**
 * Returneaza starea de autentificare a utilizatorului (rol, display_name, token_version)
 * din cache-ul in-memory (TTL 30s) sau direct din PostgreSQL.
 */
async function getUserAuthState(pool, userId) {
  const uid = parseInt(userId, 10);
  if (isNaN(uid) || uid <= 0) return null;

  const cached = authCache.get(uid);
  if (cached && (Date.now() - cached.cachedAt) < TTL_MS) {
    return cached;
  }

  const res = await pool.query(
    `SELECT id, role, display_name,
            COALESCE(token_version, 1) AS token_version,
            COALESCE(student_verification_status, 'unverified') AS student_verification_status
     FROM users WHERE id = $1`,
    [uid]
  );

  if (res.rowCount === 0) {
    authCache.delete(uid);
    return null;
  }

  const row = res.rows[0];
  const entry = {
    id: row.id,
    role: row.role,
    display_name: row.display_name,
    token_version: parseInt(row.token_version, 10) || 1,
    student_verification_status: row.student_verification_status || 'unverified',
    cachedAt: Date.now(),
  };

  if (authCache.size >= MAX_ENTRIES) {
    const oldestKey = authCache.keys().next().value;
    if (oldestKey !== undefined) {
      authCache.delete(oldestKey);
    }
  }
  authCache.set(uid, entry);
  return entry;
}

/**
 * Invalideaza cache-ul pentru un utilizator (la schimbare rol, parola, profil sau stergere).
 */
function invalidateUserAuthCache(userId) {
  const uid = parseInt(userId, 10);
  if (!isNaN(uid)) {
    authCache.delete(uid);
  }
}

/**
 * Goleste complet cache-ul de autentificare.
 */
function clearUserAuthCache() {
  authCache.clear();
}

module.exports = {
  getUserAuthState,
  invalidateUserAuthCache,
  clearUserAuthCache,
};
