'use strict';
const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../auth');

const router = express.Router();
router.use(requireAuth);
router.use(requireRole('admin', 'cs'));

router.get('/', (req, res) => {
  const { status } = req.query;
  const rows = status
    ? db.prepare('SELECT * FROM inquiries WHERE status = ? ORDER BY id DESC LIMIT 500').all(status)
    : db.prepare('SELECT * FROM inquiries ORDER BY id DESC LIMIT 500').all();
  res.json({ inquiries: rows });
});

router.put('/:id', (req, res) => {
  const { status } = req.body || {};
  if (!['new', 'contacted', 'won', 'lost'].includes(status)) return res.status(400).json({ error: '状态不合法' });
  db.prepare('UPDATE inquiries SET status = ?, handler_id = ?, handled_at = ? WHERE id = ?')
    .run(status, req.user.id, new Date().toISOString(), Number(req.params.id));
  res.json({ ok: true });
});

module.exports = router;
