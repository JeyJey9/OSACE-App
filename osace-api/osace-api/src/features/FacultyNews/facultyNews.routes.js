// src/features/FacultyNews/facultyNews.routes.js
const express = require('express');
const router = express.Router();
const {
  listFacultyNews,
  getFacultyNewsById,
  syncFacultyNews,
} = require('./facultyNews.service');

module.exports = (pool, verifyToken, verifyManager) => {
  // GET /api/faculty-news
  router.get('/', verifyToken, async (req, res) => {
    try {
      const { limit, offset, category, q } = req.query || {};
      const data = await listFacultyNews(pool, { limit, offset, category, q });
      return res.json(data);
    } catch (err) {
      console.error('[FacultyNewsRoute] Error in GET /:', err);
      return res.status(500).json({ error: 'Eroare la preluarea noutăților facultății.' });
    }
  });

  // POST /api/faculty-news/sync (Admin & Coordonator)
  router.post('/sync', [verifyToken, verifyManager], async (req, res) => {
    try {
      const result = await syncFacultyNews(pool, { sendNotifications: true });
      const msg = result.added > 0
        ? `Sincronizare completă: ${result.added} ${result.added === 1 ? 'anunț nou adăugat' : 'anunțuri noi adăugate'}.`
        : 'Totul este deja actualizat (niciun anunț nou).';
      return res.json({ message: msg, ...result });
    } catch (err) {
      console.error('[FacultyNewsRoute] Error in POST /sync:', err);
      return res.status(500).json({ error: err.message || 'Eroare la sincronizarea cu ace.ucv.ro/media.' });
    }
  });

  // GET /api/faculty-news/:id
  router.get('/:id', verifyToken, async (req, res) => {
    try {
      const parsedId = parseInt(req.params.id, 10);
      if (Number.isNaN(parsedId) || parsedId <= 0) {
        return res.status(400).json({ error: 'ID anunț invalid.' });
      }
      const item = await getFacultyNewsById(pool, parsedId);
      if (!item) {
        return res.status(404).json({ error: 'Anunțul nu a fost găsit.' });
      }
      return res.json({ item });
    } catch (err) {
      console.error(`[FacultyNewsRoute] Error in GET /${req.params.id}:`, err);
      return res.status(500).json({ error: 'Eroare la preluarea anunțului.' });
    }
  });

  return router;
};
