// src/utils/errorLogger.js

const SENSITIVE_KEY_REGEX = /pass(word)?|token|secret|authorization|cookie|jwt|refresh_token|api_?key/i;

function sanitizeValue(val, depth = 0) {
  if (val === null || val === undefined) return val;
  if (depth > 5) return '[TRUNCATED_DEPTH]';

  if (typeof val === 'string') {
    return val.length > 2000 ? `${val.slice(0, 2000)}... [truncated]` : val;
  }

  if (typeof val === 'number' || typeof val === 'boolean') {
    return val;
  }

  if (val instanceof Date) {
    return val.toISOString();
  }

  if (Array.isArray(val)) {
    return val.slice(0, 30).map((item) => sanitizeValue(item, depth + 1));
  }

  if (typeof val === 'object') {
    const out = {};
    const entries = Object.entries(val).slice(0, 50);
    for (const [k, v] of entries) {
      if (SENSITIVE_KEY_REGEX.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeValue(v, depth + 1);
      }
    }
    return out;
  }

  return String(val);
}

function sanitizeObject(obj) {
  if (!obj || typeof obj !== 'object') return {};
  return sanitizeValue(obj, 0);
}

/**
 * Înregistrează o eroare de sistem în tabela `system_error_logs`.
 * Nu aruncă niciodată excepții pentru a nu perturba fluxul principal.
 */
async function logSystemError(
  pool,
  {
    level = 'error',
    source = 'api',
    message = null,
    error = null,
    stack = null,
    req = null,
    statusCode = null,
    userId = null,
    context = {},
  } = {}
) {
  if (!pool) return;

  try {
    const resolvedLevel = ['warn', 'error', 'critical'].includes(level) ? level : 'error';
    const resolvedSource = String(source || 'api').slice(0, 50);
    const resolvedMsg =
      (message && String(message)) ||
      (error && error.message ? String(error.message) : null) ||
      'Unknown system error';

    const resolvedStack =
      stack ||
      (error && error.stack ? String(error.stack).slice(0, 12000) : null);

    const method = req && req.method ? String(req.method).slice(0, 10) : null;
    const rawPath = req ? req.originalUrl || req.url || null : null;
    const cleanPath = rawPath ? String(rawPath).split('?')[0].slice(0, 500) : null;
    const resolvedStatus =
      statusCode ??
      (error && (error.statusCode || error.status)) ??
      null;
    const parsedStatus =
      resolvedStatus !== null && !isNaN(parseInt(resolvedStatus, 10))
        ? parseInt(resolvedStatus, 10)
        : null;

    const resolvedUserId =
      userId ??
      (req && req.user && req.user.userId ? parseInt(req.user.userId, 10) : null);

    const ipAddress = req
      ? String(req.ip || req.headers?.['x-forwarded-for'] || req.connection?.remoteAddress || '').slice(0, 64) || null
      : null;

    const userAgent = req && req.headers && req.headers['user-agent']
      ? String(req.headers['user-agent']).slice(0, 500)
      : null;

    const mergedContext = {
      ...(req && req.query && Object.keys(req.query).length > 0 ? { query: req.query } : {}),
      ...(error && error.code ? { errorCode: error.code } : {}),
      ...(context && typeof context === 'object' ? context : {}),
    };

    const sanitizedContext = sanitizeObject(mergedContext);

    await pool.query(
      `INSERT INTO system_error_logs
        (level, source, message, stack, method, path, status_code, user_id, ip_address, user_agent, context)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        resolvedLevel,
        resolvedSource,
        resolvedMsg.slice(0, 4000),
        resolvedStack,
        method,
        cleanPath,
        parsedStatus,
        Number.isInteger(resolvedUserId) ? resolvedUserId : null,
        ipAddress,
        userAgent,
        JSON.stringify(sanitizedContext),
      ]
    );
  } catch (logErr) {
    console.error('[ErrorLogger] Nu s-a putut salva eroarea în DB:', logErr.message);
  }
}

async function pruneOldErrorLogs(pool, days = 45) {
  if (!pool) return 0;
  const safeDays = Math.max(1, parseInt(days, 10) || 45);
  try {
    const res = await pool.query(
      `DELETE FROM system_error_logs
       WHERE is_resolved = true
         AND created_at < NOW() - ($1::int || ' days')::interval`,
      [safeDays]
    );
    return res.rowCount || 0;
  } catch (err) {
    console.error('[ErrorLogger] Eroare la curățarea log-urilor vechi:', err.message);
    return 0;
  }
}

module.exports = {
  sanitizeObject,
  logSystemError,
  pruneOldErrorLogs,
};
