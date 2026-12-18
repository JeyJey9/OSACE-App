require('dotenv').config();
process.env.TZ = 'Europe/Bucharest';
process.env.PGTZ = 'Europe/Bucharest';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 16) {
  console.error('[FATAL] JWT_SECRET lipsă sau prea scurt în .env!');
  process.exit(1);
}

const axios = require('axios');
const express = require('express');
const helmet = require('helmet');
const { Pool } = require('pg');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path');
const mailTransporter = require('./src/config/mailer');
const { UPLOAD_DIRECTORY } = require('./src/config/multer');
const { getUserAuthState } = require('./src/utils/authCache');
const { logSystemError } = require('./src/utils/errorLogger');
const { createActivityLoggerMiddleware } = require('./src/utils/activityLogger');

// --- 1. Importarea Rutelor ---
const authRoutes = require('./src/features/Auth/auth.routes');
const profileRoutes = require('./src/features/Profile/profile.routes');
const eventRoutes = require('./src/features/Event/event.routes');
const adminRoutes = require('./src/features/Admin/admin.routes');
const adminOpsRoutes = require('./src/features/Admin/adminOps.routes');
const notificationRoutes = require('./src/features/Notifications/notifications.routes');
const postRoutes = require('./src/features/Posts/posts.routes');
const badgeRoutes = require('./src/features/Badge/badge.routes');
const leaderboardRoutes = require('./src/features/Leaderboard/leaderboard.routes');
const verificationRoutes = require('./src/features/StudentVerification/verification.routes');
const configRoutes = require('./src/features/Config/config.routes');
const archiveRoutes = require('./src/features/Archive/archive.routes');
const secretSantaRoutes = require('./src/features/SecretSanta/secretSanta.routes');
const pollsRoutes = require('./src/features/Polls/polls.routes');
const merchRoutes = require('./src/features/Merch/merch.routes');
const cosmeticsRoutes = require('./src/features/Cosmetics/cosmetics.routes');
const { ensureCosmeticsSchemaAndSeed } = require('./src/features/Cosmetics/cosmetics.service');
const { startCheckoutWorker } = require('./src/scripts/checkoutWorker');
const { startBadgeWorker } = require('./src/scripts/badgeWorker');
const { startInstagramTokenWorker } = require('./src/services/instagramTokenService');

const app = express();
const port = process.env.PORT || 3000;

// Security headers (X-Content-Type-Options, X-Frame-Options, HSTS, CSP, etc.)
app.use(helmet());

app.use(express.json({ limit: '1mb' }));

// --- 2. Inițializare Conexiuni ---
const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_DATABASE,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT,
});

pool.on('error', (err) => {
  console.error('[DB Pool] Eroare neașteptată pe client inactiv:', err);
  logSystemError(pool, { level: 'critical', source: 'api', message: `[DB Pool] ${err.message}`, error: err });
});

// --- 3. Configurare CORS ---
const prodOrigins = [
  'https://osace.ro',
  'https://api.osace.ro',
  'https://app.osace.ro',
  'https://drive.osace.ro',
];
const devOrigins = [
  'http://localhost:8081',
  'http://localhost:5173', // Vite default port (app)
  'http://localhost:5174', // Vite port (drive)
  'http://100.79.43.92:8081',
];

const corsOptions = {
  origin: function (origin, callback) {
    const isDev = process.env.NODE_ENV !== 'production';
    // !origin permite cererile de pe dispozitive mobile native (Expo/React Native) sau server-to-server
    if (
      !origin ||
      prodOrigins.includes(origin) ||
      (isDev && (
        devOrigins.includes(origin) ||
        origin === 'null' ||
        /^http:\/\/localhost:\d+$/.test(origin) ||
        /^http:\/\/127\.0\.0\.1:\d+$/.test(origin)
      ))
    ) {
      callback(null, true);
    } else {
      console.error('CORS blocat pentru origin-ul:', origin);
      const err = new Error('Not allowed by CORS');
      err.statusCode = 403;
      callback(err);
    }
  },
  credentials: true,
};

app.use(cors(corsOptions));

// Servire fișiere publice uploadate (DOAR avatars și posts; NU expunem student-ids sau .private!)
const publicStaticOpts = {
  dotfiles: 'deny',         // Nu servi fișiere ascunse (.env, .htaccess, .private etc.)
  index: false,             // Dezactivează listarea directorului
  maxAge: '7d',             // Cache-Control: 7 zile pentru imagini statice
  setHeaders: (res) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  },
};
app.use('/uploads/avatars', express.static(path.join(UPLOAD_DIRECTORY, 'avatars'), publicStaticOpts));
app.use('/uploads/posts', express.static(path.join(UPLOAD_DIRECTORY, 'posts'), publicStaticOpts));
app.use('/uploads/backgrounds', express.static(path.join(UPLOAD_DIRECTORY, 'backgrounds'), publicStaticOpts));
app.use('/uploads/merch', express.static(path.join(UPLOAD_DIRECTORY, 'merch'), publicStaticOpts));
app.use('/assets/backgrounds', express.static(path.join(__dirname, 'assets', 'backgrounds'), publicStaticOpts));
app.use('/assets/merch', express.static(path.join(__dirname, 'assets', 'merch'), publicStaticOpts));

// --- Rate Limiting Global ---
app.set('trust proxy', 1); // Trust first proxy (Nginx) for correct IP
app.use(createActivityLoggerMiddleware(pool));
const { globalLimiter } = require('./src/middleware/rateLimiter');
app.use(globalLimiter);

// --- 4. Middleware-uri (Verificare JWT + Rol/Versiune Token în timp real) ---
async function verifyToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (token == null) return res.status(401).json({ error: 'Acces refuzat. Token lipsă.' });

  let userPayload;
  try {
    userPayload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    console.error('Eroare verificare JWT:', err.message);
    return res.status(401).json({ error: 'Token invalid sau expirat.' });
  }

  try {
    const dbUser = await getUserAuthState(pool, userPayload.userId);
    if (!dbUser) {
      return res.status(401).json({ error: 'Token invalid sau expirat.' });
    }

    const dbVersion = dbUser.token_version || 1;
    // Compatibilitate retroactivă: JWT-urile emise înainte de migrare nu au `tv` și rămân valide cât timp token_version === 1
    if (userPayload.tv !== undefined ? userPayload.tv !== dbVersion : dbVersion > 1) {
      return res.status(401).json({ error: 'Token invalid sau expirat.' });
    }

    req.user = {
      ...userPayload,
      userId: dbUser.id,
      role: dbUser.role,
      displayName: dbUser.display_name,
      studentVerificationStatus: dbUser.student_verification_status || 'unverified',
      tv: dbVersion,
    };
    next();
  } catch (dbErr) {
    console.error('Eroare verificare stare utilizator:', dbErr.message);
    return res.status(500).json({ error: 'Eroare server la verificarea sesiunii.' });
  }
}

function verifyAdmin(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Acces interzis. Acțiune permisă doar administratorilor.' });
  }
  next();
}

function verifyManager(req, res, next) {
  if (req.user.role !== 'admin' && req.user.role !== 'coordonator') {
    return res.status(403).json({ error: 'Acces interzis. Acțiune permisă doar administratorilor sau coordonatorilor.' });
  }
  next();
}

// --- 5. Folosirea Rutelor ---
app.use('/api/auth', authRoutes(pool, mailTransporter));
app.use('/api/profile', profileRoutes(pool, verifyToken));
app.use('/api/events', eventRoutes(pool, mailTransporter, verifyToken, verifyManager));
app.use('/api/admin', adminRoutes(pool, axios, verifyToken, verifyAdmin, verifyManager));
app.use('/api/admin/ops', adminOpsRoutes(pool, verifyToken, verifyAdmin));
app.use('/api/notifications', notificationRoutes(pool, verifyToken));
app.use('/api/posts', postRoutes(pool, verifyToken, verifyManager));
app.use('/api/badges', badgeRoutes(pool, verifyToken));
app.use('/api/leaderboard', leaderboardRoutes(pool, verifyToken));
app.use('/api/verification', verificationRoutes(pool, verifyToken, verifyAdmin));
app.use('/api/config', configRoutes(pool));
app.use('/api/archive', archiveRoutes(pool, verifyToken, verifyAdmin, verifyManager));
app.use('/api/secret-santa', secretSantaRoutes(pool, verifyToken, verifyAdmin));
app.use('/api/polls', pollsRoutes(pool, verifyToken, verifyManager));
app.use('/api/merch', merchRoutes(pool, verifyToken, verifyAdmin));
app.use('/api/cosmetics', cosmeticsRoutes(pool, verifyToken, verifyAdmin));

// Ruta rădăcină
app.get('/', (req, res) => {
  res.send('Serverul O.S.A.C.E. rulează! (Refactorizat)');
});

// Redirecționare inteligentă către App Store / Google Play pentru scanarea codului QR cu camera nativă a telefonului
const handleQrScanRedirect = (req, res) => {
  const ua = req.headers['user-agent'] || '';
  const iosStoreUrl = process.env.IOS_UPDATE_URL || 'https://apps.apple.com/us/app/osace-voluntariat/id6774091102';
  const androidStoreUrl = process.env.ANDROID_UPDATE_URL || 'https://play.google.com/store/apps/details?id=ro.osace.app';

  const isIOS = /\b(iPhone|iPad|iPod)\b/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile/i.test(ua));
  const isAndroid = /Android/i.test(ua);

  if (isIOS) {
    return res.redirect(302, iosStoreUrl);
  }

  if (isAndroid) {
    return res.redirect(302, androidStoreUrl);
  }

  return res.status(200).send(`<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="apple-itunes-app" content="app-id=6774091102" />
  <title>Descarcă Aplicația OSACE</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0d1117; color: #ffffff; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; box-sizing: border-box; }
    .card { max-width: 400px; width: 100%; background: #161b22; border: 1px solid rgba(255,255,255,0.1); border-radius: 20px; padding: 32px 24px; text-align: center; }
    h1 { font-size: 22px; margin: 0 0 12px; }
    p { font-size: 14px; color: #94a3b8; line-height: 1.5; margin: 0 0 24px; }
    a.btn { display: block; padding: 14px 20px; border-radius: 12px; text-decoration: none; font-weight: 700; font-size: 15px; margin-bottom: 12px; background: #0284c7; color: #ffffff; }
    a.btn.secondary { background: #21262d; border: 1px solid rgba(255,255,255,0.15); }
  </style>
</head>
<body>
  <div class="card">
    <h1>OSACE Voluntariat</h1>
    <p>Pentru a confirma prezența la eveniment, descarcă aplicația oficială OSACE și scanează codul QR din aplicație.</p>
    <a class="btn" href="${iosStoreUrl}">Descarcă din App Store (iOS)</a>
    <a class="btn secondary" href="${androidStoreUrl}">Descarcă din Google Play (Android)</a>
  </div>
</body>
</html>`);
};

app.get('/scan', handleQrScanRedirect);
app.get('/api/scan', handleQrScanRedirect);

// --- Global Error Handler (Multer, CORS, JSON invalid etc.) ---
app.use((err, req, res, next) => {
  if (!err) return next();

  if (err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Fișierul încărcat depășește dimensiunea maximă permisă.' });
    }
    return res.status(400).json({ error: 'Eroare la procesarea fișierului încărcat.' });
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Format JSON invalid.' });
  }

  if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) {
    return res.status(err.statusCode).json({ error: err.message });
  }

  console.error('[Express] Eroare neinterceptată:', err);
  logSystemError(pool, {
    level: 'error',
    source: 'api',
    message: err.message || 'Eroare internă de server',
    error: err,
    req,
    statusCode: 500,
  });
  return res.status(500).json({ error: 'Eroare internă de server.' });
});

// --- 6. Migrații DB sigure înainte de pornirea serverului ---
async function runStartupMigrations() {
  try {
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_attempts INTEGER NOT NULL DEFAULT 0`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_last_sent_at TIMESTAMPTZ`);
    console.log('[DB] Columns last_seen_at, token_version, reset_attempts, reset_last_sent_at ensured on users table.');
  } catch (e) {
    console.warn('[DB] Could not ensure users columns:', e.message);
  }

  try {
    await pool.query(`ALTER TABLE user_badges ADD COLUMN IF NOT EXISTS period_label TEXT`);

    const legacyCheck = await pool.query(
      `SELECT 1 FROM badges WHERE key IN ('WEEKLY_CHAMPION', 'LEADERBOARD_TOP_1') LIMIT 1`
    );
    if (legacyCheck.rowCount > 0) {
      await pool.query(`DELETE FROM user_badges WHERE badge_id IN (SELECT id FROM badges WHERE key IN ('WEEKLY_CHAMPION', 'LEADERBOARD_TOP_1'))`);
      await pool.query(`DELETE FROM badges WHERE key IN ('WEEKLY_CHAMPION', 'LEADERBOARD_TOP_1')`);
    }

    await pool.query(`
      INSERT INTO badges (name, description, icon_name, key)
      VALUES
        ('Voluntarul Lunii', 'Ai obținut locul 1 în clasamentul unei luni.', 'trophy', 'VOLUNTEER_OF_THE_MONTH'),
        ('Voluntarul Anului', 'Ai obținut locul 1 în clasamentul unui an universitar.', 'ribbon', 'VOLUNTEER_OF_THE_YEAR'),
        ('Un An în OSACE', 'Ești membru O.S.A.C.E. de cel puțin un an.', 'ribbon-outline', '1_YEAR_MEMBER'),
        ('3 Ani în OSACE', 'Ești membru O.S.A.C.E. de cel puțin 3 ani. Legendă!', 'medal', '3_YEAR_MEMBER')
      ON CONFLICT (key) DO UPDATE SET
        name = EXCLUDED.name,
        description = EXCLUDED.description,
        icon_name = EXCLUDED.icon_name;
    `);
    console.log('[DB] Champion & anniversary badges + user_badges.period_label ensured.');
  } catch (e) {
    console.warn('[DB] Could not ensure champion/anniversary badges migration:', e.message);
  }

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_announcements (
        id VARCHAR(50) PRIMARY KEY,
        title VARCHAR(100) DEFAULT '',
        text TEXT NOT NULL DEFAULT '',
        is_active BOOLEAN NOT NULL DEFAULT false,
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
      );
      INSERT INTO app_announcements (id, title, text, is_active)
      VALUES 
        ('news_feed', 'Anunt', '', false),
        ('login', 'Bine ai venit', '', false)
      ON CONFLICT (id) DO NOTHING;
    `);
    console.log('[DB] Table app_announcements ensured.');
  } catch (e) {
    console.warn('[DB] Could not ensure app_announcements table:', e.message);
  }

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key VARCHAR(100) PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      INSERT INTO app_settings (key, value)
      VALUES ('president_name', 'Rădoi Constantin-Mihai')
      ON CONFLICT (key) DO NOTHING;
    `);
    console.log('[DB] Table app_settings ensured.');
  } catch (e) {
    console.warn('[DB] Could not ensure app_settings table:', e.message);
  }

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS secret_santa_editions (
        id SERIAL PRIMARY KEY,
        year INTEGER NOT NULL UNIQUE,
        title VARCHAR(120) NOT NULL DEFAULT 'Secret Santa O.S.A.C.E.',
        description TEXT NOT NULL DEFAULT '',
        budget_text VARCHAR(80) NOT NULL DEFAULT '',
        registration_deadline TIMESTAMPTZ,
        exchange_date TIMESTAMPTZ,
        is_visible BOOLEAN NOT NULL DEFAULT false,
        status VARCHAR(20) NOT NULL DEFAULT 'registration' CHECK (status IN ('registration', 'drawn', 'finished')),
        drawn_at TIMESTAMPTZ,
        drawn_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS secret_santa_participants (
        id SERIAL PRIMARY KEY,
        edition_id INTEGER NOT NULL REFERENCES secret_santa_editions(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        wishlist TEXT NOT NULL DEFAULT '',
        dislikes TEXT NOT NULL DEFAULT '',
        receiver_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        has_revealed BOOLEAN NOT NULL DEFAULT false,
        gift_ready BOOLEAN NOT NULL DEFAULT false,
        joined_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (edition_id, user_id),
        CHECK (receiver_id IS NULL OR receiver_id <> user_id)
      );

      CREATE INDEX IF NOT EXISTS idx_ss_participants_edition ON secret_santa_participants(edition_id);
    `);
    console.log('[DB] Secret Santa tables ensured.');
  } catch (e) {
    console.warn('[DB] Could not ensure Secret Santa tables:', e.message);
  }

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS polls (
        id SERIAL PRIMARY KEY,
        question VARCHAR(200) NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        allow_multiple BOOLEAN NOT NULL DEFAULT false,
        is_anonymous BOOLEAN NOT NULL DEFAULT true,
        allow_vote_change BOOLEAN NOT NULL DEFAULT false,
        show_results_before_vote BOOLEAN NOT NULL DEFAULT false,
        is_active BOOLEAN NOT NULL DEFAULT true,
        is_closed BOOLEAN NOT NULL DEFAULT false,
        closes_at TIMESTAMPTZ,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS poll_options (
        id SERIAL PRIMARY KEY,
        poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
        label VARCHAR(120) NOT NULL,
        position INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS poll_votes (
        id SERIAL PRIMARY KEY,
        poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
        option_id INTEGER NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (poll_id, user_id, option_id)
      );

      CREATE INDEX IF NOT EXISTS idx_poll_options_poll ON poll_options(poll_id);
      CREATE INDEX IF NOT EXISTS idx_poll_votes_poll ON poll_votes(poll_id);
      CREATE INDEX IF NOT EXISTS idx_poll_votes_user ON poll_votes(poll_id, user_id);
    `);
    console.log('[DB] Polls tables ensured.');
  } catch (e) {
    console.warn('[DB] Could not ensure Polls tables:', e.message);
  }

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS system_error_logs (
        id BIGSERIAL PRIMARY KEY,
        level VARCHAR(20) NOT NULL DEFAULT 'error',
        source VARCHAR(50) NOT NULL DEFAULT 'api',
        message TEXT NOT NULL,
        stack TEXT,
        method VARCHAR(10),
        path TEXT,
        status_code INTEGER,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        ip_address VARCHAR(64),
        user_agent TEXT,
        context JSONB DEFAULT '{}'::jsonb,
        is_resolved BOOLEAN NOT NULL DEFAULT false,
        resolved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        resolved_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_system_error_logs_created ON system_error_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_system_error_logs_resolved ON system_error_logs(is_resolved, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_system_error_logs_source ON system_error_logs(source, level);
    `);
    console.log('[DB] Table system_error_logs ensured.');
  } catch (e) {
    console.warn('[DB] Could not ensure system_error_logs table:', e.message);
  }

  try {
    await pool.query(`
      ALTER TABLE archive_folders ADD COLUMN IF NOT EXISTS access_mode VARCHAR(30) NOT NULL DEFAULT 'verified_members';
      DO $$
      BEGIN
        ALTER TABLE archive_folders
          ADD CONSTRAINT archive_folders_access_mode_check
          CHECK (access_mode IN ('verified_members', 'managers_only', 'restricted'));
      EXCEPTION
        WHEN duplicate_object THEN NULL;
      END $$;

      ALTER TABLE archive_documents ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE archive_documents ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
      ALTER TABLE archive_documents ADD COLUMN IF NOT EXISTS deleted_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE archive_documents ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
      ALTER TABLE archive_folders ADD COLUMN IF NOT EXISTS sort_order INTEGER;
      ALTER TABLE archive_folders ADD COLUMN IF NOT EXISTS status VARCHAR(30) DEFAULT NULL;
      DO $$
      BEGIN
        ALTER TABLE archive_folders
          ADD CONSTRAINT archive_folders_status_check
          CHECK (status IS NULL OR status IN ('done', 'in_progress', 'unfinished', 'dormant'));
      EXCEPTION
        WHEN duplicate_object THEN NULL;
      END $$;
    `);

    const migratedRes = await pool.query(
      `SELECT 1 FROM app_settings WHERE key = 'archive_access_mode_migrated_v1'`
    );
    if (migratedRes.rowCount === 0) {
      await pool.query(
        `UPDATE archive_folders
         SET access_mode = 'restricted'
         WHERE category = 'financial' AND access_mode = 'verified_members'`
      );
      await pool.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ('archive_access_mode_migrated_v1', 'true', NOW())
         ON CONFLICT (key) DO NOTHING`
      );
    }

    await pool.query(`
      UPDATE archive_folder_permissions SET permission = 'edit' WHERE permission = 'delete';

      DELETE FROM archive_folder_permissions a
      USING (
        SELECT id,
               ROW_NUMBER() OVER (
                 PARTITION BY user_id, folder_id
                 ORDER BY CASE permission
                   WHEN 'manage' THEN 4
                   WHEN 'edit' THEN 3
                   WHEN 'upload' THEN 2
                   WHEN 'view' THEN 1
                   ELSE 0
                 END DESC, id DESC
               ) AS rn
        FROM archive_folder_permissions
      ) d
      WHERE a.id = d.id AND d.rn > 1;

      ALTER TABLE archive_folder_permissions
        DROP CONSTRAINT IF EXISTS archive_folder_permissions_user_id_folder_id_permission_key;

      DO $$
      BEGIN
        ALTER TABLE archive_folder_permissions
          ADD CONSTRAINT archive_folder_permissions_user_folder_uniq UNIQUE (user_id, folder_id);
      EXCEPTION
        WHEN duplicate_object OR duplicate_table THEN NULL;
      END $$;
    `);
    console.log('[DB] Archive access_mode, document versioning/trash columns, and folder permissions hierarchy ensured.');
  } catch (e) {
    console.warn('[DB] Could not ensure Archive schema upgrades:', e.message);
  }

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS vps_activity_log (
        id BIGSERIAL PRIMARY KEY,
        category VARCHAR(30) NOT NULL DEFAULT 'system',
        action VARCHAR(80) NOT NULL,
        summary TEXT NOT NULL,
        method VARCHAR(10) NOT NULL,
        path TEXT NOT NULL,
        status_code INTEGER NOT NULL,
        duration_ms INTEGER,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        actor_label VARCHAR(180),
        ip_address VARCHAR(64),
        user_agent TEXT,
        details JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_vps_activity_created ON vps_activity_log(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_vps_activity_category ON vps_activity_log(category, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_vps_activity_user ON vps_activity_log(user_id, created_at DESC);
    `);
    console.log('[DB] Table vps_activity_log ensured.');
  } catch (e) {
    console.warn('[DB] Could not ensure vps_activity_log table:', e.message);
  }

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS archive_share_links (
        id SERIAL PRIMARY KEY,
        token VARCHAR(64) UNIQUE NOT NULL,
        document_id INTEGER REFERENCES archive_documents(id) ON DELETE CASCADE,
        folder_id INTEGER REFERENCES archive_folders(id) ON DELETE CASCADE,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        label VARCHAR(160),
        password_hash TEXT,
        expires_at TIMESTAMPTZ,
        max_downloads INTEGER,
        download_count INTEGER NOT NULL DEFAULT 0,
        allow_download BOOLEAN NOT NULL DEFAULT true,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_accessed_at TIMESTAMPTZ,
        CHECK ((document_id IS NOT NULL AND folder_id IS NULL) OR (document_id IS NULL AND folder_id IS NOT NULL))
      );
      CREATE INDEX IF NOT EXISTS idx_archive_share_links_token ON archive_share_links(token);
      CREATE INDEX IF NOT EXISTS idx_archive_share_links_doc ON archive_share_links(document_id);
      CREATE INDEX IF NOT EXISTS idx_archive_share_links_folder ON archive_share_links(folder_id);
    `);
    console.log('[DB] Table archive_share_links ensured.');
  } catch (e) {
    console.warn('[DB] Could not ensure archive_share_links table:', e.message);
  }

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS profile_backgrounds (
        key VARCHAR(64) PRIMARY KEY,
        name VARCHAR(120) NOT NULL,
        description TEXT,
        image_url TEXT NOT NULL,
        accent_color VARCHAR(16) DEFAULT '#2563EB',
        unlock_type VARCHAR(32) NOT NULL DEFAULT 'event_window',
        unlock_config JSONB DEFAULT '{}'::jsonb,
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS user_profile_backgrounds (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        background_key VARCHAR(64) NOT NULL REFERENCES profile_backgrounds(key) ON DELETE CASCADE,
        unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        source VARCHAR(64) DEFAULT 'event_backfill',
        PRIMARY KEY (user_id, background_key)
      );
      CREATE INDEX IF NOT EXISTS idx_user_profile_backgrounds_user ON user_profile_backgrounds(user_id);

      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS profile_background_key VARCHAR(64) REFERENCES profile_backgrounds(key) ON DELETE SET NULL;
    `);

    await pool.query(
      `INSERT INTO profile_backgrounds (key, name, description, image_url, accent_color, unlock_type, unlock_config, sort_order, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, true)
       ON CONFLICT (key) DO UPDATE SET
         name = EXCLUDED.name,
         description = EXCLUDED.description,
         image_url = EXCLUDED.image_url,
         accent_color = EXCLUDED.accent_color,
         unlock_type = EXCLUDED.unlock_type,
         unlock_config = EXCLUDED.unlock_config,
         sort_order = EXCLUDED.sort_order`,
      [
        'zts_2026',
        'ZTS 2026',
        'Deblocat prin participarea la activitățile Zilele Tehnicii Studențești (5–9 noiembrie 2026).',
        '/assets/backgrounds/zts_2026.jpg?v=2',
        '#2563EB',
        'event_window',
        JSON.stringify({
          title_contains: 'ZTS',
          from: '2026-11-05T00:00:00+02:00',
          to: '2026-11-09T23:59:59+02:00',
          one_time_only: true,
        }),
        10,
      ]
    );

    const ztsBackfillDone = await pool.query(
      `SELECT 1 FROM app_settings WHERE key = 'profile_bg_zts_2026_backfill_v1'`
    );
    if (ztsBackfillDone.rowCount === 0) {
      const granted = await pool.query(`
        INSERT INTO user_profile_backgrounds (user_id, background_key, unlocked_at, source)
        SELECT DISTINCT ea.user_id, 'zts_2026', NOW(), 'zts_2026_backfill'
        FROM event_attendance ea
        JOIN events e ON ea.event_id = e.id
        WHERE ea.confirmation_status = 'attended'
          AND e.title ILIKE '%ZTS%'
          AND e.start_time >= TIMESTAMPTZ '2026-11-05 00:00:00+02'
          AND e.start_time <  TIMESTAMPTZ '2026-11-10 00:00:00+02'
        ON CONFLICT (user_id, background_key) DO NOTHING
        RETURNING user_id
      `);
      await pool.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ('profile_bg_zts_2026_backfill_v1', 'true', NOW())
         ON CONFLICT (key) DO NOTHING`
      );
      console.log(`[DB] Profile backgrounds ensured & ZTS 2026 one-time backfill granted to ${granted.rowCount} user(s).`);
    } else {
      console.log('[DB] Profile backgrounds schema ensured (ZTS 2026 backfill already completed).');
    }
  } catch (e) {
    console.warn('[DB] Could not ensure profile_backgrounds schema/backfill:', e.message);
  }

  try {
    await pool.query(`
      ALTER TABLE events ADD COLUMN IF NOT EXISTS points_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.0;

      CREATE TABLE IF NOT EXISTS merch_items (
        id SERIAL PRIMARY KEY,
        title VARCHAR(140) NOT NULL,
        description TEXT,
        category VARCHAR(32) NOT NULL DEFAULT 'accessories',
        image_url TEXT,
        images JSONB NOT NULL DEFAULT '[]'::jsonb,
        size_guide_url TEXT,
        size_guide_text TEXT,
        points_cost INTEGER NOT NULL CHECK (points_cost >= 0),
        option_groups JSONB NOT NULL DEFAULT '[]'::jsonb,
        engraving_mode VARCHAR(16) NOT NULL DEFAULT 'none',
        engraving_label VARCHAR(80),
        engraving_placeholder VARCHAR(120),
        engraving_max_length INTEGER NOT NULL DEFAULT 20,
        engraving_charset VARCHAR(24) NOT NULL DEFAULT 'laser_safe',
        engraving_extra_points INTEGER NOT NULL DEFAULT 0,
        max_per_user_total INTEGER,
        max_per_user_per_academic_year INTEGER DEFAULT 1,
        max_pending_per_user INTEGER DEFAULT 1,
        min_total_hours NUMERIC(8,2) NOT NULL DEFAULT 0,
        required_badge_id INTEGER REFERENCES badges(id) ON DELETE SET NULL,
        allowed_roles JSONB,
        available_from TIMESTAMPTZ,
        available_until TIMESTAMPTZ,
        badge_tag VARCHAR(40),
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT true,
        is_archived BOOLEAN NOT NULL DEFAULT false,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS merch_batches (
        id SERIAL PRIMARY KEY,
        title VARCHAR(140) NOT NULL,
        notes TEXT,
        status VARCHAR(24) NOT NULL DEFAULT 'in_production',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS merch_orders (
        id SERIAL PRIMARY KEY,
        batch_id INTEGER REFERENCES merch_batches(id) ON DELETE SET NULL,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        item_id INTEGER REFERENCES merch_items(id) ON DELETE SET NULL,
        item_title_snapshot VARCHAR(140) NOT NULL,
        item_image_snapshot TEXT,
        points_spent INTEGER NOT NULL CHECK (points_spent >= 0),
        selected_options JSONB NOT NULL DEFAULT '[]'::jsonb,
        engraving_text VARCHAR(80),
        status VARCHAR(24) NOT NULL DEFAULT 'pending',
        admin_note TEXT,
        handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS merch_point_adjustments (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        points_delta INTEGER NOT NULL,
        reason VARCHAR(240) NOT NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_merch_orders_user ON merch_orders(user_id);
      CREATE INDEX IF NOT EXISTS idx_merch_orders_status ON merch_orders(status);
      CREATE INDEX IF NOT EXISTS idx_merch_orders_batch ON merch_orders(batch_id);
      CREATE INDEX IF NOT EXISTS idx_merch_orders_item ON merch_orders(item_id);
      CREATE INDEX IF NOT EXISTS idx_merch_adjustments_user ON merch_point_adjustments(user_id);

      ALTER TABLE merch_items
        ADD COLUMN IF NOT EXISTS max_per_user_per_academic_year INTEGER DEFAULT 1;

      INSERT INTO app_settings (key, value, updated_at)
      VALUES
        ('merch_shop_enabled', 'true', NOW()),
        ('merch_points_start_date', '2026-09-01', NOW()),
        ('merch_points_per_hour', '10', NOW()),
        ('merch_points_multiplier', '1.0', NOW())
      ON CONFLICT (key) DO NOTHING;
    `);

    const pixSeedDone = await pool.query(
      `SELECT 1 FROM app_settings WHERE key = 'merch_seed_pix_osace_v1'`
    );
    if (pixSeedDone.rowCount === 0) {
      const existingPix = await pool.query(
        `SELECT id FROM merch_items WHERE LOWER(title) = LOWER('Pix Gravat O.S.A.C.E.') LIMIT 1`
      );
      if (existingPix.rowCount === 0) {
        await pool.query(
          `INSERT INTO merch_items (
             title, description, category, image_url, images, points_cost,
             option_groups, engraving_mode, max_per_user_per_academic_year, max_pending_per_user,
             badge_tag, sort_order, is_active
           )
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8, $9, $10, $11, $12, true)`,
          [
            'Pix Gravat O.S.A.C.E.',
            'Pix metalic albastru mat cu finisaj soft-touch, gravat laser cu O.S.A.C.E. (culoare: Albastru).',
            'engraved',
            '/assets/merch/pix_osace.jpg',
            JSON.stringify(['/assets/merch/pix_osace.jpg']),
            100,
            JSON.stringify([]),
            'none',
            1,
            1,
            'Nou',
            10,
          ]
        );
      }
      await pool.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ('merch_seed_pix_osace_v1', 'true', NOW())
         ON CONFLICT (key) DO NOTHING`
      );
      console.log('[DB] Starter merch item (Pix Gravat O.S.A.C.E.) one-time seed ensured.');
    }

    const reviewPtsSeedDone = await pool.query(
      `SELECT 1 FROM app_settings WHERE key = 'merch_seed_store_review_points_v1'`
    );
    if (reviewPtsSeedDone.rowCount === 0) {
      const grantedReview = await pool.query(`
        INSERT INTO merch_point_adjustments (user_id, points_delta, reason)
        SELECT id, 200, 'Store Review Demo Points'
        FROM users
        WHERE id IN (57, 60)
        RETURNING user_id
      `);
      await pool.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ('merch_seed_store_review_points_v1', 'true', NOW())
         ON CONFLICT (key) DO NOTHING`
      );
      console.log(`[DB] Store review demo points (+200) granted to ${grantedReview.rowCount} account(s).`);
    }

    console.log('[DB] OSACE Points Shop schema & default settings ensured.');
  } catch (e) {
    console.warn('[DB] Could not ensure OSACE Points Shop schema:', e.message);
  }

  await ensureCosmeticsSchemaAndSeed(pool);

  // Asigură coloana hours_multiplier pe tabela events (multiplicator ore voluntariat)
  try {
    await pool.query(`
      ALTER TABLE events
        ADD COLUMN IF NOT EXISTS hours_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.0;
    `);
    console.log('[DB] events.hours_multiplier column ensured.');
  } catch (e) {
    console.warn('[DB] Could not ensure events.hours_multiplier column:', e.message);
  }
}

async function startServer() {
  await runStartupMigrations();
  app.locals.serverStartedAt = new Date().toISOString();

  process.on('unhandledRejection', (reason) => {
    const errObj = reason instanceof Error ? reason : new Error(String(reason));
    console.error('[Process] Unhandled Rejection:', errObj);
    logSystemError(pool, { level: 'critical', source: 'api', message: `[unhandledRejection] ${errObj.message}`, error: errObj });
  });

  const server = app.listen(port, () => {
    startCheckoutWorker(pool);
    startInstagramTokenWorker(pool);
    startBadgeWorker(pool);
    console.log(`Serverul a pornit la http://localhost:${port}`);
  });

  const shutdown = (signal) => {
    console.log(`[Server] Primit semnal ${signal}, se închide grațios...`);
    server.close(async () => {
      try {
        await pool.end();
      } catch (_) {}
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer();
