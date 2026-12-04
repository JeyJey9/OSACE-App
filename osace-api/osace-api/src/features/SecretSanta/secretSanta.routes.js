const express = require('express');
const crypto = require('crypto');
const { logAction } = require('../../utils/auditLog');
const { notifyUsers } = require('../../utils/notifyUsers');
const { createRequireVerifiedStudent } = require('../../middleware/requireVerifiedStudent');

const router = express.Router();

const EDITION_SELECT_FIELDS = `
  id, year, title, description, budget_text, registration_deadline,
  exchange_date, is_visible, status, drawn_at, created_at, updated_at
`;

async function getOrCreateCurrentEdition(pool) {
  const existing = await pool.query(
    `SELECT ${EDITION_SELECT_FIELDS} FROM secret_santa_editions ORDER BY year DESC LIMIT 1`
  );
  if (existing.rowCount > 0) {
    return existing.rows[0];
  }

  const currentYear = new Date().getFullYear();
  const created = await pool.query(
    `INSERT INTO secret_santa_editions (year, title, description, budget_text, is_visible, status)
     VALUES ($1, $2, $3, $4, false, 'registration')
     ON CONFLICT (year) DO UPDATE SET updated_at = NOW()
     RETURNING ${EDITION_SELECT_FIELDS}`,
    [
      currentYear,
      `Secret Santa O.S.A.C.E. ${currentYear}`,
      'Înscrie-te, completează-ți wishlist-ul și pregătește un cadou surpriză pentru un coleg voluntar!',
      '50 - 70 RON',
    ]
  );
  return created.rows[0];
}

function parseOptionalTimestamp(val) {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const d = new Date(val);
  if (isNaN(d.getTime())) return 'INVALID';
  return d.toISOString();
}

module.exports = (pool, verifyToken, verifyAdmin) => {
  const requireVerifiedStudent = createRequireVerifiedStudent(pool);

  // GET /api/secret-santa/current
  // Returnează ediția vizibilă curentă, starea participării și (după extragere) destinatarul
  router.get('/current', verifyToken, async (req, res) => {
    try {
      const userId = req.user.userId;
      const editionRes = await pool.query(
        `SELECT ${EDITION_SELECT_FIELDS}
         FROM secret_santa_editions
         WHERE is_visible = true
         ORDER BY year DESC
         LIMIT 1`
      );

      if (editionRes.rowCount === 0) {
        return res.json({ enabled: false, edition: null, participant_count: 0, my_participation: null, recipient: null });
      }

      const edition = editionRes.rows[0];

      const [countRes, myRes] = await Promise.all([
        pool.query(
          'SELECT COUNT(*)::int AS total FROM secret_santa_participants WHERE edition_id = $1',
          [edition.id]
        ),
        pool.query(
          `SELECT id, wishlist, dislikes, receiver_id, has_revealed, gift_ready, joined_at
           FROM secret_santa_participants
           WHERE edition_id = $1 AND user_id = $2`,
          [edition.id, userId]
        ),
      ]);

      const participantCount = countRes.rows[0]?.total || 0;
      const myRow = myRes.rows[0] || null;

      const myParticipation = myRow
        ? {
            joined: true,
            wishlist: myRow.wishlist || '',
            dislikes: myRow.dislikes || '',
            has_revealed: !!myRow.has_revealed,
            gift_ready: !!myRow.gift_ready,
            joined_at: myRow.joined_at,
          }
        : {
            joined: false,
            wishlist: '',
            dislikes: '',
            has_revealed: false,
            gift_ready: false,
            joined_at: null,
          };

      let recipient = null;
      if ((edition.status === 'drawn' || edition.status === 'finished') && myRow?.receiver_id) {
        const recRes = await pool.query(
          `SELECT u.id, u.display_name, u.first_name, u.last_name, u.avatar_url,
                  p.wishlist, p.dislikes
           FROM users u
           LEFT JOIN secret_santa_participants p
             ON p.user_id = u.id AND p.edition_id = $1
           WHERE u.id = $2`,
          [edition.id, myRow.receiver_id]
        );
        if (recRes.rowCount > 0) {
          recipient = recRes.rows[0];
        }
      }

      return res.json({
        enabled: true,
        edition,
        participant_count: participantCount,
        my_participation: myParticipation,
        recipient,
      });
    } catch (err) {
      console.error('[SecretSanta] Eroare GET /current:', err);
      return res.status(500).json({ error: 'Eroare server la încărcarea Secret Santa.' });
    }
  });

  // POST /api/secret-santa/join
  // Înscriere sau actualizare wishlist/alergii (doar conturi verificate / admin / coordonator)
  router.post('/join', verifyToken, requireVerifiedStudent, async (req, res) => {
    try {
      const userId = req.user.userId;
      const wishlist = typeof req.body?.wishlist === 'string' ? req.body.wishlist.trim() : '';
      const dislikes = typeof req.body?.dislikes === 'string' ? req.body.dislikes.trim() : '';

      if (wishlist.length > 500) {
        return res.status(400).json({ error: 'Wishlist-ul poate avea cel mult 500 de caractere.' });
      }
      if (dislikes.length > 300) {
        return res.status(400).json({ error: 'Secțiunea de preferințe/alergii poate avea cel mult 300 de caractere.' });
      }

      const editionRes = await pool.query(
        `SELECT ${EDITION_SELECT_FIELDS}
         FROM secret_santa_editions
         WHERE is_visible = true
         ORDER BY year DESC
         LIMIT 1`
      );

      if (editionRes.rowCount === 0) {
        return res.status(404).json({ error: 'Secret Santa nu este activ momentan.' });
      }

      const edition = editionRes.rows[0];
      if (edition.status !== 'registration') {
        return res.status(400).json({ error: 'Înscrierile pentru această ediție s-au încheiat.' });
      }

      const upsertRes = await pool.query(
        `INSERT INTO secret_santa_participants (edition_id, user_id, wishlist, dislikes)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (edition_id, user_id)
         DO UPDATE SET wishlist = EXCLUDED.wishlist, dislikes = EXCLUDED.dislikes, updated_at = NOW()
         RETURNING id, wishlist, dislikes, has_revealed, gift_ready, joined_at`,
        [edition.id, userId, wishlist, dislikes]
      );

      return res.json({
        message: 'Preferințele Secret Santa au fost salvate.',
        my_participation: {
          joined: true,
          wishlist: upsertRes.rows[0].wishlist,
          dislikes: upsertRes.rows[0].dislikes,
          has_revealed: !!upsertRes.rows[0].has_revealed,
          gift_ready: !!upsertRes.rows[0].gift_ready,
          joined_at: upsertRes.rows[0].joined_at,
        },
      });
    } catch (err) {
      console.error('[SecretSanta] Eroare POST /join:', err);
      return res.status(500).json({ error: 'Eroare server la salvarea înscrierii.' });
    }
  });

  // DELETE /api/secret-santa/leave
  router.delete('/leave', verifyToken, async (req, res) => {
    try {
      const userId = req.user.userId;
      const editionRes = await pool.query(
        `SELECT id, status FROM secret_santa_editions WHERE is_visible = true ORDER BY year DESC LIMIT 1`
      );
      if (editionRes.rowCount === 0) {
        return res.status(404).json({ error: 'Ediția Secret Santa nu este activă.' });
      }
      const edition = editionRes.rows[0];
      if (edition.status !== 'registration') {
        return res.status(400).json({ error: 'Nu te mai poți retrage după efectuarea extragerii.' });
      }

      await pool.query(
        'DELETE FROM secret_santa_participants WHERE edition_id = $1 AND user_id = $2',
        [edition.id, userId]
      );

      return res.json({ message: 'Te-ai retras din ediția curentă de Secret Santa.' });
    } catch (err) {
      console.error('[SecretSanta] Eroare DELETE /leave:', err);
      return res.status(500).json({ error: 'Eroare server la retragere.' });
    }
  });

  // POST /api/secret-santa/reveal
  router.post('/reveal', verifyToken, async (req, res) => {
    try {
      const userId = req.user.userId;
      const editionRes = await pool.query(
        `SELECT id, status FROM secret_santa_editions WHERE is_visible = true ORDER BY year DESC LIMIT 1`
      );
      if (editionRes.rowCount === 0) {
        return res.status(404).json({ error: 'Ediția Secret Santa nu a fost găsită.' });
      }
      const edition = editionRes.rows[0];
      if (edition.status !== 'drawn' && edition.status !== 'finished') {
        return res.status(400).json({ error: 'Extragerea nu a fost efectuată încă.' });
      }

      const upd = await pool.query(
        `UPDATE secret_santa_participants
         SET has_revealed = true, updated_at = NOW()
         WHERE edition_id = $1 AND user_id = $2 AND receiver_id IS NOT NULL
         RETURNING has_revealed`,
        [edition.id, userId]
      );
      if (upd.rowCount === 0) {
        return res.status(404).json({ error: 'Nu ești înscris în această extragere.' });
      }

      return res.json({ has_revealed: true });
    } catch (err) {
      console.error('[SecretSanta] Eroare POST /reveal:', err);
      return res.status(500).json({ error: 'Eroare server la dezvăluirea destinatarului.' });
    }
  });

  // PATCH /api/secret-santa/gift-ready
  router.patch('/gift-ready', verifyToken, async (req, res) => {
    try {
      const userId = req.user.userId;
      const giftReady = !!req.body?.gift_ready;

      const editionRes = await pool.query(
        `SELECT id, status FROM secret_santa_editions WHERE is_visible = true ORDER BY year DESC LIMIT 1`
      );
      if (editionRes.rowCount === 0) {
        return res.status(404).json({ error: 'Ediția Secret Santa nu a fost găsită.' });
      }
      const edition = editionRes.rows[0];
      if (edition.status !== 'drawn' && edition.status !== 'finished') {
        return res.status(400).json({ error: 'Această opțiune este disponibilă după extragere.' });
      }

      const upd = await pool.query(
        `UPDATE secret_santa_participants
         SET gift_ready = $1, updated_at = NOW()
         WHERE edition_id = $2 AND user_id = $3 AND receiver_id IS NOT NULL
         RETURNING gift_ready`,
        [giftReady, edition.id, userId]
      );
      if (upd.rowCount === 0) {
        return res.status(404).json({ error: 'Nu ești înscris în această extragere.' });
      }

      return res.json({ gift_ready: !!upd.rows[0].gift_ready });
    } catch (err) {
      console.error('[SecretSanta] Eroare PATCH /gift-ready:', err);
      return res.status(500).json({ error: 'Eroare server la actualizarea statusului cadoului.' });
    }
  });

  // --- RUTE ADMIN ---

  // GET /api/secret-santa/admin/current
  // NOTĂ DE CONFIDENȚIALITATE: NU returnăm receiver_id în lista participanților (anti-spoiler pentru Admin)
  router.get('/admin/current', verifyToken, verifyAdmin, async (req, res) => {
    try {
      const edition = await getOrCreateCurrentEdition(pool);
      const participantsRes = await pool.query(
        `SELECT p.id, p.user_id, p.has_revealed, p.gift_ready, p.joined_at,
                (LENGTH(TRIM(COALESCE(p.wishlist, ''))) > 0) AS has_wishlist,
                u.display_name, u.first_name, u.last_name, u.avatar_url, u.email, u.role, u.student_verification_status
         FROM secret_santa_participants p
         JOIN users u ON u.id = p.user_id
         WHERE p.edition_id = $1
         ORDER BY p.joined_at ASC`,
        [edition.id]
      );

      const participants = participantsRes.rows;
      const stats = {
        total_participants: participants.length,
        revealed_count: participants.filter((p) => p.has_revealed).length,
        gift_ready_count: participants.filter((p) => p.gift_ready).length,
      };

      return res.json({ edition, participants, stats });
    } catch (err) {
      console.error('[SecretSanta] Eroare GET /admin/current:', err);
      return res.status(500).json({ error: 'Eroare server la încărcarea panoului Secret Santa.' });
    }
  });

  // PUT /api/secret-santa/admin/settings
  router.put('/admin/settings', verifyToken, verifyAdmin, async (req, res) => {
    try {
      const edition = await getOrCreateCurrentEdition(pool);
      const {
        title,
        description,
        budget_text,
        registration_deadline,
        exchange_date,
        is_visible,
        status,
      } = req.body || {};

      const cleanTitle = title !== undefined ? String(title).trim() : edition.title;
      if (cleanTitle.length < 3 || cleanTitle.length > 120) {
        return res.status(400).json({ error: 'Titlul trebuie să aibă între 3 și 120 de caractere.' });
      }

      const cleanDescription = description !== undefined ? String(description).trim() : edition.description;
      if (cleanDescription.length > 1500) {
        return res.status(400).json({ error: 'Descrierea poate avea cel mult 1500 de caractere.' });
      }

      const cleanBudget = budget_text !== undefined ? String(budget_text).trim() : edition.budget_text;
      if (cleanBudget.length > 80) {
        return res.status(400).json({ error: 'Bugetul poate avea cel mult 80 de caractere.' });
      }

      const parsedDeadline = parseOptionalTimestamp(registration_deadline);
      if (parsedDeadline === 'INVALID') {
        return res.status(400).json({ error: 'Data limită de înscriere este invalidă.' });
      }
      const parsedExchange = parseOptionalTimestamp(exchange_date);
      if (parsedExchange === 'INVALID') {
        return res.status(400).json({ error: 'Data schimbului de cadouri este invalidă.' });
      }

      let nextStatus = edition.status;
      if (status !== undefined) {
        if (!['registration', 'finished'].includes(status)) {
          return res.status(400).json({ error: 'Status invalid. Folosește butonul de extragere sau resetare pentru starea "drawn".' });
        }
        if (status === 'registration' && edition.status === 'drawn') {
          return res.status(400).json({ error: 'Folosește resetarea extragerii pentru a redeschide înscrierile.' });
        }
        nextStatus = status;
      }

      const nextVisible = is_visible !== undefined ? !!is_visible : edition.is_visible;

      const upd = await pool.query(
        `UPDATE secret_santa_editions
         SET title = $1,
             description = $2,
             budget_text = $3,
             registration_deadline = $4,
             exchange_date = $5,
             is_visible = $6,
             status = $7,
             updated_at = NOW()
         WHERE id = $8
         RETURNING ${EDITION_SELECT_FIELDS}`,
        [
          cleanTitle,
          cleanDescription,
          cleanBudget,
          parsedDeadline !== undefined ? parsedDeadline : edition.registration_deadline,
          parsedExchange !== undefined ? parsedExchange : edition.exchange_date,
          nextVisible,
          nextStatus,
          edition.id,
        ]
      );

      await logAction(pool, req.user.userId, 'SECRET_SANTA_SETTINGS_UPDATE', 'secret_santa', edition.id, {
        year: edition.year,
        is_visible: nextVisible,
        status: nextStatus,
      });

      return res.json({
        message: 'Setările Secret Santa au fost salvate.',
        edition: upd.rows[0],
      });
    } catch (err) {
      console.error('[SecretSanta] Eroare PUT /admin/settings:', err);
      return res.status(500).json({ error: 'Eroare server la salvarea setărilor.' });
    }
  });

  // POST /api/secret-santa/admin/new-edition
  router.post('/admin/new-edition', verifyToken, verifyAdmin, async (req, res) => {
    const requestedYear = parseInt(req.body?.year, 10) || new Date().getFullYear() + 1;
    if (requestedYear < 2024 || requestedYear > 2100) {
      return res.status(400).json({ error: 'An invalid pentru ediția nouă.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`UPDATE secret_santa_editions SET is_visible = false, updated_at = NOW()`);

      const inserted = await client.query(
        `INSERT INTO secret_santa_editions (year, title, description, budget_text, is_visible, status)
         VALUES ($1, $2, $3, $4, false, 'registration')
         ON CONFLICT (year) DO UPDATE SET updated_at = NOW()
         RETURNING ${EDITION_SELECT_FIELDS}`,
        [
          requestedYear,
          `Secret Santa O.S.A.C.E. ${requestedYear}`,
          'Înscrie-te, completează-ți wishlist-ul și pregătește un cadou surpriză pentru un coleg voluntar!',
          '50 - 70 RON',
        ]
      );
      await client.query('COMMIT');

      await logAction(pool, req.user.userId, 'SECRET_SANTA_NEW_EDITION', 'secret_santa', inserted.rows[0].id, {
        year: requestedYear,
      });

      return res.status(201).json({ edition: inserted.rows[0] });
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('[SecretSanta] Eroare POST /admin/new-edition:', err);
      return res.status(500).json({ error: 'Eroare server la crearea ediției noi.' });
    } finally {
      client.release();
    }
  });

  // DELETE /api/secret-santa/admin/participants/:userId
  router.delete('/admin/participants/:userId', verifyToken, verifyAdmin, async (req, res) => {
    try {
      const targetUserId = parseInt(req.params.userId, 10);
      if (isNaN(targetUserId)) {
        return res.status(400).json({ error: 'ID utilizator invalid.' });
      }

      const edition = await getOrCreateCurrentEdition(pool);
      if (edition.status !== 'registration') {
        return res.status(400).json({ error: 'Nu poți elimina participanți după efectuarea extragerii.' });
      }

      const delRes = await pool.query(
        'DELETE FROM secret_santa_participants WHERE edition_id = $1 AND user_id = $2 RETURNING user_id',
        [edition.id, targetUserId]
      );

      if (delRes.rowCount === 0) {
        return res.status(404).json({ error: 'Participantul nu a fost găsit în această ediție.' });
      }

      await logAction(pool, req.user.userId, 'SECRET_SANTA_REMOVE_PARTICIPANT', 'secret_santa', edition.id, {
        removed_user_id: targetUserId,
      });

      return res.json({ message: 'Participant eliminat cu succes.' });
    } catch (err) {
      console.error('[SecretSanta] Eroare DELETE /admin/participants:', err);
      return res.status(500).json({ error: 'Eroare server la eliminarea participantului.' });
    }
  });

  // POST /api/secret-santa/admin/draw
  // Extragere atomică cu crypto.randomInt într-un singur ciclu Hamiltonian (nimeni nu se extrage pe sine)
  router.post('/admin/draw', verifyToken, verifyAdmin, async (req, res) => {
    const client = await pool.connect();
    let edition;
    let drawnUserIds = [];

    try {
      await client.query('BEGIN');

      const edRes = await client.query(
        `SELECT ${EDITION_SELECT_FIELDS}
         FROM secret_santa_editions
         ORDER BY year DESC
         LIMIT 1
         FOR UPDATE`
      );
      if (edRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Nu există nicio ediție Secret Santa configurată.' });
      }
      edition = edRes.rows[0];

      if (edition.status !== 'registration') {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Extragerea a fost deja efectuată sau ediția s-a încheiat.' });
      }

      const partRes = await client.query(
        `SELECT p.id, p.user_id
         FROM secret_santa_participants p
         JOIN users u ON u.id = p.user_id
         WHERE p.edition_id = $1
           AND (u.role IN ('admin', 'coordonator') OR u.student_verification_status = 'verified')
         FOR UPDATE OF p`,
        [edition.id]
      );

      const eligible = partRes.rows;
      if (eligible.length < 2) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: 'Sunt necesari cel puțin 2 participanți eligibili (verificați) pentru extragere.',
        });
      }

      // Fisher-Yates cu crypto.randomInt (CSPRNG)
      const shuffled = [...eligible];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }

      // Ciclu unic: shuffled[i] -> shuffled[(i + 1) % n]
      for (let i = 0; i < shuffled.length; i++) {
        const giver = shuffled[i];
        const receiver = shuffled[(i + 1) % shuffled.length];
        await client.query(
          `UPDATE secret_santa_participants
           SET receiver_id = $1, has_revealed = false, gift_ready = false, updated_at = NOW()
           WHERE id = $2`,
          [receiver.user_id, giver.id]
        );
      }

      const updEd = await client.query(
        `UPDATE secret_santa_editions
         SET status = 'drawn', drawn_at = NOW(), drawn_by = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING ${EDITION_SELECT_FIELDS}`,
        [req.user.userId, edition.id]
      );

      edition = updEd.rows[0];
      drawnUserIds = shuffled.map((p) => p.user_id);

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('[SecretSanta] Eroare POST /admin/draw:', err);
      return res.status(500).json({ error: 'Eroare server la efectuarea extragerii.' });
    } finally {
      client.release();
    }

    await logAction(pool, req.user.userId, 'SECRET_SANTA_DRAW', 'secret_santa', edition.id, {
      year: edition.year,
      participant_count: drawnUserIds.length,
    });

    await notifyUsers(pool, {
      title: 'Secret Santa: Extragerea a avut loc! 🎁',
      body: 'Intră în aplicație pentru a descoperi cui îi pregătești cadoul anul acesta!',
      userIds: drawnUserIds,
      data: { screen: 'SecretSanta' },
    });

    return res.json({
      message: `Extragerea a fost efectuată pentru ${drawnUserIds.length} participanți.`,
      edition,
      participant_count: drawnUserIds.length,
    });
  });

  // POST /api/secret-santa/admin/reset
  router.post('/admin/reset', verifyToken, verifyAdmin, async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const edRes = await client.query(
        `SELECT ${EDITION_SELECT_FIELDS} FROM secret_santa_editions ORDER BY year DESC LIMIT 1 FOR UPDATE`
      );
      if (edRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Ediția nu a fost găsită.' });
      }
      const edition = edRes.rows[0];

      await client.query(
        `UPDATE secret_santa_participants
         SET receiver_id = NULL, has_revealed = false, gift_ready = false, updated_at = NOW()
         WHERE edition_id = $1`,
        [edition.id]
      );

      const updEd = await client.query(
        `UPDATE secret_santa_editions
         SET status = 'registration', drawn_at = NULL, drawn_by = NULL, updated_at = NOW()
         WHERE id = $1
         RETURNING ${EDITION_SELECT_FIELDS}`,
        [edition.id]
      );

      await client.query('COMMIT');

      await logAction(pool, req.user.userId, 'SECRET_SANTA_RESET', 'secret_santa', edition.id, {
        year: edition.year,
      });

      return res.json({
        message: 'Extragerea a fost resetată. Înscrierile sunt din nou deschise.',
        edition: updEd.rows[0],
      });
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('[SecretSanta] Eroare POST /admin/reset:', err);
      return res.status(500).json({ error: 'Eroare server la resetarea extragerii.' });
    } finally {
      client.release();
    }
  });

  // POST /api/secret-santa/admin/notify
  // Trimite notificare push tuturor voluntarilor pentru anunțarea Secret Santa
  router.post('/admin/notify', verifyToken, verifyAdmin, async (req, res) => {
    try {
      const edition = await getOrCreateCurrentEdition(pool);
      const customTitle = typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : `${edition.title} 🎅`;
      const customBody = typeof req.body?.body === 'string' && req.body.body.trim()
        ? req.body.body.trim()
        : 'Au început înscrierile la Secret Santa! Intră în aplicație și adaugă-ți wishlist-ul.';

      const result = await notifyUsers(pool, {
        title: customTitle,
        body: customBody,
        userIds: null,
        data: { screen: 'SecretSanta' },
        respectEventPreference: true,
      });

      await logAction(pool, req.user.userId, 'SECRET_SANTA_NOTIFY', 'secret_santa', edition.id, {
        users_notified: result.usersNotified,
        push_sent: result.pushSent,
      });

      return res.json({
        message: `Notificarea a fost trimisă către ${result.usersNotified} utilizatori.`,
        ...result,
      });
    } catch (err) {
      console.error('[SecretSanta] Eroare POST /admin/notify:', err);
      return res.status(500).json({ error: 'Eroare server la trimiterea notificării.' });
    }
  });

  return router;
};
