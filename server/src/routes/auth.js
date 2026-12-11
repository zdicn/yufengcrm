'use strict';
const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const config = require('../config');
const { hashPassword, verifyPassword, createSession, destroySession, requireAuth } = require('../auth');
const email = require('../services/email');

const router = express.Router();

function publicUser(u) {
  return { id: u.id, username: u.username, name: u.name, role: u.role, wecom_userid: u.wecom_userid, phone: u.phone, status: u.status, email: u.email };
}

function publicCustomer(c) {
  return { id: c.id, name: c.name, company: c.company, phone: c.phone, email: c.email };
}

function setting(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function smsEnabled() {
  return setting('sms_enabled', '0') === '1';
}

function customerSession(customerId) {
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO customer_sessions (token, customer_id, created_at, expires_at) VALUES (?,?,?,?)')
    .run(token, customerId, new Date().toISOString(), new Date(Date.now() + 30 * 86400e3).toISOString());
  return token;
}

// 密码登录：账号 / 邮箱 / 手机号
router.post('/login', (req, res) => {
  const raw = req.body || {};
  const identifier = String(raw.username || raw.identifier || '').trim();
  const password = String(raw.password || '');
  if (!identifier || !password) return res.status(400).json({ error: '请输入账号和密码' });
  const user = db.prepare('SELECT * FROM users WHERE username = ? OR email = ? OR phone = ?').get(identifier, identifier, identifier);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: '账号或密码错误' });
  }
  if (user.status !== 'active') return res.status(403).json({ error: '账号已停用' });
  res.json({ token: createSession(user.id), user: publicUser(user) });
});

// 自助注册：客户 / 设计师
router.post('/register', (req, res) => {
  const { role, username, password, email } = req.body || {};
  const uname = String(username || '').trim();
  const mail = String(email || '').trim().toLowerCase();
  const pwd = String(password || '');
  if (!['customer', 'worker'].includes(role)) return res.status(400).json({ error: '请选择注册身份' });
  if (uname.length < 2 || uname.length > 32) return res.status(400).json({ error: '用户名需 2-32 个字符' });
  if (pwd.length < 6) return res.status(400).json({ error: '密码至少 6 位' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return res.status(400).json({ error: '邮箱格式不正确' });
  const needVerify = setting('email_verify', '0') === '1';
  if (needVerify || (req.body && req.body.email_code)) {
    const row = db.prepare(`SELECT * FROM email_codes WHERE email = ? AND code = ? AND purpose = 'register' AND used = 0 AND expires_at > ?
      ORDER BY id DESC LIMIT 1`).get(mail, String((req.body && req.body.email_code) || ''), new Date().toISOString());
    if (!row) return res.status(400).json({ error: '邮箱验证码错误或已过期' });
    db.prepare('UPDATE email_codes SET used = 1 WHERE id = ?').run(row.id);
  }

  if (role === 'worker') {
    if (db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(uname, mail)) {
      return res.status(400).json({ error: '用户名或邮箱已被注册' });
    }
    const info = db.prepare(`INSERT INTO users (username, password_hash, name, role, email, status, created_at)
      VALUES (?,?,?,'worker',?,'active',?)`)
      .run(uname, hashPassword(pwd), uname, mail, new Date().toISOString());
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid));
    return res.json({ token: createSession(user.id), role: 'worker', user: publicUser(user) });
  }

  if (db.prepare('SELECT id FROM customers WHERE portal_username = ? OR email = ?').get(uname, mail)) {
    return res.status(400).json({ error: '用户名或邮箱已被注册' });
  }
  const info = db.prepare(`INSERT INTO customers (name, portal_username, password_hash, email, portal_enabled, status, created_at)
    VALUES (?,?,?,?,1,'active',?)`)
    .run(uname, uname, hashPassword(pwd), mail, new Date().toISOString());
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(info.lastInsertRowid));
  res.json({ token: customerSession(c.id), role: 'customer', customer: publicCustomer(c) });
});

// 短信验证码登录（需后台开启）
router.post('/sms/send', async (req, res) => {
  if (!smsEnabled()) return res.status(400).json({ error: '短信登录未开启' });
  const phone = String((req.body && req.body.phone) || '').trim();
  if (!/^1\d{10}$/.test(phone)) return res.status(400).json({ error: '手机号格式不正确' });
  const last = db.prepare('SELECT created_at FROM sms_codes WHERE phone = ? ORDER BY id DESC LIMIT 1').get(phone);
  if (last && Date.now() - new Date(last.created_at).getTime() < 60 * 1000) {
    return res.status(429).json({ error: '发送太频繁，请 1 分钟后再试' });
  }
  const code = String(Math.floor(100000 + Math.random() * 900000));
  db.prepare('INSERT INTO sms_codes (phone, code, role, purpose, expires_at, used, created_at) VALUES (?,?,?,?,?,0,?)')
    .run(phone, code, String((req.body && req.body.role) || 'any'), 'login', new Date(Date.now() + 5 * 60e3).toISOString(), new Date().toISOString());
  if (config.smsWebhook || setting('sms_webhook', '')) {
    const hook = setting('sms_webhook', '') || config.smsWebhook;
    try {
      await fetch(hook, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, code, purpose: 'login' }),
      });
    } catch { /* 通道失败不影响登记 */ }
  }
  console.log(`[sms] ${phone} 验证码 ${code}（5 分钟有效）`);
  res.json({ ok: true, message: '验证码已发送' });
});

router.post('/sms/login', (req, res) => {
  if (!smsEnabled()) return res.status(400).json({ error: '短信登录未开启' });
  const { phone, code, role } = req.body || {};
  if (!/^1\d{10}$/.test(String(phone || ''))) return res.status(400).json({ error: '手机号格式不正确' });
  const row = db.prepare(`SELECT * FROM sms_codes WHERE phone = ? AND code = ? AND used = 0 AND expires_at > ?
    ORDER BY id DESC LIMIT 1`).get(String(phone), String(code || ''), new Date().toISOString());
  if (!row) return res.status(400).json({ error: '验证码错误或已过期' });
  db.prepare('UPDATE sms_codes SET used = 1 WHERE id = ?').run(row.id);
  if (role === 'customer') {
    const c = db.prepare('SELECT * FROM customers WHERE phone = ? AND portal_enabled = 1').get(String(phone));
    if (!c) return res.status(400).json({ error: '该手机号未绑定客户账号' });
    return res.json({ token: customerSession(c.id), role: 'customer', customer: publicCustomer(c) });
  }
  const user = db.prepare('SELECT * FROM users WHERE phone = ? AND status = ?').get(String(phone), 'active');
  if (!user) return res.status(400).json({ error: '该手机号未绑定账号' });
  res.json({ token: createSession(user.id), role: user.role, user: publicUser(user) });
});

router.post('/email/send', async (req, res) => {
  const mail = String((req.body && req.body.email) || '').trim().toLowerCase();
  const purpose = (req.body && req.body.purpose) || 'register';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return res.status(400).json({ error: '邮箱格式不正确' });
  const last = db.prepare('SELECT created_at FROM email_codes WHERE email = ? ORDER BY id DESC LIMIT 1').get(mail);
  if (last && Date.now() - new Date(last.created_at).getTime() < 60 * 1000) {
    return res.status(429).json({ error: '发送太频繁，请 1 分钟后再试' });
  }
  const code = String(Math.floor(100000 + Math.random() * 900000));
  db.prepare('INSERT INTO email_codes (email, code, purpose, expires_at, used, created_at) VALUES (?,?,?,?,0,?)')
    .run(mail, code, purpose, new Date(Date.now() + 5 * 60e3).toISOString(), new Date().toISOString());
  try {
    const r = await email.sendCode(mail, code, purpose);
    if (!r.configured) {
      return res.json({ ok: true, configured: false, message: '邮件服务未配置（SMTP），验证码已写服务器日志；配置后自动生效' });
    }
  } catch (e) {
    return res.status(500).json({ error: '邮件发送失败：' + e.message });
  }
  res.json({ ok: true, configured: true, message: '验证码已发送' });
});

router.post('/password/reset-by-email', (req, res) => {
  const { email: mail, code, new_password, role } = req.body || {};
  const target = String(mail || '').trim().toLowerCase();
  if (!new_password || String(new_password).length < 6) return res.status(400).json({ error: '新密码至少 6 位' });
  const row = db.prepare(`SELECT * FROM email_codes WHERE email = ? AND code = ? AND purpose = 'reset' AND used = 0 AND expires_at > ?
    ORDER BY id DESC LIMIT 1`).get(target, String(code || ''), new Date().toISOString());
  if (!row) return res.status(400).json({ error: '验证码错误或已过期' });
  let updated = 0;
  if (role !== 'worker' && role !== 'staff') {
    const c = db.prepare('SELECT id FROM customers WHERE email = ?').get(target);
    if (c) {
      db.prepare('UPDATE customers SET password_hash = ? WHERE id = ?').run(hashPassword(String(new_password)), c.id);
      updated = 1;
    }
  }
  if (!updated) {
    const u = db.prepare('SELECT id FROM users WHERE email = ?').get(target);
    if (u) {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(String(new_password)), u.id);
      updated = 1;
    }
  }
  if (!updated) return res.status(404).json({ error: '该邮箱未绑定账号' });
  db.prepare('UPDATE email_codes SET used = 1 WHERE id = ?').run(row.id);
  res.json({ ok: true });
});

router.post('/logout', requireAuth, (req, res) => {
  const header = req.headers.authorization || '';
  destroySession(header.slice(7));
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
