// src/features/Partners/partners.routes.js
const express = require('express');
const path = require('path');
const router = express.Router();
const {
  uploadPartnerLogo,
  validateImageMagicBytes,
  safeUnlink,
  UPLOAD_DIRECTORY,
} = require('../../config/multer');
const { logAction } = require('../../utils/auditLog');
const {
  VALID_CATEGORIES,
  VALID_LOGO_BGS,
  normalizeWebsiteUrl,
  listPartners,
  createPartner,
  updatePartner,
  deletePartner,
} = require('./partners.service');

function unlinkPartnerLogo(logoUrl) {
  if (typeof logoUrl === 'string' && logoUrl.startsWith('/uploads/partners/')) {
    const fileName = path.basename(logoUrl);
    safeUnlink(path.join(UPLOAD_DIRECTORY, 'partners', fileName));
  }
}

module.exports = (pool, verifyToken, verifyAdmin) => {
  // GET /api/partners
  router.get('/', verifyToken, async (req, res) => {
    try {
      const items = await listPartners(pool);
      return res.json({ items });
    } catch (err) {
      console.error('[PartnersRoute] Error in GET /:', err);
      return res.status(500).json({ error: 'Eroare la încărcarea partenerilor și sponsorilor.' });
    }
  });

  // POST /api/partners (Admin only)
  router.post(
    '/',
    [verifyToken, verifyAdmin, uploadPartnerLogo.single('logo')],
    async (req, res) => {
      if (!req.file) {
        return res.status(400).json({ error: 'Selectează un logo pentru partener/sponsor.' });
      }

      if (!validateImageMagicBytes(req.file.path)) {
        return res.status(400).json({ error: 'Fișierul încărcat nu este o imagine validă.' });
      }

      const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (rawName.length < 2 || rawName.length > 120) {
        safeUnlink(req.file.path);
        return res.status(400).json({ error: 'Numele trebuie să aibă între 2 și 120 de caractere.' });
      }

      const urlCheck = normalizeWebsiteUrl(req.body?.website_url);
      if (urlCheck.error) {
        safeUnlink(req.file.path);
        return res.status(400).json({ error: urlCheck.error });
      }

      const rawCategory = typeof req.body?.category === 'string' ? req.body.category.trim().toLowerCase() : 'sponsor';
      const category = VALID_CATEGORIES.includes(rawCategory) ? rawCategory : 'sponsor';

      const rawLogoBg = typeof req.body?.logo_bg === 'string' ? req.body.logo_bg.trim().toLowerCase() : 'light';
      const logoBg = VALID_LOGO_BGS.includes(rawLogoBg) ? rawLogoBg : 'light';

      let sortOrder = null;
      if (req.body?.sort_order !== undefined && req.body?.sort_order !== null && String(req.body.sort_order).trim() !== '') {
        const parsedOrder = parseInt(req.body.sort_order, 10);
        if (Number.isNaN(parsedOrder) || parsedOrder < 0 || parsedOrder > 99999) {
          safeUnlink(req.file.path);
          return res.status(400).json({ error: 'Ordinea de afișare trebuie să fie un număr întreg pozitiv.' });
        }
        sortOrder = parsedOrder;
      }

      const logoUrl = `/uploads/partners/${req.file.filename}`;

      try {
        const item = await createPartner(pool, {
          name: rawName,
          logoUrl,
          websiteUrl: urlCheck.value,
          category,
          logoBg,
          sortOrder,
          createdBy: req.user.userId,
        });

        await logAction(pool, req.user.userId, 'PARTNER_CREATE', 'partner', item.id, {
          name: item.name,
          category: item.category,
        });

        return res.status(201).json({ item });
      } catch (err) {
        safeUnlink(req.file.path);
        console.error('[PartnersRoute] Error in POST /:', err);
        return res.status(500).json({ error: 'Eroare server la salvarea partenerului.' });
      }
    }
  );

  // PUT /api/partners/:id (Admin only)
  router.put(
    '/:id',
    [verifyToken, verifyAdmin, uploadPartnerLogo.single('logo')],
    async (req, res) => {
      const parsedId = parseInt(req.params.id, 10);
      if (Number.isNaN(parsedId) || parsedId <= 0) {
        if (req.file) safeUnlink(req.file.path);
        return res.status(400).json({ error: 'ID partener invalid.' });
      }

      if (req.file && !validateImageMagicBytes(req.file.path)) {
        return res.status(400).json({ error: 'Fișierul încărcat nu este o imagine validă.' });
      }

      const updateData = {};

      if (req.body?.name !== undefined) {
        const rawName = typeof req.body.name === 'string' ? req.body.name.trim() : '';
        if (rawName.length < 2 || rawName.length > 120) {
          if (req.file) safeUnlink(req.file.path);
          return res.status(400).json({ error: 'Numele trebuie să aibă între 2 și 120 de caractere.' });
        }
        updateData.name = rawName;
      }

      if (req.body?.website_url !== undefined) {
        const urlCheck = normalizeWebsiteUrl(req.body.website_url);
        if (urlCheck.error) {
          if (req.file) safeUnlink(req.file.path);
          return res.status(400).json({ error: urlCheck.error });
        }
        updateData.hasWebsiteUrl = true;
        updateData.websiteUrl = urlCheck.value;
      }

      if (req.body?.category !== undefined) {
        const rawCategory = String(req.body.category).trim().toLowerCase();
        if (!VALID_CATEGORIES.includes(rawCategory)) {
          if (req.file) safeUnlink(req.file.path);
          return res.status(400).json({ error: 'Categorie invalidă.' });
        }
        updateData.category = rawCategory;
      }

      if (req.body?.logo_bg !== undefined) {
        const rawLogoBg = String(req.body.logo_bg).trim().toLowerCase();
        if (!VALID_LOGO_BGS.includes(rawLogoBg)) {
          if (req.file) safeUnlink(req.file.path);
          return res.status(400).json({ error: 'Tipul de fundal pentru logo este invalid.' });
        }
        updateData.logoBg = rawLogoBg;
      }

      if (req.body?.sort_order !== undefined && String(req.body.sort_order).trim() !== '') {
        const parsedOrder = parseInt(req.body.sort_order, 10);
        if (Number.isNaN(parsedOrder) || parsedOrder < 0 || parsedOrder > 99999) {
          if (req.file) safeUnlink(req.file.path);
          return res.status(400).json({ error: 'Ordinea de afișare trebuie să fie un număr întreg pozitiv.' });
        }
        updateData.sortOrder = parsedOrder;
      }

      if (req.file) {
        updateData.logoUrl = `/uploads/partners/${req.file.filename}`;
      }

      try {
        const result = await updatePartner(pool, parsedId, updateData);
        if (!result) {
          if (req.file) safeUnlink(req.file.path);
          return res.status(404).json({ error: 'Partenerul nu a fost găsit.' });
        }

        if (result.previousLogoUrl) {
          unlinkPartnerLogo(result.previousLogoUrl);
        }

        await logAction(pool, req.user.userId, 'PARTNER_UPDATE', 'partner', result.item.id, {
          name: result.item.name,
          category: result.item.category,
        });

        return res.json({ item: result.item });
      } catch (err) {
        if (req.file) safeUnlink(req.file.path);
        console.error(`[PartnersRoute] Error in PUT /${parsedId}:`, err);
        return res.status(500).json({ error: 'Eroare server la actualizarea partenerului.' });
      }
    }
  );

  // DELETE /api/partners/:id (Admin only)
  router.delete('/:id', [verifyToken, verifyAdmin], async (req, res) => {
    const parsedId = parseInt(req.params.id, 10);
    if (Number.isNaN(parsedId) || parsedId <= 0) {
      return res.status(400).json({ error: 'ID partener invalid.' });
    }

    try {
      const deleted = await deletePartner(pool, parsedId);
      if (!deleted) {
        return res.status(404).json({ error: 'Partenerul nu a fost găsit.' });
      }

      unlinkPartnerLogo(deleted.logo_url);

      await logAction(pool, req.user.userId, 'PARTNER_DELETE', 'partner', deleted.id, {
        name: deleted.name,
      });

      return res.json({ success: true });
    } catch (err) {
      console.error(`[PartnersRoute] Error in DELETE /${parsedId}:`, err);
      return res.status(500).json({ error: 'Eroare server la ștergerea partenerului.' });
    }
  });

  return router;
};
