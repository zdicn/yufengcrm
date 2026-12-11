'use strict';
const db = require('../db');
const config = require('../config');
const notify = require('./notify');
const robot = require('./robot');
const { getSetting } = require('./dispatch');

function nowIso() { return new Date().toISOString(); }
function fmt(iso) { return iso ? String(iso).slice(0, 16).replace('T', ' ') : ''; }

function logEvent(orderId, actor, action, fromStatus, toStatus, note) {
  db.prepare(`INSERT INTO order_events (order_id, actor_id, actor_name, action, from_status, to_status, note, created_at)
              VALUES (?,?,?,?,?,?,?,?)`)
    .run(orderId, actor ? actor.id : null, actor ? actor.name : '系统', action, fromStatus || null, toStatus || null, note || null, nowIso());
}

function getOrder(orderId) {
  return db.prepare(`SELECT o.*, c.name AS customer_name, c.industry AS customer_industry, s.name AS item_name,
      w.name AS worker_name, cs.name AS cs_name
    FROM orders o
    LEFT JOIN customers c ON c.id=o.customer_id
    LEFT JOIN service_items s ON s.code=o.item_code
    LEFT JOIN users w ON w.id=o.worker_id
    LEFT JOIN users cs ON cs.id=o.cs_id
    WHERE o.id = ?`).get(orderId);
}

function entrySummary(orderId) {
  const rows = db.prepare(`SELECT label, text FROM entries WHERE order_id = ? AND usage = 'requirement' AND text IS NOT NULL AND text != ''`).all(orderId);
  if (rows.length) return rows.map((r) => `${r.label || ''}${r.label ? '：' : ''}${r.text}`).join('，');
  const order = db.prepare('SELECT description FROM orders WHERE id = ?').get(orderId);
  return order && order.description ? order.description : '（未填写需求）';
}

/** 派单卡（对齐接单群格式，可直接粘进群） */
function buildCard(order, taskPost) {
  const item = db.prepare('SELECT name, demo_required FROM service_items WHERE code = ?').get(order.item_code);
  const lines = [
    '@所有人 【派单通知】',
    `订单类型：设计 / 平面 · ${item ? item.name : order.item_code || '设计'}`,
    `订单编号：${order.order_no}`,
  ];
  if (taskPost.demo_due_at) lines.push(`初稿时间：${fmt(taskPost.demo_due_at)}`);
  if (order.urgent) lines.push('【加急】初稿 12 小时内，加急费已计入任务金额');
  if (taskPost.due_at) lines.push(`交付时间：${fmt(taskPost.due_at)}`);
  lines.push(`任务金额：${Number(taskPost.price || 0).toFixed(2).replace(/\\.00$/, '')}`);
  lines.push(`行业分类：${order.customer_industry || '未填写'}`);
  lines.push(`需求说明：${entrySummary(order.id)}`);
  lines.push('');
  lines.push('>> 我要接单（先看需求再抢）');
  lines.push(`${config.publicBaseUrl}/#/tasks?task=${taskPost.id}`);
  return lines.join('\n');
}

/** 定金确认后生成任务单 */
function createForOrder(orderId) {
  const order = getOrder(orderId);
  if (!order) throw new Error('订单不存在');
  const item = db.prepare('SELECT demo_required FROM service_items WHERE code = ?').get(order.item_code);
  const demoDue = item && item.demo_required ? new Date(Date.now() + (order.urgent ? 12 : 24) * 3600_000).toISOString() : null;
  const info = db.prepare(`INSERT INTO task_posts (order_id, status, price, demo_due_at, due_at, created_at) VALUES (?, 'open', ?, ?, ?, ?)`)
    .run(order.id, order.dispatch_price, demoDue, order.due_at, nowIso());
  const tp = db.prepare('SELECT * FROM task_posts WHERE id = ?').get(Number(info.lastInsertRowid));
  tp.card_text = buildCard(order, tp);
  db.prepare('UPDATE task_posts SET card_text = ? WHERE id = ?').run(tp.card_text, tp.id);
  logEvent(order.id, null, '生成派单', order.status, order.status, `任务单 #${tp.id}，任务金额 ${tp.price}`);
  return tp;
}

function releaseForOrder(orderId) {
  db.prepare(`UPDATE task_posts SET status = 'released', released_at = ? WHERE order_id = ? AND status IN ('open','claimed')`)
    .run(nowIso(), orderId);
}

function markDone(orderId) {
  db.prepare(`UPDATE task_posts SET status = 'done' WHERE order_id = ? AND status = 'claimed'`).run(orderId);
}

function listOpen() {
  return db.prepare(`
    SELECT t.*, o.order_no, o.item_code, o.qty, o.customer_price, o.due_at,
           c.name AS customer_name, c.industry AS customer_industry,
           s.name AS item_name, s.demo_required, s.category_code
    FROM task_posts t
    JOIN orders o ON o.id = t.order_id
    LEFT JOIN customers c ON c.id = o.customer_id
    LEFT JOIN service_items s ON s.code = o.item_code
    WHERE t.status = 'open' AND o.status = 'queued'
    ORDER BY t.id DESC`).all();
}

/** 抢单：原子锁 + 资格校验。返回 {won, order?, winner?} */
function claim(taskPostId, user) {
  const tp = db.prepare('SELECT * FROM task_posts WHERE id = ?').get(taskPostId);
  if (!tp) return { error: '任务单不存在' };
  const order = getOrder(tp.order_id);
  if (!order || order.status !== 'queued') return { error: '该任务已不在可抢状态' };

  // 资格校验
  if (user.role !== 'worker') return { error: '只有设计师可以抢单' };
  if (user.status !== 'active') return { error: '账号已停用' };
  if (order.worker_id) return { error: '该订单已被接走' };
  const done = db.prepare(`SELECT 1 AS x FROM claims WHERE task_post_id = ? AND user_id = ? AND won = 1`).get(tp.id, user.id);
  if (done) return { error: '你已接过这张单' };
  const maxActive = Number(getSetting('max_active_tasks', '5')) || 5;
  const active = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE worker_id = ? AND status IN ('demo','scoping','producing')`).get(user.id).c;
  if (active >= maxActive) return { error: `在手订单已达上限（${maxActive} 单），请先完结` };

  // 原子抢：只有 open 能变成 claimed
  const now = nowIso();
  const r = db.prepare(`UPDATE task_posts SET status = 'claimed', claimed_by = ?, claimed_at = ? WHERE id = ? AND status = 'open'`).run(user.id, now, tp.id);
  if (r.changes === 0) {
    const winner = db.prepare('SELECT claimed_by FROM task_posts WHERE id = ?').get(tp.id);
    db.prepare('INSERT INTO claims (task_post_id, user_id, won, created_at) VALUES (?,?,0,?)').run(tp.id, user.id, now);
    return { won: false, winner: winner && winner.claimed_by ? db.prepare('SELECT name FROM users WHERE id = ?').get(winner.claimed_by)?.name : '' };
  }
  db.prepare('INSERT INTO claims (task_post_id, user_id, won, created_at) VALUES (?,?,1,?)').run(tp.id, user.id, now);
  db.prepare(`UPDATE orders SET worker_id = ?, claimed_at = ?, status = 'demo' WHERE id = ?`).run(user.id, now, order.id);
  logEvent(order.id, user, '抢单', 'queued', 'demo', `${user.name} 抢单成功，任务金额 ${tp.price}`);
  const updated = getOrder(order.id);
  notify.enqueue([order.cs_id, ...adminIds()], { msgtype: 'textcard', textcard: orderCard(updated, `${user.name} 已抢单，进入做初稿`) });
  return { won: true, order: updated };
}

/** 管理员指定承接方（等同代抢） */
function assign(taskPostId, userId, actor) {
  const tp = db.prepare('SELECT * FROM task_posts WHERE id = ?').get(taskPostId);
  if (!tp) return { error: '任务单不存在' };
  const order = getOrder(tp.order_id);
  if (!order || order.status !== 'queued') return { error: '该任务已不在可派状态' };
  const user = db.prepare('SELECT * FROM users WHERE id = ? AND role = ?').get(userId, 'worker');
  if (!user || user.status !== 'active') return { error: '承接方不存在或已停用' };
  const now = nowIso();
  const r = db.prepare(`UPDATE task_posts SET status = 'claimed', claimed_by = ?, claimed_at = ? WHERE id = ? AND status = 'open'`).run(user.id, now, tp.id);
  if (r.changes === 0) return { error: '任务单已被抢' };
  db.prepare('INSERT INTO claims (task_post_id, user_id, won, created_at) VALUES (?,?,1,?)').run(tp.id, user.id, now);
  db.prepare(`UPDATE orders SET worker_id = ?, claimed_at = ?, status = 'demo' WHERE id = ?`).run(user.id, now, order.id);
  logEvent(order.id, actor, '指定派单', 'queued', 'demo', `管理员指定 ${user.name} 承接`);
  const updated = getOrder(order.id);
  notify.enqueue([user.id, order.cs_id], { msgtype: 'textcard', textcard: orderCard(updated, `已指派给你：${tp.card_text.slice(0, 120)}`) });
  return { order: updated };
}

function orderCard(order, extra) {
  const lines = [
    `订单：${order.order_no}`,
    `客户：${order.customer_name || '-'}`,
    `金额：¥${Number(order.dispatch_price || 0).toFixed(2)}（派单价）`,
    `交期：${fmt(order.due_at) || '未设置'}`,
  ];
  if (extra) lines.push(extra);
  return {
    title: `【${config.brandName}】订单 ${order.order_no}`,
    description: lines.join('\n'),
    url: `${config.publicBaseUrl}/orders?order_no=${encodeURIComponent(order.order_no)}`,
    btntxt: '查看订单',
  };
}

async function postCardToGroup(cardText) {
  try {
    return await robot.postToRobots(cardText);
  } catch {
    return [];
  }
}

function adminIds() {
  return db.prepare(`SELECT id FROM users WHERE role = 'admin' AND status = 'active'`).all().map((r) => r.id);
}

module.exports = { createForOrder, releaseForOrder, markDone, listOpen, claim, assign, buildCard, postCardToGroup, orderCard, getOrder, logEvent };
