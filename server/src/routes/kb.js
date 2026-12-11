'use strict';
const express = require('express');
const kb = require('../services/kb');
const { requireAuth, requireRole } = require('../auth');

const router = express.Router();
router.use(requireAuth);

// 仅客服与管理员可见（设计师/其它角色 403）
router.use((req, res, next) => {
  if (!['admin', 'cs'].includes(req.user.role)) return res.status(403).json({ error: '客服辅助仅对客服与管理员开放' });
  next();
});

router.get('/categories', (req, res) => {
  res.json({ categories: kb.CATEGORIES });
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
