'use strict';
const express = require('express');
const db = require('../db');
const svc = require('../services/orders');
const { requireAuth, requireRole } = require('../auth');

const router = express.Router();

router.get('/order/:orderId', requireAuth, requireRole('cs', 'admin'), (req, res) => {
  res.json({ intents: svc.paymentIntentsOf(Number(req.params.orderId)) });
});

// 收银台读取支付单（免登录，凭 token）
router.get('/:token', (req, res) => {
  const intent = db.prepare('SELECT * FROM payment_intents WHERE token = ?').get(String(req.params.token));
  if (!intent) return res.status(404).json({ error: '支付单不存在' });
  const order = db.prepare('SELECT order_no, item_code FROM orders WHERE id = ?').get(intent.order_id);
  res.json({
    intent: {
      token: intent.token, kind: intent.kind, amount: intent.amount, currency: intent.currency,
      provider: intent.provider, status: intent.status, created_at: intent.created_at,
    },
    order: { order_no: order ? order.order_no : '' },
    url: null,
  });
});

// 模拟/沙箱支付：真实通道接入后，由各通道回调调用内部 settle
router.post('/:token/pay', (req, res) => {
  const intent = db.prepare('SELECT * FROM payment_intents WHERE token = ?').get(String(req.params.token));
  if (!intent) return res.status(404).json({ error: '支付单不存在' });
  if (intent.provider !== 'mock' && !(req.body && req.body.simulate)) {
    return res.status(400).json({ error: '该支付单需通过真实通道支付' });
  }
  const r = svc.settlePaymentIntent(intent.token);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

// 创建支付单（客服/管理员）
router.post('/', requireAuth, requireRole('cs', 'admin'), (req, res) => {
  const { order_id, kind, amount, change_id, currency } = req.body || {};
  if (!order_id) return res.status(400).json({ error: '缺少订单' });
  const r = svc.createPaymentIntent(Number(order_id), { kind, amount, change_id, currency }, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

module.exports = router;
