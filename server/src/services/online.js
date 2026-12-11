'use strict';

// 按“在线工作日 + 时段”判断当前是否在线（Asia/Shanghai）
function isOnline(u) {
  if (!u || !u.online_start || !u.online_end || !u.work_days) return false;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const get = (t) => (parts.find((p) => p.type === t) || {}).value;
  const map = { Mon: '1', Tue: '2', Wed: '3', Thu: '4', Fri: '5', Sat: '6', Sun: '7' };
  if (!String(u.work_days).split(',').includes(map[get('weekday')])) return false;
  const cur = `${get('hour')}:${get('minute')}`;
  if (u.online_start <= u.online_end) return cur >= u.online_start && cur <= u.online_end;
  return cur >= u.online_start || cur <= u.online_end;
}

module.exports = { isOnline };
