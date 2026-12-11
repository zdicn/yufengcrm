'use strict';
const crypto = require('crypto');
const config = require('../config');

const BASE = 'https://qyapi.weixin.qq.com/cgi-bin';

// ---------- access_token 缓存 ----------
let tokenCache = { token: '', expiresAt: 0 };

async function getAccessToken() {
  const { corpId, secret } = config.wecom;
  if (!corpId || !secret) return null;
  if (tokenCache.token && Date.now() < tokenCache.expiresAt - 60_000) return tokenCache.token;
  const resp = await fetch(`${BASE}/gettoken?corpid=${encodeURIComponent(corpId)}&corpsecret=${encodeURIComponent(secret)}`);
  const data = await resp.json();
  if (data.errcode !== 0) {
    console.error('[wecom] gettoken 失败:', data.errcode, data.errmsg);
    return null;
  }
  tokenCache = { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return tokenCache.token;
}

function invalidateToken() {
  tokenCache = { token: '', expiresAt: 0 };
}

async function apiPost(path, body) {
  const token = await getAccessToken();
  if (!token) return { errcode: -1, errmsg: '未配置企业微信凭证' };
  const url = BASE + path + '?access_token=' + encodeURIComponent(token);
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return resp.json();
}

async function apiGet(path) {
  const token = await getAccessToken();
  if (!token) return { errcode: -1, errmsg: '未配置企业微信凭证' };
  const resp = await fetch(BASE + path + '?access_token=' + encodeURIComponent(token));
  return resp.json();
}

// ---------- 消息发送 ----------
async function sendMessage(touser, message) {
  // message: { msgtype:'text', text:{content} } 或 { msgtype:'textcard', textcard:{...} }
  const body = { touser, msgtype: message.msgtype, agentid: Number(config.wecom.agentId) || 0 };
  body[message.msgtype] = message[message.msgtype];
  const result = await apiPost('/message/send', body);
  if (result.errcode === 42001) { // token 过期
    invalidateToken();
    const retry = await apiPost('/message/send', body);
    return retry;
  }
  return result;
}

async function sendText(touser, content) {
  return sendMessage(touser, { msgtype: 'text', text: { content } });
}

async function sendTextCard(touser, { title, description, url, btntxt }) {
  return sendMessage(touser, {
    msgtype: 'textcard',
    textcard: { title, description, url: url || config.publicBaseUrl, btntxt: btntxt || '查看详情' },
  });
}

// ---------- 群机器人（webhook）----------
// 群机器人写在群聊里，不需要 access_token；支持「加签」安全设置
async function sendRobot(webhookUrl, content, secret) {
  if (!webhookUrl) throw new Error('未配置群机器人 webhook');
  let url = webhookUrl;
  if (secret) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const sign = crypto.createHmac('sha256', secret).update(`${timestamp}\n${secret}`).digest('base64');
    url = `${webhookUrl}${webhookUrl.includes('?') ? '&' : '?'}timestamp=${timestamp}&sign=${encodeURIComponent(sign)}`;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ msgtype: 'markdown', markdown: { content } }),
      signal: controller.signal,
    });
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

// ---------- OAuth 扫码/应用内免登 ----------
function buildOAuthUrl(state) {
  const redirect = encodeURIComponent(`${config.publicBaseUrl}/api/wecom/oauth-callback`);
  return `https://open.weixin.qq.com/connect/oauth2/authorize?appid=${config.wecom.corpId}&redirect_uri=${redirect}&response_type=code&scope=snsapi_base&state=${encodeURIComponent(state || 'login')}#wechat_redirect`;
}

async function useridByCode(code) {
  const data = await apiGet(`/user/getuserinfo?code=${encodeURIComponent(code)}`);
  if (data.errcode !== 0) return { error: data.errmsg || '获取用户身份失败' };
  return { userid: data.UserId, openId: data.OpenId };
}

// ---------- 通讯录同步 ----------
async function listDepartmentUsers(deptId) {
  const data = await apiGet(`/user/list_id?department_id=${deptId}`);
  if (data.errcode !== 0) return [];
  return data.userlist || [];
}

async function syncContacts() {
  const synced = { created: 0, updated: 0, total: 0 };
  const upsert = db.prepare('SELECT id FROM users WHERE wecom_userid = ?');
  const insert = db.prepare(`INSERT INTO users (username, name, role, wecom_userid, status, created_at) VALUES (?,?,?,?,'active',?)`);
  const updateName = db.prepare('UPDATE users SET name = ? WHERE id = ?');
  for (const userid of await listDepartmentUsers(1)) {
    const detail = await apiGet(`/user/get?userid=${encodeURIComponent(userid)}`);
    if (detail.errcode !== 0 || !detail.userid) continue;
    synced.total += 1;
    const existing = upsert.get(userid);
    if (existing) {
      if (detail.name && detail.name !== undefined) updateName.run(detail.name, existing.id);
      synced.updated += 1;
    } else {
      insert.run(userid, detail.name || userid, 'worker', userid, new Date().toISOString());
      synced.created += 1;
    }
  }
  return synced;
}

// ---------- 回调加解密（企微标准算法）----------
function sha1Signature(token, timestamp, nonce, encrypt) {
  return crypto.createHash('sha1')
    .update([token, timestamp, nonce, encrypt].sort().join(''))
    .digest('hex');
}

function aesKeyBuffer() {
  return Buffer.from(config.wecom.encodingAesKey + '=', 'base64');
}

function decryptMessage(b64) {
  const key = aesKeyBuffer();
  const iv = key.subarray(0, 16);
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  const buf = Buffer.concat([decipher.update(b64, 'base64'), decipher.final()]);
  const len = buf.readUInt32BE(16);
  const msg = buf.subarray(20, 20 + len).toString('utf8');
  const receiveId = buf.subarray(20 + len).toString('utf8');
  return { msg, receiveId };
}

function encryptMessage(msg, receiveId) {
  const key = aesKeyBuffer();
  const iv = key.subarray(0, 16);
  const random = crypto.randomBytes(16);
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(Buffer.byteLength(msg, 'utf8'));
  const plain = Buffer.concat([random, lenBuf, Buffer.from(msg, 'utf8'), Buffer.from(receiveId, 'utf8')]);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([cipher.update(plain), cipher.final()]).toString('base64');
}

function buildReplyXml(encrypt, receiveId) {
  const nonce = crypto.randomBytes(8).toString('hex');
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = sha1Signature(config.wecom.callbackToken, timestamp, nonce, encrypt);
  return `<xml><Encrypt><![CDATA[${encrypt}]]></Encrypt><MsgSignature><![CDATA[${signature}]]></MsgSignature><TimeStamp>${timestamp}</TimeStamp><Nonce><![CDATA[${nonce}]]></Nonce></xml>`;
}

function extractXmlTag(xml, tag) {
  const m = xml.match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`));
  return m ? m[1] : '';
}

module.exports = {
  getAccessToken, invalidateToken,
  sendMessage, sendText, sendTextCard, sendRobot,
  buildOAuthUrl, useridByCode, syncContacts,
  sha1Signature, decryptMessage, encryptMessage, buildReplyXml, extractXmlTag,
  configured: config.wecomConfigured,
};
