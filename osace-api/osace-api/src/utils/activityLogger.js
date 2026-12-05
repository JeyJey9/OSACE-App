// src/utils/activityLogger.js
const { sanitizeObject } = require('./errorLogger');

/**
 * Determină dacă un request trebuie ignorat din fluxul vizual de activitate VPS
 * (cereri statice, preflight CORS, polling de citire fără mutații, sau propriul monitor live).
 */
function shouldSkipActivityLog(method, cleanPath, statusCode) {
  const m = String(method || 'GET').toUpperCase();
  const p = String(cleanPath || '');

  if (m === 'OPTIONS') return true;
  if (!p.startsWith('/api/')) return true;

  // Nu logăm propriile interogări ale monitorului / admin ops reads ca să nu facem zgomot recursiv
  if (m === 'GET' && p.startsWith('/api/admin/ops')) return true;
  if (p === '/api/admin/ops/client-error' && statusCode < 500) return true;

  // Ignorăm sincronizarea silențioasă de push-token când reușește
  if ((p === '/api/profile/push-token' || p === '/api/profile/push-token/delete') && statusCode < 400) {
    return true;
  }

  // Pentru GET-uri: logăm doar descărcări/previzualizări Drive sau erori 5xx neașteptate
  if (m === 'GET') {
    const isDriveStream = /^\/api\/archive\/documents\/\d+\/(download|preview)$/.test(p);
    if (!isDriveStream && statusCode < 500) return true;
  }

  return false;
}

/**
 * Mapează declarativ ruta API într-o categorie, acțiune și descriere clară în română.
 */
function classifyActivity(method, cleanPath, statusCode = 200, body = {}) {
  const m = String(method || 'GET').toUpperCase();
  const p = String(cleanPath || '').split('?')[0];
  const isErr = statusCode >= 400;

  let match;

  // 1. AUTH
  if (p === '/api/auth/login') {
    return {
      category: 'auth',
      action: isErr ? 'AUTH_LOGIN_FAILED' : 'AUTH_LOGIN',
      summary: isErr ? `Tentativă eșuată de autentificare (${statusCode})` : 'Autentificare reușită în platformă',
    };
  }
  if (p === '/api/auth/register-request' || p === '/api/auth/register') {
    return { category: 'auth', action: 'AUTH_REGISTER_REQUEST', summary: 'Cerere de înregistrare cont nou' };
  }
  if (p === '/api/auth/register-verify') {
    return { category: 'auth', action: 'AUTH_REGISTER_VERIFY', summary: 'Confirmare cod email pentru cont nou' };
  }
  if (p === '/api/auth/register-resend') {
    return { category: 'auth', action: 'AUTH_REGISTER_RESEND', summary: 'Retrimitere cod confirmare email' };
  }
  if (p === '/api/auth/request-reset' || p === '/api/auth/perform-reset') {
    return { category: 'auth', action: 'AUTH_PASSWORD_RESET', summary: 'Solicitare / executare resetare parolă' };
  }

  // 2. SOCIAL (Posts, Likes, Comments, Blocks, IG Sync)
  if ((match = p.match(/^\/api\/posts\/(\d+)\/like$/))) {
    const postId = match[1];
    return m === 'POST'
      ? { category: 'social', action: 'POST_LIKE', summary: `A apreciat postarea #${postId}` }
      : { category: 'social', action: 'POST_UNLIKE', summary: `A retras aprecierea la postarea #${postId}` };
  }
  if ((match = p.match(/^\/api\/posts\/(\d+)\/comments$/))) {
    return { category: 'social', action: 'POST_COMMENT', summary: `A adăugat un comentariu la postarea #${match[1]}` };
  }
  if ((match = p.match(/^\/api\/posts\/comments\/(\d+)$/)) && m === 'DELETE') {
    return { category: 'social', action: 'COMMENT_DELETE', summary: `A șters comentariul #${match[1]}` };
  }
  if ((match = p.match(/^\/api\/posts\/comments\/(\d+)\/report$/))) {
    return { category: 'social', action: 'COMMENT_REPORT', summary: `A raportat comentariul #${match[1]}` };
  }
  if ((match = p.match(/^\/api\/posts\/reports\/(\d+)$/))) {
    return { category: 'admin', action: 'REPORT_MODERATE', summary: `A moderat raportarea #${match[1]}` };
  }
  if ((match = p.match(/^\/api\/posts\/users\/(\d+)\/block$/))) {
    return m === 'POST'
      ? { category: 'social', action: 'USER_BLOCK', summary: `A blocat utilizatorul #${match[1]}` }
      : { category: 'social', action: 'USER_UNBLOCK', summary: `A deblocat utilizatorul #${match[1]}` };
  }
  if (p === '/api/posts/sync-instagram') {
    return { category: 'social', action: 'INSTAGRAM_SYNC', summary: 'Sincronizare manuală postări Instagram' };
  }
  if ((match = p.match(/^\/api\/posts\/(\d+)$/)) && m === 'DELETE') {
    return { category: 'social', action: 'POST_DELETE', summary: `A șters postarea #${match[1]}` };
  }

  // 3. EVENTS
  if (p === '/api/events' && m === 'POST') {
    return {
      category: 'events',
      action: 'EVENT_CREATE',
      summary: body?.title ? `A creat evenimentul „${String(body.title).slice(0, 60)}”` : 'A creat un eveniment nou',
    };
  }
  if ((match = p.match(/^\/api\/events\/(\d+)\/attend$/))) {
    return { category: 'events', action: 'EVENT_ATTEND', summary: `S-a înscris la evenimentul #${match[1]}` };
  }
  if ((match = p.match(/^\/api\/events\/(\d+)\/unattend$/))) {
    return { category: 'events', action: 'EVENT_UNATTEND', summary: `S-a retras de la evenimentul #${match[1]}` };
  }
  if ((match = p.match(/^\/api\/events\/(\d+)\/confirm-presence$/))) {
    return { category: 'events', action: 'EVENT_QR_SCAN', summary: `Scanare QR / confirmare prezență la evenimentul #${match[1]}` };
  }
  if ((match = p.match(/^\/api\/events\/(\d+)\/bulk-validate$/))) {
    return { category: 'events', action: 'EVENT_BULK_VALIDATE', summary: `Validare prezență în masă la evenimentul #${match[1]}` };
  }
  if ((match = p.match(/^\/api\/events\/(\d+)\/participants\/(\d+)$/))) {
    return { category: 'events', action: 'EVENT_PARTICIPANT_UPDATE', summary: `Actualizare participant #${match[2]} la evenimentul #${match[1]}` };
  }
  if ((match = p.match(/^\/api\/events\/(\d+)\/team/))) {
    return { category: 'events', action: 'EVENT_TEAM_UPDATE', summary: `Modificare echipă organizare pentru evenimentul #${match[1]}` };
  }
  if ((match = p.match(/^\/api\/events\/(\d+)$/))) {
    return m === 'DELETE'
      ? { category: 'events', action: 'EVENT_DELETE', summary: `A șters evenimentul #${match[1]}` }
      : { category: 'events', action: 'EVENT_UPDATE', summary: `A actualizat evenimentul #${match[1]}` };
  }

  // 4. COMMUNITY (Polls & Secret Santa)
  if ((match = p.match(/^\/api\/polls\/(\d+)\/vote$/))) {
    return { category: 'community', action: 'POLL_VOTE', summary: `A votat în sondajul #${match[1]}` };
  }
  if (p.startsWith('/api/polls/admin')) {
    return { category: 'community', action: `POLL_${m}`, summary: `Administrare sondaj (${m} ${p})` };
  }
  if (p === '/api/secret-santa/join') {
    return { category: 'community', action: 'SECRET_SANTA_JOIN', summary: 'Înscriere / actualizare wishlist Secret Santa' };
  }
  if (p === '/api/secret-santa/leave') {
    return { category: 'community', action: 'SECRET_SANTA_LEAVE', summary: 'Retragere din Secret Santa' };
  }
  if (p === '/api/secret-santa/reveal') {
    return { category: 'community', action: 'SECRET_SANTA_REVEAL', summary: 'A dezvăluit destinatarul Secret Santa' };
  }
  if (p === '/api/secret-santa/gift-ready') {
    return { category: 'community', action: 'SECRET_SANTA_GIFT_READY', summary: 'Actualizare status cadou Secret Santa' };
  }
  if (p.startsWith('/api/secret-santa/admin')) {
    return { category: 'community', action: 'SECRET_SANTA_ADMIN', summary: `Administrare Secret Santa (${p.split('/').pop()})` };
  }

  // 5. ARCHIVE / DRIVE
  if (p === '/api/archive/documents/upload') {
    return { category: 'archive', action: 'DRIVE_UPLOAD', summary: 'Încărcare document în Google Drive' };
  }
  if ((match = p.match(/^\/api\/archive\/documents\/(\d+)\/download$/))) {
    return { category: 'archive', action: 'DRIVE_DOWNLOAD', summary: `Descărcare document #${match[1]}` };
  }
  if ((match = p.match(/^\/api\/archive\/documents\/(\d+)\/preview$/))) {
    return { category: 'archive', action: 'DRIVE_PREVIEW', summary: `Previzualizare document #${match[1]}` };
  }
  if ((match = p.match(/^\/api\/archive\/documents\/(\d+)\/versions$/))) {
    return { category: 'archive', action: 'DRIVE_VERSION_UPLOAD', summary: `Încărcare versiune nouă pentru documentul #${match[1]}` };
  }
  if (p.startsWith('/api/archive/')) {
    return { category: 'archive', action: `DRIVE_${m}`, summary: `Operație Arhivă (${m} ${p.replace('/api/archive', '')})` };
  }

  // 6. PROFILE & VERIFICATION
  if (p === '/api/profile/me') {
    return m === 'DELETE'
      ? { category: 'profile', action: 'ACCOUNT_DELETE', summary: 'Ștergere definitivă cont utilizator' }
      : { category: 'profile', action: 'PROFILE_UPDATE', summary: 'Actualizare date profil' };
  }
  if (p === '/api/profile/password') {
    return { category: 'profile', action: 'PASSWORD_CHANGE', summary: 'Schimbare parolă cont' };
  }
  if (p === '/api/profile/avatar') {
    return { category: 'profile', action: 'AVATAR_UPLOAD', summary: 'Actualizare poză de profil' };
  }
  if (p === '/api/profile/notification-preferences') {
    return { category: 'profile', action: 'NOTIF_PREFS_UPDATE', summary: 'Actualizare preferințe notificări' };
  }
  if (p === '/api/verification/submit') {
    return { category: 'profile', action: 'VERIFICATION_SUBMIT', summary: 'Trimitere legitimație de student spre verificare' };
  }
  if ((match = p.match(/^\/api\/verification\/(\d+)\/(approve|reject)$/))) {
    return {
      category: 'admin',
      action: match[2] === 'approve' ? 'VERIFICATION_APPROVE' : 'VERIFICATION_REJECT',
      summary: `${match[2] === 'approve' ? 'Aprobare' : 'Respingere'} cerere verificare #${match[1]}`,
    };
  }

  // 7. ADMIN
  if (p.startsWith('/api/admin/')) {
    return {
      category: 'admin',
      action: `ADMIN_${m}`,
      summary: `Acțiune Admin (${m} ${p.replace('/api/admin', '')})`,
    };
  }

  // 8. FALLBACK
  return {
    category: 'system',
    action: `API_${m}`,
    summary: `${m} ${p}`,
  };
}

let pruneTimerStarted = false;

function createActivityLoggerMiddleware(pool) {
  if (!pruneTimerStarted && pool) {
    pruneTimerStarted = true;
    setInterval(() => {
      pool.query(`DELETE FROM vps_activity_log WHERE created_at < NOW() - INTERVAL '30 days'`).catch(() => {});
    }, 6 * 60 * 60 * 1000).unref();
  }

  return (req, res, next) => {
    const startTime = Date.now();
    const method = req.method;
    const rawUrl = req.originalUrl || req.url || '';
    const cleanPath = rawUrl.split('?')[0];

    res.on('finish', async () => {
      try {
        if (!pool || shouldSkipActivityLog(method, cleanPath, res.statusCode)) {
          return;
        }

        const durationMs = Math.max(0, Date.now() - startTime);
        const { category, action, summary } = classifyActivity(method, cleanPath, res.statusCode, req.body);

        let userId = req.user?.userId ? parseInt(req.user.userId, 10) : null;
        let actorLabel = req.user?.displayName || null;

        if (!actorLabel && req.body && typeof req.body.email === 'string' && req.body.email.trim()) {
          actorLabel = req.body.email.trim().toLowerCase().slice(0, 180);
        }

        // Pentru login reușit sau eșuat (unde verifyToken nu rulează), rezolvăm user_id după email
        if (!userId && cleanPath.startsWith('/api/auth/') && req.body?.email) {
          try {
            const uRes = await pool.query(
              `SELECT id, display_name FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
              [String(req.body.email).trim()]
            );
            if (uRes.rowCount > 0) {
              userId = uRes.rows[0].id;
              actorLabel = uRes.rows[0].display_name || actorLabel;
            }
          } catch (_) {}
        }

        const ipAddress = String(
          req.ip || req.headers['x-forwarded-for'] || req.connection?.remoteAddress || ''
        ).slice(0, 64) || null;
        const userAgent = req.headers['user-agent'] ? String(req.headers['user-agent']).slice(0, 400) : null;

        const detailsObj = sanitizeObject({
          ...(req.query && Object.keys(req.query).length > 0 ? { query: req.query } : {}),
          ...(req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0 ? { body: req.body } : {}),
        });

        await pool.query(
          `INSERT INTO vps_activity_log
            (category, action, summary, method, path, status_code, duration_ms, user_id, actor_label, ip_address, user_agent, details)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            category,
            action,
            summary.slice(0, 500),
            method.slice(0, 10),
            cleanPath.slice(0, 500),
            res.statusCode,
            durationMs,
            Number.isInteger(userId) ? userId : null,
            actorLabel ? actorLabel.slice(0, 180) : null,
            ipAddress,
            userAgent,
            JSON.stringify(detailsObj),
          ]
        );
      } catch (err) {
        console.error('[ActivityLogger] Eroare la salvare activitate:', err.message);
      }
    });

    next();
  };
}

module.exports = {
  shouldSkipActivityLog,
  classifyActivity,
  createActivityLoggerMiddleware,
};
