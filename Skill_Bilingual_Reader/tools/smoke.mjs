/**
 * 冒烟检查：只回答一个问题——这页能不能干净地打开。
 *
 * 用法：node tools/smoke.mjs article.html [更多页面…]
 *
 * 与 probe-ch01.mjs 的分工：probe 是给某一页写的详细断言（8 小节 / 287 组词等，
 * 换一页就不适用）；smoke 不认内容，只看「有没有报错、脚本有没有真的跑起来」，
 * 所以任何页面都能用。改完样式或重建字体之后，拿它扫一遍最省事。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9332;
const pages = process.argv.slice(2);
if (!pages.length) {
  console.error('用法：node tools/smoke.mjs article.html [...]');
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(path.join(tmpdir(), 'wbsmoke-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--disable-gpu', 'about:blank',
], { stdio: 'ignore' });

let bad = 0;

async function open(url) {
  let list;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      list = await r.json();
      if (list.length) break;
    } catch { /* 还没起 */ }
    await sleep(120);
  }
  const target = list.find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const errors = [];
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
    }
    if (m.method === 'Runtime.exceptionThrown') {
      errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const n = ++id;
    pending.set(n, { res, rej });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evalJs = async (expr) => (await send('Runtime.evaluate', {
    expression: expr, returnByValue: true, awaitPromise: true,
  })).result.value;

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  await sleep(1500);

  const info = await evalJs(`(() => ({
    secs: document.querySelectorAll('.sec').length,
    zhSeg: document.querySelectorAll('.tr .seg').length,
    words: (document.getElementById('wordcount') || {}).textContent || '',
    pairs: (window.BRA || {}).pairs || 0,
    kcount: (document.getElementById('kcount') || {}).textContent || '',
    mark: ((window.BRA || {}).mark || {}).version || '',
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
  }))()`);

  // 有 .sec 的才算"文章页"，要连词级对照和字数一起成立；
  // 没有的（比如 flashcards.html）只要求干净打开、没有横向滚动。
  const isArticle = info.secs > 0;
  const ok = errors.length === 0 && info.scrollW <= info.clientW + 1
    && (!isArticle || (info.pairs > 0 && /words/.test(info.words)));
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${path.basename(url)}  ` +
    `小节 ${info.secs} · 中译意段 ${info.zhSeg} · 词级 ${info.pairs} 组 · 术语 ${info.kcount} · ` +
    `${info.words} · mark v${info.mark} · 横向 ${info.scrollW}/${info.clientW}`);
  if (errors.length) console.log('   JS 异常：' + errors.slice(0, 3).join(' | '));
  ws.close();
}

async function main() {
  for (const p of pages) {
    await open('file://' + path.resolve(process.cwd(), p));
  }
}

main()
  .then(() => {
    try { chrome.kill(); } catch { /* 已退 */ }
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch { /* ignore */ }
    process.exit(bad ? 1 : 0);
  })
  .catch((e) => {
    console.error('冒烟出错：', e.message || e);
    try { chrome.kill(); } catch { /* 已退 */ }
    process.exit(2);
  });
