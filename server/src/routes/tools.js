'use strict';
const express = require('express');
const tools = require('../services/tools');
const { requireAuth } = require('../auth');

const router = express.Router();
router.use(requireAuth);

// 仅客服与管理员
router.use((req, res, next) => {
  if (!['admin', 'cs'].includes(req.user.role)) return res.status(403).json({ error: '素材工具仅对客服与管理员开放' });
  next();
});

router.get('/platforms', (req, res) => {
  res.json({ platforms: tools.PLATFORMS });
});

router.get('/sizes', (req, res) => {
  const result = tools.listSizes(req.query.platforms);
  res.json({ ...result, text: tools.matrixText(req.query.platforms) });
});

router.get('/copywriting', (req, res) => {
  const r = tools.copywriting(req.query.lang);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.get('/charts', (req, res) => {
  res.json({ charts: tools.CHARTS, rules: tools.CHART_RULES });
});

// 非标报价计算
router.post('/quote', (req, res) => {
  const r = tools.quoteEstimate(req.body || {});
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.get('/languages', (req, res) => {
  res.json({ languages: Object.entries(tools.MULTILANG).map(([k, v]) => ({ key: k, name: v.name })) });
});

module.exports = router;
