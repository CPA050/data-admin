// functions/_lib/guard.js —— 管理台登录挫败控制（同一 IP 15 分钟内失败 5 次即锁）
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 5;

export function clientIp(request) {
  return request.headers.get('cf-connecting-ip') || request.headers.get('x-real-ip') || '0.0.0.0';
}

async function ensureTable(db) {
  await db
    .prepare('CREATE TABLE IF NOT EXISTS admin_login_fail (ip TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, last_at INTEGER NOT NULL)')
    .run();
}

/** 返回剩余锁定秒数；0 表示没被锁 */
export async function lockedFor(db, ip) {
  try {
    await ensureTable(db);
    const row = await db.prepare('SELECT fails, last_at FROM admin_login_fail WHERE ip = ?').bind(ip).first();
    if (!row || !row.fails) return 0;
    const age = Date.now() - Number(row.last_at);
    if (Number(row.fails) < MAX_FAILS) return age > WINDOW_MS ? 0 : 0;
    if (age > WINDOW_MS) return 0;
    return Math.ceil((WINDOW_MS - age) / 1000);
  } catch {
    return 0;
  }
}

export async function noteFail(db, ip) {
  try {
    await ensureTable(db);
    const row = await db.prepare('SELECT fails, last_at FROM admin_login_fail WHERE ip = ?').bind(ip).first();
    const age = row ? Date.now() - Number(row.last_at) : Infinity;
    const fails = row && age <= WINDOW_MS ? Number(row.fails) + 1 : 1;
    await db
      .prepare(
        'INSERT INTO admin_login_fail (ip, fails, last_at) VALUES (?, ?, ?) ON CONFLICT(ip) DO UPDATE SET fails = excluded.fails, last_at = excluded.last_at',
      )
      .bind(ip, fails, Date.now())
      .run();
  } catch {
    /* 限流表建不出来时不影响登录主流程 */
  }
}

export async function noteSuccess(db, ip) {
  try {
    await db.prepare('DELETE FROM admin_login_fail WHERE ip = ?').bind(ip).run();
  } catch {
    /* ignore */
  }
}
