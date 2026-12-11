'use strict';
const db = require('../db');
const ordersSvc = require('./orders');
const taskposts = require('./taskposts');

const { statusText } = ordersSvc;

function findUserByWecom(userid) {
  return db.prepare('SELECT * FROM users WHERE wecom_userid = ? AND status = ?').get(userid, 'active');
}

function orderLine(o) {
  const due = o.due_at ? `｜交期 ${String(o.due_at).slice(5, 16).replace('T', ' ')}` : '';
  return `· ${o.order_no} ${o.item_name || ''}｜${statusText(o.status)}｜客户价 ¥${Number(o.customer_price || 0).toFixed(0)}${due}`;
}

function myOrders(user, limit = 6) {
  if (user.role === 'worker') {
    return db.prepare(`SELECT o.*, c.name AS customer_name, s.name AS item_name FROM orders o
      LEFT JOIN customers c ON c.id=o.customer_id LEFT JOIN service_items s ON s.code=o.item_code
      WHERE o.worker_id = ? AND o.status IN ('demo','scoping','producing','aftercare') ORDER BY o.id DESC LIMIT ?`).all(user.id, limit);
  }
  return db.prepare(`SELECT o.*, c.name AS customer_name, s.name AS item_name FROM orders o
    LEFT JOIN customers c ON c.id=o.customer_id LEFT JOIN service_items s ON s.code=o.item_code
    WHERE o.status IN ('pending_confirm','queued','demo','demo_review','scoping','producing') ORDER BY o.id DESC LIMIT ?`).all(limit);
}

/**
 * 处理企微应用文本消息，返回回复文本。
 * 指令：帮助 / 查单 [单号] / 抢单 / 接单 单号
 */
async function handleTextMessage(fromUserid, content) {
  const user = findUserByWecom(fromUserid);
  if (!user) {
    return '你还未绑定系统账号。\n请管理员在「人员管理」中把你的账号绑定企微 UserID，或用账号密码登录系统。';
  }
  const text = String(content || '').trim();
  const parts = text.split(/\s+/);
  const cmd = (parts[0] || '').toLowerCase();

  if (!text || ['帮助', 'help', '？', '?'].includes(cmd)) {
    return [
      `【${user.name}，你好】订单助手使用说明：`,
      '查单 —— 查看你的待办订单',
      '查单 DG-261211-PL-001 —— 查看指定订单',
      '抢单 —— 查看抢单大厅里的任务',
      '接单 DG-261211-PL-001 —— 接下单',
    ].join('\n');
  }

  if (cmd === '查单') {
    const orderNo = parts[1];
    if (!orderNo) {
      const rows = myOrders(user);
      if (!rows.length) return '你当前没有待办订单。';
      return `你的待办订单（${rows.length}）：\n` + rows.map(orderLine).join('\n');
    }
    const o = db.prepare(`SELECT o.*, c.name AS customer_name, s.name AS item_name FROM orders o
      LEFT JOIN customers c ON c.id=o.customer_id LEFT JOIN service_items s ON s.code=o.item_code WHERE o.order_no = ?`).get(orderNo);
    if (!o) return `未找到订单 ${orderNo}`;
    if (user.role === 'worker' && o.worker_id !== user.id) return `订单 ${orderNo} 不在你的名下。`;
    return [
      `订单 ${o.order_no}`,
      `服务项：${o.item_name || '-'} × ${o.qty}`,
      `客户：${o.customer_name || '-'}`,
      `状态：${statusText(o.status)}`,
      `客户价：¥${Number(o.customer_price || 0).toFixed(2)}`,
      o.due_at ? `交期：${String(o.due_at).slice(0, 16).replace('T', ' ')}` : '',
    ].filter(Boolean).join('\n');
  }

  if (cmd === '抢单') {
    const list = taskposts.listOpen();
    if (!list.length) return '抢单大厅暂时没有可接任务。';
    return list.slice(0, 5).map((t) => `· ${t.order_no} ${t.item_name}｜任务金额 ¥${t.price}\n  ${t.card_text.split('\n').slice(6, 8).join('｜')}`).join('\n')
      + `\n\n到网页抢单大厅接单：${require('../config').publicBaseUrl}/#/tasks`;
  }

  if (cmd === '接单') {
    const orderNo = parts[1];
    if (!orderNo) return `格式：接单 DG-261211-PL-001`;
    const o = db.prepare('SELECT * FROM orders WHERE order_no = ?').get(orderNo);
    if (!o) return `未找到订单 ${orderNo}`;
    const tp = db.prepare(`SELECT * FROM task_posts WHERE order_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1`).get(o.id);
    if (!tp) return `订单 ${orderNo} 当前不在可接状态。`;
    const r = taskposts.claim(tp.id, user);
    if (r.error) return `❌ ${r.error}`;
    return `✅ 接单成功：${orderNo}，任务金额 ¥${tp.price}，请按时交 DEMO。`;
  }

  return `未识别的指令「${parts[0]}」，发送「帮助」查看用法。`;
}

module.exports = { handleTextMessage, findUserByWecom };
