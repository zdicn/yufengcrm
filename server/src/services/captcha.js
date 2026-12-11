'use strict';
// 抢单图形验证码：4 位、60s 有效、一次一码、3 次错锁 10 分钟、取码限速
const store = new Map(); // userId -> { code, expiresAt, fails, lockedUntil, issuedAt }

const CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 排除 0 O 1 I
const TTL_MS = 60_000;
const LOCK_MS = 10 * 60_000;
const MAX_FAILS = 3;
const MIN_INTERVAL_MS = 1_500;

function randomCode() {
  let code = '';
  for (let i = 0; i < 4; i += 1) code += CHARS[Math.floor(Math.random() * CHARS.length)];
  return code;
}

function svg(code) {
  const colors = ['#374151', '#1d4ed8', '#b45309', '#047857', '#7c3aed'];
  const chars = [...code].map((ch, i) => {
    const x = 18 + i * 26;
    const y = 30 + (Math.random() * 6 - 3);
    const rotate = Math.random() * 24 - 12;
    const color = colors[i % colors.length];
    return `<text x="${x}" y="${y.toFixed(1)}" font-family="Arial,Helvetica,sans-serif" font-size="24" font-weight="700" fill="${color}" transform="rotate(${rotate.toFixed(1)} ${x} ${y.toFixed(1)})">${ch}</text>`;
  }).join('');
  const lines = Array.from({ length: 6 }, () => {
    const x1 = Math.random() * 120, y1 = Math.random() * 40, x2 = Math.random() * 120, y2 = Math.random() * 40;
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#cbd5e1" stroke-width="1"/>`;
  }).join('');
  const dots = Array.from({ length: 30 }, () => `<circle cx="${(Math.random() * 120).toFixed(1)}" cy="${(Math.random() * 40).toFixed(1)}" r="1" fill="#94a3b8"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40" viewBox="0 0 120 40">` +
    `<rect width="120" height="40" rx="6" fill="#f1f5f9"/>${dots}${lines}${chars}</svg>`;
}

/** 生成新验证码（覆盖旧码），返回 SVG。取码过于频繁返回 429 语义错误 */
function issue(userId) {
  const now = Date.now();
  const prev = store.get(userId);
  if (prev && now - prev.issuedAt < MIN_INTERVAL_MS) return { error: '验证码取码过于频繁，请稍后再试' };
  if (prev && prev.lockedUntil > now) return { error: `验证码已锁定，请 ${Math.ceil((prev.lockedUntil - now) / 60000)} 分钟后再试` };
  const code = randomCode();
  store.set(userId, { code, expiresAt: now + TTL_MS, fails: prev ? prev.fails : 0, lockedUntil: prev ? prev.lockedUntil : 0, issuedAt: now });
  return { svg: svg(code) };
}

/** 校验并消费验证码。返回 {ok:true} 或 {ok:false, error} */
function verify(userId, input) {
  const now = Date.now();
  const rec = store.get(userId);
  if (!rec) return { ok: false, error: '请先获取验证码' };
  if (rec.lockedUntil > now) return { ok: false, error: '验证码已锁定 10 分钟' };
  if (rec.expiresAt < now) return { ok: false, error: '验证码已过期，请刷新' };
  store.delete(userId); // 一次一码，无论对错都作废
  if (String(input || '').trim().toUpperCase() !== rec.code) {
    const fails = rec.fails + 1;
    const lockedUntil = fails >= MAX_FAILS ? now + LOCK_MS : 0;
    store.set(userId, { code: '', expiresAt: 0, fails, lockedUntil, issuedAt: now });
    return { ok: false, error: lockedUntil ? '验证码错误，已锁定 10 分钟' : `验证码错误，还可尝试 ${MAX_FAILS - fails} 次` };
  }
  return { ok: true };
}

module.exports = { issue, verify };
