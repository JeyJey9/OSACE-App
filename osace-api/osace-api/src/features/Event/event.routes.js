const express = require('express');
const router = express.Router();
const { eventActionLimiter } = require('../../middleware/rateLimiter');
const { sendExpoPush } = require('../../utils/expoPush');
const { authenticator } = require('otplib');
// Configurare TOTP: Pas de 15 secunde (pentru ecran proiector și cod QR dinamic)
authenticator.options = { step: 15, window: 1 };
const { logAction } = require('../../utils/auditLog');
const {
  checkBadgesOnConfirmation,
  checkBadgesOnEventCreate,
  checkBadgesOnUnattend,
  awardBadge,
  checkQuickRegisterBadge
} = require('../Badge/badge.service');

// Importăm interogările SQL din fișierul helper
const {
  HOME_EVENTS_QUERY,
  HOME_EVENTS_ALL_QUERY,
  PARTICIPANTS_QUERY,
  ATTENDEES_QUERY,
  EVENT_DETAILS_QUERY,
  PUBLIC_CALENDAR_QUERY
} = require('./event.queries');
const { enrichUsersWithCosmetics } = require('../Cosmetics/cosmetics.service');
const {
  parseHoursMultiplier,
  normalizeHoursMultiplier,
  formatMultiplierLabel,
  formatHoursLabel,
  computeEventAwardedHours,
} = require('../../utils/eventHours');

module.exports = (pool, mailTransporter, verifyToken, verifyManager) => {

  // --- PAZNICUL UNIVERSAL DE PERMISIUNI (V2 - Granular) ---
  const checkGlobalPermission = async (userId, role, permissionKey) => {
    if (role === 'admin') return true;
    const permCheck = await pool.query(
      "SELECT 1 FROM user_permissions WHERE user_id = $1 AND permission_key = $2",
      [userId, permissionKey]
    );
    return permCheck.rowCount > 0;
  };

  const checkEventAccess = async (eventId, userId, role, requiredPermission) => {
    if (role === 'admin') return true;

    // 1. Are permisiunea globală specifică pentru această acțiune?
    if (requiredPermission) {
      const hasGlobal = await checkGlobalPermission(userId, role, requiredPermission);
      if (hasGlobal) return true;
    }

    // 2. Este creatorul evenimentului? (Creatorul are voie să facă orice la evenimentul lui)
    const creatorCheck = await pool.query('SELECT 1 FROM events WHERE id = $1 AND created_by = $2', [eventId, userId]);
    if (creatorCheck.rowCount > 0) return true;

    // 3. Este în echipa evenimentului?
    // (Cei din echipă pot edita, gestiona participanți și scana, dar NU pot șterge evenimentul și NU pot modifica echipa)
    if (requiredPermission !== 'CAN_DELETE_EVENTS' && requiredPermission !== 'CAN_MANAGE_EVENT_TEAMS') {
      const teamCheck = await pool.query(
        "SELECT 1 FROM event_teams WHERE event_id = $1 AND user_id = $2 AND access_level = 'editor'",
        [eventId, userId]
      );
      if (teamCheck.rowCount > 0) return true;
    }

    return false; // Acces respins
  };

  // --- RUTE SPECIALE (Fără :id, trebuie să fie primele) ---

  // PRELUARE ACCES CURENT (PENTRU UI)
  router.get('/my-access', verifyToken, async (req, res) => {
    const userId = req.user.userId;
    try {
      const permResult = await pool.query('SELECT permission_key FROM user_permissions WHERE user_id = $1', [userId]);
      const globalPermissions = permResult.rows.map(r => r.permission_key);

      const teamResult = await pool.query('SELECT event_id FROM event_teams WHERE user_id = $1', [userId]);
      const teamEvents = teamResult.rows.map(r => r.event_id);

      res.json({ globalPermissions, teamEvents });
    } catch (error) {
      console.error('Eroare la preluarea accesului:', error);
      res.status(500).json({ error: 'Eroare server la preluarea accesului.' });
    }
  });

  // PRELUARE COORDONATORI DISPONIBILI (Doar Admin, Coordonator, CAN_MANAGE_EVENT_TEAMS sau creatori de evenimente)
  router.get('/available-coordinators', verifyToken, async (req, res) => {
    const { userId, role } = req.user;
    try {
      const canManageTeams =
        role === 'admin' ||
        role === 'coordonator' ||
        await checkGlobalPermission(userId, role, 'CAN_MANAGE_EVENT_TEAMS') ||
        (await pool.query('SELECT 1 FROM events WHERE created_by = $1 LIMIT 1', [userId])).rowCount > 0;

      if (!canManageTeams) {
        return res.status(403).json({ error: 'Acces interzis.' });
      }

      const result = await pool.query(
        `SELECT id, display_name, first_name, last_name, email, role, avatar_url,
                CONCAT(first_name, ' ', last_name) AS full_name
         FROM users 
         ORDER BY last_name ASC, first_name ASC`
      );
      res.json(result.rows);
    } catch (error) {
      console.error('!!! EROARE LA COORDONATORI:', error);
      res.status(500).json({ error: 'Eroare la preluarea coordonatorilor.' });
    }
  });

  // Rută pentru Calendar (Accesibilă și de WordPress)
  router.get('/public/calendar', async (req, res) => {
    try {
      const result = await pool.query(PUBLIC_CALENDAR_QUERY);
      res.json(result.rows);
    } catch (error) {
      console.error('Eroare la preluarea calendarului public:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // GET /my-created (Evenimente create de un manager)
  router.get('/my-created', verifyToken, async (req, res) => {
    const userId = req.user.userId;
    try {
      const result = await pool.query(
        `SELECT id, title, description, start_time, end_time, location, created_by, duration_hours,
                COALESCE(hours_multiplier, 1)::float AS hours_multiplier, category, created_at 
         FROM events 
         WHERE created_by = $1 
         ORDER BY start_time DESC`,
        [userId]
      );
      res.json(result.rows);
    } catch (error) {
      console.error('Eroare la preluarea evenimentelor create de coordonator:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // --- RUTE PRINCIPALE EVENIMENTE ---

  // GET / (Lista evenimentelor pentru HomeScreen)
  router.get('/', verifyToken, async (req, res) => {
    const userId = req.user.userId;
    const includeRegistered = req.query.include_registered === '1' || req.query.include_registered === 'true';
    try {
      const query = includeRegistered ? HOME_EVENTS_ALL_QUERY : HOME_EVENTS_QUERY;
      const result = await pool.query(query, [userId]);
      res.json(result.rows);
    } catch (error) {
      console.error('Eroare la listarea evenimentelor:', error);
      res.status(500).json({ error: 'Eroare server la preluarea evenimentelor.' });
    }
  });

  // POST / (Creare eveniment)
  router.post('/', verifyToken, async (req, res) => {
    const { userId, role } = req.user;
    const { title, description, start_time, end_time, location, duration_hours, hours_multiplier, category, send_notification } = req.body;

    const canCreate = role === 'admin' || role === 'coordonator' || await checkGlobalPermission(userId, role, 'CAN_CREATE_EVENTS');
    if (!canCreate) return res.status(403).json({ error: 'Nu ai permisiunea de a crea evenimente.' });

    const validCategories = ['sedinta', 'social', 'proiect'];
    if (!category || !validCategories.includes(category)) return res.status(400).json({ error: 'Categorie invalidă.' });
    if (!title || !description || !start_time || !end_time || !location || !duration_hours) return res.status(400).json({ error: 'Câmpuri obligatorii lipsă.' });

    const multParsed = parseHoursMultiplier(hours_multiplier);
    if (!multParsed.valid) {
      return res.status(400).json({ error: 'Multiplicatorul de ore trebuie să fie între 0.5 și 10.' });
    }
    const cleanMultiplier = multParsed.value;

    const secret = authenticator.generateSecret();

    try {
      const newEvent = await pool.query(
        `INSERT INTO events (title, description, start_time, end_time, location, created_by, duration_hours, hours_multiplier, category, totp_secret) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
        [title, description, start_time, end_time, location, userId, duration_hours, cleanMultiplier, category, secret]
      );
      checkBadgesOnEventCreate(userId, pool);
      await logAction(pool, userId, 'EVENT_CREATE', 'event', newEvent.rows[0].id, {
        title,
        category,
        duration_hours: parseFloat(duration_hours),
        hours_multiplier: cleanMultiplier,
      });

      // LOGICĂ TRIMITERE NOTIFICĂRI
      if (send_notification) {
        try {
          const notificationTitle = 'Un nou eveniment disponibil!';
          const effectiveHrs = Math.round((parseFloat(duration_hours) || 0) * cleanMultiplier * 100) / 100;
          const bonusSuffix = cleanMultiplier > 1
            ? ` ⚡ Bonus ${formatMultiplierLabel(cleanMultiplier)}× ore (${formatHoursLabel(effectiveHrs)}h)!`
            : '';
          const notificationBody = `Evenimentul "${title}" a fost publicat.${bonusSuffix} Intră în aplicație pentru a te înscrie.`;

          const notificationResult = await pool.query(
            'INSERT INTO notifications (title, body) VALUES ($1, $2) RETURNING id',
            [notificationTitle, notificationBody]
          );
          const newNotificationId = notificationResult.rows[0].id;

          const usersQuery = `
            SELECT u.id, pt.token,
                   COALESCE((u.notification_preferences->>'event_announcements')::boolean, true) AS allow_event_push
            FROM users u
            LEFT JOIN push_tokens pt ON u.id = pt.user_id 
            WHERE u.role IN ('voluntar', 'coordonator', 'user')
          `;
          const usersResult = await pool.query(usersQuery);

          if (usersResult.rows.length > 0) {
            const userIds = [...new Set(usersResult.rows.map(user => user.id))];
            const placeholders = userIds.map((_, i) => `($${i * 2 + 1}, $${i * 2 + 2})`).join(', ');
            const flatParams = userIds.flatMap(id => [id, newNotificationId]);
            await pool.query(`INSERT INTO user_notifications (user_id, notification_id) VALUES ${placeholders} ON CONFLICT DO NOTHING`, flatParams);

            const pushTokens = [...new Set(
              usersResult.rows
                .filter(user => user.token && user.allow_event_push !== false)
                .map(user => user.token)
            )];
            if (pushTokens.length > 0) {
              await sendExpoPush(pushTokens, {
                title: notificationTitle,
                body: notificationBody,
                data: { _displayInForeground: true, eventId: newEvent.rows[0].id },
              });
              console.log(`[Push Notify] Notificare event nou trimisă către ${pushTokens.length} tokenuri.`);
            }
          }
        } catch (notifyError) {
          console.error('[Eroare Notificare Event Nou]', notifyError.message);
        }
      }

      res.status(201).json({
        ...newEvent.rows[0],
        hours_multiplier: normalizeHoursMultiplier(newEvent.rows[0].hours_multiplier),
      });
    } catch (error) {
      console.error('Eroare la crearea evenimentului:', error);
      res.status(500).json({ error: 'Eroare server la creare.' });
    }
  });

  // --- RUTE CU PARAMETRU /:id (Trebuie să fie mereu jos) ---

  // GET /:id/participants (Lista de admin)
  router.get('/:id/participants', verifyToken, async (req, res) => {
    const { id } = req.params;
    const { userId, role } = req.user;
    try {
      const hasAccess = await checkEventAccess(id, userId, role, 'CAN_MANAGE_PARTICIPANTS');
      if (!hasAccess) {
        return res.status(403).json({ error: 'Evenimentul nu a fost găsit sau nu aveți permisiunea.' });
      }

      const participantsResult = await pool.query(PARTICIPANTS_QUERY, [id]);
      res.json(participantsResult.rows);
    } catch (error) {
      console.error(`Eroare la preluarea participanților pentru evenimentul ${id}:`, error);
      res.status(500).json({ error: 'Eroare server la preluarea participanților.' });
    }
  });

  // PUT /:id/participants/:targetUserId (Modificare manuală status/ore participant)
  router.put('/:id/participants/:targetUserId', verifyToken, async (req, res) => {
    const { id, targetUserId } = req.params;
    const { userId, role } = req.user;
    const { status, awarded_hours } = req.body;

    const eventIdNum = parseInt(id, 10);
    const targetUserIdNum = parseInt(targetUserId, 10);

    if (isNaN(eventIdNum) || isNaN(targetUserIdNum)) {
      return res.status(400).json({ error: 'ID-uri invalide.' });
    }

    try {
      const hasAccess = await checkEventAccess(eventIdNum, userId, role, 'CAN_MANAGE_PARTICIPANTS');
      if (!hasAccess) {
        return res.status(403).json({ error: 'Nu aveți permisiunea de a modifica prezența la acest eveniment.' });
      }

      const attCheck = await pool.query(
        'SELECT * FROM event_attendance WHERE event_id = $1 AND user_id = $2',
        [eventIdNum, targetUserIdNum]
      );
      if (attCheck.rows.length === 0) {
        return res.status(404).json({ error: 'Utilizatorul nu este înscris la acest eveniment.' });
      }

      const currentAtt = attCheck.rows[0];
      const validStatuses = ['registered', 'checked_in', 'attended'];
      if (status && !validStatuses.includes(status)) {
        return res.status(400).json({ error: 'Status invalid.' });
      }

      let parsedHours = null;
      if (awarded_hours !== undefined && awarded_hours !== null && awarded_hours !== '') {
        parsedHours = parseFloat(awarded_hours);
        if (isNaN(parsedHours) || parsedHours < 0 || parsedHours > 1000) {
          return res.status(400).json({ error: 'Numărul de ore trebuie să fie un număr valid între 0 și 1000.' });
        }
      }

      const currentHoursNum = parseFloat(currentAtt.awarded_hours || 0);
      const isEditingHours = parsedHours !== null && parsedHours !== currentHoursNum;

      if (isEditingHours && role !== 'admin') {
        return res.status(403).json({ error: 'Doar administratorii au permisiunea de a modifica numărul de ore acordate.' });
      }

      const newStatus = status || currentAtt.confirmation_status;
      let newHours = currentAtt.awarded_hours;
      if (role === 'admin' && parsedHours !== null) {
        newHours = parsedHours.toFixed(2);
      } else if (
        (newStatus === 'attended' || newStatus === 'checked_in') &&
        parsedHours === null &&
        (!currentAtt.awarded_hours || parseFloat(currentAtt.awarded_hours) === 0)
      ) {
        const evRes = await pool.query(
          'SELECT duration_hours, hours_multiplier, start_time, end_time FROM events WHERE id = $1',
          [eventIdNum]
        );
        if (evRes.rows.length > 0) {
          const calc = computeEventAwardedHours(evRes.rows[0], null);
          newHours = calc.effectiveFullHours.toFixed(2);
        }
      }

      let checkInTime = currentAtt.check_in_time;
      let checkOutTime = currentAtt.check_out_time;
      let confirmedAt = currentAtt.confirmed_at;

      if (newStatus === 'checked_in') {
        if (!checkInTime) checkInTime = new Date();
        checkOutTime = null;
      } else if (newStatus === 'attended') {
        if (!checkInTime) checkInTime = new Date();
        if (!checkOutTime) checkOutTime = new Date();
        if (!confirmedAt) confirmedAt = new Date();
      } else if (newStatus === 'registered') {
        checkInTime = null;
        checkOutTime = null;
        confirmedAt = null;
        newHours = 0;
      }

      const updateResult = await pool.query(
        `UPDATE event_attendance 
         SET confirmation_status = $1, 
             awarded_hours = $2, 
             check_in_time = $3, 
             check_out_time = $4, 
             confirmed_at = $5 
         WHERE event_id = $6 AND user_id = $7 
         RETURNING *`,
        [newStatus, newHours, checkInTime, checkOutTime, confirmedAt, eventIdNum, targetUserIdNum]
      );

      await logAction(pool, userId, 'PARTICIPANT_UPDATE', 'event_attendance', targetUserIdNum, {
        eventId: eventIdNum,
        newStatus,
        newHours
      });

      if (newStatus === 'attended') {
        checkBadgesOnConfirmation(targetUserIdNum, eventIdNum, pool);
      }

      return res.status(200).json({
        message: 'Datele participantului au fost actualizate cu succes.',
        attendance: updateResult.rows[0]
      });
    } catch (error) {
      console.error('Eroare la modificarea manuală a participantului:', error);
      return res.status(500).json({ error: 'Eroare server la actualizare.' });
    }
  });

  // GET /:id/current-code (Ruta pentru generare QR)
  router.get('/:id/current-code', verifyToken, async (req, res) => {
    const { id } = req.params;
    const { userId, role } = req.user;

    try {
      const hasAccess = await checkEventAccess(id, userId, role, 'CAN_SCAN_QR_ANYWHERE');
      if (!hasAccess) {
        return res.status(403).json({ error: 'Nu ai permisiunea de a genera codul QR.' });
      }

      const eventResult = await pool.query('SELECT totp_secret FROM events WHERE id = $1', [id]);
      if (eventResult.rows.length === 0) {
        return res.status(404).json({ error: 'Eveniment negăsit.' });
      }
      const secret = eventResult.rows[0].totp_secret;
      if (!secret) {
        return res.status(400).json({ error: 'Acest eveniment este vechi și nu are un cod dinamic.' });
      }
      authenticator.options = { step: 15, window: 1 };
      const token = authenticator.generate(secret);
      res.json({ code: token });
    } catch (error) {
      console.error('Eroare la generarea codului TOTP:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // GET /:id/attendees (Lista publică de participanți)
  router.get('/:id/attendees', verifyToken, async (req, res) => {
    const { id } = req.params;
    try {
      const result = await pool.query(ATTENDEES_QUERY, [id]);
      await enrichUsersWithCosmetics(pool, result.rows);
      res.json(result.rows);
    } catch (error) {
      console.error(`Eroare la preluarea participanților publici pentru evenimentul ${id}:`, error);
      res.status(500).json({ error: 'Eroare server la preluarea participanților.' });
    }
  });

  // GET /:id/team (Vezi cine e în echipa evenimentului — protejat)
  router.get('/:id/team', verifyToken, async (req, res) => {
    const { userId, role } = req.user;
    try {
      const hasAccess =
        role === 'admin' ||
        role === 'coordonator' ||
        await checkEventAccess(req.params.id, userId, role, 'CAN_MANAGE_EVENT_TEAMS') ||
        await checkEventAccess(req.params.id, userId, role, 'CAN_EDIT_EVENTS');

      if (!hasAccess) {
        return res.status(403).json({ error: 'Nu ai permisiunea de a vizualiza echipa acestui eveniment.' });
      }

      const result = await pool.query(
        `SELECT u.id, u.display_name, u.first_name, u.last_name, u.email, u.role, u.avatar_url,
                CONCAT(u.first_name, ' ', u.last_name) AS full_name, et.access_level 
         FROM event_teams et 
         JOIN users u ON et.user_id = u.id 
         WHERE et.event_id = $1`,
        [req.params.id]
      );
      res.json(result.rows);
    } catch (error) {
      console.error('!!! EROARE LA ECHIPA EVENIMENTULUI:', error);
      res.status(500).json({ error: 'Eroare la preluarea echipei.' });
    }
  });

  // GET /:id (Detaliile evenimentului)
  router.get('/:id', verifyToken, async (req, res) => {
    const { id } = req.params;
    const { userId } = req.user;

    try {
      const eventResult = await pool.query(EVENT_DETAILS_QUERY, [id, userId]);

      if (eventResult.rows.length === 0) {
        return res.status(404).json({ error: 'Evenimentul nu a fost găsit.' });
      }

      const eventRow = eventResult.rows[0];
      await enrichUsersWithCosmetics(pool, eventRow, {
        frameKeyCol: 'coordinator_frame_key',
        titleKeyCol: 'coordinator_title_key',
        frameOutCol: 'coordinator_frame',
        titleOutCol: 'coordinator_title',
      });
      res.json(eventRow);
    } catch (error) {
      console.error(`Eroare la preluarea detaliilor evenimentului ${id}:`, error);
      res.status(500).json({ error: 'Eroare server la preluarea detaliilor.' });
    }
  });

  // --- ACŢIUNI PE EVENIMENT ---

  // POST /:id/attend (Înscriere)
  router.post('/:id/attend', verifyToken, eventActionLimiter, async (req, res) => {
    try {
      const eventId = req.params.id;
      const userId = req.user.userId;
      const role = req.user.role;

      if (role === 'user') {
        const verifResult = await pool.query(
          'SELECT student_verification_status FROM users WHERE id = $1',
          [userId]
        );
        const verifStatus = verifResult.rows[0]?.student_verification_status;
        if (verifStatus !== 'verified') {
          return res.status(403).json({
            error: 'student_not_verified',
            message: 'Trebuie să îți verifici legitimația de student înainte de a te înscrie la activități.',
            verif_status: verifStatus,
          });
        }
      }

      const eventResult = await pool.query('SELECT * FROM events WHERE id = $1', [eventId]);
      if (eventResult.rows.length === 0) return res.status(404).json({ error: 'Evenimentul nu a fost găsit.' });

      const event = eventResult.rows[0];
      const creatorId = event.created_by;

      if (new Date(event.end_time) < new Date()) {
        return res.status(400).json({ error: 'Nu te poți înscrie la un eveniment care s-a terminat.' });
      }

      const userResult = await pool.query('SELECT display_name, email FROM users WHERE id = $1', [userId]);
      if (userResult.rows.length === 0) return res.status(404).json({ error: 'Utilizator negăsit.' });

      const attendanceResult = await pool.query(
        `INSERT INTO event_attendance (user_id, event_id) 
         VALUES ($1, $2) 
         ON CONFLICT (user_id, event_id) DO NOTHING
         RETURNING *`,
        [userId, eventId]
      );

      if (attendanceResult.rows.length === 0) {
        return res.status(409).json({ message: 'Ești deja înscris la acest eveniment.' });
      }

      try {
        const countResult = await pool.query("SELECT COUNT(*) FROM event_attendance WHERE event_id = $1", [eventId]);
        const participantCount = parseInt(countResult.rows[0].count, 10);

        if (participantCount >= 20) {
          await awardBadge(creatorId, 'EVENT_20_ATTENDEES', pool);
        }
      } catch (badgeError) {
        console.error(`[BadgeService] Eroare la verificarea 'EVENT_20_ATTENDEES' pentru event ${eventId}:`, badgeError);
      }

      checkQuickRegisterBadge(userId, eventId, pool);
      res.status(201).json({ message: 'Înscriere reușită!', attendance: attendanceResult.rows[0] });
    } catch (error) {
      console.error('Eroare la înscrierea la eveniment:', error);
      res.status(500).json({ error: 'Eroare server la înscrierea la eveniment.' });
    }
  });

  // POST /:id/unattend (Retragere)
  router.post('/:id/unattend', verifyToken, eventActionLimiter, async (req, res) => {
    const eventId = req.params.id;
    const userId = req.user.userId;
    try {
      const eventResult = await pool.query('SELECT end_time FROM events WHERE id = $1', [eventId]);
      if (eventResult.rows.length === 0) {
        return res.status(404).json({ error: 'Evenimentul nu a fost găsit.' });
      }
      if (new Date(eventResult.rows[0].end_time) < new Date()) {
        return res.status(400).json({ error: 'Nu te poți retrage de la un eveniment care s-a terminat.' });
      }
      const deleteResult = await pool.query(
        'DELETE FROM event_attendance WHERE event_id = $1 AND user_id = $2 RETURNING *',
        [eventId, userId]
      );
      if (deleteResult.rowCount === 0) {
        return res.status(404).json({ error: 'Nu erai înscris la acest eveniment.' });
      }
      checkBadgesOnUnattend(userId, pool);
      res.status(200).json({ message: 'Retragere reușită.' });
    } catch (error) {
      console.error('Eroare la retragerea de la eveniment:', error);
      res.status(500).json({ error: 'Eroare server la retragere.' });
    }
  });

  // POST /:id/confirm-presence (Scanare QR)
  router.post('/:id/confirm-presence', verifyToken, eventActionLimiter, async (req, res) => {
    const eventId = req.params.id;
    const { userId, role } = req.user;
    const { code } = req.body || {};

    if (!code || (typeof code !== 'string' && typeof code !== 'number')) {
      return res.status(400).json({ error: 'Codul de confirmare lipsă.' });
    }
    const cleanCode = String(code).trim();
    if (!cleanCode) {
      return res.status(400).json({ error: 'Codul de confirmare lipsă.' });
    }

    try {
      if (role === 'user') {
        const verifResult = await pool.query(
          'SELECT student_verification_status FROM users WHERE id = $1',
          [userId]
        );
        const verifStatus = verifResult.rows[0]?.student_verification_status;
        if (verifStatus !== 'verified') {
          return res.status(403).json({
            error: 'student_not_verified',
            message: 'Trebuie să îți verifici legitimația de student înainte de a confirma prezența la activități.',
            verif_status: verifStatus,
          });
        }
      }

      // 1. Preluăm datele evenimentului
      const eventResult = await pool.query('SELECT * FROM events WHERE id = $1', [eventId]);
      if (eventResult.rows.length === 0) return res.status(404).json({ error: 'Eveniment negăsit.' });
      const event = eventResult.rows[0];
      if (!event.totp_secret) {
        return res.status(400).json({ error: 'Acest eveniment nu suportă scanare QR dinamică.' });
      }

      console.log(`[QR SCAN ATTEMPT] eventId=${eventId}, userId=${userId}`);

      // 2. Verificăm codul QR (TOTP) cu toleranță de fereastră (±15s, pas de 15s)
      authenticator.options = { step: 15, window: 1 };
      const isValid = authenticator.check(cleanCode, event.totp_secret);
      if (!isValid) {
        console.warn(`[QR SCAN REJECTED] Cod invalid sau expirat. eventId=${eventId}, userId=${userId}`);
        return res.status(400).json({ error: 'Cod invalid sau expirat.' });
      }

      // 3. Preluăm statusul actual al voluntarului
      const attendanceResult = await pool.query(
        'SELECT confirmation_status, check_in_time, awarded_hours FROM event_attendance WHERE user_id = $1 AND event_id = $2',
        [userId, eventId]
      );

      const attendance = attendanceResult.rows[0];
      const baseCalc = computeEventAwardedHours(event, null);
      const fullDuration = baseCalc.fullDuration;
      const multiplier = baseCalc.multiplier;
      const effectiveFullHours = baseCalc.effectiveFullHours;

      // 4. Protecție scanare repetată: dacă utilizatorul a scanat deja, confirmăm fără eroare
      if (attendance && attendance.check_in_time) {
        const hoursNum = attendance.awarded_hours !== null ? parseFloat(attendance.awarded_hours) : effectiveFullHours;
        console.log(`[QR SCAN INFO] Utilizatorul ${userId} a scanat deja la event ${eventId}. Ore alocate: ${hoursNum}`);
        return res.status(200).json({
          message: `Prezenta ta este deja inregistrata pentru acest eveniment. Ore alocate: ${hoursNum}.`,
          status: attendance.confirmation_status || 'checked_in',
          hours: hoursNum,
          hours_multiplier: multiplier,
          alreadyRecorded: true
        });
      }

      // 5. Calcul punctualitate și ore pe baza sosirii (cu multiplicator de ore)
      const checkInTime = new Date();
      const { awardedHours, punctualityStatus, minutesLate } = computeEventAwardedHours(event, checkInTime);
      let feedbackMessage = '';
      const multNote = multiplier > 1 ? ` (${formatHoursLabel(fullDuration)}h × ${formatMultiplierLabel(multiplier)})` : '';

      if (punctualityStatus === 'on_time') {
        feedbackMessage = `Prezenta confirmata. Ai primit ${formatHoursLabel(awardedHours)} ore${multNote}.`;
      } else if (punctualityStatus === 'late_critical') {
        feedbackMessage = 'Prezenta a fost notata (sosire spre finalul activitatii, 0 ore alocate).';
      } else {
        const lateMultNote = multiplier > 1 ? ` (×${formatMultiplierLabel(multiplier)})` : '';
        feedbackMessage = `Prezenta inregistrata (intarziere ${minutesLate} min). Ai primit ${formatHoursLabel(awardedHours)} ore proportional${lateMultNote}.`;
      }

      // 6. Salvare în baza de date cu status checked_in (rămâne în desfășurare până la finalul evenimentului)
      await pool.query(
        `INSERT INTO event_attendance (user_id, event_id, confirmation_status, check_in_time, awarded_hours, confirmed_at)
         VALUES ($1, $2, 'checked_in', $3, $4, $3)
         ON CONFLICT (user_id, event_id) DO UPDATE SET
           confirmation_status = 'checked_in',
           check_in_time = COALESCE(event_attendance.check_in_time, $3),
           awarded_hours = $4,
           confirmed_at = COALESCE(event_attendance.confirmed_at, $3)`,
        [userId, eventId, checkInTime, awardedHours]
      );

      // 7. Verificare badge-uri automate si colectare badge-uri proaspat deblocate
      const [quickBadges, confirmBadges] = await Promise.all([
        checkQuickRegisterBadge(userId, eventId, pool),
        checkBadgesOnConfirmation(userId, eventId, pool, { viaQrScan: true }),
      ]);
      const seenKeys = new Set();
      const unlockedBadges = [...(quickBadges || []), ...(confirmBadges || [])].filter((b) => {
        if (!b || seenKeys.has(b.key)) return false;
        seenKeys.add(b.key);
        return true;
      });

      console.log(`[QR SCAN SUCCESS] Check-in efectuat pentru user ${userId}, event ${eventId}. Status: ${punctualityStatus}, Ore: ${awardedHours} (x${multiplier})`);
      return res.status(200).json({
        message: feedbackMessage,
        status: 'checked_in',
        hours: awardedHours,
        hours_multiplier: multiplier,
        punctualityStatus: punctualityStatus,
        unlocked_badges: unlockedBadges,
      });

    } catch (error) {
      console.error('Eroare la procesul de scanare:', error);
      res.status(500).json({ error: 'Eroare server.' });
    }
  });

  // --- MANAGEMENT ECHIPĂ ---

  router.post('/:id/team', verifyToken, async (req, res) => {
    const eventId = req.params.id;
    const { userId, role } = req.user;
    const { targetUserId } = req.body;

    try {
      const hasAccess = await checkEventAccess(eventId, userId, role, 'CAN_MANAGE_EVENT_TEAMS');
      if (!hasAccess) return res.status(403).json({ error: 'Nu poți modifica echipa acestui eveniment.' });

      await pool.query(
        "INSERT INTO event_teams (event_id, user_id, access_level) VALUES ($1, $2, 'editor') ON CONFLICT DO NOTHING",
        [eventId, targetUserId]
      );
      res.status(201).json({ message: 'Membru adăugat în echipă cu succes!' });
    } catch (error) {
      res.status(500).json({ error: 'Eroare la adăugarea membrului.' });
    }
  });

  router.delete('/:id/team/:targetUserId', verifyToken, async (req, res) => {
    const { id: eventId, targetUserId } = req.params;
    const { userId, role } = req.user;

    try {
      const hasAccess = await checkEventAccess(eventId, userId, role, 'CAN_MANAGE_EVENT_TEAMS');
      if (!hasAccess) return res.status(403).json({ error: 'Nu poți modifica echipa acestui eveniment.' });

      await pool.query('DELETE FROM event_teams WHERE event_id = $1 AND user_id = $2', [eventId, targetUserId]);
      res.status(200).json({ message: 'Membru eliminat.' });
    } catch (error) {
      res.status(500).json({ error: 'Eroare la eliminarea membrului.' });
    }
  });

  // --- EDITARE ȘI ȘTERGERE EVENIMENT ---

  // PUT /:id (Editare eveniment + recalculare opțională ore participanți)
  router.put('/:id', verifyToken, async (req, res) => {
    const { id } = req.params;
    const { userId, role } = req.user;
    const { title, description, start_time, end_time, location, duration_hours, hours_multiplier, recalculate_hours, category } = req.body;

    try {
      const hasAccess = await checkEventAccess(id, userId, role, 'CAN_EDIT_EVENTS');
      if (!hasAccess) return res.status(403).json({ error: 'Nu ai permisiunea de a edita acest eveniment.' });

      let cleanMultiplier;
      if (hours_multiplier === undefined) {
        const existingRes = await pool.query('SELECT hours_multiplier FROM events WHERE id = $1', [id]);
        if (existingRes.rowCount === 0) {
          return res.status(404).json({ error: 'Evenimentul nu a fost găsit.' });
        }
        cleanMultiplier = normalizeHoursMultiplier(existingRes.rows[0].hours_multiplier);
      } else {
        const multParsed = parseHoursMultiplier(hours_multiplier);
        if (!multParsed.valid) {
          return res.status(400).json({ error: 'Multiplicatorul de ore trebuie să fie între 0.5 și 10.' });
        }
        cleanMultiplier = multParsed.value;
      }

      const updatedEvent = await pool.query(
        `UPDATE events
         SET title = $1, description = $2, start_time = $3, end_time = $4, location = $5,
             duration_hours = $6, hours_multiplier = $7, category = $8
         WHERE id = $9
         RETURNING *`,
        [title, description, start_time, end_time, location, duration_hours, cleanMultiplier, category, id]
      );
      if (updatedEvent.rowCount === 0) {
        return res.status(404).json({ error: 'Evenimentul nu a fost găsit.' });
      }

      const savedEvent = updatedEvent.rows[0];
      let recalculatedCount = 0;

      if (recalculate_hours === true) {
        const existingAttendance = await pool.query(
          `SELECT user_id, check_in_time, confirmation_status
           FROM event_attendance
           WHERE event_id = $1 AND confirmation_status IN ('checked_in', 'attended')`,
          [id]
        );

        for (const att of existingAttendance.rows) {
          const calc = computeEventAwardedHours(savedEvent, att.check_in_time);
          await pool.query(
            `UPDATE event_attendance
             SET awarded_hours = $1
             WHERE event_id = $2 AND user_id = $3`,
            [calc.awardedHours, id, att.user_id]
          );
          recalculatedCount += 1;
        }
      }

      await logAction(pool, userId, 'EVENT_UPDATE', 'event', parseInt(id, 10), {
        title,
        category,
        duration_hours: parseFloat(duration_hours),
        hours_multiplier: cleanMultiplier,
        recalculate_hours: Boolean(recalculate_hours),
        recalculated_count: recalculatedCount,
      });
      res.json({
        ...savedEvent,
        hours_multiplier: normalizeHoursMultiplier(savedEvent.hours_multiplier),
        recalculated_count: recalculatedCount,
      });
    } catch (error) {
      console.error('Eroare la editarea evenimentului:', error);
      res.status(500).json({ error: 'Eroare server la editare.' });
    }
  });

  // DELETE /:id (Ștergere eveniment)
  router.delete('/:id', verifyToken, async (req, res) => {
    const { id } = req.params;
    const { userId, role } = req.user;

    try {
      const hasAccess = await checkEventAccess(id, userId, role, 'CAN_DELETE_EVENTS');
      if (!hasAccess) return res.status(403).json({ error: 'Nu ai permisiunea de a șterge acest eveniment.' });

      const deleteResult = await pool.query('DELETE FROM events WHERE id = $1 RETURNING id', [id]);
      if (deleteResult.rowCount === 0) {
        return res.status(404).json({ error: 'Evenimentul nu a fost găsit.' });
      }
      await logAction(pool, userId, 'EVENT_DELETE', 'event', parseInt(id, 10), {});
      return res.status(200).json({ message: 'Eveniment șters cu succes.' });
    } catch (error) {
      res.status(500).json({ error: 'Eroare server la ștergere.' });
    }
  });

  // GET /:id/attendance-review (Raport prezențe & punctualitate pentru validare rapidă)
  router.get('/:id/attendance-review', verifyToken, async (req, res) => {
    const { id } = req.params;
    const { userId, role } = req.user;

    try {
      const hasAccess = await checkEventAccess(id, userId, role, 'CAN_SCAN_QR_ANYWHERE');
      if (!hasAccess) {
        return res.status(403).json({ error: 'Nu ai permisiunea de a vizualiza prezențele acestui eveniment.' });
      }

      const eventResult = await pool.query(
        `SELECT id, title, start_time, end_time, duration_hours,
                COALESCE(hours_multiplier, 1)::float AS hours_multiplier, category, location
         FROM events WHERE id = $1`,
        [id]
      );
      if (eventResult.rows.length === 0) {
        return res.status(404).json({ error: 'Eveniment negăsit.' });
      }
      const event = eventResult.rows[0];

      const attendeesResult = await pool.query(
        `SELECT 
           u.id as user_id,
           u.display_name,
           u.first_name,
           u.last_name,
           u.email,
           u.avatar_url,
           ea.confirmation_status,
           ea.check_in_time,
           ea.check_out_time,
           ea.awarded_hours,
           ea.confirmed_at
         FROM event_attendance ea
         JOIN users u ON ea.user_id = u.id
         WHERE ea.event_id = $1
         ORDER BY 
           CASE WHEN ea.check_in_time IS NOT NULL THEN 0 ELSE 1 END,
           ea.check_in_time ASC,
           u.last_name ASC`,
        [id]
      );

      const attendees = attendeesResult.rows.map(row => {
        const calc = computeEventAwardedHours(event, row.check_in_time);
        let suggestedHours = calc.awardedHours;

        if (row.confirmation_status === 'attended' && row.awarded_hours !== null) {
          suggestedHours = parseFloat(row.awarded_hours);
        }

        return {
          ...row,
          minutes_late: calc.minutesLate,
          punctuality_status: calc.punctualityStatus,
          suggested_hours: suggestedHours
        };
      });

      res.json({
        event,
        attendees
      });
    } catch (error) {
      console.error('Eroare la attendance-review:', error);
      res.status(500).json({ error: 'Eroare server la preluarea prezențelor.' });
    }
  });

  // POST /:id/bulk-validate (Validare în masă a prezențelor cu ore ajustate)
  router.post('/:id/bulk-validate', verifyToken, async (req, res) => {
    const { id } = req.params;
    const { userId, role } = req.user;
    const { attendees } = req.body || {}; // Array de { userId, hours }

    if (!attendees || !Array.isArray(attendees) || attendees.length === 0) {
      return res.status(400).json({ error: 'Lista de participanți pentru validare este goală.' });
    }

    let client = null;
    let txOpen = false;
    try {
      const hasAccess = await checkEventAccess(id, userId, role, 'CAN_SCAN_QR_ANYWHERE');
      if (!hasAccess) {
        return res.status(403).json({ error: 'Nu ai permisiunea de a valida prezențele pentru acest eveniment.' });
      }

      client = await pool.connect();

      const eventResult = await client.query('SELECT id, title, start_time, end_time, category FROM events WHERE id = $1', [id]);
      if (eventResult.rows.length === 0) {
        return res.status(404).json({ error: 'Eveniment negăsit.' });
      }
      const event = eventResult.rows[0];

      await client.query('BEGIN');
      txOpen = true;

      const validatedUserIds = [];

      for (const item of attendees) {
        const targetUserId = parseInt(item.userId, 10);
        const hours = Math.max(0, parseFloat(item.hours) || 0);

        if (isNaN(targetUserId)) continue;

        await client.query(
          `INSERT INTO event_attendance (user_id, event_id, confirmation_status, awarded_hours, confirmed_at, check_out_time)
           VALUES ($1, $2, 'attended', $3, NOW(), NOW())
           ON CONFLICT (user_id, event_id) DO UPDATE SET
             confirmation_status = 'attended',
             awarded_hours = $3,
             confirmed_at = NOW(),
             check_out_time = COALESCE(event_attendance.check_out_time, NOW())`,
          [targetUserId, id, hours]
        );

        validatedUserIds.push(targetUserId);
      }

      await client.query('COMMIT');
      txOpen = false;
      client.release();
      client = null;

      // Badge-uri (concurrență limitată în loturi de 5) & Audit Log
      const BADGE_BATCH_SIZE = 5;
      for (let i = 0; i < validatedUserIds.length; i += BADGE_BATCH_SIZE) {
        const uidBatch = validatedUserIds.slice(i, i + BADGE_BATCH_SIZE);
        await Promise.allSettled(
          uidBatch.map((uid) => checkBadgesOnConfirmation(uid, id, pool))
        );
      }

      await logAction(pool, userId, 'EVENT_BULK_ATTENDANCE_VALIDATE', 'event', parseInt(id, 10), {
        count: validatedUserIds.length,
        eventTitle: event.title
      });

      // Trimitere Notificări către participanți
      if (validatedUserIds.length > 0) {
        try {
          const notifTitle = 'Prezență Confirmată! 🏆';
          const notifBody = `Prezența ta la "${event.title}" a fost validată și orele au fost adăugate în contul tău.`;

          const notifRes = await pool.query(
            'INSERT INTO notifications (title, body) VALUES ($1, $2) RETURNING id',
            [notifTitle, notifBody]
          );
          const notifId = notifRes.rows[0].id;

          const placeholders = validatedUserIds.map((_, idx) => `($${idx * 2 + 1}, $${idx * 2 + 2})`).join(', ');
          const flatParams = validatedUserIds.flatMap(uid => [uid, notifId]);
          await pool.query(
            `INSERT INTO user_notifications (user_id, notification_id) VALUES ${placeholders} ON CONFLICT DO NOTHING`,
            flatParams
          );

          const tokensRes = await pool.query(
            'SELECT token FROM push_tokens WHERE user_id = ANY($1::int[]) AND token IS NOT NULL',
            [validatedUserIds]
          );
          const pushTokens = tokensRes.rows.map(r => r.token).filter(Boolean);
          await sendExpoPush(pushTokens, {
            title: notifTitle,
            body: notifBody,
            data: { eventId: id, _displayInForeground: true },
          });
        } catch (notifErr) {
          console.error('Eroare notificare bulk attendance:', notifErr);
        }
      }

      res.json({
        success: true,
        validatedCount: validatedUserIds.length,
        message: `Au fost validate cu succes prezențele pentru ${validatedUserIds.length} voluntari.`
      });
    } catch (error) {
      if (txOpen && client) {
        await client.query('ROLLBACK').catch(() => {});
      }
      console.error('Eroare la bulk-validate:', error);
      res.status(500).json({ error: 'Eroare server la validarea prezențelor.' });
    } finally {
      if (client) {
        client.release();
      }
    }
  });

  return router;
};
