// functions/api/admin/user-detail.js —— 单个账号的完整档案
// GET ?username=xxx&limit=60
// 返回：资料卡（题目/错题/收藏/操作数/注册时间/最近活跃）+ 登录记录 + 最近操作（含 IP 与位置）

import { route, json, HttpError } from '../../_lib/http.js';
import { currentAdmin } from '../../_lib/admin.js';
import { placeFor } from '../../_lib/geo.js';

const LOGIN_PATH = '/api/auth';
const GEO_BUDGET = 2; // 单次请求最多逆地理解析 6 个坐标，避免接口拖慢

export const onRequestGet = route(async ({ request, env }) => {
  await currentAdmin(request, env);
  const url = new URL(request.url);
  const username = String(url.searchParams.get('username') || '').trim();
  if (!username) throw new HttpError(400, '没告诉我看哪个账号');
  const limit = Math.min(200, Math.max(10, Number(url.searchParams.get('limit')) || 60));
  const db = env.exam_db;

  const user = await db.prepare('SELECT username, created_at FROM users WHERE username = ?').bind(username).first();
  if (!user) throw new HttpError(404, '没有这个账号');

  const [q, w, f, a] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS n FROM questions WHERE user_id = ?').bind(username).first(),
    db.prepare('SELECT COUNT(*) AS n FROM wrong_questions WHERE user_id = ?').bind(username).first(),
    db.prepare('SELECT COUNT(*) AS n FROM favorites WHERE user_id = ?').bind(username).first(),
    db.prepare('SELECT COUNT(*) AS n FROM activity_log WHERE username = ?').bind(username).first(),
  ]);

  let rows = [];
  let columns = 'id, username, method, path, action, status, duration_ms, ip, country, ua, created_at';
  try {
    const probe = await db.prepare('PRAGMA table_info(activity_log)').all();
    const names = (probe.results || []).map((c) => c.name);
    if (names.includes('lat')) {
      columns = 'id, username, method, path, action, status, duration_ms, ip, country, ua, created_at, city, region, lat, lng, acc, geo_src';
    }
  } catch {
    /* 老库没有定位列 */
  }
  try {
    const res = await db
      .prepare(`SELECT ${columns} FROM activity_log WHERE username = ? ORDER BY id DESC LIMIT ?`)
      .bind(username, limit)
      .all();
    rows = res.results || [];
  } catch {
    const res = await db
      .prepare(
        'SELECT id, username, method, path, action, status, duration_ms, ip, country, ua, created_at FROM activity_log WHERE username = ? ORDER BY id DESC LIMIT ?',
      )
      .bind(username, limit)
      .all();
    rows = res.results || [];
  }

  const budget = { left: GEO_BUDGET };
  const items = [];
  for (const row of rows) {
    const place = await placeFor(env, row, budget);
    items.push({
      id: row.id,
      at: row.created_at,
      action: row.action,
      path: row.path,
      method: row.method,
      status: row.status,
      ms: row.duration_ms,
      ip: row.ip || '',
      ua: row.ua || '',
      place: place.label,
      placeSrc: place.src,
      precise: place.accurate,
      acc: row.acc ?? null,
    });
  }

  const logins = items.filter((it) => String(it.path).startsWith(LOGIN_PATH) && it.status === 200).slice(0, 15);

  return json({
    ok: true,
    profile: {
      username: user.username,
      createdAt: user.created_at,
      questions: (q && q.n) || 0,
      wrongs: (w && w.n) || 0,
      favs: (f && f.n) || 0,
      acts: (a && a.n) || 0,
      lastAt: items.length ? items[0].at : '',
      lastPlace: items.length ? items[0].place : '',
    },
    logins,
    recent: items,
  });
});
