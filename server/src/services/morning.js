'use strict';
const db = require('../db');
const dispatch = require('./dispatch');
const notify = require('./notify');
const todos = require('./todos');

function shanghaiNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Shanghai' }));
}

function today() {
  return shanghaiNow().toISOString().slice(0, 10);
}

async function tick() {
  if (dispatch.getSetting('morning_report', '1') !== '1') return;
  const now = shanghaiNow();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (hhmm < '09:00' || hhmm >= '10:00') return;
  const date = today();
  if (dispatch.getSetting('morning_report_last', '') === date) return;
  const users = db.prepare("SELECT id, name, role FROM users WHERE role IN ('cs','admin') AND status = 'active'").all();
  for (const u of users) {
    const payload = todos.textFor(u);
    notify.enqueue([u.id], { msgtype: 'text', text: { content: payload } });
  }
  dispatch.setSetting('morning_report_last', date);
  console.log(`[morning] 已推送 ${users.length} 位客服的今日待办`);
}

function start() {
  tick().catch(() => {});
  setInterval(() => tick().catch(() => {}), 60 * 1000);
}

module.exports = { start, tick };
