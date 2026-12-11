'use strict';
const fs = require('fs');
const path = require('path');

// 加载项目根目录 .env（不覆盖已有环境变量）
function loadEnv() {
  const envPath = path.join(__dirname, '..', '..', '.env');
  if (!fs.existsSync(envPath)) return;
  const text = fs.readFileSync(envPath, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
loadEnv();

const port = Number(process.env.PORT || 3900);

const config = {
  port,
  brandName: process.env.BRAND_NAME || '御风设计',
  companyName: process.env.COMPANY_NAME || '御风设计文化传播有限公司',
  wecom: {
    corpId: process.env.WECOM_CORP_ID || '',
    agentId: process.env.WECOM_AGENT_ID || '',
    secret: process.env.WECOM_SECRET || '',
    callbackToken: process.env.WECOM_CALLBACK_TOKEN || '',
    encodingAesKey: process.env.WECOM_ENCODING_AES_KEY || '',
  },
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || `http://localhost:${port}`).replace(/\/+$/, ''),
  siteHosts: (process.env.SITE_HOSTS || 'yfdesigns.cc,www.yfdesigns.cc').split(',').map((s) => s.trim()).filter(Boolean),
  smsWebhook: process.env.SMS_WEBHOOK || '',
  aiToolToken: process.env.AI_TOOL_TOKEN || '',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 465),
    secure: (process.env.SMTP_SECURE || '1') === '1',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || '',
  },
  dispatchStrategy: process.env.DISPATCH_STRATEGY || 'least_load',
  sessionTtlDays: 7,
  dataDir: path.join(__dirname, '..', 'data'),
  webDist: path.join(__dirname, '..', '..', 'web', 'dist'),
};

config.wecomConfigured = Boolean(
  config.wecom.corpId && config.wecom.agentId && config.wecom.secret
);

module.exports = config;
