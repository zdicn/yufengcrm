'use strict';
const express = require('express');
const db = require('../db');
const { requireAuth, requireRole, hashPassword, verifyUserPassword } = require('../auth');
const { isOnline } = require('../services/online');

const router = express.Router();
router.use(requireAuth);

function levelOf(score) {
  if (score >= 80) return { level: '首席设计师', level_type: 'danger' };
  if (score >= 30) return { level: '金牌设计师', level_type: 'warning' };
  if (score >= 10) return { level: '资深设计师', level_type: 'success' };
  return { level: '新锐设计师', level_type: 'info' };
}

function designerMetrics(id) {
  const won = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE worker_id = ? AND status IN ('aftercare','closed')`).get(id).c;
  const lost = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE worker_id = ? AND status IN ('cancelled','refunded')`).get(id).c;
  const demoReturned = db.prepare(`SELECT COUNT(DISTINCT e.order_id) AS c FROM order_events e JOIN orders o ON o.id = e.order_id
    WHERE o.worker_id = ? AND e.from_status = 'demo_review' AND e.to_status = 'demo'`).get(id).c;
  const replaced = db.prepare(`SELECT COUNT(DISTINCT e.order_id) AS c FROM order_events e
    JOIN claims cl ON cl.task_post_id IN (SELECT id FROM task_posts WHERE order_id = e.order_id) AND cl.won = 1 AND cl.user_id = ?
    WHERE e.from_status = 'demo_review' AND e.to_status = 'queued'`).get(id).c;
  const denom = won + lost + replaced + demoReturned;
  const score = won - lost - replaced - demoReturned * 0.5;
  return {
    won, lost, replaced, demo_returned: demoReturned,
    win_rate: denom ? Math.round((won / denom) * 1000) / 10 : 0,
    score: Math.round(score * 10) / 10,
    ...levelOf(score),
  };
}

router.get('/', requireRole('admin', 'cs'), (req, res) => {
  const { role, q, skill, page = 1, pageSize = 20 } = req.query;
  const cols = 'u.id, u.username, u.name, u.role, u.wecom_userid, u.phone, u.wechat, u.skills, u.joined_at, u.pay_info, u.salary, u.status, u.created_at, u.online_start, u.online_end, u.work_days, u.online_note, r.tags AS review_tags, r.rating AS review_rating';
  const join = "LEFT JOIN cs_reviews r ON r.target_type = 'worker' AND r.target_id = u.id";
  let where = ' WHERE 1=1';
  const params = [];
  if (role) { where += ' AND u.role = ?'; params.push(role); }
  if (skill) { where += ' AND u.skills LIKE ?'; params.push(`%${skill}%`); }
  if (q) { where += ' AND (u.name LIKE ? OR u.username LIKE ? OR u.phone LIKE ?)'; const like = `%${q}%`; params.push(like, like, like); }
  const total = db.prepare(`SELECT COUNT(*) AS c FROM users u ${where}`).get(...params).c;
  const p = Math.max(1, Number(page));
  const size = Math.min(100, Math.max(1, Number(pageSize)));
  const rows = db.prepare(`SELECT ${cols} FROM users u ${join} ${where} ORDER BY u.id DESC LIMIT ${size} OFFSET ${(p - 1) * size}`).all(...params);
  for (const u of rows) {
    if (req.user.role !== 'admin') delete u.salary;
    u.online_now = u.role === 'worker' ? isOnline(u) : false;
    if (u.role !== 'worker') continue;
    const m = designerMetrics(u.id);
    u.assigned_count = m.won + m.lost + m.replaced;
    u.done_count = m.won;
    Object.assign(u, m);
  }
  res.json({ users: rows, total, page: p, pageSize: size });
});

router.post('/', requireRole('admin'), (req, res) => {
  const { username, name, role, password, wecom_userid, phone, wechat, skills, joined_at, pay_info, salary } = req.body || {};
  if (!username || !name || !role) return res.status(400).json({ error: '账号、姓名、角色为必填' });
  if (!['admin', 'cs', 'worker', 'finance'].includes(role)) return res.status(400).json({ error: '角色不合法' });
  const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(String(username).trim());
  if (exists) return res.status(400).json({ error: '账号已存在' });
  const info = db.prepare(`INSERT INTO users (username, password_hash, name, role, wecom_userid, phone, wechat, skills, joined_at, pay_info, salary, status, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,'active',?)`)
    .run(String(username).trim(), password ? hashPassword(String(password)) : null, String(name).trim(), role,
      wecom_userid ? String(wecom_userid).trim() : null, phone || null, wechat || null, skills || null,
      joined_at || null, pay_info || null, Math.max(0, Number(salary) || 0), new Date().toISOString());
  res.json({ id: Number(info.lastInsertRowid) });
});

router.put('/:id', requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!user) return res.status(404).json({ error: '用户不存在' });
  const body = req.body || {};
  const sensitive = body.password || (body.status && body.status !== user.status) || (body.role && body.role !== user.role);
  if (sensitive && !verifyUserPassword(req.user.id, body.confirm_password)) {
    return res.status(400).json({ error: '二次确认失败：请输入正确的登录密码' });
  }
  const { name, role, wecom_userid, phone, wechat, skills, joined_at, pay_info, status, password, salary } = body;
  if (role && !['admin', 'cs', 'worker', 'finance'].includes(role)) return res.status(400).json({ error: '角色不合法' });
  db.prepare(`UPDATE users SET
      name = COALESCE(?, name),
      role = COALESCE(?, role),
      wecom_userid = COALESCE(?, wecom_userid),
      phone = COALESCE(?, phone),
      wechat = COALESCE(?, wechat),
      skills = COALESCE(?, skills),
      joined_at = COALESCE(?, joined_at),
      pay_info = COALESCE(?, pay_info),
      salary = COALESCE(?, salary),
      status = COALESCE(?, status),
      password_hash = COALESCE(?, password_hash)
    WHERE id = ?`)
    .run(name ?? null, role ?? null, wecom_userid === undefined ? null : (wecom_userid || null),
      phone ?? null, wechat ?? null, skills ?? null, joined_at ?? null, pay_info ?? null,
      salary === undefined ? null : Math.max(0, Number(salary) || 0),
      status ?? null, password ? hashPassword(String(password)) : null, id);
  res.json({ ok: true });
});

router.get('/:id/insight', requireRole('admin', 'cs'), (req, res) => {
  const id = Number(req.params.id);
  const user = db.prepare('SELECT id, name, role, skills FROM users WHERE id = ?').get(id);
  if (!user) return res.status(404).json({ error: '用户不存在' });
  if (user.role !== 'worker') return res.status(400).json({ error: '只有设计师可查看画像' });
  const m = designerMetrics(id);
  const closed = db.prepare(`SELECT COUNT(*) AS c, SUM(CASE WHEN due_at IS NULL OR closed_at <= due_at THEN 1 ELSE 0 END) AS ontime
    FROM orders WHERE worker_id = ? AND status IN ('aftercare','closed')`).get(id);
  const overdue = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE worker_id = ? AND status IN ('demo','scoping','producing') AND due_at < ?`).get(id, new Date().toISOString()).c;
  const disputes = db.prepare(`SELECT COUNT(*) AS c FROM disputes d JOIN orders o ON o.id = d.order_id WHERE o.worker_id = ?`).get(id).c;

  const problems = [];
  for (const o of db.prepare(`SELECT id, order_no, status, created_at FROM orders WHERE worker_id = ? AND status IN ('cancelled','refunded')`).all(id)) {
    const ev = db.prepare(`SELECT note FROM order_events WHERE order_id = ? AND to_status = ? ORDER BY id DESC LIMIT 1`).get(o.id, o.status);
    problems.push({ type: '退单', order_no: o.order_no, note: (ev && ev.note) || '取消/退款', at: o.created_at });
  }
  for (const e of db.prepare(`SELECT e.order_id, e.created_at, o.order_no FROM order_events e JOIN orders o ON o.id = e.order_id
      WHERE o.worker_id = ? AND e.from_status = 'demo_review' AND e.to_status = 'demo'`).all(id)) {
    problems.push({ type: 'DEMO退回', order_no: e.order_no, note: '客户退回重做', at: e.created_at });
  }
  for (const e of db.prepare(`SELECT e.order_id, e.created_at, o.order_no FROM order_events e
      JOIN orders o ON o.id = e.order_id
      JOIN claims cl ON cl.task_post_id IN (SELECT id FROM task_posts WHERE order_id = e.order_id) AND cl.won = 1 AND cl.user_id = ?
      WHERE e.from_status = 'demo_review' AND e.to_status = 'queued'`).all(id)) {
    problems.push({ type: '换人', order_no: e.order_no, note: '客户要求换人重派', at: e.created_at });
  }
  for (const o of db.prepare(`SELECT order_no, due_at FROM orders WHERE worker_id = ? AND status IN ('demo','scoping','producing') AND due_at < ?`).all(id, new Date().toISOString())) {
    problems.push({ type: '超时', order_no: o.order_no, note: `交期 ${String(o.due_at).slice(0, 16).replace('T', ' ')} 已过`, at: o.due_at });
  }
  problems.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const quality = m.demo_returned;
  const attitude = m.replaced + overdue;
  let advice = '表现正常，保持';
  if (quality || attitude) {
    if (quality > attitude) advice = '偏技术/质量：重点看 DEMO 通过率、版式与需求理解';
    else if (attitude > quality) advice = '偏配合/态度：重点看响应速度、交期与客户沟通';
    else advice = '质量与配合都有问题，建议先谈话再定改进计划';
  }
  res.json({
    user, metrics: m, overdue, disputes,
    onTimeRate: closed.c ? Math.round((closed.ontime / closed.c) * 1000) / 10 : 0,
    qualityScore: quality, attitudeScore: attitude, advice, problems: problems.slice(0, 20),
  });
});

router.post('/:id/reset-password', requireRole('admin'), (req, res) => {
  if (!verifyUserPassword(req.user.id, req.body && req.body.confirm_password)) {
    return res.status(400).json({ error: '二次确认失败：请输入正确的登录密码' });
  }
  const { password } = req.body || {};
  if (!password) return res.status(400).json({ error: '请输入新密码' });
  const info = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(String(password)), Number(req.params.id));
  if (!info.changes) return res.status(404).json({ error: '用户不存在' });
  res.json({ ok: true });
});

module.exports = router;
