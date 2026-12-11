'use strict';
const express = require('express');
const files = require('../services/files');
const { requireAuth } = require('../auth');

const router = express.Router();
router.use(requireAuth);

// 上传凭证/截图：base64 JSON（≤8MB），返回 file_id
router.post('/', (req, res) => {
  const { name, mime, data } = req.body || {};
  if (!data) return res.status(400).json({ error: '缺少文件内容' });
  try {
    const info = files.saveBase64({ name, mime, data }, req.user.id);
    res.json({ file_id: info.id, name: info.name, size: info.size, sha256: info.sha256, url: `/api/files/${info.id}` });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// 查看文件：客服/管理员可看全部，其他人只看自己上传的
router.get('/:id', (req, res) => {
  const info = files.getFile(Number(req.params.id));
  if (!info) return res.status(404).json({ error: '文件不存在' });
  if (!['admin', 'cs'].includes(req.user.role) && info.uploader_id !== req.user.id) {
    return res.status(403).json({ error: '无权查看该文件' });
  }
  res.setHeader('Content-Type', info.mime || 'application/octet-stream');
  res.sendFile(info.path);
});

module.exports = router;
