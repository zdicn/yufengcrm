'use strict';
// 客服知识库（重构版）：结构化知识块 + 同义词扩展 + 意图加权 + 客户/订单上下文 + 三段式促单答案
const db = require('../db');
const { getSetting } = require('./dispatch');

const CATEGORIES = ['行业资料', '营销话术', '价格速查', '规格工艺', '常见问题'];

const INTENTS = {
  price: ['多少钱', '报价', '价格', '费用', '收费', '预算', '贵不贵', '怎么收'],
  objection: ['砍价', '太贵', '嫌贵', '觉得贵', '贵了', '便宜', '打折', '优惠', '降价', '对比', '考虑一下', '再看看'],
  spec: ['尺寸', '材质', '出血', '分辨率', 'dpi', '源文件', '格式', '印刷', '裁切', '留边'],
  process: ['流程', '多久', '周期', '几天', '步骤', '怎么走', '什么时候', '交期', '排期'],
  sales: ['催', '加急', '邀请', '看样', '签单', '成交', '不下单', '怎么回', '怎么说', '怎么报价', '客户说', '客户问'],
  faq: ['退', '改', '修改', '售后', '退款', '保修', '优惠期'],
};

const STAGE_OF = {  draft: '谈单', pending_confirm: '待定金', queued: '待接单', demo: '做初稿', demo_review: '看样',
  scoping: '定需求', producing: '制作', aftercare: '售后', closed: '售后', cancelled: '售后',
  refunded: '售后', disputed: '售后', on_hold: '待定金',
};

const STOPWORDS = new Set([
  '怎么', '什么', '如何', '多少', '为什', '可以', '能不', '能不', '是不', '问题', '客户',
  '一下', '这个', '那个', '我们', '你们', '他们', '现在', '需要', '应该', '么样', '的是',
  '了吗', '吧', '呢', '吗', '啊', '的', '了', '是', '我', '你', '他', '她', '它', '和', '与',
  '及', '或', '在', '有', '没', '不', '要', '能', '会', '说', '做', '用', '这', '那', '个',
]);

// 完整度检查：按客服促单所需的知识点清单，检查资料库覆盖情况
const REQUIRED_TOPICS = [
  { category: '行业资料', key: 'flow', title: '设计流程总览', keywords: ['流程', '怎么合作', '下单流程'] },
  { category: '行业资料', key: 'deliverables', title: '交付物清单', keywords: ['交付物', '给什么文件'] },
  { category: '行业资料', key: 'clients', title: '客户类型与案例', keywords: ['案例', '做过什么', '客户类型'] },
  { category: '行业资料', key: 'tables-ppt', title: '表格/PPT 服务范围', keywords: ['表格与ppt', '服务范围'] },
  { category: '行业资料', key: 'pricing', title: '计价惯例', keywords: ['计价', '按项目', '一口价'] },
  { category: '价格速查', key: 'logo', title: 'LOGO 参考价', keywords: ['logo'] },
  { category: '价格速查', key: 'poster', title: '海报参考价', keywords: ['海报'] },
  { category: '价格速查', key: 'vi', title: 'VI 参考价', keywords: ['vi'] },
  { category: '价格速查', key: 'pack', title: '包装参考价', keywords: ['包装'] },
  { category: '价格速查', key: 'illus', title: '插画/主视觉参考价', keywords: ['插画', '主视觉'] },
  { category: '价格速查', key: 'detail', title: '详情页参考价', keywords: ['详情页'] },
  { category: '价格速查', key: 'print', title: '菜单/名片参考价', keywords: ['菜单', '名片'] },
  { category: '价格速查', key: 'excel', title: 'Excel 表格制作参考价', keywords: ['表格制作', 'excel'] },
  { category: '价格速查', key: 'excel-polish', title: '表格美化参考价', keywords: ['表格美化'] },
  { category: '价格速查', key: 'ppt', title: 'PPT 定制参考价', keywords: ['ppt定制'] },
  { category: '价格速查', key: 'ppt-polish', title: 'PPT 美化参考价', keywords: ['ppt美化'] },
  { category: '价格速查', key: 'urgent', title: '加急与修改费', keywords: ['加急费', '修改费'] },
  { category: '价格速查', key: 'deposit', title: '定金尾款比例', keywords: ['定金比例', '尾款比例'] },
  { category: '营销话术', key: 'open', title: '开场报价话术', keywords: ['开场', '先问'] },
  { category: '营销话术', key: 'explain', title: '报价解释话术', keywords: ['报价解释', '值在哪', '为什么这么贵'] },
  { category: '营销话术', key: 'bargain', title: '砍价应对', keywords: ['砍价'] },
  { category: '营销话术', key: 'think', title: '考虑/再看看应对', keywords: ['考虑'] },
  { category: '营销话术', key: 'compare', title: '比价应对', keywords: ['比价', '同行'] },
  { category: '营销话术', key: 'deposit-remind', title: '催定金', keywords: ['催定金'] },
  { category: '营销话术', key: 'balance-remind', title: '催尾款', keywords: ['催尾款'] },
  { category: '营销话术', key: 'demo', title: '邀约看样', keywords: ['看样', '邀约'] },
  { category: '营销话术', key: 'feedback', title: '催修改意见', keywords: ['修改意见', '反馈'] },
  { category: '营销话术', key: 'refund-soothe', title: '退款安抚', keywords: ['安抚', '退款话术'] },
  { category: '营销话术', key: 'review', title: '好评与复购', keywords: ['好评', '复购', '转介绍'] },
  { category: '营销话术', key: 'word-ppt', title: '客户只有 Word 时', keywords: ['word', '一堆文字'] },
  { category: '规格工艺', key: 'bleed', title: '出血与分辨率', keywords: ['出血', '分辨率'] },
  { category: '规格工艺', key: 'color', title: '色彩模式与格式', keywords: ['cmyk', '色彩模式'] },
  { category: '规格工艺', key: 'size', title: '尺寸与安全区', keywords: ['安全区', '尺寸'] },
  { category: '规格工艺', key: 'naming', title: '文件命名与打包', keywords: ['命名', '打包'] },
  { category: '规格工艺', key: 'ppt-spec', title: 'PPT 交付规范', keywords: ['ppt交付', 'pptx'] },
  { category: '规格工艺', key: 'sheet-spec', title: '表格排版规范', keywords: ['表格排版', '打印区域'] },
  { category: '常见问题', key: 'copyright', title: '版权归属', keywords: ['版权', '著作权'] },
  { category: '常见问题', key: 'invoice', title: '发票与合同', keywords: ['发票', '合同'] },
  { category: '常见问题', key: 'payment', title: '付款方式', keywords: ['付款方式', '对公'] },
  { category: '常见问题', key: 'revision', title: '修改次数与售后', keywords: ['修改次数', '小修'] },
  { category: '常见问题', key: 'dispute', title: '争议处理', keywords: ['争议'] },
  { category: '常见问题', key: 'refund', title: '退款规则', keywords: ['退款'] },
  { category: '常见问题', key: 'ppt-extra', title: 'PPT 加页与改稿', keywords: ['加页', 'ppt改稿'] },
  { category: '常见问题', key: 'sheet-update', title: '表格数据更新', keywords: ['数据更新', '表格更新'] },
  { category: '行业资料', key: 'customer-tier', title: '客户分层与跟进节奏', keywords: ['客户分层', '跟进节奏'] },
  { category: '行业资料', key: 'ad-law', title: '违禁词与标题规范', keywords: ['违禁词', '极限词'] },
  { category: '价格速查', key: 'printing', title: '印刷加工参考价', keywords: ['印刷加工'] },
  { category: '规格工艺', key: 'platform-size', title: '平台尺寸规范', keywords: ['平台尺寸', '小红书', '抖音'] },
  { category: '规格工艺', key: 'print-craft', title: '常见印刷工艺', keywords: ['烫金', '覆膜'] },
  { category: '规格工艺', key: 'checklist', title: '交付前检查清单', keywords: ['检查清单'] },
  { category: '规格工艺', key: 'assets-license', title: '图片与字体授权', keywords: ['字体授权', '素材版权'] },
  { category: '常见问题', key: 'contract', title: '合同与条款', keywords: ['合同'] },
  { category: '常见问题', key: 'invoice2', title: '发票开具', keywords: ['开票', '税点'] },
  { category: '常见问题', key: 'loyalty', title: '老客户折扣与复购', keywords: ['老客户折扣'] },
  { category: '常见问题', key: 'complaint', title: '投诉处理流程', keywords: ['投诉'] },
  { category: '常见问题', key: 'acceptance', title: '交付验收与确认', keywords: ['验收'] },
  { category: '常见问题', key: 'privacy', title: '保密与隐私', keywords: ['保密'] },
  { category: '常见问题', key: 'source-mod', title: '源文件交付与二次修改', keywords: ['二次修改'] },
  { category: '营销话术', key: 'complaint-talk', title: '投诉安抚话术', keywords: ['投诉安抚'] },
  { category: '营销话术', key: 'accept-talk', title: '催验收话术', keywords: ['催验收'] },
  { category: '营销话术', key: 'repeat-talk', title: '老客复购话术', keywords: ['复购话术'] },
  { category: '营销话术', key: 'quote-talk', title: '报价单发送话术', keywords: ['报价单'] },
  // ---- 电商设计：商品图与多平台素材 ----
  { category: '行业资料', key: 'ecom-scope', title: '电商设计服务范围', keywords: ['电商设计'] },
  { category: '行业资料', key: 'ecom-flow', title: '电商素材交付流程', keywords: ['交付流程', '卖点梳理'] },
  { category: '价格速查', key: 'ecom-main', title: '商品主图报价', keywords: ['商品主图', '白底图'] },
  { category: '价格速查', key: 'ecom-detail', title: '电商详情页报价', keywords: ['详情页报价'] },
  { category: '价格速查', key: 'amz-price', title: '亚马逊素材报价', keywords: ['亚马逊素材', 'a+页面'] },
  { category: '价格速查', key: 'adapt-pack', title: '多平台适配包报价', keywords: ['适配包'] },
  { category: '规格工艺', key: 'cn-platform', title: '国内电商平台素材规范', keywords: ['国内电商平台'] },
  { category: '规格工艺', key: 'intl-platform', title: '海外电商平台素材规范', keywords: ['海外电商平台'] },
  { category: '规格工艺', key: 'social-ad', title: '社媒与广告素材规范', keywords: ['社媒', '广告素材'] },
  { category: '规格工艺', key: 'ecom-compliance', title: '商品图合规要点', keywords: ['合规要点', '主体占'] },
  { category: '规格工艺', key: 'multilang', title: '多语言素材规范', keywords: ['多语言'] },
  { category: '常见问题', key: 'shooting', title: '商品图拍摄', keywords: ['拍摄'] },
  { category: '常见问题', key: 'adapt-faq', title: '一套素材多平台适配', keywords: ['适配'] },
  { category: '常见问题', key: 'overseas', title: '海外平台素材合规', keywords: ['海外平台'] },
  { category: '营销话术', key: 'one-set-talk', title: '一套图发多平台话术', keywords: ['一套图'] },
  { category: '规格工艺', key: 'multilang-template', title: '多语言文案模板', keywords: ['多语言文案模板'] },
  { category: '规格工艺', key: 'size-matrix', title: '素材尺寸矩阵', keywords: ['尺寸矩阵'] },
  { category: '价格速查', key: 'multilang-price', title: '多语言包报价', keywords: ['多语言包'] },
  { category: '常见问题', key: 'en-assets', title: '英文素材怎么办', keywords: ['英文素材'] },
  { category: '营销话术', key: 'overseas-talk', title: '海外客户沟通要点', keywords: ['海外客户'] },
  // ---- 企业数据服务 ----
  { category: '行业资料', key: 'data-scope', title: '数据处理服务范围', keywords: ['数据处理'] },
  { category: '价格速查', key: 'data-clean', title: '数据整理报价', keywords: ['数据整理'] },
  { category: '价格速查', key: 'data-report', title: '数据报表报价', keywords: ['报表报价'] },
  { category: '价格速查', key: 'data-viz', title: '图表与看板报价', keywords: ['图表与看板', '看板报价'] },
  { category: '规格工艺', key: 'data-spec', title: '数据交付规范', keywords: ['数据交付'] },
  { category: '规格工艺', key: 'chart-guide', title: '图表选择指南', keywords: ['图表选择'] },
  { category: '常见问题', key: 'data-security', title: '数据安全与保密', keywords: ['数据安全'] },
  { category: '营销话术', key: 'dirty-data', title: '客户给一堆乱数据', keywords: ['乱数据'] },
  // ---- 设计品类体系 ----
  { category: '行业资料', key: 'design-map', title: '设计服务全景地图', keywords: ['设计服务全景', '品类'] },
  { category: '行业资料', key: 'material-vs-digital', title: '物料类与数字类差异', keywords: ['物料类'] },
  { category: '价格速查', key: 'brand-price', title: '品牌全案报价', keywords: ['品牌全案报价'] },
  { category: '价格速查', key: 'office-price', title: '名片与办公物料报价', keywords: ['办公物料报价'] },
  { category: '价格速查', key: 'brochure-price', title: '画册折页报价', keywords: ['画册折页'] },
  { category: '价格速查', key: 'menu-price', title: '菜单菜牌报价', keywords: ['菜单菜牌'] },
  { category: '价格速查', key: 'xbanner-price', title: '展架易拉宝报价', keywords: ['展架易拉宝'] },
  { category: '价格速查', key: 'sign-price', title: '门头招牌报价', keywords: ['门头招牌'] },
  { category: '价格速查', key: 'ip-price', title: 'IP 形象报价', keywords: ['ip形象'] },
  { category: '价格速查', key: 'media-price', title: '社媒素材报价', keywords: ['社媒素材'] },
  { category: '价格速查', key: 'h5-price', title: 'H5 与落地页报价', keywords: ['h5'] },
  { category: '价格速查', key: 'ui-price', title: '网页与 UI 报价', keywords: ['网页'] },
  { category: '规格工艺', key: 'material-size', title: '平面物料尺寸规范', keywords: ['平面物料尺寸'] },
  { category: '规格工艺', key: 'sign-spec', title: '门头招牌规范', keywords: ['门头招牌规范'] },
  { category: '规格工艺', key: 'brand-deliver', title: '品牌全案交付清单', keywords: ['品牌全案交付'] },
  { category: '常见问题', key: 'brand-scope', title: '品牌全案包含什么', keywords: ['品牌全案包含'] },
  { category: '常见问题', key: 'print-ready', title: '设计稿能直接印刷吗', keywords: ['直接印刷'] },
  { category: '常见问题', key: 'proof', title: '物料打样', keywords: ['打样'] },
  { category: '营销话术', key: 'poster-vi', title: '只做海报要不要做VI', keywords: ['只做一张海报'] },
  { category: '营销话术', key: 'material-talk', title: '物料加急与打样沟通', keywords: ['物料加急'] },
  // ---- 非标报价 ----
  { category: '规格工艺', key: 'nonstd-method', title: '非标报价方法', keywords: ['非标报价方法'] },
  { category: '常见问题', key: 'nonstd-faq', title: '非标规格能不能做', keywords: ['非标规格'] },
  { category: '营销话术', key: 'nonstd-talk', title: '客户要非标尺寸', keywords: ['非标尺寸'] },
];

function normalizeText(s) {
  return String(s || '').toLowerCase().replace(/\s+/g, '');
}

/** 资料库完整度：按知识点清单检查每条是否被覆盖 */
function coverage() {
  const items = db.prepare('SELECT * FROM kb_items').all();
  const categories = CATEGORIES.map((category) => {
    const topics = REQUIRED_TOPICS.filter((t) => t.category === category).map((t) => {
      const hit = items.find((it) => it.category === category
        && t.keywords.some((k) => normalizeText(`${it.title} ${it.content} ${it.asks || ''}`).includes(normalizeText(k))));
      return { ...t, covered: Boolean(hit), coveredBy: hit ? { id: hit.id, title: hit.title } : null };
    });
    const covered = topics.filter((t) => t.covered).length;
    return { category, total: topics.length, covered, missing: topics.filter((t) => !t.covered).map((t) => t.title), topics };
  });
  const total = categories.reduce((s, c) => s + c.total, 0);
  const covered = categories.reduce((s, c) => s + c.covered, 0);
  return { total, covered, missing: total - covered, percent: total ? Math.round((covered / total) * 100) : 0, categories, itemCount: items.length };
}

// ---------- 价格新鲜度 ----------
const PRICE_STALE_DAYS = 90;

function priceAge(item) {
  const at = item.reviewed_at || item.updated_at || item.created_at;
  const days = Math.floor((Date.now() - new Date(at).getTime()) / 86400_000);
  return { at, days };
}

/** 价格资料新鲜度：超过 90 天未确认的价格需复核 */
function priceFreshness() {
  const rows = db.prepare(`SELECT * FROM kb_items WHERE category = '价格速查' ORDER BY id`).all();
  const items = rows.map((r) => {
    const { at, days } = priceAge(r);
    return { id: r.id, title: r.title, updated_at: at, days, stale: days > PRICE_STALE_DAYS };
  });
  const pricesUpdatedAt = getSetting('prices_updated_at', '');
  return {
    staleDays: PRICE_STALE_DAYS,
    total: items.length,
    stale: items.filter((i) => i.stale).length,
    pricesUpdatedAt,
    items,
  };
}

function reviewPrice(id) {
  const item = getItem(id);
  if (!item) return { error: '资料不存在' };
  db.prepare('UPDATE kb_items SET reviewed_at = ?, updated_at = ? WHERE id = ?').run(nowIso(), nowIso(), id);
  return { item: getItem(id) };
}

const NEXT_ACTION = {  '谈单': '先确认需求与预算再报价；对方犹豫时用「同类案例 + 交付周期」建立信任，不要先降价。',
  '待定金': '催定金：「稿子按今天的报价锁价，今天付定金我们明天就排初稿」；收到后上传凭证确认到账。',
  '待接单': '任务已进抢单大厅，无需催客户；可同步「设计师正在匹配中」。',
  '做初稿': '初稿 24 小时内出，提前约定看稿时间：「明天下午 4 点给您看第一版」。',
  '看样': '邀约客户看样并收集修改意见；提醒本价含 2 次修改，超出需另议。',
  '定需求': '引导客户确认需求条目，同时催尾款：「尾款到账后 48 小时内出成品」。',
  '制作': '每 2 天同步一次进度，交付前确认验收方式与源文件交付。',
  '售后': '48 小时小修期内主动回访；完成后邀请好评与转介绍。',
};

function nowIso() { return new Date().toISOString(); }
function round2(n) { return Math.round(Number(n) * 100) / 100; }

// ---------- 基础表维护 ----------
function ensureChunks() {
  const pending = db.prepare(`SELECT * FROM kb_items i WHERE NOT EXISTS (SELECT 1 FROM kb_chunks c WHERE c.item_id = i.id)`).all();
  for (const item of pending) rebuildChunks(item);
}

function splitChunks(content) {
  const text = String(content || '').trim();
  if (!text) return ['（空）'];
  const parts = text.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1) return parts.length > 6 ? [parts.join('\n\n')] : parts;
  if (text.length <= 420) return [text];
  const sentences = text.split(/(?<=[。！？；])/);
  const chunks = [];
  let buf = '';
  for (const s of sentences) {
    if ((buf + s).length > 300 && buf) { chunks.push(buf); buf = s; }
    else buf += s;
  }
  if (buf) chunks.push(buf);
  return chunks.slice(0, 8);
}

function rebuildChunks(item) {
  db.prepare('DELETE FROM kb_chunks WHERE item_id = ?').run(item.id);
  const parts = splitChunks(item.content);
  const ins = db.prepare(`INSERT INTO kb_chunks (item_id, category, title, heading, content, intent, stage, audience, priority, created_at)
    VALUES (?,?,?,?,?,?,?,'customer',?,?)`);
  for (let i = 0; i < parts.length; i += 1) {
    ins.run(item.id, item.category, item.title, parts.length > 1 ? `${item.title}（${i + 1}/${parts.length}）` : item.title,
      parts[i], item.intent || null, item.stage || null, item.priority || 0, nowIso());
  }
}

function ensureSynonyms() {
  if (db.prepare('SELECT COUNT(*) AS c FROM kb_synonyms').get().c > 0) return;
  const rows = [
    ['报价', '价格,多少钱,费用,收费,预算'],
    ['砍价', '太贵,嫌贵,觉得贵,贵了,便宜,打折,优惠,降价'],
    ['考虑', '考虑一下,再看看,对比一下,研究一下,不着急'],
    ['定金', '订金,预付,首付'],
    ['尾款', '余款,尾数'],
    ['出血', '印刷,裁切,留边,出血线'],
    ['修改', '改稿,返工,调整,重做'],
    ['加急', '赶时间,快点,急单'],
    ['交期', '工期,多久,周期,几号交'],
  ];
  const ins = db.prepare('INSERT INTO kb_synonyms (canonical, aliases) VALUES (?,?)');
  for (const [c, a] of rows) ins.run(c, a);
}

// ---------- 检索 ----------
function expansion(question) {
  const q = String(question || '').toLowerCase();
  const terms = new Set();
  const words = q.match(/[a-z0-9]+/g) || [];
  words.forEach((w) => terms.add(w));
  const clean = q.replace(/[\s,，。；;、:：…？?！!"'“”]+/g, '');
  if (clean.length <= 6) terms.add(clean);
  for (let i = 0; i < clean.length - 1; i += 1) terms.add(clean.slice(i, i + 2));

  const syns = db.prepare('SELECT canonical, aliases FROM kb_synonyms').all();
  for (const row of syns) {
    const aliases = String(row.aliases || '').split(',').map((s) => s.trim()).filter(Boolean);
    if ([row.canonical, ...aliases].some((a) => a && q.includes(a.toLowerCase()))) {
      terms.add(row.canonical); // 只补规范词，别名不逐条扩散，避免热门类目被顶高
    }
  }
  return [...terms].filter((t) => t && t.length >= 1 && !STOPWORDS.has(t)).slice(0, 24);
}

function detectIntents(question) {
  const q = String(question || '');
  const found = [];
  for (const [intent, kws] of Object.entries(INTENTS)) {
    if (kws.some((k) => q.includes(k))) found.push(intent);
  }
  return found;
}

function priceChunks() {
  return db.prepare('SELECT * FROM service_items WHERE active = 1 ORDER BY id').all().map((it) => ({
    id: `price:${it.code}`,
    code: it.code,
    item_id: null,
    virtual: true,
    category: '价格速查',
    title: `${it.name}参考价`,
    heading: '服务项价格',
    content: `基准价 ${it.base_price} 元，默认毛利 ${it.default_margin} 元，派单价 ${round2(it.base_price - it.default_margin)} 元；${it.demo_required ? '需要先出 DEMO 样稿' : '无需 DEMO，直接定需求'}。`,
    intent: 'price',
    stage: '谈单',
    asks: '多少钱 报价 价格 费用 收费',
    tags: '报价 价格',
    priority: 1,
    hit_count: 0,
  }));
}

function snippet(text, terms, len = 160) {
  const t = String(text || '');
  let idx = -1;
  for (const term of terms) {
    const i = t.toLowerCase().indexOf(String(term).toLowerCase());
    if (i >= 0 && (idx < 0 || i < idx)) idx = i;
  }
  const start = idx > 30 ? idx - 30 : 0;
  return (start > 0 ? '…' : '') + t.slice(start, start + len).trim() + (t.length > start + len ? '…' : '');
}

function scoreChunk(chunk, terms, intents, stage) {
  const INTENT_WEIGHT = { price: 4, objection: 8, sales: 8, spec: 5, process: 5, faq: 5 };
  const asks = String(chunk.asks || '').toLowerCase();
  const title = String(chunk.title || '').toLowerCase();
  const heading = String(chunk.heading || '').toLowerCase();
  const tags = String(chunk.tags || '').toLowerCase();
  const content = String(chunk.content || '').toLowerCase();
  let score = 0;
  let hits = 0;
  for (const t of terms) {
    if (!t) continue;
    if (asks.includes(t)) { score += 4; hits += 1; }
    if (title.includes(t)) { score += 3; hits += 1; }
    if (tags.includes(t)) { score += 2.5; hits += 1; }
    if (heading.includes(t)) { score += 2; hits += 1; }
    if (content.includes(t)) { score += 1.5; hits += 1; }
  }
  if (intents.length && chunk.intent && intents.includes(chunk.intent)) {
    score += INTENT_WEIGHT[chunk.intent] || 5;
  }
  if (stage && chunk.stage === stage) score += 4;
  score += (chunk.priority || 0) * 0.5;
  score += Math.min(Math.log1p(chunk.hit_count || 0) * 0.5, 3);
  return { score, hits };
}

function retrieve(question, { stage, limit = 5 } = {}) {
  const terms = expansion(question);
  const intents = detectIntents(question);
  const rows = db.prepare(`
    SELECT c.*, i.tags, i.asks FROM kb_chunks c LEFT JOIN kb_items i ON i.id = c.item_id`).all();
  // 价格虚拟块：同一服务项已有手工价格资料（标签里带服务项代码）时不再重复生成
  const priceTags = new Set();
  for (const r of db.prepare(`SELECT tags FROM kb_items WHERE category = '价格速查'`).all()) {
    String(r.tags || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean).forEach((t) => priceTags.add(t));
  }
  const prices = priceChunks().filter((pc) => !priceTags.has(String(pc.code || '').toLowerCase()));
  const all = [...rows, ...prices];
  const scored = all
    .map((c) => {
      const { score, hits } = scoreChunk(c, terms, intents, stage);
      return { ...c, score, hits };
    })
    .filter((c) => c.hits > 0 && c.score >= 3)
    .sort((a, b) => b.score - a.score);
  // 同一标题只保留分数最高的一条（知识条目与价格虚拟块可能重名）
  const seen = new Set();
  const deduped = scored.filter((c) => {
    const key = String(c.title || '').trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const chunks = deduped
    .slice(0, limit)
    .map((c) => ({ ...c, snippet: snippet(c.content, terms) }));
  return { chunks, terms, intents };
}

// ---------- 列表 / CRUD ----------
function list({ q, category, limit = 200 } = {}) {
  if (q) {
    const { chunks } = retrieve(q, { limit });
    return chunks.map((c) => ({ ...c, id: c.item_id ? c.item_id : c.id }));
  }
  return db.prepare('SELECT * FROM kb_items WHERE (? IS NULL OR category = ?) ORDER BY id DESC LIMIT ?')
    .all(category || null, category || null, limit);
}

function getItem(id) {
  return db.prepare('SELECT * FROM kb_items WHERE id = ?').get(id);
}

function createItem({ category, title, content, tags, source, intent, stage, asks, priority, public: isPublic }, actor) {
  if (!title || !content) return { error: '标题和正文为必填' };
  if (!CATEGORIES.includes(category)) category = '行业资料';
  const info = db.prepare(`INSERT INTO kb_items (category, title, content, tags, source, intent, stage, asks, priority, public, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(category, String(title).trim(), String(content), tags || null,
      ['manual', 'web', 'ai'].includes(source) ? source : 'manual',
      intent || null, stage || null, asks || null, Number(priority) || 0, isPublic ? 1 : 0,
      actor ? actor.id : null, nowIso());
  const item = getItem(Number(info.lastInsertRowid));
  rebuildChunks(item);
  return { item };
}

function updateItem(id, { category, title, content, tags, intent, stage, asks, priority, public: isPublic }) {
  const item = getItem(id);
  if (!item) return { error: '资料不存在' };
  if (!title || !content) return { error: '标题和正文为必填' };
  if (!CATEGORIES.includes(category)) category = item.category;
  db.prepare(`UPDATE kb_items SET category=?, title=?, content=?, tags=?, intent=?, stage=?, asks=?, priority=?, public=?, updated_at=? WHERE id=?`)
    .run(category, String(title).trim(), String(content), tags || null, intent || null, stage || null,
      asks || null, Number(priority) || 0, isPublic === undefined ? item.public : (isPublic ? 1 : 0), nowIso(), id);
  rebuildChunks(getItem(id));
  return { item: getItem(id) };
}

function deleteItem(id) {
  db.prepare('DELETE FROM kb_chunks WHERE item_id = ?').run(id);
  db.prepare('DELETE FROM kb_items WHERE id = ?').run(id);
  return { ok: true };
}

function stageOfOrder(orderId) {
  const order = db.prepare('SELECT status FROM orders WHERE id = ?').get(Number(orderId));
  return order ? STAGE_OF[order.status] || '谈单' : undefined;
}

// ---------- 上下文 ----------
function buildContext({ customer_id, order_id } = {}) {  let customer = null;
  let order = null;
  if (order_id) {
    order = db.prepare(`SELECT o.*, c.name AS customer_name, c.industry AS customer_industry, s.name AS item_name
      FROM orders o LEFT JOIN customers c ON c.id=o.customer_id LEFT JOIN service_items s ON s.code=o.item_code
      WHERE o.id = ?`).get(Number(order_id));
    if (order) customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(order.customer_id);
  } else if (customer_id) {
    customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(customer_id));
  }
  const stage = order ? STAGE_OF[order.status] || '谈单' : '谈单';
  const nextAction = NEXT_ACTION[stage] || NEXT_ACTION['谈单'];
  const lines = [];
  if (customer) {
    const stat = db.prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(customer_price),0) AS total,
      (SELECT COUNT(*) FROM orders WHERE customer_id = ? AND status IN ('demo','scoping','producing')) AS active
      FROM orders WHERE customer_id = ?`).get(customer.id, customer.id);
    lines.push(`客户：${customer.name}${customer.company ? `（${customer.company}）` : ''}｜行业：${customer.industry || '未填'}｜历史订单 ${stat.orders} 单，累计 ¥${stat.total}，进行中 ${stat.active} 单`);
  }
  if (order) {
    lines.push(`订单：${order.order_no}｜${order.item_name} × ${order.qty}｜客户价 ¥${order.customer_price}，派单价 ¥${order.dispatch_price}｜状态 ${order.status}（${stage}）`);
  }
  return { customer, order, stage, nextAction, summary: lines.join('\n') };
}

// ---------- 问答 ----------
function aiConfig() {
  return {
    baseUrl: (getSetting('ai_base_url', 'https://api.deepseek.com') || '').replace(/\/+$/, ''),
    apiKey: getSetting('ai_api_key', ''),
    model: getSetting('ai_model', 'deepseek-chat'),
  };
}

function searchConfig() {
  return {
    enabled: getSetting('search_enabled', '0') === '1',
    baseUrl: (getSetting('search_base_url', '') || '').replace(/\/+$/, ''),
    apiKey: getSetting('search_api_key', ''),
  };
}

async function chat(messages, { json = true } = {}) {
  const cfg = aiConfig();
  if (!cfg.apiKey) throw new Error('未配置 AI 模型（系统设置 → AI 客服辅助）');
  const body = { model: cfg.model, messages, temperature: 0.2, max_tokens: 1400 };
  if (json) body.response_format = { type: 'json_object' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const call = async (payload) => {
      const resp = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error?.message || `模型接口 ${resp.status}`);
      return data.choices?.[0]?.message?.content || '';
    };
    try {
      return await call(body);
    } catch (e) {
      if (json && /response_format|json_object/i.test(String(e.message))) {
        delete body.response_format;
        return await call(body);
      }
      throw e;
    }
  } finally {
    clearTimeout(timer);
  }
}

async function webSearch(query) {
  const cfg = searchConfig();
  if (!cfg.enabled || !cfg.baseUrl) return [];
  const resp = await fetch(`${cfg.baseUrl}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: cfg.apiKey, query, max_results: 5 }),
  });
  const data = await resp.json();
  return Array.isArray(data.results) ? data.results : [];
}

function parseJson(text) {
  if (!text) return null;
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

function bumpHits(chunks) {
  for (const c of chunks) {
    if (typeof c.item_id === 'number') db.prepare('UPDATE kb_chunks SET hit_count = hit_count + 1 WHERE id = ?').run(c.id);
  }
}

function logAsk(actor, question, result) {
  const info = db.prepare(`INSERT INTO kb_ask_logs (user_id, question, mode, found, chunk_count, created_at) VALUES (?,?,?,?,?,?)`)
    .run(actor ? actor.id : null, String(question).slice(0, 300), result.mode || '', result.found ? 1 : 0,
      (result.sources || []).length, nowIso());
  return Number(info.lastInsertRowid);
}

/**
 * 客服促单问答：上下文（客户/订单阶段）+ 结构化资料检索 + AI 三段式答案。
 * 返回 {found, mode, answer:{customer, internal, next_action}, sources, caution, context, logId}
 */
async function ask(question, actor, { customer_id, order_id } = {}) {
  const q = String(question || '').trim();
  if (!q) return { error: '请输入问题' };
  const ctx = buildContext({ customer_id, order_id });
  const { chunks, intents } = retrieve(q, { stage: ctx.stage, limit: 5 });
  const cfg = aiConfig();

  let result;
  if (!cfg.apiKey) {
    result = {
      found: chunks.length > 0,
      mode: 'retrieval',
      answer: {
        customer: '',
        internal: chunks.slice(0, 3).map((c) => `《${c.title}》${c.snippet}`).join('\n'),
        next_action: ctx.nextAction,
      },
      sources: chunks.map((c) => ({ id: c.item_id || c.id, title: c.title, category: c.category, snippet: c.snippet, source: 'manual', virtual: Boolean(c.virtual) })),
      caution: '未配置 AI 模型：仅返回资料库检索结果，请客服自行整理发客户',
    };
  } else {
    const contextText = chunks.length
      ? chunks.map((c, i) => `【片段${i + 1}】《${c.title}》（${c.category}${c.stage ? `/${c.stage}` : ''}）\n${c.content}`).join('\n\n')
      : '（本机资料库无相关片段）';
    const system = `你是设计工作室的客服促单助手，帮助客服更快成交。严格遵守：
1. 只能依据【知识库片段】与【上下文】回答，绝不编造价格、周期、优惠。
2. customer：可直接发给客户的话，口语化，150 字内，不暴露内部毛利/派单价。
3. internal：给客服看的内部口径（价格/规则/风险），简短。
4. next_action：结合订单阶段的下一步促单动作，一句话。
5. found=true 仅当片段确实有依据；片段不足则 found=false，customer 里说明资料库暂无。
6. 输出 JSON：{"found":true|false,"customer":"...","internal":"...","next_action":"...","sources":[{"title":"片段标题","hint":"引用要点"}],"caution":"需核实提示，无则空"}`;
    const userPrompt = `【上下文】\n${ctx.summary || '（无客户/订单上下文）'}\n当前阶段：${ctx.stage}\n\n【知识库片段】\n${contextText}\n（片段结束）\n\n客服的问题：${q}\n\n按规则输出 JSON。`;

    try {
      const parsed = parseJson(await chat([
        { role: 'system', content: system },
        { role: 'user', content: userPrompt },
      ]));
      if (parsed && parsed.found && chunks.length) {
        result = {
          found: true,
          mode: 'kb',
          answer: {
            customer: String(parsed.customer || ''),
            internal: String(parsed.internal || ''),
            next_action: String(parsed.next_action || ctx.nextAction),
          },
          sources: (Array.isArray(parsed.sources) && parsed.sources.length
            ? parsed.sources.map((s) => ({ title: String(s.title || ''), hint: String(s.hint || ''), source: 'manual' }))
            : chunks.map((c) => ({ id: c.item_id || c.id, title: c.title, category: c.category, snippet: c.snippet, source: 'manual' }))),
          caution: String(parsed.caution || ''),
        };
      }
    } catch (e) {
      result = {
        found: chunks.length > 0,
        mode: 'retrieval',
        answer: {
          customer: '',
          internal: chunks.slice(0, 3).map((c) => `《${c.title}》${c.snippet}`).join('\n'),
          next_action: ctx.nextAction,
        },
        sources: chunks.map((c) => ({ id: c.item_id || c.id, title: c.title, category: c.category, snippet: c.snippet, source: 'manual' })),
        caution: `AI 模型暂不可用（${e.message}），以下为资料库检索结果`,
        aiError: e.message,
      };
    }

    if (!result) {
      // 联网兜底
      const sc = searchConfig();
      let web = null;
      if (sc.enabled && sc.baseUrl) {
        try {
          const results = await webSearch(q);
          if (results.length) {
            const webPrompt = `你是设计工作室的知识库整理助手。客服在本机资料库没查到，联网搜到了下面的资料。
可信度：本机资料库 > 网络搜索 > AI 自有知识。绝不能把低可信度伪装成高可信度。
输出 JSON：{"found":true,"customer":"直接发客户的话（开头注明来源，需核实）","internal":"内部口径","next_action":"下一步促单动作","sources":[{"title":"来源标题","url":"来源链接","hint":"要点"}],"caution":"需核实"}

网络检索结果：
${results.map((r, i) => `${i + 1}. ${r.title}\n${String(r.content || '').slice(0, 300)}\n${r.url || ''}`).join('\n\n')}

客服的问题：${q}`;
            web = parseJson(await chat([
              { role: 'system', content: '你是资料库整理助手，只按要求输出 JSON。' },
              { role: 'user', content: webPrompt },
            ]));
          }
        } catch { web = null; }
      }
      if (web && web.found) {
        result = {
          found: true,
          mode: 'web',
          need_verify: true,
          answer: {
            customer: String(web.customer || web.answer || ''),
            internal: String(web.internal || '联网资料，需核实后再用'),
            next_action: String(web.next_action || ctx.nextAction),
          },
          sources: (web.sources || []).map((s) => ({ title: String(s.title || ''), url: s.url || '', hint: String(s.hint || ''), source: 'web' })),
          caution: '内容来自网络搜索，需核实，不能直接当官方口径',
          draft: { category: '行业资料', title: q.slice(0, 40), content: String(web.customer || web.answer || ''), source: 'web', tags: '联网草稿' },
        };
      }
    }

    if (!result) {
      // AI 通用知识兜底
      try {
        const aiParsed = parseJson(await chat([
          { role: 'system', content: '你是客服助手，只按要求输出 JSON。' },
          { role: 'user', content: `客服的问题：${q}\n当前阶段：${ctx.stage}\n本机资料库没有相关资料。请给一段草稿参考，开头注明「以下内容来自 AI 通用知识，需核实，不能直接当官方口径」，不超过 150 字。输出 JSON：{"found":true,"customer":"...","internal":"...","next_action":"...","sources":[],"caution":"需核实"}` },
        ]));
        if (aiParsed && aiParsed.found) {
          result = {
            found: false,
            mode: 'ai',
            need_verify: true,
            answer: { customer: String(aiParsed.customer || ''), internal: String(aiParsed.internal || ''), next_action: String(aiParsed.next_action || ctx.nextAction) },
            sources: [],
            caution: '以下内容来自 AI 通用知识，需核实，不能直接当官方口径',
          };
        }
      } catch { result = null; }
    }

    if (!result) {
      result = {
        found: false, mode: 'none',
        answer: { customer: '', internal: '资料库里暂时没有这方面资料。', next_action: ctx.nextAction },
        sources: [],
        caution: '',
      };
    }
  }

  // 价格新鲜度提醒：引用了过期价格资料时提示复核
  try {
    const priceIds = [...new Set(chunks.filter((c) => c.category === '价格速查' && c.item_id).map((c) => c.item_id))];
    if (priceIds.length) {
      const rows = db.prepare(`SELECT * FROM kb_items WHERE id IN (${priceIds.map(() => '?').join(',')})`).all(...priceIds);
      const stale = rows.filter((r) => priceAge(r).days > PRICE_STALE_DAYS);
      if (stale.length) {
        result.caution = (result.caution ? result.caution + '；' : '')
          + `有 ${stale.length} 条价格资料超过 ${PRICE_STALE_DAYS} 天未更新（${stale.map((s) => s.title).join('、')}），建议核对最新报价`;
      }
    }
  } catch { /* 提醒失败不影响回答 */ }

  bumpHits(chunks);
  result.logId = logAsk(actor, q, result);
  result.context = { stage: ctx.stage, next_action: ctx.nextAction, summary: ctx.summary };
  return result;
}

// ---------- 统计 / 反馈 ----------
function stats(days = 30) {
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const rows = db.prepare('SELECT * FROM kb_ask_logs WHERE created_at >= ? ORDER BY id DESC').all(since);
  const total = rows.length;
  const hits = rows.filter((r) => r.found).length;
  const asked = new Map();
  const missed = new Map();
  for (const r of rows) {
    const key = r.question.slice(0, 80);
    asked.set(key, (asked.get(key) || 0) + 1);
    if (!r.found) missed.set(key, (missed.get(key) || 0) + 1);
  }
  const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([q, n]) => ({ question: q, count: n }));
  return {
    days,
    total,
    hits,
    hitRate: total ? Math.round((hits / total) * 100) : 0,
    topAsked: top(asked),
    topMissed: top(missed),
    helpful: rows.filter((r) => r.helpful === 1).length,
    unhelpful: rows.filter((r) => r.helpful === 0).length,
  };
}

function feedback(logId, helpful) {
  db.prepare('UPDATE kb_ask_logs SET helpful = ? WHERE id = ?').run(helpful ? 1 : 0, Number(logId));
  return { ok: true };
}

module.exports = {
  CATEGORIES, INTENTS, STAGE_OF, NEXT_ACTION, REQUIRED_TOPICS, coverage, PRICE_STALE_DAYS,
  ensureChunks, ensureSynonyms, rebuildChunks, stageOfOrder,
  retrieve, list, getItem, createItem, updateItem, deleteItem,
  ask, chat, webSearch, stats, feedback, aiConfig, searchConfig,
  priceFreshness, reviewPrice,
};
