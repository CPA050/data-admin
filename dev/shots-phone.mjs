// 手机版管理台操作截图：账号页 / 设置页 / 关闭注册确认框 / 关闭后
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.env.BASE || 'http://localhost:5174';
const OUT = 'C:/Users/cpa/Desktop/dsh/repo/screens';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EDGE, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

const out = {};
try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#u', { timeout: 15000 });
  await page.screenshot({ path: `${OUT}/ph-1-login.png` });

  await page.fill('#u', 'admin');
  await page.fill('#p', 'admin123456');
  await page.click('button[type=submit]');
  await page.waitForSelector('[data-tab="users"]', { timeout: 15000 });

  // 账号页
  await page.click('[data-tab="users"]');
  await page.waitForSelector('.tbl, table, [data-act="del-user"], .row-check', { timeout: 10000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/ph-2-users.png` });

  // 勾一个账号，看批量删除按钮
  const chk = await page.$('.row-check');
  if (chk) {
    await chk.click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/ph-3-users-selected.png` });
    out.bulkBtn = (await page.textContent('[data-act="del-selected"]').catch(() => '')) || '';
    await chk.click(); // 取消勾选，避免误删
  }

  // 设置页
  await page.click('[data-tab="settings"]');
  await page.waitForSelector('[data-act="toggle-register"]', { timeout: 10000 });
  await page.waitForTimeout(400);
  out.pill = (await page.textContent('.pill')).trim();
  await page.screenshot({ path: `${OUT}/ph-4-settings.png` });
  await page.screenshot({ path: `${OUT}/ph-4-settings-full.png`, fullPage: true });

  // 关闭注册：确认框
  if (out.pill.includes('允许')) {
    await page.click('[data-act="toggle-register"]');
    await page.waitForSelector('.mask .dlg', { timeout: 5000 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/ph-5-confirm.png` });
    await page.click('.mask .dlg [data-r="1"]');
    await page.waitForFunction(() => document.querySelector('.pill')?.textContent?.includes('已禁止'), null, { timeout: 8000 });
    out.pillAfter = (await page.textContent('.pill')).trim();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/ph-6-closed.png` });

    // 复位成允许注册，别影响你正常使用
    await page.click('[data-act="toggle-register"]');
    await page.waitForFunction(() => document.querySelector('.pill')?.textContent?.includes('允许注册'), null, { timeout: 8000 });
    out.pillReset = (await page.textContent('.pill')).trim();
  }

  out.overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
} catch (e) {
  out.fatal = String(e).slice(0, 300);
} finally {
  out.errors = errors.slice(0, 5);
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
}
