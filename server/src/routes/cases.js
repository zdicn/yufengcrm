'use strict';
const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../auth');

const router = express.Router();
router.use(requireAuth);
router.use(requireRole('admin', 'cs'));

router.get('/', (req, res) => {
  res.json({ cases: db.prepare('SELECT * FROM cases ORDER BY sort, id DESC').all() });
});

router.post('/', (req, res) => {
  const { title, category, industry, summary, tags, year, cover_color, image } = req.body || {};
  if (!title) return res.status(400).json({ error: '案例标题为必填' });
  const info = db.prepare(`INSERT INTO cases (title, category, industry, summary, tags, year, cover_color, image, featured, sort, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(String(title).trim(), category || null, industry || null, summary || null, tags || null, year || null,
      cover_color || '#4f46e5', image || null, 1, 0, new Date().toISOString());
  res.json({ id: Number(info.lastInsertRowid) });
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const exists = db.prepare('SELECT id FROM cases WHERE id = ?').get(id);
  if (!exists) return res.status(404).json({ error: '案例不存在' });
  const { title, category, industry, summary, tags, year, cover_color, image, featured, sort } = req.body || {};
  db.prepare(`UPDATE cases SET
      title = COALESCE(?, title), category = COALESCE(?, category), industry = COALESCE(?, industry),
      summary = COALESCE(?, summary), tags = COALESCE(?, tags), year = COALESCE(?, year),
      cover_color = COALESCE(?, cover_color), image = COALESCE(?, image),
      featured = COALESCE(?, featured), sort = COALESCE(?, sort)
    WHERE id = ?`)
    .run(title ?? null, category ?? null, industry ?? null, summary ?? null, tags ?? null, year ?? null,
      cover_color ?? null, image === undefined ? null : (image || null),
      featured === undefined ? null : (featured ? 1 : 0), sort ?? null, id);
  res.json({ ok: true });
});

router.delete('/:id', (req, res) => {
  db.prepare('DELETE FROM cases WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

module.exports = router;
