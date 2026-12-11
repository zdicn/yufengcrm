'use strict';
const db = require('../db');
const config = require('../config');
const notify = require('./notify');
const dispatch = require('./dispatch');
const { adminIds } = require('./orders');

function localDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
}

function todayStartIso() {
  return new Date(`${localDate()}T00:00:00+08:00`).toISOString();
}

function count(sql, ...params) {
  return db.prepare(sql).get(...params).c;
}

function buildDailySummary() {
  const since = todayStartIso();
  const now = new Date().toISOString();
  const todayNew = count('SELECT COUNT(*) AS c FROM orders WHERE created_at >= ?', since);
  const todayCompleted = count(`SELECT COUNT(*) AS c FROM orders WHERE status IN ('closed','aftercare') AND closed_at >= ?`, since);
  const pendingDeposit = count(`SELECT COUNT(*) AS c FROM orders WHERE status = 'pending_confirm'`);
  const queued = count(`SELECT COUNT(*) AS c FROM orders WHERE status = 'queued'`);
  const active = count(`SELECT COUNT(*) AS c FROM orders WHERE status IN ('demo','demo_review','scoping','producing')`);
  const overdue = count(`SELECT COUNT(*) AS c FROM orders WHERE status IN ('demo','scoping','producing') AND due_at IS NOT NULL AND due_at < ?`, now);
  const load = dispatch.workerLoadReport().map((w) => `${w.name}(${w.active_orders})`).join(' ');
  const text = [
    `今日新单 ${todayNew} 单 ｜ 今日结单 ${todayCompleted} 单`,
    `待定金 ${pendingDeposit} 单 ｜ 待接单 ${queued} 单 ｜ 进行中 ${active} 单 ｜ 超时 ${overdue} 单`,
    `设计师负载：${load || '暂无设计师'}`,
  ].join('\n');
  return { todayNew, todayCompleted, pendingDeposit, queued, active, overdue, load, text, lastSent: dispatch.getSetting('last_daily_summary', '') };
}

/** 手动触发：推送给全部管理员 */
function sendDailySummary() {
  const s = buildDailySummary();
  const targets = adminIds();
  if (targets.length) {
    notify.enqueue(targets, {
      msgtype: 'textcard',
      textcard: { title: `【${config.brandName}】今日订单汇总`, description: s.text, url: `${config.publicBaseUrl}/dashboard`, btntxt: '查看工作台' },
    });
  }
  dispatch.setSetting('last_daily_summary', localDate());
  return { ...s, sentTo: targets.length };
}

/** 定时触发：每天 18:00（北京时间）推送一次 */
function maybeSendScheduled() {
  const hhmm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
  const today = localDate();
  if (hhmm === '18:00' && dispatch.getSetting('last_daily_summary', '') !== today) {
    const result = sendDailySummary();
    console.log(`[summary] 已推送每日汇总（今日新单 ${result.todayNew}，超时 ${result.overdue}）`);
  }
}

module.exports = { buildDailySummary, sendDailySummary, maybeSendScheduled };
