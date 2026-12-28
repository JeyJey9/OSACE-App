const express = require('express');
const router = express.Router();
const {
  getUserBadgeProgressMap,
  getUnseenBadges,
  markBadgesToastSeen,
} = require('./badge.service');

// Această rută va primi 'pool' și 'verifyToken'
module.exports = (pool, verifyToken) => {

  // GET /api/badges - Returnează TOATE badge-urile definite + progresul utilizatorului curent
  router.get('/', verifyToken, async (req, res) => {
    try {
      const query = `
        SELECT * FROM badges
        ORDER BY name ASC;
      `;
      const result = await pool.query(query);
      const progressMap = await getUserBadgeProgressMap(req.user.userId, pool, result.rows);

      const enriched = result.rows.map((badge) => {
        const prog = progressMap[badge.id] || { progress_current: 0, progress_target: 0, progress_pct: 0 };
        return {
          ...badge,
          ...prog,
        };
      });

      res.json(enriched);
    } catch (error) {
      console.error('Eroare la preluarea catalogului de badge-uri:', error);
      res.status(500).json({ error: 'Eroare server la preluarea badge-urilor.' });
    }
  });

  // GET /api/badges/unseen - Badge-urile noi pentru care nu s-a afișat încă toast-ul
  router.get('/unseen', verifyToken, async (req, res) => {
    try {
      const badges = await getUnseenBadges(req.user.userId, pool);
      return res.json({ badges });
    } catch (error) {
      console.error('Eroare la preluarea badge-urilor nevăzute:', error);
      return res.status(500).json({ error: 'Eroare server la preluarea badge-urilor.' });
    }
  });

  // POST /api/badges/mark-seen - Marchează toast-urile de badge ca afișate
  router.post('/mark-seen', verifyToken, async (req, res) => {
    try {
      const badgeIds = Array.isArray(req.body?.badgeIds) ? req.body.badgeIds : [];
      await markBadgesToastSeen(req.user.userId, badgeIds, pool);
      return res.json({ success: true });
    } catch (error) {
      console.error('Eroare la marcarea badge-urilor ca văzute:', error);
      return res.status(500).json({ error: 'Eroare server la actualizarea badge-urilor.' });
    }
  });

  // POST /api/badges/claim-easter-egg - Claim the easter egg badge
  router.post('/claim-easter-egg', verifyToken, async (req, res) => {
    const userId = parseInt(req.user?.userId, 10);
    if (!userId || isNaN(userId)) {
      return res.status(401).json({ error: 'Identificator utilizator invalid.' });
    }

    // Preluăm cheia în siguranță (default 'FOUND_EASTER_EGG')
    let key = 'FOUND_EASTER_EGG';
    if (req.body && typeof req.body.key === 'string' && req.body.key.trim().length > 0) {
      key = req.body.key.trim();
    }

    // 1. Validare format strict (doar caractere alfanumerice și underscore, 3-50 caractere)
    // Elimină din start orice caractere speciale SQL (ghilimele, punct și virgulă, spații etc.)
    const KEY_FORMAT_REGEX = /^[A-Z0-9_]{3,50}$/;
    if (!KEY_FORMAT_REGEX.test(key)) {
      return res.status(400).json({ error: 'Format cheie easter egg invalid.' });
    }

    // 2. Whitelist guard: doar cheile autorizate de tip secret/easter egg sunt permise
    const isSecretKey = key === 'FOUND_EASTER_EGG' || key.startsWith('SECRET_') || key.startsWith('EASTER_EGG_');
    if (!isSecretKey) {
      return res.status(400).json({ error: 'Cheie de easter egg neautorizată.' });
    }

    try {
      const BUILTIN_SECRET_BADGES = {
        SECRET_WALLET_VIP: {
          name: 'Membru VIP',
          description: 'Ai găsit accesul din culise. Nu spune nimănui. 🤫',
          icon_name: 'diamond',
        },
        SECRET_DVD_CORNER: {
          name: 'Răbdare de Fier',
          description: 'Ai stat destul să privești și universul te-a răsplătit. 👀',
          icon_name: 'eye',
        },
      };
      if (BUILTIN_SECRET_BADGES[key]) {
        const meta = BUILTIN_SECRET_BADGES[key];
        await pool.query(
          `INSERT INTO badges (name, description, icon_name, key, rule_type)
           VALUES ($1, $2, $3, $4, 'easter_egg')
           ON CONFLICT (key) DO NOTHING`,
          [meta.name, meta.description, meta.icon_name, key]
        );
      }

      const { awardBadge } = require('./badge.service');
      const awardResult = await awardBadge(userId, key, pool);

      if (awardResult && awardResult.awarded) {
        return res.json({
          success: true,
          awarded: true,
          unlocked_badge: awardResult.badge,
          message: `Badge-ul "${awardResult.badge.name}" deblocat!`
        });
      }

      return res.json({
        success: true,
        awarded: false,
        message: 'Ai descoperit deja acest secret!'
      });
    } catch (error) {
      console.error('Eroare la deblocarea badge-ului de Easter Egg:', error);
      res.status(500).json({ error: 'Eroare server la deblocarea badge-ului.' });
    }
  });

  return router;
};