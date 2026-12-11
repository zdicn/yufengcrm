'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config');
const db = require('../db');

const DIR = path.join(config.dataDir, 'files');
const EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'application/pdf': '.pdf' };

function nowIso() { return new Date().toISOString(); }

function getFile(id) {
  return db.prepare('SELECT * FROM files WHERE id = ?').get(id);
}

function saveBase64({ name, mime, data }, uploaderId) {
  const raw = String(data || '');
  const b64 = raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw;
  const buffer = Buffer.from(b64, 'base64');
  if (!buffer.length) throw new Error('文件内容为空');
  if (buffer.length > 8 * 1024 * 1024) throw new Error('文件不能超过 8MB');
  const sha = crypto.createHash('sha256').update(buffer).digest('hex');
  const ext = EXT[mime] || path.extname(name || '') || '.bin';
  fs.mkdirSync(DIR, { recursive: true });
  const filePath = path.join(DIR, sha + ext);
  if (!fs.existsSync(filePath)) fs.writeFileSync(filePath, buffer);
  const info = db.prepare(`INSERT INTO files (name, mime, size, sha256, path, uploader_id, created_at) VALUES (?,?,?,?,?,?,?)`)
    .run(String(name || 'file').slice(0, 120), String(mime || 'application/octet-stream'), buffer.length, sha, filePath, uploaderId || null, nowIso());
  return getFile(Number(info.lastInsertRowid));
}

function deleteFile(id) {
  const file = getFile(id);
  if (!file) return;
  try { fs.unlinkSync(file.path); } catch { /* 文件可能已不存在 */ }
  db.prepare('DELETE FROM files WHERE id = ?').run(id);
}

module.exports = { saveBase64, getFile, deleteFile };
