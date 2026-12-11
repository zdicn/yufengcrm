'use strict';
const express = require('express');
const db = require('../db');
const config = require('../config');
const notify = require('../services/notify');
const { getSetting } = require('../services/dispatch');

const router = express.Router();

function siteSettings() {
  return {
    title: getSetting('site_title', `${config.brandName} · 品牌与电商视觉服务`),
    intro: getSetting('site_intro', '品牌视觉、电商素材、文档数据与多平台物料，从报价到交付全程可查。'),
    company: getSetting('site_company', config.companyName),
    qrcode: getSetting('site_qrcode', '/cases/wechat-qr.jpg'),
    wechat: getSetting('site_wechat', ''),
    phone: getSetting('site_phone', ''),
    show_prices: getSetting('site_show_prices', '1') === '1',
    show_faq: getSetting('site_show_faq', '1') === '1',
  };
}

// 官网内容：服务项 / 案例 / FAQ / 联系方式，全部读后台同一份数据
router.get('/site', (req, res) => {
  const site = siteSettings();
  const services = db.prepare('SELECT code, name, category_code, base_price, demo_required FROM service_items WHERE active = 1 ORDER BY id')
    .all()
    .map((s) => ({ code: s.code, name: s.name, category: s.category_code, price_from: s.base_price, demo: Boolean(s.demo_required) }));
  const cases = db.prepare('SELECT id, title, category, industry, summary, tags, year, cover_color, image FROM cases WHERE featured = 1 ORDER BY sort, id DESC').all();
  const faqs = site.show_faq
    ? db.prepare(`SELECT id, title, content, category FROM kb_items WHERE public = 1 ORDER BY priority DESC, id LIMIT 12`).all()
    : [];
  res.json({
    brand: config.brandName,
    company: site.company,
    adminUrl: config.publicBaseUrl,
    site,
    services: site.show_prices ? services : services.map((s) => ({ ...s, price_from: null })),
    cases,
    faqs,
  });
});

// 留资 / 咨询：写入线索，并推送管理员企微
router.post('/inquiry', (req, res) => {
  const { name, contact, service, budget, message } = req.body || {};
  if (!name || !String(name).trim() || !contact || !String(contact).trim()) {
    return res.status(400).json({ error: '请填写称呼和联系方式' });
  }
  const info = db.prepare(`INSERT INTO inquiries (name, contact, service, budget, message, status, created_at) VALUES (?,?,?,?,?, 'new', ?)`)
    .run(String(name).trim().slice(0, 40), String(contact).trim().slice(0, 80),
      service ? String(service).slice(0, 60) : null, budget ? String(budget).slice(0, 40) : null,
      message ? String(message).slice(0, 1000) : null, new Date().toISOString());
  const admins = db.prepare(`SELECT id FROM users WHERE role = 'admin' AND status = 'active'`).all().map((r) => r.id);
  if (admins.length) {
    notify.enqueue(admins, {
      msgtype: 'textcard',
      textcard: {
        title: `【${config.brandName}】新咨询线索`,
        description: `称呼：${String(name).trim()}\n联系方式：${String(contact).trim()}\n意向：${service || '未选择'}\n预算：${budget || '未填'}\n备注：${(message || '').slice(0, 80)}`,
        url: `${config.publicBaseUrl}/#/content`,
        btntxt: '查看线索',
      },
    });
  }
  res.json({ ok: true, id: Number(info.lastInsertRowid) });
});

module.exports = router;
