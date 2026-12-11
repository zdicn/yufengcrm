'use strict';
const express = require('express');
const crypto = require('crypto');
const kb = require('../services/kb');
const db = require('../db');
const config = require('../config');
const { requireAuth, requireRole } = require('../auth');

const router = express.Router();

function aiTokenOk(req) {
  const token = String(req.headers['x-ai-token'] || '');
  if (!config.aiToolToken || token.length !== config.aiToolToken.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(config.aiToolToken));
}

router.use((req, res, next) => {
  // AI 工具令牌只放行 /ai/* 接口，其余仍走登录态
  if (aiTokenOk(req) && req.path.startsWith('/ai/')) {
    req.aiTool = true;
    return next();
  }
  requireAuth(req, res, () => {
    if (!['admin', 'cs'].includes(req.user.role)) {
      return res.status(403).json({ error: '客服辅助仅对客服与管理员开放' });
    }
    next();
  });
});

router.get('/categories', (req, res) => {
  res.json({ categories: kb.CATEGORIES });
});

// ================= AI 精准操作接口（令牌或管理员） =================
function logAi(action, target, before, after, note) {
  db.prepare(`INSERT INTO ai_change_logs (actor, action, target, before_json, after_json, note, created_at)
    VALUES (?,?,?,?,?,?,?)`).run(
    'ai-tool', action, target,
    before == null ? null : JSON.stringify(before),
    after == null ? null : JSON.stringify(after),
    note || null, new Date().toISOString()
  );
}

// 1) 搜索资料：先搜再改，禁止猜 ID
router.get('/ai/search', (req, res) => {
  const q = String(req.query.q || '').trim();
  const like = `%${q}%`;
  const rows = q
    ? db.prepare(`SELECT id, category, title, intent, stage, tags, priority, public, updated_at,
        substr(content, 1, 500) AS snippet FROM kb_items
        WHERE title LIKE ? OR content LIKE ? OR tags LIKE ? ORDER BY id DESC LIMIT 50`).all(like, like, like)
    : db.prepare('SELECT id, category, title, intent, stage, tags, priority, public, updated_at, substr(content,1,200) AS snippet FROM kb_items ORDER BY id DESC LIMIT 30').all();
  res.json({ items: rows, count: rows.length });
});

// 2) 读取单条完整内容
router.get('/ai/item/:id', (req, res) => {
  const item = db.prepare('SELECT * FROM kb_items WHERE id = ?').get(Number(req.params.id));
  if (!item) return res.status(404).json({ error: '资料不存在' });
  res.json({ item });
});

// 3) 服务项价格列表
router.get('/ai/prices', (req, res) => {
  const rows = db.prepare('SELECT code, name, category_code, base_price, default_margin, demo_required FROM service_items ORDER BY id').all();
  res.json({ prices: rows });
});

// 4) 新增 / 修改资料（修改必须给完整 title+content）
router.post('/ai/kb', (req, res) => {
  const b = req.body || {};
  const actor = { id: 0, name: 'AI 工具' };
  if (b.id) {
    const before = db.prepare('SELECT * FROM kb_items WHERE id = ?').get(Number(b.id));
    if (!before) return res.status(404).json({ error: '资料不存在' });
    const r = kb.updateItem(Number(b.id), {
      category: b.category || before.category,
      title: b.title || before.title,
      content: b.content || before.content,
      tags: b.tags === undefined ? before.tags : b.tags,
      intent: b.intent === undefined ? before.intent : b.intent,
      stage: b.stage === undefined ? before.stage : b.stage,
      asks: b.asks === undefined ? before.asks : b.asks,
      priority: b.priority === undefined ? before.priority : b.priority,
      public: b.public === undefined ? Boolean(before.public) : Boolean(b.public),
    });
    if (r.error) return res.status(400).json(r);
    logAi('update_kb', `kb_items#${before.id}`, before, r.item, b.note);
    return res.json({ item: r.item });
  }
  if (!b.title || !b.content) return res.status(400).json({ error: '新增资料必须提供 title 和 content' });
  const r = kb.createItem({
    category: b.category, title: b.title, content: b.content, tags: b.tags,
    source: 'ai', intent: b.intent, stage: b.stage, asks: b.asks,
    priority: b.priority, public: b.public,
  }, actor);
  if (r.error) return res.status(400).json(r);
  logAi('create_kb', `kb_items#${r.item.id}`, null, r.item, b.note);
  res.json({ item: r.item });
});

// 5) 修改服务项价格
router.post('/ai/price', (req, res) => {
  const { code, base_price, default_margin, note } = req.body || {};
  const item = db.prepare('SELECT * FROM service_items WHERE code = ?').get(String(code || ''));
  if (!item) return res.status(404).json({ error: '服务项不存在' });
  const price = Number(base_price);
  if (!Number.isFinite(price) || price < 0) return res.status(400).json({ error: 'base_price 必须是非负数字' });
  const margin = default_margin === undefined ? item.default_margin : Number(default_margin);
  if (!Number.isFinite(margin) || margin < 0) return res.status(400).json({ error: 'default_margin 必须是非负数字' });
  db.prepare('UPDATE service_items SET base_price = ?, default_margin = ? WHERE code = ?').run(Math.round(price * 100) / 100, Math.round(margin * 100) / 100, item.code);
  const { setSetting } = require('../services/dispatch');
  setSetting('prices_updated_at', new Date().toISOString());
  const after = db.prepare('SELECT * FROM service_items WHERE code = ?').get(item.code);
  logAi('update_price', `service_items:${item.code}`, item, after, note);
  res.json({ price: after });
});

// 6) 最近修改记录
router.get('/ai/logs', (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const rows = db.prepare('SELECT * FROM ai_change_logs ORDER BY id DESC LIMIT ?').all(limit);
  res.json({ logs: rows });
});

// 检索（带上下文：可选 stage 由订单状态推导）
router.get('/search', (req, res) => {
  const { q = '', category, order_id } = req.query;
  const stage = order_id ? kb.stageOfOrder(Number(order_id)) : undefined;
  const { chunks, terms, intents } = kb.retrieve(q, { stage, limit: 8 });
  const items = category ? chunks.filter((c) => c.category === category) : chunks;
  res.json({ items, terms, intents, categories: kb.CATEGORIES });
});

// 问答：支持客户/订单上下文，返回三段式促单答案
router.post('/ask', async (req, res) => {
  const { question, customer_id, order_id } = req.body || {};
  const r = await kb.ask(question, req.user, { customer_id, order_id });
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

// 答案反馈（有用/没用）
router.post('/feedback', (req, res) => {
  const { log_id, helpful } = req.body || {};
  if (!log_id) return res.status(400).json({ error: '缺少 log_id' });
  res.json(kb.feedback(log_id, Boolean(helpful)));
});

// 运营统计（管理员）：命中率、高频问题、未命中问题
router.get('/stats', requireRole('admin'), (req, res) => {
  res.json(kb.stats(Number(req.query.days) || 30));
});

// 完整度检查（管理员）：行业资料/价格/话术/规格/常见问题覆盖情况
router.get('/coverage', requireRole('admin'), (req, res) => {
  res.json({ ...kb.coverage(), required: kb.REQUIRED_TOPICS });
});

// 价格新鲜度（管理员）：超过 90 天未确认的价格资料
router.get('/price-freshness', requireRole('admin'), (req, res) => {
  res.json(kb.priceFreshness());
});

// 确认价格无误（刷新新鲜度）
router.post('/:id/review', requireRole('admin'), (req, res) => {
  const r = kb.reviewPrice(Number(req.params.id));
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.get('/', (req, res) => {
  res.json({ items: kb.list({ q: req.query.q, category: req.query.category }), categories: kb.CATEGORIES });
});

router.post('/', (req, res) => {
  const r = kb.createItem(req.body || {}, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.put('/:id', (req, res) => {
  const r = kb.updateItem(Number(req.params.id), req.body || {});
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.delete('/:id', (req, res) => {
  res.json(kb.deleteItem(Number(req.params.id)));
});

// 模型连通性测试
router.post('/test-ai', async (req, res) => {
  try {
    const reply = await kb.chat([{ role: 'user', content: '请只回复四个字：模型可用' }], { json: false });
    res.json({ ok: true, reply: String(reply).slice(0, 60) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 联网搜索测试
router.post('/test-search', async (req, res) => {
  try {
    const results = await kb.webSearch(req.body?.query || '设计外包 报价');
    res.json({ ok: true, count: results.length, titles: results.slice(0, 3).map((r) => r.title) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
