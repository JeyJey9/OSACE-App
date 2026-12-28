// src/db/startupMigrations.js
// Migrații idempotente de schemă cu versionare în app_settings (db_schema_version).
// Crește CURRENT_SCHEMA_VERSION cu +1 de fiecare dată când adaugi o migrare nouă.

const { ensureCosmeticsSchemaAndSeed } = require('../features/Cosmetics/cosmetics.service');

const CURRENT_SCHEMA_VERSION = 18;

async function runStartupMigrations(pool) {
  // 1. Ne asigurăm că există tabela app_settings și citim versiunea curentă a schemei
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

    const verRes = await pool.query(
      `SELECT value FROM app_settings WHERE key = 'db_schema_version'`
    );
    const appliedVersion = verRes.rowCount > 0 ? parseInt(verRes.rows[0].value, 10) : 0;
    if (!Number.isNaN(appliedVersion) && appliedVersion >= CURRENT_SCHEMA_VERSION) {
      console.log(`[DB] Schema is up-to-date (v${appliedVersion}) — skipping startup migrations.`);
      return;
    }
    console.log(`[DB] Running startup migrations (v${appliedVersion || 0} -> v${CURRENT_SCHEMA_VERSION})...`);
  } catch (e) {
    console.warn('[DB] Could not check db_schema_version, continuing migrations:', e.message);
  }

  let hadFailure = false;

  const runStep = async (label, fn) => {
    try {
      await fn();
    } catch (e) {
      hadFailure = true;
      console.warn(`[DB] Migration step "${label}" warning:`, e.message);
    }
  };

  await runStep('users_columns', async () => {
    await pool.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_attempts INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_last_sent_at TIMESTAMPTZ;
    `);
  });

  await runStep('champion_anniversary_badges', async () => {
    await pool.query(`ALTER TABLE user_badges ADD COLUMN IF NOT EXISTS period_label TEXT`);

    const legacyCheck = await pool.query(
      `SELECT 1 FROM badges WHERE key IN ('WEEKLY_CHAMPION', 'LEADERBOARD_TOP_1') LIMIT 1`
    );
    if (legacyCheck.rowCount > 0) {
      await pool.query(
        `DELETE FROM user_badges WHERE badge_id IN (SELECT id FROM badges WHERE key IN ('WEEKLY_CHAMPION', 'LEADERBOARD_TOP_1'))`
      );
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
  });

  await runStep('app_announcements', async () => {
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
  });

  await runStep('secret_santa', async () => {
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
  });

  await runStep('polls', async () => {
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
  });

  await runStep('system_error_logs', async () => {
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
  });

  await runStep('archive_schema_upgrades', async () => {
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
  });

  await runStep('archive_dropzones', async () => {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS archive_dropzones (
        id               SERIAL PRIMARY KEY,
        token            VARCHAR(64) UNIQUE NOT NULL,
        folder_id        INTEGER NOT NULL REFERENCES archive_folders(id) ON DELETE CASCADE,
        created_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
        title            VARCHAR(160) NOT NULL,
        description      TEXT,
        password_hash    TEXT,
        expires_at       TIMESTAMPTZ,
        max_files        INTEGER,
        max_file_size_mb INTEGER NOT NULL DEFAULT 150,
        require_name     BOOLEAN NOT NULL DEFAULT TRUE,
        uploads_count    INTEGER NOT NULL DEFAULT 0,
        total_bytes      BIGINT NOT NULL DEFAULT 0,
        is_active        BOOLEAN NOT NULL DEFAULT TRUE,
        last_upload_at   TIMESTAMPTZ,
        created_at       TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_archive_dropzones_token ON archive_dropzones(token);
      CREATE INDEX IF NOT EXISTS idx_archive_dropzones_folder ON archive_dropzones(folder_id);
    `);
  });

  await runStep('vps_activity_log', async () => {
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
  });

  await runStep('archive_share_links', async () => {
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
  });

  await runStep('profile_backgrounds', async () => {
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
      await pool.query(`
        INSERT INTO user_profile_backgrounds (user_id, background_key, unlocked_at, source)
        SELECT DISTINCT ea.user_id, 'zts_2026', NOW(), 'zts_2026_backfill'
        FROM event_attendance ea
        JOIN events e ON ea.event_id = e.id
        WHERE ea.confirmation_status = 'attended'
          AND e.title ILIKE '%ZTS%'
          AND e.start_time >= TIMESTAMPTZ '2026-11-05 00:00:00+02'
          AND e.start_time <  TIMESTAMPTZ '2026-11-10 00:00:00+02'
        ON CONFLICT (user_id, background_key) DO NOTHING
      `);
      await pool.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ('profile_bg_zts_2026_backfill_v1', 'true', NOW())
         ON CONFLICT (key) DO NOTHING`
      );
    }
  });

  await runStep('points_shop_merch', async () => {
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
    }

    const reviewPtsSeedDone = await pool.query(
      `SELECT 1 FROM app_settings WHERE key = 'merch_seed_store_review_points_v1'`
    );
    if (reviewPtsSeedDone.rowCount === 0) {
      await pool.query(`
        INSERT INTO merch_point_adjustments (user_id, points_delta, reason)
        SELECT id, 200, 'Store Review Demo Points'
        FROM users
        WHERE id IN (57, 60)
      `);
      await pool.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ('merch_seed_store_review_points_v1', 'true', NOW())
         ON CONFLICT (key) DO NOTHING`
      );
    }
  });

  await runStep('cosmetics_schema', async () => {
    await ensureCosmeticsSchemaAndSeed(pool);
  });

  await runStep('events_hours_multiplier', async () => {
    await pool.query(`
      ALTER TABLE events
        ADD COLUMN IF NOT EXISTS hours_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.0;
    `);
  });

  await runStep('faculty_news', async () => {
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
  });

  await runStep('archive_documents_captured_at', async () => {
    await pool.query(`
      ALTER TABLE archive_documents
        ADD COLUMN IF NOT EXISTS captured_at TIMESTAMPTZ;
      CREATE INDEX IF NOT EXISTS idx_archive_documents_folder_captured
        ON archive_documents (folder_id, captured_at ASC NULLS LAST, id ASC);
    `);
  });

  await runStep('partners', async () => {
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
  });

  await runStep('users_tutorial_completed', async () => {
    await pool.query(`
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS has_completed_tutorial BOOLEAN NOT NULL DEFAULT false;
    `);
  });

  await runStep('user_badges_toast_seen', async () => {
    await pool.query(`
      ALTER TABLE user_badges
        ADD COLUMN IF NOT EXISTS toast_seen_at TIMESTAMPTZ;
      CREATE INDEX IF NOT EXISTS idx_user_badges_unseen
        ON user_badges (user_id, earned_at ASC)
        WHERE toast_seen_at IS NULL;
    `);

    const backfillCheck = await pool.query(
      `SELECT 1 FROM app_settings WHERE key = 'user_badges_toast_seen_backfill_v1'`
    );
    if (backfillCheck.rowCount === 0) {
      await pool.query(`
        UPDATE user_badges
        SET toast_seen_at = COALESCE(earned_at, NOW())
        WHERE toast_seen_at IS NULL;
      `);
      await pool.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ('user_badges_toast_seen_backfill_v1', 'true', NOW())
         ON CONFLICT (key) DO NOTHING`
      );
    }
  });

  await runStep('secret_easter_egg_badges_v2', async () => {
    await pool.query(`
      INSERT INTO badges (name, description, icon_name, key, rule_type)
      VALUES
        ('Membru VIP', 'Ai găsit accesul din culise. Nu spune nimănui. 🤫', 'diamond', 'SECRET_WALLET_VIP', 'easter_egg'),
        ('Răbdare de Fier', 'Ai stat destul să privești și universul te-a răsplătit. 👀', 'eye', 'SECRET_DVD_CORNER', 'easter_egg')
      ON CONFLICT (key) DO UPDATE SET
        name = EXCLUDED.name,
        description = EXCLUDED.description,
        icon_name = EXCLUDED.icon_name,
        rule_type = EXCLUDED.rule_type;
    `);
  });

  if (!hadFailure) {
    try {
      await pool.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ('db_schema_version', $1, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [String(CURRENT_SCHEMA_VERSION)]
      );
      console.log(`[DB] Startup migrations completed — schema version set to v${CURRENT_SCHEMA_VERSION}.`);
    } catch (e) {
      console.warn('[DB] Could not persist db_schema_version:', e.message);
    }
  } else {
    console.warn('[DB] Startup migrations finished with warnings; db_schema_version was not bumped.');
  }
}

module.exports = {
  CURRENT_SCHEMA_VERSION,
  runStartupMigrations,
};
