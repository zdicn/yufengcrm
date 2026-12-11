'use strict';
// 企微回调端到端测试：GET 验证 + POST 消息指令（查单/接单等）
const { spawn } = require('child_process');
const path = require('path');

const TOKEN = '***';
const AESKEY = '5kVqmST+Xl3z8nRwQvT2pJmKdFgHsAeUvBcYzWxLoNi';
const PORT = 3901;
const BASE = `http://localhost:${PORT}`;

const nodeExe = 'C:\\Users\\Administrator\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\node\\bin\\node.exe';

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

(async () => {
  const child = spawn(nodeExe, [path.join(__dirname, 'server/src/index.js')], {
    env: { ...process.env, PORT: String(PORT), WECOM_CALLBACK_TOKEN: TOKEN, WECOM_ENCODING_AES_KEY: AESKEY, WECOM_CORP_ID: 'testcorp', WECOM_AGENT_ID: '1000002' },
    stdio: 'ignore',
  });

  try {
    // 给 admin 绑定一个测试用企微 UserID（演示数据默认未绑定）
    const db = require('./server/src/db');
    db.prepare("UPDATE users SET wecom_userid = 'admin' WHERE username = 'admin' AND (wecom_userid IS NULL OR wecom_userid = '')").run();

    await sleep(1500);
    const wecom = require('./server/src/services/wecom');
    process.env.WECOM_CALLBACK_TOKEN = TOKEN;
    process.env.WECOM_ENCODING_AES_KEY = AESKEY;
    // 重新加载服务模块以使用测试密钥（require 缓存）
    delete require.cache[require.resolve('./server/src/services/wecom')];
    delete require.cache[require.resolve('./server/src/config')];
    const w = require('./server/src/services/wecom');

    // --- GET 验证 ---
    const timestamp = String(Math.floor(Date.now() / 1000));
    const nonce = 'abc123';
    const echoPlain = 'echo_test_12345';
    const echoEnc = w.encryptMessage(echoPlain, 'testcorp');
    const sig = w.sha1Signature(TOKEN, timestamp, nonce, echoEnc);
    const getResp = await fetch(`${BASE}/api/wecom/callback?msg_signature=${sig}&timestamp=${timestamp}&nonce=${nonce}&echostr=${encodeURIComponent(echoEnc)}`);
    const getBody = await getResp.text();
    console.log(getBody === echoPlain ? '✓ GET 回调验证通过（echostr 解密一致）' : `✗ GET 验证失败: ${getBody.slice(0, 100)}`);

    // --- POST 文本消息：帮助 ---
    async function postMessage(fromUser, content) {
      const msgXml = `<xml><ToUserName><![CDATA[testcorp]]></ToUserName><FromUserName><![CDATA[${fromUser}]]></FromUserName><CreateTime>${Math.floor(Date.now() / 1000)}</CreateTime><MsgType><![CDATA[text]]></MsgType><Content><![CDATA[${content}]]></Content><MsgId>1</MsgId></xml>`;
      const enc = w.encryptMessage(msgXml, 'testcorp');
      const ts = String(Math.floor(Date.now() / 1000));
      const nc = 'def456';
      const signature = w.sha1Signature(TOKEN, ts, nc, enc);
      const body = `<xml><ToUserName><![CDATA[testcorp]]></ToUserName><Encrypt><![CDATA[${enc}]]></Encrypt><MsgSignature><![CDATA[${signature}]]></MsgSignature><TimeStamp>${ts}</TimeStamp><Nonce><![CDATA[${nc}]]></Nonce></xml>`;
      const resp = await fetch(`${BASE}/api/wecom/callback`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml' },
        body,
      });
      const xml = await resp.text();
      const encMatch = xml.match(/<Encrypt><!\[CDATA\[(.*?)\]\]><\/Encrypt>/);
      if (!encMatch) return `(无加密回复) ${xml.slice(0, 120)}`;
      const dec = w.decryptMessage(encMatch[1]);
      const contentMatch = dec.msg.match(/<Content><!\[CDATA\[([\s\S]*?)\]\]><\/Content>/);
      return contentMatch ? contentMatch[1] : dec.msg.slice(0, 200);
    }

    const help = await postMessage('admin', '帮助');
    console.log(help.includes('使用说明') ? '✓ 指令「帮助」回复正常' : `✗ 帮助指令异常: ${help.slice(0, 100)}`);

    const chadan = await postMessage('admin', '查单');
    console.log(chadan.includes('订单') || chadan.includes('待办') ? `✓ 指令「查单」回复正常:\n${chadan.split('\n').slice(0, 4).join('\n')}` : `✗ 查单异常: ${chadan.slice(0, 100)}`);

    const unknown = await postMessage('admin', '你好呀');
    console.log(unknown.includes('未识别') ? '✓ 未知指令友好提示' : `✗ 未知指令异常: ${unknown.slice(0, 100)}`);

    const unbound = await postMessage('nobody_user', '查单');
    console.log(unbound.includes('绑定') ? '✓ 未绑定用户提示正常' : `✗ 未绑定提示异常: ${unbound.slice(0, 100)}`);

    console.log('\n=== 企微回调测试完成 ===');
  } finally {
    child.kill();
  }
})().catch((e) => { console.error('测试失败:', e); process.exit(1); });
