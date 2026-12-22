// src/features/FacultyNews/facultyNews.service.js
// Scraper și serviciu de sincronizare pentru anunțurile oficiale de pe https://ace.ucv.ro/media/
// Zero dependențe externe (folosește fetch nativ Node.js + parser HTML pur).

const { notifyUsers } = require('../../utils/notifyUsers');

const BASE_MEDIA_URL = 'https://ace.ucv.ro/media/';
const LISTING_PAGE_1_URL = 'https://ace.ucv.ro/media/';
const LISTING_PAGE_2_URL = 'https://ace.ucv.ro/media/index.php?pag=2';
const DETAIL_URL_PREFIX = 'https://ace.ucv.ro/media/det.php?id=';

const NAMED_ENTITIES = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  icirc: 'î',
  Icirc: 'Î',
  acirc: 'â',
  Acirc: 'Â',
  atilde: 'ã',
  Atilde: 'Ã',
  scedil: 'ș',
  Scedil: 'Ș',
  tcedil: 'ț',
  Tcedil: 'Ț',
  abreve: 'ă',
  Abreve: 'Ă',
  scomma: 'ș',
  Scomma: 'Ș',
  tcomma: 'ț',
  Tcomma: 'Ț',
  ndash: '–',
  mdash: '—',
  laquo: '«',
  raquo: '»',
  bdquo: '„',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  bull: '•',
  middot: '·',
  deg: '°',
  sect: '§',
};

let ensureTablePromise = null;
let cachedLastSyncedAt = null;

async function ensureFacultyNewsTable(pool) {
  if (!ensureTablePromise) {
    ensureTablePromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS faculty_news (
          id SERIAL PRIMARY KEY,
          external_id INTEGER NOT NULL UNIQUE,
          title TEXT NOT NULL,
          summary TEXT NOT NULL DEFAULT '',
          content_text TEXT NOT NULL DEFAULT '',
          content_segments JSONB NOT NULL DEFAULT '[]'::jsonb,
          links JSONB NOT NULL DEFAULT '[]'::jsonb,
          image_url TEXT,
          category VARCHAR(40) NOT NULL DEFAULT 'Știri',
          published_date DATE,
          published_label VARCHAR(40),
          source_url TEXT NOT NULL,
          notified_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        ALTER TABLE faculty_news
          ADD COLUMN IF NOT EXISTS content_segments JSONB NOT NULL DEFAULT '[]'::jsonb;
        CREATE INDEX IF NOT EXISTS idx_faculty_news_published
          ON faculty_news (published_date DESC NULLS LAST, external_id DESC);
      `);
    })().catch((err) => {
      ensureTablePromise = null;
      throw err;
    });
  }
  return ensureTablePromise;
}

function decodeHtmlEntities(str) {
  if (!str) return '';
  return String(str)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-zA-Z]+);/g, (full, name) =>
      Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : full
    );
}

function stripTags(html) {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]*>/g, ' '))
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t\r\f]+/g, ' ')
    .trim();
}

function resolveAceUrl(rawHref) {
  const cleaned = decodeHtmlEntities(String(rawHref || '')).trim();
  if (!cleaned || cleaned === '#' || /^javascript:/i.test(cleaned) || /^data:/i.test(cleaned)) {
    return null;
  }
  try {
    const parsed = new URL(cleaned, BASE_MEDIA_URL);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function parseCategoryAndDate(rawText) {
  const clean = stripTags(rawText);
  let category = 'Știri';
  if (/eveniment/i.test(clean)) category = 'Evenimente';
  else if (/ofert/i.test(clean)) category = 'Oferte';
  else if (/proiect/i.test(clean)) category = 'Proiecte';
  else if (/stiri|știri|ştiri/i.test(clean)) category = 'Știri';

  const dateMatch = clean.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  let publishedLabel = null;
  let publishedDate = null;
  if (dateMatch) {
    const dd = dateMatch[1].padStart(2, '0');
    const mm = dateMatch[2].padStart(2, '0');
    const yyyy = dateMatch[3];
    publishedLabel = `${dd}.${mm}.${yyyy}`;
    publishedDate = `${yyyy}-${mm}-${dd}`;
  }

  return { category, publishedLabel, publishedDate };
}

function parseListingHtml(html) {
  if (!html || typeof html !== 'string') return [];
  const parts = html.split(/<div\s+class=["']media_element["']\s*>/i);
  if (parts.length <= 1) return [];

  const items = [];
  const seen = new Set();

  for (let i = 1; i < parts.length; i += 1) {
    const blockRaw = parts[i];
    // Stop block before footer or next container markers if last element
    const cutIdx = blockRaw.search(/<div\s+id=["']bara_footer["']|<\/div>\s*<\/div>\s*<\/div>\s*<div\s+id=["']bara_footer["']/i);
    const block = cutIdx !== -1 ? blockRaw.slice(0, cutIdx) : blockRaw;

    const idMatch = block.match(/det\.php\?id=(\d+)/i);
    if (!idMatch) continue;
    const externalId = parseInt(idMatch[1], 10);
    if (Number.isNaN(externalId) || externalId <= 0 || seen.has(externalId)) continue;
    seen.add(externalId);

    const h2Match = block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
    const title = h2Match ? stripTags(h2Match[1]) : '';
    if (!title) continue;

    const imgMatch =
      block.match(/<img[^>]*class=["'][^"']*media_imagine[^"']*["'][^>]*src=["']([^"']+)["'][^>]*>/i) ||
      block.match(/<img[^>]*src=["']([^"']+)["'][^>]*class=["'][^"']*media_imagine[^"']*["'][^>]*>/i) ||
      block.match(/<img[^>]*src=["']([^"']+)["'][^>]*>/i);
    const imageUrl = imgMatch ? resolveAceUrl(imgMatch[1]) : null;

    const h3Match = block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
    const { category, publishedLabel, publishedDate } = parseCategoryAndDate(h3Match ? h3Match[1] : '');

    let summary = '';
    if (h2Match) {
      const afterH2 = block.slice(h2Match.index + h2Match[0].length);
      const baraIdx = afterH2.search(/<div\s+class=["']media_bara["']\s*>/i);
      const rawSummary = baraIdx !== -1 ? afterH2.slice(0, baraIdx) : afterH2;
      summary = stripTags(rawSummary).slice(0, 600);
    }

    items.push({
      externalId,
      title,
      summary,
      imageUrl,
      category,
      publishedLabel,
      publishedDate,
      sourceUrl: `${DETAIL_URL_PREFIX}${externalId}`,
    });
  }

  return items;
}

function normalizeHtmlTextFragment(rawHtml) {
  const withBreaks = String(rawHtml || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]*>/g, '');

  const decoded = decodeHtmlEntities(withBreaks).replace(/\u00a0/g, ' ');
  return decoded
    .replace(/\r/g, '')
    .replace(/[ \t\f]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
}

function appendTextWithInlineUrls(segments, links, seenUrls, rawText) {
  if (!rawText) return;
  const urlRegex = /https?:\/\/[^\s<>"')]+/gi;
  let lastIdx = 0;
  let m;
  while ((m = urlRegex.exec(rawText)) !== null) {
    if (m.index > lastIdx) {
      segments.push({ type: 'text', text: rawText.slice(lastIdx, m.index) });
    }
    const rawMatch = m[0];
    const cleanUrl = rawMatch.replace(/[.,;:!?]+$/, '');
    const trailingPunct = rawMatch.slice(cleanUrl.length);
    const resolved = resolveAceUrl(cleanUrl);
    if (resolved) {
      segments.push({ type: 'link', text: cleanUrl, url: resolved });
      if (!seenUrls.has(resolved)) {
        seenUrls.add(resolved);
        links.push({
          label: cleanUrl.length > 80 ? `${cleanUrl.slice(0, 77)}...` : cleanUrl,
          url: resolved,
        });
      }
    } else {
      segments.push({ type: 'text', text: cleanUrl });
    }
    if (trailingPunct) {
      segments.push({ type: 'text', text: trailingPunct });
    }
    lastIdx = m.index + rawMatch.length;
  }
  if (lastIdx < rawText.length) {
    segments.push({ type: 'text', text: rawText.slice(lastIdx) });
  }
}

function parseDetailHtml(html, externalId = null) {
  if (!html || typeof html !== 'string') {
    return {
      title: null,
      imageUrl: null,
      category: null,
      publishedLabel: null,
      publishedDate: null,
      contentText: '',
      contentSegments: [],
      links: [],
    };
  }

  const startMatch = html.match(/<div\s+class=["']media_det_continut["']\s*>/i);
  let bodyRegion = html;
  let metaRegion = '';

  if (startMatch) {
    const afterStart = html.slice(startMatch.index + startMatch[0].length);
    const baraIdx = afterStart.search(/<div\s+class=["']media_bara["']\s*>/i);
    if (baraIdx !== -1) {
      bodyRegion = afterStart.slice(0, baraIdx);
      metaRegion = afterStart.slice(baraIdx, baraIdx + 600);
    } else {
      const endIdx = afterStart.search(/<div\s+id=["']bara_footer["']/i);
      bodyRegion = endIdx !== -1 ? afterStart.slice(0, endIdx) : afterStart.slice(0, 12000);
    }
  }

  // Strip trailing closing </div> from media_det_continut wrapper if present
  bodyRegion = bodyRegion.replace(/<\/div>\s*$/i, '');

  const h2Match = bodyRegion.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
  const title = h2Match ? stripTags(h2Match[1]) : null;

  const imgMatch =
    bodyRegion.match(/<img[^>]*class=["'][^"']*media_imagine[^"']*["'][^>]*src=["']([^"']+)["'][^>]*>/i) ||
    bodyRegion.match(/<img[^>]*src=["']([^"']+)["'][^>]*class=["'][^"']*media_imagine[^"']*["'][^>]*>/i) ||
    bodyRegion.match(/<img[^>]*src=["']([^"']+)["'][^>]*>/i);
  const imageUrl = imgMatch ? resolveAceUrl(imgMatch[1]) : null;

  const h3Source = metaRegion || html.slice(startMatch ? startMatch.index : 0, (startMatch ? startMatch.index : 0) + 15000);
  const h3Match = h3Source.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
  const { category, publishedLabel, publishedDate } = h3Match
    ? parseCategoryAndDate(h3Match[1])
    : { category: null, publishedLabel: null, publishedDate: null };

  // Remove header elements (h2 title + leading article image) and scripts/styles before parsing body content & links
  let contentHtml = bodyRegion
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');
  if (h2Match) {
    contentHtml = contentHtml.replace(h2Match[0], '');
  }
  if (imgMatch) {
    contentHtml = contentHtml.replace(imgMatch[0], '');
  }

  // Build ordered inline segments preserving paragraphs, spacing, and clickable hyperlinks
  const rawSegments = [];
  const links = [];
  const seenUrls = new Set();
  const anchorRegex = /<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let lastIndex = 0;
  let match;

  while ((match = anchorRegex.exec(contentHtml)) !== null) {
    if (match.index > lastIndex) {
      const textChunk = normalizeHtmlTextFragment(contentHtml.slice(lastIndex, match.index));
      appendTextWithInlineUrls(rawSegments, links, seenUrls, textChunk);
    }

    const resolved = resolveAceUrl(match[1]);
    const label = stripTags(match[2]);
    if (resolved && label) {
      rawSegments.push({ type: 'link', text: label, url: resolved });
      if (!seenUrls.has(resolved)) {
        seenUrls.add(resolved);
        links.push({
          label: label.length <= 120 ? label : resolved,
          url: resolved,
        });
      }
    } else if (label) {
      rawSegments.push({ type: 'text', text: label });
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < contentHtml.length) {
    const tailChunk = normalizeHtmlTextFragment(contentHtml.slice(lastIndex));
    appendTextWithInlineUrls(rawSegments, links, seenUrls, tailChunk);
  }

  // Merge adjacent text segments and drop empty entries
  const contentSegments = [];
  for (const seg of rawSegments) {
    if (!seg || !seg.text) continue;
    if (seg.type === 'text' && contentSegments.length > 0 && contentSegments[contentSegments.length - 1].type === 'text') {
      contentSegments[contentSegments.length - 1].text += seg.text;
    } else {
      contentSegments.push(seg);
    }
  }

  // Trim leading whitespace/newlines on first segment and trailing whitespace/newlines on last segment
  while (contentSegments.length > 0 && contentSegments[0].type === 'text') {
    contentSegments[0].text = contentSegments[0].text.replace(/^\s+/, '');
    if (contentSegments[0].text.length === 0) {
      contentSegments.shift();
    } else {
      break;
    }
  }
  while (contentSegments.length > 0 && contentSegments[contentSegments.length - 1].type === 'text') {
    contentSegments[contentSegments.length - 1].text = contentSegments[contentSegments.length - 1].text.replace(/\s+$/, '');
    if (contentSegments[contentSegments.length - 1].text.length === 0) {
      contentSegments.pop();
    } else {
      break;
    }
  }

  const contentText = contentSegments.map((s) => s.text).join('').trim();

  return {
    externalId,
    title,
    imageUrl,
    category,
    publishedLabel,
    publishedDate,
    contentText,
    contentSegments,
    links,
  };
}

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'OSACE-App-NewsSync/1.0 (+https://osace.ro)',
      Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} pentru ${url}`);
  }
  return await res.text();
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function upsertAppSetting(pool, key, value) {
  await pool.query(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, String(value)]
  );
}

async function syncFacultyNews(pool, { sendNotifications = true } = {}) {
  await ensureFacultyNewsTable(pool);

  const metaRes = await pool.query(`
    SELECT COUNT(*)::int AS cnt, COALESCE(MAX(external_id), 0)::int AS max_id
    FROM faculty_news
  `);
  const existingCount = metaRes.rows[0]?.cnt || 0;
  const previousMaxId = metaRes.rows[0]?.max_id || 0;

  const initRes = await pool.query(
    `SELECT value FROM app_settings WHERE key = 'faculty_news_initialized' LIMIT 1`
  );
  const initializedFlag = initRes.rowCount > 0 && initRes.rows[0].value === 'true';
  const isInitialSeed = existingCount === 0 && !initializedFlag;

  const page1Html = await fetchHtml(LISTING_PAGE_1_URL);
  let listingItems = parseListingHtml(page1Html);

  if (isInitialSeed) {
    try {
      await delay(150);
      const page2Html = await fetchHtml(LISTING_PAGE_2_URL);
      const page2Items = parseListingHtml(page2Html);
      const seenIds = new Set(listingItems.map((item) => item.externalId));
      for (const item of page2Items) {
        if (!seenIds.has(item.externalId)) {
          seenIds.add(item.externalId);
          listingItems.push(item);
        }
      }
    } catch (err) {
      console.warn('[FacultyNews] Nu s-a putut prelua pagina 2 la seed:', err.message);
    }
  }

  if (listingItems.length === 0) {
    throw new Error('Nu s-au putut extrage anunțuri de pe ace.ucv.ro/media/ (posibilă schimbare HTML).');
  }

  const candidateIds = listingItems.map((item) => item.externalId);
  const existingRes = await pool.query(
    `SELECT external_id,
            jsonb_array_length(COALESCE(content_segments, '[]'::jsonb)) AS seg_len,
            COALESCE(content_text, '') AS content_text,
            COALESCE(summary, '') AS summary
     FROM faculty_news
     WHERE external_id = ANY($1::int[])`,
    [candidateIds]
  );
  const existingStateMap = new Map(
    existingRes.rows.map((r) => [
      Number(r.external_id),
      {
        segLen: Number(r.seg_len || 0),
        contentText: String(r.content_text || '').trim(),
        summary: String(r.summary || '').trim(),
      },
    ])
  );

  const missingItems = listingItems.filter((item) => !existingStateMap.has(item.externalId));
  const backfillItems = listingItems.filter((item) => {
    const st = existingStateMap.get(item.externalId);
    if (!st) return false;
    const isStaleSummaryFallback =
      st.summary.length >= 280 && st.contentText === st.summary;
    return st.segLen === 0 || st.contentText === '' || isStaleSummaryFallback;
  });
  // Sort oldest -> newest so notifications appear in chronological order
  missingItems.sort((a, b) => a.externalId - b.externalId);

  const fetchAndUpsertItem = async (item, isNewItem) => {
    let detail = null;
    try {
      const detailHtml = await fetchHtml(item.sourceUrl);
      detail = parseDetailHtml(detailHtml, item.externalId);
    } catch (err) {
      console.warn(`[FacultyNews] Fallback sumar pentru id=${item.externalId}:`, err.message);
    }

    const title = (detail?.title && detail.title.trim()) || item.title;
    const imageUrl = detail?.imageUrl || item.imageUrl || null;
    const category = detail?.category || item.category || 'Știri';
    const publishedLabel = detail?.publishedLabel || item.publishedLabel || null;
    const publishedDate = detail?.publishedDate || item.publishedDate || null;
    const contentText = (detail?.contentText && detail.contentText.trim()) || item.summary || '';
    const contentSegments = Array.isArray(detail?.contentSegments) && detail.contentSegments.length > 0
      ? detail.contentSegments
      : [];
    const summary = item.summary || contentText.slice(0, 300);
    const links = Array.isArray(detail?.links) ? detail.links : [];

    const insertRes = await pool.query(
      `INSERT INTO faculty_news (
         external_id, title, summary, content_text, content_segments, links, image_url,
         category, published_date, published_label, source_url, notified_at, updated_at
       )
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9, $10, $11, $12, NOW())
       ON CONFLICT (external_id) DO UPDATE SET
         title = EXCLUDED.title,
         summary = EXCLUDED.summary,
         content_text = CASE WHEN EXCLUDED.content_text <> '' THEN EXCLUDED.content_text ELSE faculty_news.content_text END,
         content_segments = CASE WHEN jsonb_array_length(EXCLUDED.content_segments) > 0 THEN EXCLUDED.content_segments ELSE faculty_news.content_segments END,
         links = CASE WHEN jsonb_array_length(EXCLUDED.links) > 0 THEN EXCLUDED.links ELSE faculty_news.links END,
         image_url = COALESCE(EXCLUDED.image_url, faculty_news.image_url),
         category = EXCLUDED.category,
         published_date = COALESCE(EXCLUDED.published_date, faculty_news.published_date),
         published_label = COALESCE(EXCLUDED.published_label, faculty_news.published_label),
         updated_at = NOW()
       RETURNING id, external_id, title, category, published_date, published_label, source_url`,
      [
        item.externalId,
        title,
        summary,
        contentText,
        JSON.stringify(contentSegments),
        JSON.stringify(links),
        imageUrl,
        category,
        publishedDate,
        publishedLabel,
        item.sourceUrl,
        isInitialSeed || !isNewItem ? new Date() : null,
      ]
    );

    return insertRes.rowCount > 0 ? insertRes.rows[0] : null;
  };

  const newlyInserted = [];
  for (let i = 0; i < missingItems.length; i += 1) {
    if (i > 0) await delay(150);
    const saved = await fetchAndUpsertItem(missingItems[i], true);
    if (saved) newlyInserted.push(saved);
  }

  for (let i = 0; i < backfillItems.length; i += 1) {
    if (i > 0 || missingItems.length > 0) await delay(150);
    await fetchAndUpsertItem(backfillItems[i], false);
  }

  let notifiedCount = 0;

  if (isInitialSeed) {
    await upsertAppSetting(pool, 'faculty_news_initialized', 'true');
  } else if (sendNotifications && newlyInserted.length > 0) {
    // Anti-spam: notificăm strict postările cu external_id > max_id anterior
    const genuinelyNew = newlyInserted.filter((p) => Number(p.external_id) > previousMaxId);
    if (genuinelyNew.length > 0) {
      if (genuinelyNew.length <= 2) {
        for (const post of genuinelyNew) {
          const shortBody = String(post.title || '').slice(0, 160);
          await notifyUsers(pool, {
            title: 'Noutăți Facultate (ACE)',
            body: shortBody,
            data: {
              type: 'faculty_news',
              externalId: Number(post.external_id),
              url: post.source_url,
            },
            preferenceKey: 'faculty_news',
            respectPreferenceForInApp: true,
          });
          await pool.query(`UPDATE faculty_news SET notified_at = NOW() WHERE id = $1`, [post.id]);
          notifiedCount += 1;
        }
      } else {
        const previewTitles = genuinelyNew.slice(-2).map((p) => p.title).join(' • ');
        const latestPost = genuinelyNew[genuinelyNew.length - 1];
        await notifyUsers(pool, {
          title: 'Noutăți Facultate (ACE)',
          body: `${genuinelyNew.length} anunțuri noi: ${previewTitles}`.slice(0, 200),
          data: {
            type: 'faculty_news',
            externalId: Number(latestPost.external_id),
            url: latestPost.source_url,
          },
          preferenceKey: 'faculty_news',
          respectPreferenceForInApp: true,
        });
        await pool.query(
          `UPDATE faculty_news SET notified_at = NOW() WHERE id = ANY($1::int[])`,
          [genuinelyNew.map((p) => p.id)]
        );
        notifiedCount = genuinelyNew.length;
      }
    }

    // Marcăm eventualele postări vechi intrate din paginare ca notificate fără push
    const olderInserted = newlyInserted.filter((p) => Number(p.external_id) <= previousMaxId);
    if (olderInserted.length > 0) {
      await pool.query(
        `UPDATE faculty_news SET notified_at = COALESCE(notified_at, NOW()) WHERE id = ANY($1::int[])`,
        [olderInserted.map((p) => p.id)]
      );
    }
  }

  const syncedIso = new Date().toISOString();
  cachedLastSyncedAt = syncedIso;
  try {
    await upsertAppSetting(pool, 'faculty_news_last_synced_at', syncedIso);
  } catch {}

  return {
    fetched: listingItems.length,
    added: newlyInserted.length,
    notified: notifiedCount,
    isInitialSeed,
    lastSyncedAt: syncedIso,
  };
}

async function listFacultyNews(pool, { limit = 25, offset = 0, category = null, q = null } = {}) {
  await ensureFacultyNewsTable(pool);

  const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100);
  const parsedOffset = Math.max(parseInt(offset, 10) || 0, 0);

  const conditions = [];
  const params = [];

  if (category && typeof category === 'string' && category.trim() && category.trim().toLowerCase() !== 'all') {
    params.push(category.trim());
    conditions.push(`category = $${params.length}`);
  }

  if (q && typeof q === 'string' && q.trim()) {
    const escaped = q.trim().replace(/[\\%_]/g, '\\$&');
    params.push(`%${escaped}%`);
    conditions.push(
      `(title ILIKE $${params.length} ESCAPE '\\' OR summary ILIKE $${params.length} ESCAPE '\\' OR content_text ILIKE $${params.length} ESCAPE '\\')`
    );
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [itemsRes, countRes, catRes, syncRes] = await Promise.all([
    pool.query(
      `SELECT id, external_id, title, summary, content_text, content_segments, links, image_url,
              category, published_date, published_label, source_url, created_at, updated_at
       FROM faculty_news
       ${whereClause}
       ORDER BY published_date DESC NULLS LAST, external_id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, parsedLimit, parsedOffset]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total FROM faculty_news ${whereClause}`,
      params
    ),
    pool.query(`SELECT DISTINCT category FROM faculty_news ORDER BY category ASC`),
    pool.query(`SELECT value FROM app_settings WHERE key = 'faculty_news_last_synced_at' LIMIT 1`),
  ]);

  const lastSyncedAt = syncRes.rowCount > 0 ? syncRes.rows[0].value : cachedLastSyncedAt;

  return {
    items: itemsRes.rows,
    total: countRes.rows[0]?.total || 0,
    categories: catRes.rows.map((r) => r.category).filter(Boolean),
    lastSyncedAt,
  };
}

async function getFacultyNewsById(pool, idOrExternalId) {
  await ensureFacultyNewsTable(pool);

  const parsed = parseInt(idOrExternalId, 10);
  if (Number.isNaN(parsed) || parsed <= 0) return null;

  const res = await pool.query(
    `SELECT id, external_id, title, summary, content_text, content_segments, links, image_url,
            category, published_date, published_label, source_url, created_at, updated_at
     FROM faculty_news
     WHERE id = $1 OR external_id = $1
     ORDER BY CASE WHEN external_id = $1 THEN 0 ELSE 1 END
     LIMIT 1`,
    [parsed]
  );

  if (res.rowCount === 0) return null;
  let item = res.rows[0];

  const missingSegments = !Array.isArray(item.content_segments) || item.content_segments.length === 0;
  const trimmedSummary = String(item.summary || '').trim();
  const trimmedContent = String(item.content_text || '').trim();
  const isStaleSummaryFallback = trimmedSummary.length >= 280 && trimmedContent === trimmedSummary;
  if (!trimmedContent || missingSegments || isStaleSummaryFallback) {
    try {
      const detailHtml = await fetchHtml(item.source_url || `${DETAIL_URL_PREFIX}${item.external_id}`);
      const detail = parseDetailHtml(detailHtml, item.external_id);
      if (detail.contentText) {
        const nextSegments =
          Array.isArray(detail.contentSegments) && detail.contentSegments.length > 0
            ? detail.contentSegments
            : [{ type: 'text', text: detail.contentText }];
        const upd = await pool.query(
          `UPDATE faculty_news
           SET content_text = $1,
               content_segments = $2::jsonb,
               links = CASE WHEN jsonb_array_length($3::jsonb) > 0 THEN $3::jsonb ELSE links END,
               image_url = COALESCE($4, image_url),
               updated_at = NOW()
           WHERE id = $5
           RETURNING id, external_id, title, summary, content_text, content_segments, links, image_url,
                     category, published_date, published_label, source_url, created_at, updated_at`,
          [detail.contentText, JSON.stringify(nextSegments), JSON.stringify(detail.links || []), detail.imageUrl || null, item.id]
        );
        if (upd.rowCount > 0) item = upd.rows[0];
      }
    } catch (err) {
      console.warn(`[FacultyNews] Nu s-a putut hidrata detaliul pentru id=${item.external_id}:`, err.message);
    }
  }

  return item;
}

module.exports = {
  ensureFacultyNewsTable,
  decodeHtmlEntities,
  resolveAceUrl,
  parseCategoryAndDate,
  parseListingHtml,
  parseDetailHtml,
  syncFacultyNews,
  listFacultyNews,
  getFacultyNewsById,
};
