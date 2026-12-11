'use strict';
const express = require('express');
const db = require('../db');
const { requireAuth, requireRole, verifyUserPassword } = require('../auth');
const svc = require('../services/orders');
const taskposts = require('../services/taskposts');
const dispatch = require('../services/dispatch');
const notify = require('../services/notify');

const router = express.Router();
router.use(requireAuth);

function visible(req, order) {
  if (!order) return false;
  if (req.user.role !== 'worker') return true;
  return order.worker_id === req.user.id;
}

function listSql(req, { forExport = false } = {}) {
  const { q, status, worker_id, cs_id, customer_id, priority, from, to } = req.query;
  let sql = `SELECT o.*, c.name AS customer_name, c.industry AS customer_industry,
    cs.name AS cs_name, w.name AS worker_name, s.name AS item_name
    FROM orders o
    LEFT JOIN customers c ON c.id = o.customer_id
    LEFT JOIN users cs ON cs.id = o.cs_id
    LEFT JOIN users w ON w.id = o.worker_id
    LEFT JOIN service_items s ON s.code = o.item_code
    WHERE 1=1`;
  const params = [];
  if (req.user.role === 'worker') { sql += ' AND o.worker_id = ?'; params.push(req.user.id); }
  if (q) {
    sql += ' AND (o.order_no LIKE ? OR c.name LIKE ? OR c.company LIKE ? OR o.description LIKE ?)';
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (status) { sql += ' AND o.status = ?'; params.push(status); }
  if (worker_id) { sql += ' AND o.worker_id = ?'; params.push(Number(worker_id)); }
  if (cs_id) { sql += ' AND o.cs_id = ?'; params.push(Number(cs_id)); }
  if (customer_id) { sql += ' AND o.customer_id = ?'; params.push(Number(customer_id)); }
  if (priority) { sql += ' AND o.priority = ?'; params.push(priority); }
  if (from) { sql += ' AND o.created_at >= ?'; params.push(from); }
  if (to) { sql += ' AND o.created_at <= ?'; params.push(to); }
  return { sql, params };
}

// 订单列表
router.get('/', (req, res) => {
  const { sql, params } = listSql(req);
  const countSql = sql.replace(/^SELECT [\s\S]*?FROM/, 'SELECT COUNT(*) AS c FROM');
  const total = db.prepare(countSql).get(...params).c;
  const { page = 1, pageSize = 20 } = req.query;
  const p = Math.max(1, Number(page));
  const size = Math.min(100, Math.max(1, Number(pageSize)));
  const rows = db.prepare(`${sql} ORDER BY o.id DESC LIMIT ${size} OFFSET ${(p - 1) * size}`).all(...params);
  res.json({ orders: rows, total, page: p, pageSize: size });
});

// 导出 CSV
router.get('/export', (req, res) => {
  const { sql, params } = listSql(req);
  const rows = db.prepare(`${sql} ORDER BY o.id DESC LIMIT 5000`).all(...params);
  const fmt = (iso) => (iso ? String(iso).slice(0, 16).replace('T', ' ') : '');
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const header = ['订单号', '客户', '行业', '服务项', '数量', '客户价', '派单价', '毛利', '代收代付', '加急', '状态', '客服', '承接方', '交期', '创建时间', '关单时间'];
  const lines = [header.join(',')];
  for (const o of rows) {
    lines.push([
      o.order_no, o.customer_name, o.customer_industry, o.item_name, o.qty, o.customer_price, o.dispatch_price, o.margin,
      o.pass_through_total || 0, o.urgent ? '是' : '否',
      svc.statusText(o.status), o.cs_name, o.worker_name, fmt(o.due_at), fmt(o.created_at), fmt(o.closed_at),
    ].map(esc).join(','));
  }
  const csv = '\uFEFF' + lines.join('\r\n');
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date()).replace(/-/g, '');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`订单导出-${date}.csv`)}`);
  res.send(csv);
});

// 订单详情
// 客服待办：按状态聚合需要处理的单
router.get('/todos', requireRole('cs', 'admin'), (req, res) => {
  res.json(require('../services/todos').forUser(req.user));
});

router.get('/:id', (req, res) => {
  const order = svc.getOrder(Number(req.params.id));
  if (!order) return res.status(404).json({ error: '订单不存在' });
  if (!visible(req, order)) return res.status(403).json({ error: '该订单不在你的名下' });
  const detail = {
    order,
    events: db.prepare('SELECT * FROM order_events WHERE order_id = ? ORDER BY id').all(order.id),
    payments: svc.paymentsOf(order.id),
    entries: svc.entriesOf(order.id),
    scope: svc.scopeOf(order.id),
    changes: svc.changesOf(order.id),
    checks: svc.checksOf(order.id),
    submissions: db.prepare('SELECT s.*, u.name AS user_name FROM submissions s LEFT JOIN users u ON u.id=s.user_id WHERE s.order_id = ? ORDER BY s.id').all(order.id),
    disputes: db.prepare('SELECT d.*, u.name AS user_name FROM disputes d LEFT JOIN users u ON u.id=d.user_id WHERE d.order_id = ? ORDER BY d.id').all(order.id),
    followups: db.prepare('SELECT f.*, u.name AS user_name FROM order_followups f JOIN users u ON u.id = f.user_id WHERE f.order_id = ? ORDER BY f.id').all(order.id),
    taskPosts: db.prepare('SELECT * FROM task_posts WHERE order_id = ? ORDER BY id').all(order.id),
    refund: svc.refundReference(order),
  };
  res.json(detail);
});

// 建单（客服/管理员）
router.post('/', requireRole('cs', 'admin'), (req, res) => {
  const { customer_id, item_code } = req.body || {};
  if (!customer_id || !item_code) return res.status(400).json({ error: '客户和服务项为必填' });
  const r = svc.createOrder(req.body, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

// 改价
router.put('/:id/quote', requireRole('cs', 'admin'), (req, res) => {
  if (!verifyUserPassword(req.user.id, req.body && req.body.confirm_password)) {
    return res.status(400).json({ error: '二次确认失败：请输入正确的登录密码' });
  }
  const r = svc.updateQuote(Number(req.params.id), req.body || {}, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

// 确认定金（发单）
router.post('/:id/deposit', requireRole('cs', 'admin'), (req, res) => {
  const r = svc.confirmDeposit(Number(req.params.id), req.body || {}, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

// 登记尾款
router.post('/:id/balance', requireRole('cs', 'admin'), (req, res) => {
  const r = svc.confirmBalance(Number(req.params.id), req.body || {}, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

// 主链推进
router.post('/:id/advance', (req, res) => {
  const { to, meta } = req.body || {};
  if (!to) return res.status(400).json({ error: '缺少目标状态 to' });
  const r = svc.advance(Number(req.params.id), to, meta || {}, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

// 交 DEMO / 交成品
router.post('/:id/submit', (req, res) => {
  const { stage } = req.body || {};
  if (!['demo', 'final'].includes(stage)) return res.status(400).json({ error: 'stage 只能是 demo 或 final' });
  const r = svc.submit(Number(req.params.id), req.body, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

// 需求条目
router.put('/:id/entries', requireRole('cs', 'admin'), (req, res) => {
  const list = Array.isArray(req.body?.entries) ? req.body.entries : [];
  const r = svc.setEntries(Number(req.params.id), list, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.post('/:id/entries/confirm', (req, res) => {
  const { side } = req.body || {};
  const r = svc.confirmEntries(Number(req.params.id), side, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

// 费用审计导出 CSV
router.get('/changes/audit/export', requireRole('cs', 'admin', 'finance'), (req, res) => {
  const rows = svc.changesAudit({ from: req.query.from, to: req.query.to, onlyPass: req.query.only_pass === '1' });
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const header = ['订单号', '客户', '类型', '补差', '其中代收代付', '状态', '费用构成', '依据', '操作人', '时间', '费用凭证ID', '收款凭证ID'];
  const KIND = { scope: '追加范围', rush: '加急', revision: '超次修改' };
  const STATUS = { pending: '待付款', paid: '已付款', rejected: '已驳回' };
  const lines = [header.join(',')];
  for (const c of rows) {
    const items = c.items_json ? JSON.parse(c.items_json) : [];
    lines.push([
      c.order_no, c.customer_name, KIND[c.kind] || '追加范围', c.delta_amount, c.pass_through_amount || 0,
      STATUS[c.status], items.map((i) => `${i.category}:${i.name}:${i.amount}`).join(' / '),
      items.map((i) => i.basis).filter(Boolean).join(' / '), c.created_by_name, c.created_at,
      c.evidence_file_id || '', c.payment_file_id || '',
    ].map(esc).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="finance-audit-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('\ufeff' + lines.join('\n'));
});

// 费用审计：所有变更单（含代收代付）
router.get('/changes/audit', requireRole('cs', 'admin', 'finance'), (req, res) => {
  const rows = svc.changesAudit({ from: req.query.from, to: req.query.to, onlyPass: req.query.only_pass === '1' });
  const list = rows.map((c) => ({ ...c, items: c.items_json ? JSON.parse(c.items_json) : [] }));
  res.json({
    changes: list,
    totalDelta: list.reduce((s, c) => s + Number(c.delta_amount || 0), 0),
    totalPass: list.reduce((s, c) => s + Number(c.pass_through_amount || 0), 0),
  });
});

// 交付范围（报价前锁定）
router.get('/:id/scope', (req, res) => {
  const order = svc.getOrder(Number(req.params.id));
  if (!order) return res.status(404).json({ error: '订单不存在' });
  if (!visible(req, order)) return res.status(403).json({ error: '无权查看' });
  res.json(svc.scopeOf(order.id));
});

router.put('/:id/scope', requireRole('cs', 'admin'), (req, res) => {
  const list = Array.isArray(req.body?.items) ? req.body.items : [];
  const r = svc.setScope(Number(req.params.id), list, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.post('/:id/scope/lock', requireRole('cs', 'admin'), (req, res) => {
  const r = svc.lockScope(Number(req.params.id), req.body || {}, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

// 变更单（付款后加量补差价）
router.get('/:id/changes', (req, res) => {
  const order = svc.getOrder(Number(req.params.id));
  if (!order) return res.status(404).json({ error: '订单不存在' });
  if (!visible(req, order)) return res.status(403).json({ error: '无权查看' });
  res.json({ changes: svc.changesOf(order.id) });
});

router.post('/:id/changes', requireRole('cs', 'admin'), (req, res) => {
  const r = svc.createChangeOrder(Number(req.params.id), req.body || {}, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.post('/:id/changes/:cid/pay', requireRole('cs', 'admin'), (req, res) => {
  const r = svc.payChangeOrder(Number(req.params.id), Number(req.params.cid), req.body || {}, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.post('/:id/changes/:cid/reject', requireRole('cs', 'admin'), (req, res) => {
  const r = svc.rejectChangeOrder(Number(req.params.id), Number(req.params.cid), req.body || {}, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

// 卡点
router.get('/:id/checks', (req, res) => {
  const order = svc.getOrder(Number(req.params.id));
  if (!order) return res.status(404).json({ error: '订单不存在' });
  if (!visible(req, order)) return res.status(403).json({ error: '无权查看' });
  res.json({ checks: svc.checksOf(order.id), checkpoints: svc.CHECKPOINTS });
});

router.post('/:id/checks', (req, res) => {
  const { checkpoint, result } = req.body || {};
  const r = svc.addCheck(Number(req.params.id), { checkpoint, result }, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

// 旁支：取消 / 退款 / 争议 / 挂起
router.post('/:id/cancel', requireRole('cs', 'admin'), (req, res) => {
  if (!verifyUserPassword(req.user.id, req.body && req.body.confirm_password)) {
    return res.status(400).json({ error: '二次确认失败：请输入正确的登录密码' });
  }
  const r = svc.cancel(Number(req.params.id), req.body || {}, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.post('/:id/refund', requireRole('cs', 'admin'), (req, res) => {
  if (!verifyUserPassword(req.user.id, req.body && req.body.confirm_password)) {
    return res.status(400).json({ error: '二次确认失败：请输入正确的登录密码' });
  }
  const r = svc.refund(Number(req.params.id), req.body || {}, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.post('/:id/dispute', (req, res) => {
  const r = svc.dispute(Number(req.params.id), req.body || {}, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.post('/:id/dispute/resolve', requireRole('admin'), (req, res) => {
  const { outcome } = req.body || {};
  const r = svc.resolveDispute(Number(req.params.id), outcome, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.post('/:id/hold', requireRole('cs', 'admin'), (req, res) => {
  const r = svc.hold(Number(req.params.id), req.body || {}, req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

router.post('/:id/resume', requireRole('cs', 'admin'), (req, res) => {
  const r = svc.resume(Number(req.params.id), req.user);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

// 发接单群（派单卡）
router.post('/:id/group-post', requireRole('cs', 'admin'), async (req, res) => {
  const order = svc.getOrder(Number(req.params.id));
  if (!order) return res.status(404).json({ error: '订单不存在' });
  const tp = db.prepare(`SELECT * FROM task_posts WHERE order_id = ? ORDER BY id DESC LIMIT 1`).get(order.id);
  const card = tp ? tp.card_text : [order.order_no, order.item_name, order.customer_name].join(' · ');
  const results = await taskposts.postCardToGroup(card);
  svc.logEvent(order.id, req.user, '发接单群', order.status, order.status,
    results.map((r) => `${r.name}:${r.ok ? '成功' : r.errmsg}`).join('；') || '未配置群机器人');
  res.json({ results, card });
});

// 接单人列表（指定派单）
router.get('/meta/workers', (req, res) => {
  const itemCode = req.query.item_code ? String(req.query.item_code) : '';
  let workers = dispatch.workerLoadReport();
  if (itemCode) {
    const item = db.prepare('SELECT category_code FROM service_items WHERE code = ?').get(itemCode);
    const skillmatch = require('../services/skillmatch');
    const { isOnline } = require('../services/online');
    workers = workers.map((w) => {
      const u = db.prepare('SELECT skills, online_start, online_end, work_days FROM users WHERE id = ?').get(w.id);
      return { ...w, ...skillmatch.match(u && u.skills, itemCode, item && item.category_code), online_now: isOnline(u) };
    });
    workers.sort((a, b) => (b.online_now - a.online_now) || (b.match_count || 0) - (a.match_count || 0));
  }
  res.json({
    workers,
    strategy: dispatch.getSetting('dispatch_strategy', require('../config').dispatchStrategy),
  });
});

router.get('/meta/cs', requireRole('cs', 'admin'), (req, res) => {
  const users = db.prepare("SELECT id, name FROM users WHERE role IN ('cs','admin') ORDER BY id").all();
  res.json({ users });
});

// 编辑基础信息
// 催定金：生成提醒并推给客服（企微内部消息）
router.post('/:id/remind-deposit', requireRole('cs', 'admin'), (req, res) => {
  const order = svc.getOrder(Number(req.params.id));
  if (!order) return res.status(404).json({ error: '订单不存在' });
  if (order.status !== 'pending_confirm') return res.status(400).json({ error: '当前状态不是待确认定金' });
  const text = `【催定金】${order.customer_name} · ${order.order_no}\n${order.item_name} × ${order.qty}，待付定金 ¥${order.customer_price}\n请尽快跟进客户确认。`;
  const targets = [order.cs_id, req.user.id].filter(Boolean);
  notify.enqueue(targets, { msgtype: 'text', text: { content: text } });
  svc.logEvent(order.id, req.user, '催定金提醒', order.status, order.status, '已推送企微提醒给客服');
  res.json({ ok: true, text, targets, wecomConfigured: Boolean(require('../config').wecomConfigured) });
});

// 转交客服
router.post('/:id/transfer-cs', requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const order = svc.getOrder(id);
  if (!order) return res.status(404).json({ error: '订单不存在' });
  const { cs_id } = req.body || {};
  const cs = db.prepare("SELECT id, name FROM users WHERE id = ? AND role IN ('cs','admin') AND status = 'active'").get(Number(cs_id));
  if (!cs) return res.status(400).json({ error: '请选择有效的客服' });
  db.prepare('UPDATE orders SET cs_id = ? WHERE id = ?').run(cs.id, id);
  svc.logEvent(id, req.user, '转交客服', order.status, order.status, `转交给 ${cs.name}`);
  res.json({ order: svc.getOrder(id) });
});

router.put('/:id', requireRole('cs', 'admin'), (req, res) => {
  const id = Number(req.params.id);
  const order = svc.getOrder(id);
  if (!order) return res.status(404).json({ error: '订单不存在' });
  if (['closed', 'cancelled', 'refunded'].includes(order.status)) return res.status(400).json({ error: '已结束的订单不可编辑' });
  const { description, due_at, priority } = req.body || {};
  db.prepare(`UPDATE orders SET description = COALESCE(?, description), due_at = COALESCE(?, due_at), priority = COALESCE(?, priority) WHERE id = ?`)
    .run(description ?? null, due_at === undefined ? null : (due_at || null), priority ?? null, id);
  svc.logEvent(id, req.user, '编辑订单', order.status, order.status, null);
  res.json({ order: svc.getOrder(id) });
});

module.exports = router;
