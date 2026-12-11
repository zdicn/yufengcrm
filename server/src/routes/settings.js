'use strict';
const express = require('express');
const { requireAuth, requireRole, verifyUserPassword } = require('../auth');
const dispatch = require('../services/dispatch');
const robot = require('../services/robot');
const db = require('../db');
const config = require('../config');

const DEFAULT_SALARY = {
  cs_count: 2, cs_actual: 0, cs_salary: 4000,
  finance_count: 1, finance_actual: 0, finance_salary: 5000,
  owner_salary: 0, other_expenses: [],
};

function salaryConfig() {
  try {
    const raw = dispatch.getSetting('salary_config', '');
    const cfg = raw ? JSON.parse(raw) : {};
    return { ...DEFAULT_SALARY, ...cfg, other_expenses: Array.isArray(cfg.other_expenses) ? cfg.other_expenses : [] };
  } catch { return { ...DEFAULT_SALARY }; }
}

const DEFAULT_ACCOUNTS = [
  { name: '公司公户', type: 'company', detail: '对公账户', enabled: true },
  { name: '微信个人收款', type: 'wechat', detail: '', enabled: true },
  { name: '支付宝个人', type: 'alipay', detail: '', enabled: true },
  { name: '个人银行卡', type: 'card', detail: '', enabled: true },
];

function paymentAccounts() {
  try {
    const raw = dispatch.getSetting('payment_accounts', '');
    const list = raw ? JSON.parse(raw) : DEFAULT_ACCOUNTS;
    return Array.isArray(list) ? list : DEFAULT_ACCOUNTS;
  } catch { return DEFAULT_ACCOUNTS; }
}


const router = express.Router();
router.use(requireAuth);

const PARAM_KEYS = ['max_active_tasks', 'deposit_ratio', 'default_margin_ratio'];

function allocationSettings() {
  const mode = dispatch.getSetting('commission_mode', 'ratio');
  const ratio = Number(dispatch.getSetting('commission_ratio', '0.3'));
  const depositRatio = Number(dispatch.getSetting('deposit_ratio', '0.3'));
  return {
    mode: mode === 'fixed' ? 'fixed' : 'ratio',
    ratio: Number.isFinite(ratio) ? Math.min(0.9, Math.max(0, ratio)) : 0.3,
    designer_ratio: Number.isFinite(ratio) ? Math.round((1 - Math.min(0.9, Math.max(0, ratio))) * 100) / 100 : 0.7,
    deposit_ratio: Number.isFinite(depositRatio) ? Math.min(1, Math.max(0, depositRatio)) : 0.3,
  };
}

function siteSettings() {
  return {
    title: dispatch.getSetting('site_title', `${config.brandName} · 品牌与电商视觉服务`),
    intro: dispatch.getSetting('site_intro', '品牌视觉、电商素材、文档数据与多平台物料，从报价到交付全程可查。'),
    company: dispatch.getSetting('site_company', config.companyName),
    qrcode: dispatch.getSetting('site_qrcode', '/cases/wechat-qr.jpg'),
    wechat: dispatch.getSetting('site_wechat', ''),
    phone: dispatch.getSetting('site_phone', ''),
    show_prices: dispatch.getSetting('site_show_prices', '1') === '1',
    show_faq: dispatch.getSetting('site_show_faq', '1') === '1',
  };
}

router.get('/', requireRole('admin', 'cs'), (req, res) => {
  const params = {};
  for (const k of PARAM_KEYS) params[k] = dispatch.getSetting(k, '');
  // 非管理员只返回业务所需字段，不下发机器人密钥/AI Key 状态等敏感配置
  if (req.user.role !== 'admin') {
    return res.json({
      params,
      allocation: allocationSettings(),
      site: siteSettings(),
      service_items: db.prepare('SELECT * FROM service_items ORDER BY id').all(),
      payment_accounts: paymentAccounts(),
      salary: salaryConfig(),
    });
  }
  res.json({
    dispatch_strategy: dispatch.getSetting('dispatch_strategy', config.dispatchStrategy),
    last_daily_summary: dispatch.getSetting('last_daily_summary', ''),
    robots: robot.getRobots(),
    group_post_on_dispatch: robot.autoPostOnDispatch(),
    sms_enabled: dispatch.getSetting('sms_enabled', '0') === '1',
    email_verify: dispatch.getSetting('email_verify', '0') === '1',
    morning_report: dispatch.getSetting('morning_report', '1') === '1',
    payment_accounts: paymentAccounts(),
    salary: salaryConfig(),
    salary_actual_total: db.prepare("SELECT COALESCE(SUM(salary),0) AS s FROM users WHERE status = 'active' AND role IN ('cs','finance','admin')").get().s,
    sms_webhook: dispatch.getSetting('sms_webhook', config.smsWebhook || ''),
    smtp: {
      host: dispatch.getSetting('smtp_host', config.smtp.host),
      port: Number(dispatch.getSetting('smtp_port', String(config.smtp.port)) || 465),
      secure: dispatch.getSetting('smtp_secure', config.smtp.secure ? '1' : '0') === '1',
      user: dispatch.getSetting('smtp_user', config.smtp.user),
      from: dispatch.getSetting('smtp_from', config.smtp.from),
      has_pass: Boolean(dispatch.getSetting('smtp_pass', config.smtp.pass)),
    },
    payment: {
      provider: dispatch.getSetting('pay_provider', 'mock'),
      env: dispatch.getSetting('pay_env', 'sandbox'),
      currency: dispatch.getSetting('pay_currency', 'CNY'),
      overseas_fee_rate: Number(dispatch.getSetting('overseas_fee_rate', '0.05')),
      callback_url: `${config.publicBaseUrl}/api/payments/callback`,
      wechat: {
        appid: dispatch.getSetting('wechat_pay_appid', ''),
        mchid: dispatch.getSetting('wechat_pay_mchid', ''),
        serial: dispatch.getSetting('wechat_pay_serial', ''),
        has_apiv3: Boolean(dispatch.getSetting('wechat_pay_apiv3', '')),
      },
      alipay: {
        appid: dispatch.getSetting('alipay_appid', ''),
        has_private_key: Boolean(dispatch.getSetting('alipay_private_key', '')),
      },
      airwallex: {
        client_id: dispatch.getSetting('airwallex_client_id', ''),
        has_api_key: Boolean(dispatch.getSetting('airwallex_api_key', '')),
      },
      stripe: {
        has_secret: Boolean(dispatch.getSetting('stripe_secret', '')),
        publishable: dispatch.getSetting('stripe_publishable', ''),
      },
    },
    params,
    allocation: allocationSettings(),
    site: siteSettings(),
    service_items: db.prepare('SELECT * FROM service_items ORDER BY id').all(),
    prices_updated_at: dispatch.getSetting('prices_updated_at', ''),
    ai: {
      base_url: dispatch.getSetting('ai_base_url', 'https://api.deepseek.com'),
      model: dispatch.getSetting('ai_model', 'deepseek-chat'),
      has_key: Boolean(dispatch.getSetting('ai_api_key', '')),
    },
    search: {
      enabled: dispatch.getSetting('search_enabled', '0') === '1',
      base_url: dispatch.getSetting('search_base_url', ''),
      has_key: Boolean(dispatch.getSetting('search_api_key', '')),
    },
  });
});

router.put('/', requireRole('admin'), (req, res) => {
  if (!verifyUserPassword(req.user.id, req.body && req.body.confirm_password)) {
    return res.status(400).json({ error: '二次确认失败：请输入正确的登录密码' });
  }
  const { dispatch_strategy, robots, group_post_on_dispatch, params, service_items, allocation } = req.body || {};
  if (dispatch_strategy && !['least_load', 'round_robin', 'manual'].includes(dispatch_strategy)) {
    return res.status(400).json({ error: '策略不合法' });
  }
  if (dispatch_strategy) dispatch.setSetting('dispatch_strategy', dispatch_strategy);
  if (req.body && req.body.sms_enabled !== undefined) dispatch.setSetting('sms_enabled', req.body.sms_enabled ? '1' : '0');
  if (req.body && req.body.email_verify !== undefined) dispatch.setSetting('email_verify', req.body.email_verify ? '1' : '0');
  if (req.body && req.body.morning_report !== undefined) dispatch.setSetting('morning_report', req.body.morning_report ? '1' : '0');
  if (req.body && Array.isArray(req.body.payment_accounts)) {
    const list = req.body.payment_accounts
      .filter((a) => a && String(a.name || '').trim())
      .map((a) => ({
        name: String(a.name).trim().slice(0, 40),
        type: ['company', 'wechat', 'alipay', 'card'].includes(a.type) ? a.type : 'company',
        detail: String(a.detail || '').trim().slice(0, 120),
        enabled: a.enabled !== false,
      }));
    dispatch.setSetting('payment_accounts', JSON.stringify(list));
  }
  if (req.body && req.body.salary && typeof req.body.salary === 'object') {
    const s = req.body.salary;
    const num = (v, d) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : d);
    const configNew = {
      cs_count: Math.round(num(s.cs_count, 2)),
      cs_actual: Math.round(num(s.cs_actual, 0)),
      cs_salary: num(s.cs_salary, 4000),
      finance_count: Math.round(num(s.finance_count, 1)),
      finance_actual: Math.round(num(s.finance_actual, 0)),
      finance_salary: num(s.finance_salary, 5000),
      owner_salary: num(s.owner_salary, 0),
      other_expenses: (Array.isArray(s.other_expenses) ? s.other_expenses : [])
        .filter((e) => e && String(e.name || '').trim())
        .map((e) => ({ name: String(e.name).trim().slice(0, 40), amount: num(e.amount, 0) })),
    };
    dispatch.setSetting('salary_config', JSON.stringify(configNew));
  }
  if (req.body && req.body.sms_webhook !== undefined) dispatch.setSetting('sms_webhook', String(req.body.sms_webhook || '').trim());
  const smtp = req.body && req.body.smtp;
  if (smtp && typeof smtp === 'object') {
    if (smtp.host !== undefined) dispatch.setSetting('smtp_host', String(smtp.host || '').trim());
    if (smtp.port !== undefined) dispatch.setSetting('smtp_port', String(Number(smtp.port) || 465));
    if (smtp.secure !== undefined) dispatch.setSetting('smtp_secure', smtp.secure ? '1' : '0');
    if (smtp.user !== undefined) dispatch.setSetting('smtp_user', String(smtp.user || '').trim());
    if (smtp.from !== undefined) dispatch.setSetting('smtp_from', String(smtp.from || '').trim());
    if (smtp.pass) dispatch.setSetting('smtp_pass', String(smtp.pass));
  }

  const pay = req.body && req.body.payment;
  if (pay && typeof pay === 'object') {
    if (['mock', 'wechat', 'alipay', 'airwallex', 'stripe'].includes(pay.provider)) dispatch.setSetting('pay_provider', pay.provider);
    if (['sandbox', 'prod'].includes(pay.env)) dispatch.setSetting('pay_env', pay.env);
    if (pay.currency) dispatch.setSetting('pay_currency', String(pay.currency).trim().slice(0, 8));
    if (pay.overseas_fee_rate !== undefined) {
      const r = Number(pay.overseas_fee_rate);
      if (Number.isFinite(r) && r >= 0 && r <= 0.5) dispatch.setSetting('overseas_fee_rate', String(r));
    }
    const w = pay.wechat || {};
    if (w.appid !== undefined) dispatch.setSetting('wechat_pay_appid', String(w.appid || '').trim());
    if (w.mchid !== undefined) dispatch.setSetting('wechat_pay_mchid', String(w.mchid || '').trim());
    if (w.serial !== undefined) dispatch.setSetting('wechat_pay_serial', String(w.serial || '').trim());
    if (w.apiv3) dispatch.setSetting('wechat_pay_apiv3', String(w.apiv3));
    const a = pay.alipay || {};
    if (a.appid !== undefined) dispatch.setSetting('alipay_appid', String(a.appid || '').trim());
    if (a.private_key) dispatch.setSetting('alipay_private_key', String(a.private_key));
    const aw = pay.airwallex || {};
    if (aw.client_id !== undefined) dispatch.setSetting('airwallex_client_id', String(aw.client_id || '').trim());
    if (aw.api_key) dispatch.setSetting('airwallex_api_key', String(aw.api_key));
    const st = pay.stripe || {};
    if (st.secret) dispatch.setSetting('stripe_secret', String(st.secret));
    if (st.publishable !== undefined) dispatch.setSetting('stripe_publishable', String(st.publishable || '').trim());
  }

  const { site } = req.body || {};
  if (site && typeof site === 'object') {
    if (site.title !== undefined) dispatch.setSetting('site_title', String(site.title).trim());
    if (site.intro !== undefined) dispatch.setSetting('site_intro', String(site.intro).trim());
    if (site.company !== undefined) dispatch.setSetting('site_company', String(site.company).trim());
    if (site.qrcode !== undefined) dispatch.setSetting('site_qrcode', String(site.qrcode).trim());
    if (site.wechat !== undefined) dispatch.setSetting('site_wechat', String(site.wechat).trim());
    if (site.phone !== undefined) dispatch.setSetting('site_phone', String(site.phone).trim());
    if (site.show_prices !== undefined) dispatch.setSetting('site_show_prices', site.show_prices ? '1' : '0');
    if (site.show_faq !== undefined) dispatch.setSetting('site_show_faq', site.show_faq ? '1' : '0');
  }

  if (allocation && typeof allocation === 'object') {    if (allocation.mode !== undefined) {
      if (!['ratio', 'fixed'].includes(allocation.mode)) return res.status(400).json({ error: '抽成模式只能是 ratio 或 fixed' });
      dispatch.setSetting('commission_mode', allocation.mode);
    }
    if (allocation.ratio !== undefined) {
      const r = Number(allocation.ratio);
      if (!Number.isFinite(r) || r < 0 || r > 0.9) return res.status(400).json({ error: '平台抽成比例需在 0-90% 之间' });
      dispatch.setSetting('commission_ratio', String(r));
    }
    if (allocation.deposit_ratio !== undefined) {
      const d = Number(allocation.deposit_ratio);
      if (!Number.isFinite(d) || d < 0 || d > 1) return res.status(400).json({ error: '定金比例需在 0-100% 之间' });
      dispatch.setSetting('deposit_ratio', String(d));
    }
  }

  if (robots !== undefined) {
    if (!Array.isArray(robots)) return res.status(400).json({ error: '机器人配置格式错误' });
    const clean = robots
      .map((r) => ({ name: String(r.name || '').trim() || '接单群', url: String(r.url || '').trim(), secret: String(r.secret || '').trim() }))
      .filter((r) => /^https?:\/\//.test(r.url));
    robot.setRobots(clean);
  }
  if (group_post_on_dispatch !== undefined) robot.setAutoPost(Boolean(group_post_on_dispatch));

  // AI 客服辅助：模型与联网搜索（api_key 留空保持原值，不回显）
  const { ai, search } = req.body || {};
  if (ai && typeof ai === 'object') {
    if (ai.base_url !== undefined) dispatch.setSetting('ai_base_url', String(ai.base_url).trim());
    if (ai.model !== undefined) dispatch.setSetting('ai_model', String(ai.model).trim() || 'deepseek-chat');
    if (ai.api_key) dispatch.setSetting('ai_api_key', String(ai.api_key).trim());
  }
  if (search && typeof search === 'object') {
    if (search.enabled !== undefined) dispatch.setSetting('search_enabled', search.enabled ? '1' : '0');
    if (search.base_url !== undefined) dispatch.setSetting('search_base_url', String(search.base_url).trim());
    if (search.api_key) dispatch.setSetting('search_api_key', String(search.api_key).trim());
  }

  if (params && typeof params === 'object') {
    for (const k of PARAM_KEYS) {
      if (params[k] !== undefined && params[k] !== '') {
        const n = Number(params[k]);
        if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: `参数 ${k} 不合法` });
        dispatch.setSetting(k, String(n));
      }
    }
  }

  if (Array.isArray(service_items)) {
    const upd = db.prepare('UPDATE service_items SET name = ?, base_price = ?, default_margin = ?, demo_required = ?, entries_json = ?, active = ?, price_updated_at = ? WHERE code = ?');
    for (const it of service_items) {
      if (!it.code) continue;
      upd.run(String(it.name || '').trim(), Number(it.base_price) || 0, Number(it.default_margin) || 0,
        it.demo_required === false ? 0 : 1,
        it.entries_json == null ? null : (typeof it.entries_json === 'string' ? it.entries_json : JSON.stringify(it.entries_json)),
        it.active === false ? 0 : 1, new Date().toISOString(), String(it.code));
    }
    dispatch.setSetting('prices_updated_at', new Date().toISOString());
  }

  const outParams = {};
  for (const k of PARAM_KEYS) outParams[k] = dispatch.getSetting(k, '');
  res.json({
    dispatch_strategy: dispatch.getSetting('dispatch_strategy', config.dispatchStrategy),
    robots: robot.getRobots(),
    group_post_on_dispatch: robot.autoPostOnDispatch(),
    sms_enabled: dispatch.getSetting('sms_enabled', '0') === '1',
    email_verify: dispatch.getSetting('email_verify', '0') === '1',
    morning_report: dispatch.getSetting('morning_report', '1') === '1',
    payment_accounts: paymentAccounts(),
    salary: salaryConfig(),
    salary_actual_total: db.prepare("SELECT COALESCE(SUM(salary),0) AS s FROM users WHERE status = 'active' AND role IN ('cs','finance','admin')").get().s,
    sms_webhook: dispatch.getSetting('sms_webhook', config.smsWebhook || ''),
    smtp: {
      host: dispatch.getSetting('smtp_host', config.smtp.host),
      port: Number(dispatch.getSetting('smtp_port', String(config.smtp.port)) || 465),
      secure: dispatch.getSetting('smtp_secure', config.smtp.secure ? '1' : '0') === '1',
      user: dispatch.getSetting('smtp_user', config.smtp.user),
      from: dispatch.getSetting('smtp_from', config.smtp.from),
      has_pass: Boolean(dispatch.getSetting('smtp_pass', config.smtp.pass)),
    },
    payment: {
      provider: dispatch.getSetting('pay_provider', 'mock'),
      env: dispatch.getSetting('pay_env', 'sandbox'),
      currency: dispatch.getSetting('pay_currency', 'CNY'),
      overseas_fee_rate: Number(dispatch.getSetting('overseas_fee_rate', '0.05')),
      callback_url: `${config.publicBaseUrl}/api/payments/callback`,
      wechat: {
        appid: dispatch.getSetting('wechat_pay_appid', ''),
        mchid: dispatch.getSetting('wechat_pay_mchid', ''),
        serial: dispatch.getSetting('wechat_pay_serial', ''),
        has_apiv3: Boolean(dispatch.getSetting('wechat_pay_apiv3', '')),
      },
      alipay: {
        appid: dispatch.getSetting('alipay_appid', ''),
        has_private_key: Boolean(dispatch.getSetting('alipay_private_key', '')),
      },
      airwallex: {
        client_id: dispatch.getSetting('airwallex_client_id', ''),
        has_api_key: Boolean(dispatch.getSetting('airwallex_api_key', '')),
      },
      stripe: {
        has_secret: Boolean(dispatch.getSetting('stripe_secret', '')),
        publishable: dispatch.getSetting('stripe_publishable', ''),
      },
    },
    params: outParams,
    allocation: allocationSettings(),
    site: siteSettings(),
    service_items: db.prepare('SELECT * FROM service_items ORDER BY id').all(),
    prices_updated_at: dispatch.getSetting('prices_updated_at', ''),
    ai: {
      base_url: dispatch.getSetting('ai_base_url', 'https://api.deepseek.com'),
      model: dispatch.getSetting('ai_model', 'deepseek-chat'),
      has_key: Boolean(dispatch.getSetting('ai_api_key', '')),
    },
    search: {
      enabled: dispatch.getSetting('search_enabled', '0') === '1',
      base_url: dispatch.getSetting('search_base_url', ''),
      has_key: Boolean(dispatch.getSetting('search_api_key', '')),
    },
  });
});

module.exports = router;
