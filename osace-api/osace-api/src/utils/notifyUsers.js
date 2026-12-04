const { sendExpoPush } = require('./expoPush');

/**
 * Insereaza o notificare in baza de date si trimite push prin Expo catre
 * utilizatorii tinta (specificati prin userIds sau toti membrii activi).
 */
async function notifyUsers(
  pool,
  { title, body, userIds = null, data = {}, respectEventPreference = false }
) {
  try {
    let query;
    let params = [];

    if (Array.isArray(userIds)) {
      const cleanIds = [...new Set(userIds.map((id) => parseInt(id, 10)).filter((id) => !isNaN(id) && id > 0))];
      if (cleanIds.length === 0) {
        return { usersNotified: 0, pushSent: 0 };
      }
      query = `
        SELECT u.id, pt.token,
               COALESCE((u.notification_preferences->>'event_announcements')::boolean, true) AS allow_event_push
        FROM users u
        LEFT JOIN push_tokens pt ON u.id = pt.user_id
        WHERE u.id = ANY($1::int[])
      `;
      params = [cleanIds];
    } else {
      query = `
        SELECT u.id, pt.token,
               COALESCE((u.notification_preferences->>'event_announcements')::boolean, true) AS allow_event_push
        FROM users u
        LEFT JOIN push_tokens pt ON u.id = pt.user_id
        WHERE u.role IN ('voluntar', 'coordonator', 'user', 'admin')
      `;
    }

    const usersResult = await pool.query(query, params);
    if (usersResult.rows.length === 0) {
      return { usersNotified: 0, pushSent: 0 };
    }

    const notifRes = await pool.query(
      'INSERT INTO notifications (title, body) VALUES ($1, $2) RETURNING id',
      [title, body]
    );
    const notificationId = notifRes.rows[0].id;

    const targetUserIds = [...new Set(usersResult.rows.map((r) => r.id))];
    const placeholders = targetUserIds.map((_, i) => `($${i * 2 + 1}, $${i * 2 + 2})`).join(', ');
    const flatParams = targetUserIds.flatMap((uid) => [uid, notificationId]);

    await pool.query(
      `INSERT INTO user_notifications (user_id, notification_id) VALUES ${placeholders} ON CONFLICT DO NOTHING`,
      flatParams
    );

    const pushTokens = [
      ...new Set(
        usersResult.rows
          .filter((r) => r.token && (!respectEventPreference || r.allow_event_push !== false))
          .map((r) => r.token)
      ),
    ];

    if (pushTokens.length > 0) {
      await sendExpoPush(pushTokens, {
        title,
        body,
        data: { _displayInForeground: true, ...data },
      });
    }

    return { usersNotified: targetUserIds.length, pushSent: pushTokens.length };
  } catch (err) {
    console.error('[notifyUsers] Eroare la trimiterea notificărilor:', err.message);
    return { usersNotified: 0, pushSent: 0 };
  }
}

module.exports = { notifyUsers };
