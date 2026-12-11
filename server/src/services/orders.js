'use strict';
const db = require('../db');
const crypto = require('crypto');
const config = require('../config');
const notify = require('./notify');
const dispatch = require('./dispatch');
const robot = require('./robot');
const files = require('./files');
const taskposts = require('./taskposts');
const wallet = require('./wallet');

const STATUS_TEXT = {
  draft: '草稿·谈单中',
  pending_confirm: '待定金',
  queued: '待接单',
  demo: '做初稿',
  demo_review: '客户看样',
  scoping: '定需求',
  producing: '制作中',
  closed: '已关单',
  aftercare: '小修中',
  on_hold: '已挂起',
  cancelled: '已取消',
  refunded: '已退款',
  disputed: '争议中',
};

// 取消退款参考比例（上限参考值，实际金额由客服录入）
const REFUND_RATIO = {
  pending_confirm: 1.0,
  queued: 1.0,
  demo: 0.9,
  demo_review: 0.9,
  scoping: 0.5,
  producing: 0.2,
  aftercare: 0.2,
  on_hold: 0.5,
};

const MAIN_EDGES = {
  'draft|pending_confirm': ['cs', 'admin'],
  'demo|demo_review': ['cs', 'admin'],
  'demo_review|demo': ['cs', 'admin'],
  'demo_review|scoping': ['cs', 'admin'],
  'demo_review|queued': ['cs', 'admin'],
  'scoping|producing': ['cs', 'admin'],
  'producing|aftercare': ['worker', 'cs', 'admin'],
  'aftercare|closed': ['cs', 'admin'],
};

const SIDE_STATES = ['cancelled', 'refunded', 'disputed', 'on_hold'];

function nowIso() { return new Date().toISOString(); }
function statusText(s) { return STATUS_TEXT[s] || s; }
function round2(n) { return Math.round(Number(n) * 100) / 100; }

function getOrder(id) {
  return db.prepare(`
    SELECT o.*, c.name AS customer_name, c.company AS customer_company, c.industry AS customer_industry,
           cs.name AS cs_name, w.name AS worker_name,
           s.name AS item_name, s.category_code AS item_category, s.demo_required AS demo_required
    FROM orders o
    LEFT JOIN customers c ON c.id = o.customer_id
    LEFT JOIN users cs ON cs.id = o.cs_id
    LEFT JOIN users w ON w.id = o.worker_id
    LEFT JOIN service_items s ON s.code = o.item_code
    WHERE o.id = ?
  `).get(id);
}

function logEvent(orderId, actor, action, fromStatus, toStatus, note) {
  db.prepare(`INSERT INTO order_events (order_id, actor_id, actor_name, action, from_status, to_status, note, created_at)
              VALUES (?,?,?,?,?,?,?,?)`)
    .run(orderId, actor ? actor.id : null, actor ? actor.name : '系统', action, fromStatus || null, toStatus || null, note || null, nowIso());
}

function adminIds() {
  return db.prepare(`SELECT id FROM users WHERE role = 'admin' AND status = 'active'`).all().map((r) => r.id);
}

function orderCard(order, extraDesc) {
  const lines = [
    `客户：${order.customer_name || '-'}`,
    `项目：${order.item_name || order.item_code || '-'} × ${order.qty || 1}`,
    `客户价：¥${Number(order.customer_price || 0).toFixed(2)}`,
    `状态：${statusText(order.status)}`,
  ];
  if (order.due_at) lines.push(`交期：${String(order.due_at).slice(0, 16).replace('T', ' ')}`);
  if (order.urgent) lines.push(`加急：是（加急费 ¥${order.rush_fee || 0}，初稿 12 小时内）`);
  if (order.worker_name) lines.push(`承接方：${order.worker_name}`);
  if (extraDesc) lines.push(extraDesc);
  return {
    title: `【${config.brandName}】订单 ${order.order_no}`,
    description: lines.join('\n'),
    url: `${config.publicBaseUrl}/orders?order_no=${encodeURIComponent(order.order_no)}`,
    btntxt: '查看订单',
  };
}

function notifyParties(order, extraDesc) {
  const targets = new Set([...(order.worker_id ? [order.worker_id] : []), order.cs_id, ...adminIds()]);
  notify.enqueue([...targets], { msgtype: 'textcard', textcard: orderCard(order, extraDesc) });
}

function paymentsOf(orderId, kind) {
  if (kind) return db.prepare('SELECT * FROM payments WHERE order_id = ? AND kind = ?').all(orderId, kind);
  return db.prepare('SELECT * FROM payments WHERE order_id = ?').all(orderId);
}

function netReceived(orderId) {
  const p = paymentsOf(orderId);
  const paid = p.filter((x) => x.kind !== 'refund').reduce((s, x) => s + x.amount, 0);
  const refunded = p.filter((x) => x.kind === 'refund').reduce((s, x) => s + x.amount, 0);
  return round2(paid - refunded);
}

function refundReference(order) {
  const ratio = REFUND_RATIO[order.cancel_from || order.status] ?? 0.5;
  const net = netReceived(order.id);
  return { ratio, net, due: round2(net * ratio) };
}

// ---------- 建单 / 报价 ----------
// 资金分配：按比例（平台抽成）或按服务项固定毛利
function commissionOf(customerPrice, item, qty) {
  const mode = dispatch.getSetting('commission_mode', 'ratio');
  if (mode === 'fixed') return round2((item ? item.default_margin : 0) * qty);
  const ratio = Math.min(0.9, Math.max(0, Number(dispatch.getSetting('commission_ratio', '0.3')) || 0.3));
  return round2(customerPrice * ratio);
}

function createOrder(input, actor) {
  const item = db.prepare('SELECT * FROM service_items WHERE code = ? AND active = 1').get(input.item_code);
  if (!item) return { error: '服务项不存在或已停用' };
  const customer = db.prepare('SELECT id FROM customers WHERE id = ?').get(Number(input.customer_id));
  if (!customer) return { error: '客户不存在' };
  const qty = Math.max(1, Number(input.qty) || 1);
  const customerPrice = input.customer_price != null && input.customer_price !== ''
    ? round2(input.customer_price) : round2(item.base_price * qty);
  const margin = input.margin != null && input.margin !== '' ? round2(input.margin) : commissionOf(customerPrice, item, qty);
  if (margin >= customerPrice) return { error: '平台抽成不能大于等于客户价' };
  const urgent = input.urgent ? 1 : 0;
  const rushFee = input.rush_fee != null && input.rush_fee !== ''
    ? round2(input.rush_fee)
    : (urgent ? round2(customerPrice * 0.3) : 0);
  const totalPrice = round2(customerPrice + rushFee);
  const dispatchPrice = round2(totalPrice - margin);

  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date()).replace(/-/g, '');
  const prefix = `DG-${d.slice(2)}-${item.category_code}`;
  const max = db.prepare('SELECT MAX(CAST(SUBSTR(order_no, ?) AS INTEGER)) AS m FROM orders WHERE order_no LIKE ?')
    .get(prefix.length + 2, `${prefix}-%`).m || 0;
  const insert = db.prepare(`INSERT INTO orders (order_no, customer_id, item_code, qty, customer_price, dispatch_price, margin,
      description, priority, status, cs_id, due_at, urgent, rush_fee, created_at) VALUES (?,?,?,?,?,?,?,?,?,'draft',?,?,?,?,?)`);
  let seq = max;
  let orderNo = '';
  for (let attempt = 0; attempt < 6; attempt += 1) {
    seq += 1;
    orderNo = `${prefix}-${String(seq).padStart(3, '0')}`;
    try {
      insert.run(orderNo, customer.id, item.code, qty, totalPrice, dispatchPrice, margin,
        input.description || null, input.priority || 'normal',
        actor && actor.role === 'cs' ? actor.id : (input.cs_id || null), input.due_at || null, urgent, rushFee, nowIso());
      break;
    } catch (e) {
      if (!/UNIQUE|constraint failed/i.test(String(e.message || ''))) throw e;
      if (attempt === 5) throw e;
    }
  }
  const order = getOrder(db.prepare('SELECT id FROM orders WHERE order_no = ?').get(orderNo).id);
  if (input.worker_id) {
    const w = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'worker' AND status = 'active'").get(Number(input.worker_id));
    if (w) db.prepare('UPDATE orders SET worker_id = ? WHERE id = ?').run(w.id, order.id);
  }
  if (Array.isArray(input.scope) && input.scope.length) insertScope(order.id, normalizeScope(input.scope));
  logEvent(order.id, actor, '建单', null, 'draft', `服务项：${item.name} × ${qty}，客户价 ¥${totalPrice}${rushFee ? `（含加急费 ¥${rushFee}）` : ''}`);
  notifyParties(order, `新单已建：${item.name}`);
  return { order };
}

function updateQuote(orderId, input, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (!['draft', 'pending_confirm'].includes(order.status)) return { error: '当前状态不可改价' };
  if (order.status === 'pending_confirm' && actor.role !== 'admin') return { error: '已报价确认，仅管理员可改价' };
  const customerPrice = input.customer_price != null && input.customer_price !== '' ? round2(input.customer_price) : order.customer_price;
  const item = db.prepare('SELECT * FROM service_items WHERE code = ?').get(order.item_code);
  const margin = input.margin != null && input.margin !== ''
    ? round2(input.margin) : commissionOf(customerPrice, item, order.qty || 1);
  if (margin >= customerPrice) return { error: '平台抽成不能大于等于客户价' };
  db.prepare('UPDATE orders SET customer_price = ?, margin = ?, dispatch_price = ? WHERE id = ?')
    .run(customerPrice, margin, round2(customerPrice - margin), orderId);
  logEvent(orderId, actor, '改价', order.status, order.status, `客户价 ¥${customerPrice}，毛利 ¥${margin}，派单价 ¥${round2(customerPrice - margin)}`);
  return { order: getOrder(orderId) };
}

// ---------- 定金确认（同事务发单）----------
function confirmDeposit(orderId, { amount, file_id, account }, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (order.status !== 'pending_confirm') return { error: `当前状态「${statusText(order.status)}」不可确认定金` };
  if (!file_id) return { error: '定金确认必须上传凭证截图' };
  if (!files.getFile(file_id)) return { error: '凭证文件不存在' };
  const amt = round2(amount);
  if (!(amt > 0)) return { error: '定金金额必须大于 0' };
  db.prepare(`INSERT INTO payments (order_id, kind, amount, account, file_id, operator_id, created_at) VALUES (?, 'deposit', ?, ?, ?, ?, ?)`)
    .run(orderId, amt, account || null, file_id, actor ? actor.id : null, nowIso());

  // 已指派：直达设计师，不进群
  if (order.worker_id) {
    const worker = db.prepare("SELECT id, name FROM users WHERE id = ? AND status = 'active'").get(order.worker_id);
    if (worker) {
      db.prepare(`UPDATE orders SET status = 'demo', dispatched_at = ?, claimed_at = ? WHERE id = ?`).run(nowIso(), nowIso(), orderId);
      logEvent(orderId, actor, '确认定金', 'pending_confirm', 'demo', `定金 ¥${amt} 已到账，直接指派给 ${worker.name}`);
      const updated = getOrder(orderId);
      notifyParties(updated, `定金已到账，已指派设计师 ${worker.name}`);
      return { order: updated, assigned: true };
    }
  }

  db.prepare(`UPDATE orders SET status = 'queued', dispatched_at = ? WHERE id = ?`).run(nowIso(), orderId);
  const tp = taskposts.createForOrder(orderId);
  logEvent(orderId, actor, '确认定金', 'pending_confirm', 'queued', `定金 ¥${amt} 已到账（凭证 #${file_id}），已发单到接单群`);
  const updated = getOrder(orderId);
  notifyParties(updated, `定金已到账，订单已派单入群`);

  // 自动发群（派单卡）
  if (robot.autoPostOnDispatch()) {
    taskposts.postCardToGroup(tp.card_text).catch(() => {});
  }
  return { order: updated, taskPost: tp };
}

// ---------- 尾款 ----------
function confirmBalance(orderId, { amount, file_id, account }, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (order.status !== 'scoping') return { error: `当前状态「${statusText(order.status)}」不可登记尾款` };
  if (!file_id) return { error: '尾款确认必须上传凭证截图' };
  if (!files.getFile(file_id)) return { error: '凭证文件不存在' };
  const amt = round2(amount);
  if (!(amt > 0)) return { error: '尾款金额必须大于 0' };
  db.prepare(`INSERT INTO payments (order_id, kind, amount, account, file_id, operator_id, created_at) VALUES (?, 'balance', ?, ?, ?, ?, ?)`)
    .run(orderId, amt, account || null, file_id, actor ? actor.id : null, nowIso());
  logEvent(orderId, actor, '登记尾款', 'scoping', 'scoping', `尾款 ¥${amt} 已到账（凭证 #${file_id}）`);
  notifyParties(order, `尾款 ¥${amt} 已登记`);
  return { order: getOrder(orderId) };
}

// ---------- 需求条目 ----------
function entriesOf(orderId) {
  return db.prepare('SELECT * FROM entries WHERE order_id = ? ORDER BY id').all(orderId);
}

function setEntries(orderId, list, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (order.status !== 'scoping') return { error: '只有在「定需求」阶段可录入需求条目' };
  const existing = entriesOf(orderId);
  if (existing.some((e) => e.conf_customer_at || e.conf_designer_at)) return { error: '条目已确认，冻结后不可修改' };
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_entries_key ON entries(order_id, key)');
  const upsert = db.prepare(`INSERT INTO entries (order_id, key, label, usage, text, updated_by, updated_at) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(order_id, key) DO UPDATE SET text = excluded.text, label = excluded.label, updated_by = excluded.updated_by, updated_at = excluded.updated_at`);
  for (const item of list) {
    upsert.run(orderId, String(item.key || '').trim(), item.label || null, item.usage || 'requirement',
      item.text != null ? String(item.text) : null, actor ? actor.id : null, nowIso());
  }
  logEvent(orderId, actor, '录需求条目', order.status, order.status, `共 ${list.length} 条`);
  return { entries: entriesOf(orderId) };
}

function confirmEntries(orderId, side, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (order.status !== 'scoping') return { error: '只有在「定需求」阶段可确认条目' };
  const entries = entriesOf(orderId);
  if (!entries.length) return { error: '请先录入需求条目' };
  const now = nowIso();
  if (side === 'customer') {
    if (!['cs', 'admin'].includes(actor.role)) return { error: '客户侧确认只能由客服代记' };
    db.prepare(`UPDATE entries SET conf_customer_at = ?, conf_customer_by = ? WHERE order_id = ?`).run(now, actor.id, orderId);
  } else if (side === 'designer') {
    if (actor.role !== 'worker' || order.worker_id !== actor.id) return { error: '设计师只能确认自己的订单' };
    db.prepare(`UPDATE entries SET conf_designer_at = ?, conf_designer_by = ? WHERE order_id = ?`).run(now, actor.id, orderId);
  } else {
    return { error: 'side 只能是 customer 或 designer' };
  }
  logEvent(orderId, actor, '确认需求条目', order.status, order.status, side === 'customer' ? '客户侧确认' : '设计师确认');
  return { entries: entriesOf(orderId) };
}

// ---------- 交付范围（报价前锁定） ----------
function scopeOf(orderId) {
  const row = db.prepare('SELECT scope_locked_at, scope_snapshot, scope_file_id FROM orders WHERE id = ?').get(orderId);
  return {
    items: db.prepare('SELECT * FROM order_scope_items WHERE order_id = ? ORDER BY id').all(orderId),
    locked_at: row ? row.scope_locked_at : null,
    file_id: row ? row.scope_file_id : null,
    snapshot: row && row.scope_snapshot ? JSON.parse(row.scope_snapshot) : null,
  };
}

function normalizeScope(list) {
  return (Array.isArray(list) ? list : [])
    .map((it) => ({
      name: String(it.name || '').trim().slice(0, 120),
      qty: Math.max(1, Number(it.qty) || 1),
      unit: it.unit ? String(it.unit).slice(0, 20) : null,
      spec: it.spec ? String(it.spec).slice(0, 100) : null,
      format: it.format ? String(it.format).slice(0, 50) : null,
      revisions: it.revisions != null && it.revisions !== '' ? Math.max(0, Number(it.revisions) || 0) : null,
      note: it.note ? String(it.note).slice(0, 200) : null,
    }))
    .filter((it) => it.name);
}

function insertScope(orderId, items) {
  const ins = db.prepare(`INSERT INTO order_scope_items (order_id, name, qty, unit, spec, format, revisions, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)`);
  for (const it of items) ins.run(orderId, it.name, it.qty, it.unit, it.spec, it.format, it.revisions, it.note, nowIso());
}

function setScope(orderId, list, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (!['draft', 'pending_confirm'].includes(order.status)) return { error: '只有报价前可修改交付范围；付款后新增需求请走变更单' };
  if (order.scope_locked_at) return { error: '交付范围已锁定；新增需求请走变更单' };
  const items = normalizeScope(list);
  if (!items.length) return { error: '至少填写一项交付物（名称 + 数量）' };
  db.prepare('DELETE FROM order_scope_items WHERE order_id = ?').run(orderId);
  insertScope(orderId, items);
  logEvent(orderId, actor, '录入交付范围', order.status, order.status, items.map((i) => `${i.name}×${i.qty}`).join('、'));
  return { scope: scopeOf(orderId) };
}

function lockScope(orderId, { file_id, note } = {}, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (order.scope_locked_at) return { error: '交付范围已锁定' };
  if (!['draft', 'pending_confirm'].includes(order.status)) return { error: '只有报价前可锁定交付范围' };
  const items = scopeOf(orderId).items;
  if (!items.length) return { error: '请先填写交付范围' };
  if (file_id && !files.getFile(file_id)) return { error: '确认凭证文件不存在' };
  db.prepare('UPDATE orders SET scope_locked_at = ?, scope_snapshot = ?, scope_file_id = ? WHERE id = ?')
    .run(nowIso(), JSON.stringify(items), file_id || null, orderId);
  logEvent(orderId, actor, '锁定交付范围', order.status, order.status, `客户已确认 ${items.length} 项交付物${note ? '：' + note : ''}`);
  return { scope: scopeOf(orderId) };
}

// ---------- 变更单（付款后加量补差价） ----------
const CHANGE_STATUS = { pending: '待付款', paid: '已付款', rejected: '已驳回' };

function changesOf(orderId) {
  return db.prepare(`SELECT c.*, p.file_id AS payment_file_id FROM change_orders c
    LEFT JOIN payments p ON p.id = c.payment_id WHERE c.order_id = ? ORDER BY c.id`).all(orderId);
}

function changesAudit({ from, to, onlyPass } = {}) {
  let sql = `SELECT c.*, o.order_no, o.status AS order_status, o.customer_price, o.pass_through_total,
      cu.name AS customer_name, u.name AS created_by_name, p.file_id AS payment_file_id
    FROM change_orders c
    JOIN orders o ON o.id = c.order_id
    LEFT JOIN customers cu ON cu.id = o.customer_id
    LEFT JOIN users u ON u.id = c.created_by
    LEFT JOIN payments p ON p.id = c.payment_id
    WHERE 1 = 1`;
  const params = [];
  if (from) { sql += ' AND c.created_at >= ?'; params.push(from); }
  if (to) { sql += ' AND c.created_at <= ?'; params.push(to); }
  if (onlyPass) sql += ' AND c.pass_through_amount > 0';
  sql += ' ORDER BY c.id DESC LIMIT 500';
  return db.prepare(sql).all(...params);
}

function createChangeOrder(orderId, { reason, delta_amount, note, kind, due_shift_hours, items, evidence_file_id } = {}, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (!['queued', 'demo', 'demo_review', 'scoping', 'producing', 'on_hold'].includes(order.status)) {
    return { error: '当前状态不能新增变更单' };
  }
  // 费用构成：设计追加/加急/超次修改 归设计师与平台；打样/印刷加工/运费 为代收代付
  const COST_CATS = ['设计追加', '加急', '超次修改', '打样', '印刷加工', '外地运费', '其他'];
  let list = Array.isArray(items) ? items.map((it) => ({
    category: COST_CATS.includes(it.category) ? it.category : '其他',
    name: String(it.name || it.category || '').slice(0, 80),
    amount: round2(it.amount),
    pass_through: it.pass_through ? 1 : 0,
    basis: String(it.basis || '').slice(0, 300),
  })).filter((it) => it.name && it.amount > 0) : [];
  let delta = round2(delta_amount);
  let pass = 0;
  if (list.length) {
    delta = round2(list.reduce((s, it) => s + it.amount, 0));
    pass = round2(list.filter((it) => it.pass_through).reduce((s, it) => s + it.amount, 0));
    // 每项必须有由头（依据），否则不可审计
    if (list.some((it) => !it.basis.trim())) return { error: '每项费用必须填写依据/由头（如运费单号、加工报价、报价对比）' };
  }
  if (evidence_file_id && !files.getFile(evidence_file_id)) return { error: '费用凭证文件不存在' };
  if (!(delta > 0)) return { error: '变更金额必须大于 0' };
  if (!reason || !String(reason).trim()) return { error: '请填写变更原因/新增内容' };
  const k = ['scope', 'rush', 'revision'].includes(kind) ? kind : 'scope';
  const shift = due_shift_hours != null && due_shift_hours !== '' ? Number(due_shift_hours) : 0;
  const info = db.prepare(`INSERT INTO change_orders (order_id, reason, delta_amount, note, kind, due_shift_hours, items_json, pass_through_amount, evidence_file_id, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(orderId, String(reason).trim().slice(0, 500), delta, note || null, k, shift, list.length ? JSON.stringify(list) : null, pass, evidence_file_id || null, actor ? actor.id : null, nowIso());
  // 执行中加需求：先挂起等补差价，避免设计师白做
  if (['scoping', 'producing'].includes(order.status) && k !== 'rush') {
    db.prepare(`UPDATE orders SET status = 'on_hold', hold_from = ? WHERE id = ?`).run(order.status, orderId);
    logEvent(orderId, actor, '变更挂起', order.status, 'on_hold', '新增需求待客户补差价，已暂停制作');
  }
  logEvent(orderId, actor, '新增变更单', order.status, order.status, `${k === 'rush' ? '加急' : k === 'revision' ? '超次修改' : '追加范围'}：${reason}，补差价 ¥${delta}${shift ? `，交期调整 ${shift} 小时` : ''}`);
  return { change: db.prepare('SELECT * FROM change_orders WHERE id = ?').get(Number(info.lastInsertRowid)), changes: changesOf(orderId) };
}

function payChangeOrder(orderId, changeId, { amount, file_id, account, online } = {}, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  const change = db.prepare('SELECT * FROM change_orders WHERE id = ? AND order_id = ?').get(Number(changeId), orderId);
  if (!change) return { error: '变更单不存在' };
  if (change.status !== 'pending') return { error: '变更单不是待付款状态' };
  if (!online && !file_id) return { error: '变更单付款必须上传凭证截图' };
  if (file_id && !files.getFile(file_id)) return { error: '凭证文件不存在' };
  const amt = round2(amount);
  if (!(amt >= change.delta_amount)) return { error: `付款金额不能小于补差价 ¥${change.delta_amount}` };
  const pay = db.prepare(`INSERT INTO payments (order_id, kind, amount, account, file_id, operator_id, reason, created_at) VALUES (?, 'balance', ?, ?, ?, ?, ?, ?)`)
    .run(orderId, amt, account || null, file_id, actor ? actor.id : null, `变更单#${change.id}`, nowIso());
  db.prepare(`UPDATE change_orders SET status = 'paid', payment_id = ?, paid_at = ? WHERE id = ?`)
    .run(Number(pay.lastInsertRowid), nowIso(), change.id);
  const pass = round2(change.pass_through_amount || 0);
  const design = round2(change.delta_amount - pass);
  const newCustomer = round2(order.customer_price + change.delta_amount);
  const newDispatch = round2(order.dispatch_price + design);
  const newPass = round2((order.pass_through_total || 0) + pass);
  const newMargin = round2(newCustomer - newDispatch - newPass);
  db.prepare('UPDATE orders SET customer_price = ?, dispatch_price = ?, pass_through_total = ?, margin = ? WHERE id = ?')
    .run(newCustomer, newDispatch, newPass, newMargin, orderId);

  // 加急：标记订单
  if (change.kind === 'rush') db.prepare('UPDATE orders SET urgent = 1 WHERE id = ?').run(orderId);

  // 交期调整：正数顺延（加量），负数提前（加急）
  const shift = Number(change.due_shift_hours) || 0;
  if (shift && order.due_at) {
    const t = new Date(order.due_at);
    if (!Number.isNaN(t.getTime())) {
      t.setHours(t.getHours() + shift);
      const pad = (n) => String(n).padStart(2, '0');
      const newDue = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`;
      db.prepare('UPDATE orders SET due_at = ? WHERE id = ?').run(newDue, orderId);
    }
  }

  // 追加范围：写入交付范围快照（加急不改范围）
  if (change.kind !== 'rush') {
    db.prepare(`INSERT INTO order_scope_items (order_id, name, qty, unit, note, created_at) VALUES (?,?,?,?,?,?)`)
      .run(orderId, String(change.reason).slice(0, 60), 1, '项', `变更单#${change.id}`, nowIso());
    const items = db.prepare('SELECT * FROM order_scope_items WHERE order_id = ? ORDER BY id').all(orderId);
    db.prepare('UPDATE orders SET scope_snapshot = ? WHERE id = ?').run(JSON.stringify(items), orderId);
  }

  // 执行中挂起的，付款后自动恢复
  if (order.status === 'on_hold' && order.hold_from) {
    db.prepare('UPDATE orders SET status = ?, hold_from = NULL WHERE id = ?').run(order.hold_from, orderId);
    logEvent(orderId, actor, '变更付款恢复', 'on_hold', order.hold_from, '补差价到账，恢复制作');
  }

  logEvent(orderId, actor, '变更单收款', order.status, order.status, `变更单#${change.id}（${change.kind === 'rush' ? '加急' : change.kind === 'revision' ? '超次修改' : '追加范围'}）补差价 ¥${amt}（含代收代付 ¥${pass}，凭证 #${file_id}）`);
  return { change: db.prepare('SELECT * FROM change_orders WHERE id = ?').get(change.id), changes: changesOf(orderId), order: getOrder(orderId) };
}

function rejectChangeOrder(orderId, changeId, { reason } = {}, actor) {
  const change = db.prepare('SELECT * FROM change_orders WHERE id = ? AND order_id = ?').get(Number(changeId), orderId);
  if (!change) return { error: '变更单不存在' };
  if (change.status !== 'pending') return { error: '变更单不是待付款状态' };
  db.prepare(`UPDATE change_orders SET status = 'rejected', note = COALESCE(?, note) WHERE id = ?`).run(reason || null, change.id);
  logEvent(orderId, actor, '驳回变更单', null, null, `变更单#${change.id}${reason ? '：' + reason : ''}`);
  return { changes: changesOf(orderId) };
}

// ---------- 交付提交 ----------
function submit(orderId, { stage, link, note }, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (stage === 'demo') {
    if (order.status !== 'demo') return { error: '当前状态不可以交 DEMO' };
  } else if (order.status !== 'producing') {
    return { error: '当前状态不可以交成品' };
  }
  if (actor.role === 'worker' && order.worker_id !== actor.id) return { error: '该订单不在你的名下' };
  db.prepare(`INSERT INTO submissions (order_id, stage, link, note, user_id, created_at) VALUES (?,?,?,?,?,?)`)
    .run(orderId, stage, link || null, note || null, actor.id, nowIso());
  logEvent(orderId, actor, stage === 'demo' ? '交 DEMO' : '交成品', order.status, order.status, link || note || '');
  notifyParties(order, stage === 'demo' ? 'DEMO 已提交，等客服转交客户' : '成品已提交');
  return { order: getOrder(orderId) };
}

function submissionsOf(orderId, stage) {
  return db.prepare('SELECT * FROM submissions WHERE order_id = ? AND stage = ? ORDER BY id DESC').all(orderId, stage);
}

// ---------- 主链推进 ----------
function advance(orderId, to, meta, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  const edge = `${order.status}|${to}`;
  const roles = MAIN_EDGES[edge];
  if (!roles) {
    if (to === 'queued' && order.status === 'pending_confirm') return { error: '请通过「确认定金」发单' };
    if (to === 'demo' && order.status === 'queued') return { error: '请通过抢单/指定接单进入' };
    return { error: `不允许从「${statusText(order.status)}」推进到「${statusText(to)}」` };
  }
  if (!roles.includes(actor.role)) return { error: '当前角色无权执行该操作' };
  if (actor.role === 'worker' && order.worker_id !== actor.id) return { error: '该订单不在你的名下' };

  // 守卫
  if (edge === 'draft|pending_confirm') {
    const scope = scopeOf(orderId);
    if (!scope.items.length) return { error: '报价前请先填写交付范围清单', code: 'scope_missing' };
    if (!scope.locked_at) return { error: '请先让客户确认并锁定交付范围，再报价', code: 'scope_not_locked' };
  }
  if (edge === 'demo|demo_review') {
    if (!submissionsOf(orderId, 'demo').length) return { error: '还没有 DEMO 提交，不能转交客户', code: 'demo_not_submitted' };
  }
  if (edge === 'demo_review|scoping') {
    const confirmed = meta && meta.customer_confirmed;
    if (!confirmed && !(meta && meta.cs_proxy_reason)) return { error: '请确认客户已同意继续（或填写代客户确认原因）', code: 'customer_not_confirmed' };
  }
  if (edge === 'scoping|producing') {
    const entries = entriesOf(orderId);
    if (!entries.length || entries.some((e) => !e.text)) return { error: '需求条目未填全', code: 'entries_incomplete' };
    if (entries.some((e) => !e.conf_customer_at || !e.conf_designer_at)) return { error: '需求条目尚未双方确认', code: 'entries_not_confirmed' };
    if (!paymentsOf(orderId, 'balance').length) return { error: '尾款未到账', code: 'balance_unpaid' };
    if (changesOf(orderId).some((c) => c.status === 'pending')) return { error: '有未付款的变更单，补差价到账后才能开工', code: 'change_pending' };
  }
  if (edge === 'producing|aftercare') {
    if (!submissionsOf(orderId, 'final').length) return { error: '还没有成品提交', code: 'final_not_submitted' };
    if (!(meta && meta.final_notified)) return { error: '请勾选「成品已通知客户」', code: 'not_notified' };
  }

  const now = nowIso();
  const sets = { status: to };
  if (edge === 'draft|pending_confirm') sets.quoted_at = now;
  if (edge === 'demo|demo_review') sets.reviewed_at = now;
  if (edge === 'demo_review|scoping') sets.scoped_at = now;
  if (edge === 'scoping|producing') sets.producing_at = now;
  if (edge === 'producing|aftercare') {
    sets.aftercare_until = new Date(Date.now() + 48 * 3600_000).toISOString();
    sets.closed_at = now;
  }
  if (edge === 'aftercare|closed') sets.closed_at = now;

  const cols = Object.keys(sets).map((k) => `${k} = ?`).join(', ');
  db.prepare(`UPDATE orders SET ${cols} WHERE id = ?`).run(...Object.values(sets), orderId);

  let note = null;
  if (edge === 'draft|pending_confirm') note = '报价确认，待客户付定金';
  if (edge === 'demo_review|scoping') note = meta.customer_confirmed ? '客户确认继续' : `客服代客户确认：${meta.cs_proxy_reason}`;
  if (edge === 'demo_review|queued') {
    taskposts.releaseForOrder(orderId);
    db.prepare('UPDATE orders SET worker_id = NULL, claimed_at = NULL WHERE id = ?').run(orderId);
    taskposts.createForOrder(orderId);
    note = '客户要求换人，已重新派单';
  }
  if (edge === 'demo_review|demo') note = '客户退回重做 DEMO';
  if (edge === 'demo|demo_review') note = '客服已看过 DEMO，转交客户';
  if (edge === 'scoping|producing') note = '条目双方确认 + 尾款到账，开始制作';
  if (edge === 'producing|aftercare') note = '成品交付，进入 48 小时小修期';
  if (edge === 'aftercare|closed') note = '小修结束，关单归档';

  logEvent(orderId, actor, '状态推进', order.status, to, note);
  if (edge === 'producing|aftercare') {
    taskposts.markDone(orderId);
    if (order.worker_id) wallet.credit('user', order.worker_id, order.dispatch_price || 0, 'income', { order_id: orderId, note: '订单完工收入' });
  }

  const updated = getOrder(orderId);
  notifyParties(updated, note || undefined);
  return { order: updated };
}

// ---------- 旁支：取消 / 退款 / 争议 / 挂起 ----------
function cancel(orderId, { reason }, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  const from = order.status === 'on_hold' ? (order.hold_from || order.status) : order.status;
  if (!['pending_confirm', 'queued', 'demo', 'demo_review', 'scoping', 'producing', 'aftercare'].includes(from)) {
    return { error: `当前状态「${statusText(order.status)}」不可取消` };
  }
  const ref = refundReference(order);
  db.prepare(`UPDATE orders SET status = 'cancelled', cancel_from = ?, cancelled_at = ?, hold_from = NULL, aftercare_until = NULL WHERE id = ?`)
    .run(from, nowIso(), orderId);
  taskposts.releaseForOrder(orderId);
  logEvent(orderId, actor, '取消订单', order.status, 'cancelled', `${reason || '未填原因'}；应退参考 ¥${ref.due.toFixed(2)}（比例 ${(ref.ratio * 100).toFixed(0)}%）`);
  const updated = getOrder(orderId);
  notifyParties(updated, `已取消${reason ? `：${reason}` : ''}`);
  return { order: updated, refund: ref };
}

function refund(orderId, { amount, reason, file_id, allow_over_ratio }, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (!['cancelled', 'refunded'].includes(order.status)) return { error: '只有已取消的订单可以登记退款' };
  const amt = round2(amount);
  if (!(amt > 0)) return { error: '退款金额必须大于 0' };
  if (!reason) return { error: '请填写退款原因' };
  if (!file_id) return { error: '退款必须上传凭证截图' };
  if (!files.getFile(file_id)) return { error: '凭证文件不存在' };
  const ref = refundReference(order);
  if (amt > ref.net) return { error: `退款金额超过已收净额 ¥${ref.net.toFixed(2)}`, code: 'over_net' };
  const cap = round2(ref.net * ref.ratio);
  if (amt > cap && !allow_over_ratio) {
    return { error: `退款金额超过分档上限 ¥${cap.toFixed(2)}（${(ref.ratio * 100).toFixed(0)}%），确认无误请带 allow_over_ratio 重提`, code: 'over_ratio', cap };
  }
  db.prepare(`INSERT INTO payments (order_id, kind, amount, file_id, operator_id, reason, created_at) VALUES (?, 'refund', ?, ?, ?, ?, ?)`)
    .run(orderId, amt, file_id, actor ? actor.id : null, reason, nowIso());
  db.prepare(`UPDATE orders SET status = 'refunded', refunded_at = ? WHERE id = ?`).run(nowIso(), orderId);
  logEvent(orderId, actor, '登记退款', order.status, 'refunded', `退款 ¥${amt}：${reason}`);
  return { order: getOrder(orderId) };
}

function dispute(orderId, { demand, basis, expected }, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (!['demo_review', 'scoping', 'producing', 'aftercare'].includes(order.status)) {
    return { error: '当前状态不能发起争议' };
  }
  if (!demand || !basis || !expected) return { error: '争议必须写清：诉求、依据、期望结果' };
  if (actor.role === 'worker' && order.worker_id !== actor.id) return { error: '只有该单承接方可以发起争议' };
  if (actor.role === 'cs' && !order.cs_id) return { error: '客服只能对自己负责的订单发起争议' };
  db.prepare(`INSERT INTO disputes (order_id, demand, basis, expected, user_id, created_at) VALUES (?,?,?,?,?,?)`)
    .run(orderId, demand, basis, expected, actor.id, nowIso());
  db.prepare(`UPDATE orders SET status = 'disputed', dispute_from = ? WHERE id = ?`).run(order.status, orderId);
  logEvent(orderId, actor, '发起争议', order.status, 'disputed', `诉求：${demand}；依据：${basis}；期望：${expected}`);
  const updated = getOrder(orderId);
  notifyParties(updated, '订单进入争议，主链冻结');
  return { order: updated };
}

function resolveDispute(orderId, outcome, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (order.status !== 'disputed') return { error: '当前不在争议中' };
  if (actor.role !== 'admin') return { error: '只有管理员可以裁定争议' };
  if (!['continue', 'cancel', 'refund'].includes(outcome)) return { error: '裁定结果只能是 continue / cancel / refund' };
  const from = order.dispute_from || 'producing';
  let note = '';
  if (outcome === 'continue') {
    db.prepare('UPDATE orders SET status = ?, dispute_from = NULL WHERE id = ?').run(from, orderId);
    note = `裁定继续，回到「${statusText(from)}」`;
  } else if (outcome === 'cancel') {
    db.prepare(`UPDATE orders SET status = 'cancelled', cancel_from = ?, cancelled_at = ?, dispute_from = NULL WHERE id = ?`).run(from, nowIso(), orderId);
    taskposts.releaseForOrder(orderId);
    note = '裁定终止，订单取消';
  } else {
    db.prepare(`UPDATE orders SET status = 'refunded', cancel_from = ?, cancelled_at = ?, refunded_at = ?, dispute_from = NULL WHERE id = ?`).run(from, nowIso(), nowIso(), orderId);
    taskposts.releaseForOrder(orderId);
    note = '裁定终止并退款';
  }
  db.prepare('UPDATE disputes SET resolution = ?, resolved_by = ?, resolved_at = ? WHERE order_id = ? AND resolved_at IS NULL')
    .run(outcome, actor.id, nowIso(), orderId);
  logEvent(orderId, actor, '裁定争议', 'disputed', outcome === 'continue' ? from : (outcome === 'cancel' ? 'cancelled' : 'refunded'), note);
  return { order: getOrder(orderId) };
}

function hold(orderId, { reason }, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (!['demo', 'scoping', 'producing'].includes(order.status)) return { error: '当前状态不可挂起' };
  db.prepare(`UPDATE orders SET status = 'on_hold', hold_from = ? WHERE id = ?`).run(order.status, orderId);
  logEvent(orderId, actor, '挂起', order.status, 'on_hold', reason || '');
  return { order: getOrder(orderId) };
}

function resume(orderId, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (order.status !== 'on_hold') return { error: '订单未挂起' };
  const to = order.hold_from || 'demo';
  db.prepare('UPDATE orders SET status = ?, hold_from = NULL WHERE id = ?').run(to, orderId);
  logEvent(orderId, actor, '恢复', 'on_hold', to, '恢复原环节');
  return { order: getOrder(orderId) };
}

// ---------- 卡点 ----------
const CHECKPOINTS = ['定金确认', 'DEMO 转交', '需求确认', '尾款确认', '成品核对'];

function addCheck(orderId, { checkpoint, result }, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (!CHECKPOINTS.includes(checkpoint)) return { error: `卡点只能是：${CHECKPOINTS.join(' / ')}` };
  if (actor.role === 'worker' && order.worker_id !== actor.id) return { error: '只有该单承接方可以登记' };
  db.prepare(`INSERT INTO cs_checks (order_id, checkpoint, result, user_id, created_at) VALUES (?,?,?,?,?)`)
    .run(orderId, checkpoint, String(result || '').slice(0, 500), actor.id, nowIso());
  logEvent(orderId, actor, '登记卡点', order.status, order.status, `${checkpoint}：${result}`);
  return { checks: checksOf(orderId) };
}

function checksOf(orderId) {
  // 每个卡点只回最新一条
  const rows = db.prepare(`SELECT * FROM cs_checks WHERE order_id = ? ORDER BY id DESC`).all(orderId);
  const latest = new Map();
  for (const r of rows) if (!latest.has(r.checkpoint)) latest.set(r.checkpoint, r);
  return CHECKPOINTS.map((cp) => latest.get(cp)).filter(Boolean);
}

// ---------- 售后 48h ----------
function scanAftercare() {
  const rows = db.prepare(`SELECT id FROM orders WHERE status = 'aftercare' AND aftercare_until IS NOT NULL AND aftercare_until < ?`).all(nowIso());
  for (const row of rows) {
    db.prepare(`UPDATE orders SET status = 'closed', closed_at = ? WHERE id = ?`).run(nowIso(), row.id);
    logEvent(row.id, null, '小修期满关单', 'aftercare', 'closed', '48 小时小修期结束，自动关单');
  }
  return rows.length;
}

// ---------- 统一支付（国内/海外同一入口，模拟通道） ----------
function paymentIntentsOf(orderId) {
  return db.prepare('SELECT * FROM payment_intents WHERE order_id = ? ORDER BY id DESC').all(orderId);
}

function createPaymentIntent(orderId, { kind, amount, change_id, currency } = {}, actor) {
  const order = getOrder(orderId);
  if (!order) return { error: '订单不存在' };
  if (!['deposit', 'balance', 'change'].includes(kind)) return { error: '支付类型不合法' };
  let amt = round2(amount);
  if (!(amt > 0)) return { error: '支付金额必须大于 0' };
  if (kind === 'deposit' && order.status !== 'pending_confirm') return { error: '当前状态不能在线收定金' };
  if (kind === 'balance' && order.status !== 'scoping') return { error: '当前状态不能在线收尾款' };
  let changeId = null;
  if (kind === 'change') {
    const ch = db.prepare('SELECT * FROM change_orders WHERE id = ? AND order_id = ?').get(Number(change_id), orderId);
    if (!ch) return { error: '变更单不存在' };
    if (ch.status !== 'pending') return { error: '变更单不是待付款状态' };
    changeId = ch.id;
  }
  const token = crypto.randomBytes(10).toString('hex');
  const info = db.prepare(`INSERT INTO payment_intents (token, order_id, kind, change_id, amount, currency, provider, created_by, created_at)
    VALUES (?,?,?,?,?,?, 'mock', ?, ?)`)
    .run(token, orderId, kind, changeId, amt, currency || 'CNY', actor ? actor.id : null, nowIso());
  const intent = db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(Number(info.lastInsertRowid));
  return { intent, url: `${config.publicBaseUrl}/#/pay/${token}` };
}

function createRechargeIntent(customerId, amount, currency) {
  const amt = round2(amount);
  if (!(amt > 0)) return { error: '充值金额必须大于 0' };
  const token = crypto.randomBytes(10).toString('hex');
  db.prepare(`INSERT INTO payment_intents (token, order_id, customer_id, kind, amount, currency, provider, created_at)
    VALUES (?, NULL, ?, 'recharge', ?, ?, 'mock', ?)`)
    .run(token, customerId, amt, currency || 'CNY', nowIso());
  const intent = db.prepare('SELECT * FROM payment_intents WHERE token = ?').get(token);
  return { intent, url: `${config.publicBaseUrl}/#/pay/${token}` };
}

function settlePaymentIntent(token) {
  const intent = db.prepare('SELECT * FROM payment_intents WHERE token = ?').get(String(token));
  if (!intent) return { error: '支付单不存在' };
  if (intent.status !== 'pending') return { error: '支付单已处理' };
  if (intent.kind === 'recharge') {
    if (!intent.customer_id) return { error: '充值单缺少客户' };
    db.prepare('UPDATE payment_intents SET status = ?, paid_at = ? WHERE id = ?').run('paid', nowIso(), intent.id);
    db.prepare('INSERT INTO payment_callbacks (intent_id, provider, payload, verified, created_at) VALUES (?,?,?,1,?)')
      .run(intent.id, intent.provider, JSON.stringify({ intent: intent.id, amount: intent.amount }), nowIso());
    const r = wallet.credit('customer', intent.customer_id, intent.amount, 'recharge', { note: '在线充值' });
    if (r.error) return { error: r.error };
    return { ok: true, intent: db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(intent.id) };
  }
  const order = getOrder(intent.order_id);
  if (!order) return { error: '订单不存在' };
  db.prepare('UPDATE payment_intents SET status = ?, paid_at = ? WHERE id = ?').run('paid', nowIso(), intent.id);
  db.prepare('INSERT INTO payment_callbacks (intent_id, provider, payload, verified, created_at) VALUES (?,?,?,1,?)')
    .run(intent.id, intent.provider, JSON.stringify({ intent: intent.id, amount: intent.amount }), nowIso());
  const actor = { id: intent.created_by || null, role: 'system', name: '在线支付' };
  const account = `在线支付·${intent.provider}`;

  if (intent.kind === 'deposit') {
    db.prepare(`INSERT INTO payments (order_id, kind, amount, account, operator_id, reason, created_at) VALUES (?, 'deposit', ?, ?, ?, '在线支付', ?)`)
      .run(order.id, intent.amount, account, intent.created_by || null, nowIso());
    db.prepare(`UPDATE orders SET status = 'queued', dispatched_at = ? WHERE id = ?`).run(nowIso(), order.id);
    const tp = taskposts.createForOrder(order.id);
    logEvent(order.id, actor, '在线支付定金', 'pending_confirm', 'queued', `¥${intent.amount} 已到账，已发单`);
    if (robot.autoPostOnDispatch()) taskposts.postCardToGroup(tp.card_text).catch(() => {});
  } else if (intent.kind === 'balance') {
    db.prepare(`INSERT INTO payments (order_id, kind, amount, account, operator_id, reason, created_at) VALUES (?, 'balance', ?, ?, ?, '在线支付', ?)`)
      .run(order.id, intent.amount, account, intent.created_by || null, nowIso());
    logEvent(order.id, actor, '在线支付尾款', order.status, order.status, `¥${intent.amount} 已到账`);
  } else {
    const r = payChangeOrder(order.id, intent.change_id, { amount: intent.amount, account, online: true }, actor);
    if (r.error) return { error: r.error };
  }
  return { ok: true, intent: db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(intent.id) };
}

module.exports = {
  STATUS_TEXT, CHECKPOINTS, REFUND_RATIO,
  statusText, getOrder, logEvent, orderCard,
  createOrder, updateQuote, confirmDeposit, confirmBalance,
  entriesOf, setEntries, confirmEntries,
  scopeOf, setScope, lockScope, CHANGES: CHANGE_STATUS,
  changesOf, createChangeOrder, payChangeOrder, rejectChangeOrder, changesAudit,
  submit, submissionsOf,
  advance, cancel, refund, dispute, resolveDispute, hold, resume,
  addCheck, checksOf, scanAftercare,
  paymentsOf, netReceived, refundReference, adminIds,
  paymentIntentsOf, createPaymentIntent, settlePaymentIntent, createRechargeIntent,
};
