'use strict';
const express = require('express');
const wallet = require('../services/wallet');
const { requireAuth, requireRole, verifyUserPassword } = require('../auth');

const router = express.Router();
router.use(requireAuth);

router.get('/finance-summary', requireRole('admin', 'finance'), (req, res) => {
  const db = require('../db');
  const received = db.prepare(`SELECT COALESCE(SUM(CASE WHEN kind='refund' THEN -amount ELSE amount END),0) AS s FROM payments`).get().s;
  const refund = db.prepare(`SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE kind='refund'`).get().s;
  const passThrough = db.prepare('SELECT COALESCE(SUM(pass_through_total),0) AS s FROM orders').get().s;
  const designerIncome = db.prepare(`SELECT COALESCE(SUM(amount),0) AS s FROM wallet_txns WHERE type='income'`).get().s;
  const withdrawn = db.prepare(`SELECT COALESCE(SUM(amount),0) AS s FROM withdrawals WHERE status='paid'`).get().s;
  const customerBalance = db.prepare(`SELECT COALESCE(SUM(balance),0) AS s FROM wallets WHERE owner_type='customer'`).get().s;
  const designerBalance = db.prepare(`SELECT COALESCE(SUM(balance),0) AS s FROM wallets WHERE owner_type='user'`).get().s;
  const locked = db.prepare(`SELECT COALESCE(SUM(locked),0) AS s FROM wallets`).get().s;
  res.json({
    received: Math.round(received * 100) / 100,
    refund: Math.round(refund * 100) / 100,
    passThrough: Math.round(passThrough * 100) / 100,
    designerIncome: Math.round(designerIncome * 100) / 100,
    withdrawn: Math.round(withdrawn * 100) / 100,
    customerBalance: Math.round(customerBalance * 100) / 100,
    designerBalance: Math.round(designerBalance * 100) / 100,
    locked: Math.round(locked * 100) / 100,
  });
});

router.get('/withdrawals', requireRole('cs', 'admin', 'finance'), (req, res) => {
  res.json({ withdrawals: wallet.listWithdrawals(req.query.status) });
});

function confirmOrReject(req, res) {
  if (!verifyUserPassword(req.user.id, req.body && req.body.confirm_password)) {
    res.status(400).json({ error: '二次确认失败：请输入正确的登录密码' });
    return false;
  }
  return true;
}

router.post('/withdrawals/:id/approve', requireRole('admin', 'finance'), (req, res) => {
  if (!confirmOrReject(req, res)) return;
  const r = wallet.approve(Number(req.params.id), req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.post('/withdrawals/:id/pay', requireRole('admin', 'finance'), (req, res) => {
  if (!confirmOrReject(req, res)) return;
  const r = wallet.pay(Number(req.params.id), req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.post('/withdrawals/:id/reject', requireRole('admin', 'finance'), (req, res) => {
  if (!confirmOrReject(req, res)) return;
  const r = wallet.reject(Number(req.params.id), req.user, (req.body && req.body.reason) || '');
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.get('/balance/:type/:id', requireRole('cs', 'admin'), (req, res) => {
  if (!['customer', 'user'].includes(req.params.type)) return res.status(400).json({ error: '类型不合法' });
  res.json(wallet.get(req.params.type, Number(req.params.id)));
});

module.exports = router;
