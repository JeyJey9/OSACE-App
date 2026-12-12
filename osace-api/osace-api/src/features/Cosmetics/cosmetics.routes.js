// src/features/Cosmetics/cosmetics.routes.js
const express = require('express');
const router = express.Router();
const { logAction } = require('../../utils/auditLog');
const { notifyUsers } = require('../../utils/notifyUsers');
const { getMerchSettings, getUserWallet } = require('../Merch/merch.service');
const {
  COSMETIC_TYPES,
  RARITIES,
  TYPE_TO_USER_COL,
  invalidateCosmeticsCache,
  getEquippedCosmeticsForUser,
  resolveShowcaseBadges,
  parsePinnedBadgeIds,
} = require('./cosmetics.service');

function evaluateCosmeticEligibility(item, { badgeIdsSet, wallet }) {
  const reasons = [];

  if (item.required_badge_id && !badgeIdsSet.has(item.required_badge_id)) {
    reasons.push({
      code: 'badge_required',
      badge_name: item.required_badge_name || null,
      message_ro: `Necesită insigna „${item.required_badge_name || 'specială'}”.`,
      message_en: `Requires the "${item.required_badge_name || 'special'}" badge.`,
    });
  }

  const minHours = parseFloat(item.min_total_hours) || 0;
  if (minHours > 0 && (wallet?.all_time_hours || 0) < minHours) {
    reasons.push({
      code: 'min_hours',
      min_hours: minHours,
      message_ro: `Necesită minim ${minHours}h totale confirmate.`,
      message_en: `Requires at least ${minHours} confirmed volunteer hours.`,
    });
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

module.exports = (pool, verifyToken, verifyAdmin) => {
  // GET /api/cosmetics/catalog
  router.get('/catalog', verifyToken, async (req, res) => {
    try {
      const userId = req.user.userId;
      const settings = await getMerchSettings(pool);
      const isAdminPreview = req.user.role === 'admin' && req.query.preview === '1';

      if (!settings.enabled && !isAdminPreview) {
        return res.json({
          shop_enabled: false,
          wallet: null,
          equipped: null,
          items: [],
        });
      }

      const [wallet, badgesRes, ownedRes, ownedBgRes, cosmeticsRes, equipped] = await Promise.all([
        getUserWallet(pool, userId, settings),
        pool.query('SELECT badge_id FROM user_badges WHERE user_id = $1', [userId]),
        pool.query('SELECT cosmetic_key FROM user_cosmetics WHERE user_id = $1', [userId]),
        pool.query('SELECT background_key FROM user_profile_backgrounds WHERE user_id = $1', [userId]),
        pool.query(
          `SELECT pc.key, pc.type, pc.name, pc.name_en, pc.description, pc.description_en,
                  pc.rarity, pc.points_cost, pc.unlock_source, pc.asset_url, pc.style_config,
                  pc.required_badge_id, b.name AS required_badge_name,
                  pc.min_total_hours, pc.sort_order
           FROM profile_cosmetics pc
           LEFT JOIN badges b ON b.id = pc.required_badge_id
           WHERE pc.is_active = true
           ORDER BY pc.sort_order ASC, pc.points_cost ASC, pc.key ASC`
        ),
        getEquippedCosmeticsForUser(pool, userId),
      ]);

      const badgeIdsSet = new Set(badgesRes.rows.map((r) => r.badge_id));
      const ownedSet = new Set(ownedRes.rows.map((r) => r.cosmetic_key));
      const ownedBgSet = new Set(ownedBgRes.rows.map((r) => r.background_key));

      const items = cosmeticsRes.rows.map((item) => {
        const owned =
          ownedSet.has(item.key) ||
          (item.type === 'profile_background' && ownedBgSet.has(item.key));
        const isEquipped = Boolean(equipped && equipped[`${item.type}_key`] === item.key);
        const elig = evaluateCosmeticEligibility(item, { badgeIdsSet, wallet });

        return {
          ...item,
          owned,
          equipped: isEquipped,
          ...elig,
        };
      });

      return res.json({
        shop_enabled: settings.enabled,
        wallet,
        equipped,
        items,
      });
    } catch (err) {
      console.error('[Cosmetics] Eroare GET /catalog:', err);
      return res.status(500).json({ error: 'Eroare server la încărcarea catalogului de cosmetice.' });
    }
  });

  // GET /api/cosmetics/inventory
  router.get('/inventory', verifyToken, async (req, res) => {
    try {
      const userId = req.user.userId;

      const [equipped, ownedCosmRes, ownedBgRes, earnedBadgesRes] = await Promise.all([
        getEquippedCosmeticsForUser(pool, userId),
        pool.query(
          `SELECT pc.key, pc.type, pc.name, pc.name_en, pc.description, pc.description_en,
                  pc.rarity, pc.points_cost, pc.unlock_source, pc.asset_url, pc.style_config,
                  pc.sort_order, uc.acquired_via, uc.acquired_at, uc.points_spent
           FROM user_cosmetics uc
           JOIN profile_cosmetics pc ON pc.key = uc.cosmetic_key
           WHERE uc.user_id = $1 AND pc.is_active = true
           ORDER BY pc.sort_order ASC, uc.acquired_at DESC`,
          [userId]
        ),
        pool.query(
          `SELECT pb.key, pb.name, pb.description, pb.image_url, pb.accent_color,
                  pb.unlock_type, pb.sort_order, upb.unlocked_at, upb.source
           FROM user_profile_backgrounds upb
           JOIN profile_backgrounds pb ON pb.key = upb.background_key
           WHERE upb.user_id = $1 AND pb.is_active = true
           ORDER BY pb.sort_order ASC, upb.unlocked_at DESC`,
          [userId]
        ),
        pool.query(
          `SELECT b.id, b.key, b.name, b.description, b.icon_name, ub.period_label, ub.earned_at
           FROM user_badges ub
           JOIN badges b ON b.id = ub.badge_id
           WHERE ub.user_id = $1
           ORDER BY ub.earned_at DESC`,
          [userId]
        ),
      ]);

      const items = ownedCosmRes.rows.map((item) => ({
        ...item,
        owned: true,
        equipped: Boolean(equipped && equipped[`${item.type}_key`] === item.key),
      }));

      const seenKeys = new Set(items.map((i) => i.key));
      for (const bg of ownedBgRes.rows) {
        if (seenKeys.has(bg.key)) continue;
        seenKeys.add(bg.key);
        items.push({
          key: bg.key,
          type: 'profile_background',
          name: bg.name,
          name_en: bg.name,
          description: bg.description,
          description_en: bg.description,
          rarity: bg.unlock_type === 'event_window' ? 'epic' : 'rare',
          points_cost: 0,
          unlock_source: bg.unlock_type || 'event',
          asset_url: bg.image_url,
          style_config: { accentColor: bg.accent_color || '#2563EB' },
          sort_order: bg.sort_order ?? 100,
          acquired_via: bg.source || 'event',
          acquired_at: bg.unlocked_at,
          points_spent: 0,
          owned: true,
          equipped: Boolean(equipped && equipped.profile_background_key === bg.key),
        });
      }

      return res.json({
        equipped,
        items,
        earned_badges: earnedBadgesRes.rows,
      });
    } catch (err) {
      console.error('[Cosmetics] Eroare GET /inventory:', err);
      return res.status(500).json({ error: 'Eroare server la încărcarea garderobei.' });
    }
  });

  // POST /api/cosmetics/:key/unlock
  router.post('/:key/unlock', verifyToken, async (req, res) => {
    const isEn = (req.headers['accept-language'] || '').toLowerCase().startsWith('en');
    const userId = req.user.userId;
    const key = typeof req.params.key === 'string' ? req.params.key.trim().slice(0, 64) : '';
    const autoEquip = Boolean(req.body?.auto_equip);

    if (!key) {
      return res.status(400).json({ error: isEn ? 'Invalid item key.' : 'Element invalid.' });
    }

    const client = await pool.connect();
    let txOpen = false;
    try {
      await client.query('BEGIN');
      txOpen = true;

      const userLock = await client.query(
        'SELECT id, role FROM users WHERE id = $1 FOR UPDATE',
        [userId]
      );
      if (userLock.rowCount === 0) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(401).json({ error: 'Utilizator negăsit.' });
      }
      const dbUser = userLock.rows[0];
      const settings = await getMerchSettings(client);

      if (!settings.enabled && dbUser.role !== 'admin') {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(403).json({
          error: isEn ? 'OSACE Points Shop is currently closed.' : 'OSACE Points Shop este închis momentan.',
        });
      }

      const itemRes = await client.query(
        `SELECT pc.*, b.name AS required_badge_name
         FROM profile_cosmetics pc
         LEFT JOIN badges b ON b.id = pc.required_badge_id
         WHERE pc.key = $1 AND pc.is_active = true`,
        [key]
      );

      if (itemRes.rowCount === 0) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(404).json({
          error: isEn ? 'This item is no longer available.' : 'Acest element nu mai este disponibil.',
        });
      }

      const item = itemRes.rows[0];

      const [existingCosm, existingBg] = await Promise.all([
        client.query(
          'SELECT 1 FROM user_cosmetics WHERE user_id = $1 AND cosmetic_key = $2',
          [userId, key]
        ),
        item.type === 'profile_background'
          ? client.query(
              'SELECT 1 FROM user_profile_backgrounds WHERE user_id = $1 AND background_key = $2',
              [userId, key]
            )
          : Promise.resolve({ rowCount: 0 }),
      ]);

      if (existingCosm.rowCount > 0 || existingBg.rowCount > 0) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(409).json({
          error: isEn ? 'You already own this item.' : 'Ai deținut deja acest element.',
        });
      }

      const [wallet, badgesRes] = await Promise.all([
        getUserWallet(client, userId, settings),
        client.query('SELECT badge_id FROM user_badges WHERE user_id = $1', [userId]),
      ]);

      const badgeIdsSet = new Set(badgesRes.rows.map((r) => r.badge_id));
      const elig = evaluateCosmeticEligibility(item, { badgeIdsSet, wallet });
      if (!elig.eligible) {
        await client.query('ROLLBACK');
        txOpen = false;
        const firstReason = elig.reasons[0];
        return res.status(403).json({
          error: isEn ? firstReason.message_en : firstReason.message_ro,
          code: firstReason.code,
        });
      }

      const cost = parseInt(item.points_cost, 10) || 0;
      if (wallet.available_points < cost) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(400).json({
          error: isEn
            ? `Not enough points. You need ${cost - wallet.available_points} more pts.`
            : `Puncte insuficiente. Mai ai nevoie de ${cost - wallet.available_points} pct.`,
        });
      }

      await client.query(
        `INSERT INTO user_cosmetics (user_id, cosmetic_key, points_spent, acquired_via)
         VALUES ($1, $2, $3, 'shop')`,
        [userId, key, cost]
      );

      if (item.type === 'profile_background') {
        await client.query(
          `INSERT INTO profile_backgrounds (key, name, description, image_url, accent_color, unlock_type, unlock_config, sort_order, is_active)
           VALUES ($1, $2, $3, $4, $5, 'shop', '{}'::jsonb, $6, true)
           ON CONFLICT (key) DO NOTHING`,
          [
            item.key,
            item.name,
            item.description,
            item.asset_url || '',
            item.style_config?.accentColor || '#2563EB',
            item.sort_order ?? 100,
          ]
        );
        await client.query(
          `INSERT INTO user_profile_backgrounds (user_id, background_key, unlocked_at, source)
           VALUES ($1, $2, NOW(), 'shop')
           ON CONFLICT (user_id, background_key) DO NOTHING`,
          [userId, key]
        );
      }

      if (autoEquip && TYPE_TO_USER_COL[item.type]) {
        const col = TYPE_TO_USER_COL[item.type];
        await client.query(`UPDATE users SET ${col} = $1 WHERE id = $2`, [key, userId]);
      }

      await client.query('COMMIT');
      txOpen = false;

      await logAction(pool, userId, 'COSMETIC_UNLOCKED', 'profile_cosmetic', null, {
        cosmeticKey: key,
        type: item.type,
        pointsSpent: cost,
        autoEquip,
      });

      const [updatedWallet, equipped] = await Promise.all([
        getUserWallet(pool, userId, settings),
        getEquippedCosmeticsForUser(pool, userId),
      ]);

      return res.status(201).json({
        unlocked: true,
        cosmetic: {
          ...item,
          owned: true,
          equipped: Boolean(equipped && equipped[`${item.type}_key`] === item.key),
        },
        wallet: updatedWallet,
        equipped,
      });
    } catch (err) {
      if (txOpen) {
        await client.query('ROLLBACK').catch(() => {});
      }
      console.error('[Cosmetics] Eroare POST /:key/unlock:', err);
      return res.status(err.statusCode || 500).json({ error: err.message || 'Eroare server la deblocare.' });
    } finally {
      client.release();
    }
  });

  // PUT /api/cosmetics/equip
  router.put('/equip', verifyToken, async (req, res) => {
    const isEn = (req.headers['accept-language'] || '').toLowerCase().startsWith('en');
    const userId = req.user.userId;
    const type = typeof req.body?.type === 'string' ? req.body.type.trim() : '';
    const rawKey = req.body?.key;
    const key = rawKey ? String(rawKey).trim().slice(0, 64) : null;

    if (!COSMETIC_TYPES.has(type)) {
      return res.status(400).json({ error: isEn ? 'Invalid cosmetic slot.' : 'Tip de personalizare invalid.' });
    }

    const col = TYPE_TO_USER_COL[type];

    try {
      if (!key) {
        await pool.query(`UPDATE users SET ${col} = NULL WHERE id = $1`, [userId]);
        const equipped = await getEquippedCosmeticsForUser(pool, userId);
        return res.json({ success: true, equipped });
      }

      if (type === 'profile_background') {
        const bgCheck = await pool.query(
          'SELECT key, name, image_url FROM profile_backgrounds WHERE key = $1 AND is_active = true',
          [key]
        );
        if (bgCheck.rowCount === 0) {
          return res.status(404).json({ error: isEn ? 'Background not found.' : 'Fundalul selectat nu există.' });
        }

        const [bgOwned, cosmOwned] = await Promise.all([
          pool.query('SELECT 1 FROM user_profile_backgrounds WHERE user_id = $1 AND background_key = $2', [userId, key]),
          pool.query('SELECT 1 FROM user_cosmetics WHERE user_id = $1 AND cosmetic_key = $2', [userId, key]),
        ]);

        if (bgOwned.rowCount === 0 && cosmOwned.rowCount === 0) {
          return res.status(403).json({
            error: isEn ? 'You have not unlocked this background yet.' : 'Nu ai deblocat încă acest fundal.',
          });
        }
      } else {
        const itemCheck = await pool.query(
          'SELECT key FROM profile_cosmetics WHERE key = $1 AND type = $2 AND is_active = true',
          [key, type]
        );
        if (itemCheck.rowCount === 0) {
          return res.status(404).json({ error: isEn ? 'Item not found.' : 'Elementul selectat nu există.' });
        }

        const ownedCheck = await pool.query(
          'SELECT 1 FROM user_cosmetics WHERE user_id = $1 AND cosmetic_key = $2',
          [userId, key]
        );
        if (ownedCheck.rowCount === 0) {
          return res.status(403).json({
            error: isEn ? 'You have not unlocked this item yet.' : 'Nu ai deblocat încă acest element.',
          });
        }
      }

      await pool.query(`UPDATE users SET ${col} = $1 WHERE id = $2`, [key, userId]);
      const equipped = await getEquippedCosmeticsForUser(pool, userId);
      return res.json({ success: true, equipped });
    } catch (err) {
      console.error('[Cosmetics] Eroare PUT /equip:', err);
      return res.status(500).json({ error: 'Eroare server la echipare.' });
    }
  });

  // PUT /api/cosmetics/showcase
  router.put('/showcase', verifyToken, async (req, res) => {
    const isEn = (req.headers['accept-language'] || '').toLowerCase().startsWith('en');
    const userId = req.user.userId;
    const rawIds = req.body?.badge_ids;

    if (!Array.isArray(rawIds)) {
      return res.status(400).json({ error: isEn ? 'badge_ids must be an array.' : 'Lista de insigne este invalidă.' });
    }

    const cleanIds = parsePinnedBadgeIds(rawIds);

    try {
      if (cleanIds.length > 0) {
        const ownedRes = await pool.query(
          'SELECT badge_id FROM user_badges WHERE user_id = $1 AND badge_id = ANY($2::int[])',
          [userId, cleanIds]
        );
        const ownedSet = new Set(ownedRes.rows.map((r) => Number(r.badge_id)));
        const unauthorized = cleanIds.find((id) => !ownedSet.has(id));
        if (unauthorized) {
          return res.status(403).json({
            error: isEn ? 'You can only showcase badges you have earned.' : 'Poți afișa doar insigne pe care le-ai obținut.',
          });
        }
      }

      await pool.query(
        'UPDATE users SET pinned_badge_ids = $1::jsonb WHERE id = $2',
        [JSON.stringify(cleanIds), userId]
      );

      const showcaseBadges = await resolveShowcaseBadges(pool, userId, cleanIds);
      return res.json({
        success: true,
        pinned_badge_ids: cleanIds,
        showcase_badges: showcaseBadges,
      });
    } catch (err) {
      console.error('[Cosmetics] Eroare PUT /showcase:', err);
      return res.status(500).json({ error: 'Eroare server la salvarea vitrinei de insigne.' });
    }
  });

  // ==========================================
  // RUTE ADMIN
  // ==========================================

  // GET /api/cosmetics/admin/all
  router.get('/admin/all', verifyToken, verifyAdmin, async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT pc.*, b.name AS required_badge_name,
                (SELECT COUNT(*)::int FROM user_cosmetics uc WHERE uc.cosmetic_key = pc.key) AS unlock_count
         FROM profile_cosmetics pc
         LEFT JOIN badges b ON b.id = pc.required_badge_id
         ORDER BY pc.sort_order ASC, pc.key ASC`
      );
      return res.json(result.rows);
    } catch (err) {
      console.error('[Cosmetics] Eroare GET /admin/all:', err);
      return res.status(500).json({ error: 'Eroare server la încărcarea cosmeticelor.' });
    }
  });

  // PUT /api/cosmetics/admin/items/:key
  router.put('/admin/items/:key', verifyToken, verifyAdmin, async (req, res) => {
    const key = typeof req.params.key === 'string' ? req.params.key.trim().slice(0, 64) : '';
    if (!key) return res.status(400).json({ error: 'Cheie invalidă.' });

    try {
      const existingRes = await pool.query('SELECT * FROM profile_cosmetics WHERE key = $1', [key]);
      if (existingRes.rowCount === 0) {
        return res.status(404).json({ error: 'Cosmetic negăsit.' });
      }
      const existing = existingRes.rows[0];

      const name = typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim().slice(0, 120)
        : existing.name;
      const nameEn = typeof req.body?.name_en === 'string' && req.body.name_en.trim()
        ? req.body.name_en.trim().slice(0, 120)
        : existing.name_en;
      const description = typeof req.body?.description === 'string'
        ? req.body.description.trim().slice(0, 1000)
        : existing.description;
      const descriptionEn = typeof req.body?.description_en === 'string'
        ? req.body.description_en.trim().slice(0, 1000)
        : existing.description_en;

      let pointsCost = existing.points_cost;
      if (req.body?.points_cost !== undefined && req.body.points_cost !== null && req.body.points_cost !== '') {
        const parsed = parseInt(req.body.points_cost, 10);
        if (isNaN(parsed) || parsed < 0 || parsed > 1000000) {
          return res.status(400).json({ error: 'Costul în puncte trebuie să fie >= 0.' });
        }
        pointsCost = parsed;
      }

      const rarity = RARITIES.has(req.body?.rarity) ? req.body.rarity : existing.rarity;
      const isActive = req.body?.is_active !== undefined ? Boolean(req.body.is_active) : existing.is_active;
      const sortOrder = req.body?.sort_order !== undefined && !isNaN(parseInt(req.body.sort_order, 10))
        ? parseInt(req.body.sort_order, 10)
        : existing.sort_order;

      const updated = await pool.query(
        `UPDATE profile_cosmetics
         SET name = $1,
             name_en = $2,
             description = $3,
             description_en = $4,
             points_cost = $5,
             rarity = $6,
             is_active = $7,
             sort_order = $8,
             updated_at = NOW()
         WHERE key = $9
         RETURNING *`,
        [name, nameEn, description, descriptionEn, pointsCost, rarity, isActive, sortOrder, key]
      );

      if (existing.type === 'profile_background') {
        await pool.query(
          `UPDATE profile_backgrounds SET is_active = $1, name = $2, description = $3 WHERE key = $4`,
          [isActive, name, description, key]
        );
      }

      invalidateCosmeticsCache();

      await logAction(pool, req.user.userId, 'COSMETIC_ADMIN_UPDATED', 'profile_cosmetic', null, {
        key,
        pointsCost,
        rarity,
        isActive,
      });

      return res.json(updated.rows[0]);
    } catch (err) {
      console.error('[Cosmetics] Eroare PUT /admin/items/:key:', err);
      return res.status(500).json({ error: 'Eroare server la actualizarea elementului.' });
    }
  });

  // POST /api/cosmetics/admin/grant
  router.post('/admin/grant', verifyToken, verifyAdmin, async (req, res) => {
    const targetUserId = parseInt(req.body?.user_id, 10);
    const key = typeof req.body?.cosmetic_key === 'string' ? req.body.cosmetic_key.trim().slice(0, 64) : '';

    if (isNaN(targetUserId) || targetUserId <= 0 || !key) {
      return res.status(400).json({ error: 'Voluntar și element cosmetic obligatorii.' });
    }

    try {
      const [userRes, itemRes] = await Promise.all([
        pool.query('SELECT id, display_name FROM users WHERE id = $1', [targetUserId]),
        pool.query('SELECT * FROM profile_cosmetics WHERE key = $1', [key]),
      ]);

      if (userRes.rowCount === 0) return res.status(404).json({ error: 'Voluntar negăsit.' });
      if (itemRes.rowCount === 0) return res.status(404).json({ error: 'Cosmetic negăsit.' });

      const item = itemRes.rows[0];

      await pool.query(
        `INSERT INTO user_cosmetics (user_id, cosmetic_key, points_spent, acquired_via)
         VALUES ($1, $2, 0, 'admin')
         ON CONFLICT (user_id, cosmetic_key) DO NOTHING`,
        [targetUserId, key]
      );

      if (item.type === 'profile_background') {
        await pool.query(
          `INSERT INTO profile_backgrounds (key, name, description, image_url, accent_color, unlock_type, unlock_config, sort_order, is_active)
           VALUES ($1, $2, $3, $4, $5, 'shop', '{}'::jsonb, $6, true)
           ON CONFLICT (key) DO NOTHING`,
          [
            item.key,
            item.name,
            item.description,
            item.asset_url || '',
            item.style_config?.accentColor || '#2563EB',
            item.sort_order ?? 100,
          ]
        );
        await pool.query(
          `INSERT INTO user_profile_backgrounds (user_id, background_key, unlocked_at, source)
           VALUES ($1, $2, NOW(), 'admin')
           ON CONFLICT (user_id, background_key) DO NOTHING`,
          [targetUserId, key]
        );
      }

      await logAction(pool, req.user.userId, 'COSMETIC_ADMIN_GRANTED', 'user', targetUserId, {
        cosmeticKey: key,
        type: item.type,
      });

      notifyUsers(pool, [targetUserId], {
        title: 'Cadou de personalizare profil!',
        body: `Ai primit „${item.name}” în garderoba ta din OSACE Points Shop.`,
        data: { type: 'points_shop_cosmetic_granted', cosmeticKey: key },
      }).catch(() => {});

      return res.json({ success: true, granted: true, user_id: targetUserId, cosmetic: item });
    } catch (err) {
      console.error('[Cosmetics] Eroare POST /admin/grant:', err);
      return res.status(500).json({ error: 'Eroare server la acordarea elementului.' });
    }
  });

  return router;
};
