// 把 admin/ 项目推到独立仓库 CPA050/data-admin（支持空仓库首次提交）
import fs from 'node:fs';
import path from 'node:path';

const TOKEN = process.env.GH_TOKEN;
if (!TOKEN) throw new Error('need GH_TOKEN');
const H = {
  authorization: `Bearer ${TOKEN}`,
  accept: 'application/vnd.github+json',
  'user-agent': 'dsh',
  'content-type': 'application/json',
};
const OWNER = 'CPA050';
const REPO = 'data-admin';
const BRANCH = 'main';
const ROOT = 'C:/Users/cpa/Desktop/dsh/admin';
const SKIP = new Set(['node_modules', 'dist', '.wrangler', '.git']);
const SKIP_EXT = ['.db', '.db-wal', '.db-shm', '.log'];

function walk(dir, base = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const full = path.join(dir, e.name);
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(full, rel));
    else {
      if (SKIP_EXT.some((x) => e.name.endsWith(x))) continue;
      if (e.name.startsWith('_')) continue;
      out.push({ full, rel });
    }
  }
  return out;
}

const api = async (p, opt = {}) => {
  const res = await fetch(`https://api.github.com${p}`, { ...opt, headers: H });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { ok: res.ok, status: res.status, body };
};

const files = walk(ROOT);
console.log(`本地文件: ${files.length}`);

const tree = [];
for (const f of files) {
  const content = fs.readFileSync(f.full);
  const r = await api(`/repos/${OWNER}/${REPO}/git/blobs`, {
    method: 'POST',
    body: JSON.stringify({ content: content.toString('base64'), encoding: 'base64' }),
  });
  if (!r.ok) throw new Error(`blob ${f.rel} → ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
  tree.push({ path: f.rel, mode: '100644', type: 'blob', sha: r.body.sha });
}
console.log(`blobs: ${tree.length}`);

const refRes = await api(`/repos/${OWNER}/${REPO}/git/ref/heads/${BRANCH}`);
const isEmpty = !refRes.ok;
console.log(isEmpty ? '仓库为空 → 首次提交' : `已有提交 ${refRes.body.object.sha.slice(0, 7)}`);

let baseTree;
let parents = [];
if (!isEmpty) {
  const parent = refRes.body.object.sha;
  const baseCommit = await api(`/repos/${OWNER}/${REPO}/git/commits/${parent}`);
  baseTree = baseCommit.body.tree.sha;
  parents = [parent];
}

const newTree = await api(`/repos/${OWNER}/${REPO}/git/trees`, {
  method: 'POST',
  body: JSON.stringify(baseTree ? { base_tree: baseTree, tree } : { tree }),
});
if (!newTree.ok) throw new Error(`tree → ${newTree.status} ${JSON.stringify(newTree.body).slice(0, 200)}`);

const MESSAGE = isEmpty
  ? `feat: 基准 · DATUM 管理台（账号管理 / 操作日志 / 注册开关）`
  : `chore: 同步管理台源码`;

const commit = await api(`/repos/${OWNER}/${REPO}/git/commits`, {
  method: 'POST',
  body: JSON.stringify({ message: MESSAGE, tree: newTree.body.sha, parents }),
});
if (!commit.ok) throw new Error(`commit → ${commit.status} ${JSON.stringify(commit.body).slice(0, 200)}`);

const refWrite = isEmpty
  ? await api(`/repos/${OWNER}/${REPO}/git/refs`, {
      method: 'POST',
      body: JSON.stringify({ ref: `refs/heads/${BRANCH}`, sha: commit.body.sha }),
    })
  : await api(`/repos/${OWNER}/${REPO}/git/refs/heads/${BRANCH}`, {
      method: 'PATCH',
      body: JSON.stringify({ sha: commit.body.sha, force: false }),
    });
if (!refWrite.ok) throw new Error(`ref → ${refWrite.status} ${JSON.stringify(refWrite.body).slice(0, 200)}`);

console.log(
  JSON.stringify(
    {
      commit: commit.body.sha,
      url: `https://github.com/${OWNER}/${REPO}/commit/${commit.body.sha}`,
      files: tree.length,
      first: isEmpty,
    },
    null,
    2,
  ),
);
