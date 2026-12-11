'use strict';
const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../auth');
const dispatch = require('../services/dispatch');
const summary = require('../services/summary');

const router = express.Router();
router.use(requireAuth);

router.get('/dashboard', requireRole('admin', 'cs', 'finance'), (req, res) => {
  const now = new Date().toISOString();
  const todayStart = new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())}T00:00:00+08:00`).toISOString();
  const monthStart = new Date(`${todayStart.slice(0, 7)}-01T00:00:00+08:00`).toISOString();

  const statusCounts = Object.fromEntries(
    db.prepare('SELECT status, COUNT(*) AS c FROM orders GROUP BY status').all().map((r) => [r.status, r.c])
  );
  const todayNew = db.prepare('SELECT COUNT(*) AS c FROM orders WHERE created_at >= ?').get(todayStart).c;
  const todayClosed = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE status IN ('closed','aftercare') AND closed_at >= ?`).get(todayStart).c;
  const overdue = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE status IN ('demo','scoping','producing') AND due_at IS NOT NULL AND due_at < ?`).get(now).c;
  const monthReceived = db.prepare(`SELECT COALESCE(SUM(CASE WHEN kind='refund' THEN -amount ELSE amount END),0) AS amount FROM payments WHERE created_at >= ?`).get(monthStart);

  const workerLoad = dispatch.workerLoadReport();
  const recentOrders = db.prepare(`
    SELECT o.id, o.order_no, o.status, o.customer_price, o.due_at, o.created_at,
           c.name AS customer_name, s.name AS item_name, w.name AS worker_name
    FROM orders o
    LEFT JOIN customers c ON c.id=o.customer_id
    LEFT JOIN service_items s ON s.code=o.item_code
    LEFT JOIN users w ON w.id=o.worker_id
    ORDER BY o.id DESC LIMIT 10`).all();
  const recentEvents = db.prepare(`
    SELECT e.*, o.order_no FROM order_events e JOIN orders o ON o.id=e.order_id
    ORDER BY e.id DESC LIMIT 15`).all();

  res.json({
    statusCounts, todayNew, todayClosed, overdue,
    monthReceived: { amount: monthReceived.amount || 0 },
    workerLoad, recentOrders, recentEvents,
  });
});

// 优质客户 / 优质设计师 评估
function customerTier(orderCount, spent) {
  if (spent >= 300000) return { tier: '钻石客户', tier_type: 'danger' };
  if (spent >= 150000) return { tier: '铂金客户', tier_type: 'primary' };
  if (spent >= 50000) return { tier: '黄金客户', tier_type: 'warning' };
  if (spent >= 10000) return { tier: '银卡客户', tier_type: 'success' };
  return { tier: '普通客户', tier_type: 'info' };
}
function designerLevel(score) {
  if (score >= 80) return { level: '首席设计师', level_type: 'danger' };
  if (score >= 30) return { level: '金牌设计师', level_type: 'warning' };
  if (score >= 10) return { level: '资深设计师', level_type: 'success' };
  return { level: '新锐设计师', level_type: 'info' };
}

router.get('/rankings', (req, res) => {
  const customers = db.prepare(`SELECT c.id, c.name, c.company, c.industry,
      (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS order_count,
      (SELECT COALESCE(SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END), 0)
         FROM payments p JOIN orders o2 ON o2.id = p.order_id WHERE o2.customer_id = c.id) AS total_spent
    FROM customers c ORDER BY total_spent DESC, order_count DESC LIMIT 20`).all()
    .map((c) => ({ ...c, ...customerTier(c.order_count, c.total_spent) }));
  const designers = db.prepare(`SELECT u.id, u.name, u.skills,
      (SELECT COUNT(*) FROM orders o WHERE o.worker_id = u.id AND o.status IN ('aftercare','closed')) AS won,
      (SELECT COUNT(*) FROM orders o WHERE o.worker_id = u.id AND o.status IN ('cancelled','refunded')) AS lost,
      (SELECT COUNT(DISTINCT e.order_id) FROM order_events e JOIN orders o ON o.id = e.order_id
         WHERE o.worker_id = u.id AND e.from_status = 'demo_review' AND e.to_status = 'demo') AS demo_returned,
      (SELECT COUNT(DISTINCT e.order_id) FROM order_events e
         JOIN claims cl ON cl.task_post_id IN (SELECT id FROM task_posts WHERE order_id = e.order_id) AND cl.won = 1 AND cl.user_id = u.id
         WHERE e.from_status = 'demo_review' AND e.to_status = 'queued') AS replaced,
      (SELECT COALESCE(SUM(o.dispatch_price), 0) FROM orders o WHERE o.worker_id = u.id AND o.status IN ('aftercare','closed')) AS income
    FROM users u WHERE u.role = 'worker' ORDER BY won DESC LIMIT 20`).all()
    .map((d) => {
      const denom = d.won + d.lost + d.replaced + d.demo_returned;
      const score = d.won - d.lost - d.replaced - d.demo_returned * 0.5;
      return {
        ...d,
        assigned: d.won + d.lost + d.replaced,
        win_rate: denom ? Math.round((d.won / denom) * 1000) / 10 : 0,
        score: Math.round(score * 10) / 10,
        ...designerLevel(score),
      };
    });
  const vip = {
    diamond: customers.filter((c) => c.tier === '钻石客户').length,
    platinum: customers.filter((c) => c.tier === '铂金客户').length,
    gold: customers.filter((c) => c.tier === '黄金客户').length,
    silver: customers.filter((c) => c.tier === '银卡客户').length,
  };
  res.json({ customers, designers, summary: { ...vip, customers: customers.length, designers: designers.length } });
});

// 技能需求排行（按订单所需技能统计）
router.get('/skills', requireRole('admin', 'cs', 'finance'), (req, res) => {
  const skillmatch = require('../services/skillmatch');
  const rows = db.prepare(`SELECT o.item_code, s.category_code, COUNT(*) AS orders
    FROM orders o LEFT JOIN service_items s ON s.code = o.item_code
    WHERE o.status NOT IN ('cancelled','refunded')
    GROUP BY o.item_code, s.category_code`).all();
  const counts = new Map();
  for (const r of rows) {
    for (const sk of skillmatch.required(r.item_code, r.category_code)) {
      counts.set(sk, (counts.get(sk) || 0) + r.orders);
    }
  }
  const list = [...counts.entries()].map(([skill, orders]) => ({ skill, orders }))
    .sort((a, b) => b.orders - a.orders).slice(0, 20);
  res.json({ skills: list });
});

// 每日汇总：预览
router.get('/daily-summary', (req, res) => {
  res.json(summary.buildDailySummary());
});

// 每日汇总：立即推送（管理员）
router.post('/daily-summary', requireRole('admin'), (req, res) => {
  res.json(summary.sendDailySummary());
});

module.exports = router;
