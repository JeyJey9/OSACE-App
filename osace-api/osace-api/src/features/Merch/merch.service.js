// src/features/Merch/merch.service.js

const DEFAULT_SETTINGS = {
  enabled: false,
  start_date: '2026-09-01',
  points_per_hour: 10,
  multiplier: 1.0,
};

const LASER_SAFE_REGEX = /^[\p{L}\p{N}\s.\-&!'()+/,:]+$/u;
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

/**
 * Citește setările curente pentru OSACE Points Shop din app_settings.
 */
async function getMerchSettings(db) {
  try {
    const res = await db.query(
      `SELECT key, value FROM app_settings
       WHERE key IN ('merch_shop_enabled', 'merch_points_start_date', 'merch_points_per_hour', 'merch_points_multiplier')`
    );
    const map = {};
    res.rows.forEach((r) => {
      map[r.key] = r.value;
    });

    const parsedRate = parseFloat(map.merch_points_per_hour);
    const parsedMult = parseFloat(map.merch_points_multiplier);
    const rawDate = typeof map.merch_points_start_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(map.merch_points_start_date.trim())
      ? map.merch_points_start_date.trim()
      : DEFAULT_SETTINGS.start_date;

    return {
      enabled: map.merch_shop_enabled === 'true',
      start_date: rawDate,
      points_per_hour: !isNaN(parsedRate) && parsedRate > 0 ? parsedRate : DEFAULT_SETTINGS.points_per_hour,
      multiplier: !isNaN(parsedMult) && parsedMult > 0 ? parsedMult : DEFAULT_SETTINGS.multiplier,
    };
  } catch (err) {
    console.warn('[Merch] Fallback la setările implicite:', err.message);
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * Calculează portofelul de puncte al unui voluntar (fără a afecta orele oficiale).
 */
async function getUserWallet(db, userId, preloadedSettings = null) {
  const settings = preloadedSettings || (await getMerchSettings(db));
  const startTs = `${settings.start_date}T00:00:00+02:00`;

  const query = `
    WITH eligible_events AS (
      SELECT
        COALESCE(SUM(COALESCE(ea.awarded_hours, e.duration_hours * COALESCE(e.hours_multiplier, 1), 0)), 0)::float AS raw_hours,
        COALESCE(SUM(COALESCE(ea.awarded_hours, e.duration_hours * COALESCE(e.hours_multiplier, 1), 0) * COALESCE(e.points_multiplier, 1.0)), 0)::float AS weighted_hours
      FROM event_attendance ea
      JOIN events e ON ea.event_id = e.id
      WHERE ea.user_id = $1
        AND ea.confirmation_status = 'attended'
        AND e.start_time >= $2::timestamptz
    ),
    eligible_contrib AS (
      SELECT COALESCE(SUM(sc.awarded_hours), 0)::float AS contrib_hours
      FROM special_contributions sc
      WHERE sc.user_id = $1
        AND sc.status = 'approved'
        AND sc.created_at >= $2::timestamptz
    ),
    all_events AS (
      SELECT COALESCE(SUM(COALESCE(ea.awarded_hours, e.duration_hours * COALESCE(e.hours_multiplier, 1), 0)), 0)::float AS hours
      FROM event_attendance ea
      JOIN events e ON ea.event_id = e.id
      WHERE ea.user_id = $1
        AND ea.confirmation_status = 'attended'
    ),
    all_contrib AS (
      SELECT COALESCE(SUM(sc.awarded_hours), 0)::float AS hours
      FROM special_contributions sc
      WHERE sc.user_id = $1
        AND sc.status = 'approved'
    ),
    adjustments AS (
      SELECT COALESCE(SUM(points_delta), 0)::int AS total_adj
      FROM merch_point_adjustments
      WHERE user_id = $1
    ),
    spent AS (
      SELECT COALESCE(SUM(points_spent), 0)::int AS total_spent
      FROM merch_orders
      WHERE user_id = $1
        AND status NOT IN ('cancelled', 'rejected')
    ),
    cosmetics_spent AS (
      SELECT COALESCE(SUM(points_spent), 0)::int AS total_cosmetics_spent
      FROM user_cosmetics
      WHERE user_id = $1
    )
    SELECT
      ee.raw_hours AS eligible_event_hours,
      ee.weighted_hours AS weighted_event_hours,
      ec.contrib_hours AS eligible_contrib_hours,
      (ae.hours + ac.hours)::float AS all_time_hours,
      adj.total_adj AS adjustments_points,
      sp.total_spent AS merch_spent_points,
      cs.total_cosmetics_spent AS cosmetics_spent_points,
      (sp.total_spent + cs.total_cosmetics_spent)::int AS spent_points
    FROM eligible_events ee, eligible_contrib ec, all_events ae, all_contrib ac, adjustments adj, spent sp, cosmetics_spent cs
  `;

  const res = await db.query(query, [userId, startTs]);
  const row = res.rows[0] || {};

  const eligibleEventHours = parseFloat(row.eligible_event_hours) || 0;
  const weightedEventHours = parseFloat(row.weighted_event_hours) || 0;
  const eligibleContribHours = parseFloat(row.eligible_contrib_hours) || 0;
  const allTimeHours = parseFloat(row.all_time_hours) || 0;
  const adjustmentsPoints = parseInt(row.adjustments_points, 10) || 0;
  const merchSpentPoints = parseInt(row.merch_spent_points, 10) || 0;
  const cosmeticsSpentPoints = parseInt(row.cosmetics_spent_points, 10) || 0;
  const spentPoints = parseInt(row.spent_points, 10) || (merchSpentPoints + cosmeticsSpentPoints);

  const earnedFromHours = Math.round(
    (weightedEventHours + eligibleContribHours) * settings.points_per_hour * settings.multiplier
  );
  const totalEarned = earnedFromHours + adjustmentsPoints;
  const availablePoints = Math.max(0, totalEarned - spentPoints);

  return {
    available_points: availablePoints,
    total_earned: totalEarned,
    earned_from_hours: earnedFromHours,
    adjustments_points: adjustmentsPoints,
    spent_points: spentPoints,
    merch_spent_points: merchSpentPoints,
    cosmetics_spent_points: cosmeticsSpentPoints,
    eligible_hours: Number((eligibleEventHours + eligibleContribHours).toFixed(2)),
    all_time_hours: Number(allTimeHours.toFixed(2)),
    points_per_hour: settings.points_per_hour,
    multiplier: settings.multiplier,
    start_date: settings.start_date,
    shop_enabled: settings.enabled,
  };
}

/**
 * Normalizează și validează structura grupurilor dinamice de opțiuni ale unui produs.
 */
function sanitizeOptionGroups(raw) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    const err = new Error('Grupurile de opțiuni trebuie să fie o listă validă.');
    err.statusCode = 400;
    throw err;
  }
  if (raw.length > 8) {
    const err = new Error('Un produs poate avea cel mult 8 grupuri de opțiuni.');
    err.statusCode = 400;
    throw err;
  }

  const sanitized = [];
  const seenGroupIds = new Set();

  for (let i = 0; i < raw.length; i++) {
    const g = raw[i];
    if (!g || typeof g !== 'object') {
      const err = new Error('Format invalid pentru grupul de opțiuni.');
      err.statusCode = 400;
      throw err;
    }

    const label = typeof g.label === 'string' ? g.label.trim().slice(0, 50) : '';
    if (!label) {
      const err = new Error(`Grupul de opțiuni #${i + 1} trebuie să aibă un nume.`);
      err.statusCode = 400;
      throw err;
    }

    const rawId = typeof g.id === 'string' && g.id.trim()
      ? g.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 32)
      : `opt_${i + 1}`;
    const id = seenGroupIds.has(rawId) ? `${rawId}_${i + 1}` : rawId;
    seenGroupIds.add(id);

    if (!Array.isArray(g.choices) || g.choices.length === 0) {
      const err = new Error(`Grupul "${label}" trebuie să conțină cel puțin o opțiune.`);
      err.statusCode = 400;
      throw err;
    }
    if (g.choices.length > 20) {
      const err = new Error(`Grupul "${label}" poate avea cel mult 20 de opțiuni.`);
      err.statusCode = 400;
      throw err;
    }

    const choices = [];
    const seenValues = new Set();
    for (let j = 0; j < g.choices.length; j++) {
      const c = g.choices[j];
      const choiceLabel = typeof c === 'string'
        ? c.trim().slice(0, 40)
        : (typeof c?.label === 'string' ? c.label.trim().slice(0, 40) : '');
      if (!choiceLabel) continue;

      const rawVal = typeof c === 'object' && typeof c?.value === 'string' && c.value.trim()
        ? c.value.trim().slice(0, 40)
        : choiceLabel;
      if (seenValues.has(rawVal.toLowerCase())) continue;
      seenValues.add(rawVal.toLowerCase());

      const itemChoice = { value: rawVal, label: choiceLabel };
      if (typeof c === 'object' && typeof c?.color_hex === 'string' && HEX_COLOR_REGEX.test(c.color_hex.trim())) {
        itemChoice.color_hex = c.color_hex.trim().toUpperCase();
      }
      choices.push(itemChoice);
    }

    if (choices.length === 0) {
      const err = new Error(`Grupul "${label}" trebuie să conțină cel puțin o opțiune validă.`);
      err.statusCode = 400;
      throw err;
    }

    sanitized.push({
      id,
      label,
      required: g.required !== false,
      choices,
    });
  }

  return sanitized;
}

/**
 * Normalizează și validează textul de gravură și opțiunile alese la plasarea unei comenzi.
 */
function validateOrderSelection(item, rawSelectedOptions, rawEngravingText, isEn = false) {
  const groups = Array.isArray(item.option_groups) ? item.option_groups : [];
  const providedMap = new Map();

  if (Array.isArray(rawSelectedOptions)) {
    rawSelectedOptions.forEach((entry) => {
      if (entry && entry.group_id !== undefined && entry.value !== undefined) {
        providedMap.set(String(entry.group_id), String(entry.value));
      }
    });
  } else if (rawSelectedOptions && typeof rawSelectedOptions === 'object') {
    Object.entries(rawSelectedOptions).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        providedMap.set(String(k), String(v));
      }
    });
  }

  const selectedOptionsSnapshot = [];

  for (const group of groups) {
    const selectedVal = providedMap.get(String(group.id));
    if (!selectedVal) {
      if (group.required !== false) {
        const err = new Error(
          isEn
            ? `Please select an option for "${group.label}".`
            : `Te rugăm să selectezi o opțiune pentru "${group.label}".`
        );
        err.statusCode = 400;
        throw err;
      }
      continue;
    }

    const matchedChoice = (group.choices || []).find(
      (c) => String(c.value).toLowerCase() === String(selectedVal).trim().toLowerCase()
    );
    if (!matchedChoice) {
      const err = new Error(
        isEn
          ? `Invalid selection for "${group.label}".`
          : `Selecție invalidă pentru "${group.label}".`
      );
      err.statusCode = 400;
      throw err;
    }

    selectedOptionsSnapshot.push({
      group_id: group.id,
      group_label: group.label,
      value: matchedChoice.value,
      label: matchedChoice.label,
      ...(matchedChoice.color_hex ? { color_hex: matchedChoice.color_hex } : {}),
    });
  }

  const engravingMode = item.engraving_mode || 'none';
  const maxLen = Math.min(Math.max(parseInt(item.engraving_max_length, 10) || 20, 1), 80);
  const charset = item.engraving_charset || 'laser_safe';

  let cleanEngraving = null;

  if (engravingMode !== 'none') {
    const collapsed = typeof rawEngravingText === 'string'
      ? rawEngravingText.trim().replace(/\s+/g, ' ')
      : '';

    if (!collapsed) {
      if (engravingMode === 'required') {
        const err = new Error(
          isEn
            ? 'Please enter the text for engraving / personalization.'
            : 'Te rugăm să completezi textul pentru gravare / personalizare.'
        );
        err.statusCode = 400;
        throw err;
      }
    } else {
      if (collapsed.length > maxLen) {
        const err = new Error(
          isEn
            ? `Engraving text can have at most ${maxLen} characters.`
            : `Textul pentru gravare poate avea cel mult ${maxLen} de caractere.`
        );
        err.statusCode = 400;
        throw err;
      }

      if ((charset === 'laser_safe' || charset === 'uppercase_only') && !LASER_SAFE_REGEX.test(collapsed)) {
        const err = new Error(
          isEn
            ? 'Engraving supports letters, digits and basic punctuation only (no emojis or special symbols).'
            : 'Gravura acceptă doar litere (inclusiv diacritice), cifre și semne uzuale (fără emoji-uri sau simboluri speciale).'
        );
        err.statusCode = 400;
        throw err;
      }

      cleanEngraving = charset === 'uppercase_only'
        ? collapsed.toLocaleUpperCase('ro-RO')
        : collapsed;
    }
  }

  const baseCost = parseInt(item.points_cost, 10) || 0;
  const extraCost = cleanEngraving ? (parseInt(item.engraving_extra_points, 10) || 0) : 0;
  const totalCost = Math.max(0, baseCost + extraCost);

  return {
    selectedOptionsSnapshot,
    cleanEngraving,
    totalCost,
  };
}

/**
 * Formatează lista de opțiuni selectate într-un text lizibil ("Mărime: L | Culoare: Negru").
 */
function formatOptionsLabel(selectedOptions) {
  if (!Array.isArray(selectedOptions) || selectedOptions.length === 0) return '';
  return selectedOptions
    .map((o) => `${o.group_label}: ${o.label || o.value}`)
    .join(' | ');
}

function escapeCsvCell(val) {
  let str = val === null || val === undefined ? '' : String(val);
  // Previne formula injection în Excel / Google Sheets
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Construiește sumarul grupat pentru producție și fișierul CSV UTF-8 BOM pentru o tranșă.
 */
function buildBatchSummaryAndCsv(orders) {
  const activeOrders = (orders || []).filter(
    (o) => o.status !== 'cancelled' && o.status !== 'rejected'
  );

  const groupedMap = new Map();
  for (const order of activeOrders) {
    const optionsLabel = formatOptionsLabel(order.selected_options);
    const key = `${order.item_title_snapshot}__${optionsLabel}`;
    if (!groupedMap.has(key)) {
      groupedMap.set(key, {
        item_title: order.item_title_snapshot,
        options_label: optionsLabel,
        count: 0,
        engravings: [],
      });
    }
    const entry = groupedMap.get(key);
    entry.count += 1;
    if (order.engraving_text) {
      entry.engravings.push({
        order_id: order.id,
        text: order.engraving_text,
        user_name: order.display_name || `${order.first_name || ''} ${order.last_name || ''}`.trim() || `#${order.user_id}`,
      });
    }
  }

  const summary = Array.from(groupedMap.values()).sort((a, b) =>
    a.item_title.localeCompare(b.item_title, 'ro') || a.options_label.localeCompare(b.options_label, 'ro')
  );

  const headers = ['ID', 'Data', 'Voluntar', 'Email', 'Produs', 'Optiuni', 'Text Gravura', 'Puncte', 'Status', 'Nota Admin'];
  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const o of orders || []) {
    const fullName = [o.last_name, o.first_name].filter(Boolean).join(' ').trim() || o.display_name || `User #${o.user_id}`;
    const createdStr = o.created_at ? new Date(o.created_at).toISOString().slice(0, 16).replace('T', ' ') : '';
    const row = [
      o.id,
      createdStr,
      fullName,
      o.email || '',
      o.item_title_snapshot,
      formatOptionsLabel(o.selected_options),
      o.engraving_text || '',
      o.points_spent,
      o.status,
      o.admin_note || '',
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }

  const csv = '\uFEFF' + lines.join('\r\n');
  return { summary, csv };
}

module.exports = {
  DEFAULT_SETTINGS,
  getMerchSettings,
  getUserWallet,
  sanitizeOptionGroups,
  validateOrderSelection,
  formatOptionsLabel,
  buildBatchSummaryAndCsv,
};
