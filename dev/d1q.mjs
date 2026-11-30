// 用本机 wrangler 的 OAuth token 直接调 D1 HTTP API（绕过 wrangler CLI 在 MSYS 下的卡顿）
import fs from 'node:fs';

const cfg = fs.readFileSync('C:/Users/cpa/AppData/Roaming/xdg.config/.wrangler/config/default.toml', 'utf8');
const token = /oauth_token\s*=\s*"([^"]+)"/.exec(cfg)?.[1];
if (!token) throw new Error('no oauth_token');
const ACCOUNT = '8eeb922d575face6a8b69ec8c84939f5';
const DB = 'e4c77d09-fd67-4ac7-abe2-06825d26b8a8';

const sqlFile = process.argv[2];
const sql = sqlFile && /\.sql$/i.test(sqlFile) ? fs.readFileSync(sqlFile, 'utf8') : sqlFile;
if (!sql) throw new Error('need sql');

const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/d1/database/${DB}/query`, {
  method: 'POST',
  headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  body: JSON.stringify({ sql }),
});
const body = await res.json();
if (!body.success) {
  console.error(JSON.stringify(body.errors ?? body, null, 2).slice(0, 800));
  process.exit(1);
}
for (const r of body.result) {
  if (r.results) console.log(JSON.stringify(r.results));
  else console.log(JSON.stringify({ changes: r.meta?.changes, rows_read: r.meta?.rows_read }));
}
