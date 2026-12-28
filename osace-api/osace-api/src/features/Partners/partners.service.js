// src/features/Partners/partners.service.js
const VALID_CATEGORIES = ['sponsor', 'partner', 'media'];
const VALID_LOGO_BGS = ['light', 'dark', 'auto'];

let ensurePromise = null;

async function ensurePartnersTable(pool) {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS partners (
          id SERIAL PRIMARY KEY,
          name VARCHAR(120) NOT NULL,
          logo_url TEXT NOT NULL,
          website_url TEXT,
          category VARCHAR(30) NOT NULL DEFAULT 'sponsor',
          logo_bg VARCHAR(16) NOT NULL DEFAULT 'light',
          sort_order INTEGER NOT NULL DEFAULT 0,
          is_active BOOLEAN NOT NULL DEFAULT true,
          created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_partners_active_order
          ON partners (is_active, category, sort_order ASC, id ASC);
      `);
    })().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}

function normalizeWebsiteUrl(raw) {
  if (raw === null || raw === undefined) return { value: null };
  const trimmed = String(raw).trim();
  if (!trimmed) return { value: null };

  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  if (candidate.length > 500) {
    return { error: 'Link-ul site-ului este prea lung (maxim 500 de caractere).' };
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return { error: 'Link-ul site-ului nu este valid.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { error: 'Link-ul site-ului trebuie să folosească protocolul http sau https.' };
  }

  if (!parsed.hostname) {
    return { error: 'Link-ul site-ului nu are un domeniu valid.' };
  }

  return { value: parsed.toString() };
}

async function listPartners(pool) {
  await ensurePartnersTable(pool);
  const res = await pool.query(`
    SELECT id, name, logo_url, website_url, category, logo_bg, sort_order, created_at, updated_at
    FROM partners
    WHERE is_active = true
    ORDER BY sort_order ASC, id ASC
  `);
  return res.rows;
}

async function createPartner(
  pool,
  { name, logoUrl, websiteUrl = null, category = 'sponsor', logoBg = 'light', sortOrder = null, createdBy = null }
) {
  await ensurePartnersTable(pool);

  const hasExplicitOrder = sortOrder !== null && sortOrder !== undefined && sortOrder !== '';
  const parsedOrder = hasExplicitOrder ? parseInt(sortOrder, 10) : null;

  if (hasExplicitOrder && !Number.isNaN(parsedOrder)) {
    const res = await pool.query(
      `INSERT INTO partners (name, logo_url, website_url, category, logo_bg, sort_order, is_active, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, true, $7)
       RETURNING id, name, logo_url, website_url, category, logo_bg, sort_order, created_at, updated_at`,
      [name, logoUrl, websiteUrl, category, logoBg, parsedOrder, createdBy]
    );
    return res.rows[0];
  }

  const res = await pool.query(
    `INSERT INTO partners (name, logo_url, website_url, category, logo_bg, sort_order, is_active, created_by)
     VALUES (
       $1, $2, $3, $4, $5,
       COALESCE((SELECT MAX(sort_order) FROM partners), 0) + 10,
       true,
       $6
     )
     RETURNING id, name, logo_url, website_url, category, logo_bg, sort_order, created_at, updated_at`,
    [name, logoUrl, websiteUrl, category, logoBg, createdBy]
  );
  return res.rows[0];
}

async function updatePartner(
  pool,
  id,
  { name, logoUrl, websiteUrl, hasWebsiteUrl = false, category, logoBg, sortOrder }
) {
  await ensurePartnersTable(pool);

  const existingRes = await pool.query(
    `SELECT id, name, logo_url, website_url, category, logo_bg, sort_order
     FROM partners
     WHERE id = $1 AND is_active = true
     LIMIT 1`,
    [id]
  );
  if (existingRes.rowCount === 0) return null;

  const existing = existingRes.rows[0];
  const nextName = name !== undefined ? name : existing.name;
  const nextLogoUrl = logoUrl || existing.logo_url;
  const nextWebsiteUrl = hasWebsiteUrl ? websiteUrl : existing.website_url;
  const nextCategory = category !== undefined ? category : existing.category;
  const nextLogoBg = logoBg !== undefined ? logoBg : existing.logo_bg;
  const nextSortOrder =
    sortOrder !== undefined && sortOrder !== null && sortOrder !== '' && !Number.isNaN(parseInt(sortOrder, 10))
      ? parseInt(sortOrder, 10)
      : existing.sort_order;

  const updRes = await pool.query(
    `UPDATE partners
     SET name = $1,
         logo_url = $2,
         website_url = $3,
         category = $4,
         logo_bg = $5,
         sort_order = $6,
         updated_at = NOW()
     WHERE id = $7
     RETURNING id, name, logo_url, website_url, category, logo_bg, sort_order, created_at, updated_at`,
    [nextName, nextLogoUrl, nextWebsiteUrl, nextCategory, nextLogoBg, nextSortOrder, id]
  );

  return {
    item: updRes.rows[0],
    previousLogoUrl: logoUrl && logoUrl !== existing.logo_url ? existing.logo_url : null,
  };
}

async function deletePartner(pool, id) {
  await ensurePartnersTable(pool);
  const res = await pool.query(
    `DELETE FROM partners WHERE id = $1 RETURNING id, name, logo_url`,
    [id]
  );
  return res.rowCount > 0 ? res.rows[0] : null;
}

module.exports = {
  VALID_CATEGORIES,
  VALID_LOGO_BGS,
  ensurePartnersTable,
  normalizeWebsiteUrl,
  listPartners,
  createPartner,
  updatePartner,
  deletePartner,
};
