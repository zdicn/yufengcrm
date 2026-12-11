'use strict';
const nodemailer = require('nodemailer');
const db = require('../db');
const config = require('../config');

let transporter = null;
let cachedKey = '';

function setting(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row && row.value !== '' ? row.value : fallback;
}

function smtp() {
  return {
    host: setting('smtp_host', config.smtp.host),
    port: Number(setting('smtp_port', String(config.smtp.port)) || 465),
    secure: setting('smtp_secure', config.smtp.secure ? '1' : '0') === '1',
    user: setting('smtp_user', config.smtp.user),
    pass: setting('smtp_pass', config.smtp.pass),
    from: setting('smtp_from', config.smtp.from),
  };
}

function configured() {
  const s = smtp();
  return Boolean(s.host && s.user && s.pass);
}

async function sendCode(email, code, purpose = 'register') {
  const s = smtp();
  if (!configured()) {
    console.log(`[email] SMTP 未配置，${email} 验证码 ${code}（purpose=${purpose}）`);
    return { ok: true, configured: false };
  }
  const key = `${s.host}:${s.port}:${s.user}:${s.pass}`;
  if (!transporter || cachedKey !== key) {
    transporter = nodemailer.createTransport({
      host: s.host, port: s.port, secure: s.secure,
      auth: { user: s.user, pass: s.pass },
    });
    cachedKey = key;
  }
  await transporter.sendMail({
    from: s.from || s.user,
    to: email,
    subject: '御风设计 · 邮箱验证码',
    text: `您的验证码是 ${code}，5 分钟内有效。如非本人操作请忽略。`,
    html: `<p>您的验证码是 <b style="font-size:20px">${code}</b></p><p>5 分钟内有效。如非本人操作请忽略。</p>`,
  });
  return { ok: true, configured: true };
}

module.exports = { configured, sendCode, smtp };
