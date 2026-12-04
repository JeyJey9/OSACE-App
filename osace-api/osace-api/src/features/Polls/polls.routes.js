const express = require('express');
const { logAction } = require('../../utils/auditLog');
const { notifyUsers } = require('../../utils/notifyUsers');
const { createRequireVerifiedStudent } = require('../../middleware/requireVerifiedStudent');

const router = express.Router();

function isPollClosed(poll) {
  if (!poll) return true;
  if (poll.is_closed) return true;
  if (poll.closes_at && new Date(poll.closes_at) <= new Date()) return true;
  return false;
}

/**
 * Hidrateaza o lista de poll-uri cu optiuni, numar de voturi si optiunile votate de userId,
 * in maximum 3 interogari SQL indiferent de numarul de poll-uri.
 */
async function hydratePolls(db, polls, userId, { includeManagerStats = false } = {}) {
  if (!Array.isArray(polls) || polls.length === 0) return [];
  const pollIds = polls.map((p) => p.id);

  const [optionsRes, votesRes, votersRes, myVotesRes] = await Promise.all([
    db.query(
      `SELECT id, poll_id, label, position
       FROM poll_options
       WHERE poll_id = ANY($1::int[])
       ORDER BY poll_id ASC, position ASC, id ASC`,
      [pollIds]
    ),
    db.query(
      `SELECT poll_id, option_id, COUNT(*)::int AS votes
       FROM poll_votes
       WHERE poll_id = ANY($1::int[])
       GROUP BY poll_id, option_id`,
      [pollIds]
    ),
    db.query(
      `SELECT poll_id, COUNT(DISTINCT user_id)::int AS total_voters
       FROM poll_votes
       WHERE poll_id = ANY($1::int[])
       GROUP BY poll_id`,
      [pollIds]
    ),
    userId
      ? db.query(
          `SELECT poll_id, option_id
           FROM poll_votes
           WHERE poll_id = ANY($1::int[]) AND user_id = $2`,
          [pollIds, userId]
        )
      : Promise.resolve({ rows: [] }),
  ]);

  const voteCountMap = new Map();
  votesRes.rows.forEach((r) => {
    voteCountMap.set(`${r.poll_id}:${r.option_id}`, r.votes);
  });

  const totalVotersMap = new Map();
  votersRes.rows.forEach((r) => {
    totalVotersMap.set(r.poll_id, r.total_voters);
  });

  const myVotesMap = new Map();
  myVotesRes.rows.forEach((r) => {
    if (!myVotesMap.has(r.poll_id)) myVotesMap.set(r.poll_id, []);
    myVotesMap.get(r.poll_id).push(r.option_id);
  });

  const optionsByPoll = new Map();
  optionsRes.rows.forEach((opt) => {
    if (!optionsByPoll.has(opt.poll_id)) optionsByPoll.set(opt.poll_id, []);
    optionsByPoll.get(opt.poll_id).push(opt);
  });

  return polls.map((poll) => {
    const effectiveClosed = isPollClosed(poll);
    const myVotes = myVotesMap.get(poll.id) || [];
    const hasVoted = myVotes.length > 0;
    const totalVoters = totalVotersMap.get(poll.id) || 0;
    const rawOptions = optionsByPoll.get(poll.id) || [];
    const totalSelections = rawOptions.reduce(
      (sum, o) => sum + (voteCountMap.get(`${poll.id}:${o.id}`) || 0),
      0
    );

    const canSeeResults =
      includeManagerStats ||
      effectiveClosed ||
      hasVoted ||
      !!poll.show_results_before_vote;

    const options = rawOptions.map((opt) => {
      const count = voteCountMap.get(`${poll.id}:${opt.id}`) || 0;
      const pctBase = poll.allow_multiple ? totalVoters : totalSelections;
      const percentage = pctBase > 0 ? Math.round((count / pctBase) * 100) : 0;

      return {
        id: opt.id,
        label: opt.label,
        position: opt.position,
        vote_count: canSeeResults ? count : null,
        percentage: canSeeResults ? percentage : null,
      };
    });

    return {
      id: poll.id,
      question: poll.question,
      description: poll.description || '',
      allow_multiple: !!poll.allow_multiple,
      is_anonymous: !!poll.is_anonymous,
      allow_vote_change: !!poll.allow_vote_change,
      show_results_before_vote: !!poll.show_results_before_vote,
      is_active: !!poll.is_active,
      is_closed: !!poll.is_closed,
      effective_closed: effectiveClosed,
      closes_at: poll.closes_at,
      created_by: poll.created_by,
      created_by_name: poll.created_by_name || null,
      created_at: poll.created_at,
      updated_at: poll.updated_at,
      total_voters: totalVoters,
      has_voted: hasVoted,
      my_votes: myVotes,
      can_see_results: canSeeResults,
      options,
    };
  });
}

module.exports = (pool, verifyToken, verifyManager) => {
  const requireVerifiedStudent = createRequireVerifiedStudent(pool);

  // GET /api/polls/active
  // Returnează poll-urile active vizibile sus în ecranul Noutăți
  router.get('/active', verifyToken, async (req, res) => {
    try {
      const pollsRes = await pool.query(
        `SELECT p.*, u.display_name AS created_by_name
         FROM polls p
         LEFT JOIN users u ON u.id = p.created_by
         WHERE p.is_active = true
         ORDER BY
           (p.is_closed OR (p.closes_at IS NOT NULL AND p.closes_at <= NOW())) ASC,
           p.created_at DESC
         LIMIT 10`
      );

      const hydrated = await hydratePolls(pool, pollsRes.rows, req.user.userId);
      return res.json(hydrated);
    } catch (err) {
      console.error('[Polls] Eroare GET /active:', err);
      return res.status(500).json({ error: 'Eroare server la încărcarea sondajelor.' });
    }
  });

  // POST /api/polls/:id/vote
  // Votează (sau schimbă votul dacă allow_vote_change = true). Necesită cont verificat.
  router.post('/:id/vote', verifyToken, requireVerifiedStudent, async (req, res) => {
    const pollId = parseInt(req.params.id, 10);
    if (isNaN(pollId) || pollId <= 0) {
      return res.status(400).json({ error: 'ID sondaj invalid.' });
    }

    const rawIds = Array.isArray(req.body?.option_ids) ? req.body.option_ids : [];
    const optionIds = [...new Set(rawIds.map((x) => parseInt(x, 10)).filter((x) => !isNaN(x) && x > 0))];
    if (optionIds.length === 0) {
      return res.status(400).json({ error: 'Selectează cel puțin o opțiune.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1, $2)', [pollId, req.user.userId]);

      const pollRes = await client.query('SELECT * FROM polls WHERE id = $1 FOR UPDATE', [pollId]);
      if (pollRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Sondajul nu a fost găsit.' });
      }
      const poll = pollRes.rows[0];

      if (!poll.is_active || isPollClosed(poll)) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Acest sondaj este închis.' });
      }

      if (!poll.allow_multiple && optionIds.length > 1) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Acest sondaj permite alegerea unei singure opțiuni.' });
      }

      const validOptsRes = await client.query(
        'SELECT id FROM poll_options WHERE poll_id = $1 AND id = ANY($2::int[])',
        [pollId, optionIds]
      );
      if (validOptsRes.rowCount !== optionIds.length) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Una sau mai multe opțiuni selectate sunt invalide.' });
      }

      const existingRes = await client.query(
        'SELECT id FROM poll_votes WHERE poll_id = $1 AND user_id = $2',
        [pollId, req.user.userId]
      );
      if (existingRes.rowCount > 0 && !poll.allow_vote_change) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          error: 'already_voted',
          message: 'Ai votat deja la acest sondaj.',
        });
      }

      if (existingRes.rowCount > 0) {
        await client.query(
          'DELETE FROM poll_votes WHERE poll_id = $1 AND user_id = $2',
          [pollId, req.user.userId]
        );
      }

      const placeholders = optionIds.map((_, i) => `($1, $2, $${i + 3})`).join(', ');
      await client.query(
        `INSERT INTO poll_votes (poll_id, user_id, option_id) VALUES ${placeholders}`,
        [pollId, req.user.userId, ...optionIds]
      );

      await client.query('COMMIT');

      const [hydrated] = await hydratePolls(pool, [poll], req.user.userId);
      return res.json({
        message: 'Votul tău a fost înregistrat!',
        poll: hydrated,
      });
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('[Polls] Eroare POST /:id/vote:', err);
      return res.status(500).json({ error: 'Eroare server la înregistrarea votului.' });
    } finally {
      client.release();
    }
  });

  // --- RUTE ADMIN + COORDONATORI ---

  // GET /api/polls/admin
  router.get('/admin', verifyToken, verifyManager, async (req, res) => {
    try {
      const pollsRes = await pool.query(
        `SELECT p.*, u.display_name AS created_by_name
         FROM polls p
         LEFT JOIN users u ON u.id = p.created_by
         ORDER BY p.created_at DESC`
      );
      const hydrated = await hydratePolls(pool, pollsRes.rows, req.user.userId, { includeManagerStats: true });
      return res.json(hydrated);
    } catch (err) {
      console.error('[Polls] Eroare GET /admin:', err);
      return res.status(500).json({ error: 'Eroare server la listarea sondajelor.' });
    }
  });

  // POST /api/polls/admin
  router.post('/admin', verifyToken, verifyManager, async (req, res) => {
    const {
      question,
      description = '',
      options,
      allow_multiple = false,
      is_anonymous = true,
      allow_vote_change = false,
      show_results_before_vote = false,
      is_active = true,
      closes_at = null,
      send_notification = false,
    } = req.body || {};

    const cleanQuestion = typeof question === 'string' ? question.trim() : '';
    if (cleanQuestion.length < 3 || cleanQuestion.length > 200) {
      return res.status(400).json({ error: 'Întrebarea trebuie să aibă între 3 și 200 de caractere.' });
    }

    const cleanDescription = typeof description === 'string' ? description.trim() : '';
    if (cleanDescription.length > 600) {
      return res.status(400).json({ error: 'Descrierea poate avea cel mult 600 de caractere.' });
    }

    const cleanOptions = Array.isArray(options)
      ? options.map((o) => (typeof o === 'string' ? o.trim() : '')).filter(Boolean)
      : [];

    if (cleanOptions.length < 2 || cleanOptions.length > 8) {
      return res.status(400).json({ error: 'Sondajul trebuie să aibă între 2 și 8 opțiuni.' });
    }
    if (cleanOptions.some((o) => o.length > 120)) {
      return res.status(400).json({ error: 'Fiecare opțiune poate avea cel mult 120 de caractere.' });
    }

    let parsedClosesAt = null;
    if (closes_at) {
      const d = new Date(closes_at);
      if (isNaN(d.getTime())) {
        return res.status(400).json({ error: 'Data de închidere este invalidă.' });
      }
      parsedClosesAt = d.toISOString();
    }

    const client = await pool.connect();
    let createdPoll;
    try {
      await client.query('BEGIN');

      const pollRes = await client.query(
        `INSERT INTO polls (
           question, description, allow_multiple, is_anonymous, allow_vote_change,
           show_results_before_vote, is_active, closes_at, created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          cleanQuestion,
          cleanDescription,
          !!allow_multiple,
          !!is_anonymous,
          !!allow_vote_change,
          !!show_results_before_vote,
          !!is_active,
          parsedClosesAt,
          req.user.userId,
        ]
      );
      createdPoll = pollRes.rows[0];

      const optPlaceholders = cleanOptions.map((_, i) => `($1, $${i * 2 + 2}, $${i * 2 + 3})`).join(', ');
      const optParams = [createdPoll.id, ...cleanOptions.flatMap((label, idx) => [label, idx])];
      await client.query(
        `INSERT INTO poll_options (poll_id, label, position) VALUES ${optPlaceholders}`,
        optParams
      );

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('[Polls] Eroare POST /admin:', err);
      return res.status(500).json({ error: 'Eroare server la crearea sondajului.' });
    } finally {
      client.release();
    }

    await logAction(pool, req.user.userId, 'POLL_CREATE', 'poll', createdPoll.id, {
      question: cleanQuestion,
      options_count: cleanOptions.length,
      is_anonymous: !!is_anonymous,
    });

    if (send_notification && createdPoll.is_active) {
      await notifyUsers(pool, {
        title: 'Sondaj nou în O.S.A.C.E.! 🗳️',
        body: cleanQuestion,
        userIds: null,
        data: { screen: 'NewsFeed', pollId: createdPoll.id },
        respectEventPreference: true,
      });
    }

    const [hydrated] = await hydratePolls(pool, [createdPoll], req.user.userId, { includeManagerStats: true });
    return res.status(201).json(hydrated);
  });

  // PUT /api/polls/admin/:id
  router.put('/admin/:id', verifyToken, verifyManager, async (req, res) => {
    const pollId = parseInt(req.params.id, 10);
    if (isNaN(pollId) || pollId <= 0) {
      return res.status(400).json({ error: 'ID sondaj invalid.' });
    }

    const client = await pool.connect();
    let updatedPoll;
    try {
      await client.query('BEGIN');
      const curRes = await client.query('SELECT * FROM polls WHERE id = $1 FOR UPDATE', [pollId]);
      if (curRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Sondajul nu a fost găsit.' });
      }
      const cur = curRes.rows[0];

      const {
        question,
        description,
        options,
        allow_multiple,
        is_anonymous,
        allow_vote_change,
        show_results_before_vote,
        is_active,
        is_closed,
        closes_at,
      } = req.body || {};

      const cleanQuestion = question !== undefined ? String(question).trim() : cur.question;
      if (cleanQuestion.length < 3 || cleanQuestion.length > 200) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Întrebarea trebuie să aibă între 3 și 200 de caractere.' });
      }

      const cleanDescription = description !== undefined ? String(description).trim() : cur.description;
      if (cleanDescription.length > 600) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Descrierea poate avea cel mult 600 de caractere.' });
      }

      let parsedClosesAt = cur.closes_at;
      if (closes_at !== undefined) {
        if (!closes_at) {
          parsedClosesAt = null;
        } else {
          const d = new Date(closes_at);
          if (isNaN(d.getTime())) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'Data de închidere este invalidă.' });
          }
          parsedClosesAt = d.toISOString();
        }
      }

      // Opțiunile, allow_multiple și is_anonymous se pot edita doar dacă nu s-a votat încă
      const votesCheck = await client.query('SELECT COUNT(*)::int AS cnt FROM poll_votes WHERE poll_id = $1', [pollId]);
      const hasAnyVotes = (votesCheck.rows[0]?.cnt || 0) > 0;

      if (Array.isArray(options)) {
        if (hasAnyVotes) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Nu poți modifica opțiunile după ce au fost înregistrate voturi.' });
        }
        const cleanOptions = options.map((o) => (typeof o === 'string' ? o.trim() : '')).filter(Boolean);
        if (cleanOptions.length < 2 || cleanOptions.length > 8 || cleanOptions.some((o) => o.length > 120)) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Sondajul trebuie să aibă între 2 și 8 opțiuni (max 120 caractere fiecare).' });
        }
        await client.query('DELETE FROM poll_options WHERE poll_id = $1', [pollId]);
        const optPlaceholders = cleanOptions.map((_, i) => `($1, $${i * 2 + 2}, $${i * 2 + 3})`).join(', ');
        const optParams = [pollId, ...cleanOptions.flatMap((label, idx) => [label, idx])];
        await client.query(
          `INSERT INTO poll_options (poll_id, label, position) VALUES ${optPlaceholders}`,
          optParams
        );
      }

      const updRes = await client.query(
        `UPDATE polls
         SET question = $1,
             description = $2,
             allow_multiple = $3,
             is_anonymous = $4,
             allow_vote_change = $5,
             show_results_before_vote = $6,
             is_active = $7,
             is_closed = $8,
             closes_at = $9,
             updated_at = NOW()
         WHERE id = $10
         RETURNING *`,
        [
          cleanQuestion,
          cleanDescription,
          !hasAnyVotes && allow_multiple !== undefined ? !!allow_multiple : cur.allow_multiple,
          !hasAnyVotes && is_anonymous !== undefined ? !!is_anonymous : cur.is_anonymous,
          allow_vote_change !== undefined ? !!allow_vote_change : cur.allow_vote_change,
          show_results_before_vote !== undefined ? !!show_results_before_vote : cur.show_results_before_vote,
          is_active !== undefined ? !!is_active : cur.is_active,
          is_closed !== undefined ? !!is_closed : cur.is_closed,
          parsedClosesAt,
          pollId,
        ]
      );
      updatedPoll = updRes.rows[0];
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('[Polls] Eroare PUT /admin/:id:', err);
      return res.status(500).json({ error: 'Eroare server la actualizarea sondajului.' });
    } finally {
      client.release();
    }

    await logAction(pool, req.user.userId, 'POLL_UPDATE', 'poll', pollId, {
      is_active: updatedPoll.is_active,
      is_closed: updatedPoll.is_closed,
    });

    const [hydrated] = await hydratePolls(pool, [updatedPoll], req.user.userId, { includeManagerStats: true });
    return res.json(hydrated);
  });

  // GET /api/polls/admin/:id/results
  // Returnează rezultatele detaliate; include votanții DOAR dacă is_anonymous = false
  router.get('/admin/:id/results', verifyToken, verifyManager, async (req, res) => {
    const pollId = parseInt(req.params.id, 10);
    if (isNaN(pollId) || pollId <= 0) {
      return res.status(400).json({ error: 'ID sondaj invalid.' });
    }

    try {
      const pollRes = await pool.query(
        `SELECT p.*, u.display_name AS created_by_name
         FROM polls p
         LEFT JOIN users u ON u.id = p.created_by
         WHERE p.id = $1`,
        [pollId]
      );
      if (pollRes.rowCount === 0) {
        return res.status(404).json({ error: 'Sondajul nu a fost găsit.' });
      }
      const poll = pollRes.rows[0];
      const [hydrated] = await hydratePolls(pool, [poll], req.user.userId, { includeManagerStats: true });

      if (!poll.is_anonymous) {
        const votersRes = await pool.query(
          `SELECT pv.option_id, u.id AS user_id, u.display_name, u.first_name, u.last_name, u.avatar_url
           FROM poll_votes pv
           JOIN users u ON u.id = pv.user_id
           WHERE pv.poll_id = $1
           ORDER BY pv.created_at ASC`,
          [pollId]
        );
        const byOption = new Map();
        votersRes.rows.forEach((v) => {
          if (!byOption.has(v.option_id)) byOption.set(v.option_id, []);
          byOption.get(v.option_id).push({
            id: v.user_id,
            display_name: v.display_name,
            first_name: v.first_name,
            last_name: v.last_name,
            avatar_url: v.avatar_url,
          });
        });

        hydrated.options = hydrated.options.map((opt) => ({
          ...opt,
          voters: byOption.get(opt.id) || [],
        }));
      }

      return res.json(hydrated);
    } catch (err) {
      console.error('[Polls] Eroare GET /admin/:id/results:', err);
      return res.status(500).json({ error: 'Eroare server la preluarea rezultatelor.' });
    }
  });

  // DELETE /api/polls/admin/:id
  router.delete('/admin/:id', verifyToken, verifyManager, async (req, res) => {
    const pollId = parseInt(req.params.id, 10);
    if (isNaN(pollId) || pollId <= 0) {
      return res.status(400).json({ error: 'ID sondaj invalid.' });
    }

    try {
      const delRes = await pool.query('DELETE FROM polls WHERE id = $1 RETURNING id, question', [pollId]);
      if (delRes.rowCount === 0) {
        return res.status(404).json({ error: 'Sondajul nu a fost găsit.' });
      }

      await logAction(pool, req.user.userId, 'POLL_DELETE', 'poll', pollId, {
        question: delRes.rows[0].question,
      });

      return res.json({ message: 'Sondajul a fost șters.' });
    } catch (err) {
      console.error('[Polls] Eroare DELETE /admin/:id:', err);
      return res.status(500).json({ error: 'Eroare server la ștergerea sondajului.' });
    }
  });

  return router;
};
