'use strict';
const express = require('express');
const db = require('../db');
const auth = require('../auth');
const wallet = require('../services/wallet');

const router = express.Router();
router.use(auth.requireAuth);

function meRow(id) {
  return db.prepare(`SELECT id, username, name, role, wecom_userid, phone, wechat, skills, joined_at, pay_info, email,
      online_start, online_end, work_days, online_note, status, created_at
    FROM users WHERE id = ?`).get(id);
}

router.get('/', (req, res) => {
  const user = meRow(req.user.id);
  if (!user) return res.status(404).json({ error: '用户不存在' });
  let stats = null;
  if (user.role === 'worker') {
    const active = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE worker_id = ? AND status IN ('demo','scoping','producing')`).get(user.id).c;
    const pendingDemo = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE worker_id = ? AND status = 'demo'`).get(user.id).c;
    const overdueActive = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE worker_id = ? AND status IN ('demo','scoping','producing') AND due_at < ?`).get(user.id, new Date().toISOString()).c;
    const won = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE worker_id = ? AND status IN ('aftercare','closed')`).get(user.id).c;
    const lost = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE worker_id = ? AND status IN ('cancelled','refunded')`).get(user.id).c;
    const demoReturned = db.prepare(`SELECT COUNT(DISTINCT e.order_id) AS c FROM order_events e JOIN orders o ON o.id = e.order_id
      WHERE o.worker_id = ? AND e.from_status = 'demo_review' AND e.to_status = 'demo'`).get(user.id).c;
    const replaced = db.prepare(`SELECT COUNT(DISTINCT e.order_id) AS c FROM order_events e
      JOIN claims cl ON cl.task_post_id IN (SELECT id FROM task_posts WHERE order_id = e.order_id) AND cl.won = 1 AND cl.user_id = ?
      WHERE e.from_status = 'demo_review' AND e.to_status = 'queued'`).get(user.id).c;
    const denom = won + lost + replaced + demoReturned;
    const income = db.prepare(`SELECT COALESCE(SUM(dispatch_price),0) AS s FROM orders WHERE worker_id = ? AND status IN ('aftercare','closed')`).get(user.id).s;
    const recent = db.prepare(`SELECT o.id, o.order_no, o.status, o.dispatch_price, o.due_at FROM orders o WHERE o.worker_id = ? ORDER BY o.id DESC LIMIT 5`).all(user.id);
    const score = won - lost - replaced - demoReturned * 0.5;
    const level = score >= 80 ? '首席设计师' : score >= 30 ? '金牌设计师' : score >= 10 ? '资深设计师' : '新锐设计师';
    stats = {
      active, pendingDemo, overdueActive, done: won, lost, replaced, demoReturned,
      winRate: denom ? Math.round((won / denom) * 1000) / 10 : 0,
      score: Math.round(score * 10) / 10, level, income, recent,
    };
  } else if (user.role === 'cs') {
    const total = db.prepare('SELECT COUNT(*) AS c FROM orders WHERE cs_id = ?').get(user.id).c;
    const month = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE cs_id = ? AND created_at >= ?`).get(user.id, new Date(Date.now() - 30 * 86400e3).toISOString()).c;
    stats = { total, month };
  } else {
    stats = { total: db.prepare('SELECT COUNT(*) AS c FROM orders').get().c };
  }
  res.json({ user, stats });
});

router.put('/', (req, res) => {
  const { phone, wechat, pay_info, name, email, skills, online_start, online_end, work_days, online_note } = req.body || {};
  const p = phone === undefined ? req.user.phone : String(phone || '').trim();
  if (p) {
    const dup = db.prepare('SELECT id FROM users WHERE phone = ? AND id <> ?').get(p, req.user.id)
      || db.prepare('SELECT id FROM customers WHERE phone = ?').get(p);
    if (dup) return res.status(400).json({ error: '该手机号已被其他账号绑定' });
  }
  const skillText = Array.isArray(skills)
    ? skills.map((s) => String(s).trim()).filter(Boolean).join(',')
    : (skills === undefined ? null : String(skills || ''));
  const days = Array.isArray(work_days) ? work_days.join(',') : (work_days === undefined ? null : String(work_days || ''));
  db.prepare(`UPDATE users SET phone = ?, wechat = ?, pay_info = ?, email = COALESCE(?, email), name = COALESCE(?, name),
      skills = COALESCE(?, skills), online_start = COALESCE(?, online_start), online_end = COALESCE(?, online_end),
      work_days = COALESCE(?, work_days), online_note = COALESCE(?, online_note)
    WHERE id = ?`)
    .run(p, wechat ?? null, pay_info ?? null, email || null, name || null, skillText,
      online_start || null, online_end || null, days, online_note || null, req.user.id);
  res.json({ user: meRow(req.user.id) });
});

router.get('/wallet', (req, res) => {
  const w = wallet.get('user', req.user.id);
  res.json({ ...w, txns: wallet.txns('user', req.user.id, 50) });
});

router.post('/withdraw', (req, res) => {
  const amount = Number((req.body && req.body.amount) || 0);
  const note = (req.body && req.body.note) || '设计师提现';
  const r = wallet.createWithdraw('user', req.user.id, amount, note);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.post('/password', (req, res) => {
  const { old_password, new_password } = req.body || {};
  if (!new_password || String(new_password).length < 6) return res.status(400).json({ error: '新密码至少 6 位' });
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!row || !auth.verifyPassword(old_password || '', row.password_hash)) return res.status(400).json({ error: '原密码不正确' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(auth.hashPassword(String(new_password)), req.user.id);
  res.json({ ok: true });
});

module.exports = router;
