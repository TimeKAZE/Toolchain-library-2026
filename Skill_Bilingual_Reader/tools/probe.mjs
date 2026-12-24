/**
 * 单页实测：用 CDP 驱动 headless Chrome，量真实布局与交互。
 *
 * 用法（在本文件夹里执行，先确保 Chrome 在 /Applications）：
 *     node tools/probe.mjs                         # 默认测 article.html，四档宽度
 *     node tools/probe.mjs article.html 360 768 1440 1920
 *
 * 为什么非得用 CDP：折叠动画、字体度量、选区与浮层定位这几样，
 * jsdom 之类的假 DOM 全给不出真值；只有真浏览器真排版才算数。
 *
 * 它是「交付前自查」，不是必须跑的一步：跑不通说明这一页有真问题。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PAGE = process.argv[2] || 'article.html';
const WIDTHS = (process.argv.slice(3).length ? process.argv.slice(3) : ['360', '768', '1440', '1920']).map(Number);

// 「结构契约」：小节数、术语表条数。
// 这两个数字不从 DOM 里读——否则页面误删一节、术语表少一条，探针会跟着一起「认账」，
// 就永远查不出来了。所以它们必须来自页面之外的一处声明。
//
// 声明写在页面自己身上：
//     <meta name="bra-contract" content="5,8">      ← 5 节、术语表 8 条
//
// 为什么放在页面里而不是这张表：skill 每一篇的产物都叫 article.html，
// 用文件名当键会互相覆盖；写在页面里，每篇文章自带一份契约。
//
// 没声明也能跑：那两项按 DOM 实际值放行并打出「未声明」，其余 53 项照测。
const EXPECT = {
  // 旧式：按文件名登记。多篇同名时可临时用，优先级低于页面里的 meta。
  // 'article.html': { secs: 6, glossary: 12 },
};
let EXP = EXPECT[PAGE] || null;
if (!EXP) EXP = { secs: null, glossary: null };   // 真值等页面载入后再看 <meta>

const PORT = 9331;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(path.join(tmpdir(), 'wbprobe-'));
const chrome = spawn(CHROME, [
  '--headless=new',
  // --no-sandbox 是必须的：在内层沙箱里 Chrome 自己的 sandbox 起不来，
  // 表现是子进程直接 SIGTRAP 掉、连 /json/list 都连不上（本地测试用，不外发）。
  '--no-sandbox',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check',
  '--disable-gpu', '--hide-scrollbars=false',
  '--font-render-hinting=none',
  'about:blank',
], { stdio: 'ignore' });

let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => {
  if (cond) { pass++; console.log(`✓ ${label}${extra ? '  ' + extra : ''}`); }
  else { fail++; console.log(`✗ ${label}${extra ? '  ' + extra : ''}`); }
};

async function main() {
  // 等 devtools 起来
  let list;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      list = await r.json();
      if (list.length) break;
    } catch { /* 还没起 */ }
    await sleep(120);
  }
  if (!list) throw new Error('Chrome 没起来');

  const target = list.find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const errors = [];

  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? rej(new Error(JSON.stringify(msg.error))) : res(msg.result);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      errors.push(msg.params.exceptionDetails.exception?.description
        || msg.params.exceptionDetails.text);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const n = ++id;
    pending.set(n, { res, rej });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', {
      expression: expr, returnByValue: true, awaitPromise: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' :: ' + expr.slice(0, 60));
    return r.result.value;
  };

  await send('Page.enable');
  await send('Runtime.enable');

  const fileUrl = 'file://' + path.resolve(process.cwd(), PAGE);
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: fileUrl });
  await sleep(1600);

  console.log('\n=== 载入 ===');
  console.log('页面：' + fileUrl);
  ok(errors.length === 0, '没有 JS 异常', errors.length ? errors[0].slice(0, 120) : '');

  // 页面自己声明的结构契约优先于文件名表：skill 每篇都叫 article.html，
  // 只有写在页面里才不会串。解析不出（没写 / 还是占位符）就保持 null 放行。
  const meta = await evalJs(`(() => {
    const m = document.querySelector('meta[name="bra-contract"]');
    return m ? m.getAttribute('content') : null;
  })()`);
  if (meta) {
    const [s, g] = String(meta).split(',').map((v) => parseInt(v.trim(), 10));
    if (Number.isFinite(s) && Number.isFinite(g) && s > 0 && g > 0) {
      EXP = { secs: s, glossary: g };
      console.log(`  结构契约（页面声明）：${s} 节 · 术语表 ${g} 条`);
    } else {
      console.log(`  页面里的 bra-contract 读不出数字（"${meta}"），这两项放行`);
    }
  }
  if (EXP.secs === null) {
    console.log('  ⚠ 没有可用的结构契约，跳过「小节数 / 术语表条数」两项。');
    console.log('    要锁死这两条，在 <head> 里加：<meta name="bra-contract" content="节数,术语条数">');
  }

  const built = await evalJs(`(() => {
    const body = document.querySelector('.body');
    const secs = [...document.querySelectorAll('.sec')];
    return {
      title: document.title.slice(0, 40),
      h1: document.querySelector('h1').textContent.replace(/\\s+/g, ' ').trim().slice(0, 46),
      secs: secs.length,
      enSeg: document.querySelectorAll('.en .seg').length,
      zhSeg: document.querySelectorAll('.tr .seg').length,
      segSetsEqual: (() => {
        const key = sel => [...new Set([...document.querySelectorAll(sel)].map(e => e.dataset.a))].sort().join(',');
        return key('.en .seg') === key('.tr .seg');
      })(),
      k: document.querySelectorAll('.k').length,
      wEn: document.querySelectorAll('.en [data-w]').length,
      wZh: document.querySelectorAll('.tr [data-w]').length,
      // 引言在 .lede / .lede-cn 里，不算 .en / .tr，得一起数
      enIds: (() => new Set([...document.querySelectorAll('.en [data-w], .lede [data-w]')]
        .map(e => e.dataset.w)))().size,
      onlyEn: (() => {
        const z = new Set([...document.querySelectorAll('.tr [data-w], .lede-cn [data-w]')].map(e => e.dataset.w));
        return [...document.querySelectorAll('.en [data-w], .lede [data-w]')]
          .filter(e => !z.has(e.dataset.w)).length;
      })(),
      onlyZhIds: (() => {
        const e2 = new Set([...document.querySelectorAll('.en [data-w], .lede [data-w]')].map(e => e.dataset.w));
        return [...new Set([...document.querySelectorAll('.tr [data-w], .lede-cn [data-w]')]
          .map(e => e.dataset.w))].filter(x => !e2.has(x));
      })(),
      onlyZh: (() => {
        const e2 = new Set([...document.querySelectorAll('.en [data-w], .lede [data-w]')].map(e => e.dataset.w));
        return [...document.querySelectorAll('.tr [data-w], .lede-cn [data-w]')]
          .filter(e => !e2.has(e.dataset.w)).length;
      })(),
      pairs: window.BRA && window.BRA.pairs,
      mark: window.BRA && window.BRA.mark && window.BRA.mark.version,
      bar: !!document.querySelector('.mk-bar'),
      glossary: document.querySelectorAll('.glossary > div').length,
      kcount: document.getElementById('kcount').textContent,
      wcount: document.getElementById('wcount').textContent,
      words: document.getElementById('wordcount').textContent,
    };
  })()`);
  console.log('  ' + JSON.stringify(built));

  ok(EXP.secs === null || built.secs === EXP.secs,
    EXP.secs === null ? '小节数（未登记，仅记录）' : `${EXP.secs} 个小节`, 'secs=' + built.secs);
  ok(built.segSetsEqual, '中英意段编号一一对应（中文侧允许同号重复）',
    `en=${built.enSeg} zh=${built.zhSeg}`);
  ok(Number(built.wcount) > 0 && built.wcount === String(built.pairs), '词级对照组成立', 'wcount=' + built.wcount);
  ok(built.onlyEn === 0 && built.enIds === built.pairs,
    '每个词级锚点两侧都有（没有只包一侧的）',
    `id=${built.enIds} 只英文=${built.onlyEn} 只中文=${built.onlyZh}`);
  ok(built.kcount === String(built.k), '术语数与 .k 实际一致', `${built.kcount} / ${built.k}`);
  ok(/words/.test(built.words), '字数已算出', built.words);
  ok(EXP.glossary === null || built.glossary === EXP.glossary,
    EXP.glossary === null ? '术语表条数（未登记，仅记录）' : `术语表 ${EXP.glossary} 条`, 'n=' + built.glossary);
  ok(built.mark === '1.23' && built.bar, '文本标记组件就位', 'v=' + built.mark);

  // 词级覆盖：多少意段拿到了至少一组
  const cov = await evalJs(`(() => {
    const en = [...document.querySelectorAll('.en .seg')];
    const hit = en.filter(s => s.querySelector('[data-w]')).length;
    const per = [...document.querySelectorAll('.sec')].map(sec => {
      const all = sec.querySelectorAll('.en .seg').length;
      const has = [...sec.querySelectorAll('.en .seg')].filter(s => s.querySelector('[data-w]')).length;
      return has + '/' + all;
    });
    return { hit, all: en.length, per };
  })()`);
  ok(cov.hit / cov.all >= 0.8, '意段词级覆盖率 ≥80%',
    `${cov.hit}/${cov.all} = ${(100 * cov.hit / cov.all).toFixed(0)}%`);
  console.log('    逐节：' + cov.per.join('  '));
  if (built.onlyZhIds.length) console.log('    只顾了中文侧的锚点：' + built.onlyZhIds.join(', '));

  console.log('\n=== 中译折叠 ===');
  const fold = await evalJs(`(async () => {
    const btn = document.getElementById('allzh');
    const wait = ms => new Promise(r => setTimeout(r, ms));
    btn.click(); await wait(420);
    const on = {
      open: document.querySelectorAll('.sec.open').length,
      cnShow: getComputedStyle(document.querySelector('.sec-cn')).display,
      zhH: Math.round(document.querySelector('.sec.open .zh').getBoundingClientRect().height),
      pressed: btn.getAttribute('aria-pressed'),
      ledeCn: Math.round(document.querySelector('.lede-cn').getBoundingClientRect().height),
    };
    btn.click(); await wait(420);
    const off = {
      open: document.querySelectorAll('.sec.open').length,
      // 收起来的是 .fold 网格行高，内层段落自身高度不会变（被 overflow 裁掉），
      // 所以这里必须量 .fold，量 .zh 会一直读到 184。
      zhH: Math.round(document.querySelector('.sec .fold').getBoundingClientRect().height),
      pressed: btn.getAttribute('aria-pressed'),
      ledeCn: Math.round(document.querySelector('.fold-lede').getBoundingClientRect().height),
      ariaHidden: document.querySelector('.sec .fold-in').getAttribute('aria-hidden'),
    };
    return { on, off };
  })()`);
  ok(EXP.secs === null || fold.on.open === EXP.secs,
    EXP.secs === null ? '展开：全部节都开了' : `展开：${EXP.secs} 节全开`, 'open=' + fold.on.open);
  ok(fold.on.cnShow === 'block', '展开：中文副题显示', fold.on.cnShow);
  ok(fold.on.zhH > 18, '展开：中文正文有高度', 'h=' + fold.on.zhH);
  ok(fold.on.ledeCn > 20, '展开：导语中译也放下', 'h=' + fold.on.ledeCn);
  ok(fold.on.pressed === 'true', '展开：总开关 aria-pressed=true');
  ok(fold.off.open === 0 && fold.off.zhH <= 6, '收起：全部折回', `open=${fold.off.open} foldH=${fold.off.zhH}`);
  ok(fold.off.ledeCn <= 6, '收起：导语中译也折回', 'h=' + fold.off.ledeCn);
  ok(fold.off.ariaHidden === 'true', '收起：折叠区标了 aria-hidden');

  console.log('\n=== 中英对照（真双击一个词） ===');
  // 选第 06 节英文 a5 里的一个词；中译此时整页都收着，
  // 正好一并验证「高亮命中收起的译文时自动展开那一节」。
  const wordBox = await evalJs(`(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const all = [...document.querySelectorAll('.sec')];
    // 页面可能不足 6 节（模板页只有 2 节），取「第 6 节或最后一节」，
    // 意段也退到该节的第一段，别让取样假设把整个探针带崩。
    const sec = all[Math.min(5, all.length - 1)];
    const seg = sec.querySelector('.en .seg[data-a="a5"]')
             || sec.querySelector('.en .seg');
    seg.scrollIntoView({ block: 'center', behavior: 'instant' });
    // 瞄准该意段里第一个词级锚点。原先一律取 55% 处，遇到短行就落在行尾空白上，
    // 双击选不出任何东西（article.html 第 06 节的 a5 正是如此）。没有锚点才退回 55%。
    const w = seg.querySelector('[data-w]');
    const r = w ? (w.getClientRects()[0] || w.getBoundingClientRect()) : seg.getClientRects()[0];
    return { x: r.left + r.width * (w ? 0.5 : 0.55), y: r.top + r.height / 2,
             target: w ? w.textContent : '(整段)',
             before: document.querySelectorAll('.sec.open').length };
  })()`);
  const dbl = async (x, y) => {
    for (const n of [1, 2]) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: n });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: n });
    }
  };
  await dbl(wordBox.x, wordBox.y);
  await sleep(420);

  const pair = await evalJs(`(() => {
    const all = [...document.querySelectorAll('.sec')];
    const sec = all[Math.min(5, all.length - 1)];
    const sel = (window.getSelection() || '').toString().trim();
    const hl = [...sec.querySelectorAll('.tr .hl')].map(e => e.textContent).join('|');
    return { sel, hl, opened: sec.classList.contains('open') };
  })()`);
  ok(!!pair.sel, '双击选中了一个词', `瞄准「${wordBox.target}」→ 选中「${pair.sel}」`);
  ok(!!pair.hl, '中文侧对应的词被点亮', '"' + pair.hl + '"');
  ok(pair.opened, '收着的中译被自动放下（高亮不落在看不见的地方）');

  console.log('\n=== 逐档宽度 ===');
  for (const w of WIDTHS) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 768 });
    await sleep(320);
    const m = await evalJs(`(() => {
      const de = document.documentElement;
      const hero = document.querySelector('.hero-art svg').getBoundingClientRect();
      const p = document.querySelector('.body p');
      const fs = getComputedStyle(p).fontSize;
      const over = [...document.querySelectorAll('.body *')]
        .filter(el => el.scrollWidth - el.clientWidth > 2 && getComputedStyle(el).overflowX === 'visible')
        .slice(0, 3).map(el => el.tagName + '.' + (el.className || ''));
      return {
        scrollW: de.scrollWidth, clientW: de.clientWidth,
        heroW: Math.round(hero.width), heroH: Math.round(hero.height),
        fs, over,
      };
    })()`);
    ok(m.scrollW <= m.clientW + 1, `${w}px：没有横向滚动`, `scrollW=${m.scrollW} clientW=${m.clientW}`);
    console.log(`    主图 ${m.heroW}×${m.heroH} · 正文 ${m.fs}` + (m.over.length ? ' · 溢出：' + m.over.join(',') : ''));
  }

  console.log('\n=== 文本标记（选中一句话，看浮条与图钉逻辑不炸） ===');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(200);
  // 真拖选：合成事件测不出选区与焦点的争抢，只有 CDP 派发的可信鼠标事件才算数
  const box = await evalJs(`(() => {
    // base.css 上是 scroll-behavior:smooth，scrollIntoView 会做动画，
    // 动画途中量到的 top 是错的（按下去的 y 就偏了，一拖能选掉半篇）。
    // 量之前先关掉平滑滚动，量完保持关闭即可。
    document.documentElement.style.scrollBehavior = 'auto';
    const seg = document.querySelector('.en .seg[data-a="a1"]');
    seg.scrollIntoView({ block: 'center', behavior: 'instant' });
    // 一个意段可能跨两行，取第一行行首到最后一行行尾，才是"整段"；
    // 按 rect 中点取只能选到其中一行的后半截，那样划重点拿不到组号（是有意的规则）。
    const rs = seg.getClientRects();
    const a = rs[0], b = rs[rs.length - 1];
    return { x1: a.left + 2, y1: a.top + a.height / 2, x2: b.right - 3, y2: b.top + b.height / 2 };
  })()`);
  const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', {
    type, x, y, button: 'left', clickCount: 1, ...extra,
  });
  await mouse('mousePressed', box.x1, box.y1);
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    await mouse('mouseMoved', box.x1 + (box.x2 - box.x1) * t,
      box.y1 + (box.y2 - box.y1) * t, { buttons: 1 });
  }
  await mouse('mouseReleased', box.x2, box.y2);
  await sleep(320);

  const sel = await evalJs(`(() => {
    const bar = document.querySelector('.mk-bar');
    return {
      selLen: (window.getSelection() || {}).toString().length,
      on: bar.classList.contains('on'),
      vis: getComputedStyle(bar).visibility,
      btns: [...bar.querySelectorAll('.mk-btn')].map(b => b.dataset.mkAct),
    };
  })()`);
  ok(sel.selLen > 0, '拖选出了文字', 'chars=' + sel.selLen);
  ok(sel.on && sel.vis === 'visible', '浮条出现且可见', `on=${sel.on} vis=${sel.vis} btns=${sel.btns.join('/')}`);

  // 点「划重点」：也走真实鼠标，顺带验证"点按钮不会把条子收掉"
  const hlPt = await evalJs(`(() => {
    const b = document.querySelector('.mk-bar [data-mk-act="hl"]');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (hlPt) {
    await mouse('mousePressed', hlPt.x, hlPt.y);
    await mouse('mouseReleased', hlPt.x, hlPt.y);
  }
  await sleep(320);

  const mk = await evalJs(`(() => {
    const shells = [...document.querySelectorAll('.mk[data-mk="hl"]')];
    const bar = document.querySelector('.mk-bar');
    const pin = document.querySelector('.mk-notes');
    return {
      n: shells.length,
      chars: shells.reduce((n, e) => n + e.textContent.length, 0),
      gid: shells[0] && shells[0].getAttribute('data-mk-gid'),
      barStillOn: bar.classList.contains('on'),
      pin: pin && getComputedStyle(pin).visibility === 'visible',
      hlBtnOn: !!document.querySelector('.mk-bar [data-mk-act="hl"].on'),
    };
  })()`);
  ok(mk.chars > 0, '划重点落到了正文里', `n=${mk.n} char=${mk.chars}`);
  ok(mk.barStillOn, '点完操作条子没走（原地留着）');
  ok(mk.hlBtnOn, '那颗按钮亮着（表示这一段已生效）');
  ok(mk.pin, '图钉胶囊自己出现（整段划过重点）');

  // —— 记一条笔记：图钉 → 编辑器 → 写 → 确定 ——
  const pinPt = await evalJs(`(() => {
    const b = document.querySelector('.mk-notes .mk-btn');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (pinPt) {
    await mouse('mousePressed', pinPt.x, pinPt.y);
    await mouse('mouseReleased', pinPt.x, pinPt.y);
  }
  await sleep(300);

  const edOpen = await evalJs(`(() => {
    const ed = document.querySelector('.mk-note-ed');
    const ta = document.querySelector('.mk-note-ta');
    if (!ed || !ta) return { on: false };
    const r = ed.getBoundingClientRect();
    return {
      on: ed.classList.contains('on'),
      w: Math.round(r.width), left: Math.round(r.left), right: Math.round(innerWidth - r.right),
      placeholder: ta.getAttribute('placeholder'),
      hasCancel: !!ed.querySelector('[data-mk-note="cancel"]'),
      hasOk: !!ed.querySelector('[data-mk-note="ok"]'),
    };
  })()`);
  ok(edOpen.on, '点图钉：笔记编辑器打开');
  ok(edOpen.hasCancel && edOpen.hasOk, '编辑器有「取消」「确定」两颗', `placeholder=${edOpen.placeholder}`);
  ok(edOpen.left >= 19 && edOpen.right >= 19, '编辑器两侧留白 ≥19', `w=${edOpen.w} 左${edOpen.left} 右${edOpen.right}`);

  const okPt = await evalJs(`(() => {
    const ta = document.querySelector('.mk-note-ta');
    ta.value = '关系不是画出来的，是在现场一点点谈出来的。';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    const b = document.querySelector('.mk-note-ed [data-mk-note="ok"]');
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  await mouse('mousePressed', okPt.x, okPt.y);
  await mouse('mouseReleased', okPt.x, okPt.y);
  await sleep(350);

  const saved = await evalJs(`(() => {
    const shell = document.querySelector('.mk[data-mk="hl"]');
    const notes = window.BRA.mark.notes;
    const card = document.querySelector('.mk-note-card');
    return {
      gid: shell && shell.getAttribute('data-mk-gid'),
      gids: Object.keys(notes),
      body: notes[Object.keys(notes)[0]] || '',
      cardOn: card.classList.contains('on'),
    };
  })()`);
  ok(!!saved.gid, '划完重点再记笔记，壳上有了组号', 'gid=' + saved.gid);
  ok(saved.gids.length === 1 && /关系不是画出来的/.test(saved.body),
    '笔记正文存进了 notes（没写进 DOM）', saved.body.slice(0, 18) + '…');

  // 点这块重点里的任意一个词，笔记卡应浮在整块重点下方
  const wordPt = await evalJs(`(() => {
    const w = document.querySelector('.mk[data-mk="hl"]');
    const r = w.getBoundingClientRect();
    return { x: r.left + Math.min(12, r.width / 2), y: r.top + r.height / 2 };
  })()`);
  await mouse('mousePressed', wordPt.x, wordPt.y);
  await mouse('mouseReleased', wordPt.x, wordPt.y);
  await sleep(350);

  const card = await evalJs(`(() => {
    const c = document.querySelector('.mk-note-card');
    const hl = [...document.querySelectorAll('.mk[data-mk="hl"]')];
    const bottom = Math.max(...hl.map(e => e.getBoundingClientRect().bottom));
    const r = c.getBoundingClientRect();
    return {
      on: c.classList.contains('on'),
      vis: getComputedStyle(c).visibility,
      text: c.querySelector('.mk-note-txt').textContent.slice(0, 14),
      below: Math.round(r.top - bottom),
      multi: c.classList.contains('multi'),
      tools: !!c.querySelector('[data-mk-note="pen"]') && !!c.querySelector('[data-mk-note="del"]'),
    };
  })()`);
  ok(card.on && card.vis === 'visible', '点重点里的词：笔记卡浮出来');
  ok(/关系不是画出来的/.test(card.text), '卡片里是刚写的那句话', card.text);
  ok(card.below >= 0, '卡在整块重点下方，没压住绿底', 'dy=' + card.below);
  ok(card.tools, '卡上有「改」「删」两颗灰图标', 'multi=' + card.multi);

  // 点空白处收起
  await mouse('mousePressed', 8, 8);
  await mouse('mouseReleased', 8, 8);
  await sleep(300);
  const gone = await evalJs(`(() => {
    const c = document.querySelector('.mk-note-card');
    return { on: c.classList.contains('on'), vis: getComputedStyle(c).visibility };
  })()`);
  ok(!gone.on, '点空白：笔记卡收回');

  console.log('\n=== 书签（记 / 回 / 撤） ===');
  // 顶栏是滚动驱动的：往下就收起来。所以先滚过头 220px，再滚回来，
  // 让 tbTick 走一次"往上回看"把栏子放下来——书上说点得着，就得真的点得着。
  const bmTarget = await evalJs(`(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const all = [...document.querySelectorAll('.sec')];
    const seg = all[Math.min(3, all.length - 1)].querySelector('.en .seg');
    const y = Math.round(seg.getBoundingClientRect().top + scrollY) - 30;
    window.scrollTo(0, y + 220);
    return y;
  })()`);
  await sleep(180);
  await evalJs(`window.scrollTo(0, ${bmTarget})`);
  await sleep(180);

  const bmPt = () => evalJs(`(() => {
    const b = document.getElementById('tbbm');
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2),
             top: Math.round(r.top), shown: document.getElementById('topbar').classList.contains('show') };
  })()`);
  const bmClick = async () => {
    const p = await bmPt();
    await mouse('mousePressed', p.x, p.y);
    await mouse('mouseReleased', p.x, p.y);
    await sleep(260);
    return p;
  };

  const pt0 = await bmPt();
  ok(pt0.top > 0 && pt0.shown, '滚回来时顶栏在，书签按钮点得着', `top=${pt0.top}`);
  await bmClick();

  const bm1 = await evalJs(`(() => {
    const b = document.getElementById('tbbm');
    const bm = window.BRA.motion.bookmark;
    return {
      key: 'bra.bookmark:' + location.pathname,
      raw: localStorage.getItem('bra.bookmark:' + location.pathname),
      cls: b.classList.contains('bm'),
      pressed: b.getAttribute('aria-pressed'),
      title: b.title,
      has: bm.has(),
      at: Math.round(bm.at()),
      y: Math.round(scrollY),
    };
  })()`);
  ok(bm1.cls && bm1.pressed === 'true', '点一下：书签点亮', `title=${bm1.title}`);
  ok(!!bm1.raw && bm1.has, '存进了 localStorage（键按页面分开）', bm1.key.replace(/^.*\//, '…/'));
  const rec1 = bm1.raw && JSON.parse(bm1.raw);
  ok(!!rec1 && /^\d+(\.\d+)*$/.test(rec1.path) && typeof rec1.dy === 'number',
    '记的是「元素路径 + 偏移」，不是 scrollTop', `path=${rec1 && rec1.path} dy=${rec1 && rec1.dy}`);
  ok(Math.abs(bm1.at - bm1.y) <= 1, '书签位置与当前滚动位置对得上', `at=${bm1.at} y=${bm1.y}`);

  // 滚走 → title 改口
  await evalJs(`window.scrollTo(0, 0)`);
  await sleep(320);
  const away = await evalJs(`document.getElementById('tbbm').title`);
  ok(away === '回到书签', '人离开了：title 改口「回到书签」', away);

  await bmClick();
  await sleep(1100);                       /* restore 走的是平滑滚动 */
  const back = await evalJs(`(() => {
    const rec = JSON.parse(localStorage.getItem('bra.bookmark:' + location.pathname));
    let el = document.body;
    for (const p of rec.path.split('.')) el = el.children[+p];
    const r = el && el.getBoundingClientRect();
    return { y: Math.round(scrollY), target: Math.round(window.BRA.motion.bookmark.at()),
             top: r ? Math.round(r.top) : null, dy: rec.dy,
             title: document.getElementById('tbbm').title };
  })()`);
  ok(Math.abs(back.y - back.target) <= 2, '点一下：滚回书签那一处', `y=${back.y} 目标=${back.target}`);
  ok(back.top !== null && Math.abs(back.top - back.dy) <= 2,
    '落回的正是当初那一行（按元素重算，不是按像素）', `top=${back.top} dy=${back.dy}`);
  ok(back.title === '取消这个书签', '站在书签上：title 改口「取消这个书签」', back.title);

  // 版式变了还能回去：把中译全部放下来，整页高度变一大截，再点一次
  await evalJs(`document.documentElement.style.scrollBehavior = 'auto';
                document.getElementById('allzh').click()`);
  await sleep(520);
  await evalJs(`window.scrollTo(0, 0)`);
  await sleep(320);
  await bmClick();
  await sleep(1100);
  const again = await evalJs(`(() => {
    const rec = JSON.parse(localStorage.getItem('bra.bookmark:' + location.pathname));
    let el = document.body;
    for (const p of rec.path.split('.')) el = el.children[+p];
    const r = el && el.getBoundingClientRect();
    return { y: Math.round(scrollY), top: r ? Math.round(r.top) : null, dy: rec.dy,
             max: Math.round(document.documentElement.scrollHeight - innerHeight),
             title: document.getElementById('tbbm').title };
  })()`);
  ok(again.top !== null && Math.abs(again.top - again.dy) <= 2,
    '放下全部中译后，回去的还是那一行', `top=${again.top} dy=${again.dy} 页高上限=${again.max}`);
  ok(again.y !== bmTarget, '……说明不是靠 scrollTop 记的（同一处已经不是同一个像素了）',
    `${bmTarget} → ${again.y}`);

  // 收起中译，把版式还原成后面截图要的样子。
  // 这里有个意外收获：第 06 节在前面「划重点」时被自动展开过，收起中译那一下把它也收了，
  // 于是书签上方的内容短了两百来像素，书签在文档里的位置也跟着往下挪了。
  // 正因为记的是"哪一段"不是"第几像素"，它才挪得对；所以这一步按它现在的位置回去。
  await evalJs(`document.getElementById('allzh').click()`);
  await sleep(700);
  await evalJs(`window.scrollTo(0, Math.round(window.BRA.motion.bookmark.at()))`);
  await sleep(240);

  const near = await evalJs(`(() => {
    const rec = JSON.parse(localStorage.getItem('bra.bookmark:' + location.pathname));
    let el = document.body;
    for (const p of rec.path.split('.')) el = el.children[+p];
    const r = el.getBoundingClientRect();
    return { y: Math.round(scrollY), top: Math.round(r.top), dy: rec.dy,
             at: Math.round(window.BRA.motion.bookmark.at()),
             open: document.querySelectorAll('.sec.open').length,
             max: Math.round(document.documentElement.scrollHeight - innerHeight) };
  })()`);
  ok(near.at !== bmTarget, '上方内容变了，书签自己跟到了新位置（还是同一行）',
    `${bmTarget} → ${near.at}，落点 top=${near.top} 仍是原偏移 ${near.dy}，人停在 ${near.y} / 页高上限 ${near.max}`);

  // 点之前先「退半步再回来」：探针是用 scrollTo 硬跳的，从上方跳回来时最后一步是
  // 「向上」，顶栏按方向判断会收起来，按钮跟着 translateY 移出视口，点击就落空了。
  // 退 8px 再回到书签位置，最后一步是「向下」，顶栏就还在——这也更像真人滚到位的样子。
  const atNow = await evalJs(`Math.round(window.BRA.motion.bookmark.at())`);
  await evalJs(`window.scrollTo(0, ${atNow - 8})`);
  await sleep(160);
  await evalJs(`window.scrollTo(0, ${atNow})`);
  await sleep(300);
  const ready = await bmPt();
  ok(ready.shown, '点撤销前顶栏在（否则按钮在视口外）', `top=${ready.top}`);

  await bmClick();
  const bm2 = await evalJs(`(() => {
    const b = document.getElementById('tbbm');
    return { cls: b.classList.contains('bm'), pressed: b.getAttribute('aria-pressed'),
             title: b.title, raw: localStorage.getItem('bra.bookmark:' + location.pathname),
             has: window.BRA.motion.bookmark.has() };
  })()`);
  ok(!bm2.cls && bm2.pressed === 'false' && !bm2.has, '在书签上再点一下：撤销', `title=${bm2.title}`);
  ok(bm2.raw === null, '本页的存档一并清掉');

  // 长按 0.6 秒 = 改记到当前位置；手指抬起补的那一次 click 不能把刚记的撤掉
  await evalJs(`window.scrollTo(0, 620)`);
  await sleep(200);
  const lp = await bmPt();
  await mouse('mousePressed', lp.x, lp.y);
  await sleep(760);
  await mouse('mouseReleased', lp.x, lp.y);
  await sleep(260);
  const held = await evalJs(`(() => {
    const rec = JSON.parse(localStorage.getItem('bra.bookmark:' + location.pathname) || 'null');
    return { y: rec && rec.y, now: Math.round(scrollY),
             cls: document.getElementById('tbbm').classList.contains('bm') };
  })()`);
  ok(held.cls && held.y !== null && Math.abs(held.y - held.now) <= 2,
    '长按 0.6 秒：改记到当前位置（抬起那一下没把它撤掉）', `记在 ${held.y}，人在 ${held.now}`);

  // 右键同一件事，走 contextmenu
  await evalJs(`window.scrollTo(0, 1480)`);
  await sleep(200);
  const rc = await evalJs(`(() => {
    const b = document.getElementById('tbbm');
    b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const rec = JSON.parse(localStorage.getItem('bra.bookmark:' + location.pathname) || 'null');
    return { y: rec && rec.y, now: Math.round(scrollY) };
  })()`);
  ok(rc.y !== null && Math.abs(rc.y - rc.now) <= 2, '右键：改记到当前位置', `记在 ${rc.y}，人在 ${rc.now}`);
  await evalJs(`localStorage.removeItem('bra.bookmark:' + location.pathname);
                window.BRA.motion.bookmark.clear()`);


  // 留几张图供肉眼复核：刊头（宽屏 / 窄屏）+ 正文一段
  const fs = await import('node:fs');
  // 截图落在「被测页面所在的目录」，不假设有 tools/ 文件夹
  const SHOT_DIR = path.dirname(path.resolve(PAGE));
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path.join(SHOT_DIR, '.shot-' + name + '.png'), Buffer.from(r.data, 'base64'));
  };
  await evalJs(`window.scrollTo(0, 0)`);
  await sleep(300);
  await shot('head-1440');

  const bodyPt = await evalJs(`(() => {
    const s = document.querySelector('.sec');
    s.scrollIntoView({ block: 'start', behavior: 'instant' });
    return Math.round(window.scrollY);
  })()`);
  await sleep(250);
  await shot('body-1440');

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await evalJs(`window.scrollTo(0, 0)`);
  await sleep(400);
  await shot('head-390');
  console.log('  截图已存到 .shot-*.png（正文起于 y=' + bodyPt + '）');

  console.log(`\n通过 ${pass} 项，失败 ${fail} 项`);
  ws.close();
  return fail === 0;
}

function cleanup() {
  try { chrome.kill(); } catch { /* 已经退了 */ }
  // Chrome 的 profile 目录里常有刚写的文件，删不干净不算错，别让它盖住测试结果
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch { /* ignore */ }
}

main()
  .then((okAll) => { cleanup(); process.exit(okAll ? 0 : 1); })
  .catch((e) => { console.error('探针出错：', e.message || e); cleanup(); process.exit(2); });
