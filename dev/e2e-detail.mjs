// 账号档案弹窗 + 日志位置列自检（本地 8789 + 5174）
import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = 'http://localhost:5174';

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message)));
page.on('response', async (r) => { if (r.url().includes('user-detail')) { console.log('RESP', r.status(), (await r.text().catch(()=>'')).slice(0,300)); } });
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0,200)); });

await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#u');
await page.fill('#u', 'lqmsh');
await page.fill('#p', 'admin123456');
await page.click('button[type="submit"], .btn-primary');
await page.waitForSelector('.tabs', { timeout: 15000 });

// 账号页
await page.click('[data-tab="users"]');
await page.waitForSelector('.t-users tbody tr');
await page.waitForTimeout(400);

// 日志表头应含「位置」
await page.click('[data-tab="logs"]');
await page.waitForSelector('.t-logs thead th');
const headers = await page.$$eval('.t-logs thead th', (els) => els.map((e) => e.textContent.trim()));
const firstLoc = await page.$$eval('.t-logs tbody tr:first-child td', (els) => els.map((e) => e.textContent.trim()));

// 回账号页，点用户名开档案
await page.click('[data-tab="users"]');
await page.waitForSelector('.t-users .link');
await page.click('.t-users .link');
await page.waitForTimeout(2500);
console.log('BODY:', await page.evaluate(() => (document.querySelector('.dlg-wide [data-role="body"]')||{}).innerHTML ? document.querySelector('.dlg-wide [data-role="body"]').innerHTML.slice(0,300) : 'NO DLG'));
await page.waitForSelector('.dlg-wide .facts', { timeout: 8000 });
await page.waitForTimeout(1500);

const facts = await page.$$eval('.dlg-wide .facts > div', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
const tables = await page.$$eval('.dlg-wide .t-mini', (els) => els.map((t) => t.querySelectorAll('tbody tr').length));
const loginFirst = await page.$$eval('.dlg-wide .t-mini tbody tr:first-child td', (els) => els.map((e) => e.textContent.trim()));
await page.screenshot({ path: '../repo/screens/admin-11-detail.png' });

await page.click('.dlg-wide [data-r="0"]');
const closed = (await page.$('.dlg-wide')) === null;

console.log(
  JSON.stringify({ headers, logRow: firstLoc, facts, tables, loginFirst, closed, errors }, null, 2),
);
await browser.close();
