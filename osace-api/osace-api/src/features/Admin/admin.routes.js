const express = require('express');
const path = require('path');
const router = express.Router();
const { STATS_QUERY, buildStatsQuery, USER_DETAILS_QUERY } = require('./admin.queries');
const { logAction } = require('../../utils/auditLog');
const { getCurrentAcademicYear, parsePeriodParams, getPreviousMonthBounds } = require('../../utils/academicYear');
const { invalidateUserAuthCache } = require('../../utils/authCache');
const { sendExpoPush } = require('../../utils/expoPush');
const { uploadBackground, validateImageMagicBytes, safeUnlink, UPLOAD_DIRECTORY } = require('../../config/multer');
const {
  invalidateUserBadgeCache,
  clearBadgeCache,
  awardBadge,
  checkBadgesOnConfirmation,
  checkAttendanceStatsBadges,
  checkBadgesOnRoleChange,
} = require('../Badge/badge.service');

const ALLOWED_PERMISSIONS = new Set([
  'CAN_CREATE_EVENTS',
  'CAN_EDIT_EVENTS',
  'CAN_DELETE_EVENTS',
  'CAN_SCAN_QR_ANYWHERE',
  'CAN_MANAGE_PARTICIPANTS',
  'CAN_MANAGE_EVENT_TEAMS',
  'CAN_VIEW_ARCHIVE',
  'CAN_UPLOAD_ARCHIVE',
  'CAN_UPLOAD_LARGE_ARCHIVE',
  'CAN_DELETE_ARCHIVE',
  'CAN_MANAGE_ARCHIVE',
]);

// Primește 'pool', 'axios' și middleware-urile
module.exports = (pool, axios, verifyToken, verifyAdmin, verifyManager) => {

  // ==========================================
  // ▼▼▼ RUTE NOI PENTRU APROBĂRI ORE (OVERTIME / UITUCI) ▼▼▼
  // ==========================================

  // GET /api/admin/pending-counts - Get consolidated counts of pending requests for badges (Admin/Coordinator)
  router.get('/pending-counts', [verifyToken, verifyManager], async (req, res) => {
    const { role } = req.user;

    try {
      const hourRequestQuery = role === 'coordonator'
        ? "SELECT COUNT(*)::int FROM hour_requests WHERE status = 'pending_coordinator'"
        : "SELECT COUNT(*)::int FROM hour_requests WHERE status IN ('pending_coordinator', 'pending_admin')";

      const reportsQuery = "SELECT COUNT(*)::int FROM comment_reports WHERE status = 'pending'";

      const contribQuery = role === 'admin'
        ? "SELECT COUNT(*)::int FROM special_contributions WHERE status = 'pending'"
        : "SELECT 0::int";

      const verifQuery = role === 'admin'
        ? "SELECT COUNT(*)::int FROM student_id_verifications WHERE status = 'pending'"
        : "SELECT 0::int";

      const merchQuery = role === 'admin'
        ? "SELECT COUNT(*)::int FROM merch_orders WHERE status = 'pending'"
        : "SELECT 0::int";

      const [hourRes, reportsRes, contribRes, verifRes, merchRes] = await Promise.all([
        pool.query(hourRequestQuery),
        pool.query(reportsQuery),
        pool.query(contribQuery),
        pool.query(verifQuery),
        pool.query(merchQuery).catch(() => ({ rows: [{ count: 0 }] })),
      ]);

      res.json({
        hourRequests: parseInt(hourRes.rows[0].count, 10) || 0,
        reportedComments: parseInt(reportsRes.rows[0].count, 10) || 0,
        contributionRequests: parseInt(contribRes.rows[0].count, 10) || 0,
        studentVerifications: parseInt(verifRes.rows[0].count, 10) || 0,
        merchOrders: parseInt(merchRes.rows[0].count, 10) || 0,
      });
    } catch (error) {
      console.error('Eroare la preluarea numerelor de cereri pending:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // 1. GET /api/admin/hour-requests - Preluăm cererile (Protejat de verifyManager - Admin/Coordonator)
  router.get('/hour-requests', [verifyToken, verifyManager], async (req, res) => {
    const { role } = req.user;

    try {
      const statusFilterSQL = role === 'coordonator'
        ? "hr.status = 'pending_coordinator'"
        : "hr.status IN ('pending_coordinator', 'pending_admin')";

      const query = `
        SELECT 
          hr.id, hr.request_type, hr.requested_hours, hr.status, hr.created_at,
          u.id as user_id, u.display_name, u.first_name, u.last_name, u.avatar_url,
          e.id as event_id, e.title as event_title, e.start_time, e.end_time,
          ea.check_in_time, ea.check_out_time, ea.awarded_hours as base_hours, ea.checkout_method
        FROM hour_requests hr
        JOIN users u ON hr.user_id = u.id
        JOIN events e ON hr.event_id = e.id
        LEFT JOIN event_attendance ea ON hr.user_id = ea.user_id AND hr.event_id = ea.event_id
        WHERE ${statusFilterSQL}
        ORDER BY hr.created_at ASC
      `;

      const result = await pool.query(query);
      res.json(result.rows);
    } catch (error) {
      console.error('Eroare la preluarea cererilor de ore:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // 2. POST /api/admin/hour-requests/:id/approve - Aprobare cerere
  router.post('/hour-requests/:id/approve', [verifyToken, verifyManager], async (req, res) => {
    const { id } = req.params;
    const { userId, role } = req.user;
    const { approved_hours } = req.body || {};

    const parsedHours = parseFloat(approved_hours);
    if (approved_hours === undefined || approved_hours === null || isNaN(parsedHours) || parsedHours < 0 || parsedHours > 1000) {
      return res.status(400).json({ error: 'Număr de ore invalid.' });
    }

    const client = await pool.connect();
    let txOpen = false;
    try {
      await client.query('BEGIN');
      txOpen = true;

      const requestCheck = await client.query('SELECT * FROM hour_requests WHERE id = $1 FOR UPDATE', [id]);
      if (requestCheck.rowCount === 0) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(404).json({ error: 'Cerere negăsită.' });
      }

      const request = requestCheck.rows[0];

      // Dacă este Coordonator -> Împinge cererea către Admin
      if (role === 'coordonator' && request.status === 'pending_coordinator') {
        await client.query(
          `UPDATE hour_requests 
           SET status = 'pending_admin', approved_hours = $1, coordinator_id = $2, updated_at = NOW() 
           WHERE id = $3`,
          [parsedHours, userId, id]
        );
        await client.query('COMMIT');
        txOpen = false;

        await logAction(pool, userId, 'HOUR_REQUEST_COORDINATOR_APPROVE', 'hour_request', parseInt(id, 10), {
          approved_hours: parsedHours,
          target_user_id: request.user_id,
          event_id: request.event_id,
        });
        return res.json({ message: 'Aprobat! Trimis către Admin pentru validarea finală.' });
      }

      // Dacă este Admin -> Aprobă final și adaugă orele în pontaj
      if (role === 'admin' && (request.status === 'pending_admin' || request.status === 'pending_coordinator')) {
        await client.query(
          `UPDATE hour_requests 
           SET status = 'approved', approved_hours = $1, admin_id = $2, updated_at = NOW() 
           WHERE id = $3`,
          [parsedHours, userId, id]
        );

        await client.query(
          `INSERT INTO event_attendance (user_id, event_id, confirmation_status, awarded_hours, confirmed_at)
           VALUES ($1, $2, 'attended', $3, NOW())
           ON CONFLICT (user_id, event_id) 
           DO UPDATE SET 
             confirmation_status = 'attended', 
             awarded_hours = COALESCE(event_attendance.awarded_hours, 0) + EXCLUDED.awarded_hours,
             confirmed_at = NOW()`,
          [request.user_id, request.event_id, parsedHours]
        );

        await client.query('COMMIT');
        txOpen = false;

        checkBadgesOnConfirmation(request.user_id, request.event_id, pool).catch(() => {});
        await logAction(pool, userId, 'HOUR_REQUEST_ADMIN_APPROVE', 'hour_request', parseInt(id, 10), {
          approved_hours: parsedHours,
          target_user_id: request.user_id,
          event_id: request.event_id,
        });
        return res.json({ message: 'Aprobare finală realizată! Orele au fost adăugate voluntarului.' });
      }

      await client.query('ROLLBACK');
      txOpen = false;
      return res.status(400).json({ error: 'Nu poți aproba această cerere din stadiul curent.' });
    } catch (error) {
      if (txOpen) {
        await client.query('ROLLBACK').catch(() => {});
      }
      console.error('Eroare la aprobare:', error);
      res.status(500).json({ error: 'Eroare server.' });
    } finally {
      client.release();
    }
  });

  // 3. POST /api/admin/hour-requests/:id/reject - Respingere cerere
  router.post('/hour-requests/:id/reject', [verifyToken, verifyManager], async (req, res) => {
    const { id } = req.params;
    const { userId, role } = req.user;

    try {
      const allowedStatuses = role === 'coordonator'
        ? ['pending_coordinator']
        : ['pending_coordinator', 'pending_admin'];

      const upd = await pool.query(
        `UPDATE hour_requests 
         SET status = 'rejected', updated_at = NOW(),
             coordinator_id = CASE WHEN $1 = 'coordonator' THEN $2 ELSE coordinator_id END,
             admin_id = CASE WHEN $1 = 'admin' THEN $2 ELSE admin_id END
         WHERE id = $3 AND status = ANY($4::text[])`,
        [role, userId, id, allowedStatuses]
      );
      if (upd.rowCount === 0) {
        return res.status(404).json({ error: 'Cerere negăsită sau deja procesată.' });
      }
      await logAction(pool, userId, 'HOUR_REQUEST_REJECT', 'hour_request', parseInt(id, 10), {});
      res.json({ message: 'Cererea a fost respinsă.' });
    } catch (error) {
      console.error('Eroare la respingere:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // ==========================================
  // ▼▼▼ RUTE CONTRIBUȚII SPECIALE ▼▼▼
  // ==========================================

  router.post('/contributions', [verifyToken, verifyManager], async (req, res) => {
    const { userIds, title, description, awarded_hours, event_id } = req.body || {};
    const { userId } = req.user;

    if (!userIds || !Array.isArray(userIds) || userIds.length === 0 || typeof title !== 'string' || typeof description !== 'string' || awarded_hours == null) {
      return res.status(400).json({ error: 'Toate câmpurile sunt obligatorii și trebuie selectat cel puțin un voluntar.' });
    }
    const parsedHours = parseFloat(awarded_hours);
    if (isNaN(parsedHours) || parsedHours <= 0 || parsedHours > 1000) {
      return res.status(400).json({ error: 'Numărul de ore trebuie să fie între 0 și 1000.' });
    }

    const safeTitle = title.trim().substring(0, 200);
    const safeDesc = description.trim().substring(0, 2000);
    if (!safeTitle || !safeDesc) {
      return res.status(400).json({ error: 'Titlul și descrierea nu pot fi goale.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const uid of userIds) {
        await client.query(
          `INSERT INTO special_contributions (user_id, coordinator_id, title, description, awarded_hours, event_id, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'pending')`,
          [uid, userId, safeTitle, safeDesc, parsedHours, event_id || null]
        );
      }
      await client.query('COMMIT');
      res.status(201).json({ message: 'Contribuția specială a fost înregistrată și așteaptă aprobarea unui Admin.' });
    } catch (error) {
      await client.query('ROLLBACK');
      console.error('Eroare la crearea contribuției:', error);
      res.status(500).json({ error: 'Eroare server.' });
    } finally {
      client.release();
    }
  });

  router.get('/contributions/pending', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT c.*, 
               u.display_name as target_name, u.first_name as target_first, u.last_name as target_last,
               coord.display_name as coord_name, coord.first_name as coord_first, coord.last_name as coord_last
        FROM special_contributions c
        JOIN users u ON c.user_id = u.id
        LEFT JOIN users coord ON c.coordinator_id = coord.id
        WHERE c.status = 'pending'
        ORDER BY c.created_at DESC
      `);
      res.json(result.rows);
    } catch (error) {
      console.error('Eroare la preluarea contribuțiilor pending:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  router.post('/contributions/:id/approve', [verifyToken, verifyAdmin], async (req, res) => {
    const { id } = req.params;
    const { userId } = req.user;

    const client = await pool.connect();
    let txOpen = false;
    try {
      await client.query('BEGIN');
      txOpen = true;

      const check = await client.query(
        'SELECT id, user_id, title, awarded_hours, status FROM special_contributions WHERE id = $1 FOR UPDATE',
        [id]
      );
      if (check.rowCount === 0) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(404).json({ error: 'Contribuția nu a fost găsită.' });
      }
      const c = check.rows[0];
      if (c.status !== 'pending') {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(400).json({ error: 'Contribuția a fost deja procesată.' });
      }

      await client.query(
        `UPDATE special_contributions 
         SET status = 'approved', admin_id = $1, updated_at = NOW() 
         WHERE id = $2`,
        [userId, id]
      );

      await client.query('COMMIT');
      txOpen = false;

      checkAttendanceStatsBadges(c.user_id, pool).catch(() => {});
      await logAction(pool, userId, 'CONTRIBUTION_APPROVE', 'special_contribution', parseInt(id, 10), {
        target_user_id: c.user_id,
        title: c.title,
        awarded_hours: c.awarded_hours,
      });
      res.json({ message: 'Contribuție aprobată cu succes!' });
    } catch (error) {
      if (txOpen) {
        await client.query('ROLLBACK').catch(() => {});
      }
      console.error('Eroare la aprobarea contribuției:', error);
      res.status(500).json({ error: 'Eroare server.' });
    } finally {
      client.release();
    }
  });

  router.post('/contributions/:id/reject', [verifyToken, verifyAdmin], async (req, res) => {
    const { id } = req.params;
    const { userId } = req.user;

    try {
      const upd = await pool.query(
        `UPDATE special_contributions 
         SET status = 'rejected', admin_id = $1, updated_at = NOW() 
         WHERE id = $2 AND status = 'pending'`,
        [userId, id]
      );
      if (upd.rowCount === 0) {
        return res.status(404).json({ error: 'Contribuția nu a fost găsită sau a fost deja procesată.' });
      }
      await logAction(pool, userId, 'CONTRIBUTION_REJECT', 'special_contribution', parseInt(id, 10), {});
      res.json({ message: 'Contribuție respinsă.' });
    } catch (error) {
      console.error('Eroare la respingerea contribuției:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  router.get('/contributions/all', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT c.*, 
               u.display_name as target_name, u.first_name as target_first, u.last_name as target_last,
               coord.display_name as coord_name, coord.first_name as coord_first, coord.last_name as coord_last,
               e.title as event_title
        FROM special_contributions c
        JOIN users u ON c.user_id = u.id
        LEFT JOIN users coord ON c.coordinator_id = coord.id
        LEFT JOIN events e ON c.event_id = e.id
        ORDER BY c.created_at DESC
      `);
      res.json(result.rows);
    } catch (error) {
      console.error('Eroare la preluarea tuturor contribuțiilor:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  router.put('/contributions/:id', [verifyToken, verifyAdmin], async (req, res) => {
    const { id } = req.params;
    const { title, description, awarded_hours, event_id } = req.body || {};

    if (typeof title !== 'string' || typeof description !== 'string' || awarded_hours == null) {
      return res.status(400).json({ error: 'Titlul, descrierea și orele sunt obligatorii.' });
    }
    const parsedHours = parseFloat(awarded_hours);
    if (isNaN(parsedHours) || parsedHours < 0 || parsedHours > 1000) {
      return res.status(400).json({ error: 'Număr de ore invalid (0 - 1000).' });
    }

    try {
      const updated = await pool.query(
        `UPDATE special_contributions 
         SET title = $1, description = $2, awarded_hours = $3, event_id = $4, updated_at = NOW() 
         WHERE id = $5 RETURNING *`,
        [title.trim().substring(0, 200), description.trim().substring(0, 2000), parsedHours, event_id || null, id]
      );

      if (updated.rowCount === 0) {
        return res.status(404).json({ error: 'Contribuția nu a fost găsită.' });
      }

      await logAction(pool, req.user.userId, 'CONTRIBUTION_UPDATE', 'special_contribution', parseInt(id, 10), {
        awarded_hours: parsedHours,
      });
      res.json({ message: 'Contribuția a fost actualizată.', contribution: updated.rows[0] });
    } catch (error) {
      console.error('Eroare la editarea contribuției:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  router.delete('/contributions/:id', [verifyToken, verifyAdmin], async (req, res) => {
    const { id } = req.params;

    try {
      const deleted = await pool.query('DELETE FROM special_contributions WHERE id = $1 RETURNING *', [id]);
      if (deleted.rowCount === 0) {
        return res.status(404).json({ error: 'Contribuția nu a fost găsită.' });
      }

      res.json({ message: 'Contribuția a fost ștearsă.' });
    } catch (error) {
      console.error('Eroare la ștergerea contribuției:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // ==========================================
  // ▲▲▲ SFÂRȘIT RUTE CONTRIBUȚII SPECIALE ▲▲▲
  // ==========================================

  // Traseul: /api/admin/notifications/send-all
  router.post('/notifications/send-all', [verifyToken, verifyAdmin], async (req, res) => {
    const { title, message, roles } = req.body || {};
    if (typeof title !== 'string' || typeof message !== 'string' || !title.trim() || !message.trim()) {
      return res.status(400).json({ error: 'Titlul și mesajul sunt obligatorii.' });
    }
    const safeTitle = title.trim().substring(0, 200);
    const safeMessage = message.trim().substring(0, 2000);
    if (!roles || !Array.isArray(roles) || roles.length === 0) {
      return res.status(400).json({ error: 'Trebuie selectat cel puțin un rol țintă.' });
    }

    let newNotificationId = null;
    let pushTokens = [];

    const client = await pool.connect();
    let txOpen = false;
    try {
      await client.query('BEGIN');
      txOpen = true;

      const notificationResult = await client.query('INSERT INTO notifications (title, body) VALUES ($1, $2) RETURNING id', [safeTitle, safeMessage]);
      newNotificationId = notificationResult.rows[0].id;
      const usersQuery = `
        SELECT u.id, pt.token 
        FROM users u
        LEFT JOIN push_tokens pt ON u.id = pt.user_id 
        WHERE u.role = ANY($1::text[])
      `;
      const usersResult = await client.query(usersQuery, [roles]);
      if (usersResult.rows.length === 0) {
        await client.query('COMMIT');
        txOpen = false;
        return res.status(200).json({ message: 'Notificare salvată, dar nu au fost găsiți utilizatori în grupurile selectate.' });
      }
      const userIds = [...new Set(usersResult.rows.map(user => user.id))];
      const placeholders = userIds.map((_, i) => `($${i * 2 + 1}, $${i * 2 + 2})`).join(', ');
      const flatParams = userIds.flatMap(id => [id, newNotificationId]);
      await client.query(`INSERT INTO user_notifications (user_id, notification_id) VALUES ${placeholders} ON CONFLICT DO NOTHING`, flatParams);
      pushTokens = [...new Set(usersResult.rows.filter(user => user.token).map(user => user.token))];

      await client.query('COMMIT');
      txOpen = false;
    } catch (error) {
      if (txOpen) {
        await client.query('ROLLBACK').catch(() => {});
      }
      console.error('Eroare la trimiterea notificărilor (tranzacție):', error);
      return res.status(500).json({ error: 'Eroare server la trimiterea notificărilor.' });
    } finally {
      client.release();
    }

    if (pushTokens.length > 0) {
      console.log(`[Push Notify] Se trimit ${pushTokens.length} notificări către rolurile: ${roles.join(', ')}`);
      await sendExpoPush(pushTokens, {
        title: safeTitle,
        body: safeMessage,
        data: { _displayInForeground: true },
      });
    }

    await logAction(pool, req.user.userId, 'NOTIFICATION_SEND', 'notification', newNotificationId, {
      title: safeTitle,
      roles,
      recipient_count: pushTokens.length,
    });
    return res.status(200).json({ message: `Notificare salvată și trimisă către ${pushTokens.length} dispozitive.` });
  });

  // Traseul: /api/admin/users
  router.get('/users', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const year = getCurrentAcademicYear();
      const usersResult = await pool.query(
        `SELECT u.id, u.display_name, u.first_name, u.last_name, u.email, u.role, u.avatar_url, u.created_at, u.student_verification_status,
                (
                  (SELECT COALESCE(SUM(COALESCE(ea.awarded_hours, e.duration_hours * COALESCE(e.hours_multiplier, 1), 0)), 0) 
                   FROM event_attendance ea 
                   JOIN events e ON ea.event_id = e.id
                   WHERE ea.user_id = u.id AND ea.confirmation_status = 'attended'
                     AND e.start_time >= $1 AND e.start_time < $2) +
                  (SELECT COALESCE(SUM(sc.awarded_hours), 0) 
                   FROM special_contributions sc 
                   WHERE sc.user_id = u.id AND sc.status = 'approved'
                     AND sc.created_at >= $1 AND sc.created_at < $2)
                ) AS total_hours
         FROM users u
         ORDER BY u.last_name ASC;`,
        [year.start, year.end]
      );
      res.json(usersResult.rows);
    } catch (error) {
      console.error('Eroare la preluarea listei de utilizatori:', error);
      res.status(500).json({ error: 'Eroare server la preluarea utilizatorilor.' });
    }
  });

  // Traseul: /api/admin/users/managed - Accesibil pentru Admin SI Coordonator
  router.get('/users/managed', [verifyToken, verifyManager], async (req, res) => {
    try {
      const year = getCurrentAcademicYear();
      const usersResult = await pool.query(
        `SELECT u.id, u.display_name, u.first_name, u.last_name, u.email, u.role, u.avatar_url, u.created_at, u.student_verification_status,
                (
                  (SELECT COALESCE(SUM(COALESCE(ea.awarded_hours, e.duration_hours * COALESCE(e.hours_multiplier, 1), 0)), 0) 
                   FROM event_attendance ea 
                   JOIN events e ON ea.event_id = e.id
                   WHERE ea.user_id = u.id AND ea.confirmation_status = 'attended'
                     AND e.start_time >= $1 AND e.start_time < $2) +
                  (SELECT COALESCE(SUM(sc.awarded_hours), 0) 
                   FROM special_contributions sc 
                   WHERE sc.user_id = u.id AND sc.status = 'approved'
                     AND sc.created_at >= $1 AND sc.created_at < $2)
                ) AS total_hours
         FROM users u
         ORDER BY u.last_name ASC;`,
        [year.start, year.end]
      );
      res.json(usersResult.rows);
    } catch (error) {
      console.error('Eroare la preluarea listei de utilizatori (managed):', error);
      res.status(500).json({ error: 'Eroare server la preluarea utilizatorilor.' });
    }
  });

  // Traseul: /api/admin/users/:id/role
  router.put('/users/:id/role', [verifyToken, verifyAdmin], async (req, res) => {
    const { id } = req.params;
    const { newRole } = req.body;
    const adminId = req.user.userId;
    try {
      const validRoles = ['user', 'coordonator', 'admin'];
      if (!validRoles.includes(newRole)) {
        return res.status(400).json({ error: 'Rol invalid. Rolurile permise sunt: user, coordonator, admin.' });
      }
      if (parseInt(id, 10) === adminId) {
        return res.status(403).json({ error: 'Acțiune interzisă. Nu îți poți schimba propriul rol.' });
      }
      const updateResult = await pool.query('UPDATE users SET role = $1 WHERE id = $2 RETURNING id, display_name, email, role', [newRole, id]);
      if (updateResult.rows.length === 0) {
        return res.status(404).json({ error: 'Utilizatorul nu a fost găsit.' });
      }
      invalidateUserAuthCache(id);
      checkBadgesOnRoleChange(parseInt(id, 10), newRole, pool).catch(() => {});
      await logAction(pool, adminId, 'USER_ROLE_CHANGE', 'user', parseInt(id, 10), { new_role: newRole, target_name: updateResult.rows[0].display_name });
      res.status(200).json({ message: 'Rolul a fost actualizat cu succes.', user: updateResult.rows[0] });
    } catch (error) {
      console.error('Eroare la schimbarea rolului:', error);
      res.status(500).json({ error: 'Eroare server la schimbarea rolului.' });
    }
  });

  // Traseul: /api/admin/users/:id
  router.delete('/users/:id', [verifyToken, verifyAdmin], async (req, res) => {
    const { id } = req.params;
    const adminId = req.user.userId;
    try {
      if (parseInt(id, 10) === adminId) {
        return res.status(403).json({ error: 'Nu poți șterge propriul cont.' });
      }
      const deleteResult = await pool.query('DELETE FROM users WHERE id = $1 RETURNING *', [id]);
      if (deleteResult.rows.length === 0) {
        return res.status(404).json({ error: 'Utilizatorul nu a fost găsit.' });
      }
      invalidateUserAuthCache(id);
      await logAction(pool, adminId, 'USER_DELETE', 'user', parseInt(id, 10), { deleted_email: deleteResult.rows[0].email, deleted_name: deleteResult.rows[0].display_name });
      res.status(200).json({ message: 'Utilizatorul a fost șters cu succes.' });
    } catch (error) {
      console.error('Eroare la ștergere utilizator:', error);
      res.status(500).json({ error: 'Eroare server la ștergere.' });
    }
  });

  // Middleware verificare acces evenimente (Admin, Coordonator sau utilizator cu permisiuni/echipe)
  const verifyEventManagerOrElevated = async (req, res, next) => {
    if (req.user.role === 'admin' || req.user.role === 'coordonator') {
      return next();
    }
    try {
      const permCheck = await pool.query(
        'SELECT 1 FROM user_permissions WHERE user_id = $1 LIMIT 1',
        [req.user.userId]
      );
      if (permCheck.rowCount > 0) return next();

      const teamCheck = await pool.query(
        'SELECT 1 FROM event_teams WHERE user_id = $1 LIMIT 1',
        [req.user.userId]
      );
      if (teamCheck.rowCount > 0) return next();

      return res.status(403).json({ error: 'Acces interzis. Nu ai permisiuni de coordonare sau acces la evenimente.' });
    } catch (err) {
      console.error('Eroare la verificare acces evenimente:', err);
      return res.status(500).json({ error: 'Eroare server la verificarea permisiunilor.' });
    }
  };

  // Traseul: /api/admin/events/all
  router.get('/events/all', [verifyToken, verifyEventManagerOrElevated], async (req, res) => {
    const { search, category } = req.query;

    let queryString = 'SELECT *, COALESCE(hours_multiplier, 1)::float AS hours_multiplier FROM events';
    const queryParams = [];
    let whereClauses = [];

    if (search) {
      queryParams.push(`%${search}%`);
      whereClauses.push(`title ILIKE $${queryParams.length}`);
    }

    if (category) {
      queryParams.push(category);
      whereClauses.push(`category = $${queryParams.length}`);
    }

    if (whereClauses.length > 0) {
      queryString += ' WHERE ' + whereClauses.join(' AND ');
    }

    queryString += ' ORDER BY start_time DESC';

    try {
      const allEvents = await pool.query(queryString, queryParams);
      res.json(allEvents.rows);
    } catch (error) {
      console.error('Eroare la listarea tuturor evenimentelor (filtrate):', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // Traseul: /api/admin/statistics
  router.get('/statistics', [verifyToken, verifyManager], async (req, res) => {
    try {
      const periodFilter = parsePeriodParams(req.query.year ?? 'all', req.query.month);
      const { text, values } = buildStatsQuery(periodFilter);
      const statsResult = await pool.query(text, values);
      res.json(statsResult.rows[0]);
    } catch (error) {
      console.error('Eroare la preluarea statisticilor:', error);
      res.status(500).json({ error: 'Eroare server la preluarea statisticilor.' });
    }
  });

  // Traseu: GET /api/admin/users/:id/details
  router.get('/users/:id/details', [verifyToken, verifyManager], async (req, res) => {
    const { id } = req.params;
    if (isNaN(id)) {
      return res.status(400).json({ error: 'ID utilizator invalid.' });
    }

    try {
      const statsResult = await pool.query(USER_DETAILS_QUERY, [id]);

      if (!statsResult.rows[0] || !statsResult.rows[0].user_info) {
        return res.status(404).json({ error: 'Utilizatorul nu a fost găsit.' });
      }
      res.json(statsResult.rows[0]);
    } catch (error) {
      console.error(`Eroare la preluarea detaliilor pentru utilizatorul ${id}:`, error);
      res.status(500).json({ error: 'Eroare server la preluarea detaliilor.' });
    }
  });

  // --- RUTE CRUD PENTRU ADMIN BADGES ---

  router.post('/badges', [verifyToken, verifyAdmin], async (req, res) => {
    const { name, description, icon_name, key, rule_type, rule_value } = req.body;
    if (!name || !description || !icon_name || !key) {
      return res.status(400).json({ error: 'Câmpurile (name, description, icon_name, key) sunt obligatorii.' });
    }
    try {
      const newBadge = await pool.query(
        `INSERT INTO badges (name, description, icon_name, key, rule_type, rule_value)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *;`,
        [name, description, icon_name, key, rule_type || 'manual', rule_value || null]
      );
      res.status(201).json(newBadge.rows[0]);
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: `Cheia (key) '${key}' există deja.` });
      }
      console.error('Eroare la crearea badge-ului:', err);
      res.status(500).json({ error: 'Eroare server la crearea badge-ului.' });
    }
  });

  router.get('/badges', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const allBadges = await pool.query('SELECT * FROM badges ORDER BY name ASC');
      res.json(allBadges.rows);
    } catch (err) {
      console.error('Eroare la preluarea badge-urilor (admin):', err);
      res.status(500).json({ error: 'Eroare server la preluarea badge-urilor.' });
    }
  });

  router.put('/badges/:id', [verifyToken, verifyAdmin], async (req, res) => {
    const { id } = req.params;
    const { name, description, icon_name, rule_type, rule_value } = req.body;

    if (!name || !description || !icon_name) {
      return res.status(400).json({ error: 'Câmpurile (name, description, icon_name) sunt obligatorii.' });
    }
    try {
      const updatedBadge = await pool.query(
        `UPDATE badges
         SET name = $1, description = $2, icon_name = $3, rule_type = $4, rule_value = $5
         WHERE id = $6
         RETURNING *;`,
        [name, description, icon_name, rule_type || 'manual', rule_value || null, id]
      );
      if (updatedBadge.rows.length === 0) {
        return res.status(404).json({ error: 'Badge-ul nu a fost găsit.' });
      }
      res.json(updatedBadge.rows[0]);
    } catch (err) {
      console.error(`Eroare la actualizarea badge-ului ${id}:`, err);
      res.status(500).json({ error: 'Eroare server la actualizarea badge-ului.' });
    }
  });

  router.delete('/badges/:id', [verifyToken, verifyAdmin], async (req, res) => {
    const { id } = req.params;
    try {
      const deleteResult = await pool.query(
        'DELETE FROM badges WHERE id = $1 RETURNING *;',
        [id]
      );
      if (deleteResult.rows.length === 0) {
        return res.status(404).json({ error: 'Badge-ul nu a fost găsit.' });
      }
      clearBadgeCache();
      res.status(200).json({ message: `Badge-ul '${deleteResult.rows[0].name}' a fost șters.` });
    } catch (err) {
      if (err.code === '23503') {
        return res.status(409).json({
          error: 'Acest badge nu poate fi șters deoarece este deja deținut de utilizatori.'
        });
      }
      console.error(`Eroare la ștergerea badge-ului ${id}:`, err);
      res.status(500).json({ error: 'Eroare server la ștergerea badge-ului.' });
    }
  });

  // --- ACORDARE / REVOCARE MANUALA BADGE-URI ---

  router.get('/users/:id/badges', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT b.*, ub.earned_at, ub.period_label
        FROM user_badges ub
        JOIN badges b ON ub.badge_id = b.id
        WHERE ub.user_id = $1
        ORDER BY ub.earned_at DESC
      `, [req.params.id]);
      res.json(result.rows);
    } catch (error) {
      console.error('Eroare preluare badge-uri utilizator:', error);
      res.status(500).json({ error: 'Eroare server la preluarea badge-urilor.' });
    }
  });

  router.post('/users/:id/badges', [verifyToken, verifyAdmin], async (req, res) => {
    const { id } = req.params;
    const { badge_id, period_label, replace_period } = req.body;
    try {
      const badgeRow = await pool.query('SELECT key FROM badges WHERE id = $1', [badge_id]);
      if (badgeRow.rowCount === 0) {
        return res.status(404).json({ error: 'Badge-ul nu a fost găsit.' });
      }
      const badgeKey = badgeRow.rows[0].key;
      let cleanPeriod = typeof period_label === 'string' ? period_label.trim() : '';
      if (!cleanPeriod) {
        if (badgeKey === 'VOLUNTEER_OF_THE_MONTH') cleanPeriod = getPreviousMonthBounds().label;
        else if (badgeKey === 'VOLUNTEER_OF_THE_YEAR') {
          const curY = getCurrentAcademicYear().startYear;
          cleanPeriod = `${curY - 1}-${curY}`;
        }
      }
      if (cleanPeriod && replace_period) {
        const upd = await pool.query(
          `UPDATE user_badges SET period_label = $1, earned_at = NOW(), toast_seen_at = NULL WHERE user_id = $2 AND badge_id = $3`,
          [cleanPeriod, id, badge_id]
        );
        if (upd.rowCount === 0) {
          await awardBadge(id, badgeKey, pool, cleanPeriod);
        }
      } else if (cleanPeriod) {
        await awardBadge(id, badgeKey, pool, cleanPeriod);
      } else {
        await pool.query(
          'INSERT INTO user_badges (user_id, badge_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [id, badge_id]
        );
      }
      invalidateUserBadgeCache(id);
      await logAction(pool, req.user.userId, 'BADGE_AWARD_MANUAL', 'user', parseInt(id, 10), { badge_id, period_label: cleanPeriod || null });
      res.json({ message: 'Badge acordat cu succes.' });
    } catch (error) {
      console.error('Eroare acordare badge manual:', error);
      res.status(500).json({ error: 'Eroare server la acordarea badge-ului.' });
    }
  });

  router.delete('/users/:id/badges/:badgeId', [verifyToken, verifyAdmin], async (req, res) => {
    const { id, badgeId } = req.params;
    try {
      await pool.query(
        'DELETE FROM user_badges WHERE user_id = $1 AND badge_id = $2',
        [id, badgeId]
      );
      invalidateUserBadgeCache(id);
      await logAction(pool, req.user.userId, 'BADGE_REVOKE_MANUAL', 'user', parseInt(id, 10), { badge_id: badgeId });
      res.json({ message: 'Badge revocat cu succes.' });
    } catch (error) {
      console.error('Eroare revocare badge manual:', error);
      res.status(500).json({ error: 'Eroare server la revocarea badge-ului.' });
    }
  });

  // --- GESTIUNE PERMISIUNI GLOBALE PER UTILIZATOR ---

  router.get('/users/:id/permissions', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const result = await pool.query('SELECT permission_key FROM user_permissions WHERE user_id = $1', [req.params.id]);
      const permissions = result.rows.map(row => row.permission_key);
      res.json(permissions);
    } catch (error) {
      console.error('Eroare preluare permisiuni:', error);
      res.status(500).json({ error: 'Eroare server la preluarea permisiunilor.' });
    }
  });

  router.post('/users/:id/permissions/toggle', [verifyToken, verifyAdmin], async (req, res) => {
    const userId = req.params.id;
    const { permissionKey, isGranted } = req.body || {};

    if (!permissionKey || !ALLOWED_PERMISSIONS.has(permissionKey)) {
      return res.status(400).json({ error: 'Cheie de permisiune invalidă.' });
    }

    try {
      if (isGranted) {
        await pool.query(
          'INSERT INTO user_permissions (user_id, permission_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [userId, permissionKey]
        );
      } else {
        await pool.query(
          'DELETE FROM user_permissions WHERE user_id = $1 AND permission_key = $2',
          [userId, permissionKey]
        );
      }
      await logAction(pool, req.user.userId, 'USER_PERMISSION_TOGGLE', 'user', parseInt(userId, 10), {
        permission_key: permissionKey,
        is_granted: !!isGranted,
      });
      res.json({ message: 'Permisiune actualizată cu succes.' });
    } catch (error) {
      console.error('Eroare actualizare permisiune:', error);
      res.status(500).json({ error: 'Eroare server la actualizarea permisiunii.' });
    }
  });

  // POST /api/admin/bulk-request-hours (Adăugare manuală ore ca cereri în așteptare)
  router.post('/bulk-request-hours', [verifyToken], async (req, res) => {
    const { userIds, eventId, hours } = req.body || {};
    const { role } = req.user;

    if (role !== 'admin' && role !== 'coordonator') {
      return res.status(403).json({ error: 'Nu ai permisiunea de a crea cereri.' });
    }

    const parsedEventId = parseInt(eventId, 10);
    const parsedHours = parseFloat(hours);
    if (!userIds || !Array.isArray(userIds) || userIds.length === 0 || isNaN(parsedEventId) || isNaN(parsedHours) || parsedHours <= 0 || parsedHours > 1000) {
      return res.status(400).json({ error: 'Date incomplete sau invalide.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (const userId of userIds) {
        await client.query(
          `INSERT INTO hour_requests (user_id, event_id, request_type, requested_hours)
           VALUES ($1, $2, 'manual', $3)`,
          [userId, parsedEventId, parsedHours]
        );
      }

      await client.query('COMMIT');
      await logAction(pool, req.user.userId, 'BULK_HOUR_REQUEST_CREATE', 'event', parsedEventId, {
        count: userIds.length,
        hours: parsedHours,
      });
      res.status(200).json({ message: `S-au trimis spre aprobare cererile pentru ${userIds.length} voluntari!` });
    } catch (error) {
      await client.query('ROLLBACK');
      console.error('Eroare la adăugarea cererilor manuale:', error);
      res.status(500).json({ error: 'Eroare la crearea cererilor în așteptare.' });
    } finally {
      client.release();
    }
  });

  // ==========================================
  // GET /api/admin/audit-logs (Admin only)
  // ==========================================
  router.get('/audit-logs', [verifyToken, verifyAdmin], async (req, res) => {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    const offset = (page - 1) * limit;
    const { action, actor_id, search, from, to } = req.query;

    let whereClauses = [];
    const params = [];

    if (action) {
      const actions = action.split(',').map((a) => a.trim()).filter(Boolean);
      if (actions.length > 0) {
        const placeholders = actions.map(a => {
          params.push(a);
          return `$${params.length}`;
        });
        whereClauses.push(`al.action IN (${placeholders.join(', ')})`);
      }
    }
    if (actor_id) {
      const parsedActor = parseInt(actor_id, 10);
      if (!isNaN(parsedActor)) {
        params.push(parsedActor);
        whereClauses.push(`al.actor_id = $${params.length}`);
      }
    }
    if (from) {
      params.push(from);
      whereClauses.push(`al.created_at >= $${params.length}::timestamptz`);
    }
    if (to) {
      params.push(to);
      whereClauses.push(`al.created_at <= $${params.length}::timestamptz`);
    }
    if (search && String(search).trim()) {
      const cleanSearch = String(search).trim().replace(/[\\%_]/g, '\\$&');
      params.push(`%${cleanSearch}%`);
      const idx = params.length;
      whereClauses.push(`(
        al.action ILIKE $${idx} ESCAPE '\\' OR
        COALESCE(u.display_name, '') ILIKE $${idx} ESCAPE '\\' OR
        COALESCE(u.email, '') ILIKE $${idx} ESCAPE '\\' OR
        COALESCE(al.details::text, '') ILIKE $${idx} ESCAPE '\\'
      )`);
    }

    const whereSQL = whereClauses.length > 0 ? 'WHERE ' + whereClauses.join(' AND ') : '';
    params.push(limit, offset);

    try {
      const result = await pool.query(
        `SELECT
           al.id,
           al.action,
           al.target_type,
           al.target_id,
           al.details,
           al.created_at,
           u.id        AS actor_id,
           u.display_name AS actor_name,
           u.role      AS actor_role,
           COALESCE(tu1.display_name, tu2.display_name) AS resolved_target_name
         FROM audit_logs al
         LEFT JOIN users u ON al.actor_id = u.id
         LEFT JOIN users tu1 ON al.target_type = 'user' AND al.target_id = tu1.id
         LEFT JOIN users tu2 ON (al.details->>'target_user_id') IS NOT NULL AND (al.details->>'target_user_id') ~ '^[0-9]+$' AND tu2.id = (al.details->>'target_user_id')::int
         ${whereSQL}
         ORDER BY al.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      const countResult = await pool.query(
        `SELECT COUNT(*)
         FROM audit_logs al
         LEFT JOIN users u ON al.actor_id = u.id
         ${whereSQL}`,
        params.slice(0, params.length - 2)
      );

      res.json({
        logs: result.rows,
        total: parseInt(countResult.rows[0].count, 10),
        page,
        totalPages: Math.ceil(parseInt(countResult.rows[0].count, 10) / limit),
      });
    } catch (error) {
      console.error('Eroare la preluarea jurnalelor de audit:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // --- 11. Gestionare Bannere Informative (Admin Only) ---
  router.get('/announcements', verifyToken, verifyAdmin, async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT a.id, a.title, a.text, a.is_active, a.updated_at, a.updated_by, u.display_name as updated_by_name
         FROM app_announcements a
         LEFT JOIN users u ON a.updated_by = u.id
         ORDER BY a.id ASC`
      );
      res.json(result.rows);
    } catch (err) {
      console.error('Eroare la listarea anunțurilor (admin):', err);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  router.put('/announcements/:id', verifyToken, verifyAdmin, async (req, res) => {
    const { id } = req.params;
    const { text, title, isActive } = req.body;

    if (!['news_feed', 'login'].includes(id)) {
      return res.status(400).json({ error: 'ID invalid. Poate fi doar "news_feed" sau "login".' });
    }

    try {
      const currentRes = await pool.query('SELECT * FROM app_announcements WHERE id = $1', [id]);
      if (currentRes.rows.length === 0) {
        return res.status(404).json({ error: 'Bannerul nu a fost găsit.' });
      }

      const current = currentRes.rows[0];
      const newText = text !== undefined ? text.trim() : current.text;
      const newTitle = title !== undefined ? title.trim() : current.title;
      const newActive = isActive !== undefined ? !!isActive : current.is_active;

      const updateRes = await pool.query(
        `UPDATE app_announcements
         SET text = $1,
             title = $2,
             is_active = $3,
             updated_at = NOW(),
             updated_by = $4
         WHERE id = $5
         RETURNING id, title, text, is_active, updated_at`,
        [newText, newTitle, newActive, req.user.userId, id]
      );

      console.log(`[ADMIN] User ${req.user.userId} a actualizat bannerul ${id}: active=${newActive}`);
      res.json({
        message: 'Banner actualizat cu succes.',
        announcement: updateRes.rows[0],
      });
    } catch (err) {
      console.error('Eroare la actualizarea bannerului:', err);
      res.status(500).json({ error: 'Eroare server la actualizarea bannerului.' });
    }
  });

  // --- 12. Setări Organizație (Nume Președinte PDF - Admin Only) ---
  router.put('/org-settings', verifyToken, verifyAdmin, async (req, res) => {
    const { president_name } = req.body || {};
    const cleanName = typeof president_name === 'string' ? president_name.trim() : '';

    if (cleanName.length < 2 || cleanName.length > 120) {
      return res.status(400).json({
        error: 'Numele președintelui trebuie să aibă între 2 și 120 de caractere.',
      });
    }

    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS app_settings (
          key VARCHAR(100) PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);

      const upsertRes = await pool.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ('president_name', $1, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
         RETURNING value, updated_at`,
        [cleanName]
      );

      await logAction(pool, req.user.userId, 'ORG_SETTINGS_UPDATE', 'settings', null, {
        president_name: cleanName,
      });

      res.json({
        message: 'Setările organizației au fost actualizate.',
        president_name: upsertRes.rows[0].value,
        updated_at: upsertRes.rows[0].updated_at,
      });
    } catch (err) {
      console.error('Eroare la actualizarea setărilor organizației:', err);
      res.status(500).json({ error: 'Eroare server la actualizarea setărilor organizației.' });
    }
  });

  // --- 13. Gestionare Fundaluri Profil (Admin Only) ---
  router.get('/backgrounds', verifyToken, verifyAdmin, async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT pb.key, pb.name, pb.description, pb.image_url, pb.accent_color,
               pb.unlock_type, pb.is_active, pb.sort_order,
               COUNT(upb.user_id)::int AS unlocked_count
        FROM profile_backgrounds pb
        LEFT JOIN user_profile_backgrounds upb ON upb.background_key = pb.key
        WHERE COALESCE(pb.unlock_type, '') <> 'shop'
          AND COALESCE(pb.image_url, '') <> ''
        GROUP BY pb.key
        ORDER BY pb.sort_order ASC, pb.created_at ASC
      `);
      res.json(result.rows);
    } catch (err) {
      console.error('Eroare la preluarea fundalurilor admin:', err);
      res.status(500).json({ error: 'Eroare server la preluarea fundalurilor.' });
    }
  });

  router.get('/backgrounds/:key/users', verifyToken, verifyAdmin, async (req, res) => {
    const { key } = req.params;
    try {
      const result = await pool.query(
        `SELECT u.id, u.display_name, u.first_name, u.last_name, u.email, u.avatar_url,
                upb.unlocked_at, upb.source
         FROM user_profile_backgrounds upb
         JOIN users u ON u.id = upb.user_id
         WHERE upb.background_key = $1
         ORDER BY upb.unlocked_at DESC, u.last_name ASC`,
        [key]
      );
      res.json(result.rows);
    } catch (err) {
      console.error('Eroare la preluarea deținătorilor de fundal:', err);
      res.status(500).json({ error: 'Eroare server la preluarea voluntarilor.' });
    }
  });

  router.post('/backgrounds/:key/grant', verifyToken, verifyAdmin, async (req, res) => {
    const { key } = req.params;
    const { userIds } = req.body || {};

    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ error: 'Selectează cel puțin un utilizator.' });
    }

    const cleanIds = [...new Set(
      userIds.map((v) => parseInt(v, 10)).filter((n) => Number.isInteger(n) && n > 0)
    )];
    if (cleanIds.length === 0) {
      return res.status(400).json({ error: 'Lista de utilizatori este invalidă.' });
    }

    try {
      const bgCheck = await pool.query('SELECT key FROM profile_backgrounds WHERE key = $1', [key]);
      if (bgCheck.rowCount === 0) {
        return res.status(404).json({ error: 'Fundalul nu există.' });
      }

      const insertRes = await pool.query(
        `INSERT INTO user_profile_backgrounds (user_id, background_key, unlocked_at, source)
         SELECT uid, $2, NOW(), 'admin_manual'
         FROM unnest($1::int[]) AS uid
         ON CONFLICT (user_id, background_key) DO NOTHING
         RETURNING user_id`,
        [cleanIds, key]
      );

      await logAction(pool, req.user.userId, 'BACKGROUND_GRANT', 'profile_background', null, {
        key,
        requestedCount: cleanIds.length,
        grantedCount: insertRes.rowCount,
      });

      res.json({
        success: true,
        grantedCount: insertRes.rowCount,
        alreadyHadCount: cleanIds.length - insertRes.rowCount,
      });
    } catch (err) {
      console.error('Eroare la acordarea manuală a fundalului:', err);
      res.status(500).json({ error: 'Eroare server la acordarea fundalului.' });
    }
  });

  router.delete('/backgrounds/:key/users/:userId', verifyToken, verifyAdmin, async (req, res) => {
    const { key, userId } = req.params;
    const targetUserId = parseInt(userId, 10);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return res.status(400).json({ error: 'ID utilizator invalid.' });
    }

    try {
      await pool.query(
        'DELETE FROM user_profile_backgrounds WHERE background_key = $1 AND user_id = $2',
        [key, targetUserId]
      );
      await pool.query(
        'UPDATE users SET profile_background_key = NULL WHERE id = $1 AND profile_background_key = $2',
        [targetUserId, key]
      );

      await logAction(pool, req.user.userId, 'BACKGROUND_REVOKE', 'profile_background', targetUserId, {
        key,
      });

      res.json({ success: true });
    } catch (err) {
      console.error('Eroare la revocarea fundalului:', err);
      res.status(500).json({ error: 'Eroare server la revocarea fundalului.' });
    }
  });

  router.post('/backgrounds', verifyToken, verifyAdmin, uploadBackground.single('image'), async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'Selectează o imagine pentru fundal.' });
    }

    const validImage = validateImageMagicBytes(req.file.path);
    if (!validImage) {
      return res.status(400).json({ error: 'Fișierul încărcat nu este o imagine validă.' });
    }

    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (rawName.length < 2 || rawName.length > 120) {
      safeUnlink(req.file.path);
      return res.status(400).json({ error: 'Numele fundalului trebuie să aibă între 2 și 120 de caractere.' });
    }

    const rawDesc = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 500) : '';
    const rawAccent = typeof req.body?.accent_color === 'string' ? req.body.accent_color.trim() : '';
    const accentColor = /^#[0-9A-Fa-f]{6}$/.test(rawAccent) ? rawAccent : '#2563EB';

    const slug = rawName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 42) || 'custom';
    const key = `bg_${slug}_${Date.now().toString(36).slice(-5)}`;
    const imageUrl = `/uploads/backgrounds/${req.file.filename}`;

    try {
      const insertRes = await pool.query(
        `INSERT INTO profile_backgrounds (key, name, description, image_url, accent_color, unlock_type, unlock_config, sort_order, is_active)
         VALUES (
           $1, $2, $3, $4, $5, 'manual', '{}'::jsonb,
           COALESCE((SELECT MAX(sort_order) FROM profile_backgrounds), 0) + 10,
           true
         )
         RETURNING key, name, description, image_url, accent_color, unlock_type, is_active, sort_order`,
        [key, rawName, rawDesc, imageUrl, accentColor]
      );

      await logAction(pool, req.user.userId, 'BACKGROUND_CREATE', 'profile_background', null, {
        key,
        name: rawName,
      });

      res.status(201).json({ ...insertRes.rows[0], unlocked_count: 0 });
    } catch (err) {
      safeUnlink(req.file.path);
      console.error('Eroare la crearea fundalului:', err);
      res.status(500).json({ error: 'Eroare server la crearea fundalului.' });
    }
  });

  router.delete('/backgrounds/:key', verifyToken, verifyAdmin, async (req, res) => {
    const { key } = req.params;
    try {
      const delRes = await pool.query(
        'DELETE FROM profile_backgrounds WHERE key = $1 RETURNING key, name, image_url',
        [key]
      );
      if (delRes.rowCount === 0) {
        return res.status(404).json({ error: 'Fundalul nu există.' });
      }

      const deleted = delRes.rows[0];
      if (deleted.image_url && deleted.image_url.startsWith('/uploads/backgrounds/')) {
        const fileName = path.basename(deleted.image_url);
        safeUnlink(path.join(UPLOAD_DIRECTORY, 'backgrounds', fileName));
      }

      await logAction(pool, req.user.userId, 'BACKGROUND_DELETE', 'profile_background', null, {
        key,
        name: deleted.name,
      });

      res.json({ success: true });
    } catch (err) {
      console.error('Eroare la ștergerea fundalului:', err);
      res.status(500).json({ error: 'Eroare server la ștergerea fundalului.' });
    }
  });

  router.post('/backgrounds/:key/grant-by-events', verifyToken, verifyAdmin, async (req, res) => {
    const { key } = req.params;
    const { eventIds } = req.body || {};

    if (!Array.isArray(eventIds) || eventIds.length === 0) {
      return res.status(400).json({ error: 'Selectează cel puțin o activitate.' });
    }

    const cleanEventIds = [...new Set(
      eventIds.map((v) => parseInt(v, 10)).filter((n) => Number.isInteger(n) && n > 0)
    )];
    if (cleanEventIds.length === 0) {
      return res.status(400).json({ error: 'Lista de activități este invalidă.' });
    }

    try {
      const bgCheck = await pool.query('SELECT key FROM profile_backgrounds WHERE key = $1', [key]);
      if (bgCheck.rowCount === 0) {
        return res.status(404).json({ error: 'Fundalul nu există.' });
      }

      const result = await pool.query(
        `WITH eligible AS (
           SELECT DISTINCT ea.user_id
           FROM event_attendance ea
           WHERE ea.event_id = ANY($1::int[])
             AND ea.confirmation_status = 'attended'
         ),
         inserted AS (
           INSERT INTO user_profile_backgrounds (user_id, background_key, unlocked_at, source)
           SELECT user_id, $2, NOW(), 'admin_event_grant'
           FROM eligible
           ON CONFLICT (user_id, background_key) DO NOTHING
           RETURNING user_id
         )
         SELECT
           (SELECT COUNT(*)::int FROM eligible) AS eligible_count,
           (SELECT COUNT(*)::int FROM inserted) AS granted_count`,
        [cleanEventIds, key]
      );

      const eligibleCount = result.rows[0]?.eligible_count || 0;
      const grantedCount = result.rows[0]?.granted_count || 0;

      await logAction(pool, req.user.userId, 'BACKGROUND_GRANT_BY_EVENTS', 'profile_background', null, {
        key,
        eventIds: cleanEventIds,
        eligibleCount,
        grantedCount,
      });

      res.json({
        success: true,
        eligibleCount,
        grantedCount,
        alreadyHadCount: eligibleCount - grantedCount,
      });
    } catch (err) {
      console.error('Eroare la acordarea fundalului după activități:', err);
      res.status(500).json({ error: 'Eroare server la acordarea fundalului.' });
    }
  });

  return router;
};
