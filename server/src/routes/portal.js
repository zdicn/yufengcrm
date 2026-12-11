'use strict';
const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const auth = require('../auth');
const svc = require('../services/orders');
const wallet = require('../services/wallet');

const router = express.Router();
const TTL_DAYS = 30;

function nowIso() { return new Date().toISOString(); }

function customerAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: '请先登录' });
  const c = db.prepare(`SELECT c.* FROM customer_sessions s JOIN customers c ON c.id = s.customer_id
    WHERE s.token = ? AND s.expires_at > ?`).get(token, nowIso());
  if (!c || c.portal_enabled !== 1) return res.status(401).json({ error: '登录已过期，请重新登录' });
  req.customer = c;
  next();
}

function ordersOf(customerId) {
  const rows = db.prepare(`SELECT o.id, o.order_no, o.status, o.qty, o.customer_price, o.due_at, o.created_at,
      s.name AS item_name,
      (SELECT COALESCE(SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END), 0) FROM payments p WHERE p.order_id = o.id) AS paid
    FROM orders o LEFT JOIN service_items s ON s.code = o.item_code
    WHERE o.customer_id = ? ORDER BY o.id DESC`).all(customerId);
  return rows.map((o) => {
    const paid = Math.round((o.paid || 0) * 100) / 100;
    return {
      id: o.id, order_no: o.order_no, status: o.status, status_text: svc.statusText(o.status),
      item_name: o.item_name, qty: o.qty, customer_price: o.customer_price, paid,
      due: Math.round((o.customer_price - paid) * 100) / 100,
      due_at: o.due_at, created_at: o.created_at,
    };
  });
}

function summaryOf(orders) {
  const totalPaid = Math.round(orders.reduce((s, o) => s + o.paid, 0) * 100) / 100;
  const balance = Math.round(orders.filter((o) => !['closed', 'cancelled', 'refunded'].includes(o.status))
    .reduce((s, o) => s + Math.max(0, o.due), 0) * 100) / 100;
  const active = orders.filter((o) => !['closed', 'cancelled', 'refunded'].includes(o.status)).length;
  return { totalOrders: orders.length, totalPaid, balance, active };
}

function payload(c) {
  const orders = ordersOf(c.id);
  return {
    customer: { id: c.id, name: c.name, company: c.company, contact: c.contact, phone: c.phone, wechat: c.wechat, address: c.address, industry: c.industry },
    orders,
    summary: summaryOf(orders),
  };
}

router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: '请输入账号和密码' });
  const id = String(username).trim();
  const c = db.prepare('SELECT * FROM customers WHERE (portal_username = ? OR email = ? OR phone = ?) AND portal_enabled = 1').get(id, id, id);
  if (!c || !auth.verifyPassword(String(password), c.password_hash)) {
    return res.status(400).json({ error: '账号或密码不正确' });
  }
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO customer_sessions (token, customer_id, created_at, expires_at) VALUES (?,?,?,?)')
    .run(token, c.id, nowIso(), new Date(Date.now() + TTL_DAYS * 86400e3).toISOString());
  res.json({ token, customer: payload(c).customer });
});

router.post('/logout', customerAuth, (req, res) => {
  const header = req.headers.authorization || '';
  db.prepare('DELETE FROM customer_sessions WHERE token = ?').run(header.slice(7));
  res.json({ ok: true });
});

router.get('/wallet', customerAuth, (req, res) => {
  const w = wallet.get('customer', req.customer.id);
  res.json({ ...w, txns: wallet.txns('customer', req.customer.id, 50) });
});

router.post('/wallet/recharge', customerAuth, (req, res) => {
  const amount = Number((req.body && req.body.amount) || 0);
  if (!(amount > 0)) return res.status(400).json({ error: '充值金额必须大于 0' });
  const r = svc.createRechargeIntent(req.customer.id, amount, (req.body && req.body.currency) || 'CNY');
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.post('/wallet/pay', customerAuth, (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND customer_id = ?').get(Number((req.body && req.body.order_id)), req.customer.id);
  if (!order) return res.status(404).json({ error: '订单不存在' });
  let kind = null;
  let amount = 0;
  if (order.status === 'pending_confirm') {
    const ratio = Number(db.prepare("SELECT value FROM settings WHERE key = 'deposit_ratio'").get()?.value || 0.3);
    kind = 'deposit';
    amount = Math.round(order.customer_price * ratio * 100) / 100;
  } else if (order.status === 'scoping') {
    const paid = db.prepare(`SELECT COALESCE(SUM(CASE WHEN kind='refund' THEN -amount ELSE amount END),0) AS s FROM payments WHERE order_id = ?`).get(order.id).s;
    kind = 'balance';
    amount = Math.round((order.customer_price - paid) * 100) / 100;
  } else {
    return res.status(400).json({ error: '当前状态不能余额支付' });
  }
  if (!(amount > 0)) return res.status(400).json({ error: '没有待付金额' });
  const debit = wallet.debit('customer', req.customer.id, amount, 'order_pay', { order_id: order.id, note: '订单余额支付' });
  if (debit.error) return res.status(400).json(debit);
  const token = crypto.randomBytes(10).toString('hex');
  db.prepare(`INSERT INTO payment_intents (token, order_id, customer_id, kind, amount, currency, provider, created_at) VALUES (?,?,?,?,?, 'CNY', 'wallet', ?)`)
    .run(token, order.id, req.customer.id, kind, amount, nowIso());
  const r = svc.settlePaymentIntent(token);
  if (r.error) {
    wallet.credit('customer', req.customer.id, amount, 'order_pay_refund', { order_id: order.id, note: '支付失败退回' });
    return res.status(400).json(r);
  }
  res.json({ ok: true, amount, balance: wallet.get('customer', req.customer.id).balance });
});

router.post('/wallet/withdraw', customerAuth, (req, res) => {
  const amount = Number((req.body && req.body.amount) || 0);
  const note = (req.body && req.body.note) || '客户提现';
  const r = wallet.createWithdraw('customer', req.customer.id, amount, note);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.get('/me', customerAuth, (req, res) => {
  res.json(payload(req.customer));
});

router.put('/me/profile', customerAuth, (req, res) => {
  const c = req.customer;
  const { contact, phone, wechat, address, email } = req.body || {};
  const p = phone === undefined ? c.phone : String(phone || '').trim();
  if (p) {
    const dup = db.prepare('SELECT id FROM customers WHERE phone = ? AND id <> ?').get(p, c.id)
      || db.prepare('SELECT id FROM users WHERE phone = ?').get(p);
    if (dup) return res.status(400).json({ error: '该手机号已被其他账号绑定' });
  }
  db.prepare('UPDATE customers SET contact = ?, phone = ?, wechat = ?, address = ?, email = COALESCE(?, email) WHERE id = ?')
    .run(contact ?? c.contact, p, wechat ?? c.wechat, address ?? c.address, email || null, c.id);
  res.json({ ok: true });
});

router.post('/me/password', customerAuth, (req, res) => {
  const { old_password, new_password } = req.body || {};
  if (!new_password || String(new_password).length < 6) return res.status(400).json({ error: '新密码至少 6 位' });
  const c = db.prepare('SELECT password_hash FROM customers WHERE id = ?').get(req.customer.id);
  if (!c || !auth.verifyPassword(String(old_password || ''), c.password_hash)) {
    return res.status(400).json({ error: '原密码不正确' });
  }
  db.prepare('UPDATE customers SET password_hash = ? WHERE id = ?').run(auth.hashPassword(String(new_password)), req.customer.id);
  res.json({ ok: true });
});

module.exports = router;
