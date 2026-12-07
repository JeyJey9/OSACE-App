const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const {
  uploadStudentId,
  STUDENT_IDS_DIR,
  LEGACY_STUDENT_IDS_DIR,
  validateImageMagicBytes,
  safeUnlink,
} = require('../../config/multer');
const { logAction } = require('../../utils/auditLog');
const { getUserAuthState, invalidateUserAuthCache } = require('../../utils/authCache');
const { sendExpoPush } = require('../../utils/expoPush');

function getStudentIdSigningSecret() {
  return `${process.env.JWT_SECRET}:student-id-img`;
}

function extractSafeFilename(imageUrlOrFilename) {
  if (!imageUrlOrFilename || typeof imageUrlOrFilename !== 'string') return null;
  const clean = imageUrlOrFilename.split('?')[0];
  const base = path.basename(clean);
  if (!base || !/^[a-zA-Z0-9._-]+$/.test(base)) return null;
  return base;
}

function signStudentIdUrl(imageUrlOrFilename, ttlSeconds = 900) {
  const filename = extractSafeFilename(imageUrlOrFilename);
  if (!filename) return null;
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = crypto
    .createHmac('sha256', getStudentIdSigningSecret())
    .update(`${filename}:${exp}`)
    .digest('hex');
  return `/api/verification/image/${encodeURIComponent(filename)}?exp=${exp}&sig=${sig}`;
}

function verifySignedQuery(filename, exp, sig) {
  const expNum = parseInt(exp, 10);
  if (isNaN(expNum) || expNum < Math.floor(Date.now() / 1000)) return false;
  if (typeof sig !== 'string' || !/^[0-9a-f]{64}$/i.test(sig)) return false;

  const expected = crypto
    .createHmac('sha256', getStudentIdSigningSecret())
    .update(`${filename}:${expNum}`)
    .digest('hex');

  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(sig.toLowerCase(), 'hex'));
}

function resolveStudentIdPath(filename) {
  const privatePath = path.join(STUDENT_IDS_DIR, filename);
  if (fs.existsSync(privatePath)) return privatePath;
  const legacyPath = path.join(LEGACY_STUDENT_IDS_DIR, filename);
  if (fs.existsSync(legacyPath)) return legacyPath;
  return null;
}

function deleteStudentIdFile(imageUrlOrFilename) {
  const filename = extractSafeFilename(imageUrlOrFilename);
  if (!filename) return;
  safeUnlink(path.join(STUDENT_IDS_DIR, filename));
  safeUnlink(path.join(LEGACY_STUDENT_IDS_DIR, filename));
}

module.exports = (pool, verifyToken, verifyAdmin) => {

  // ─────────────────────────────────────────────
  // GET /api/verification/image/:filename
  // Servește imaginea legitimației DOAR pentru Admin JWT sau URL semnat temporar HMAC-SHA256
  // ─────────────────────────────────────────────
  router.get('/image/:filename', async (req, res) => {
    const rawParam = req.params.filename || '';
    const filename = extractSafeFilename(rawParam);
    if (!filename || filename !== rawParam) {
      return res.status(400).json({ error: 'Nume fișier invalid.' });
    }

    let authorized = false;

    if (req.query.exp && req.query.sig) {
      authorized = verifySignedQuery(filename, req.query.exp, req.query.sig);
    }

    if (!authorized) {
      const authHeader = req.headers['authorization'];
      const token = authHeader && authHeader.split(' ')[1];
      if (token) {
        try {
          const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
          const dbUser = await getUserAuthState(pool, payload.userId);
          if (dbUser && dbUser.role === 'admin') {
            const dbVersion = dbUser.token_version || 1;
            const versionOk = payload.tv !== undefined ? payload.tv === dbVersion : dbVersion === 1;
            if (versionOk) authorized = true;
          }
        } catch (_) {}
      }
    }

    if (!authorized) {
      return res.status(403).json({ error: 'Acces interzis sau link expirat.' });
    }

    const filePath = resolveStudentIdPath(filename);
    if (!filePath) {
      return res.status(404).json({ error: 'Imagine negăsită.' });
    }

    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    return res.sendFile(path.resolve(filePath), { dotfiles: 'allow' });
  });

  // ─────────────────────────────────────────────
  // GET /api/verification/my-status
  // Returns the current user's verification status + optional rejection reason
  // ─────────────────────────────────────────────
  router.get('/my-status', verifyToken, async (req, res) => {
    const userId = req.user.userId;
    try {
      const userResult = await pool.query(
        'SELECT student_verification_status FROM users WHERE id = $1',
        [userId]
      );
      if (userResult.rows.length === 0) return res.status(404).json({ error: 'Utilizator negăsit.' });

      const status = userResult.rows[0].student_verification_status;

      let rejection_reason = null;
      let reviewed_at = null;
      let rejected_by = null;
      let reviewer_avatar_url = null;
      if (status === 'unverified') {
        const rejResult = await pool.query(
          `SELECT siv.rejection_reason, siv.updated_at,
                  u.display_name AS reviewer_display_name,
                  u.avatar_url AS reviewer_avatar_url
           FROM student_id_verifications siv
           LEFT JOIN users u ON siv.reviewed_by = u.id
           WHERE siv.user_id = $1 AND siv.status = 'rejected'
           ORDER BY siv.updated_at DESC LIMIT 1`,
          [userId]
        );
        if (rejResult.rows.length > 0) {
          const row = rejResult.rows[0];
          rejection_reason = row.rejection_reason;
          reviewed_at = row.updated_at;
          rejected_by = row.reviewer_display_name || 'Admin';
          reviewer_avatar_url = row.reviewer_avatar_url || null;
        }
      }

      res.json({ status, rejection_reason, reviewed_at, rejected_by, reviewer_avatar_url });
    } catch (error) {
      console.error('[Verification] Eroare la preluarea statusului:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // ─────────────────────────────────────────────
  // POST /api/verification/submit
  // Upload student ID image — multipart/form-data field: "student_id_image"
  // ─────────────────────────────────────────────
  router.post(
    '/submit',
    [verifyToken, uploadStudentId.single('student_id_image')],
    async (req, res) => {
      if (!req.file) {
        return res.status(400).json({ error: 'Niciun fișier încărcat sau format invalid (doar imagini sub 10MB).' });
      }

      if (!validateImageMagicBytes(req.file.path)) {
        return res.status(400).json({ error: 'Fișierul încărcat nu este o imagine validă.' });
      }

      const userId = req.user.userId;
      const imageUrlPath = `/private/student-ids/${req.file.filename}`;

      const client = await pool.connect();
      let oldPendingRows = [];
      let committed = false;
      try {
        await client.query('BEGIN');

        const oldRes = await client.query(
          `SELECT image_url FROM student_id_verifications WHERE user_id = $1 AND status = 'pending' FOR UPDATE`,
          [userId]
        );
        oldPendingRows = oldRes.rows;

        await client.query(
          `DELETE FROM student_id_verifications WHERE user_id = $1 AND status = 'pending'`,
          [userId]
        );

        await client.query(
          `INSERT INTO student_id_verifications (user_id, image_url, status)
           VALUES ($1, $2, 'pending')`,
          [userId, imageUrlPath]
        );

        await client.query(
          `UPDATE users SET student_verification_status = 'pending' WHERE id = $1`,
          [userId]
        );

        await client.query('COMMIT');
        committed = true;
        invalidateUserAuthCache(userId);

        for (const row of oldPendingRows) {
          deleteStudentIdFile(row.image_url);
        }

        res.status(201).json({
          message: 'Cererea de verificare a fost trimisă cu succes! Vei fi notificat când este procesată.',
          status: 'pending'
        });
      } catch (error) {
        if (!committed) {
          await client.query('ROLLBACK').catch(() => {});
          safeUnlink(req.file.path);
        }
        console.error('[Verification] Eroare la submit:', error);
        res.status(500).json({ error: 'Eroare server la trimiterea cererii.' });
      } finally {
        client.release();
      }
    }
  );

  // ─────────────────────────────────────────────
  // GET /api/verification/pending  (Admin only)
  // Returns all pending verification requests with short-lived signed image URLs
  // ─────────────────────────────────────────────
  router.get('/pending', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT siv.id, siv.image_url, siv.created_at,
                u.id AS user_id, u.display_name, u.first_name, u.last_name,
                u.email, u.avatar_url, u.student_verification_status
         FROM student_id_verifications siv
         JOIN users u ON siv.user_id = u.id
         WHERE siv.status = 'pending'
         ORDER BY siv.created_at ASC`
      );
      const rows = result.rows.map((row) => ({
        ...row,
        image_url: row.image_url ? signStudentIdUrl(row.image_url) : null,
      }));
      res.json(rows);
    } catch (error) {
      console.error('[Verification] Eroare la listarea cererilor pending:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // ─────────────────────────────────────────────
  // POST /api/verification/:id/approve  (Admin only)
  // ─────────────────────────────────────────────
  router.post('/:id/approve', [verifyToken, verifyAdmin], async (req, res) => {
    const { id } = req.params;
    const adminId = req.user.userId;

    const client = await pool.connect();
    let txOpen = false;
    try {
      await client.query('BEGIN');
      txOpen = true;

      const check = await client.query(
        'SELECT * FROM student_id_verifications WHERE id = $1 AND status = $2 FOR UPDATE',
        [id, 'pending']
      );
      if (check.rowCount === 0) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(404).json({ error: 'Cerere negăsită sau deja procesată.' });
      }

      const request = check.rows[0];

      // Update verification record (remove image URL)
      await client.query(
        `UPDATE student_id_verifications
           SET status = 'approved', image_url = NULL, reviewed_by = $1, updated_at = NOW()
         WHERE id = $2`,
        [adminId, id]
      );

      // Update user status
      await client.query(
        `UPDATE users SET student_verification_status = 'verified' WHERE id = $1`,
        [request.user_id]
      );

      await client.query('COMMIT');
      txOpen = false;
      invalidateUserAuthCache(request.user_id);

      // GDPR: Delete the image file from server immediately after DB commit
      if (request.image_url) {
        deleteStudentIdFile(request.image_url);
      }

      await logAction(pool, adminId, 'STUDENT_ID_APPROVE', 'student_id_verification', parseInt(id, 10), { target_user_id: request.user_id });

      // Send push notification to the user (if verification_updates preference is enabled)
      try {
        const tokenResult = await pool.query(
          `SELECT pt.token
           FROM push_tokens pt
           JOIN users u ON u.id = pt.user_id
           WHERE pt.user_id = $1
             AND COALESCE((u.notification_preferences->>'verification_updates')::boolean, true) = true
           LIMIT 10`,
          [request.user_id]
        );
        const tokens = tokenResult.rows.map(r => r.token).filter(Boolean);
        await sendExpoPush(tokens, {
          title: '✅ Cont verificat!',
          body: 'Legitimația ta de student a fost aprobată. Acum te poți înscrie la activități!',
          data: { screen: 'NewsFeed' },
        });
      } catch (pushError) {
        console.error('[Verification] Eroare push notificare aprobare:', pushError.message);
      }

      res.json({ message: 'Cont verificat cu succes! Utilizatorul a fost notificat.' });
    } catch (error) {
      if (txOpen) {
        await client.query('ROLLBACK').catch(() => {});
      }
      console.error('[Verification] Eroare la aprobare:', error);
      res.status(500).json({ error: 'Eroare server la aprobare.' });
    } finally {
      client.release();
    }
  });

  // ─────────────────────────────────────────────
  // POST /api/verification/:id/reject  (Admin only)
  // Body: { reason: "Motivul respingerii" }
  // ─────────────────────────────────────────────
  router.post('/:id/reject', [verifyToken, verifyAdmin], async (req, res) => {
    const { id } = req.params;
    const { reason } = req.body || {};
    const adminId = req.user.userId;

    if (typeof reason !== 'string' || reason.trim().length < 3) {
      return res.status(400).json({ error: 'Te rugăm să specifici un motiv de respingere.' });
    }

    const cleanReason = reason.trim();
    const client = await pool.connect();
    let txOpen = false;
    try {
      await client.query('BEGIN');
      txOpen = true;

      const check = await client.query(
        'SELECT * FROM student_id_verifications WHERE id = $1 AND status = $2 FOR UPDATE',
        [id, 'pending']
      );
      if (check.rowCount === 0) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(404).json({ error: 'Cerere negăsită sau deja procesată.' });
      }

      const request = check.rows[0];

      await client.query(
        `UPDATE student_id_verifications
           SET status = 'rejected', image_url = NULL, rejection_reason = $1, reviewed_by = $2, updated_at = NOW()
         WHERE id = $3`,
        [cleanReason, adminId, id]
      );

      // Reset user status to 'unverified' so they can resubmit
      await client.query(
        `UPDATE users SET student_verification_status = 'unverified' WHERE id = $1`,
        [request.user_id]
      );

      await client.query('COMMIT');
      txOpen = false;
      invalidateUserAuthCache(request.user_id);

      // GDPR: Delete the image file from server immediately after DB commit
      if (request.image_url) {
        deleteStudentIdFile(request.image_url);
      }

      await logAction(pool, adminId, 'STUDENT_ID_REJECT', 'student_id_verification', parseInt(id, 10), {
        target_user_id: request.user_id,
        reason: cleanReason,
      });

      // Send push notification (if verification_updates preference is enabled)
      try {
        const adminRes = await pool.query('SELECT display_name FROM users WHERE id = $1', [adminId]);
        const adminRow = adminRes.rows[0];
        const adminName = adminRow?.display_name ? `@${adminRow.display_name}` : null;

        const tokenResult = await pool.query(
          `SELECT pt.token
           FROM push_tokens pt
           JOIN users u ON u.id = pt.user_id
           WHERE pt.user_id = $1
             AND COALESCE((u.notification_preferences->>'verification_updates')::boolean, true) = true
           LIMIT 10`,
          [request.user_id]
        );
        const tokens = tokenResult.rows.map(r => r.token).filter(Boolean);
        const bodyText = adminName
          ? `Legitimația ta a fost respinsă de ${adminName}: ${cleanReason}. Te poți re-verifica oricând.`
          : `Legitimația ta a fost respinsă: ${cleanReason}. Te poți re-verifica oricând.`;

        await sendExpoPush(tokens, {
          title: '⚠️ Verificare respinsă',
          body: bodyText,
          data: { screen: 'StudentVerification' },
        });
      } catch (pushError) {
        console.error('[Verification] Eroare push notificare respingere:', pushError.message);
      }

      res.json({ message: 'Cererea a fost respinsă. Utilizatorul poate re-trimite.' });
    } catch (error) {
      if (txOpen) {
        await client.query('ROLLBACK').catch(() => {});
      }
      console.error('[Verification] Eroare la respingere:', error);
      res.status(500).json({ error: 'Eroare server la respingere.' });
    } finally {
      client.release();
    }
  });

  // ─────────────────────────────────────────────
  // GET /api/verification/users  (Admin only)
  // Listă și căutare utilizatori pentru verificare manuală după ID, nume, username, email sau status
  // ─────────────────────────────────────────────
  router.get('/users', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const q = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
      const rawStatus = typeof req.query?.status === 'string' ? req.query.status.trim().toLowerCase() : 'all';
      const statusFilter = ['all', 'unverified', 'pending', 'verified'].includes(rawStatus)
        ? rawStatus
        : 'all';

      const whereClauses = [];
      const params = [];

      if (statusFilter !== 'all') {
        params.push(statusFilter);
        whereClauses.push(`COALESCE(u.student_verification_status, 'unverified') = $${params.length}`);
      }

      if (q) {
        const isNumericId = /^\d+$/.test(q);
        params.push(`%${q}%`);
        const likeIdx = params.length;
        if (isNumericId) {
          params.push(parseInt(q, 10));
          const idIdx = params.length;
          whereClauses.push(
            `(u.id = $${idIdx} OR u.first_name ILIKE $${likeIdx} OR u.last_name ILIKE $${likeIdx} OR u.display_name ILIKE $${likeIdx} OR u.email ILIKE $${likeIdx} OR CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, '')) ILIKE $${likeIdx})`
          );
        } else {
          whereClauses.push(
            `(u.first_name ILIKE $${likeIdx} OR u.last_name ILIKE $${likeIdx} OR u.display_name ILIKE $${likeIdx} OR u.email ILIKE $${likeIdx} OR CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, '')) ILIKE $${likeIdx})`
          );
        }
      }

      const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

      const [countsRes, usersRes] = await Promise.all([
        pool.query(
          `SELECT
             COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE COALESCE(student_verification_status, 'unverified') = 'unverified')::int AS unverified,
             COUNT(*) FILTER (WHERE student_verification_status = 'pending')::int AS pending,
             COUNT(*) FILTER (WHERE student_verification_status = 'verified')::int AS verified
           FROM users`
        ),
        pool.query(
          `SELECT u.id, u.first_name, u.last_name, u.display_name, u.email, u.role,
                  COALESCE(u.student_verification_status, 'unverified') AS student_verification_status,
                  u.created_at
           FROM users u
           ${whereSql}
           ORDER BY
             CASE COALESCE(u.student_verification_status, 'unverified')
               WHEN 'pending' THEN 0
               WHEN 'unverified' THEN 1
               ELSE 2
             END,
             u.id DESC
           LIMIT 150`,
          params
        ),
      ]);

      return res.json({
        counts: countsRes.rows[0] || { total: 0, unverified: 0, pending: 0, verified: 0 },
        users: usersRes.rows,
      });
    } catch (error) {
      console.error('[Verification] Eroare la listarea utilizatorilor pentru verificare manuală:', error);
      return res.status(500).json({ error: 'Eroare server la încărcarea listei de utilizatori.' });
    }
  });

  // ─────────────────────────────────────────────
  // POST /api/verification/manual/:userId  (Admin only)
  // Setează manual statusul de verificare student ('verified' sau 'unverified')
  // ─────────────────────────────────────────────
  router.post('/manual/:userId', [verifyToken, verifyAdmin], async (req, res) => {
    const targetUserId = parseInt(req.params.userId, 10);
    if (isNaN(targetUserId) || targetUserId <= 0) {
      return res.status(400).json({ error: 'ID utilizator invalid.' });
    }

    const nextStatus = req.body?.status === 'unverified' ? 'unverified' : 'verified';
    const adminId = req.user.userId;

    const client = await pool.connect();
    let txOpen = false;
    let imagesToDelete = [];
    let userRow = null;
    let previousStatus = 'unverified';

    try {
      await client.query('BEGIN');
      txOpen = true;

      const userCheck = await client.query(
        `SELECT id, first_name, last_name, display_name, email, role,
                COALESCE(student_verification_status, 'unverified') AS student_verification_status
         FROM users
         WHERE id = $1
         FOR UPDATE`,
        [targetUserId]
      );

      if (userCheck.rowCount === 0) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(404).json({ error: 'Utilizator negăsit.' });
      }

      userRow = userCheck.rows[0];
      previousStatus = userRow.student_verification_status;

      await client.query(
        `UPDATE users SET student_verification_status = $1 WHERE id = $2`,
        [nextStatus, targetUserId]
      );

      if (nextStatus === 'verified') {
        const pendingRes = await client.query(
          `SELECT id, image_url FROM student_id_verifications
           WHERE user_id = $1 AND status = 'pending'
           FOR UPDATE`,
          [targetUserId]
        );
        imagesToDelete = pendingRes.rows.map((r) => r.image_url).filter(Boolean);

        if (pendingRes.rowCount > 0) {
          await client.query(
            `UPDATE student_id_verifications
                SET status = 'approved', image_url = NULL, reviewed_by = $1, updated_at = NOW()
              WHERE user_id = $2 AND status = 'pending'`,
            [adminId, targetUserId]
          );
        }
      }

      await client.query('COMMIT');
      txOpen = false;
      invalidateUserAuthCache(targetUserId);
    } catch (error) {
      if (txOpen) {
        await client.query('ROLLBACK').catch(() => {});
      }
      console.error('[Verification] Eroare la verificarea manuală:', error);
      return res.status(500).json({ error: 'Eroare server la actualizarea statusului de verificare.' });
    } finally {
      client.release();
    }

    // GDPR: ștergem imaginile pending după commit
    for (const img of imagesToDelete) {
      deleteStudentIdFile(img);
    }

    await logAction(
      pool,
      adminId,
      nextStatus === 'verified' ? 'STUDENT_ID_MANUAL_VERIFY' : 'STUDENT_ID_MANUAL_UNVERIFY',
      'user',
      targetUserId,
      {
        previous_status: previousStatus,
        new_status: nextStatus,
      }
    );

    if (nextStatus === 'verified' && previousStatus !== 'verified') {
      try {
        const tokenResult = await pool.query(
          `SELECT pt.token
           FROM push_tokens pt
           JOIN users u ON u.id = pt.user_id
           WHERE pt.user_id = $1
             AND COALESCE((u.notification_preferences->>'verification_updates')::boolean, true) = true
           LIMIT 10`,
          [targetUserId]
        );
        const tokens = tokenResult.rows.map((r) => r.token).filter(Boolean);
        await sendExpoPush(tokens, {
          title: '✅ Cont verificat!',
          body: 'Legitimația ta de student a fost verificată. Acum te poți înscrie la activități!',
          data: { screen: 'NewsFeed' },
        });
      } catch (pushError) {
        console.error('[Verification] Eroare push notificare verificare manuală:', pushError.message);
      }
    }

    return res.json({
      message:
        nextStatus === 'verified'
          ? `Contul #${targetUserId} (${userRow.first_name} ${userRow.last_name}) a fost marcat ca verificat.`
          : `Verificarea contului #${targetUserId} (${userRow.first_name} ${userRow.last_name}) a fost revocată.`,
      user: {
        ...userRow,
        student_verification_status: nextStatus,
      },
    });
  });

  return router;
};
