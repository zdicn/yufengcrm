'use strict';
const db = require('./db');
const { hashPassword } = require('./auth');
const dispatch = require('./services/dispatch');
const files = require('./services/files');
const taskposts = require('./services/taskposts');
const ordersSvc = require('./services/orders');

function nowIso() { return new Date().toISOString(); }
function iso(offsetMinutes) { return new Date(Date.now() + offsetMinutes * 60_000).toISOString(); }

const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function seedIfEmpty() {
  if (db.prepare('SELECT COUNT(*) AS c FROM users').get().c > 0) return;
  console.log('[seed] 初始化演示数据...');

  const insUser = db.prepare(`INSERT INTO users (username, password_hash, name, role, phone, status, created_at) VALUES (?,?,?,?,?, 'active', ?)`);
  insUser.run('admin', hashPassword('admin123'), '系统管理员', 'admin', '', nowIso());
  insUser.run('kefu01', hashPassword('123456'), '客服小王', 'cs', '', nowIso());
  const w1 = Number(insUser.run('jiedan01', hashPassword('123456'), '设计师张三', 'worker', '', nowIso()).lastInsertRowid);
  const w2 = Number(insUser.run('jiedan02', hashPassword('123456'), '设计师李四', 'worker', '', nowIso()).lastInsertRowid);
  const w3 = Number(insUser.run('jiedan03', hashPassword('123456'), '设计师王五', 'worker', '', nowIso()).lastInsertRowid);
  const cs1 = db.prepare("SELECT id FROM users WHERE username='kefu01'").get().id;
  const admin = db.prepare("SELECT id FROM users WHERE username='admin'").get().id;

  const insItem = db.prepare(`INSERT INTO service_items (code, name, category_code, base_price, default_margin, demo_required, entries_json) VALUES (?,?,?,?,?,?,?)`);
  insItem.run('LOGO', 'LOGO设计', 'PL', 300, 90, 1, JSON.stringify([
    { key: 'style', label: '风格偏好', usage: 'requirement' },
    { key: 'scene', label: '使用场景', usage: 'requirement' },
    { key: 'color', label: '色彩倾向', usage: 'requirement' },
  ]));
  insItem.run('POSTER', '海报设计', 'PL', 200, 60, 1, JSON.stringify([
    { key: 'size', label: '尺寸', usage: 'requirement' },
    { key: 'scene', label: '投放场景', usage: 'requirement' },
  ]));
  insItem.run('VI', 'VI基础设计', 'VI', 2000, 600, 1, JSON.stringify([
    { key: 'style', label: '品牌调性', usage: 'requirement' },
    { key: 'scene', label: '应用范围', usage: 'requirement' },
  ]));
  insItem.run('PACK', '包装设计', 'PL', 800, 240, 1, JSON.stringify([
    { key: 'material', label: '材质', usage: 'requirement' },
    { key: 'size', label: '尺寸', usage: 'requirement' },
  ]));
  insItem.run('XLS', 'Excel 表格制作', 'PL', 300, 90, 1, JSON.stringify([
    { key: 'usage', label: '表格用途', usage: 'requirement' },
    { key: 'rows', label: '数据量/行列数', usage: 'requirement' },
    { key: 'formula', label: '是否需要公式/透视表', usage: 'requirement' },
    { key: 'format', label: '交付格式（XLSX/PDF）', usage: 'requirement' },
  ]));
  insItem.run('XLS-POLISH', '表格美化', 'PL', 200, 60, 1, JSON.stringify([
    { key: 'rows', label: '数据量', usage: 'requirement' },
    { key: 'print', label: '是否打印/导出 PDF', usage: 'requirement' },
  ]));
  insItem.run('PPT', 'PPT 定制设计', 'PL', 800, 240, 1, JSON.stringify([
    { key: 'scene', label: '使用场景（汇报/招商/路演）', usage: 'requirement' },
    { key: 'pages', label: '页数', usage: 'requirement' },
    { key: 'style', label: '风格偏好', usage: 'requirement' },
  ]));
  insItem.run('PPT-POLISH', 'PPT 美化', 'PL', 300, 90, 1, JSON.stringify([
    { key: 'pages', label: '页数', usage: 'requirement' },
    { key: 'style', label: '风格偏好', usage: 'requirement' },
  ]));
  insItem.run('ECMAIN', '电商主图', 'PL', 300, 90, 1, JSON.stringify([
    { key: 'platform', label: '平台（淘宝/天猫/京东/抖音/亚马逊…）', usage: 'requirement' },
    { key: 'type', label: '白底图/场景图/创意图', usage: 'requirement' },
    { key: 'count', label: '数量', usage: 'requirement' },
    { key: 'cutout', label: '是否含抠图合成', usage: 'requirement' },
  ]));
  insItem.run('ECDETAIL', '电商详情页', 'PL', 800, 240, 1, JSON.stringify([
    { key: 'platform', label: '平台', usage: 'requirement' },
    { key: 'screens', label: '屏数', usage: 'requirement' },
    { key: 'selling', label: '核心卖点', usage: 'requirement' },
  ]));
  insItem.run('AMZ', '亚马逊素材（主图/A+）', 'PL', 600, 180, 1, JSON.stringify([
    { key: 'main', label: '主图数量', usage: 'requirement' },
    { key: 'aplus', label: 'A+ 页面套数', usage: 'requirement' },
    { key: 'lang', label: '语言（英/德/日…）', usage: 'requirement' },
  ]));
  insItem.run('SOCIAL', '多平台素材包', 'PL', 400, 120, 1, JSON.stringify([
    { key: 'platforms', label: '平台清单', usage: 'requirement' },
    { key: 'sizes', label: '尺寸需求', usage: 'requirement' },
    { key: 'lang', label: '语言', usage: 'requirement' },
  ]));
  insItem.run('DATA', '数据整理与清洗', 'PL', 400, 120, 0, JSON.stringify([
    { key: 'format', label: '文件格式（Excel/CSV）', usage: 'requirement' },
    { key: 'rows', label: '数据量', usage: 'requirement' },
    { key: 'rules', label: '清洗规则（去重/格式统一）', usage: 'requirement' },
    { key: 'deliver', label: '交付格式', usage: 'requirement' },
  ]));
  insItem.run('DATA-REPORT', '数据报表与透视', 'PL', 600, 180, 0, JSON.stringify([
    { key: 'source', label: '数据源', usage: 'requirement' },
    { key: 'dims', label: '筛选/汇总维度', usage: 'requirement' },
    { key: 'metrics', label: '指标口径', usage: 'requirement' },
  ]));
  insItem.run('DATA-VIZ', '图表与看板', 'PL', 800, 240, 1, JSON.stringify([
    { key: 'charts', label: '图表类型', usage: 'requirement' },
    { key: 'rows', label: '数据量', usage: 'requirement' },
    { key: 'dash', label: '是否需要看板', usage: 'requirement' },
    { key: 'deliver', label: '交付格式（Excel/PPT/BI）', usage: 'requirement' },
  ]));
  insItem.run('BRAND', '品牌全案', 'PL', 6000, 1800, 1, JSON.stringify([
    { key: 'industry', label: '行业与客群', usage: 'requirement' },
    { key: 'scope', label: '交付范围（定位/LOGO/VI/物料）', usage: 'requirement' },
    { key: 'cycle', label: '期望周期', usage: 'requirement' },
  ]));
  insItem.run('OFFICE', '名片与办公物料', 'PL', 300, 90, 1, JSON.stringify([
    { key: 'list', label: '物料清单（名片/信纸/工牌/信封）', usage: 'requirement' },
    { key: 'qty', label: '数量', usage: 'requirement' },
    { key: 'print', label: '是否含印刷', usage: 'requirement' },
  ]));
  insItem.run('BROCHURE', '画册折页', 'PL', 1200, 360, 1, JSON.stringify([
    { key: 'pages', label: '页数', usage: 'requirement' },
    { key: 'size', label: '开本（A4/A5/方形）', usage: 'requirement' },
    { key: 'bind', label: '装订方式', usage: 'requirement' },
    { key: 'print', label: '是否含印刷', usage: 'requirement' },
  ]));
  insItem.run('MENU', '菜单菜牌', 'PL', 600, 180, 1, JSON.stringify([
    { key: 'size', label: '尺寸（A4/A3/长条）', usage: 'requirement' },
    { key: 'pages', label: '页数/张数', usage: 'requirement' },
    { key: 'material', label: '材质（铜版/防水/木质）', usage: 'requirement' },
  ]));
  insItem.run('XBANNER', '展架易拉宝', 'PL', 200, 60, 1, JSON.stringify([
    { key: 'type', label: '类型（展架/易拉宝/背景板）', usage: 'requirement' },
    { key: 'size', label: '尺寸', usage: 'requirement' },
    { key: 'qty', label: '数量', usage: 'requirement' },
  ]));
  insItem.run('SIGN', '门头招牌', 'PL', 1500, 450, 1, JSON.stringify([
    { key: 'size', label: '尺寸（现场测量）', usage: 'requirement' },
    { key: 'material', label: '材质（亚克力/发光字/喷绘）', usage: 'requirement' },
    { key: 'install', label: '是否含安装', usage: 'requirement' },
  ]));
  insItem.run('ILLUS', '商业插画', 'PL', 500, 150, 1, JSON.stringify([
    { key: 'use', label: '用途', usage: 'requirement' },
    { key: 'count', label: '张数', usage: 'requirement' },
    { key: 'style', label: '风格', usage: 'requirement' },
  ]));
  insItem.run('IP', 'IP 形象设计', 'PL', 3000, 900, 1, JSON.stringify([
    { key: 'use', label: '用途（品牌/活动/吉祥物）', usage: 'requirement' },
    { key: 'style', label: '风格', usage: 'requirement' },
    { key: 'extend', label: '是否需要三视图与延展', usage: 'requirement' },
  ]));
  insItem.run('MEDIA', '社媒素材', 'PL', 200, 60, 1, JSON.stringify([
    { key: 'platform', label: '平台（小红书/公众号/视频号）', usage: 'requirement' },
    { key: 'count', label: '数量', usage: 'requirement' },
    { key: 'size', label: '尺寸', usage: 'requirement' },
  ]));
  insItem.run('H5', 'H5 / 落地页设计', 'PL', 1500, 450, 1, JSON.stringify([
    { key: 'pages', label: '页数', usage: 'requirement' },
    { key: 'scene', label: '使用场景', usage: 'requirement' },
    { key: 'dev', label: '是否含开发', usage: 'requirement' },
  ]));
  insItem.run('UI', '网页 / UI 设计', 'PL', 3000, 900, 1, JSON.stringify([
    { key: 'pages', label: '页面数', usage: 'requirement' },
    { key: 'device', label: '端（PC/移动/小程序）', usage: 'requirement' },
    { key: 'slice', label: '是否含切图标注', usage: 'requirement' },
  ]));
  db.prepare('UPDATE service_items SET price_updated_at = ? WHERE price_updated_at IS NULL').run(nowIso());

  const insCust = db.prepare(`INSERT INTO customers (name, company, contact, phone, industry, source, owner_id, created_at) VALUES (?,?,?,?,?,?,?,?)`);
  const c1 = Number(insCust.run('杭州云起科技', '杭州云起科技有限公司', '周先生', '13800000001', '科技互联网', '官网咨询', cs1, nowIso()).lastInsertRowid);
  const c2 = Number(insCust.run('上海晨鸣餐饮', '上海晨鸣餐饮管理有限公司', '陈女士', '13800000002', '餐饮美食', '老客户介绍', cs1, nowIso()).lastInsertRowid);
  const c3 = Number(insCust.run('深圳恒信电商', '深圳恒信电子商务有限公司', '刘经理', '13800000003', '电商零售', '电话拜访', cs1, nowIso()).lastInsertRowid);
  const c4 = Number(insCust.run('成都山谷茶舍', '成都山谷茶舍', '赵老板', '13800000004', '餐饮美食', '社群', cs1, nowIso()).lastInsertRowid);

  const file = files.saveBase64({ name: 'voucher.png', mime: 'image/png', data: PNG_1PX }, admin);

  const insOrder = db.prepare(`INSERT INTO orders (order_no, customer_id, item_code, qty, customer_price, dispatch_price, margin, description, status, cs_id, worker_id, due_at, demo_due_at, created_at, dispatched_at, claimed_at, aftercare_until, cancel_from)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const mk = (no, cust, item, qty, cp, dp, status, worker, due, extra = {}) => {
    const id = Number(insOrder.run(no, cust, item, qty, cp, dp, cp - dp, extra.desc || null, status, cs1, worker || null,
      due, extra.demoDue || null, iso(extra.createdOffset ?? -60 * 24), extra.dispatchedAt || null, extra.claimedAt || null,
      extra.aftercareUntil || null, extra.cancelFrom || null).lastInsertRowid);
    return id;
  };

  const o1 = mk('DG-261211-PL-001', c1, 'LOGO', 1, 300, 210, 'draft', null, iso(60 * 24 * 5), { createdOffset: -30 });
  const o2 = mk('DG-261211-PL-002', c2, 'POSTER', 2, 400, 280, 'pending_confirm', null, iso(60 * 24 * 3), { createdOffset: -120 });
  const o3 = mk('DG-261211-VI-001', c3, 'VI', 1, 2000, 1400, 'queued', null, iso(60 * 24 * 7), { createdOffset: -60 * 4, dispatchedAt: iso(-60 * 3) });
  const o4 = mk('DG-261211-PL-003', c1, 'LOGO', 1, 300, 210, 'demo', w1, iso(60 * 24 * 2), { createdOffset: -60 * 8, dispatchedAt: iso(-60 * 7), claimedAt: iso(-60 * 6) });
  const o5 = mk('DG-261211-PL-004', c4, 'PACK', 1, 800, 560, 'demo_review', w2, iso(60 * 24 * 4), { createdOffset: -60 * 12, dispatchedAt: iso(-60 * 11), claimedAt: iso(-60 * 10) });
  const o6 = mk('DG-261211-PL-005', c2, 'POSTER', 1, 200, 140, 'scoping', w3, iso(60 * 24 * 3), { createdOffset: -60 * 16, dispatchedAt: iso(-60 * 15), claimedAt: iso(-60 * 14) });
  const o7 = mk('DG-261211-PL-006', c3, 'LOGO', 1, 300, 210, 'producing', w1, iso(60 * 24 * 5), { createdOffset: -60 * 20, dispatchedAt: iso(-60 * 19), claimedAt: iso(-60 * 18) });
  const o8 = mk('DG-261211-PL-007', c4, 'PACK', 1, 800, 560, 'aftercare', w2, iso(-60 * 2), { createdOffset: -60 * 40, dispatchedAt: iso(-60 * 39), claimedAt: iso(-60 * 38), aftercareUntil: iso(60 * 36) });

  // 交付范围（报价前已量化，并由客户确认锁定）
  const insScope = db.prepare(`INSERT INTO order_scope_items (order_id, name, qty, unit, spec, format, revisions, created_at) VALUES (?,?,?,?,?,?,?,?)`);
  const seedScope = (oid, name, qty, unit, spec, format, rev) => {
    insScope.run(oid, name, qty, unit, spec, format, rev, iso(-60 * 24 * 6));
    db.prepare('UPDATE orders SET scope_locked_at = ?, scope_snapshot = ? WHERE id = ?')
      .run(iso(-60 * 24 * 5), JSON.stringify([{ name, qty, unit, spec, format, revisions: rev }]), oid);
  };
  seedScope(o1, 'LOGO 主标志设计', 1, '套', '含 3 个方向', 'AI/PNG', 2);
  seedScope(o2, '活动海报设计', 2, '张', '1080×1920', 'PSD/JPG', 2);
  seedScope(o3, 'VI 基础系统', 1, '套', '含 12 项基础应用', 'AI/PDF', 3);
  seedScope(o4, 'LOGO 设计', 1, '套', '含 3 个方向', 'AI/PNG', 2);
  seedScope(o5, '包装设计', 1, '套', '含刀版与效果图', 'AI/PDF', 3);
  seedScope(o6, '海报设计', 1, '张', '1080×1920', 'PSD/JPG', 2);
  seedScope(o7, 'LOGO 设计', 1, '套', '含 3 个方向', 'AI/PNG', 2);
  seedScope(o8, '包装设计', 1, '套', '含刀版与效果图', 'AI/PDF', 3);

  const insPay = db.prepare(`INSERT INTO payments (order_id, kind, amount, account, file_id, operator_id, created_at) VALUES (?,?,?,?,?,?,?)`);
  insPay.run(o3, 'deposit', 600, '微信收款码', file.id, cs1, iso(-60 * 3));
  insPay.run(o4, 'deposit', 90, '微信收款码', file.id, cs1, iso(-60 * 7));
  insPay.run(o5, 'deposit', 240, '微信收款码', file.id, cs1, iso(-60 * 11));
  insPay.run(o6, 'deposit', 60, '微信收款码', file.id, cs1, iso(-60 * 15));
  insPay.run(o7, 'deposit', 90, '微信收款码', file.id, cs1, iso(-60 * 19));
  insPay.run(o7, 'balance', 210, '微信收款码', file.id, cs1, iso(-60 * 10));
  insPay.run(o8, 'deposit', 240, '微信收款码', file.id, cs1, iso(-60 * 39));
  insPay.run(o8, 'balance', 560, '微信收款码', file.id, cs1, iso(-60 * 30));

  // 任务单：queued 的 o3 挂到抢单大厅
  db.prepare(`INSERT INTO task_posts (order_id, status, price, demo_due_at, due_at, created_at) VALUES (?, 'open', ?, ?, ?, ?)`)
    .run(o3, 1400, iso(60 * 23), iso(60 * 24 * 7 - 60 * 3), iso(-60 * 3));
  const tp3 = db.prepare('SELECT * FROM task_posts WHERE order_id = ?').get(o3);
  db.prepare('UPDATE task_posts SET card_text = ? WHERE id = ?').run(taskposts.buildCard(ordersSvc.getOrder(o3), tp3), tp3.id);

  const insSub = db.prepare(`INSERT INTO submissions (order_id, stage, link, note, user_id, created_at) VALUES (?,?,?,?,?,?)`);
  insSub.run(o5, 'demo', 'https://example.com/demo-pack-v1.png', '第一版 DEMO', w2, iso(-60 * 8));
  insSub.run(o6, 'demo', 'https://example.com/demo-poster-v1.png', '第一版 DEMO', w3, iso(-60 * 12));
  insSub.run(o7, 'final', 'https://example.com/logo-final.zip', '成品已交付', w1, iso(-60 * 6));
  insSub.run(o8, 'final', 'https://example.com/pack-final.zip', '成品已交付', w2, iso(-60 * 5));

  const insEntry = db.prepare(`INSERT INTO entries (order_id, key, label, usage, text, conf_customer_at, conf_customer_by, updated_at) VALUES (?,?,?,?,?,?,?,?)`);
  insEntry.run(o6, 'size', '尺寸', 'requirement', '1080×1920 竖版', iso(-60 * 13), cs1, iso(-60 * 13));
  insEntry.run(o6, 'scene', '投放场景', 'requirement', '朋友圈 + 门店海报', null, null, iso(-60 * 13));

  const insEvent = db.prepare(`INSERT INTO order_events (order_id, actor_id, actor_name, action, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?,?,?)`);
  insEvent.run(o1, cs1, '客服小王', '建单', null, 'draft', 'LOGO设计 × 1', iso(-30));
  insEvent.run(o2, cs1, '客服小王', '建单', null, 'draft', '海报设计 × 2', iso(-120));
  insEvent.run(o2, cs1, '客服小王', '状态推进', 'draft', 'pending_confirm', '报价确认，待客户付定金', iso(-110));
  insEvent.run(o3, cs1, '客服小王', '确认定金', 'pending_confirm', 'queued', '定金 ¥600 已到账', iso(-60 * 3));
  insEvent.run(o4, cs1, '客服小王', '确认定金', 'pending_confirm', 'queued', '定金 ¥90 已到账', iso(-60 * 7));
  insEvent.run(o4, w1, '设计师张三', '抢单', 'queued', 'demo', '任务金额 210', iso(-60 * 6));
  insEvent.run(o5, cs1, '客服小王', '确认定金', 'pending_confirm', 'queued', '定金 ¥240 已到账', iso(-60 * 11));
  insEvent.run(o5, w2, '设计师李四', '抢单', 'queued', 'demo', '任务金额 560', iso(-60 * 10));
  insEvent.run(o5, w2, '设计师李四', '交 DEMO', 'demo', 'demo', '', iso(-60 * 8));
  insEvent.run(o5, cs1, '客服小王', '状态推进', 'demo', 'demo_review', '客服已看过 DEMO，转交客户', iso(-60 * 7));
  insEvent.run(o6, cs1, '客服小王', '确认定金', 'pending_confirm', 'queued', '定金 ¥60 已到账', iso(-60 * 15));
  insEvent.run(o6, w3, '设计师王五', '抢单', 'queued', 'demo', '任务金额 140', iso(-60 * 14));
  insEvent.run(o6, w3, '设计师王五', '交 DEMO', 'demo', 'demo', '', iso(-60 * 12));
  insEvent.run(o6, cs1, '客服小王', '状态推进', 'demo', 'demo_review', '客服已看过 DEMO，转交客户', iso(-60 * 11));
  insEvent.run(o6, cs1, '客服小王', '状态推进', 'demo_review', 'scoping', '客户确认继续', iso(-60 * 10));
  insEvent.run(o7, cs1, '客服小王', '确认定金', 'pending_confirm', 'queued', '定金 ¥90 已到账', iso(-60 * 19));
  insEvent.run(o7, w1, '设计师张三', '抢单', 'queued', 'demo', '任务金额 210', iso(-60 * 18));
  insEvent.run(o8, cs1, '客服小王', '确认定金', 'pending_confirm', 'queued', '定金 ¥240 已到账', iso(-60 * 39));
  insEvent.run(o8, w2, '设计师李四', '抢单', 'queued', 'demo', '任务金额 560', iso(-60 * 38));

  const insCheck = db.prepare(`INSERT INTO cs_checks (order_id, checkpoint, result, user_id, created_at) VALUES (?,?,?,?,?)`);
  insCheck.run(o4, '定金确认', '已到账 90', cs1, iso(-60 * 7));
  insCheck.run(o8, '成品核对', '文件齐全，已交付客户', cs1, iso(-60 * 4));

  dispatch.setSetting('dispatch_strategy', 'least_load');
  dispatch.setSetting('max_active_tasks', '5');
  dispatch.setSetting('rr_pointer', '0');
  dispatch.setSetting('commission_mode', 'ratio');
  dispatch.setSetting('commission_ratio', '0.3');
  dispatch.setSetting('deposit_ratio', '0.3');

  // 客服知识库（演示）：结构化条目 = 分类 + 意图 + 阶段 + 同义问法 + 热度权重
  const insKb = db.prepare(`INSERT INTO kb_items (category, title, content, tags, intent, stage, asks, priority, source, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?, 'manual', ?, ?)`);
  const kb = [
    ['行业资料', '计价口径', '客户价 = 服务项单价 × 数量；派单价 = 客户价 − 毛利。LOGO 起步 300 元，海报 200 元起，VI 基础 2000 元起，包装 800 元起。加急单按客户价加收 30%。', '报价,毛利', 'price', '谈单', '多少钱,怎么收费,报价怎么算,费用', 5],
    ['行业资料', '常见品类与周期', 'LOGO 设计一般 3-5 个工作日；海报 1-2 天；VI 基础 7-10 天；包装 5-7 天。初稿 24 小时内出，客户看样后定需求。', '周期,交付', 'process', '谈单', '多久能交,几天出稿,交期,周期', 3],
    ['营销话术', '客户砍价应对', '先讲价值再谈价格：「这个价格包含初稿 + 2 次修改 + 源文件，我们不做低价转包」。客户坚持砍价时，可申请赠送一次应用延展（如名片、工牌），不直接降价。', '砍价,议价', 'objection', '谈单', '太贵了,能便宜点吗,打折,优惠,便宜点', 5],
    ['营销话术', '催定金话术', '「稿子按今天的报价锁价，今天付定金我们明天就排初稿；最近档期比较满，晚了要往后排 2-3 天。」不承诺打折，用排期制造紧迫感。', '催单,定金', 'sales', '待定金', '客户不付定金,催定金怎么说,怎么催单,不付钱', 5],
    ['营销话术', '催尾款话术', '「需求条目确认完就可以付尾款了，尾款到账后 48 小时内出成品；今天付的话，周五前能给您看终稿。」先给确定性时间，再提付款。', '催单,尾款', 'sales', '定需求', '客户不付尾款,尾款怎么催,开工条件', 4],
    ['营销话术', '邀约看样话术', '「初稿出来了，我发您看看，您重点看方向对不对，细节我们可以再调；本价含 2 次修改，今天定意见明天就能出第二版。」', '看样,邀约', 'sales', '看样', '怎么看样,邀约看稿,看稿怎么说,初稿', 4],
    ['营销话术', '客户比价应对', '不贬低同行，讲差异：「我们报价包含源文件与 48 小时免费小修，同行很多是只交图不交源文件。」用交付物和售后做锚点。', '比价,异议', 'objection', '谈单', '别家更便宜,同行报价,怎么比价,其他家', 3],
    ['营销话术', '客户说要考虑一下', '先认同再锁定：「可以，您最担心的是效果还是进度？我针对性地给您看两个同类案例。」给一个明确的下一步（发案例/约看样/定初稿时间），别让客户冷掉。', '异议,跟进', 'objection', '谈单', '考虑一下,再看看,对比一下,研究一下,不着急,回头再聊', 5],
    ['营销话术', '报价前必问：范围确认五问', '报价前必须问清 5 件事，缺一件不报价：① 交付物具体是哪几个（1 个 logo / 20 张主图 / 12 页菜单）；② 规格尺寸（1080×1920、A4、3 米×1 米）；③ 格式（只要 JPG，还是 PSD/AI 源文件）；④ 包含几次修改、超出怎么算；⑤ 交期与是否加急。客户任何一项说不清，先不报数字，改为「按 X 个文件 / 1 版方案报价，多退少补走变更单」。报价依据必须是可计数、可验收的交付物，不是「做好看点」「随便弄一下」。', '报价前,范围确认,五问', 'price', '谈单', '报价前问什么,怎么确认范围,客户说不清,范围怎么定', 5],
    ['价格速查', '为什么不能按抽象概念报价', '客户说「就简单做个 logo / 随便弄一下 / 先报个价」时，不要直接给数字。抽象描述无法估算工作量：报低了做不出来，报高了丢单，最后扯皮。正确做法是把抽象需求翻译成可计数交付物（几个文件、几页、什么尺寸格式、改几次），再按服务项单价×数量报价。话术：「为了不给您报错价，我先确认几个数：做几个文件、什么尺寸、要不要源文件、含几次修改？确认后 10 分钟内给您准确报价。」客户坚持先做：只报单文件/单方案起步价，并说明超出部分按变更单计费。', '抽象报价,报价风险,范围', 'price', '谈单', '随便做一个,很简单,先报个价,抽象需求', 5],
    ['营销话术', '付款后加量：变更单话术', '客户付款后要求扩大范围（如 1 个文件变全部文件），不要私下答应也不要硬拒绝：「您这个需求超出了我们锁定的交付范围（原范围：X 个文件）。我给您开一张变更单：新增 Y 个文件，补差价 ¥Z，确认付款后马上安排，工期按新范围顺延。」客户不认时，出示锁定记录（确认时间 + 截图），说明原报价只覆盖原范围；可给打包优惠，但必须走变更单入账，不能口头加量。', '变更单,加量,补差价', 'process', '定需求', '客户加需求,付款后加量,变更单怎么说', 5],
    ['价格速查', '补差价包含哪些费用', '补差价必须按费用构成填写，不能一笔糊涂账：① 设计追加：服务项单价 × 新增数量（计入设计师分成）；② 加急费：客户价 30% 或约定金额（计入设计师分成）；③ 超次修改：每次 100 元（计入设计师分成）；④ 打样费、⑤ 印刷/加工费、⑥ 外地运费：代收代付、实报实销，不计平台毛利、不进设计师分成，需注明供应商或快递单号；⑦ 其他：备注说明。原则：客户看到的每一笔补差都有名目，内部能分清「设计费」和「垫付成本」。', '补差价,运费,加工费,费用构成', 'price', '谈单', '补差价包含什么,运费谁出,加工费怎么算,外地运费', 5],
    ['营销话术', '客户说很简单随便做一个怎么回', '先接情绪再落到量化：「理解，您想要简洁一点的风格。为了报价准确，我确认下：做 1 个标志，还是标志+字体+名片一套？要不要源文件？含几次修改？」禁忌：不要回「行，先做」，也不要在没确认数量前承诺价格或工期。', '异议,抽象需求,话术', 'objection', '谈单', '很简单,随便做,不要复杂,简洁一点', 4],
    ['价格速查', 'LOGO 设计参考价', '单色标志 300-500 元；彩色标志 500-800 元；含字体设计与规范 800-1500 元。客户价含 2 次修改，超出每次 100 元。', '价格,LOGO', 'price', '谈单', 'logo多少钱,标志设计价格,logo报价', 2],
    ['价格速查', '海报设计参考价', '单张海报 200-300 元（1080×1920）；主视觉 + 延展 3 张 500-800 元；电商详情页按屏计价，每屏 150-200 元。', '价格,海报,POSTER', 'price', '谈单', '海报多少钱,主视觉价格,详情页价格', 2],
    ['规格工艺', '印刷文件要求', '印刷文件须 CMYK、300dpi、四周出血 3mm、文字转曲；线上用途用 RGB、72dpi 即可。交付时同时给源文件与预览图。', '印刷,出血', 'spec', '制作', '出血多少,分辨率,源文件格式,印刷要求', 3],
    ['常见问题', '定金与尾款', '定金默认客户价的 30%，到账后发单；尾款在需求确认后付清，尾款到账才进入制作。退款按取消时所在阶段计算参考额：待定金/待接单 100%，看样 90%，定需求 50%，制作中 20%。', '定金,尾款,退款', 'price', '待定金', '定金多少,尾款什么时候付,退款比例,能退吗', 4],
    ['常见问题', '修改次数与售后', '客户价默认含 2 次修改；结单后 48 小时内免费小修，超出范围另开新单。争议可发起，由管理员裁定。', '修改,售后', 'faq', '售后', '能改几次,售后多久,小修,修改次数', 3],
    ['常见问题', '加急与排期', '加急费为订单价的 30%，初稿压缩到 12 小时内；排期以定金到账时间为准，未付定金不锁档期。', '加急,排期', 'sales', '谈单', '能加急吗,最快多久,加急费,排期', 2],
    // ---- 完整度补齐：行业资料 ----
    ['行业资料', '设计流程总览', '谈单报价 → 付定金 → 派单出初稿（24h）→ 客户看样修改 → 定需求付尾款 → 制作 → 交付源文件 → 48h 小修 → 关单。每一步系统里都能查到状态。', '流程,合作', 'process', '谈单', '流程,怎么合作,下单流程,步骤', 4],
    ['行业资料', '交付物清单', 'LOGO：AI/PDF/PNG/JPG 预览 + 使用说明；海报：PSD/JPG/PDF；VI：规范手册 PDF + 源文件；包装：AI/PDF + 刀版。', '交付物,源文件', 'faq', '制作', '交付物,给什么文件,源文件', 3],
    ['行业资料', '客户类型与案例', '服务过餐饮茶饮、零售电商、科技互联网、教育培训；案例可发脱敏版，客户信息会打码。', '案例,行业', 'process', '谈单', '案例,做过什么行业,客户类型', 2],
    ['行业资料', '计价惯例', '按项目一口价，含 2 次修改；不按小时计费；大项目可分批报价；加急统一加收 30%。', '计价,报价', 'price', '谈单', '怎么计价,按项目,一口价', 3],
    // ---- 完整度补齐：价格速查 ----
    ['价格速查', 'VI 基础参考价', 'VI 基础 2000-5000 元；含标志规范、标准色、字体、名片/工牌/门头延展；不含多轮改版。', '价格,VI', 'price', '谈单', 'vi多少钱,vi价格,vi设计', 2],
    ['价格速查', '包装设计参考价', '包装 800-2000 元/款；含结构图与刀版；打样费另计。', '价格,包装,PACK', 'price', '谈单', '包装多少钱,包装价格', 2],
    ['价格速查', '插画与主视觉参考价', '插画 500-1500 元/张，按复杂度；商用授权另议。', '价格,插画,ILLUS', 'price', '谈单', '插画多少钱,主视觉价格', 2],
    ['价格速查', '菜单与名片参考价', '菜单 300-800 元/款；名片 150-300 元/款（双面）。', '价格,菜单,名片', 'price', '谈单', '菜单多少钱,名片价格', 2],
    ['价格速查', '加急费与修改费', '加急加收 30%（初稿 12 小时内）；超出 2 次修改每次 100 元；源文件随单交付。', '加急费,修改费', 'price', '谈单', '加急费,修改费,超次修改', 3],
    ['价格速查', '定金与尾款比例', '定金默认 30%，尾款 70%；大项目可 40/60；定金到账发单，尾款到账开工。', '定金比例,尾款比例', 'price', '待定金', '定金比例,尾款比例,首付多少', 4],
    // ---- 完整度补齐：营销话术 ----
    ['营销话术', '开场报价话术', '先问用途、预算和交期：「您主要用在哪、预算大概多少、什么时候要？」再给区间：「这个方向一般 300-800，含 2 次修改和源文件。」', '开场,报价', 'sales', '谈单', '开场,怎么报价,先问什么', 4],
    ['营销话术', '报价解释话术', '拆交付物：「这个价含初稿 + 2 次修改 + 源文件 + 48 小时小修，不是只交一张图。」', '报价解释,价值', 'objection', '谈单', '报价解释,值在哪,为什么这么贵', 3],
    ['营销话术', '催看样反馈话术', '「初稿发您了，您重点看方向对不对；今天给意见，明天出第二版。」', '看样,反馈', 'sales', '看样', '催反馈,看稿意见,初稿反馈', 4],
    ['营销话术', '退款安抚话术', '先接情绪：「理解您着急，我们按规则处理」；再给方案：按取消阶段退款（待定金/待接单 100%，看样 90%，定需求 50%，制作中 20%），不超规则承诺。', '退款,安抚', 'faq', '售后', '退款话术,安抚客户,取消订单', 3],
    ['营销话术', '好评与复购话术', '交付后：「这次合作顺利的话，方便给个好评吗？转介绍朋友首单送一次应用延展。」', '好评,复购', 'sales', '售后', '好评,复购,转介绍', 2],
    // ---- 完整度补齐：规格工艺 ----
    ['规格工艺', '色彩模式与文件格式', '印刷 CMYK 300dpi；线上 RGB 72dpi；源文件 AI/PSD/PDF；交付含预览 JPG。', '色彩,格式', 'spec', '制作', '色彩模式,文件格式,cmyk', 3],
    ['规格工艺', '尺寸与安全区', '海报 1080×1920，安全区四边留 80px；印刷四周出血 3mm；门头按实际尺寸 1:10 出图。', '尺寸,安全区', 'spec', '制作', '尺寸,安全区,门头尺寸', 2],
    ['规格工艺', '文件命名与打包', '命名「项目名_版本_日期」；交付 zip 含源文件、预览图、使用说明。', '命名,打包', 'spec', '制作', '命名,打包,交付格式', 1],
    // ---- 完整度补齐：常见问题 ----
    ['常见问题', '版权归属', '付清全款后客户取得商用使用权与源文件；著作权署名归设计方；转售或二次授权需另行约定。', '版权,授权', 'faq', '售后', '版权,著作权,源文件归谁', 4],
    ['常见问题', '发票与合同', '可开普票/专票（税点另议）；合同模板可发；对公转账签合同后执行。', '发票,合同', 'faq', '谈单', '发票,合同,开票', 2],
    ['常见问题', '付款方式', '微信/支付宝/对公转账；定金到账后发单，尾款到账后开工。', '付款,对公', 'faq', '待定金', '付款方式,怎么付款,对公', 2],
    ['常见问题', '争议处理', '争议期间主链冻结；由管理员裁定：继续 / 取消 / 退款，按阶段比例执行。', '争议,纠纷', 'faq', '售后', '争议,纠纷,投诉', 2],
    // ---- 表格 / PPT 制作 ----
    ['行业资料', '表格与 PPT 服务范围', 'Excel 表格制作与美化（数据录入、公式透视表、打印排版）；PPT 定制与美化（汇报、招商、路演、培训）；模板售卖。不承接纯动画视频与代码类需求。', '表格,PPT', 'process', '谈单', '表格能做吗,ppt能做吗,服务范围', 3],
    ['价格速查', 'Excel 表格制作报价（含公式）', '基础录入与排版 200-400 元/份；含公式、透视表、下拉联动 400-800 元；月度模板定制 800-1500 元。', '价格,表格,XLS', 'price', '谈单', '表格多少钱,excel报价,表格制作价格', 3],
    ['价格速查', '表格美化报价', '表格美化 200-400 元/份（10 表以内）；含打印区域与配色统一；数据量超 5000 行另议。', '价格,表格美化,XLS-POLISH', 'price', '谈单', '表格美化多少钱,美化报价', 2],
    ['价格速查', 'PPT 定制报价（含逻辑梳理）', '定制 800 元/套（10 页内），超页 60 元/页；含逻辑梳理、视觉设计、源文件与字体包。', '价格,PPT', 'price', '谈单', 'ppt多少钱,ppt报价,ppt定制价格', 4],
    ['价格速查', 'PPT 美化报价', '美化 300 元/套（10 页内），超页 30 元/页；客户提供内容，只做视觉统一。', '价格,PPT美化,PPT-POLISH', 'price', '谈单', 'ppt美化多少钱,美化价格', 3],
    ['规格工艺', 'PPT 交付规范', '16:9（1920×1080）；字体嵌入或提供字体包；图片 300dpi；交付 PPTX + PDF + 字体包；母版统一。', 'PPT,规范', 'spec', '制作', 'ppt尺寸,ppt规范,源文件格式', 3],
    ['规格工艺', '表格排版规范', '列宽统一、字号 10-12pt、冻结首行、设置打印区域、慎用合并单元格；交付 XLSX + PDF。', '表格,规范', 'spec', '制作', '表格规范,打印排版,表格字号', 3],
    ['常见问题', 'PPT 加页与改稿', '首稿含 2 次修改；加页按 60 元/页；结构性重做视为新单；客户临时换主题按新单报价。', 'PPT,加页', 'faq', '制作', 'ppt加页,ppt改稿,加页收费', 3],
    ['常见问题', '表格数据更新', '模板交付后数据更新 100 元/次；表结构或公式逻辑变更按新单。', '表格,更新', 'faq', '售后', '表格更新,数据更新收费', 2],
    ['营销话术', '客户只有 Word 怎么办', '先帮客户梳理大纲（3-5 个部分），确认逻辑再设计：「您把内容发我，我先整理成三级大纲给您确认，确认后 3 天出初稿。」报价含逻辑梳理。', 'PPT,Word', 'sales', '谈单', '只有word,一堆文字,帮我做ppt', 4],
    // ---- 全量补齐：合同/发票/平台/工艺/验收/版权 ----
    ['行业资料', '客户分层与跟进节奏', 'A 类（年预算 5 万以上/连锁品牌）每周跟进一次；B 类（单次 1-5 万）每两周；C 类（单次 1 万以下）按项目节点跟进；30 天无互动转沉默池，季度唤醒一次。', '客户分层,跟进', 'process', '谈单', '客户分层,怎么跟进,客户分类,跟进节奏', 3],
    ['行业资料', '违禁词与标题规范', '广告法禁用极限词（最、第一、顶级、100%、国家级）；医疗/教育/金融类需资质；平台标题建议 20 字内，含品牌词与品类词。', '违禁词,标题', 'faq', '制作', '违禁词,极限词,标题怎么写', 3],
    ['规格工艺', '平台尺寸规范', '小红书 3:4（1242×1660）；抖音 9:16（1080×1920）或 3:4（1080×1440）；朋友圈 1:1（1080×1080）；公众号封面 2.35:1（900×383）；美团门店头图 750×400、商品图 800×800；视频号封面 1080×1260。平台规则会调整，以官方最新为准。', '平台尺寸,小红书,抖音', 'spec', '制作', '小红书尺寸,抖音尺寸,朋友圈尺寸,公众号封面,美团图片', 3],
    ['规格工艺', '常见印刷工艺', '覆膜（哑膜/亮膜）、烫金/烫银、局部 UV、击凸、异形模切；报价按数量与工艺叠加，打样费另计。', '印刷工艺,烫金', 'spec', '制作', '烫金,覆膜,UV,印刷工艺', 2],
    ['规格工艺', '交付前检查清单', '尺寸/出血/色彩模式/字体转曲/图片分辨率/文字校对/文件命名/源文件打包，共 8 项；交付前逐项自检。', '检查清单,自检', 'spec', '制作', '检查清单,自检,交付前检查', 2],
    ['规格工艺', '图片与字体授权', '商用字体需授权（思源系列免费商用）；图库素材需购买授权；客户自备素材需客户确认版权，侵权责任由提供方承担。', '字体授权,素材版权', 'faq', '谈单', '字体授权,图片版权,素材版权,商用字体', 3],
    ['常见问题', '合同与条款', '合同含服务范围、交付物、周期、定金尾款、修改次数、版权归属与违约责任；可发模板；对公转账签合同后执行。', '合同,条款', 'faq', '谈单', '合同,条款,违约,签合同', 3],
    ['常见问题', '发票开具', '可开普票/专票，税点另议；需提供抬头与税号；开票周期 3-5 个工作日。', '发票,开票', 'faq', '待定金', '发票,开票,税点,抬头', 2],
    ['常见问题', '老客户折扣与复购', '二次合作 95 折；转介绍首单送一次应用延展；年度框架合作另议。', '老客户,复购', 'sales', '谈单', '老客户折扣,复购优惠,转介绍优惠', 3],
    ['常见问题', '投诉处理流程', '先安抚→记录问题与截图→2 小时内上报管理员→24 小时内给方案；不承诺超规则赔偿。', '投诉,差评', 'faq', '售后', '投诉,差评,客户生气', 3],
    ['常见问题', '交付验收与确认', '交付后 3 天内确认；逾期视为通过；验收通过后进入 48 小时小修期。', '验收,确认', 'process', '制作', '验收,确认交付,多久确认', 2],
    ['常见问题', '保密与隐私', '客户资料仅内部使用；案例展示打码；不向第三方泄露客户信息与成交价格。', '保密,隐私', 'faq', '售后', '保密,隐私,信息泄露', 2],
    ['常见问题', '源文件交付与二次修改', '源文件随单交付；后续用源文件改内容 100 元/次起；结构或风格变更按新单。', '源文件,二次修改', 'faq', '售后', '源文件,二次修改,后续改动', 3],
    ['价格速查', '印刷加工参考价', '名片 100 张 30-60 元；A4 单页 500 张 200-400 元；海报 500 张 300-600 元；烫金/UV 每项 +50-150 元；覆膜 +30-80 元。', '印刷加工,印刷', 'price', '谈单', '印刷多少钱,名片印刷,海报印刷价格', 2],
    ['营销话术', '投诉安抚话术', '「非常抱歉给您带来不便，我先记录问题，2 小时内给您答复方案。」先接情绪，不辩解，不承诺超规则赔偿。', '投诉安抚', 'faq', '售后', '投诉话术,安抚客户,道歉', 3],
    ['营销话术', '催验收话术', '「文件已发您，麻烦 3 天内确认；确认后进入 48 小时小修期，有问题随时找我。」', '催验收', 'sales', '制作', '催验收,确认话术,交付确认', 2],
    ['营销话术', '老客复购话术', '「上次的 VI 用着还顺手吗？年底活动物料可以提前排期，老客户 95 折，转介绍朋友首单送应用延展。」', '复购话术', 'sales', '售后', '复购话术,老客户回访,回访话术', 3],
    ['营销话术', '报价单发送话术', '「报价单已发您，含服务范围、交付物和周期；确认后今天付定金，明天就排初稿。」', '报价单', 'sales', '谈单', '报价单,发报价,报价确认', 3],
    // ---- 电商设计：商品图与多平台素材 ----
    ['行业资料', '电商设计服务范围', '电商主图（白底/场景/创意）、详情页、活动页、亚马逊主图与 A+、多平台素材适配、多语言排版；不含拍摄、模特与视频。', '电商,主图', 'process', '谈单', '电商能做吗,商品图,详情页', 3],
    ['行业资料', '电商素材交付流程', '需求与卖点梳理 → 初稿（24h）→ 看样修改 → 定稿 → 多平台尺寸适配 → 交付源文件；详情页先定结构再排版。', '流程,电商', 'process', '谈单', '电商流程,详情页流程,怎么交付', 2],
    ['价格速查', '商品主图报价', '白底图 30-80 元/张（含抠图）；场景图 150-400 元/张；创意/模特图另议；10 张以上可谈打包价。', '价格,主图,ECMAIN', 'price', '谈单', '主图多少钱,商品图价格,白底图报价', 4],
    ['价格速查', '电商详情页报价', '150-200 元/屏，5 屏起；含卖点梳理与排版；加急 +30%；多平台重排 +200 元/套。', '价格,详情页,ECDETAIL', 'price', '谈单', '详情页多少钱,详情页报价,详情页价格', 4],
    ['价格速查', '亚马逊素材报价', '主图 80-150 元/张（纯白底合规）；A+ 页面 600-1200 元/套（含模块排版与多语言）；Listing 图片包 5 张 500 元起。', '价格,亚马逊,AMZ', 'price', '谈单', '亚马逊多少钱,a+页面价格,亚马逊主图', 4],
    ['价格速查', '多平台适配包报价', '一套主图/详情页适配 5 个平台以内 +200 元/套；每增加一个平台 +50 元；多语言版本按语言数 ×100 元。', '价格,适配,SOCIAL', 'price', '谈单', '多平台适配,一套图多个平台,适配收费', 3],
    ['规格工艺', '国内电商平台素材规范', '淘宝/天猫主图 800×800（首图纯白底），详情页宽 750；京东主图 800×800；拼多多主图 750×750；抖音商城 800×800、详情 750；以平台最新规则为准。', '电商,国内平台', 'spec', '制作', '淘宝尺寸,天猫主图,京东尺寸,拼多多尺寸,抖音商城尺寸', 3],
    ['规格工艺', '海外电商平台素材规范', '亚马逊主图 2000×2000 纯白底（RGB 255）、无文字水印边框，A+ 模块 970×600；Shopify 2048×2048；eBay 1600×1600；Etsy 2000×2000；以平台最新规则为准。', '电商,海外平台', 'spec', '制作', '亚马逊尺寸,shopify尺寸,ebay尺寸,etsy尺寸', 3],
    ['规格工艺', '社媒与广告素材规范', 'Facebook/Instagram 1080×1080 或 1080×1350；TikTok 9:16（1080×1920）；Pinterest 1000×1500；LinkedIn 1200×627；广告图避免大段文字。', '社媒,广告', 'spec', '制作', 'facebook尺寸,instagram尺寸,tiktok尺寸,pinterest尺寸', 2],
    ['规格工艺', '商品图合规要点', '亚马逊：纯白背景、主体占画面 85%、无文字/水印/边框、不得拼接；国内：首图建议白底，卖点文字放第 2-5 张；多语言图片避免中文水印。', '合规,商品图', 'spec', '制作', '主图合规,白底要求,主体占比', 3],
    ['规格工艺', '多语言素材规范', '英文/德文/日文/西语排版；文案长度差异大（德语偏长），预留 20% 空间；字体需商用授权；数字与单位按目标国习惯。', '多语言,排版', 'spec', '制作', '多语言,英文排版,日语排版', 2],
    ['常见问题', '商品图需要拍摄吗', '不提供拍摄与模特；提供抠图、合成、场景图与创意图；需要实拍可推荐合作摄影，费用另计。', '拍摄,实拍', 'faq', '谈单', '要拍摄吗,实拍图,模特图', 3],
    ['常见问题', '一套素材怎么适配多平台', '主图统一白底出母版，再按各平台尺寸重排并做合规检查（文字/水印/比例）；适配包 +200 元/套（5 平台内）。', '适配,多平台', 'faq', '谈单', '一套图多个平台,多平台适配,尺寸不一致', 3],
    ['常见问题', '海外平台素材合规', '不用中文水印；尺码/认证/物流时效不承诺；价格币种与单位按站点；广告文案避免绝对化用语。', '海外,合规', 'faq', '制作', '海外合规,亚马逊合规,英文文案', 3],
    ['营销话术', '客户问一套图发多平台', '「可以，主图我们按白底出母版，再适配到各平台尺寸，合规检查一起做；适配包 200 元/套（5 平台内），多语言按语言数加。」', '多平台,话术', 'sales', '谈单', '一套图发多个平台,多平台素材,能适配吗', 4],
    // ---- 海外多语言包 & 尺寸矩阵 ----
    ['规格工艺', '多语言文案模板（英/德/日/西）', '英/德/日/西常用电商文案：标题、卖点、CTA、尺码、物流、保养、FAQ；完整模板在「素材工具 → 多语言文案」，可一键复制。', '多语言,文案', 'spec', '制作', '英文文案,多语言模板,德语文案,日语文案', 3],
    ['规格工艺', '素材尺寸矩阵', '淘宝/天猫、京东、拼多多、抖音商城、小红书、亚马逊、Shopify、eBay、Etsy、FB/IG、TikTok、Pinterest、LinkedIn、美团、微信生态的常用尺寸清单；完整矩阵在「素材工具 → 尺寸矩阵」，可复制导出。', '尺寸,矩阵', 'spec', '制作', '尺寸矩阵,多平台尺寸,素材清单', 3],
    ['价格速查', '多语言包报价', '适配包含 1 个语种；每增加 1 个语种 +100 元（整套详情页/主图）；母语校对另计；翻译按字数另议；报价币种用 USD/EUR 时按汇率折算。', '价格,多语言', 'price', '谈单', '多语言报价,英文素材多少钱,语种加价', 3],
    ['常见问题', '客户要英文素材怎么办', '用多语言模板出英文版（英/德/日/西），排版同步适配海外尺寸；正式投放建议母语校对，另计费用；不承诺平台审核通过。', '英文素材,海外', 'faq', '谈单', '英文素材,海外客户,多语言怎么办', 3],
    ['营销话术', '海外客户沟通要点', '回复用简洁英文 + 尺寸单位（cm/inch）+ 明确时区；报价给 USD/EUR；不承诺清关时效；素材交付源文件与 PDF。', '海外,沟通', 'sales', '谈单', '海外客户怎么聊,英文沟通,时区', 3],
    // ---- 企业数据服务：整理/筛选/透视/图表 ----
    ['行业资料', '数据处理服务范围', '数据整理与清洗（去重、格式统一、字段规范）、筛选与透视、图表与看板（Excel 仪表盘 / PPT 报表 / BI）；不做爬虫、不做数据造假。', '数据,整理', 'process', '谈单', '数据整理能做吗,数据处理,透视表', 3],
    ['价格速查', '数据整理报价', '基础整理 200-500 元/份（5000 行内）；清洗去重 + 格式统一 500-1000 元；超 5 万行或跨表关联另议。', '价格,数据整理', 'price', '谈单', '数据整理多少钱,清洗报价,整理多少钱', 3],
    ['价格速查', '数据报表报价', '400-800 元/份，含 3-5 个筛选维度和汇总指标；动态透视看板 1200 元起；按口径复杂程度上浮。', '价格,报表', 'price', '谈单', '报表多少钱,透视表报价,汇总多少钱', 3],
    ['价格速查', '图表与看板报价', '单张图表 100-200 元；Excel 仪表盘 800-1500 元；Power BI/在线看板 3000 元起（含数据源对接）。', '价格,图表', 'price', '谈单', '图表多少钱,看板报价,仪表盘价格', 3],
    ['规格工艺', '数据交付规范', '原始数据单独备份、字段说明、清洗规则记录、版本号命名；敏感字段脱敏；交付 XLSX + PDF 说明；不覆盖客户原始文件。', '数据,交付', 'spec', '制作', '数据交付,字段说明,脱敏', 3],
    ['规格工艺', '图表选择指南', '对比用柱/条形图，趋势用折线，占比用饼图（≤5 类），相关用散点，转化用漏斗，KPI 用仪表盘；一图一结论、配色≤3 主色、标注单位。完整指南在「素材工具 → 图表速查」。', '图表,规范', 'spec', '制作', '图表怎么选,柱状图还是折线,图表类型', 3],
    ['常见问题', '数据安全与保密', '客户数据本地处理、不上传公网；可签保密协议（NDA）；交付后不留存副本；员工账号权限隔离。', '数据,保密', 'faq', '谈单', '数据安全,保密协议,数据泄露', 3],
    ['营销话术', '客户给一堆乱数据', '「先发一份样例和字段说明，我评估清洗量后给您报价；分两步走：先清洗出干净数据，再做报表和图表，避免边做边改。」', '数据,话术', 'sales', '谈单', '数据很乱,一堆表格,帮我整理', 4],
    // ---- 设计品类补全：品牌/物料/数字/插画IP ----
    ['行业资料', '设计服务全景地图', '品牌类（LOGO/VI/品牌全案）、平面物料（海报/画册/菜单/展架/门头/包装/办公物料）、数字类（电商主图/详情页/社媒/H5/网页UI）、插画与 IP、文档与数据（PPT/Excel/数据）。', '品类,地图', 'process', '谈单', '设计服务有哪些,品类,能做什么设计', 4],
    ['行业资料', '物料类与数字类交付差异', '物料类要印刷文件（CMYK、出血 3mm、文字转曲）并确认材质工艺，大批量建议打样；数字类用 RGB，按平台尺寸交付；两者源文件都要给客户。', '物料,印刷', 'spec', '谈单', '物料类,印刷文件,数字类区别', 3],
    ['价格速查', '品牌全案报价', '6000-20000 元；含品牌定位、LOGO、VI 基础、3 件应用物料；周期 3-4 周；不含商标注册与拍摄。', '价格,品牌,BRAND', 'price', '谈单', '品牌全案多少钱,品牌设计报价,vi全案', 4],
    ['价格速查', '名片与办公物料报价', '设计 300-800 元/套（名片/信纸/工牌/信封）；印刷另计；多物料打包按件折。', '价格,物料,OFFICE', 'price', '谈单', '名片多少钱,办公物料报价,信纸工牌', 3],
    ['价格速查', '画册折页报价', '排版 200-400 元/页；三折页 500-1000 元/款；印刷另计；含 2 次修改。', '价格,画册,BROCHURE', 'price', '谈单', '画册多少钱,折页报价,宣传册价格', 3],
    ['价格速查', '菜单菜牌报价', '菜单设计 300-800 元/份；长条/异形菜单 500 起；菜牌按张计；印刷另计。', '价格,菜单,MENU', 'price', '谈单', '菜单多少钱,菜牌设计,菜单报价', 3],
    ['价格速查', '展架易拉宝报价', '展架/易拉宝设计 150-300 元/张；背景板按面积；印刷与安装另计。', '价格,展架,XBANNER', 'price', '谈单', '展架多少钱,易拉宝报价,背景板', 3],
    ['价格速查', '门头招牌报价', '门头设计 + 效果图 1500-5000 元；发光字/亚克力制作与安装另计；需现场测量。', '价格,门头,SIGN', 'price', '谈单', '门头多少钱,招牌设计,发光字', 3],
    ['价格速查', 'IP 形象报价', 'IP/吉祥物设计 3000-8000 元；含三视图与 2 个表情；延展与动效另计。', '价格,IP', 'price', '谈单', 'ip形象多少钱,吉祥物设计,ip报价', 3],
    ['价格速查', '社媒素材报价', '小红书/公众号/视频号素材 50-100 元/张，10 张起；一套 9 宫格 600-900 元。', '价格,社媒,MEDIA', 'price', '谈单', '社媒素材多少钱,小红书配图,公众号封面', 3],
    ['价格速查', 'H5 与落地页报价', 'H5/落地页设计 1500-4000 元；含开发另计（3000 起）；按页数与交互复杂度。', '价格,H5', 'price', '谈单', 'h5多少钱,落地页报价,活动页', 3],
    ['价格速查', '网页与 UI 报价', '企业官网 3000-8000 元（5-8 页）；小程序/APP UI 按页 300-800 元/页；含切图标注。', '价格,UI', 'price', '谈单', '网页多少钱,ui设计报价,小程序ui', 3],
    ['规格工艺', '平面物料尺寸规范', '名片 90×54mm；A4 210×297；A5 148×210；画册 210×285；三折页展开 210×285；展架 80×180cm；易拉宝 80×200cm；菜单 A4/A3。', '物料,尺寸', 'spec', '制作', '名片尺寸,画册尺寸,展架尺寸,菜单尺寸', 3],
    ['规格工艺', '门头招牌规范', '必须现场测量尺寸；材质常用亚克力、发光字、喷绘布；需确认物业/城管审批；安装与高空作业另计。', '门头,规范', 'spec', '制作', '门头规范,招牌材质,门头审批', 2],
    ['规格工艺', '品牌全案交付清单', '品牌定位与命名、LOGO 与字体规范、VI 基础（色彩/辅助图形）、3 件应用物料、品牌手册 PDF；源文件打包交付。', '品牌,交付', 'spec', '制作', '品牌全案交付,vi交付,品牌手册', 3],
    ['常见问题', '品牌全案包含什么', '定位与命名 + LOGO + VI 基础 + 3 件应用物料 + 品牌手册；不含商标注册、拍摄、空间设计，需要可另议。', '品牌,全案', 'faq', '谈单', '品牌全案包含,全案内容,全案包括什么', 3],
    ['常见问题', '设计稿能直接印刷吗', '不一定：印刷稿需 CMYK、300dpi、出血 3mm、文字转曲；源文件格式与材质确认后才可印；可直接提供印刷文件或对接印厂。', '印刷,文件', 'faq', '制作', '能直接印刷吗,印刷文件,源文件印刷', 3],
    ['常见问题', '物料要做打样吗', '大批量（500 份以上）建议打样，打样费另计；小批量可看电子稿确认；颜色以打样为准。', '打样,物料', 'faq', '制作', '打样,打样费,颜色偏差', 2],
    ['营销话术', '客户只做一张海报要不要做VI', '「可以只做海报；但如果要长期用，建议先定 VI 基础（色彩/字体/版式），后面做物料会更快更统一，也省重复设计费。」不硬推全案。', 'VI,话术', 'sales', '谈单', '只做海报,要不要做vi,先做vi', 3],
    ['营销话术', '物料加急与打样沟通', '「物料类加急需同时排印刷，正常 3 天出稿 + 2 天印刷；打样多 2 天，建议提前确认材质避免返工。」', '物料,加急', 'sales', '谈单', '物料加急,打样要多久,印刷周期', 3],
    // ---- 非标报价 ----
    ['规格工艺', '非标报价方法', '基准价 × 规格系数（实际/标准的面积比或页数比 ^0.8，限 0.5-4）× 复杂度（简单 0.8 / 标准 1.0 / 复杂 1.5 / 高定 2.0）× 加急 1.3 × 数量折扣（2 件 0.85 / 5 件 0.7 / 10 件 0.6）；最低按基准价 60%；报价给 ±15% 区间，确认材质与交期后锁定，有效期 7 天。计算器在「素材工具 → 非标报价」。', '非标,报价', 'spec', '谈单', '非标报价,非标怎么算,超规格报价,面积换算', 4],
    ['常见问题', '非标规格能不能做', '能。非标不等于必加价：小于标准规格按面积折算可能更便宜，但低于基准价 60% 按最低价；超出常规量程（如超大幅面、超长页数）需评估工期与材料后单独报价。', '非标,规格', 'faq', '谈单', '非标能做吗,特殊尺寸,超规格能不能做', 3],
    ['营销话术', '客户要非标尺寸', '「可以做，我先按面积/页数给您折一个区间价；确认材质、工艺和交期后给您锁定价，区间内不会临时加价。」', '非标,话术', 'sales', '谈单', '非标尺寸,特殊尺寸怎么回,尺寸不一样', 3],
  ];
  for (const [cat, title, content, tags, intent, stage, asks, prio] of kb) {
    insKb.run(cat, title, content, tags, intent, stage, asks, prio, admin, iso(-60 * 24 * 3));
  }
  // 演示价格新鲜度：把「印刷加工参考价」做成 120 天未更新，提醒复核
  db.prepare(`UPDATE kb_items SET created_at = ? WHERE title = '印刷加工参考价'`).run(iso(-60 * 24 * 120));
  dispatch.setSetting('prices_updated_at', nowIso());

  // 对外官网：案例库
  const insCase = db.prepare(`INSERT INTO cases (title, category, industry, summary, tags, year, cover_color, image, featured, sort, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  const cases = [
    ['云起科技品牌升级', '品牌', '科技互联网', '从 0 到 1 搭建品牌视觉体系：LOGO、VI 基础、官网与办公物料，统一对外形象。', '品牌全案,LOGO,VI', '2025', '#4f46e5', 'abstract-brand.webp'],
    ['晨鸣餐饮菜单焕新', '物料', '餐饮美食', '门店菜单、菜牌与活动海报整体升级，堂食转化率提升明显。', '菜单,海报,门店物料', '2025', '#f59e0b', 'abstract-menu.webp'],
    ['恒信电商主图矩阵', '电商', '电商零售', '30 个 SKU 白底主图 + 场景图 + 详情页，统一视觉与卖点结构。', '电商主图,详情页', '2024', '#10b981', 'abstract-ecom.webp'],
    ['山谷茶舍 IP 形象', '插画', '餐饮美食', '原创 IP 形象、三视图与 6 个表情，用于包装与社媒传播。', 'IP形象,插画', '2024', '#ef4444', 'abstract-ip.webp'],
    ['连锁教育品牌年度报告', '文档', '教育培训', '60 页年报设计，数据可视化与版式统一，用于招商与家长会。', 'PPT,年报,数据', '2024', '#8b5cf6', 'abstract-report.webp'],
    ['跨境品牌亚马逊素材', '电商', '跨境出海', '主图合规、A+ 页面与英德双语素材，覆盖 3 个站点。', '亚马逊,A+,多语言', '2025', '#0ea5e9', 'abstract-amz.webp'],
    ['社区生鲜数据看板', '数据', '电商零售', '销售报表清洗与透视、图表看板，周会直接用。', '数据整理,图表,看板', '2024', '#14b8a6', 'abstract-data.webp'],
    ['新消费品牌全案', '品牌', '零售新消费', '品牌定位、包装设计与电商视觉一体化落地。', '品牌全案,包装,电商', '2023', '#64748b', 'abstract-full.webp'],
  ];
  cases.forEach((c, i) => {
    insCase.run(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], 1, i, iso(-60 * 24 * (10 + i * 3)));
  });

  // 官网公开 FAQ（同一份知识库，打标后对外展示）
  db.prepare(`UPDATE kb_items SET public = 1 WHERE title IN (
    '设计流程总览', '定金与尾款', '修改次数与售后', '发票与合同', '版权归属',
    '非标规格能不能做', '常见品类与周期', '交付物清单', '客户类型与案例'
  )`).run();

  // 站点配置
  dispatch.setSetting('site_title', '御风设计 · 品牌与电商视觉服务');
  dispatch.setSetting('site_company', '御风设计文化传播有限公司');
  dispatch.setSetting('site_intro', '以品牌策略为起点，做经得起时间的设计。品牌视觉、电商素材、文档数据与多平台物料，从报价到交付全程有据可查，48 小时小修，源文件随单交付。');
  dispatch.setSetting('site_wechat', '');
  dispatch.setSetting('site_phone', '');
  dispatch.setSetting('site_show_prices', '1');
  dispatch.setSetting('site_show_faq', '1');

  console.log('[seed] 完成。账号：admin/admin123，kefu01|jiedan01|jiedan02|jiedan03 密码 123456');
}

module.exports = { seedIfEmpty };
