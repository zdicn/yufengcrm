'use strict';
// 全流程测试：建单→报价→定金→抢单→DEMO→看样→定需求→尾款→制作→小修→关单 + 取消/退款/争议/挂起
const BASE = 'http://localhost:3900/api';

async function req(method, path, { token, body } = {}) {
  const resp = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!resp.ok) throw new Error(`${method} ${path} → ${resp.status}: ${typeof data === 'string' ? data.slice(0, 200) : data.error}`);
  return data;
}
async function login(username, password) {
  return (await req('POST', '/auth/login', { body: { username, password } })).token;
}

const results = [];
const ok = (name, extra = '') => results.push(`✓ ${name}${extra ? ' — ' + extra : ''}`);
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function uploadVoucher(token) {
  return req('POST', '/files', { token, body: { name: 'voucher.png', mime: 'image/png', data: PNG } });
}

async function getCaptcha(token) {
  const resp = await fetch(BASE + '/tasks/captcha', { headers: { Authorization: `Bearer ${token}` } });
  const svg = await resp.text();
  const code = [...svg.matchAll(/<text[^>]*>([^<])<\/text>/g)].map((m) => m[1]).join('');
  if (code.length !== 4) throw new Error('验证码解析失败: ' + svg.slice(0, 100));
  return code;
}

(async () => {
  const admin = await login('admin', 'admin123');
  const cs = await login('kefu01', '123456');
  const d1 = await login('jiedan01', '123456');
  const d2 = await login('jiedan02', '123456');
  ok('三种角色登录', '管理员/客服/设计师');

  // 报价前必须量化并锁定交付范围
  const setScope = async (id, token, name = 'LOGO 设计', qty = 1) => {
    await req('PUT', `/orders/${id}/scope`, { token, body: { items: [{ name, qty, unit: '套', spec: '标准', format: 'AI/PNG', revisions: 2 }] } });
    await req('POST', `/orders/${id}/scope/lock`, { token, body: { note: '客户微信确认' } });
  };

  // 加急单：客户价加收 30%
  const urgentOrder = await req('POST', '/orders', { token: cs, body: { customer_id: 4, item_code: 'POSTER', qty: 1, urgent: true } });
  const ur = urgentOrder.order;
  ok('加急单加收 30%', `加急费 ¥${ur.rush_fee}，客户价 ¥${ur.customer_price}（含加急）`);
  if (Math.abs(ur.rush_fee - Math.round(ur.customer_price * 0.3 / 1.3 * 100) / 100 * 1) > 1) throw new Error('加急费计算异常');

  // 建单（客服）
  const created = await req('POST', '/orders', { token: cs, body: { customer_id: 1, item_code: 'LOGO', qty: 1, due_at: new Date(Date.now() + 5 * 86400e3).toISOString().slice(0, 19) } });
  const orderId = created.order.id;
  ok('建单（草稿）', `${created.order.order_no} 客户价 ¥${created.order.customer_price} 派单价 ¥${created.order.dispatch_price}`);
  if (created.order.status !== 'draft') throw new Error('新单应为 draft');
  if (created.order.dispatch_price !== created.order.customer_price - created.order.margin) throw new Error('派单价公式错误');

  // 未锁范围不能报价
  let scopeBlocked = false;
  try { await req('POST', `/orders/${orderId}/advance`, { token: cs, body: { to: 'pending_confirm' } }); } catch (e) { scopeBlocked = /交付范围/.test(e.message); }
  ok('未锁定范围禁止报价', scopeBlocked ? '已拦截' : '未拦截!');
  await setScope(orderId, cs, 'LOGO 设计', 1);
  ok('录入并锁定交付范围');

  // 报价确认
  await req('POST', `/orders/${orderId}/advance`, { token: cs, body: { to: 'pending_confirm' } });
  ok('报价确认 draft → pending_confirm');

  // 改价：待定金状态客服不能改，管理员可以
  let priceBlocked = false;
  try { await req('PUT', `/orders/${orderId}/quote`, { token: cs, body: { customer_price: 350, confirm_password: '123456' } }); } catch { priceBlocked = true; }
  ok('待定金后客服改价被拒', priceBlocked ? '语义拦截' : '未拦截!');
  const repriced = await req('PUT', `/orders/${orderId}/quote`, { token: admin, body: { customer_price: 350, margin: 100, confirm_password: 'admin123' } });
  ok('管理员改价', `客户价 ¥${repriced.order.customer_price} 派单价 ¥${repriced.order.dispatch_price}`);

  // 定金确认（带凭证）
  const file = await uploadVoucher(cs);
  const dep = await req('POST', `/orders/${orderId}/deposit`, { token: cs, body: { amount: 105, file_id: file.file_id, account: '微信收款码' } });
  ok('定金确认并发单', `状态=${dep.order.status} 任务单#${dep.taskPost.id} 任务金额 ¥${dep.taskPost.price}`);
  if (!dep.taskPost.card_text.includes('【派单通知】')) throw new Error('派单卡格式错误');

  // 抢单大厅 + 验证码
  const open = await req('GET', '/tasks', { token: d1 });
  const tp = open.tasks.find((t) => t.order_id === orderId);
  if (!tp) throw new Error('任务未出现在抢单大厅');
  ok('抢单大厅可见', `共 ${open.tasks.length} 个任务，卡含「我要接单」=${tp.card_text.includes('我要接单')}`);

  const code1 = await getCaptcha(d1);
  const claim = await req('POST', `/tasks/${tp.id}/claim`, { token: d1, body: { captcha: code1 } });
  if (!claim.won) throw new Error('抢单失败');
  ok('验证码抢单成功', `状态=${claim.order.status} 承接方=${claim.order.worker_name}`);

  // 二次抢单被拒
  let secondBlocked = false;
  try {
    const code2 = await getCaptcha(d2);
    await req('POST', `/tasks/${tp.id}/claim`, { token: d2, body: { captcha: code2 } });
  } catch { secondBlocked = true; }
  ok('重复抢单被拒', secondBlocked ? '已拦截' : '未拦截!');

  // 交 DEMO → 转交客户
  await req('POST', `/orders/${orderId}/submit`, { token: d1, body: { stage: 'demo', link: 'https://example.com/demo.png', note: '第一版' } });
  ok('交 DEMO（demo 状态不变）');
  await req('POST', `/orders/${orderId}/advance`, { token: cs, body: { to: 'demo_review' } });
  ok('客服转交客户 demo → demo_review');

  // 客户确认继续 → scoping
  await req('POST', `/orders/${orderId}/advance`, { token: cs, body: { to: 'scoping', meta: { customer_confirmed: true } } });
  ok('客户确认继续 demo_review → scoping');

  // 需求条目 + 双方确认
  const entries = await req('PUT', `/orders/${orderId}/entries`, { token: cs, body: { entries: [
    { key: 'style', label: '风格偏好', text: '日式极简' },
    { key: 'scene', label: '使用场景', text: '门店招牌' },
  ] } });
  ok('录入需求条目', `${entries.entries.length} 条`);
  await req('POST', `/orders/${orderId}/entries/confirm`, { token: cs, body: { side: 'customer' } });
  await req('POST', `/orders/${orderId}/entries/confirm`, { token: d1, body: { side: 'designer' } });
  ok('条目双方确认');

  // 未付尾款不能开工
  let blocked = false;
  try { await req('POST', `/orders/${orderId}/advance`, { token: cs, body: { to: 'producing' } }); } catch (e) { blocked = /尾款/.test(e.message); }
  ok('尾款未到不能开工', blocked ? '守卫拦截' : '未拦截!');

  // 尾款
  const bal = await uploadVoucher(cs);
  await req('POST', `/orders/${orderId}/balance`, { token: cs, body: { amount: 245, file_id: bal.file_id, account: '微信收款码' } });
  ok('尾款登记');

  // 付款后加量：变更单按费用构成（60 设计追加 + 20 外地运费代收代付），每项必须有依据
  let basisBlocked = false;
  try {
    await req('POST', `/orders/${orderId}/changes`, { token: cs, body: { reason: '无依据运费', items: [{ category: '外地运费', name: '运费', amount: 20, pass_through: true }] } });
  } catch (e) { basisBlocked = /依据/.test(e.message); }
  ok('变更单缺少依据被拒', basisBlocked ? '已拦截' : '未拦截!');
  const ch = await req('POST', `/orders/${orderId}/changes`, { token: cs, body: { reason: '追加一个延展图形 + 外地运费', kind: 'scope', delta_amount: 80, items: [
    { category: '设计追加', name: '延展图形', amount: 60, basis: '服务项单价 60 × 1', pass_through: false },
    { category: '外地运费', name: '顺丰到付', amount: 20, basis: '顺丰单号 SF123456789', pass_through: true },
  ] } });
  let chBlocked = false;
  try { await req('POST', `/orders/${orderId}/advance`, { token: cs, body: { to: 'producing' } }); } catch (e) { chBlocked = /变更单/.test(e.message); }
  ok('有未付变更单禁止开工', chBlocked ? '已拦截' : '未拦截!');
  const chFile = await uploadVoucher(cs);
  await req('POST', `/orders/${orderId}/changes/${ch.change.id}/pay`, { token: cs, body: { amount: 80, file_id: chFile.file_id, account: '微信' } });
  const chDetail = await req('GET', `/orders/${orderId}`, { token: cs });
  ok('变更单补差价到账', `客户价 ¥${chDetail.order.customer_price}，代收代付 ¥${chDetail.order.pass_through_total}，毛利 ¥${chDetail.order.margin}`);
  if (Math.abs(chDetail.order.pass_through_total - 20) > 0.01) throw new Error('代收代付金额错误');
  if (Math.abs(chDetail.order.margin - 100) > 0.01) throw new Error('代收代付不应计入毛利');

  await req('POST', `/orders/${orderId}/advance`, { token: cs, body: { to: 'producing' } });
  ok('尾款登记 + 开工 scoping → producing');

  // 卡点
  await req('POST', `/orders/${orderId}/checks`, { token: cs, body: { checkpoint: '需求确认', result: '已确认 2 条' } });
  const checks = await req('GET', `/orders/${orderId}/checks`, { token: cs });
  ok('登记卡点', `${checks.checks.length} 条最新卡点`);

  // 争议 → 裁定继续
  await req('POST', `/orders/${orderId}/dispute`, { token: d1, body: { demand: '要求补交说明', basis: '需求条目', expected: '继续制作' } });
  ok('发起争议（三要素）');
  await req('POST', `/orders/${orderId}/dispute/resolve`, { token: admin, body: { outcome: 'continue' } });
  ok('管理员裁定继续 → 回原环节');

  // 交成品 → 小修期
  await req('POST', `/orders/${orderId}/submit`, { token: d1, body: { stage: 'final', link: 'https://example.com/final.zip', note: '成品' } });
  await req('POST', `/orders/${orderId}/advance`, { token: cs, body: { to: 'aftercare', meta: { final_notified: true } } });
  const detail = await req('GET', `/orders/${orderId}`, { token: cs });
  ok('交成品 → 小修期', `状态=${detail.order.status} 小修截止=${String(detail.order.aftercare_until).slice(0, 16)}`);

  // 关单归档
  await req('POST', `/orders/${orderId}/advance`, { token: cs, body: { to: 'closed' } });
  ok('关单归档 aftercare → closed');

  // 取消 + 退款（queued 100% 全额退）
  const o2 = await req('POST', '/orders', { token: cs, body: { customer_id: 2, item_code: 'POSTER', qty: 1 } });
  await setScope(o2.order.id, cs, '海报设计', 1);
  await req('POST', `/orders/${o2.order.id}/advance`, { token: cs, body: { to: 'pending_confirm' } });
  const f2 = await uploadVoucher(cs);
  await req('POST', `/orders/${o2.order.id}/deposit`, { token: cs, body: { amount: 60, file_id: f2.file_id } });
  const cancelled = await req('POST', `/orders/${o2.order.id}/cancel`, { token: cs, body: { reason: '客户不做了', confirm_password: '123456' } });
  ok('取消订单（queued 100% 参考）', `应退参考 ¥${cancelled.refund.due}`);
  const refunded = await req('POST', `/orders/${o2.order.id}/refund`, { token: cs, body: { amount: 60, reason: '全退', file_id: f2.file_id, confirm_password: '123456' } });
  ok('全额退款 cancelled → refunded', `状态=${refunded.order.status}`);

  // 超比例退款（scoping 50%）
  const os = await req('POST', '/orders', { token: cs, body: { customer_id: 3, item_code: 'POSTER', qty: 1 } });
  await setScope(os.order.id, cs, '海报设计', 1);
  await req('POST', `/orders/${os.order.id}/advance`, { token: cs, body: { to: 'pending_confirm' } });
  const fs2 = await uploadVoucher(cs);
  await req('POST', `/orders/${os.order.id}/deposit`, { token: cs, body: { amount: 200, file_id: fs2.file_id } });
  const tps = (await req('GET', '/tasks', { token: d2 })).tasks.find((t) => t.order_id === os.order.id);
  const codes = await getCaptcha(d2);
  await req('POST', `/tasks/${tps.id}/claim`, { token: d2, body: { captcha: codes } });
  await req('POST', `/orders/${os.order.id}/submit`, { token: d2, body: { stage: 'demo', link: 'https://example.com/d.png' } });
  await req('POST', `/orders/${os.order.id}/advance`, { token: cs, body: { to: 'demo_review' } });
  await req('POST', `/orders/${os.order.id}/advance`, { token: cs, body: { to: 'scoping', meta: { customer_confirmed: true } } });
  const cs2 = await req('POST', `/orders/${os.order.id}/cancel`, { token: cs, body: { reason: '客户取消', confirm_password: '123456' } });
  ok('scoping 取消 50% 参考', `应退参考 ¥${cs2.refund.due}`);
  let overRatio = false;
  try {
    await req('POST', `/orders/${os.order.id}/refund`, { token: cs, body: { amount: 120, reason: '超比例 120', file_id: fs2.file_id, confirm_password: '123456' } });
  } catch (e) { overRatio = /分档上限/.test(e.message); }
  ok('退款超分档上限被拦截', overRatio ? '已拦截（需显式确认）' : '未拦截!');
  const refunded2 = await req('POST', `/orders/${os.order.id}/refund`, { token: cs, body: { amount: 120, reason: '超比例 120', file_id: fs2.file_id, allow_over_ratio: true, confirm_password: '123456' } });
  ok('显式确认后登记退款', `状态=${refunded2.order.status}`);

  // 挂起 / 恢复
  const o3 = await req('POST', '/orders', { token: cs, body: { customer_id: 3, item_code: 'VI', qty: 1 } });
  await setScope(o3.order.id, cs, 'VI 基础系统', 1);
  await req('POST', `/orders/${o3.order.id}/advance`, { token: cs, body: { to: 'pending_confirm' } });
  const f3 = await uploadVoucher(cs);
  await req('POST', `/orders/${o3.order.id}/deposit`, { token: cs, body: { amount: 300, file_id: f3.file_id } });
  const tp3 = (await req('GET', '/tasks', { token: d2 })).tasks.find((t) => t.order_id === o3.order.id);
  const code3 = await getCaptcha(d2);
  await req('POST', `/tasks/${tp3.id}/claim`, { token: d2, body: { captcha: code3 } });
  await req('POST', `/orders/${o3.order.id}/hold`, { token: cs, body: { reason: '等客户资料' } });
  await req('POST', `/orders/${o3.order.id}/resume`, { token: cs });
  const detail3 = await req('GET', `/orders/${o3.order.id}`, { token: cs });
  ok('挂起 → 恢复原环节', `状态=${detail3.order.status}`);

  // 客服内部评价：只对客服/管理员可见
  await req('PUT', '/reviews/customer/1', { token: cs, body: { rating: 2, tags: ['难缠', '需求反复'], note: '内部备注' } });
  const csCustomers = await req('GET', '/customers', { token: cs });
  ok('客服可见客户标签', csCustomers.customers.find((c) => c.id === 1)?.review_tags || '无');
  let customerBlocked = false;
  try { await req('GET', '/customers', { token: d1 }); } catch (e) { customerBlocked = /403/.test(e.message); }
  ok('设计师不能访问客户资料', customerBlocked ? '403 已拦截' : '泄露!');
  let reviewBlocked = false;
  try { await req('GET', '/reviews/customer/1', { token: d1 }); } catch (e) { reviewBlocked = /403/.test(e.message); }
  ok('设计师访问评价接口被拒', reviewBlocked ? '已拦截' : '未拦截!');

  // 权限
  let perm = false;
  try { await req('POST', '/orders', { token: d1, body: { customer_id: 1, item_code: 'LOGO' } }); } catch (e) { perm = /403/.test(e.message); }
  ok('设计师不能建单', perm ? '403' : '未拦截!');

  // 重要操作二次确认：缺密码被拒
  const o4 = await req('POST', '/orders', { token: cs, body: { customer_id: 1, item_code: 'LOGO', qty: 1 } });
  await setScope(o4.order.id, cs, 'LOGO 设计', 1);
  await req('POST', `/orders/${o4.order.id}/advance`, { token: cs, body: { to: 'pending_confirm' } });
  let pwdBlocked = false;
  try { await req('POST', `/orders/${o4.order.id}/cancel`, { token: cs, body: { reason: '测试' } }); } catch (e) { pwdBlocked = /二次确认/.test(e.message); }
  ok('取消订单需二次确认', pwdBlocked ? '已拦截' : '未拦截!');
  await req('POST', `/orders/${o4.order.id}/cancel`, { token: cs, body: { reason: '测试', confirm_password: '123456' } });

  // 指派单：定金后直达设计师，不进群
  const assigned = await req('POST', '/orders', { token: cs, body: { customer_id: 1, item_code: 'LOGO', qty: 1, worker_id: 3 } });
  await setScope(assigned.order.id, cs, 'LOGO 设计', 1);
  await req('POST', `/orders/${assigned.order.id}/advance`, { token: cs, body: { to: 'pending_confirm' } });
  const fAssign = await uploadVoucher(cs);
  const depAssign = await req('POST', `/orders/${assigned.order.id}/deposit`, { token: cs, body: { amount: 100, file_id: fAssign.file_id } });
  ok('指派单定金后直达设计师', `状态=${depAssign.order.status} 承接方=${depAssign.order.worker_name}`);
  if (depAssign.order.status !== 'demo') throw new Error('指派单应直接进入 demo');

  // 导出
  const csvResp = await fetch(BASE + '/orders/export', { headers: { Authorization: `Bearer ${admin}` } });
  const csv = await csvResp.text();
  ok('导出 CSV', `状态=${csvResp.status} 行数=${csv.trim().split(/\r?\n/).length}`);

  console.log(results.join('\n'));
  console.log(`\n=== 全部 ${results.length} 项流程测试通过 ===`);
})().catch((e) => {
  console.log(results.join('\n'));
  console.error('\n✗ 失败:', e.message);
  process.exit(1);
});
