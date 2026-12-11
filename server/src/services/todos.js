'use strict';
const db = require('../db');

// 客服待办：按状态聚合需要处理的单
function forUser(user) {
  let sql = `SELECT o.*, c.name AS customer_name,
      (SELECT COALESCE(SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END), 0)
        FROM payments p WHERE p.order_id = o.id) AS paid
    FROM orders o LEFT JOIN customers c ON c.id = o.customer_id
    WHERE o.status NOT IN ('closed','cancelled','refunded')`;
  const params = [];
  if (user.role === 'cs') { sql += ' AND o.cs_id = ?'; params.push(user.id); }
  const rows = db.prepare(sql + ' ORDER BY o.due_at IS NULL, o.due_at ASC').all(...params);
  const now = Date.now();
  const mk = (key, label, status) => ({ key, label, status, count: 0, items: [] });
  const groups = {
    pending_confirm: mk('pending_confirm', '待确认定金', 'pending_confirm'),
    queued: mk('queued', '待接单 / 待指派', 'queued'),
    demo_review: mk('demo_review', '待客户确认 DEMO', 'demo_review'),
    balance: mk('balance', '待收尾款', 'scoping'),
    scoping: mk('scoping', '待确认需求 / 开工', 'scoping'),
    aftercare: mk('aftercare', '待关单', 'aftercare'),
    overdue: mk('overdue', '已超交期', ''),
  };
  const push = (g, o) => {
    g.count += 1;
    if (g.items.length < 10) {
      g.items.push({
        id: o.id, order_no: o.order_no, customer_name: o.customer_name, item_name: o.item_name,
        qty: o.qty, due_at: o.due_at, status: o.status,
        days_left: o.due_at ? Math.ceil((new Date(o.due_at).getTime() - now) / 86400000) : null,
      });
    }
  };
  for (const o of rows) {
    if (o.status === 'pending_confirm') push(groups.pending_confirm, o);
    if (o.status === 'queued') push(groups.queued, o);
    if (o.status === 'demo_review') push(groups.demo_review, o);
    if (o.status === 'scoping') {
      if ((o.paid || 0) < (o.customer_price || 0)) push(groups.balance, o);
      else push(groups.scoping, o);
    }
    if (o.status === 'aftercare') push(groups.aftercare, o);
    if (o.due_at && new Date(o.due_at).getTime() < now) push(groups.overdue, o);
  }
  const list = Object.values(groups).filter((g) => g.count > 0);
  return { groups: list, total: list.reduce((s, g) => s + g.count, 0) };
}

function textFor(user) {
  const t = forUser(user);
  if (!t.total) return `${user.name}，今天没有待办，可以喘口气。`;
  const lines = t.groups.map((g) => `${g.label} ${g.count} 项`).join('；');
  const over = t.groups.find((g) => g.key === 'overdue');
  const overText = over ? `\n超期：${over.items.slice(0, 3).map((i) => i.order_no).join('、')}${over.count > 3 ? ' 等' : ''}` : '';
  return `${user.name}，今日待办 ${t.total} 项：${lines}。${overText}\n请打开工作台处理：${require('../config').publicBaseUrl}/#/app/dashboard`;
}

module.exports = { forUser, textFor };
