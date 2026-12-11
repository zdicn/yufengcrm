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

// 营收报表：月/季/年
router.get('/report', requireRole('admin', 'finance'), (req, res) => {
  const db = require('../db');
  const dispatch = require('../services/dispatch');
  const year = Number(req.query.year) || new Date().getFullYear();
  const gran = ['month', 'quarter', 'year'].includes(req.query.granularity) ? req.query.granularity : 'month';
  const start = `${year}-01-01T00:00:00.000Z`;
  const end = `${year + 1}-01-01T00:00:00.000Z`;
  const payRows = db.prepare('SELECT created_at, kind, amount, account FROM payments WHERE created_at >= ? AND created_at < ?').all(start, end);
  const orderRows = db.prepare('SELECT created_at, pass_through_total FROM orders WHERE created_at >= ? AND created_at < ?').all(start, end);
  const incomeRows = db.prepare("SELECT created_at, amount FROM wallet_txns WHERE type = 'income' AND created_at >= ? AND created_at < ?").all(start, end);

  const periodOf = (iso) => {
    const d = new Date(iso);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    if (gran === 'year') return String(y);
    if (gran === 'quarter') return `${y}-Q${Math.floor((m - 1) / 3) + 1}`;
    return `${y}-${String(m).padStart(2, '0')}`;
  };
  const periods = [];
  if (gran === 'month') for (let m = 1; m <= 12; m += 1) periods.push(`${year}-${String(m).padStart(2, '0')}`);
  else if (gran === 'quarter') for (let q = 1; q <= 4; q += 1) periods.push(`${year}-Q${q}`);
  else periods.push(String(year));

  const map = {};
  for (const p of periods) map[p] = { period: p, received: 0, refund: 0, orders: 0, pass_through: 0, designer_income: 0 };
  for (const p of payRows) {
    const k = periodOf(p.created_at);
    if (!map[k]) continue;
    if (p.kind === 'refund') map[k].refund += p.amount;
    else map[k].received += p.amount;
  }
  for (const o of orderRows) {
    const k = periodOf(o.created_at);
    if (!map[k]) continue;
    map[k].orders += 1;
    map[k].pass_through += o.pass_through_total || 0;
  }
  for (const t of incomeRows) {
    const k = periodOf(t.created_at);
    if (map[k]) map[k].designer_income += t.amount;
  }
  const rows = periods.map((p) => {
    const r = map[p];
    const net = r.received - r.refund;
    const r2 = (n) => Math.round(n * 100) / 100;
    return {
      period: p,
      received: r2(r.received),
      refund: r2(r.refund),
      net: r2(net),
      orders: r.orders,
      avg_order: r.orders ? r2(net / r.orders) : 0,
      pass_through: r2(r.pass_through),
      designer_income: r2(r.designer_income),
      platform_gross: r2(net - r.pass_through - r.designer_income),
    };
  });

  // 工资与其他固定费用（actual=实际在岗，budget=预算编制）
  let salaryCfg = {};
  try { salaryCfg = JSON.parse(dispatch.getSetting('salary_config', '{}')) || {}; } catch { salaryCfg = {}; }
  salaryCfg = {
    cs_count: 2, cs_actual: 0, cs_salary: 4000,
    finance_count: 1, finance_actual: 0, finance_salary: 5000,
    owner_salary: 0, other_expenses: [], ...salaryCfg,
  };
  const salaryMode = req.query.mode === 'budget' ? 'budget' : 'actual';
  const actualStaffSalary = db.prepare("SELECT COALESCE(SUM(salary),0) AS s FROM users WHERE status = 'active' AND role IN ('cs','finance','admin')").get().s;
  const budgetSalary = (Number(salaryCfg.cs_count) || 0) * (Number(salaryCfg.cs_salary) || 0)
    + (Number(salaryCfg.finance_count) || 0) * (Number(salaryCfg.finance_salary) || 0);
  const monthlySalary = salaryMode === 'budget'
    ? budgetSalary + (Number(salaryCfg.owner_salary) || 0)
    : actualStaffSalary + (Number(salaryCfg.owner_salary) || 0);
  const monthlyOther = (Array.isArray(salaryCfg.other_expenses) ? salaryCfg.other_expenses : [])
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const monthlyCost = monthlySalary + monthlyOther;
  const monthsPer = gran === 'month' ? 1 : gran === 'quarter' ? 3 : 12;
  const r2 = (n) => Math.round(n * 100) / 100;
  for (const row of rows) {
    row.salary = r2(monthlySalary * monthsPer);
    row.other_expense = r2(monthlyOther * monthsPer);
    row.total_cost = r2(monthlyCost * monthsPer);
    row.net_profit = r2(row.platform_gross - row.total_cost);
  }
  const totals = rows.reduce((s, r) => ({
    received: s.received + r.received, refund: s.refund + r.refund, net: s.net + r.net,
    orders: s.orders + r.orders, pass_through: s.pass_through + r.pass_through,
    designer_income: s.designer_income + r.designer_income, platform_gross: s.platform_gross + r.platform_gross,
    salary: s.salary + r.salary, other_expense: s.other_expense + r.other_expense,
    total_cost: s.total_cost + r.total_cost, net_profit: s.net_profit + r.net_profit,
  }), { received: 0, refund: 0, net: 0, orders: 0, pass_through: 0, designer_income: 0, platform_gross: 0, salary: 0, other_expense: 0, total_cost: 0, net_profit: 0 });
  totals.avg_order = totals.orders ? Math.round((totals.net / totals.orders) * 100) / 100 : 0;
  for (const k of Object.keys(totals)) totals[k] = Math.round(totals[k] * 100) / 100;

  let accountMap = [];
  try { accountMap = JSON.parse(dispatch.getSetting('payment_accounts', '[]')) || []; } catch { accountMap = []; }
  const typeOf = (name) => (accountMap.find((a) => a.name === name) || {}).type || 'other';
  const acc = {};
  for (const p of payRows) {
    if (p.kind === 'refund') continue;
    const key = p.account || '未填写';
    acc[key] = acc[key] || { account: key, type: typeOf(key), amount: 0 };
    acc[key].amount += p.amount;
  }
  const accounts = Object.values(acc).map((a) => ({ ...a, amount: Math.round(a.amount * 100) / 100 }))
    .sort((a, b) => b.amount - a.amount);
  res.json({ year, granularity: gran, mode: salaryMode, rows, totals, accounts, monthly_cost: { salary: monthlySalary, other: monthlyOther, total: monthlyCost } });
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
