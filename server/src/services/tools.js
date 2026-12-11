'use strict';
// 客服素材工具：多平台尺寸矩阵 + 海外多语言文案模板 + 图表速查 + 非标报价
const db = require('../db');
const { getSetting } = require('./dispatch');

const PLATFORMS = [
  {
    key: 'taobao', name: '淘宝 / 天猫', group: '国内电商',
    items: [
      { use: '商品主图', size: '800×800', note: '首图纯白底，2-5 张可放卖点' },
      { use: '详情页', size: '宽 750（高度自适应）', note: '单图 750×1000 左右' },
      { use: '活动 Banner', size: '1920×600', note: 'PC 大促顶部' },
      { use: '店铺 Logo', size: '200×200', note: '正方形，透明底' },
      { use: '主图视频', size: '1:1 或 3:4', note: '时长 9-30 秒' },
    ],
  },
  {
    key: 'jd', name: '京东', group: '国内电商',
    items: [
      { use: '商品主图', size: '800×800', note: '白底优先' },
      { use: '详情页', size: '宽 750', note: '' },
      { use: '活动页', size: '1920×480', note: '' },
    ],
  },
  {
    key: 'pdd', name: '拼多多', group: '国内电商',
    items: [
      { use: '商品主图', size: '750×750', note: '白底优先' },
      { use: '详情模块', size: '480×480', note: '模块化拼接' },
    ],
  },
  {
    key: 'douyin', name: '抖音商城', group: '国内电商',
    items: [
      { use: '商品主图', size: '800×800', note: '白底优先' },
      { use: '详情页', size: '宽 750', note: '' },
      { use: '直播贴片', size: '1080×1920', note: '9:16 竖版' },
    ],
  },
  {
    key: 'xhs', name: '小红书', group: '社媒 / 种草',
    items: [
      { use: '笔记配图', size: '1242×1660（3:4）', note: '竖版最佳' },
      { use: '商品主图', size: '1080×1080（1:1）', note: '' },
      { use: '封面图', size: '1242×1660', note: '标题字清晰可读' },
    ],
  },
  {
    key: 'amazon', name: '亚马逊', group: '海外电商',
    items: [
      { use: '主图', size: '2000×2000', note: '纯白底 RGB 255，无文字水印边框' },
      { use: '附图', size: '2000×2000', note: '可放场景与卖点' },
      { use: 'A+ 模块', size: '970×600', note: '模块化图文' },
      { use: '品牌旗舰店', size: '1500×600 / 1464×600', note: '头图与模块' },
    ],
  },
  {
    key: 'shopify', name: 'Shopify / 独立站', group: '海外电商',
    items: [
      { use: '产品图', size: '2048×2048', note: '正方形，支持缩放' },
      { use: 'Banner', size: '1600×600', note: '首屏横幅' },
    ],
  },
  {
    key: 'ebay', name: 'eBay', group: '海外电商',
    items: [{ use: '商品图', size: '1600×1600', note: '白底最佳' }],
  },
  {
    key: 'etsy', name: 'Etsy', group: '海外电商',
    items: [{ use: '商品图', size: '2000×2000', note: '正方形，多图展示' }],
  },
  {
    key: 'meta', name: 'Facebook / Instagram', group: '社媒 / 广告',
    items: [
      { use: '方形图', size: '1080×1080', note: '1:1' },
      { use: '竖版图', size: '1080×1350', note: '4:5' },
      { use: 'Story', size: '1080×1920', note: '9:16' },
    ],
  },
  {
    key: 'tiktok', name: 'TikTok', group: '社媒 / 广告',
    items: [{ use: '视频 / 封面', size: '1080×1920', note: '9:16 竖版' }],
  },
  {
    key: 'pinterest', name: 'Pinterest', group: '社媒 / 广告',
    items: [{ use: 'Pin 图', size: '1000×1500', note: '2:3' }],
  },
  {
    key: 'linkedin', name: 'LinkedIn', group: '社媒 / 广告',
    items: [{ use: '帖子图', size: '1200×627', note: '1.91:1' }],
  },
  {
    key: 'meituan', name: '美团 / 大众点评', group: '本地生活',
    items: [
      { use: '门店头图', size: '750×400', note: '' },
      { use: '商品图', size: '800×800', note: '' },
      { use: '套餐图', size: '750×750', note: '' },
    ],
  },
  {
    key: 'wechat', name: '微信生态', group: '本地生活',
    items: [
      { use: '公众号封面', size: '900×383（2.35:1）', note: '首条' },
      { use: '朋友圈图', size: '1080×1080', note: '1:1' },
      { use: '视频号封面', size: '1080×1260', note: '竖版' },
    ],
  },
];

// 海外多语言常用文案模板（标题 / 卖点 / CTA / 尺码 / 物流 / 保养 / 常见问答）
const MULTILANG = {
  en: {
    name: 'English 英文',
    blocks: [
      { key: 'title', label: '标题', text: 'Premium [Product Name] – [Key Feature] for [Use Case]' },
      { key: 'bullet', label: '卖点', text: '✔ [Benefit] – [Detail]\n✔ [Benefit] – [Detail]\n✔ Ships with [Accessory]' },
      { key: 'cta', label: '行动号召', text: 'Add to Cart | Buy Now' },
      { key: 'size', label: '尺码', text: 'Size: [S/M/L] | Please check the size chart before ordering.' },
      { key: 'shipping', label: '物流', text: 'Ships within 3–5 business days. Delivery times vary by destination.' },
      { key: 'care', label: '保养', text: 'Wipe with a soft, dry cloth. Avoid direct sunlight and harsh chemicals.' },
      { key: 'faq', label: '常见问答', text: 'Q: How long does shipping take?\nA: Usually 7–15 business days, depending on your location.' },
    ],
  },
  de: {
    name: 'Deutsch 德文',
    blocks: [
      { key: 'title', label: '标题', text: 'Premium [Produktname] – [Hauptmerkmal] für [Anwendungsfall]' },
      { key: 'bullet', label: '卖点', text: '✔ [Vorteil] – [Detail]\n✔ [Vorteil] – [Detail]\n✔ Inklusive [Zubehör]' },
      { key: 'cta', label: '行动号召', text: 'In den Warenkorb | Jetzt kaufen' },
      { key: 'size', label: '尺码', text: 'Größe: [S/M/L] | Bitte prüfen Sie vor der Bestellung die Größentabelle.' },
      { key: 'shipping', label: '物流', text: 'Versand innerhalb von 3–5 Werktagen. Die Lieferzeit kann je nach Zielort variieren.' },
      { key: 'care', label: '保养', text: 'Mit einem weichen, trockenen Tuch abwischen. Direkte Sonneneinstrahlung vermeiden.' },
      { key: 'faq', label: '常见问答', text: 'F: Wie lange dauert der Versand?\nA: In der Regel 7–15 Werktage, je nach Lieferort.' },
    ],
  },
  ja: {
    name: '日本語 日文',
    blocks: [
      { key: 'title', label: '标题', text: '【商品名】[特徴] – [用途]に最適' },
      { key: 'bullet', label: '卖点', text: '✔ [メリット] – [詳細]\n✔ [メリット] – [詳細]\n✔ [付属品]付き' },
      { key: 'cta', label: '行动号召', text: 'カートに入れる | 今すぐ購入' },
      { key: 'size', label: '尺码', text: 'サイズ：[S/M/L] ご注文前にサイズ表をご確認ください。' },
      { key: 'shipping', label: '物流', text: '3〜5営業日以内に発送します。配送日数は地域により異なります。' },
      { key: 'care', label: '保养', text: '柔らかい乾いた布で拭いてください。直射日光を避けてください。' },
      { key: 'faq', label: '常见问答', text: 'Q：配送にはどのくらいかかりますか？\nA：通常 7〜15 営業日です。' },
    ],
  },
  es: {
    name: 'Español 西班牙文',
    blocks: [
      { key: 'title', label: '标题', text: '[Nombre del producto] Premium – [Característica] para [Uso]' },
      { key: 'bullet', label: '卖点', text: '✔ [Beneficio] – [Detalle]\n✔ [Beneficio] – [Detalle]\n✔ Incluye [Accesorio]' },
      { key: 'cta', label: '行动号召', text: 'Añadir al carrito | Comprar ahora' },
      { key: 'size', label: '尺码', text: 'Talla: [S/M/L] | Consulte la tabla de tallas antes de comprar.' },
      { key: 'shipping', label: '物流', text: 'Envío en 3–5 días hábiles. El tiempo de entrega varía según el destino.' },
      { key: 'care', label: '保养', text: 'Limpie con un paño suave y seco. Evite la luz solar directa.' },
      { key: 'faq', label: '常见问答', text: 'P: ¿Cuánto tarda el envío?\nR: Normalmente de 7 a 15 días hábiles.' },
    ],
  },
};

// 图表选择指南：客服做报表/看板时按场景选型
const CHARTS = [
  { type: '柱状图', scene: '对比不同分类的数值大小', avoid: '时间趋势（用折线）', note: '纵轴从 0 开始，排序后更易读' },
  { type: '条形图', scene: '类目多、名称长（如门店、商品名）', avoid: '强调趋势', note: '按数值排序，取 Top N' },
  { type: '折线图', scene: '随时间变化的趋势', avoid: '无序分类对比', note: '时间轴等距，标注关键节点' },
  { type: '面积图', scene: '趋势 + 累计量级', avoid: '多组数据对比（易重叠）', note: '透明度叠加' },
  { type: '饼图 / 环形图', scene: '占比（≤5 类）', avoid: '分类过多、精确比较', note: '从大到小排序，标注百分比' },
  { type: '散点图', scene: '两个指标的关联性', avoid: '样本极少', note: '标注异常点' },
  { type: '热力图', scene: '交叉维度密度（时段×门店）', avoid: '精确读数', note: '色阶不超过 5 档' },
  { type: '漏斗图', scene: '转化流程（曝光→点击→下单）', avoid: '非顺序环节', note: '各阶段口径要一致' },
  { type: '仪表盘', scene: '单一 KPI 达成率', avoid: '多指标挤一张', note: '标注目标值与阈值' },
  { type: '甘特图', scene: '项目排期与进度', avoid: '简单任务清单', note: '标注里程碑' },
  { type: '组合图（柱+线）', scene: '两个量纲指标（销量+增长率）', avoid: '超过两个量纲', note: '左右轴分别标注单位' },
];

const CHART_RULES = [
  '一图一结论：标题直接写结论，不写「图 1」',
  '配色不超过 3 个主色，强调色只给重点数据',
  '必须标注单位与数据来源日期',
  '避免 3D、阴影、渐变底纹，避免双 Y 轴超过两个量纲',
  '同一份报表里图表类型保持一致（对比用柱、趋势用线）',
];

function round10(n) { return Math.round(Number(n) / 10) * 10; }
function round2(n) { return Math.round(Number(n) * 100) / 100; }

/**
 * 非标报价：基准价 × 规格系数（面积/页数比 ^0.8，限 0.5-4）× 复杂度 × 加急 1.3 × 数量折扣
 * 最低按基准价 60% 起；输出客户价 ±15% 区间、派单价与毛利。
 */
function quoteEstimate({ item_code, standard, actual, complexity = 1, urgent = false, overseas = false, qty = 1 }) {
  const item = db.prepare('SELECT * FROM service_items WHERE code = ? AND active = 1').get(String(item_code || ''));
  if (!item) return { error: '服务项不存在或已停用' };
  const std = Number(standard);
  const act = Number(actual);
  if (!(std > 0) || !(act > 0)) return { error: '标准规格与实际规格都要大于 0' };
  const qtyN = Math.max(1, Math.floor(Number(qty) || 1));
  const sizeFactor = Math.min(4, Math.max(0.5, Math.pow(act / std, 0.8)));
  const cx = Math.min(2.5, Math.max(0.5, Number(complexity) || 1));
  const qtyFactor = qtyN >= 10 ? 0.6 : qtyN >= 5 ? 0.7 : qtyN >= 2 ? 0.85 : 1;
  const base = item.base_price;
  let unit = base * sizeFactor * cx;
  if (urgent) unit *= 1.3;
  if (overseas) unit *= 1 + (Number(getSetting('overseas_fee_rate', '0.05')) || 0.05);
  unit = Math.max(base * 0.6, unit);
  const unitPrice = round10(unit);
  const total = round10(unitPrice * qtyN * qtyFactor);
  // 资金分配跟随系统设置（按比例抽成 / 按服务项固定毛利）
  const mode = getSetting('commission_mode', 'ratio');
  let margin;
  if (mode === 'fixed') {
    margin = round10(total * (base > 0 ? item.default_margin / base : 0.3));
  } else {
    const ratio = Math.min(0.9, Math.max(0, Number(getSetting('commission_ratio', '0.3')) || 0.3));
    margin = round10(total * ratio);
  }
  const dispatch = round10(total - margin);
  return {
    item: item.name,
    base_price: base,
    size_factor: round2(sizeFactor),
    complexity: cx,
    urgent: Boolean(urgent),
    overseas: Boolean(overseas),
    qty: qtyN,
    qty_factor: qtyFactor,
    unit_price: unitPrice,
    customer: total,
    customer_low: round10(total * 0.85),
    customer_high: round10(total * 1.15),
    margin,
    dispatch,
    note: '非标报价为评估区间（±15%），确认材质/工艺/交期后锁定；有效期 7 天；低于基准价 60% 按最低价执行。',
  };
}

function listSizes(platformKeys) {
  const keys = Array.isArray(platformKeys) ? platformKeys : String(platformKeys || '').split(',').map((s) => s.trim()).filter(Boolean);
  const selected = keys.length ? PLATFORMS.filter((p) => keys.includes(p.key)) : PLATFORMS;
  return { platforms: selected };
}

function matrixText(platformKeys) {
  const { platforms } = listSizes(platformKeys);
  const lines = [];
  for (const p of platforms) {
    lines.push(`【${p.name}】`);
    for (const it of p.items) lines.push(`- ${it.use}：${it.size}${it.note ? `（${it.note}）` : ''}`);
    lines.push('');
  }
  return lines.join('\n').trim();
}

function copywriting(lang) {
  const key = String(lang || 'en').toLowerCase();
  return MULTILANG[key] ? { lang: key, ...MULTILANG[key] } : { error: '不支持的语言', supported: Object.keys(MULTILANG) };
}

module.exports = { PLATFORMS, MULTILANG, CHARTS, CHART_RULES, listSizes, matrixText, copywriting, quoteEstimate };
