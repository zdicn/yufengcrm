'use strict';
const db = require('../db');
const config = require('../config');

const ACTIVE_STATUSES = ['demo', 'scoping', 'producing'];

function getSetting(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function setSetting(key, value) {
  db.prepare(`INSERT INTO settings (key, value) VALUES (?,?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(key, String(value));
}

function activeWorkers() {
  return db.prepare(`SELECT id, name FROM users WHERE role = 'worker' AND status = 'active'`).all();
}

function loadCount(workerId) {
  const stmt = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE worker_id = ? AND status IN ('demo','scoping','producing')`);
  return stmt.get(workerId).c;
}

/** 按策略挑选接单人；返回 worker 行或 null */
function pickWorker(preferredStrategy) {
  const workers = activeWorkers();
  if (!workers.length) return null;
  const strategy = preferredStrategy || getSetting('dispatch_strategy', config.dispatchStrategy) || 'least_load';
  if (strategy === 'round_robin') {
    let pointer = Number(getSetting('rr_pointer', '0')) % workers.length;
    const worker = workers[pointer];
    setSetting('rr_pointer', String((pointer + 1) % workers.length));
    return worker;
  }
  // least_load（默认）：在活跃订单最少的人中随机取一个，避免总是砸同一个人
  let min = Infinity;
  let candidates = [];
  for (const w of workers) {
    const c = loadCount(w.id);
    if (c < min) { min = c; candidates = [w]; }
    else if (c === min) candidates.push(w);
  }
  return candidates[Math.floor(Math.random() * candidates.length)];
}

/** 给某订单分配/改派接单人（调用方负责状态校验与事件记录） */
function applyAssignment(orderId, workerId) {
  db.prepare(`UPDATE orders SET worker_id = ?, dispatched_at = ? WHERE id = ?`)
    .run(workerId, new Date().toISOString(), orderId);
}

function workerLoadReport() {
  return activeWorkers().map((w) => ({
    ...w,
    active_orders: loadCount(w.id),
  }));
}

module.exports = { pickWorker, applyAssignment, activeWorkers, loadCount, getSetting, setSetting, workerLoadReport, ACTIVE_STATUSES };
