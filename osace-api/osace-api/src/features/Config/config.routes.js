const express = require('express');
const router = express.Router();

module.exports = (pool) => {
  // GET /api/config/announcements
  // Returnează bannerele/anunțurile active pentru ecranul de Noutăți și ecranul de Login (acces public)
  router.get('/announcements', async (req, res) => {
    try {
      if (!pool) return res.json({});
      const result = await pool.query(
        'SELECT id, title, text, is_active, updated_at FROM app_announcements ORDER BY id ASC'
      );
      const announcements = {};
      result.rows.forEach((row) => {
        announcements[row.id] = {
          id: row.id,
          title: row.title || '',
          text: row.text || '',
          isActive: !!row.is_active,
          updatedAt: row.updated_at,
        };
      });
      return res.json(announcements);
    } catch (error) {
      console.error('Eroare la preluarea anunțurilor:', error);
      return res.status(500).json({ error: 'Eroare la preluarea anunțurilor.' });
    }
  });

  // GET /api/config/org-settings
  // Returnează setările organizației (ex: numele președintelui pentru documente PDF)
  router.get('/org-settings', async (req, res) => {
    const DEFAULT_PRESIDENT_NAME = 'Rădoi Constantin-Mihai';
    try {
      if (!pool) {
        return res.json({ president_name: DEFAULT_PRESIDENT_NAME, updated_at: null });
      }
      const result = await pool.query(
        "SELECT value, updated_at FROM app_settings WHERE key = 'president_name' LIMIT 1"
      );
      if (result.rows.length === 0 || !result.rows[0].value) {
        return res.json({ president_name: DEFAULT_PRESIDENT_NAME, updated_at: null });
      }
      return res.json({
        president_name: result.rows[0].value,
        updated_at: result.rows[0].updated_at,
      });
    } catch (error) {
      console.warn('Fallback la setările implicite de organizație:', error.message);
      return res.json({ president_name: DEFAULT_PRESIDENT_NAME, updated_at: null });
    }
  });

  // GET /api/config/features
  // Returnează feature flags dinamice (ex: Secret Santa & OSACE Points Shop activate din Admin)
  router.get('/features', async (req, res) => {
    try {
      if (!pool) {
        return res.json({ secret_santa_enabled: false, secret_santa: null, merch_shop_enabled: false });
      }
      const [ssRes, merchRes] = await Promise.all([
        pool.query(
          `SELECT id, year, title, description, budget_text, registration_deadline, exchange_date, is_visible, status
           FROM secret_santa_editions
           WHERE is_visible = true
           ORDER BY year DESC
           LIMIT 1`
        ),
        pool.query(
          `SELECT value FROM app_settings WHERE key = 'merch_shop_enabled' LIMIT 1`
        ),
      ]);

      const merchEnabled = merchRes.rows[0]?.value === 'true';
      const hasSecretSanta = ssRes.rowCount > 0;

      return res.json({
        secret_santa_enabled: hasSecretSanta,
        secret_santa: hasSecretSanta ? ssRes.rows[0] : null,
        merch_shop_enabled: merchEnabled,
      });
    } catch (error) {
      console.warn('Fallback feature flags:', error.message);
      return res.json({ secret_santa_enabled: false, secret_santa: null, merch_shop_enabled: false });
    }
  });

  // GET /api/config/version-check
  // Determină dacă versiunea curentă a aplicației mobile este învechită și necesită update obligatoriu sau recomandat
  router.get('/version-check', (req, res) => {
    try {
      const { platform, version } = req.query;

      if (!platform || !version) {
        return res.status(400).json({ error: 'Parametrii platform și version sunt obligatorii.' });
      }

      // Încărcăm configurațiile din mediu (cu fallback-uri sigure)
      const minIos = process.env.MIN_IOS_VERSION || '1.0.0';
      const latestIos = process.env.LATEST_IOS_VERSION || '1.0.0';
      const iosStoreUrl = process.env.IOS_UPDATE_URL || 'https://apps.apple.com/us/app/osace-voluntariat/id6774091102';

      const minAndroid = process.env.MIN_ANDROID_VERSION || '1.0.0';
      const latestAndroid = process.env.LATEST_ANDROID_VERSION || '1.0.0';
      const androidStoreUrl = process.env.ANDROID_UPDATE_URL || 'https://play.google.com/store/apps/details?id=ro.osace.app&hl=en';

      let minRequired = '1.0.0';
      let latestVersion = '1.0.0';
      let updateUrl = androidStoreUrl;

      // Identificăm platforma
      if (platform.toLowerCase() === 'ios') {
        minRequired = minIos;
        latestVersion = latestIos;
        updateUrl = iosStoreUrl;
      } else {
        // Implicit Android
        minRequired = minAndroid;
        latestVersion = latestAndroid;
        updateUrl = androidStoreUrl;
      }

      // Funcție ajutătoare pentru a converti string-ul de versiune în array de numere
      const parseVersion = (v) => v.split('.').map(x => parseInt(x, 10) || 0);

      // Compară versiunile semantice: returnează 1 (v1 > v2), -1 (v1 < v2), 0 (v1 == v2)
      const compareVersions = (v1, v2) => {
        const parts1 = parseVersion(v1);
        const parts2 = parseVersion(v2);
        const len = Math.max(parts1.length, parts2.length);
        for (let i = 0; i < len; i++) {
          const p1 = parts1[i] || 0;
          const p2 = parts2[i] || 0;
          if (p1 > p2) return 1;
          if (p1 < p2) return -1;
        }
        return 0;
      };

      // Verificăm dacă versiunea trimisă este mai mică decât cea minimă necesară
      const isOutdatedRequired = compareVersions(version, minRequired) < 0;

      // Verificăm dacă versiunea trimisă este mai mică decât cea mai nouă disponibilă
      const isOutdatedAvailable = compareVersions(version, latestVersion) < 0;

      return res.json({
        latestVersion,
        minRequiredVersion: minRequired,
        updateRequired: isOutdatedRequired,
        updateAvailable: isOutdatedAvailable,
        updateUrl
      });
    } catch (error) {
      console.error('Eroare la verificarea versiunii aplicației:', error);
      return res.status(500).json({ error: 'Eroare internă de server la verificarea versiunii.' });
    }
  });

  return router;
};
