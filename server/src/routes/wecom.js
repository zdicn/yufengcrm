'use strict';
const express = require('express');
const db = require('../db');
const config = require('../config');
const wecom = require('../services/wecom');
const commands = require('../services/commands');
const { requireAuth, requireRole, createSession } = require('../auth');

const router = express.Router();

router.get('/status', (req, res) => {
  res.json({
    configured: wecom.configured,
    callbackConfigured: Boolean(config.wecom.callbackToken && config.wecom.encodingAesKey),
    publicBaseUrl: config.publicBaseUrl,
  });
});

// OAuth 跳转地址（前端登录页「企微登录」按钮）
router.get('/oauth-url', (req, res) => {
  if (!wecom.configured) return res.status(400).json({ error: '未配置企业微信凭证（.env）' });
  res.json({ url: wecom.buildOAuthUrl(req.query.state || 'login') });
});

// OAuth 回调：换 token 后重定向回前端
router.get('/oauth-callback', async (req, res) => {
  const { code, state } = req.query;
  const home = state === 'admin' ? '/app/settings' : '/app/dashboard';
  try {
    const info = await wecom.useridByCode(code);
    if (info.error) return res.redirect(`/login?wecom_error=${encodeURIComponent(info.error)}`);
    const user = db.prepare('SELECT * FROM users WHERE wecom_userid = ?').get(info.userid);
    if (!user || user.status !== 'active') {
      return res.redirect('/login?wecom_error=' + encodeURIComponent(`企微账号 ${info.userid} 未绑定系统账号，请联系管理员`));
    }
    const token = createSession(user.id);
    res.redirect(`/login#wecom_token=${encodeURIComponent(token)}&redirect=${encodeURIComponent(home)}`);
  } catch (e) {
    res.redirect('/login?wecom_error=' + encodeURIComponent(e.message));
  }
});

// 通讯录同步（企微成员 → 系统人员）
router.post('/sync-contacts', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const result = await wecom.syncContacts();
    res.json({ ok: true, ...result });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 测试推送
router.post('/test-push', requireAuth, async (req, res) => {
  const { user_id, text } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(user_id) || req.user.id);
  if (!user || !user.wecom_userid) return res.status(400).json({ error: '目标用户不存在或未绑定企微 UserID' });
  const result = await wecom.sendText(user.wecom_userid, text || `【${config.brandName} CRM】企业微信消息通道正常。`);
  res.json(result);
});

// 测试群机器人
router.post('/test-robot', requireAuth, requireRole('admin'), async (req, res) => {
  const { url, secret } = req.body || {};
  if (!url) return res.status(400).json({ error: '请填写群机器人 webhook 地址' });
  try {
    const markdown = `## 🔔 测试消息\n> 这是来自 ${config.brandName} CRM 的测试消息，收到即代表群机器人配置成功。\n> 派单后本群会自动收到订单卡片。`;
    const result = await wecom.sendRobot(url, markdown, secret || '');
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.name === 'AbortError' ? '请求超时（8s）' : e.message });
  }
});

// 接收消息服务器验证（GET）
router.get('/callback', (req, res) => {
  const { msg_signature, timestamp, nonce, echostr } = req.query;
  try {
    const signature = wecom.sha1Signature(config.wecom.callbackToken, timestamp, nonce, echostr);
    if (signature !== msg_signature) return res.status(403).send('signature mismatch');
    const { msg } = wecom.decryptMessage(echostr);
    res.send(msg);
  } catch (e) {
    res.status(400).send('bad request: ' + e.message);
  }
});

// 接收消息（POST）：文本指令处理 + 加密回复
router.post('/callback', express.text({ type: () => true }), async (req, res) => {
  try {
    const xml = String(req.body || '');
    const encrypt = wecom.extractXmlTag(xml, 'Encrypt');
    const msgSignature = wecom.extractXmlTag(xml, 'MsgSignature');
    const timestamp = wecom.extractXmlTag(xml, 'TimeStamp');
    const nonce = wecom.extractXmlTag(xml, 'Nonce');
    if (encrypt) {
      const signature = wecom.sha1Signature(config.wecom.callbackToken, timestamp, nonce, encrypt);
      if (msgSignature && signature !== msgSignature) return res.status(403).send('signature mismatch');
    }
    if (!encrypt) return res.send('success');
    const { msg, receiveId } = wecom.decryptMessage(encrypt);
    const msgType = wecom.extractXmlTag(msg, 'MsgType');
    const fromUser = wecom.extractXmlTag(msg, 'FromUserName');

    if (msgType === 'text') {
      const content = wecom.extractXmlTag(msg, 'Content');
      const reply = await commands.handleTextMessage(fromUser, content);
      const replyXml = `<xml><ToUserName><![CDATA[${fromUser}]]></ToUserName><FromUserName><![CDATA[${receiveId || config.wecom.corpId}]]></FromUserName><CreateTime>${Math.floor(Date.now() / 1000)}</CreateTime><MsgType><![CDATA[text]]></MsgType><Content><![CDATA[${reply}]]></Content></xml>`;
      const encReply = wecom.encryptMessage(replyXml, receiveId || config.wecom.corpId);
      return res.send(wecom.buildReplyXml(encReply, receiveId || config.wecom.corpId));
    }
    res.send('success');
  } catch (e) {
    console.error('[wecom callback]', e);
    res.send('success');
  }
});

module.exports = router;
