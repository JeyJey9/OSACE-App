const { sendExpoPush } = require('./expoPush');

const PREFERENCE_DEFAULTS = {
  event_announcements: true,
  verification_updates: true,
  faculty_news: false, // Opt-in implicit OFF
};

/**
 * Insereaza o notificare in baza de date si trimite push prin Expo catre
 * utilizatorii tinta (specificati prin userIds sau toti membrii activi).
 */
async function notifyUsers(
  pool,
  {
    title,
    body,
    userIds = null,
    data = {},
    respectEventPreference = false,
    preferenceKey = null,
    respectPreferenceForInApp = false,
  }
) {
  try {
    const effectivePrefKey =
      preferenceKey && Object.prototype.hasOwnProperty.call(PREFERENCE_DEFAULTS, preferenceKey)
        ? preferenceKey
        : respectEventPreference
          ? 'event_announcements'
          : null;

    const defaultAllowed = effectivePrefKey ? PREFERENCE_DEFAULTS[effectivePrefKey] : true;
    const prefExpr = effectivePrefKey
      ? `COALESCE((u.notification_preferences->>'${effectivePrefKey}')::boolean, ${defaultAllowed ? 'true' : 'false'}) AS allow_pref`
      : 'true AS allow_pref';

    let query;
    let params = [];

    if (Array.isArray(userIds)) {
      const cleanIds = [...new Set(userIds.map((id) => parseInt(id, 10)).filter((id) => !isNaN(id) && id > 0))];
      if (cleanIds.length === 0) {
        return { usersNotified: 0, pushSent: 0 };
      }
      query = `
        SELECT u.id, pt.token, ${prefExpr}
        FROM users u
        LEFT JOIN push_tokens pt ON u.id = pt.user_id
        WHERE u.id = ANY($1::int[])
      `;
      params = [cleanIds];
    } else {
      query = `
        SELECT u.id, pt.token, ${prefExpr}
        FROM users u
        LEFT JOIN push_tokens pt ON u.id = pt.user_id
        WHERE u.role IN ('voluntar', 'coordonator', 'user', 'admin')
      `;
    }

    const usersResult = await pool.query(query, params);
    if (usersResult.rows.length === 0) {
      return { usersNotified: 0, pushSent: 0 };
    }

    const eligibleRows =
      effectivePrefKey && respectPreferenceForInApp
        ? usersResult.rows.filter((r) => r.allow_pref === true)
        : usersResult.rows;

    const targetUserIds = [...new Set(eligibleRows.map((r) => r.id))];
    if (targetUserIds.length === 0) {
      return { usersNotified: 0, pushSent: 0 };
    }

    const notifRes = await pool.query(
      'INSERT INTO notifications (title, body) VALUES ($1, $2) RETURNING id',
      [title, body]
    );
    const notificationId = notifRes.rows[0].id;

    const placeholders = targetUserIds.map((_, i) => `($${i * 2 + 1}, $${i * 2 + 2})`).join(', ');
    const flatParams = targetUserIds.flatMap((uid) => [uid, notificationId]);

    await pool.query(
      `INSERT INTO user_notifications (user_id, notification_id) VALUES ${placeholders} ON CONFLICT DO NOTHING`,
      flatParams
    );

    const pushTokens = [
      ...new Set(
        usersResult.rows
          .filter((r) => r.token && (!effectivePrefKey || r.allow_pref === true))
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

module.exports = { notifyUsers, PREFERENCE_DEFAULTS };
