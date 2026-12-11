'use strict';
const { getSetting, setSetting } = require('./dispatch');
const wecom = require('./wecom');

function getRobots() {
  try {
    const list = JSON.parse(getSetting('robot_webhooks', '[]'));
    return Array.isArray(list) ? list.filter((r) => r && r.url) : [];
  } catch {
    return [];
  }
}

function setRobots(list) {
  setSetting('robot_webhooks', JSON.stringify(Array.isArray(list) ? list : []));
}

function autoPostOnDispatch() {
  return getSetting('group_post_on_dispatch', '1') !== '0';
}

function setAutoPost(v) {
  setSetting('group_post_on_dispatch', v ? '1' : '0');
}

/**
 * 把 markdown 内容发到所有已配置的群机器人。
 * 返回每个机器人的发送结果数组，失败不抛异常。
 */
async function postToRobots(markdown) {
  const robots = getRobots();
  const results = [];
  for (const r of robots) {
    const name = r.name || '接单群';
    try {
      const resp = await wecom.sendRobot(r.url, markdown, r.secret || '');
      results.push({ name, ok: resp.errcode === 0, errcode: resp.errcode, errmsg: resp.errmsg });
    } catch (e) {
      results.push({ name, ok: false, errmsg: e.name === 'AbortError' ? '请求超时（8s）' : e.message });
    }
  }
  return results;
}

module.exports = { getRobots, setRobots, autoPostOnDispatch, setAutoPost, postToRobots };
