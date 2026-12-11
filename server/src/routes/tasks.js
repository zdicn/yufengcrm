'use strict';
const express = require('express');
const db = require('../db');
const captcha = require('../services/captcha');
const taskposts = require('../services/taskposts');
const ordersSvc = require('../services/orders');
const skillmatch = require('../services/skillmatch');
const { requireAuth, requireRole } = require('../auth');

const router = express.Router();
router.use(requireAuth);

// 抢单验证码（SVG）
router.get('/captcha', (req, res) => {
  const result = captcha.issue(req.user.id);
  if (result.error) return res.status(429).json({ error: result.error });
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(result.svg);
});

// 抢单大厅
router.get('/', (req, res) => {
  const tasks = taskposts.listOpen();
  if (req.user.role === 'worker') {
    const u = db.prepare('SELECT skills FROM users WHERE id = ?').get(req.user.id);
    for (const t of tasks) {
      const m = skillmatch.match(u && u.skills, t.item_code, t.category_code);
      t.match_count = m.match_count;
      t.match_skills = m.match_skills;
      t.required_skills = m.required_skills || [];
    }
    tasks.sort((a, b) => (b.match_count || 0) - (a.match_count || 0));
  }
  res.json({ tasks });
});

// 我的任务（设计师）
router.get('/mine', (req, res) => {
  const tasks = db.prepare(`
    SELECT t.*, o.order_no, o.status AS order_status, o.customer_price, o.due_at,
           c.name AS customer_name, s.name AS item_name
    FROM task_posts t JOIN orders o ON o.id = t.order_id
    LEFT JOIN customers c ON c.id = o.customer_id
    LEFT JOIN service_items s ON s.code = o.item_code
    WHERE t.claimed_by = ? AND t.status = 'claimed'
    ORDER BY t.id DESC`).all(req.user.id);
  res.json({ tasks });
});

// 任务详情（群内链接直达：先看需求再抢）
router.get('/:id', (req, res) => {
  const t = db.prepare(`SELECT t.*, o.order_no, o.item_code, o.qty, o.description, o.due_at, o.customer_price,
      c.industry AS customer_industry, s.name AS item_name
    FROM task_posts t JOIN orders o ON o.id = t.order_id
    LEFT JOIN customers c ON c.id = o.customer_id
    LEFT JOIN service_items s ON s.code = o.item_code
    WHERE t.id = ?`).get(Number(req.params.id));
  if (!t) return res.status(404).json({ error: '任务不存在' });
  res.json({ task: t, scope: ordersSvc.scopeOf(t.order_id).items });
});

// 抢单
router.post('/:id/claim', (req, res) => {
  const { captcha: code } = req.body || {};
  if (!code) return res.status(400).json({ error: '请输入验证码' });
  const verify = captcha.verify(req.user.id, code);
  if (!verify.ok) return res.status(400).json({ error: verify.error, code: 'captcha_failed' });
  const result = taskposts.claim(Number(req.params.id), req.user);
  if (result.error) return res.status(400).json(result);
  res.json(result);
});

// 管理员指定接单（代抢）
router.post('/:id/assign', requireRole('admin'), (req, res) => {
  const { user_id } = req.body || {};
  if (!user_id) return res.status(400).json({ error: '请选择承接方' });
  const result = taskposts.assign(Number(req.params.id), Number(user_id), req.user);
  if (result.error) return res.status(400).json(result);
  res.json(result);
});

module.exports = router;
