// src/features/Merch/merch.routes.js
const express = require('express');
const path = require('path');
const router = express.Router();
const {
  uploadMerchImage,
  validateImageMagicBytes,
  safeUnlink,
  UPLOAD_DIRECTORY,
} = require('../../config/multer');
const { createRequireVerifiedStudent } = require('../../middleware/requireVerifiedStudent');
const { logAction } = require('../../utils/auditLog');
const { notifyUsers } = require('../../utils/notifyUsers');
const { getCurrentAcademicYear } = require('../../utils/academicYear');
const {
  getMerchSettings,
  getUserWallet,
  sanitizeOptionGroups,
  validateOrderSelection,
  buildBatchSummaryAndCsv,
} = require('./merch.service');

const ALLOWED_CATEGORIES = new Set(['apparel', 'engraved', 'accessories', 'limited']);
const ALLOWED_ENGRAVING_MODES = new Set(['none', 'optional', 'required']);
const ALLOWED_ENGRAVING_CHARSETS = new Set(['laser_safe', 'uppercase_only', 'any']);
const ALLOWED_ORDER_STATUSES = new Set(['pending', 'in_production', 'ready_for_pickup', 'picked_up', 'rejected', 'cancelled']);
const ALLOWED_BATCH_STATUSES = new Set(['in_production', 'ready_for_pickup', 'completed']);

function sanitizeImageUrl(url) {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('/uploads/merch/') ||
    trimmed.startsWith('/assets/merch/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  ) {
    return trimmed.slice(0, 500);
  }
  return null;
}

function sanitizeImagesList(images, fallbackImageUrl) {
  const list = [];
  if (Array.isArray(images)) {
    for (const u of images) {
      const clean = sanitizeImageUrl(u);
      if (clean && !list.includes(clean)) {
        list.push(clean);
      }
      if (list.length >= 4) break;
    }
  }
  if (list.length === 0 && fallbackImageUrl) {
    const cleanFallback = sanitizeImageUrl(fallbackImageUrl);
    if (cleanFallback) list.push(cleanFallback);
  }
  return list;
}

function parseOptionalInt(val, { min = null, max = null } = {}) {
  if (val === undefined || val === null || val === '') return null;
  const num = parseInt(val, 10);
  if (isNaN(num)) {
    const err = new Error('Valoare numerică întreagă invalidă.');
    err.statusCode = 400;
    throw err;
  }
  if (min !== null && num < min) {
    const err = new Error(`Valoarea nu poate fi mai mică decât ${min}.`);
    err.statusCode = 400;
    throw err;
  }
  if (max !== null && num > max) {
    const err = new Error(`Valoarea nu poate depăși ${max}.`);
    err.statusCode = 400;
    throw err;
  }
  return num;
}

function parseOptionalDecimal(val, { min = 0, max = 100000 } = {}) {
  if (val === undefined || val === null || val === '') return 0;
  const num = parseFloat(val);
  if (isNaN(num) || num < min || num > max) {
    const err = new Error(`Valoare zecimală invalidă (trebuie între ${min} și ${max}).`);
    err.statusCode = 400;
    throw err;
  }
  return num;
}

function parseOptionalTimestamp(val) {
  if (val === undefined || val === null || val === '') return null;
  const d = new Date(val);
  if (isNaN(d.getTime())) {
    const err = new Error('Dată calendaristică invalidă.');
    err.statusCode = 400;
    throw err;
  }
  return d.toISOString();
}

function sanitizeAllowedRoles(raw) {
  if (raw === undefined || raw === null || (Array.isArray(raw) && raw.length === 0)) {
    return null;
  }
  if (!Array.isArray(raw)) {
    const err = new Error('allowed_roles trebuie să fie o listă.');
    err.statusCode = 400;
    throw err;
  }
  const allowed = new Set(['admin', 'coordonator', 'voluntar', 'user']);
  const cleaned = [...new Set(raw.map((r) => String(r).trim().toLowerCase()).filter((r) => allowed.has(r)))];
  return cleaned.length > 0 ? cleaned : null;
}

function validateAndBuildItemPayload(body) {
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
  if (title.length < 2) {
    const err = new Error('Titlul produsului trebuie să aibă cel puțin 2 caractere.');
    err.statusCode = 400;
    throw err;
  }

  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 2000) : '';
  const category = ALLOWED_CATEGORIES.has(body.category) ? body.category : 'accessories';

  const pointsCost = parseOptionalInt(body.points_cost, { min: 1, max: 1000000 });
  if (pointsCost === null) {
    const err = new Error('Costul în puncte este obligatoriu (minim 1 punct).');
    err.statusCode = 400;
    throw err;
  }

  const images = sanitizeImagesList(body.images, body.image_url);
  const imageUrl = images[0] || null;
  const sizeGuideUrl = sanitizeImageUrl(body.size_guide_url);
  const sizeGuideText = typeof body.size_guide_text === 'string' ? body.size_guide_text.trim().slice(0, 800) || null : null;

  const optionGroups = sanitizeOptionGroups(body.option_groups);

  const engravingMode = ALLOWED_ENGRAVING_MODES.has(body.engraving_mode) ? body.engraving_mode : 'none';
  const engravingLabel = typeof body.engraving_label === 'string' ? body.engraving_label.trim().slice(0, 80) || null : null;
  const engravingPlaceholder = typeof body.engraving_placeholder === 'string' ? body.engraving_placeholder.trim().slice(0, 120) || null : null;
  const engravingMaxLength = parseOptionalInt(body.engraving_max_length, { min: 1, max: 80 }) ?? 20;
  const engravingCharset = ALLOWED_ENGRAVING_CHARSETS.has(body.engraving_charset) ? body.engraving_charset : 'laser_safe';
  const engravingExtraPoints = engravingMode === 'none'
    ? 0
    : (parseOptionalInt(body.engraving_extra_points, { min: 0, max: 100000 }) ?? 0);

  const maxPerUserTotal = parseOptionalInt(body.max_per_user_total, { min: 1, max: 100 });
  const maxPerUserAcademicYear = parseOptionalInt(body.max_per_user_per_academic_year, { min: 1, max: 100 });
  const maxPendingPerUser = parseOptionalInt(body.max_pending_per_user, { min: 1, max: 50 });
  const minTotalHours = parseOptionalDecimal(body.min_total_hours, { min: 0, max: 10000 });
  const requiredBadgeId = parseOptionalInt(body.required_badge_id, { min: 1 });
  const allowedRoles = sanitizeAllowedRoles(body.allowed_roles);

  const availableFrom = parseOptionalTimestamp(body.available_from);
  let availableUntil = parseOptionalTimestamp(body.available_until);
  // Dacă administratorul trimite YYYY-MM-DD, includem toată ziua respectivă
  if (typeof body.available_until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.available_until.trim())) {
    availableUntil = new Date(`${body.available_until.trim()}T23:59:59+02:00`).toISOString();
  }
  if (availableFrom && availableUntil && new Date(availableUntil) <= new Date(availableFrom)) {
    const err = new Error('Data de sfârșit trebuie să fie după data de început.');
    err.statusCode = 400;
    throw err;
  }

  const badgeTag = typeof body.badge_tag === 'string' ? body.badge_tag.trim().slice(0, 40) || null : null;
  const sortOrder = parseOptionalInt(body.sort_order, { min: -1000, max: 10000 }) ?? 0;
  const isActive = body.is_active !== false;

  return {
    title,
    description,
    category,
    imageUrl,
    images,
    sizeGuideUrl,
    sizeGuideText,
    pointsCost,
    optionGroups,
    engravingMode,
    engravingLabel,
    engravingPlaceholder,
    engravingMaxLength,
    engravingCharset,
    engravingExtraPoints,
    maxPerUserTotal,
    maxPerUserAcademicYear,
    maxPendingPerUser,
    minTotalHours,
    requiredBadgeId,
    allowedRoles,
    availableFrom,
    availableUntil,
    badgeTag,
    sortOrder,
    isActive,
  };
}

function evaluateEligibility(item, { userRole, verifStatus, isManager, wallet, badgeIdsSet, userStats, academicYearLabel }) {
  const isVerified = isManager || verifStatus === 'verified';
  const reasons = [];

  if (!isVerified) {
    reasons.push({ code: 'unverified_student', message_ro: 'Necesită legitimație de student verificată.', message_en: 'Requires verified student ID.' });
  }

  if (Array.isArray(item.allowed_roles) && item.allowed_roles.length > 0) {
    const normalizedRole = (userRole || 'voluntar').toLowerCase();
    if (!item.allowed_roles.includes(normalizedRole)) {
      reasons.push({ code: 'role_restricted', message_ro: 'Produs exclusiv pentru staff/coordonatori.', message_en: 'Exclusive to staff/coordinators.' });
    }
  }

  if (item.required_badge_id && !badgeIdsSet.has(item.required_badge_id)) {
    reasons.push({
      code: 'badge_required',
      badge_name: item.required_badge_name || null,
      message_ro: `Necesită insigna „${item.required_badge_name || 'specială'}”.`,
      message_en: `Requires the "${item.required_badge_name || 'special'}" badge.`,
    });
  }

  const minHours = parseFloat(item.min_total_hours) || 0;
  if (minHours > 0 && wallet.all_time_hours < minHours) {
    reasons.push({
      code: 'min_hours',
      min_hours: minHours,
      message_ro: `Necesită minim ${minHours}h totale confirmate.`,
      message_en: `Requires at least ${minHours} confirmed volunteer hours.`,
    });
  }

  const totalOrdered = userStats?.total_ordered || 0;
  const academicYearOrdered = userStats?.academic_year_ordered || 0;
  const pendingCount = userStats?.pending_count || 0;

  if (item.max_per_user_total && totalOrdered >= item.max_per_user_total) {
    reasons.push({
      code: 'max_total_reached',
      message_ro: `Limită atinsă (${totalOrdered}/${item.max_per_user_total} revendicate).`,
      message_en: `Limit reached (${totalOrdered}/${item.max_per_user_total} redeemed).`,
    });
  } else if (item.max_per_user_per_academic_year && academicYearOrdered >= item.max_per_user_per_academic_year) {
    reasons.push({
      code: 'max_academic_year_reached',
      message_ro: `Limită anuală atinsă (${academicYearOrdered}/${item.max_per_user_per_academic_year} în anul ${academicYearLabel || 'curent'}).`,
      message_en: `Annual limit reached (${academicYearOrdered}/${item.max_per_user_per_academic_year} in ${academicYearLabel || 'current'} year).`,
    });
  } else if (item.max_pending_per_user && pendingCount >= item.max_pending_per_user) {
    reasons.push({
      code: 'max_pending_reached',
      message_ro: 'Ai deja o cerere activă în așteptare pentru acest produs.',
      message_en: 'You already have a pending request for this item.',
    });
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    user_total_ordered: totalOrdered,
    user_academic_year_ordered: academicYearOrdered,
    user_pending_count: pendingCount,
  };
}

module.exports = (pool, verifyToken, verifyAdmin) => {
  const requireVerifiedStudent = createRequireVerifiedStudent(pool);

  // ==========================================
  // RUTE VOLUNTARI
  // ==========================================

  // GET /api/merch/wallet
  router.get('/wallet', verifyToken, async (req, res) => {
    try {
      const userId = req.user.userId;
      const [wallet, adjRes] = await Promise.all([
        getUserWallet(pool, userId),
        pool.query(
          `SELECT id, points_delta, reason, created_at
           FROM merch_point_adjustments
           WHERE user_id = $1
           ORDER BY created_at DESC
           LIMIT 15`,
          [userId]
        ),
      ]);
      return res.json({
        ...wallet,
        recent_adjustments: adjRes.rows,
      });
    } catch (err) {
      console.error('[Merch] Eroare GET /wallet:', err);
      return res.status(500).json({ error: 'Eroare server la calcularea punctelor.' });
    }
  });

  // GET /api/merch/catalog
  router.get('/catalog', verifyToken, async (req, res) => {
    try {
      const userId = req.user.userId;
      const settings = await getMerchSettings(pool);
      const isAdminPreview = req.user.role === 'admin' && req.query.preview === '1';

      if (!settings.enabled && !isAdminPreview) {
        return res.json({
          shop_enabled: false,
          wallet: null,
          items: [],
        });
      }

      const academicYear = getCurrentAcademicYear();
      const [wallet, badgesRes, countsRes, itemsRes] = await Promise.all([
        getUserWallet(pool, userId, settings),
        pool.query('SELECT badge_id FROM user_badges WHERE user_id = $1', [userId]),
        pool.query(
          `SELECT item_id,
                  COUNT(*) FILTER (WHERE status NOT IN ('cancelled', 'rejected'))::int AS total_ordered,
                  COUNT(*) FILTER (WHERE status NOT IN ('cancelled', 'rejected') AND created_at >= $2::timestamptz AND created_at < $3::timestamptz)::int AS academic_year_ordered,
                  COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_count
           FROM merch_orders
           WHERE user_id = $1 AND item_id IS NOT NULL
           GROUP BY item_id`,
          [userId, `${academicYear.start}T00:00:00+02:00`, `${academicYear.end}T00:00:00+02:00`]
        ),
        pool.query(
          `SELECT mi.id, mi.title, mi.description, mi.category, mi.image_url, mi.images,
                  mi.size_guide_url, mi.size_guide_text, mi.points_cost, mi.option_groups,
                  mi.engraving_mode, mi.engraving_label, mi.engraving_placeholder,
                  mi.engraving_max_length, mi.engraving_charset, mi.engraving_extra_points,
                  mi.max_per_user_total, mi.max_per_user_per_academic_year, mi.max_pending_per_user, mi.min_total_hours,
                  mi.required_badge_id, b.name AS required_badge_name,
                  mi.allowed_roles, mi.available_from, mi.available_until,
                  mi.badge_tag, mi.sort_order
           FROM merch_items mi
           LEFT JOIN badges b ON b.id = mi.required_badge_id
           WHERE mi.is_active = true
             AND mi.is_archived = false
             AND (mi.available_from IS NULL OR mi.available_from <= NOW())
             AND (mi.available_until IS NULL OR mi.available_until >= NOW())
           ORDER BY mi.sort_order ASC, mi.id DESC`
        ),
      ]);

      const badgeIdsSet = new Set(badgesRes.rows.map((r) => r.badge_id));
      const countsMap = new Map();
      countsRes.rows.forEach((r) => {
        countsMap.set(r.item_id, {
          total_ordered: r.total_ordered,
          academic_year_ordered: r.academic_year_ordered,
          pending_count: r.pending_count,
        });
      });

      const isManager = req.user.role === 'admin' || req.user.role === 'coordonator';
      const items = itemsRes.rows.map((item) => {
        const elig = evaluateEligibility(item, {
          userRole: req.user.role,
          verifStatus: req.user.studentVerificationStatus,
          isManager,
          wallet,
          badgeIdsSet,
          userStats: countsMap.get(item.id),
          academicYearLabel: academicYear.label,
        });
        return {
          ...item,
          ...elig,
        };
      });

      return res.json({
        shop_enabled: settings.enabled,
        wallet,
        items,
      });
    } catch (err) {
      console.error('[Merch] Eroare GET /catalog:', err);
      return res.status(500).json({ error: 'Eroare server la încărcarea catalogului.' });
    }
  });

  // POST /api/merch/orders (Plasare cerere nouă — doar studenți verificați)
  router.post('/orders', verifyToken, requireVerifiedStudent, async (req, res) => {
    const isEn = (req.headers['accept-language'] || '').toLowerCase().startsWith('en');
    const userId = req.user.userId;
    const itemId = parseInt(req.body?.item_id, 10);

    if (isNaN(itemId) || itemId <= 0) {
      return res.status(400).json({ error: isEn ? 'Invalid item ID.' : 'Produs invalid.' });
    }

    const client = await pool.connect();
    let txOpen = false;
    try {
      await client.query('BEGIN');
      txOpen = true;

      const userLock = await client.query(
        'SELECT id, role, student_verification_status FROM users WHERE id = $1 FOR UPDATE',
        [userId]
      );
      if (userLock.rowCount === 0) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(401).json({ error: 'Utilizator negăsit.' });
      }
      const dbUser = userLock.rows[0];
      const settings = await getMerchSettings(client);

      if (!settings.enabled) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(403).json({
          error: isEn ? 'OSACE Points Shop is currently closed.' : 'OSACE Points Shop este închis momentan.',
        });
      }

      const itemRes = await client.query(
        `SELECT mi.*, b.name AS required_badge_name
         FROM merch_items mi
         LEFT JOIN badges b ON b.id = mi.required_badge_id
         WHERE mi.id = $1 AND mi.is_active = true AND mi.is_archived = false`,
        [itemId]
      );

      if (itemRes.rowCount === 0) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(404).json({
          error: isEn ? 'This item is no longer available.' : 'Acest produs nu mai este disponibil.',
        });
      }

      const item = itemRes.rows[0];
      const now = new Date();
      if ((item.available_from && new Date(item.available_from) > now) || (item.available_until && new Date(item.available_until) < now)) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(400).json({
          error: isEn ? 'This item is outside its availability window.' : 'Acest produs nu este disponibil în această perioadă.',
        });
      }

      const academicYear = getCurrentAcademicYear();
      const [wallet, badgesRes, userOrderCounts] = await Promise.all([
        getUserWallet(client, userId, settings),
        client.query('SELECT badge_id FROM user_badges WHERE user_id = $1', [userId]),
        client.query(
          `SELECT
             COUNT(*) FILTER (WHERE status NOT IN ('cancelled', 'rejected'))::int AS total_ordered,
             COUNT(*) FILTER (WHERE status NOT IN ('cancelled', 'rejected') AND created_at >= $3::timestamptz AND created_at < $4::timestamptz)::int AS academic_year_ordered,
             COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_count
           FROM merch_orders
           WHERE user_id = $1 AND item_id = $2`,
          [userId, itemId, `${academicYear.start}T00:00:00+02:00`, `${academicYear.end}T00:00:00+02:00`]
        ),
      ]);

      const isManager = dbUser.role === 'admin' || dbUser.role === 'coordonator';
      const elig = evaluateEligibility(item, {
        userRole: dbUser.role,
        verifStatus: dbUser.student_verification_status,
        isManager,
        wallet,
        badgeIdsSet: new Set(badgesRes.rows.map((r) => r.badge_id)),
        userStats: userOrderCounts.rows[0],
        academicYearLabel: academicYear.label,
      });

      if (!elig.eligible) {
        await client.query('ROLLBACK');
        txOpen = false;
        const firstReason = elig.reasons[0];
        return res.status(403).json({
          error: isEn ? firstReason.message_en : firstReason.message_ro,
          code: firstReason.code,
        });
      }

      const { selectedOptionsSnapshot, cleanEngraving, totalCost } = validateOrderSelection(
        item,
        req.body?.selected_options,
        req.body?.engraving_text,
        isEn
      );

      if (wallet.available_points < totalCost) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(400).json({
          error: isEn
            ? `Not enough points. You need ${totalCost} pts, and you have ${wallet.available_points} pts.`
            : `Puncte insuficiente. Ai nevoie de ${totalCost} pct, dar ai ${wallet.available_points} pct.`,
        });
      }

      const insertRes = await client.query(
        `INSERT INTO merch_orders (
           batch_id, user_id, item_id, item_title_snapshot, item_image_snapshot,
           points_spent, selected_options, engraving_text, status
         )
         VALUES (NULL, $1, $2, $3, $4, $5, $6::jsonb, $7, 'pending')
         RETURNING id, item_id, item_title_snapshot, item_image_snapshot, points_spent,
                   selected_options, engraving_text, status, admin_note, created_at, updated_at,
                   true AS can_cancel`,
        [
          userId,
          item.id,
          item.title,
          item.image_url || (Array.isArray(item.images) ? item.images[0] : null) || null,
          totalCost,
          JSON.stringify(selectedOptionsSnapshot),
          cleanEngraving,
        ]
      );

      const updatedWallet = await getUserWallet(client, userId, settings);
      await client.query('COMMIT');
      txOpen = false;

      return res.status(201).json({
        order: insertRes.rows[0],
        wallet: updatedWallet,
      });
    } catch (err) {
      if (txOpen) await client.query('ROLLBACK').catch(() => {});
      if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('[Merch] Eroare POST /orders:', err);
      return res.status(500).json({ error: 'Eroare server la înregistrarea cererii.' });
    } finally {
      client.release();
    }
  });

  // GET /api/merch/orders/mine (fără detalii interne de tranșă)
  router.get('/orders/mine', verifyToken, async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT id, item_id, item_title_snapshot, item_image_snapshot, points_spent,
                selected_options, engraving_text, status, admin_note, created_at, updated_at,
                (status = 'pending' AND batch_id IS NULL) AS can_cancel
         FROM merch_orders
         WHERE user_id = $1
         ORDER BY created_at DESC`,
        [req.user.userId]
      );
      return res.json(result.rows);
    } catch (err) {
      console.error('[Merch] Eroare GET /orders/mine:', err);
      return res.status(500).json({ error: 'Eroare server la preluarea comenzilor.' });
    }
  });

  // POST /api/merch/orders/:id/cancel
  router.post('/orders/:id/cancel', verifyToken, async (req, res) => {
    const orderId = parseInt(req.params.id, 10);
    if (isNaN(orderId)) return res.status(400).json({ error: 'ID comandă invalid.' });

    const client = await pool.connect();
    let txOpen = false;
    try {
      await client.query('BEGIN');
      txOpen = true;

      const check = await client.query(
        'SELECT * FROM merch_orders WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [orderId, req.user.userId]
      );
      if (check.rowCount === 0) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(404).json({ error: 'Comanda nu a fost găsită.' });
      }

      const order = check.rows[0];
      if (order.status !== 'pending' || order.batch_id !== null) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(400).json({
          error: 'Comanda a fost deja preluată în pregătire și nu mai poate fi anulată direct.',
        });
      }

      const upd = await client.query(
        `UPDATE merch_orders
         SET status = 'cancelled', updated_at = NOW()
         WHERE id = $1
         RETURNING id, item_id, item_title_snapshot, item_image_snapshot, points_spent,
                   selected_options, engraving_text, status, admin_note, created_at, updated_at,
                   false AS can_cancel`,
        [orderId]
      );

      const wallet = await getUserWallet(client, req.user.userId);
      await client.query('COMMIT');
      txOpen = false;

      return res.json({ order: upd.rows[0], wallet });
    } catch (err) {
      if (txOpen) await client.query('ROLLBACK').catch(() => {});
      console.error('[Merch] Eroare POST /orders/:id/cancel:', err);
      return res.status(500).json({ error: 'Eroare server la anularea comenzii.' });
    } finally {
      client.release();
    }
  });

  // ==========================================
  // RUTE ADMIN
  // ==========================================

  // POST /api/merch/admin/upload-image
  router.post('/admin/upload-image', [verifyToken, verifyAdmin, uploadMerchImage.single('image')], (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Nu a fost selectată nicio imagine.' });
      }
      if (!validateImageMagicBytes(req.file.path)) {
        return res.status(400).json({ error: 'Fișierul încărcat nu este o imagine validă.' });
      }
      return res.status(201).json({
        image_url: `/uploads/merch/${req.file.filename}`,
      });
    } catch (err) {
      console.error('[Merch Admin] Eroare upload imagine:', err);
      return res.status(500).json({ error: 'Eroare la încărcarea imaginii.' });
    }
  });

  // GET /api/merch/admin/badges-list
  router.get('/admin/badges-list', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const result = await pool.query('SELECT id, name, icon_name FROM badges ORDER BY name ASC');
      return res.json(result.rows);
    } catch (err) {
      return res.status(500).json({ error: 'Eroare la preluarea insignelor.' });
    }
  });

  // GET /api/merch/admin/items
  router.get('/admin/items', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const includeArchived = req.query.include_archived === '1';
      const whereClause = includeArchived ? '' : 'WHERE mi.is_archived = false';
      const result = await pool.query(
        `SELECT mi.*, b.name AS required_badge_name,
                COUNT(mo.id) FILTER (WHERE mo.status NOT IN ('cancelled', 'rejected'))::int AS orders_count,
                COUNT(mo.id) FILTER (WHERE mo.status = 'pending')::int AS pending_count
         FROM merch_items mi
         LEFT JOIN badges b ON b.id = mi.required_badge_id
         LEFT JOIN merch_orders mo ON mo.item_id = mi.id
         ${whereClause}
         GROUP BY mi.id, b.name
         ORDER BY mi.is_archived ASC, mi.sort_order ASC, mi.id DESC`
      );
      return res.json(result.rows);
    } catch (err) {
      console.error('[Merch Admin] Eroare GET /items:', err);
      return res.status(500).json({ error: 'Eroare la preluarea catalogului.' });
    }
  });

  // POST /api/merch/admin/items
  router.post('/admin/items', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const p = validateAndBuildItemPayload(req.body || {});
      const ins = await pool.query(
        `INSERT INTO merch_items (
           title, description, category, image_url, images, size_guide_url, size_guide_text,
           points_cost, option_groups, engraving_mode, engraving_label, engraving_placeholder,
           engraving_max_length, engraving_charset, engraving_extra_points,
           max_per_user_total, max_per_user_per_academic_year, max_pending_per_user, min_total_hours, required_badge_id,
           allowed_roles, available_from, available_until, badge_tag, sort_order, is_active, created_by
         )
         VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb,$22,$23,$24,$25,$26,$27)
         RETURNING *`,
        [
          p.title, p.description, p.category, p.imageUrl, JSON.stringify(p.images),
          p.sizeGuideUrl, p.sizeGuideText, p.pointsCost, JSON.stringify(p.optionGroups),
          p.engravingMode, p.engravingLabel, p.engravingPlaceholder, p.engravingMaxLength,
          p.engravingCharset, p.engravingExtraPoints, p.maxPerUserTotal, p.maxPerUserAcademicYear, p.maxPendingPerUser,
          p.minTotalHours, p.requiredBadgeId, p.allowedRoles ? JSON.stringify(p.allowedRoles) : null,
          p.availableFrom, p.availableUntil, p.badgeTag, p.sortOrder, p.isActive, req.user.userId,
        ]
      );

      await logAction(pool, req.user.userId, 'MERCH_ITEM_CREATE', 'merch_item', ins.rows[0].id, {
        title: p.title,
        points_cost: p.pointsCost,
      });
      return res.status(201).json(ins.rows[0]);
    } catch (err) {
      if (err.statusCode && err.statusCode < 500) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('[Merch Admin] Eroare POST /items:', err);
      return res.status(500).json({ error: 'Eroare la salvarea produsului.' });
    }
  });

  // PUT /api/merch/admin/items/:id
  router.put('/admin/items/:id', [verifyToken, verifyAdmin], async (req, res) => {
    const itemId = parseInt(req.params.id, 10);
    if (isNaN(itemId)) return res.status(400).json({ error: 'ID produs invalid.' });

    try {
      const p = validateAndBuildItemPayload(req.body || {});
      const upd = await pool.query(
        `UPDATE merch_items
         SET title = $1, description = $2, category = $3, image_url = $4, images = $5::jsonb,
             size_guide_url = $6, size_guide_text = $7, points_cost = $8, option_groups = $9::jsonb,
             engraving_mode = $10, engraving_label = $11, engraving_placeholder = $12,
             engraving_max_length = $13, engraving_charset = $14, engraving_extra_points = $15,
             max_per_user_total = $16, max_per_user_per_academic_year = $17, max_pending_per_user = $18, min_total_hours = $19,
             required_badge_id = $20, allowed_roles = $21::jsonb,
             available_from = $22, available_until = $23, badge_tag = $24,
             sort_order = $25, is_active = $26, updated_at = NOW()
         WHERE id = $27
         RETURNING *`,
        [
          p.title, p.description, p.category, p.imageUrl, JSON.stringify(p.images),
          p.sizeGuideUrl, p.sizeGuideText, p.pointsCost, JSON.stringify(p.optionGroups),
          p.engravingMode, p.engravingLabel, p.engravingPlaceholder, p.engravingMaxLength,
          p.engravingCharset, p.engravingExtraPoints, p.maxPerUserTotal, p.maxPerUserAcademicYear, p.maxPendingPerUser,
          p.minTotalHours, p.requiredBadgeId, p.allowedRoles ? JSON.stringify(p.allowedRoles) : null,
          p.availableFrom, p.availableUntil, p.badgeTag, p.sortOrder, p.isActive, itemId,
        ]
      );
      if (upd.rowCount === 0) return res.status(404).json({ error: 'Produs negăsit.' });

      await logAction(pool, req.user.userId, 'MERCH_ITEM_UPDATE', 'merch_item', itemId, { title: p.title });
      return res.json(upd.rows[0]);
    } catch (err) {
      if (err.statusCode && err.statusCode < 500) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('[Merch Admin] Eroare PUT /items/:id:', err);
      return res.status(500).json({ error: 'Eroare la actualizarea produsului.' });
    }
  });

  // POST /api/merch/admin/items/:id/duplicate
  router.post('/admin/items/:id/duplicate', [verifyToken, verifyAdmin], async (req, res) => {
    const itemId = parseInt(req.params.id, 10);
    if (isNaN(itemId)) return res.status(400).json({ error: 'ID produs invalid.' });

    try {
      const origRes = await pool.query('SELECT * FROM merch_items WHERE id = $1', [itemId]);
      if (origRes.rowCount === 0) return res.status(404).json({ error: 'Produs negăsit.' });
      const orig = origRes.rows[0];
      const copyTitle = `${orig.title} (Copie)`.slice(0, 140);

      const ins = await pool.query(
        `INSERT INTO merch_items (
           title, description, category, image_url, images, size_guide_url, size_guide_text,
           points_cost, option_groups, engraving_mode, engraving_label, engraving_placeholder,
           engraving_max_length, engraving_charset, engraving_extra_points,
           max_per_user_total, max_per_user_per_academic_year, max_pending_per_user, min_total_hours, required_badge_id,
           allowed_roles, available_from, available_until, badge_tag, sort_order, is_active, is_archived, created_by
         )
         VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb,$22,$23,$24,$25,false,false,$26)
         RETURNING *`,
        [
          copyTitle, orig.description, orig.category, orig.image_url, JSON.stringify(orig.images || []),
          orig.size_guide_url, orig.size_guide_text, orig.points_cost, JSON.stringify(orig.option_groups || []),
          orig.engraving_mode, orig.engraving_label, orig.engraving_placeholder, orig.engraving_max_length,
          orig.engraving_charset, orig.engraving_extra_points, orig.max_per_user_total, orig.max_per_user_per_academic_year, orig.max_pending_per_user,
          orig.min_total_hours, orig.required_badge_id, orig.allowed_roles ? JSON.stringify(orig.allowed_roles) : null,
          orig.available_from, orig.available_until, orig.badge_tag, (orig.sort_order || 0) + 1, req.user.userId,
        ]
      );
      return res.status(201).json(ins.rows[0]);
    } catch (err) {
      console.error('[Merch Admin] Eroare duplicate item:', err);
      return res.status(500).json({ error: 'Eroare la duplicarea produsului.' });
    }
  });

  // PATCH /api/merch/admin/items/reorder
  router.patch('/admin/items/reorder', [verifyToken, verifyAdmin], async (req, res) => {
    const order = Array.isArray(req.body?.order) ? req.body.order : [];
    const client = await pool.connect();
    let txOpen = false;
    try {
      await client.query('BEGIN');
      txOpen = true;
      for (const row of order) {
        const id = parseInt(row?.id, 10);
        const sortOrder = parseInt(row?.sort_order, 10);
        if (!isNaN(id) && !isNaN(sortOrder)) {
          await client.query('UPDATE merch_items SET sort_order = $1 WHERE id = $2', [sortOrder, id]);
        }
      }
      await client.query('COMMIT');
      txOpen = false;
      return res.json({ message: 'Ordinea a fost actualizată.' });
    } catch (err) {
      if (txOpen) await client.query('ROLLBACK').catch(() => {});
      return res.status(500).json({ error: 'Eroare la reordonare.' });
    } finally {
      client.release();
    }
  });

  // DELETE /api/merch/admin/items/:id (Hard delete dacă 0 comenzi, altfel arhivare automată)
  router.delete('/admin/items/:id', [verifyToken, verifyAdmin], async (req, res) => {
    const itemId = parseInt(req.params.id, 10);
    if (isNaN(itemId)) return res.status(400).json({ error: 'ID produs invalid.' });

    try {
      const itemRes = await pool.query('SELECT * FROM merch_items WHERE id = $1', [itemId]);
      if (itemRes.rowCount === 0) return res.status(404).json({ error: 'Produs negăsit.' });
      const item = itemRes.rows[0];

      const ordersCountRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM merch_orders WHERE item_id = $1', [itemId]);
      const ordersCount = ordersCountRes.rows[0]?.cnt || 0;

      if (ordersCount > 0) {
        await pool.query(
          'UPDATE merch_items SET is_archived = true, is_active = false, updated_at = NOW() WHERE id = $1',
          [itemId]
        );
        await logAction(pool, req.user.userId, 'MERCH_ITEM_ARCHIVE', 'merch_item', itemId, { title: item.title });
        return res.json({
          archived: true,
          message: 'Produsul are deja comenzi și a fost arhivat automat pentru a păstra istoricul.',
        });
      }

      const candidateUrls = [
        ...(Array.isArray(item.images) ? item.images : []),
        item.image_url,
        item.size_guide_url,
      ].filter((u) => typeof u === 'string' && u.startsWith('/uploads/merch/'));

      await pool.query('DELETE FROM merch_items WHERE id = $1', [itemId]);

      for (const url of [...new Set(candidateUrls)]) {
        const refCheck = await pool.query(
          `SELECT 1 FROM merch_items
           WHERE image_url = $1 OR size_guide_url = $1 OR images @> $2::jsonb
           LIMIT 1`,
          [url, JSON.stringify([url])]
        );
        const orderRefCheck = await pool.query(
          'SELECT 1 FROM merch_orders WHERE item_image_snapshot = $1 LIMIT 1',
          [url]
        );
        if (refCheck.rowCount === 0 && orderRefCheck.rowCount === 0) {
          const filename = path.basename(url);
          safeUnlink(path.join(UPLOAD_DIRECTORY, 'merch', filename));
        }
      }

      await logAction(pool, req.user.userId, 'MERCH_ITEM_DELETE', 'merch_item', itemId, { title: item.title });
      return res.json({ archived: false, message: 'Produsul a fost șters definitiv.' });
    } catch (err) {
      console.error('[Merch Admin] Eroare DELETE /items/:id:', err);
      return res.status(500).json({ error: 'Eroare la ștergerea produsului.' });
    }
  });

  // GET /api/merch/admin/orders
  router.get('/admin/orders', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const conditions = [];
      const params = [];
      if (req.query.status && ALLOWED_ORDER_STATUSES.has(req.query.status)) {
        params.push(req.query.status);
        conditions.push(`mo.status = $${params.length}`);
      }
      if (req.query.unassigned === '1') {
        conditions.push('mo.batch_id IS NULL');
      }
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const result = await pool.query(
        `SELECT mo.*, u.display_name, u.first_name, u.last_name, u.email, u.avatar_url,
                mb.title AS batch_title
         FROM merch_orders mo
         JOIN users u ON u.id = mo.user_id
         LEFT JOIN merch_batches mb ON mb.id = mo.batch_id
         ${whereClause}
         ORDER BY mo.created_at DESC`,
        params
      );
      return res.json(result.rows);
    } catch (err) {
      console.error('[Merch Admin] Eroare GET /orders:', err);
      return res.status(500).json({ error: 'Eroare la preluarea comenzilor.' });
    }
  });

  // PATCH /api/merch/admin/orders/:id/status
  router.patch('/admin/orders/:id/status', [verifyToken, verifyAdmin], async (req, res) => {
    const orderId = parseInt(req.params.id, 10);
    if (isNaN(orderId)) return res.status(400).json({ error: 'ID comandă invalid.' });

    const { status, admin_note } = req.body || {};
    if (!ALLOWED_ORDER_STATUSES.has(status)) {
      return res.status(400).json({ error: 'Status invalid.' });
    }

    try {
      const cleanNote = typeof admin_note === 'string' ? admin_note.trim().slice(0, 500) || null : null;
      const upd = await pool.query(
        `UPDATE merch_orders
         SET status = $1,
             admin_note = COALESCE($2, admin_note),
             handled_by = $3,
             updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [status, cleanNote, req.user.userId, orderId]
      );
      if (upd.rowCount === 0) return res.status(404).json({ error: 'Comandă negăsită.' });

      const updated = upd.rows[0];

      if (status === 'ready_for_pickup') {
        notifyUsers(pool, {
          title: 'OSACE Points Shop — Comandă gata!',
          body: `Produsul „${updated.item_title_snapshot}” este gata de ridicare de la sediu!`,
          userIds: [updated.user_id],
          data: { type: 'merch_order', orderId },
        }).catch(() => {});
      } else if (status === 'rejected') {
        const reasonSuffix = cleanNote ? ` Motiv: ${cleanNote}` : '';
        notifyUsers(pool, {
          title: 'OSACE Points Shop — Cerere respinsă',
          body: `Cererea pentru „${updated.item_title_snapshot}” a fost respinsă, iar cele ${updated.points_spent} pct au fost returnate.${reasonSuffix}`,
          userIds: [updated.user_id],
          data: { type: 'merch_order', orderId },
        }).catch(() => {});
      }

      await logAction(pool, req.user.userId, 'MERCH_ORDER_STATUS', 'merch_order', orderId, {
        status,
        admin_note: cleanNote,
      });

      return res.json(updated);
    } catch (err) {
      console.error('[Merch Admin] Eroare PATCH /orders/:id/status:', err);
      return res.status(500).json({ error: 'Eroare la actualizarea statusului comenzii.' });
    }
  });

  // GET /api/merch/admin/batches
  router.get('/admin/batches', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT mb.*,
                COUNT(mo.id)::int AS total_orders,
                COUNT(mo.id) FILTER (WHERE mo.status = 'in_production')::int AS in_production_count,
                COUNT(mo.id) FILTER (WHERE mo.status = 'ready_for_pickup')::int AS ready_count,
                COUNT(mo.id) FILTER (WHERE mo.status = 'picked_up')::int AS picked_up_count,
                COUNT(mo.id) FILTER (WHERE mo.status IN ('cancelled', 'rejected'))::int AS rejected_count
         FROM merch_batches mb
         LEFT JOIN merch_orders mo ON mo.batch_id = mb.id
         GROUP BY mb.id
         ORDER BY mb.created_at DESC`
      );
      return res.json(result.rows);
    } catch (err) {
      console.error('[Merch Admin] Eroare GET /batches:', err);
      return res.status(500).json({ error: 'Eroare la preluarea tranșelor.' });
    }
  });

  // POST /api/merch/admin/batches (Grupează cererile pending într-o tranșă internă)
  router.post('/admin/batches', [verifyToken, verifyAdmin], async (req, res) => {
    const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 140) : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 1000) || null : null;
    const requestedOrderIds = Array.isArray(req.body?.order_ids)
      ? req.body.order_ids.map((id) => parseInt(id, 10)).filter((id) => !isNaN(id) && id > 0)
      : null;

    if (rawTitle.length < 2) {
      return res.status(400).json({ error: 'Numele tranșei este obligatoriu (minim 2 caractere).' });
    }

    const client = await pool.connect();
    let txOpen = false;
    try {
      await client.query('BEGIN');
      txOpen = true;

      let pendingRes;
      if (requestedOrderIds && requestedOrderIds.length > 0) {
        pendingRes = await client.query(
          `SELECT id FROM merch_orders
           WHERE id = ANY($1::int[]) AND status = 'pending' AND batch_id IS NULL
           FOR UPDATE`,
          [requestedOrderIds]
        );
      } else {
        pendingRes = await client.query(
          `SELECT id FROM merch_orders
           WHERE status = 'pending' AND batch_id IS NULL
           FOR UPDATE`
        );
      }

      if (pendingRes.rowCount === 0) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(400).json({ error: 'Nu există cereri în așteptare de grupat într-o tranșă.' });
      }

      const targetIds = pendingRes.rows.map((r) => r.id);
      const batchIns = await client.query(
        `INSERT INTO merch_batches (title, notes, status, created_by)
         VALUES ($1, $2, 'in_production', $3)
         RETURNING *`,
        [rawTitle, notes, req.user.userId]
      );
      const batch = batchIns.rows[0];

      await client.query(
        `UPDATE merch_orders
         SET batch_id = $1, status = 'in_production', handled_by = $2, updated_at = NOW()
         WHERE id = ANY($3::int[])`,
        [batch.id, req.user.userId, targetIds]
      );

      await client.query('COMMIT');
      txOpen = false;

      await logAction(pool, req.user.userId, 'MERCH_BATCH_CREATE', 'merch_batch', batch.id, {
        title: batch.title,
        orders_count: targetIds.length,
      });

      return res.status(201).json({
        batch,
        assigned_count: targetIds.length,
      });
    } catch (err) {
      if (txOpen) await client.query('ROLLBACK').catch(() => {});
      console.error('[Merch Admin] Eroare POST /batches:', err);
      return res.status(500).json({ error: 'Eroare la crearea tranșei.' });
    } finally {
      client.release();
    }
  });

  // GET /api/merch/admin/batches/:id
  router.get('/admin/batches/:id', [verifyToken, verifyAdmin], async (req, res) => {
    const batchId = parseInt(req.params.id, 10);
    if (isNaN(batchId)) return res.status(400).json({ error: 'ID tranșă invalid.' });

    try {
      const [batchRes, ordersRes] = await Promise.all([
        pool.query('SELECT * FROM merch_batches WHERE id = $1', [batchId]),
        pool.query(
          `SELECT mo.*, u.display_name, u.first_name, u.last_name, u.email, u.avatar_url
           FROM merch_orders mo
           JOIN users u ON u.id = mo.user_id
           WHERE mo.batch_id = $1
           ORDER BY mo.item_title_snapshot ASC, mo.created_at ASC`,
          [batchId]
        ),
      ]);
      if (batchRes.rowCount === 0) return res.status(404).json({ error: 'Tranșă negăsită.' });

      const { summary } = buildBatchSummaryAndCsv(ordersRes.rows);
      return res.json({
        batch: batchRes.rows[0],
        orders: ordersRes.rows,
        summary,
      });
    } catch (err) {
      console.error('[Merch Admin] Eroare GET /batches/:id:', err);
      return res.status(500).json({ error: 'Eroare la încărcarea detaliilor tranșei.' });
    }
  });

  // GET /api/merch/admin/batches/:id/export (CSV UTF-8 BOM pentru atelier)
  router.get('/admin/batches/:id/export', [verifyToken, verifyAdmin], async (req, res) => {
    const batchId = parseInt(req.params.id, 10);
    if (isNaN(batchId)) return res.status(400).json({ error: 'ID tranșă invalid.' });

    try {
      const ordersRes = await pool.query(
        `SELECT mo.*, u.display_name, u.first_name, u.last_name, u.email
         FROM merch_orders mo
         JOIN users u ON u.id = mo.user_id
         WHERE mo.batch_id = $1 AND mo.status NOT IN ('cancelled', 'rejected')
         ORDER BY mo.item_title_snapshot ASC, mo.created_at ASC`,
        [batchId]
      );
      const { csv } = buildBatchSummaryAndCsv(ordersRes.rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="osace-transa-${batchId}.csv"`);
      return res.send(csv);
    } catch (err) {
      console.error('[Merch Admin] Eroare export CSV:', err);
      return res.status(500).json({ error: 'Eroare la generarea exportului CSV.' });
    }
  });

  // PATCH /api/merch/admin/batches/:id/status (Bulk status + push notification la ready_for_pickup)
  router.patch('/admin/batches/:id/status', [verifyToken, verifyAdmin], async (req, res) => {
    const batchId = parseInt(req.params.id, 10);
    if (isNaN(batchId)) return res.status(400).json({ error: 'ID tranșă invalid.' });

    const { status } = req.body || {};
    if (!ALLOWED_BATCH_STATUSES.has(status)) {
      return res.status(400).json({ error: 'Status de tranșă invalid.' });
    }

    const client = await pool.connect();
    let txOpen = false;
    try {
      await client.query('BEGIN');
      txOpen = true;

      const batchRes = await client.query(
        'UPDATE merch_batches SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
        [status, batchId]
      );
      if (batchRes.rowCount === 0) {
        await client.query('ROLLBACK');
        txOpen = false;
        return res.status(404).json({ error: 'Tranșă negăsită.' });
      }

      let updatedOrders = [];
      if (status === 'ready_for_pickup') {
        const ordUpd = await client.query(
          `UPDATE merch_orders
           SET status = 'ready_for_pickup', handled_by = $1, updated_at = NOW()
           WHERE batch_id = $2 AND status IN ('pending', 'in_production')
           RETURNING user_id, item_title_snapshot`,
          [req.user.userId, batchId]
        );
        updatedOrders = ordUpd.rows;
      } else if (status === 'in_production') {
        await client.query(
          `UPDATE merch_orders
           SET status = 'in_production', handled_by = $1, updated_at = NOW()
           WHERE batch_id = $2 AND status IN ('pending', 'ready_for_pickup')`,
          [req.user.userId, batchId]
        );
      }

      await client.query('COMMIT');
      txOpen = false;

      if (status === 'ready_for_pickup' && updatedOrders.length > 0) {
        const distinctUsers = [...new Set(updatedOrders.map((o) => o.user_id))];
        notifyUsers(pool, {
          title: 'OSACE Points Shop — Comandă gata!',
          body: 'Comanda ta din OSACE Points Shop este gata de ridicare de la sediu!',
          userIds: distinctUsers,
          data: { type: 'merch_batch_ready', batchId },
        }).catch(() => {});
      }

      await logAction(pool, req.user.userId, 'MERCH_BATCH_STATUS', 'merch_batch', batchId, {
        status,
        notified_users: status === 'ready_for_pickup' ? updatedOrders.length : 0,
      });

      return res.json({
        batch: batchRes.rows[0],
        updated_orders_count: updatedOrders.length,
      });
    } catch (err) {
      if (txOpen) await client.query('ROLLBACK').catch(() => {});
      console.error('[Merch Admin] Eroare PATCH /batches/:id/status:', err);
      return res.status(500).json({ error: 'Eroare la actualizarea tranșei.' });
    } finally {
      client.release();
    }
  });

  // GET /api/merch/admin/settings
  router.get('/admin/settings', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const settings = await getMerchSettings(pool);
      return res.json(settings);
    } catch (err) {
      return res.status(500).json({ error: 'Eroare la citirea setărilor.' });
    }
  });

  // PUT /api/merch/admin/settings
  router.put('/admin/settings', [verifyToken, verifyAdmin], async (req, res) => {
    const { enabled, start_date, points_per_hour, multiplier } = req.body || {};

    try {
      const entries = [];
      if (enabled !== undefined) {
        entries.push(['merch_shop_enabled', enabled ? 'true' : 'false']);
      }
      if (start_date !== undefined) {
        if (typeof start_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(start_date.trim())) {
          return res.status(400).json({ error: 'Data de start trebuie să fie în format YYYY-MM-DD.' });
        }
        entries.push(['merch_points_start_date', start_date.trim()]);
      }
      if (points_per_hour !== undefined) {
        const rate = parseFloat(points_per_hour);
        if (isNaN(rate) || rate < 1 || rate > 1000) {
          return res.status(400).json({ error: 'Rata puncte/oră trebuie să fie între 1 și 1000.' });
        }
        entries.push(['merch_points_per_hour', String(rate)]);
      }
      if (multiplier !== undefined) {
        const mult = parseFloat(multiplier);
        if (isNaN(mult) || mult < 0.1 || mult > 10) {
          return res.status(400).json({ error: 'Multiplicatorul trebuie să fie între 0.1 și 10.' });
        }
        entries.push(['merch_points_multiplier', String(mult)]);
      }

      for (const [key, value] of entries) {
        await pool.query(
          `INSERT INTO app_settings (key, value, updated_at)
           VALUES ($1, $2, NOW())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
          [key, value]
        );
      }

      const updated = await getMerchSettings(pool);
      await logAction(pool, req.user.userId, 'MERCH_SETTINGS_UPDATE', 'app_settings', null, updated);
      return res.json(updated);
    } catch (err) {
      console.error('[Merch Admin] Eroare PUT /settings:', err);
      return res.status(500).json({ error: 'Eroare la salvarea setărilor.' });
    }
  });

  // GET /api/merch/admin/adjustments
  router.get('/admin/adjustments', [verifyToken, verifyAdmin], async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT a.*, u.display_name, u.first_name, u.last_name, u.email,
                cb.display_name AS admin_name
         FROM merch_point_adjustments a
         JOIN users u ON u.id = a.user_id
         LEFT JOIN users cb ON cb.id = a.created_by
         ORDER BY a.created_at DESC
         LIMIT 50`
      );
      return res.json(result.rows);
    } catch (err) {
      return res.status(500).json({ error: 'Eroare la preluarea ajustărilor de puncte.' });
    }
  });

  // POST /api/merch/admin/adjust-points
  router.post('/admin/adjust-points', [verifyToken, verifyAdmin], async (req, res) => {
    const targetUserId = parseInt(req.body?.user_id, 10);
    const pointsDelta = parseInt(req.body?.points_delta, 10);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 240) : '';

    if (isNaN(targetUserId) || targetUserId <= 0) {
      return res.status(400).json({ error: 'Selectează un voluntar valid.' });
    }
    if (isNaN(pointsDelta) || pointsDelta === 0 || Math.abs(pointsDelta) > 100000) {
      return res.status(400).json({ error: 'Numărul de puncte trebuie să fie nenul (între -100000 și +100000).' });
    }
    if (reason.length < 2) {
      return res.status(400).json({ error: 'Introdu un motiv scurt pentru ajustare.' });
    }

    try {
      const userExists = await pool.query('SELECT id, display_name FROM users WHERE id = $1', [targetUserId]);
      if (userExists.rowCount === 0) return res.status(404).json({ error: 'Utilizator negăsit.' });

      const ins = await pool.query(
        `INSERT INTO merch_point_adjustments (user_id, points_delta, reason, created_by)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [targetUserId, pointsDelta, reason, req.user.userId]
      );

      if (pointsDelta > 0) {
        notifyUsers(pool, {
          title: 'OSACE Points Shop — Puncte bonus!',
          body: `Ai primit +${pointsDelta} puncte (${reason}).`,
          userIds: [targetUserId],
          data: { type: 'merch_points_bonus' },
        }).catch(() => {});
      }

      await logAction(pool, req.user.userId, 'MERCH_POINTS_ADJUST', 'user', targetUserId, {
        points_delta: pointsDelta,
        reason,
      });

      return res.status(201).json(ins.rows[0]);
    } catch (err) {
      console.error('[Merch Admin] Eroare POST /adjust-points:', err);
      return res.status(500).json({ error: 'Eroare la ajustarea punctelor.' });
    }
  });

  return router;
};
