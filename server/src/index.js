'use strict';
const path = require('path');
const fs = require('fs');
const express = require('express');

const config = require('./config');
const db = require('./db');
const { seedIfEmpty } = require('./seed');
const notify = require('./services/notify');
const ordersSvc = require('./services/orders');
const summary = require('./services/summary');
const kb = require('./services/kb');

const app = express();
app.use(express.json({ limit: '12mb' }));

// ---------- API 路由 ----------
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/customers', require('./routes/customers'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/tasks', require('./routes/tasks'));
app.use('/api/kb', require('./routes/kb'));
app.use('/api/tools', require('./routes/tools'));
app.use('/api/public', require('./routes/public'));
app.use('/api/cases', require('./routes/cases'));
app.use('/api/inquiries', require('./routes/inquiries'));
app.use('/api/files', require('./routes/files'));
app.use('/api/stats', require('./routes/stats'));
app.use('/api/wecom', require('./routes/wecom'));
app.use('/api/settings', require('./routes/settings'));
app.use('/api/me', require('./routes/me'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/portal', require('./routes/portal'));
app.use('/api/payments', require('./routes/payments'));
app.use('/api/wallet', require('./routes/wallet'));
app.use('/api/skills', require('./routes/skills'));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, time: new Date().toISOString(), wecomConfigured: config.wecomConfigured });
});

// 品牌信息（无需登录，供前端标题/登录页使用）
app.get('/api/meta', (req, res) => {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'sms_enabled'").get();
  res.json({ brandName: config.brandName, companyName: config.companyName, smsEnabled: row ? row.value === '1' : false });
});

// ---------- 服务落地页（服务端直出，SEO） ----------
const seo = require('./services/seo-pages');
function isSiteHost(req) {
  const host = String(req.headers.host || '').split(':')[0];
  return config.siteHosts.includes(host);
}
app.get(['/services', '/services/'], (req, res, next) => {
  if (!isSiteHost(req)) return next();
  res.type('html').send(seo.renderIndex());
});
app.get('/services/:slug', (req, res, next) => {
  if (!isSiteHost(req)) return next();
  const html = seo.renderService(req.params.slug);
  if (!html) return res.status(404).type('html').send('<h1>服务不存在</h1><p><a href="/services">返回服务列表</a></p>');
  res.type('html').send(html);
});

// ---------- 前端静态资源 ----------
const siteHtmlPath = path.join(config.webDist, 'site.html');
const portalHtmlPath = path.join(config.webDist, 'portal.html');
if (fs.existsSync(config.webDist)) {
  app.use(express.static(config.webDist, { index: false }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    if (/\.(js|css|webp|jpg|jpeg|png|svg|woff2?)$/.test(req.path)) return res.status(404).end();
    const host = String(req.headers.host || '').split(':')[0];
    const wantsSite = config.siteHosts.includes(host) && fs.existsSync(siteHtmlPath);
    if (wantsSite && fs.existsSync(portalHtmlPath) && (req.path === '/portal' || req.path.startsWith('/portal/'))) {
      return res.sendFile(portalHtmlPath);
    }
    res.sendFile(wantsSite ? siteHtmlPath : path.join(config.webDist, 'index.html'));
  });
} else {
  app.get('*', (req, res) => {
    res.status(200).send('<h3>前端尚未构建</h3><p>请在项目根目录执行：<code>pnpm run build</code>（或 pnpm run setup 一步完成）</p>');
  });
}

// ---------- 启动 ----------
seedIfEmpty();
kb.ensureSynonyms();
kb.ensureChunks();
notify.startQueueWorker();
require('./services/morning').start();
// 小修期满自动关单（每 10 分钟）
setInterval(() => {
  try {
    const n = ordersSvc.scanAftercare();
    if (n) console.log(`[aftercare] 小修期满关单 ${n} 单`);
  } catch (e) { console.error('[aftercare]', e.message); }
}, 10 * 60_000);

// 每日 18:00 汇总推送（北京时间）
setInterval(() => {
  try { summary.maybeSendScheduled(); } catch (e) { console.error('[summary]', e.message); }
}, 60_000);

// 清理过期会话（每 6 小时）
setInterval(() => {
  try {
    const { changes } = db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
    if (changes) console.log(`[session] 已清理过期会话 ${changes} 条`);
  } catch (e) { console.error('[session]', e.message); }
}, 6 * 3600_000);

app.listen(config.port, () => {
  console.log(`[crm] 企业微信 CRM 订单管理系统已启动: http://localhost:${config.port}`);
  console.log(`[crm] 企微凭证: ${config.wecomConfigured ? '已配置' : '未配置（编辑 .env）'}`);
  if (!fs.existsSync(config.webDist)) console.log('[crm] 提示: 前端未构建，执行 pnpm run build 后刷新页面');
});
