'use strict';
const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const config = require('../config');
const { requireAuth, requireRole, hashPassword } = require('../auth');

const router = express.Router();
router.use(requireAuth, requireRole('admin', 'cs'));

function tierOf(orderCount, spent) {
  if (spent >= 300000) return { tier: '钻石客户', tier_type: 'danger' };
  if (spent >= 150000) return { tier: '铂金客户', tier_type: 'primary' };
  if (spent >= 50000) return { tier: '黄金客户', tier_type: 'warning' };
  if (spent >= 10000) return { tier: '银卡客户', tier_type: 'success' };
  return { tier: '普通客户', tier_type: 'info' };
}

router.get('/', (req, res) => {
  const { q, status, owner_id, industry, page = 1, pageSize = 20 } = req.query;
  const canSee = ['cs', 'admin'].includes(req.user.role);
  let sql = `SELECT c.*, u.name AS owner_name,
    (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS order_count,
    (SELECT COALESCE(SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END), 0)
       FROM payments p JOIN orders o2 ON o2.id = p.order_id WHERE o2.customer_id = c.id) AS total_spent
    ${canSee ? ', r.tags AS review_tags, r.rating AS review_rating, r.note AS review_note' : ''}
    FROM customers c LEFT JOIN users u ON u.id = c.owner_id
    ${canSee ? "LEFT JOIN cs_reviews r ON r.target_type = 'customer' AND r.target_id = c.id" : ''}
    WHERE 1=1`;
  const params = [];
  if (q) {
    sql += ' AND (c.name LIKE ? OR c.company LIKE ? OR c.contact LIKE ? OR c.phone LIKE ?)';
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (status) { sql += ' AND c.status = ?'; params.push(status); }
  if (owner_id) { sql += ' AND c.owner_id = ?'; params.push(Number(owner_id)); }
  if (industry) { sql += ' AND c.industry = ?'; params.push(industry); }
  const total = db.prepare(`SELECT COUNT(*) AS c FROM (${sql}) t`).get(...params).c;
  const p = Math.max(1, Number(page));
  const size = Math.min(100, Math.max(1, Number(pageSize)));
  const rows = db.prepare(`${sql} ORDER BY total_spent DESC, c.id DESC LIMIT ${size} OFFSET ${(p - 1) * size}`)
    .all(...params)
    .map((c) => ({ ...c, ...tierOf(c.order_count, c.total_spent || 0) }));
  res.json({ customers: rows, total, page: p, pageSize: size });
});

router.post('/', requireRole('admin', 'cs'), (req, res) => {
  const { name, company, contact, phone, wechat, address, tags, industry, wecom_external_userid, source, remark, owner_id,
    budget_range, company_size, website, decision_maker, contact_time, preferences, pain_points } = req.body || {};
  if (!name) return res.status(400).json({ error: '客户名称为必填' });
  const info = db.prepare(`INSERT INTO customers (name, company, contact, phone, wechat, address, tags, industry, wecom_external_userid, source, remark, owner_id,
      budget_range, company_size, website, decision_maker, contact_time, preferences, pain_points, status, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'active', ?)`)
    .run(name, company || null, contact || null, phone || null, wechat || null, address || null, tags || null,
      industry || null, wecom_external_userid || null, source || null, remark || null, owner_id || null,
      budget_range || null, company_size || null, website || null, decision_maker || null, contact_time || null,
      preferences || null, pain_points || null, new Date().toISOString());
  res.json({ id: Number(info.lastInsertRowid) });
});

router.get('/:id', (req, res) => {
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(req.params.id));
  if (!c) return res.status(404).json({ error: '客户不存在' });
  const orderCount = db.prepare('SELECT COUNT(*) AS c FROM orders WHERE customer_id = ?').get(c.id).c;
  const total = db.prepare(`SELECT COALESCE(SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END), 0) AS s
    FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.customer_id = ?`).get(c.id).s;
  const review = db.prepare("SELECT * FROM cs_reviews WHERE target_type = 'customer' AND target_id = ?").get(c.id) || null;
  res.json({
    customer: { ...c, ...tierOf(orderCount, total) },
    stats: { order_count: orderCount, total_spent: Math.round(total * 100) / 100 },
    review,
  });
});

router.put('/:id', requireRole('admin', 'cs'), (req, res) => {
  const id = Number(req.params.id);
  const exists = db.prepare('SELECT id FROM customers WHERE id = ?').get(id);
  if (!exists) return res.status(404).json({ error: '客户不存在' });
  const { name, company, contact, phone, wechat, address, tags, industry, wecom_external_userid, source, remark, owner_id, status,
    budget_range, company_size, website, decision_maker, contact_time, preferences, pain_points } = req.body || {};
  db.prepare(`UPDATE customers SET
      name = COALESCE(?, name), company = COALESCE(?, company), contact = COALESCE(?, contact),
      phone = COALESCE(?, phone), wechat = COALESCE(?, wechat), address = COALESCE(?, address), tags = COALESCE(?, tags),
      industry = COALESCE(?, industry),
      wecom_external_userid = COALESCE(?, wecom_external_userid),
      source = COALESCE(?, source), remark = COALESCE(?, remark),
      owner_id = COALESCE(?, owner_id), status = COALESCE(?, status),
      budget_range = COALESCE(?, budget_range), company_size = COALESCE(?, company_size),
      website = COALESCE(?, website), decision_maker = COALESCE(?, decision_maker),
      contact_time = COALESCE(?, contact_time), preferences = COALESCE(?, preferences), pain_points = COALESCE(?, pain_points)
    WHERE id = ?`)
    .run(name ?? null, company ?? null, contact ?? null, phone ?? null, wechat ?? null, address ?? null, tags ?? null,
      industry ?? null, wecom_external_userid === undefined ? null : (wecom_external_userid || null),
      source ?? null, remark ?? null, owner_id ?? null, status ?? null,
      budget_range ?? null, company_size ?? null, website ?? null, decision_maker ?? null,
      contact_time ?? null, preferences ?? null, pain_points ?? null, id);
  res.json({ ok: true });
});

router.post('/:id/portal-account', (req, res) => {
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(req.params.id));
  if (!c) return res.status(404).json({ error: '客户不存在' });
  const username = String((req.body && req.body.username) || c.phone || '').trim();
  const password = String((req.body && req.body.password) || '');
  if (!username) return res.status(400).json({ error: '请填写登录账号（可用手机号）' });
  if (password.length < 6) return res.status(400).json({ error: '密码至少 6 位' });
  const dup = db.prepare('SELECT id FROM customers WHERE portal_username = ? AND id <> ?').get(username, c.id);
  if (dup) return res.status(400).json({ error: '该账号已被其他客户使用' });
  db.prepare('UPDATE customers SET portal_username = ?, password_hash = ?, portal_enabled = 1 WHERE id = ?')
    .run(username, hashPassword(password), c.id);
  res.json({ ok: true, username });
});

router.post('/:id/portal-reset', (req, res) => {
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(req.params.id));
  if (!c) return res.status(404).json({ error: '客户不存在' });
  const password = String((req.body && req.body.password) || '');
  if (password.length < 6) return res.status(400).json({ error: '密码至少 6 位' });
  db.prepare('UPDATE customers SET password_hash = ? WHERE id = ?').run(hashPassword(password), c.id);
  res.json({ ok: true });
});

router.post('/:id/portal-disable', (req, res) => {
  db.prepare('UPDATE customers SET portal_enabled = 0 WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

module.exports = router;
