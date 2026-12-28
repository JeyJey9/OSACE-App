const express = require('express');
const router = express.Router();
const path = require('path');
const jwt = require('jsonwebtoken');
const argon2 = require('argon2');
const { uploadAvatar, UPLOAD_DIRECTORY, validateImageMagicBytes, safeUnlink } = require('../../config/multer');
const { getCurrentAcademicYear, parseYearParam, parsePeriodParams } = require('../../utils/academicYear');
const { invalidateUserAuthCache } = require('../../utils/authCache');
const { enrichUsersWithCosmetics, resolveShowcaseBadges } = require('../Cosmetics/cosmetics.service');

const { 
  checkBadgesOnProfileView, 
  checkBadgesOnAvatarUpload, 
  checkBadgesOnProfileEdit 
} = require('../Badge/badge.service');

let ensureTutorialColumnPromise = null;
async function ensureTutorialColumn(pool) {
  if (!ensureTutorialColumnPromise) {
    ensureTutorialColumnPromise = pool
      .query(
        `ALTER TABLE users
           ADD COLUMN IF NOT EXISTS has_completed_tutorial BOOLEAN NOT NULL DEFAULT false;`
      )
      .catch((err) => {
        ensureTutorialColumnPromise = null;
        throw err;
      });
  }
  return ensureTutorialColumnPromise;
}

async function getUserPeriodMetrics(pool, userId, periodFilter) {
  const hasPeriod = Boolean(periodFilter && periodFilter.start && periodFilter.end);
  const eventCond = hasPeriod ? 'AND e.start_time >= $2 AND e.start_time < $3' : '';
  const contribCond = hasPeriod ? 'AND sc.created_at >= $2 AND sc.created_at < $3' : '';

  const query = `
    WITH att_by_user AS (
      SELECT
        ea.user_id,
        SUM(COALESCE(ea.awarded_hours, e.duration_hours * COALESCE(e.hours_multiplier, 1), 0)) AS hours,
        COUNT(ea.event_id) AS cnt
      FROM event_attendance ea
      JOIN events e ON ea.event_id = e.id
      WHERE ea.confirmation_status = 'attended'
        ${eventCond}
      GROUP BY ea.user_id
    ),
    sc_by_user AS (
      SELECT
        sc.user_id,
        SUM(sc.awarded_hours) AS hours,
        COUNT(sc.id) AS cnt
      FROM special_contributions sc
      WHERE sc.status = 'approved'
        ${contribCond}
      GROUP BY sc.user_id
    ),
    ranked AS (
      SELECT
        u.id,
        ROW_NUMBER() OVER (
          ORDER BY
            (COALESCE(a.hours, 0) + COALESCE(s.hours, 0)) DESC,
            (COALESCE(a.cnt, 0) + COALESCE(s.cnt, 0)) DESC
        )::int AS rnk
      FROM users u
      LEFT JOIN att_by_user a ON u.id = a.user_id
      LEFT JOIN sc_by_user s ON u.id = s.user_id
      WHERE u.role != 'admin'
        AND (COALESCE(a.hours, 0) + COALESCE(s.hours, 0)) > 0
    ),
    target_events AS (
      SELECT
        COUNT(ea.event_id)::int AS events_count,
        COALESCE(SUM(COALESCE(ea.awarded_hours, e.duration_hours * COALESCE(e.hours_multiplier, 1), 0)), 0)::float AS event_hours,
        COALESCE(SUM(CASE WHEN e.category = 'social' THEN COALESCE(ea.awarded_hours, e.duration_hours * COALESCE(e.hours_multiplier, 1), 0) ELSE 0 END), 0)::float AS social,
        COALESCE(SUM(CASE WHEN e.category = 'proiect' THEN COALESCE(ea.awarded_hours, e.duration_hours * COALESCE(e.hours_multiplier, 1), 0) ELSE 0 END), 0)::float AS proiect,
        COALESCE(SUM(CASE WHEN e.category = 'sedinta' THEN COALESCE(ea.awarded_hours, e.duration_hours * COALESCE(e.hours_multiplier, 1), 0) ELSE 0 END), 0)::float AS sedinta
      FROM event_attendance ea
      JOIN events e ON ea.event_id = e.id
      WHERE ea.user_id = $1
        AND ea.confirmation_status = 'attended'
        ${eventCond}
    ),
    target_contrib AS (
      SELECT
        COALESCE(SUM(sc.awarded_hours), 0)::float AS contributie,
        COUNT(sc.id)::int AS contrib_count
      FROM special_contributions sc
      WHERE sc.user_id = $1 AND sc.status = 'approved'
        ${contribCond}
    )
    SELECT
      (SELECT rnk FROM ranked WHERE id = $1) AS rank,
      te.events_count,
      tc.contrib_count,
      (te.event_hours + tc.contributie)::float AS total_hours,
      te.social,
      te.proiect,
      te.sedinta,
      tc.contributie
    FROM target_events te, target_contrib tc;
  `;

  const params = hasPeriod ? [userId, periodFilter.start, periodFilter.end] : [userId];
  const res = await pool.query(query, params);
  const row = res.rows[0] || {};
  return {
    rank: row.rank || null,
    events_count: parseInt(row.events_count, 10) || 0,
    total_hours: parseFloat(row.total_hours) || 0,
    hours_by_category: {
      social: parseFloat(row.social) || 0,
      proiect: parseFloat(row.proiect) || 0,
      sedinta: parseFloat(row.sedinta) || 0,
      contributie: parseFloat(row.contributie) || 0,
    },
  };
}

module.exports = (pool, verifyToken) => {


  // Traseul: /me (Profilul TĂU) — suportă ?year=...&month=...
  router.get('/me', verifyToken, async (req, res) => {
    try {
      await ensureTutorialColumn(pool);
      const periodFilter = parsePeriodParams(req.query.year ?? 'all', req.query.month);
      const userResult = await pool.query(
        `SELECT u.id, u.display_name, u.first_name, u.last_name, u.email, u.role, u.created_at, u.avatar_url, u.student_verification_status,
                u.profile_background_key, pb.image_url AS profile_background_url, pb.name AS profile_background_name,
                u.avatar_frame_key, u.profile_title_key, u.profile_theme_key, u.profile_effect_key, u.pinned_badge_ids,
                COALESCE(u.has_completed_tutorial, false) AS has_completed_tutorial
         FROM users u
         LEFT JOIN profile_backgrounds pb ON pb.key = u.profile_background_key AND pb.is_active = true
         WHERE u.id = $1`,
        [req.user.userId]
      );

      if (userResult.rows.length === 0) {
        return res.status(404).json({ error: 'Utilizator negăsit.' });
      }

      const userRow = userResult.rows[0];
      const [metrics, showcaseBadges] = await Promise.all([
        getUserPeriodMetrics(pool, req.user.userId, periodFilter),
        resolveShowcaseBadges(pool, req.user.userId, userRow.pinned_badge_ids),
      ]);
      await enrichUsersWithCosmetics(pool, userRow, { includeFullProfile: true });
      res.json({
        ...userRow,
        showcase_badges: showcaseBadges,
        ...metrics,
      });
    } catch (error) {
      console.error('Eroare la preluarea profilului:', error);
      res.status(500).json({ error: 'Eroare server la preluarea profilului.' });
    }
  });

  // Traseul: /my-events (Neschimbat)
  router.get('/my-events', verifyToken, async (req, res) => {
  	const userId = req.user.userId;
  	try {
  	  const result = await pool.query(
  	  	`SELECT e.id, e.title, e.description, e.start_time, e.end_time, e.location, e.category,
  	  	        e.duration_hours, COALESCE(e.hours_multiplier, 1)::float AS hours_multiplier,
  	  	        ea.confirmation_status, ea.confirmed_at
  	  	 FROM events e
  	  	 JOIN event_attendance ea ON e.id = ea.event_id
  	  	 WHERE ea.user_id = $1 AND e.end_time > NOW()
  	  	 ORDER BY e.start_time ASC`,
  	  	[userId]
  	  );
  	  res.json(result.rows);
  	} catch (error) {
  	  console.error('Eroare la preluarea evenimentelor viitoare ale utilizatorului:', error);
  	  res.status(500).json({ error: 'Eroare server la preluarea evenimentelor.' });
  	}
  });
  
  // Traseul: /my-past-events — Optional ?year=2025|all &month=1..12|all
  router.get('/my-past-events', verifyToken, async (req, res) => {
    const userId = req.user.userId;
    const periodFilter = parsePeriodParams(req.query.year ?? 'all', req.query.month);
    try {
      let query, params;
      if (periodFilter) {
        query = `SELECT e.id, e.title, e.start_time, e.end_time, e.location, e.duration_hours,
                COALESCE(e.hours_multiplier, 1)::float AS hours_multiplier, e.category, 
                ea.confirmation_status, ea.awarded_hours 
         FROM events e
         JOIN event_attendance ea ON e.id = ea.event_id
         WHERE ea.user_id = $1 
           AND e.end_time <= NOW()
           AND (ea.confirmation_status = 'attended' OR (ea.confirmation_status = 'checked_in' AND ea.check_in_time IS NOT NULL))
           AND e.start_time >= $2 AND e.start_time < $3
         ORDER BY e.start_time DESC`;
        params = [userId, periodFilter.start, periodFilter.end];
      } else {
        query = `SELECT e.id, e.title, e.start_time, e.end_time, e.location, e.duration_hours,
                COALESCE(e.hours_multiplier, 1)::float AS hours_multiplier, e.category, 
                ea.confirmation_status, ea.awarded_hours 
         FROM events e
         JOIN event_attendance ea ON e.id = ea.event_id
         WHERE ea.user_id = $1 
           AND e.end_time <= NOW()
           AND (ea.confirmation_status = 'attended' OR (ea.confirmation_status = 'checked_in' AND ea.check_in_time IS NOT NULL))
         ORDER BY e.start_time DESC`;
        params = [userId];
      }
      const result = await pool.query(query, params);
      res.json(result.rows);
    } catch (error) {
      console.error('Eroare la preluarea istoricului:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // Traseul: /all-past-events — Optional ?year=2025 or ?year=all &month=1..12|all
  router.get('/all-past-events', verifyToken, async (req, res) => {
    const userId = req.user.userId;
    const periodFilter = parsePeriodParams(req.query.year ?? 'all', req.query.month);
    try {
      let query, params;
      if (periodFilter) {
        query = `SELECT e.id, e.title, e.start_time, e.end_time, e.location, e.duration_hours,
                COALESCE(e.hours_multiplier, 1)::float AS hours_multiplier, e.category, 
                ea.confirmation_status, ea.awarded_hours 
         FROM events e
         LEFT JOIN event_attendance ea
           ON e.id = ea.event_id
          AND ea.user_id = $1
          AND (ea.confirmation_status = 'attended' OR (ea.confirmation_status = 'checked_in' AND ea.check_in_time IS NOT NULL))
         WHERE e.end_time <= NOW()
           AND e.start_time >= $2 AND e.start_time < $3
         ORDER BY e.start_time DESC`;
        params = [userId, periodFilter.start, periodFilter.end];
      } else {
        query = `SELECT e.id, e.title, e.start_time, e.end_time, e.location, e.duration_hours,
                COALESCE(e.hours_multiplier, 1)::float AS hours_multiplier, e.category, 
                ea.confirmation_status, ea.awarded_hours 
         FROM events e
         LEFT JOIN event_attendance ea
           ON e.id = ea.event_id
          AND ea.user_id = $1
          AND (ea.confirmation_status = 'attended' OR (ea.confirmation_status = 'checked_in' AND ea.check_in_time IS NOT NULL))
         WHERE e.end_time <= NOW()
         ORDER BY e.start_time DESC`;
        params = [userId];
      }
      const result = await pool.query(query, params);
      res.json(result.rows);
    } catch (error) {
      console.error('Eroare la preluarea tuturor evenimentelor trecute:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // Ruta pentru a prelua badge-urile câștigate
  router.get('/my-badges', verifyToken, async (req, res) => {
    const userId = req.user.userId;
    try {
      const query = `
        SELECT
          b.id,
          b.name,
          b.description,
          b.icon_name,
          b.key,
          ub.earned_at,
          ub.period_label
        FROM
          user_badges ub
        JOIN
          badges b ON ub.badge_id = b.id
        WHERE
          ub.user_id = $1
        ORDER BY
          ub.earned_at DESC; -- Afișăm cele mai recente badge-uri primele
      `;
      const result = await pool.query(query, [userId]);
      res.json(result.rows);
    } catch (error) {
      console.error(`Eroare la preluarea badge-urilor pentru utilizatorul ${userId}:`, error);
      res.status(500).json({ error: 'Eroare server la preluarea badge-urilor.' });
    }
  });


  // PUT /me (Schimbare nume)
  router.put('/me', verifyToken, async (req, res) => {
    const { display_name, first_name, last_name } = req.body || {};
    const userId = req.user.userId;

    if (typeof display_name !== 'string' || typeof first_name !== 'string' || typeof last_name !== 'string') {
      return res.status(400).json({ error: 'Toate câmpurile numelui sunt obligatorii.' });
    }

    const cleanDisplay = display_name.trim();
    const cleanFirst = first_name.trim();
    const cleanLast = last_name.trim();
    if (!cleanDisplay || !cleanFirst || !cleanLast) {
      return res.status(400).json({ error: 'Toate câmpurile numelui sunt obligatorii.' });
    }

    try {
      const result = await pool.query(
        'UPDATE users SET display_name = $1, first_name = $2, last_name = $3 WHERE id = $4 RETURNING id, display_name, first_name, last_name, email, role, avatar_url',
        [cleanDisplay, cleanFirst, cleanLast, userId]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Utilizator negăsit.' });
      }
      invalidateUserAuthCache(userId);
      checkBadgesOnProfileEdit(req.user.userId, pool);
      res.status(200).json({ 
        message: 'Profilul a fost actualizat cu succes!',
        user: result.rows[0] 
      });
    } catch (error) {
      console.error('Eroare la actualizarea profilului:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // PUT /password (Schimbare parolă + revocare sesiuni vechi)
  router.put('/password', verifyToken, async (req, res) => {
  	const { oldPassword, newPassword } = req.body || {};
  	const userId = req.user.userId;

  	if (typeof oldPassword !== 'string' || typeof newPassword !== 'string' || !oldPassword || !newPassword) {
  	  return res.status(400).json({ error: 'Parola veche și parola nouă sunt obligatorii.' });
  	}
  	if (newPassword.length < 8) {
  	  return res.status(400).json({ error: 'Parola nouă trebuie să aibă cel puțin 8 caractere.' });
  	}

  	try {
  	  const userResult = await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
  	  if (userResult.rows.length === 0) {
  	  	return res.status(404).json({ error: 'Utilizator negăsit.' });
  	  }
  	  const storedHash = userResult.rows[0].password_hash;

  	  const isOldPasswordValid = await argon2.verify(storedHash, oldPassword);
  	  if (!isOldPasswordValid) {
  	  	return res.status(401).json({ error: 'Parola veche este incorectă.' });
  	  }

  	  const newPasswordHash = await argon2.hash(newPassword);

  	  const updatedUser = await pool.query(
  	  	`UPDATE users
  	  	 SET password_hash = $1,
  	  	     token_version = COALESCE(token_version, 1) + 1
  	  	 WHERE id = $2
  	  	 RETURNING id, role, display_name, token_version`,
  	  	[newPasswordHash, userId]
  	  );
  	  invalidateUserAuthCache(userId);

  	  const u = updatedUser.rows[0];
  	  const newToken = jwt.sign(
  	  	{
  	  	  userId: u.id,
  	  	  role: u.role,
  	  	  displayName: u.display_name,
  	  	  tv: u.token_version || 1,
  	  	},
  	  	process.env.JWT_SECRET,
  	  	{ expiresIn: '30d' }
  	  );

  	  checkBadgesOnProfileEdit(req.user.userId, pool);
  	  res.status(200).json({
  	  	message: 'Parola a fost schimbată cu succes!',
  	  	token: newToken,
  	  });

  	} catch (error) {
  	  console.error('Eroare la schimbarea parolei:', error);
  	  res.status(500).json({ error: 'Eroare server la schimbarea parolei.' });
  	}
  });

  // Traseul: /push-token (Neschimbat)
  router.post('/push-token', verifyToken, async (req, res) => {
  	const { token } = req.body;
  	const userId = req.user.userId;
  	if (!token) return res.status(400).json({ error: 'Token lipsă.' });

  	try {
  	  await pool.query(
  	  	`INSERT INTO push_tokens (user_id, token) VALUES ($1, $2)
  	  	 ON CONFLICT (token) DO UPDATE SET user_id = $1, created_at = NOW()`,
  	  	[userId, token]
  	  );
  	  res.status(200).json({ message: 'Token înregistrat.' });
  	} catch (error) {
  	  console.error('Eroare la salvarea push token:', error);
  	  res.status(500).json({ error: 'Eroare server la salvarea token-ului.' });
  	}
  });

  // POST /avatar (Upload avatar)
  router.post(
  	'/avatar', 
  	[verifyToken, uploadAvatar.single('avatar')],
  	async (req, res) => {
  	  if (!req.file) {
  	  	return res.status(400).json({ error: 'Niciun fișier încărcat sau format invalid (doar imagini sub 2MB).' });
  	  }
  	  if (!validateImageMagicBytes(req.file.path)) {
  	  	return res.status(400).json({ error: 'Fișierul încărcat nu este o imagine validă.' });
  	  }

  	  const userId = req.user.userId;
  	  const avatarUrlPath = `/uploads/avatars/${req.file.filename}`;
  	  try {
  	  	const oldData = await pool.query('SELECT avatar_url FROM users WHERE id = $1', [userId]);
  	  	const oldAvatarPath = oldData.rows[0]?.avatar_url;
  	  	const result = await pool.query(
  	  	  'UPDATE users SET avatar_url = $1 WHERE id = $2 RETURNING avatar_url',
  	  	  [avatarUrlPath, userId]
  	  	);
  	  	if (oldAvatarPath && oldAvatarPath.includes('/uploads/avatars/')) {
  	  	  const oldFilename = path.basename(oldAvatarPath.split('?')[0]);
  	  	  const localPath = path.join(UPLOAD_DIRECTORY, 'avatars', oldFilename);
  	  	  if (localPath !== req.file.path) {
  	  	  	safeUnlink(localPath);
  	  	  }
  	  	}
  	  	const newAvatarUrl = result.rows[0].avatar_url;
  	  	checkBadgesOnAvatarUpload(userId, pool);
  	  	res.status(200).json({ 
  	  	  message: 'Avatar încărcat cu succes!',
  	  	  avatar_url: newAvatarUrl 
  	  	});
  	  } catch (error) {
  	  	safeUnlink(req.file.path);
  	  	console.error('Eroare la salvarea avatarului în DB:', error);
  	  	res.status(500).json({ error: 'Eroare server la actualizarea avatarului.' });
  	  }
  	}
  );

  // DELETE /me (Ștergere cont)
  router.delete('/me', verifyToken, async (req, res) => {
  	const userId = req.user.userId;
  	console.log(`[DELETE ACCOUNT] Utilizatorul ${userId} a inițiat ștergerea contului.`);
  	try {
  	  const deleteResult = await pool.query("DELETE FROM users WHERE id = $1 RETURNING email", [userId]);
  	  if (deleteResult.rowCount === 0) {
  	  	return res.status(404).json({ error: 'Utilizatorul nu a fost găsit.' });
  	  }
  	  invalidateUserAuthCache(userId);
  	  console.log(`[DELETE SUCCESS] Utilizatorul ${deleteResult.rows[0].email} (ID: ${userId}) a fost șters.`);
  	  res.status(200).json({ message: 'Contul tău a fost șters cu succes.' });
  	} catch (err) {
  	  console.error(`Eroare la ștergerea contului pentru user ${userId}:`, err);
  	  res.status(500).json({ error: 'Eroare server la ștergerea contului.' });
  	}
  });

  // DELETE /push-token/delete (Ștergere push token)
  router.post('/push-token/delete', verifyToken, async (req, res) => {
  	const { token } = req.body;
  	const userId = req.user.userId;

  	if (!token) {
  	  return res.status(400).json({ error: 'Token lipsă.' });
  	}

  	try {
  	  const deleteResult = await pool.query(
  	  	'DELETE FROM push_tokens WHERE token = $1 AND user_id = $2',
  	  	[token, userId]
  	  );

  	  if (deleteResult.rowCount > 0) {
  	  	console.log(`[Logout] Token-ul ${token.substring(0, 15)}... a fost șters pentru user-ul ${userId}`);
  	  	res.status(200).json({ message: 'Token de-înregistrat cu succes.' });
  	  } else {
  	  	console.log(`[Logout] Token-ul ${token.substring(0, 15)}... nu a fost găsit pentru user-ul ${userId}`);
  	  	res.status(404).json({ message: 'Token-ul nu a fost găsit sau nu aparține acestui utilizator.' });
  	  }
  	  
  	} catch (error) {
  	  console.error('Eroare la ștergerea push token:', error);
  	  res.status(500).json({ error: 'Eroare server la ștergerea token-ului.' });
  	}
  });

  // Traseu: GET /api/profile/:id/badges (Badge-urile PUBLICE ale altcuiva)
router.get('/:id/badges', verifyToken, async (req, res) => {
  const { id } = req.params; // ID-ul utilizatorului pe care îl vizualizăm

  // Verificăm dacă ID-ul este un număr valid
  if (isNaN(id)) {
    return res.status(400).json({ error: 'ID utilizator invalid.' });
  }

  try {
    const query = `
      SELECT
        b.id,
        b.name,
        b.description,
        b.icon_name,
        b.key,
        ub.earned_at,
        ub.period_label
      FROM
        user_badges ub
      JOIN
        badges b ON ub.badge_id = b.id
      WHERE
        ub.user_id = $1
      ORDER BY
        ub.earned_at DESC;
    `;
    const result = await pool.query(query, [id]);
    res.json(result.rows);
  } catch (error) {
    console.error(`Eroare la preluarea badge-urilor pentru utilizatorul ${id}:`, error);
    res.status(500).json({ error: 'Eroare server la preluarea badge-urilor.' });
  }
});

  // GET /my-data — GDPR full data export (optional ?year=2025|all)
  router.get('/my-data', verifyToken, async (req, res) => {
    const userId = req.user.userId;
    const periodFilter = parsePeriodParams(req.query.year ?? 'all', req.query.month);
    const hasPeriod = Boolean(periodFilter && periodFilter.start && periodFilter.end);
    const periodParams = hasPeriod ? [userId, periodFilter.start, periodFilter.end] : [userId];

    try {
      const [userResult, eventsResult, contribResult, badgesResult] = await Promise.all([
        pool.query(
          `SELECT id, display_name, first_name, last_name, email, role,
                  student_verification_status, created_at
           FROM users WHERE id = $1`,
          [userId]
        ),
        pool.query(
          `SELECT e.title, e.start_time, e.end_time, e.category, e.location,
                  ea.confirmation_status, ea.awarded_hours, ea.created_at AS registered_at
           FROM event_attendance ea
           JOIN events e ON e.id = ea.event_id
           WHERE ea.user_id = $1
             ${hasPeriod ? 'AND e.start_time >= $2 AND e.start_time < $3' : ''}
           ORDER BY e.start_time DESC`,
          periodParams
        ),
        pool.query(
          `SELECT title, description, awarded_hours, created_at
           FROM special_contributions
           WHERE user_id = $1 AND status = 'approved'
             ${hasPeriod ? 'AND created_at >= $2 AND created_at < $3' : ''}
           ORDER BY created_at DESC`,
          periodParams
        ),
        pool.query(
          `SELECT b.name, b.description, b.icon_name, ub.earned_at, ub.period_label
           FROM user_badges ub
           JOIN badges b ON b.id = ub.badge_id
           WHERE ub.user_id = $1
             ${hasPeriod ? 'AND ub.earned_at >= $2 AND ub.earned_at < $3' : ''}
           ORDER BY ub.earned_at DESC`,
          periodParams
        ),
      ]);
      res.json({
        exported_at: new Date().toISOString(),
        period: hasPeriod
          ? {
              year: String(req.query.year),
              label: periodFilter.label,
              start: periodFilter.start,
              end: periodFilter.end,
            }
          : { year: 'all', label: 'Toată perioada' },
        user: userResult.rows[0],
        events_attended: eventsResult.rows,
        special_contributions: contribResult.rows,
        badges: badgesResult.rows,
      });
    } catch (err) {
      console.error('[DataExport] Eroare:', err);
      res.status(500).json({ error: 'Eroare server la exportul datelor.' });
    }
  });

  // GET /notification-preferences
  router.get('/notification-preferences', verifyToken, async (req, res) => {
    const userId = req.user.userId;
    try {
      const result = await pool.query(
        `SELECT notification_preferences FROM users WHERE id = $1`, [userId]
      );
      const prefs = result.rows[0]?.notification_preferences || {};
      res.json({
        event_announcements: prefs.event_announcements !== false,
        verification_updates: prefs.verification_updates !== false,
        faculty_news: prefs.faculty_news === true, // OFF by default (opt-in)
      });
    } catch (err) {
      console.error('[NotifPrefs] Eroare:', err);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // PUT /notification-preferences
  router.put('/notification-preferences', verifyToken, async (req, res) => {
    const userId = req.user.userId;
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const patch = {};
    for (const key of ['event_announcements', 'verification_updates', 'faculty_news']) {
      if (typeof body[key] === 'boolean') {
        patch[key] = body[key];
      }
    }
    try {
      const result = await pool.query(
        `UPDATE users
         SET notification_preferences = COALESCE(notification_preferences, '{}'::jsonb) || $1::jsonb
         WHERE id = $2
         RETURNING notification_preferences`,
        [JSON.stringify(patch), userId]
      );
      const prefs = result.rows[0]?.notification_preferences || {};
      res.json({
        success: true,
        preferences: {
          event_announcements: prefs.event_announcements !== false,
          verification_updates: prefs.verification_updates !== false,
          faculty_news: prefs.faculty_news === true,
        },
      });
    } catch (err) {
      console.error('[NotifPrefs] Eroare:', err);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // Traseu: GET /api/profile/my-available-years (trebuie declarat înainte de /:id)
  router.get('/my-available-years', verifyToken, async (req, res) => {
    const userId = req.user.userId;
    try {
      const result = await pool.query(`
        SELECT DISTINCT
          CASE 
            WHEN EXTRACT(MONTH FROM date_val) >= 9 THEN EXTRACT(YEAR FROM date_val)
            ELSE EXTRACT(YEAR FROM date_val) - 1
          END AS start_year
        FROM (
          SELECT e.start_time AS date_val 
          FROM event_attendance ea 
          JOIN events e ON ea.event_id = e.id 
          WHERE ea.user_id = $1 
            AND e.end_time <= NOW()
            AND (ea.confirmation_status = 'attended' OR (ea.confirmation_status = 'checked_in' AND ea.check_in_time IS NOT NULL))
          UNION ALL
          SELECT sc.created_at AS date_val 
          FROM special_contributions sc
          WHERE sc.user_id = $1 AND sc.status = 'approved'
        ) combined_dates
        WHERE date_val IS NOT NULL
        ORDER BY start_year DESC
      `, [userId]);

      const years = result.rows
        .filter(r => r.start_year !== null && !isNaN(parseInt(r.start_year, 10)))
        .map(r => {
          const sy = parseInt(r.start_year, 10);
          return { startYear: sy, label: `${sy}-${sy + 1}` };
        });

      res.json(years);
    } catch (error) {
      console.error('Eroare la preluarea anilor disponibili pentru profilul personal:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // Traseu: GET /api/profile/backgrounds (catalogul fundalurilor + ce e deblocat pentru userul curent)
  router.get('/backgrounds', verifyToken, async (req, res) => {
    const userId = req.user.userId;
    try {
      const [userRes, bgRes] = await Promise.all([
        pool.query('SELECT profile_background_key FROM users WHERE id = $1', [userId]),
        pool.query(
          `SELECT pb.key, pb.name, pb.description, pb.image_url, pb.accent_color,
                  (upb.user_id IS NOT NULL) AS unlocked, upb.unlocked_at
           FROM profile_backgrounds pb
           LEFT JOIN user_profile_backgrounds upb
             ON upb.background_key = pb.key AND upb.user_id = $1
           WHERE pb.is_active = true
             AND COALESCE(pb.unlock_type, '') <> 'shop'
             AND COALESCE(pb.image_url, '') <> ''
           ORDER BY pb.sort_order ASC, pb.created_at ASC`,
          [userId]
        ),
      ]);

      res.json({
        active_key: userRes.rows[0]?.profile_background_key || null,
        backgrounds: bgRes.rows,
      });
    } catch (error) {
      console.error('Eroare la preluarea fundalurilor de profil:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // Traseu: PUT /api/profile/background (echipare sau resetare fundal de profil)
  router.put('/background', verifyToken, async (req, res) => {
    const userId = req.user.userId;
    const rawKey = req.body?.background_key;
    const key = rawKey ? String(rawKey).trim() : null;

    try {
      if (!key) {
        await pool.query('UPDATE users SET profile_background_key = NULL WHERE id = $1', [userId]);
        return res.json({
          success: true,
          profile_background_key: null,
          profile_background_url: null,
          profile_background_name: null,
        });
      }

      const bgCheck = await pool.query(
        'SELECT key, name, image_url FROM profile_backgrounds WHERE key = $1 AND is_active = true',
        [key]
      );
      if (bgCheck.rows.length === 0) {
        return res.status(404).json({ error: 'Fundalul selectat nu există.' });
      }

      const unlockCheck = await pool.query(
        'SELECT 1 FROM user_profile_backgrounds WHERE user_id = $1 AND background_key = $2',
        [userId, key]
      );
      if (unlockCheck.rowCount === 0) {
        return res.status(403).json({ error: 'Nu ai deblocat încă acest fundal.' });
      }

      const bg = bgCheck.rows[0];
      await pool.query('UPDATE users SET profile_background_key = $1 WHERE id = $2', [bg.key, userId]);

      res.json({
        success: true,
        profile_background_key: bg.key,
        profile_background_url: bg.image_url,
        profile_background_name: bg.name,
      });
    } catch (error) {
      console.error('Eroare la actualizarea fundalului de profil:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // Ruta dinamică /:id (Profilul PUBLIC al altcuiva)
  // Query params: ?year=2025|all &month=1..12|all, default = current academic year
  router.get('/:id', verifyToken, async (req, res) => {
    const { id } = req.params; 

    if (isNaN(id)) {
      return res.status(400).json({ error: 'ID utilizator invalid.' });
    }

    const periodFilter = parsePeriodParams(req.query.year, req.query.month);

    try {
      const result = await pool.query(
        `SELECT u.id, u.display_name, u.first_name, u.last_name, u.avatar_url, u.role, u.created_at,
                u.profile_background_key, pb.image_url AS profile_background_url, pb.name AS profile_background_name,
                u.avatar_frame_key, u.profile_title_key, u.profile_theme_key, u.profile_effect_key, u.pinned_badge_ids
         FROM users u
         LEFT JOIN profile_backgrounds pb ON pb.key = u.profile_background_key AND pb.is_active = true
         WHERE u.id = $1`,
        [id]
      );

      if (result.rows.length === 0) return res.status(404).json({ error: 'Utilizator negăsit.' });

      const userRow = result.rows[0];
      const [metrics, showcaseBadges] = await Promise.all([
        getUserPeriodMetrics(pool, id, periodFilter),
        resolveShowcaseBadges(pool, id, userRow.pinned_badge_ids),
      ]);
      await enrichUsersWithCosmetics(pool, userRow, { includeFullProfile: true });

      if (req.user.userId != req.params.id) { 
        checkBadgesOnProfileView(req.user.userId, pool);
      }
      res.json({
        ...userRow,
        showcase_badges: showcaseBadges,
        ...metrics,
      });

    } catch (error) {
      console.error(`Eroare preluare profil public:`, error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  router.get('/:id/contributions', verifyToken, async (req, res) => {
    const { id } = req.params;
    if (isNaN(id)) return res.status(400).json({ error: 'ID invalid' });

    const periodFilter = parsePeriodParams(req.query.year ?? 'all', req.query.month);

    try {
      let query, params;
      if (periodFilter) {
        query = `
          SELECT c.*, 
                 coord.display_name as coord_name, coord.first_name as coord_first, coord.last_name as coord_last
          FROM special_contributions c
          LEFT JOIN users coord ON c.coordinator_id = coord.id
          WHERE c.user_id = $1 AND c.status = 'approved'
            AND c.created_at >= $2 AND c.created_at < $3
          ORDER BY c.created_at DESC
        `;
        params = [id, periodFilter.start, periodFilter.end];
      } else {
        query = `
          SELECT c.*, 
                 coord.display_name as coord_name, coord.first_name as coord_first, coord.last_name as coord_last
          FROM special_contributions c
          LEFT JOIN users coord ON c.coordinator_id = coord.id
          WHERE c.user_id = $1 AND c.status = 'approved'
          ORDER BY c.created_at DESC
        `;
        params = [id];
      }
      const result = await pool.query(query, params);
      res.json(result.rows);
    } catch (error) {
      console.error('Eroare la preluarea contribuțiilor:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // Traseu: GET /api/profile/:id/past-events (Activitățile PUBLICE ale altcuiva - doar unde a fost confirmat prezent)
  router.get('/:id/past-events', verifyToken, async (req, res) => {
    const { id } = req.params;
    if (isNaN(id)) return res.status(400).json({ error: 'ID invalid' });

    const periodFilter = parsePeriodParams(req.query.year ?? 'all', req.query.month);

    try {
      let query, params;
      if (periodFilter) {
        query = `
          SELECT e.id, e.title, e.start_time, e.end_time, e.location, e.duration_hours,
                 COALESCE(e.hours_multiplier, 1)::float AS hours_multiplier, e.category, 
                 ea.confirmation_status, ea.awarded_hours, ea.confirmed_at
          FROM events e
          JOIN event_attendance ea ON e.id = ea.event_id
          WHERE ea.user_id = $1 
            AND e.end_time <= NOW()
            AND (ea.confirmation_status = 'attended' OR (ea.confirmation_status = 'checked_in' AND ea.check_in_time IS NOT NULL))
            AND e.start_time >= $2 AND e.start_time < $3
          ORDER BY e.start_time DESC
        `;
        params = [id, periodFilter.start, periodFilter.end];
      } else {
        query = `
          SELECT e.id, e.title, e.start_time, e.end_time, e.location, e.duration_hours,
                 COALESCE(e.hours_multiplier, 1)::float AS hours_multiplier, e.category, 
                 ea.confirmation_status, ea.awarded_hours, ea.confirmed_at
          FROM events e
          JOIN event_attendance ea ON e.id = ea.event_id
          WHERE ea.user_id = $1 
            AND e.end_time <= NOW()
            AND (ea.confirmation_status = 'attended' OR (ea.confirmation_status = 'checked_in' AND ea.check_in_time IS NOT NULL))
          ORDER BY e.start_time DESC
        `;
        params = [id];
      }
      const result = await pool.query(query, params);
      res.json(result.rows);
    } catch (error) {
      console.error(`Eroare la preluarea activităților pentru user ${id}:`, error);
      res.status(500).json({ error: 'Eroare server la preluarea activităților.' });
    }
  });

  // Traseu: GET /api/profile/:id/available-years (Ani universitari cu activitate pentru profil public)
  router.get('/:id/available-years', verifyToken, async (req, res) => {
    const { id } = req.params;
    const targetUserId = id === 'me' ? req.user.userId : id;
    if (isNaN(targetUserId)) return res.status(400).json({ error: 'ID invalid' });

    try {
      const result = await pool.query(`
        SELECT DISTINCT
          CASE 
            WHEN EXTRACT(MONTH FROM date_val) >= 9 THEN EXTRACT(YEAR FROM date_val)
            ELSE EXTRACT(YEAR FROM date_val) - 1
          END AS start_year
        FROM (
          SELECT e.start_time AS date_val 
          FROM event_attendance ea 
          JOIN events e ON ea.event_id = e.id 
          WHERE ea.user_id = $1 
            AND e.end_time <= NOW()
            AND (ea.confirmation_status = 'attended' OR (ea.confirmation_status = 'checked_in' AND ea.check_in_time IS NOT NULL))
          UNION ALL
          SELECT sc.created_at AS date_val 
          FROM special_contributions sc
          WHERE sc.user_id = $1 AND sc.status = 'approved'
        ) combined_dates
        WHERE date_val IS NOT NULL
        ORDER BY start_year DESC
      `, [targetUserId]);

      const years = result.rows
        .filter(r => r.start_year !== null && !isNaN(parseInt(r.start_year, 10)))
        .map(r => {
          const sy = parseInt(r.start_year, 10);
          return { startYear: sy, label: `${sy}-${sy + 1}` };
        });

      res.json(years);
    } catch (error) {
      console.error(`Eroare la preluarea anilor disponibili pentru user ${id}:`, error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // Marchează tutorialul inițial ca finalizat pentru contul curent
  router.post('/tutorial-completed', verifyToken, async (req, res) => {
    try {
      await ensureTutorialColumn(pool);
      await pool.query(
        'UPDATE users SET has_completed_tutorial = true WHERE id = $1',
        [req.user.userId]
      );
      return res.json({ success: true, has_completed_tutorial: true });
    } catch (error) {
      console.error('Eroare la salvarea statusului tutorialului:', error);
      return res.status(500).json({ error: 'Eroare server.' });
    }
  });
  
  return router;
};