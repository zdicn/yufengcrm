'use strict';
// 客服 AI 资料库链路测试：检索质量（同义词/意图/上下文）+ mock 模型三段式答案 + 反馈统计
const http = require('http');
const BASE = 'http://localhost:3900/api';
const MOCK_PORT = 3999;

const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    if (req.url.startsWith('/chat/completions')) {
      const payload = JSON.parse(body || '{}');
      const user = payload.messages?.find((m) => m.role === 'user')?.content || '';
      let content;
      if (user.includes('【知识库片段】') && !user.includes('（本机资料库无相关片段）')) {
        content = JSON.stringify({ found: true, customer: 'Mock：定金是 30%，今天付定金明天排初稿。', internal: 'Mock：定金比例 30%，尾款到账才开工', next_action: 'Mock：约定明天上午转账', sources: [{ title: '定金与尾款', hint: '30%' }], caution: '' });
      } else if (user.includes('联网搜到了')) {
        content = JSON.stringify({ found: true, customer: 'Mock：联网草稿（来源 example.com）', internal: 'Mock：网络资料需核实', next_action: 'Mock：先确认再发客户', sources: [{ title: '网络来源', url: 'https://example.com', hint: '要点' }], caution: '需核实' });
      } else {
        content = JSON.stringify({ found: true, customer: 'Mock：AI 通用知识草稿，需核实', internal: '', next_action: 'Mock：补充资料库', sources: [], caution: '需核实' });
      }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
      return;
    }
    if (req.url.startsWith('/search')) {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ results: [{ title: '网络来源', url: 'https://example.com', content: '联网内容' }] }));
      return;
    }
    res.statusCode = 404;
    res.end('{}');
  });
});

async function api(method, path, token, body) {
  const resp = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  if (!resp.ok) throw new Error(`${path} → ${resp.status}: ${JSON.stringify(data).slice(0, 160)}`);
  return data;
}

const results = [];
const ok = (name, extra = '') => results.push(`✓ ${name}${extra ? ' — ' + extra : ''}`);

(async () => {
  await new Promise((resolve) => mock.listen(MOCK_PORT, resolve));
  const admin = (await api('POST', '/auth/login', null, { username: 'admin', password: 'admin123' })).token;

  // 1. 未配置 AI：检索降级
  const r0 = await api('POST', '/kb/ask', admin, { question: '客户嫌太贵怎么回？' });
  ok('未配置 AI 时降级检索', `mode=${r0.mode} found=${r0.found}`);
  if (r0.mode !== 'retrieval' || !r0.answer.internal) throw new Error('检索降级异常');

  // 2. 同义词扩展：太贵 → 砍价
  const r1 = await api('POST', '/kb/ask', admin, { question: '太贵了，能便宜点吗' });
  const hit1 = r1.sources.some((s) => /砍价/.test(s.title));
  ok('同义词扩展命中（太贵→砍价）', hit1 ? '命中客户砍价应对' : r1.sources.map((s) => s.title).join('、'));
  if (!hit1) throw new Error('同义词扩展失败');

  // 3. 意图识别：多少钱 → 价格类
  const r2 = await api('POST', '/kb/ask', admin, { question: '海报多少钱' });
  const hit2 = r2.sources.some((s) => /海报|价格/.test(s.title));
  ok('意图识别（多少钱→价格）', hit2 ? '命中价格资料' : r2.sources.map((s) => s.title).join('、'));
  if (!hit2) throw new Error('意图识别失败');

  // 4. 配置 mock 模型
  await api('PUT', '/settings', admin, {
    ai: { base_url: `http://localhost:${MOCK_PORT}`, model: 'mock', api_key: 'sk-mock' },
    search: { enabled: false },
  });

  // 5. AI 三段式答案
  const a = await api('POST', '/kb/ask', admin, { question: '定金比例是多少？' });
  const three = a.answer && a.answer.customer && a.answer.internal && a.answer.next_action;
  ok('AI 三段式答案（给客户/内部/下一步）', a.mode === 'kb' && three ? 'OK' : JSON.stringify(a).slice(0, 120));
  if (a.mode !== 'kb' || !three) throw new Error('三段式回答异常');

  // 6. 客户上下文
  const cust = await api('POST', '/kb/ask', admin, { question: '定金比例是多少？', customer_id: 1 });
  ok('客户上下文注入', cust.context?.summary ? cust.context.summary.slice(0, 40) : '无');
  if (!cust.context?.summary) throw new Error('上下文缺失');

  // 7. 订单阶段上下文：用 queued 订单（订单 3）应提示「待接单」
  const orders = await api('GET', '/orders?pageSize=50', admin);
  const queued = orders.orders.find((o) => o.status === 'queued');
  if (queued) {
    const oc = await api('POST', '/kb/ask', admin, { question: '这个单现在要做什么', order_id: queued.id });
    ok('订单阶段上下文', `阶段=${oc.context?.stage}`);
    if (oc.context?.stage !== '待接单') throw new Error('阶段上下文错误');
  }

  // 8. 联网兜底 + 草稿
  await api('PUT', '/settings', admin, { search: { enabled: true, base_url: `http://localhost:${MOCK_PORT}`, api_key: 'tvly-mock' } });
  const w = await api('POST', '/kb/ask', admin, { question: '火星天气怎么样' });
  ok('联网兜底 + 需核实草稿', w.mode === 'web' && w.need_verify && w.draft ? 'OK' : `mode=${w.mode}`);
  if (w.mode !== 'web' || !w.draft) throw new Error('联网兜底异常');

  // 9. 草稿入库
  await api('POST', '/kb', admin, { category: '行业资料', title: '联网草稿测试', content: w.draft.content, source: 'web' });
  const l = await api('GET', '/kb?q=' + encodeURIComponent('联网草稿'), admin);
  ok('草稿确认入库', l.items.some((i) => i.title === '联网草稿测试') ? 'OK' : '失败');

  // 10. 反馈与统计
  await api('POST', '/kb/feedback', admin, { log_id: a.logId, helpful: 1 });
  const st = await api('GET', '/kb/stats', admin);
  ok('反馈统计', `提问 ${st.total} 次，命中率 ${st.hitRate}%，有用 ${st.helpful}`);
  if (!st.total) throw new Error('统计为空');

  // 11. 模型连通性
  const t = await api('POST', '/kb/test-ai', admin, {});
  ok('模型连通性测试', t.ok ? 'OK' : '失败');

  console.log(results.join('\n'));
  console.log('\n=== AI 资料库链路测试完成 ===');
  mock.close();
})().catch((e) => {
  console.log(results.join('\n'));
  console.error('✗ 失败:', e.message);
  mock.close();
  process.exit(1);
});
