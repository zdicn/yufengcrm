'use strict';
const db = require('../db');

const TYPES = ['customer', 'user'];

function nowIso() { return new Date().toISOString(); }
function round2(v) { return Math.round(Number(v) * 100) / 100; }

function ensure(ownerType, ownerId) {
  db.prepare('INSERT OR IGNORE INTO wallets (owner_type, owner_id, balance, updated_at) VALUES (?,?,0,?)')
    .run(ownerType, ownerId, nowIso());
  return db.prepare('SELECT * FROM wallets WHERE owner_type = ? AND owner_id = ?').get(ownerType, ownerId);
}

function get(ownerType, ownerId) {
  const w = ensure(ownerType, ownerId);
  return {
    balance: round2(w.balance),
    locked: round2(w.locked || 0),
    available: round2(w.balance - (w.locked || 0)),
    wallet_id: w.id,
  };
}

function txns(ownerType, ownerId, limit = 50) {
  const w = ensure(ownerType, ownerId);
  return db.prepare('SELECT * FROM wallet_txns WHERE wallet_id = ? ORDER BY id DESC LIMIT ?').all(w.id, Math.min(200, limit));
}

function apply(w, type, delta, meta = {}) {
  const after = round2(w.balance + delta);
  db.prepare('UPDATE wallets SET balance = ?, updated_at = ? WHERE id = ?').run(after, nowIso(), w.id);
  db.prepare(`INSERT INTO wallet_txns (wallet_id, type, amount, balance_after, order_id, withdrawal_id, note, created_at)
    VALUES (?,?,?,?,?,?,?,?)`)
    .run(w.id, type, round2(delta), after, meta.order_id || null, meta.withdrawal_id || null, meta.note || null, nowIso());
  return after;
}

function credit(ownerType, ownerId, amount, type, meta = {}) {
  const amt = round2(amount);
  if (!(amt > 0)) return { error: '金额必须大于 0' };
  const w = ensure(ownerType, ownerId);
  const balance = apply(w, type, amt, meta);
  return { balance };
}

function debit(ownerType, ownerId, amount, type, meta = {}) {
  const amt = round2(amount);
  if (!(amt > 0)) return { error: '金额必须大于 0' };
  const w = ensure(ownerType, ownerId);
  if (w.balance - (w.locked || 0) + 1e-9 < amt) return { error: '可用余额不足' };
  const balance = apply(w, type, -amt, meta);
  return { balance };
}

function createWithdraw(ownerType, ownerId, amount, note, actorId) {
  const amt = round2(amount);
  if (!(amt > 0)) return { error: '提现金额必须大于 0' };
  const w = ensure(ownerType, ownerId);
  const available = w.balance - (w.locked || 0);
  if (available + 1e-9 < amt) return { error: '可用余额不足' };
  const info = db.prepare(`INSERT INTO withdrawals (owner_type, owner_id, amount, status, note, created_at) VALUES (?,?,?, 'pending', ?, ?)`)
    .run(ownerType, ownerId, amt, note || null, nowIso());
  const wid = Number(info.lastInsertRowid);
  db.prepare('UPDATE wallets SET locked = locked + ?, updated_at = ? WHERE id = ?').run(amt, nowIso(), w.id);
  return { withdrawal_id: wid, balance: round2(w.balance), locked: round2((w.locked || 0) + amt), available: round2(available - amt), status: 'pending' };
}

function listWithdrawals(status) {
  let sql = `SELECT wd.*, c.name AS customer_name, u.name AS user_name FROM withdrawals wd
    LEFT JOIN customers c ON wd.owner_type = 'customer' AND c.id = wd.owner_id
    LEFT JOIN users u ON wd.owner_type = 'user' AND u.id = wd.owner_id`;
  const params = [];
  if (status) { sql += ' WHERE wd.status = ?'; params.push(status); }
  sql += ' ORDER BY wd.id DESC LIMIT 200';
  return db.prepare(sql).all(...params);
}

function approve(id, actor) {
  const wd = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(Number(id));
  if (!wd) return { error: '提现单不存在' };
  if (wd.status !== 'pending') return { error: '提现单已处理' };
  db.prepare('UPDATE withdrawals SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?')
    .run('approved', actor ? actor.id : null, nowIso(), wd.id);
  return { ok: true };
}

// 确认打款：扣余额、释放锁定
function pay(id, actor) {
  const wd = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(Number(id));
  if (!wd) return { error: '提现单不存在' };
  if (wd.status !== 'approved') return { error: '请先审核通过再确认打款' };
  const w = ensure(wd.owner_type, wd.owner_id);
  db.prepare('UPDATE wallets SET balance = balance - ?, locked = MAX(0, locked - ?), updated_at = ? WHERE id = ?')
    .run(wd.amount, wd.amount, nowIso(), w.id);
  db.prepare('INSERT INTO wallet_txns (wallet_id, type, amount, balance_after, withdrawal_id, note, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(w.id, 'withdraw', -wd.amount, round2(w.balance - wd.amount), wd.id, '提现已打款', nowIso());
  db.prepare('UPDATE withdrawals SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?')
    .run('paid', actor ? actor.id : null, nowIso(), wd.id);
  return { ok: true };
}

function reject(id, actor, reason) {
  const wd = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(Number(id));
  if (!wd) return { error: '提现单不存在' };
  if (!['pending', 'approved'].includes(wd.status)) return { error: '提现单已处理' };
  db.prepare('UPDATE withdrawals SET status = ?, note = COALESCE(?, note), reviewed_by = ?, reviewed_at = ? WHERE id = ?')
    .run('rejected', reason || null, actor ? actor.id : null, nowIso(), wd.id);
  const w = ensure(wd.owner_type, wd.owner_id);
  db.prepare('UPDATE wallets SET locked = MAX(0, locked - ?), updated_at = ? WHERE id = ?').run(wd.amount, nowIso(), w.id);
  return { ok: true };
}

module.exports = { TYPES, ensure, get, txns, credit, debit, createWithdraw, listWithdrawals, approve, pay, reject };
