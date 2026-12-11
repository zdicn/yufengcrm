'use strict';
const db = require('../db');
const wecom = require('./wecom');

function nowIso() { return new Date().toISOString(); }

/**
 * 入队一条企微通知。payload 为消息体：
 *  { msgtype:'text', text:{content} } 或 { msgtype:'textcard', textcard:{title,description,url,btntxt} }
 * userIds: 系统用户 id 数组（通过其绑定的 wecom_userid 发送）
 */
function enqueue(userIds, payload, meta = {}) {
  if (!userIds || !userIds.length) return;
  const stmt = db.prepare('INSERT INTO notify_queue (wecom_userid, user_id, title, payload, created_at) VALUES (?,?,?,?,?)');
  const getUser = db.prepare('SELECT wecom_userid, name FROM users WHERE id = ?');
  for (const uid of new Set(userIds.filter(Boolean))) {
    const user = getUser.get(uid);
    if (!user || !user.wecom_userid) continue;
    stmt.run(user.wecom_userid, uid, meta.title || payload.textcard?.title || payload.text?.content?.slice(0, 30) || '通知', JSON.stringify(payload), nowIso());
  }
  // 异步立即尝试发送（不阻塞请求）
  setImmediate(() => { processQueue().catch(() => {}); });
}

async function processQueue() {
  const rows = db.prepare(`SELECT * FROM notify_queue WHERE status = 'pending' AND attempts < 5 ORDER BY id LIMIT 20`).all();
  const mark = db.prepare('UPDATE notify_queue SET status=?, error=?, attempts=?, sent_at=? WHERE id=?');
  for (const row of rows) {
    mark.run('pending', null, row.attempts + 1, null, row.id);
    try {
      const payload = JSON.parse(row.payload);
      const result = await wecom.sendMessage(row.wecom_userid, payload);
      if (result.errcode === 0) {
        mark.run('sent', null, row.attempts + 1, nowIso(), row.id);
      } else if (row.attempts + 1 >= 5) {
        mark.run('failed', `${result.errcode}: ${result.errmsg}`, row.attempts + 1, null, row.id);
      } else {
        mark.run('pending', `${result.errcode}: ${result.errmsg}`, row.attempts + 1, null, row.id);
      }
    } catch (e) {
      if (row.attempts + 1 >= 5) mark.run('failed', String(e.message || e), row.attempts + 1, null, row.id);
    }
  }
}

function startQueueWorker() {
  setInterval(() => { processQueue().catch((e) => console.error('[notify] 队列处理失败:', e.message)); }, 15_000);
}

module.exports = { enqueue, processQueue, startQueueWorker };
