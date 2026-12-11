'use strict';
const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../auth');

const router = express.Router();
router.use(requireAuth, requireRole('cs', 'admin'));

const TYPES = ['customer', 'worker'];

function getReview(type, id) {
  return db.prepare('SELECT * FROM cs_reviews WHERE target_type = ? AND target_id = ?').get(type, id) || null;
}

router.get('/:type/:id', (req, res) => {
  const { type } = req.params;
  if (!TYPES.includes(type)) return res.status(400).json({ error: 'type 只能是 customer 或 worker' });
  res.json({ review: getReview(type, Number(req.params.id)) });
});

router.put('/:type/:id', (req, res) => {
  const { type } = req.params;
  if (!TYPES.includes(type)) return res.status(400).json({ error: 'type 只能是 customer 或 worker' });
  const id = Number(req.params.id);
  const { rating, tags, note } = req.body || {};
  const tagText = Array.isArray(tags) ? tags.filter(Boolean).join(',') : (tags || '');
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO cs_reviews (target_type, target_id, rating, tags, note, created_by, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(target_type, target_id) DO UPDATE SET
      rating = excluded.rating, tags = excluded.tags, note = excluded.note,
      updated_at = excluded.updated_at, created_by = excluded.created_by`)
    .run(type, id, rating ? Number(rating) : null, tagText || null, note || null, req.user.id, now, now);
  res.json({ review: getReview(type, id) });
});

module.exports = router;
