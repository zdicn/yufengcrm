'use strict';
const { SERVICES, bySlug } = require('../data/services-content');

const BASE = 'https://yfdesigns.cc';

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

const CSS = `
*{box-sizing:border-box}
body{margin:0;background:#f4f0e8;color:#2b2b2b;font-family:"PingFang SC","Microsoft YaHei",sans-serif;line-height:1.75}
a{color:#8a6d3b;text-decoration:none}
.wrap{max-width:1040px;margin:0 auto;padding:0 24px}
header{background:#1e2a38;color:#f4f0e8}
header .wrap{display:flex;align-items:center;justify-content:space-between;height:64px}
.brand{font-size:19px;font-weight:700;color:#f4f0e8;letter-spacing:1px}
.brand em{font-style:normal;font-size:11px;opacity:.65;display:block;letter-spacing:.5px}
nav a{color:#cfd8e3;margin-left:22px;font-size:14px}
nav a.cta{color:#1e2a38;background:#d8c3a5;padding:8px 16px;border-radius:2px;font-weight:600}
.hero{padding:56px 0 40px;border-bottom:1px solid #e4dccd}
.crumb{font-size:12px;color:#8b8173;margin-bottom:14px}
h1{font-size:38px;line-height:1.25;margin:0 0 16px;color:#1e2a38;letter-spacing:1px}
.lead{font-size:17px;color:#5d564b;max-width:760px}
section{padding:44px 0;border-bottom:1px solid #e4dccd}
h2{font-size:24px;margin:0 0 18px;color:#1e2a38}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px}
.card{background:#fff;border:1px solid #e8e1d4;padding:18px;border-radius:4px}
.card b{display:block;color:#1e2a38;margin-bottom:6px}
.card p{margin:0;color:#6b6357;font-size:14px}
.steps{counter-reset:s;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px}
.step{background:#1e2a38;color:#f4f0e8;padding:18px;border-radius:4px}
.step:before{counter-increment:s;content:"0" counter(s);display:block;color:#d8c3a5;font-size:12px;letter-spacing:2px;margin-bottom:8px}
details{background:#fff;border:1px solid #e8e1d4;padding:14px 18px;border-radius:4px;margin-bottom:10px}
summary{cursor:pointer;font-weight:600;color:#1e2a38}
details p{margin:10px 0 0;color:#6b6357;font-size:14px}
.links a{display:inline-block;margin:6px 14px 6px 0;border-bottom:1px solid #cbb68f;padding-bottom:2px}
.cta-box{background:#1e2a38;color:#f4f0e8;padding:34px;border-radius:6px;display:flex;justify-content:space-between;align-items:center;gap:20px;flex-wrap:wrap}
.cta-box a{background:#d8c3a5;color:#1e2a38;padding:12px 22px;border-radius:2px;font-weight:700}
footer{padding:34px 0;color:#8b8173;font-size:13px}
footer a{color:#8a6d3b;margin-right:16px}
@media(max-width:720px){h1{font-size:30px}header .wrap{height:auto;padding:12px 0;flex-direction:column;gap:8px}nav a{margin:0 10px 0 0}}
`;

function layout({ title, description, keywords, canonical, body, jsonLd }) {
  return `<!DOCTYPE html><html lang="zh-CN"><head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}"/>
<meta name="keywords" content="${esc(keywords)}"/>
<meta name="robots" content="index,follow"/>
<link rel="canonical" href="${esc(canonical)}"/>
<meta property="og:title" content="${esc(title)}"/>
<meta property="og:description" content="${esc(description)}"/>
<meta property="og:type" content="website"/>
<meta property="og:url" content="${esc(canonical)}"/>
<script type="application/ld+json">${JSON.stringify(jsonLd || {})}</script>
<style>${CSS}</style>
</head><body>
<header><div class="wrap">
  <a class="brand" href="/">御风设计<em>YUFENG DESIGN</em></a>
  <nav><a href="/">首页</a><a href="/services">服务</a><a href="/portal">客户登录</a><a class="cta" href="/#contact">预约咨询</a></nav>
</div></header>
${body}
<footer><div class="wrap">
  <div>© 御风设计文化传播有限公司 · 杭州 / 上海 · 品牌视觉与电商设计</div>
  <div style="margin-top:8px"><a href="/">首页</a><a href="/services">全部服务</a><a href="/portal">客户登录</a><a href="https://io.yfdesigns.cc">员工后台</a></div>
</div></footer>
</body></html>`;
}

function renderIndex() {
  const cards = SERVICES.map((s) => `<div class="card"><b><a href="/services/${s.slug}">${esc(s.name)}</a></b><p>${esc(s.intro)}</p></div>`).join('');
  const body = `<main>
<div class="hero"><div class="wrap">
  <div class="crumb"><a href="/">首页</a> / 服务</div>
  <h1>设计服务</h1>
  <p class="lead">按业务场景拆分的服务项：品牌、包装、电商、画册、文档、数据与跨境视觉。每项服务都可单独报价，也可组合成项目。</p>
</div></div>
<section><div class="wrap"><div class="grid">${cards}</div></div></section>
<section><div class="wrap"><div class="cta-box"><div><h2 style="color:#f4f0e8;margin:0 0 6px">不确定选哪项？</h2><p style="margin:0;color:#cfd8e3">把需求发给我们，先确认范围与预算，再报价。</p></div><a href="/#contact">免费咨询</a></div></div></section>
</main>`;
  return layout({
    title: '设计服务｜品牌VI/包装/电商/画册/PPT/数据可视化｜御风设计',
    description: '御风设计服务列表：品牌VI与LOGO、包装设计、电商视觉、画册物料、PPT文档、数据可视化、亚马逊跨境设计。',
    keywords: '设计服务,品牌设计,包装设计,电商设计,画册设计,PPT定制,数据可视化',
    canonical: `${BASE}/services`,
    body,
    jsonLd: {
      '@context': 'https://schema.org', '@type': 'CollectionPage',
      name: '御风设计服务', url: `${BASE}/services`,
      hasPart: SERVICES.map((s) => ({ '@type': 'Service', name: s.name, url: `${BASE}/services/${s.slug}` })),
    },
  });
}

function renderService(slug) {
  const s = bySlug[slug];
  if (!s) return null;
  const includes = s.includes.map((x) => `<div class="card">${esc(x)}</div>`).join('');
  const steps = s.process.map((x) => `<div class="step">${esc(x)}</div>`).join('');
  const faq = s.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('');
  const related = (s.related || []).map((r) => (bySlug[r] ? `<a href="/services/${r}">${esc(bySlug[r].name)}</a>` : '')).join('');
  const body = `<main>
<div class="hero"><div class="wrap">
  <div class="crumb"><a href="/">首页</a> / <a href="/services">服务</a> / ${esc(s.name)}</div>
  <h1>${esc(s.h1)}</h1>
  <p class="lead">${esc(s.intro)}</p>
</div></div>
<section><div class="wrap"><h2>包含内容</h2><div class="grid">${includes}</div></div></section>
<section><div class="wrap"><h2>合作流程</h2><div class="steps">${steps}</div></div></section>
<section><div class="wrap"><h2>常见问题</h2>${faq}</div></section>
${related ? `<section><div class="wrap"><h2>相关服务</h2><div class="links">${related}</div></div></section>` : ''}
<section><div class="wrap"><div class="cta-box"><div><h2 style="color:#f4f0e8;margin:0 0 6px">需要 ${esc(s.name)}？</h2><p style="margin:0;color:#cfd8e3">先沟通需求与预算，确认交付范围后报价。</p></div><a href="/#contact">预约咨询</a></div></div></section>
</main>`;
  return layout({
    title: s.title,
    description: s.description,
    keywords: s.keywords,
    canonical: `${BASE}/services/${s.slug}`,
    body,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Service',
      name: s.name,
      serviceType: s.h1,
      description: s.description,
      url: `${BASE}/services/${s.slug}`,
      provider: { '@type': 'Organization', name: '御风设计文化传播有限公司', url: BASE },
      areaServed: ['杭州', '上海', '全国'],
      mainEntityOfPage: `${BASE}/services/${s.slug}`,
      ...(s.faq.length ? {
        mainEntity: s.faq.map(([q, a]) => ({
          '@type': 'Question', name: q,
          acceptedAnswer: { '@type': 'Answer', text: a },
        })),
      } : {}),
    },
  });
}

module.exports = { renderIndex, renderService, SERVICES };
