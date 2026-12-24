/* ============================================================
   中英导读_文章 / bilingual_reading_article
   motion · 顶栏显隐 + 阅读进度 + 书签 + 回到顶部
   ------------------------------------------------------------
   全页所有「跟着滚动走」的动效都集中在这一个文件里：
     · 顶上那条 2px 的阅读进度线（只写 scaleX）
     · 浮动顶栏的滑出 / 收起（只写 translateY）
     · 书签（记下读到哪、一点就回来）
     · 回到顶部按钮
   和样式层同一个原则：只改 transform，不改任何会引起 reflow 的属性。

   ---------- 书签怎么工作 ----------
   按钮在「回到顶部」左边，只此一枚，所以把几件事压在同一个点上：

     没记过，点一下 ......... 记下当前这一处，点亮
     记过了、人不在书签上 ... 滚回书签（点亮保持）
     记过了、人正在书签上 ... 取消书签（熄灭）
     长按 0.6 秒 / 右键 ..... 把书签改记到当前位置（位置没变时也能看见它跳一下）

   为什么"人在书签上再点就是取消"：一枚按钮要同时管记、回、撤三件事，
   只有"你在不在那儿"这一条能把它们分开，而且它和直觉一致——
   站在书签旁边再点一下，就是把书签取下来。为了让这条能看懂，
   title / aria-label 会跟着位置改写（回到书签 / 取消书签）。

   ---------- 记的是"哪一处"，不是"多少像素" ----------
   存的是「正文里某个块级元素的 DOM 路径 + 它当时离视口顶多远（dy）」，
   另存一份整页比例做退路。只存 scrollTop 不行：换个窗口宽度、放下几条中译，
   同一个 scrollTop 指的就是完全不同的段落了。恢复时按元素重新算：
       目标 = 该元素现在的文档位置 − 当初的 dy
   所以哪怕中途改过版式、换过字号，回去的还是同一句话。
   元素路径失效（内容被换掉了）才退到比例法。

   存在 localStorage，键按页面路径分开（bra.bookmark:<pathname>），
   所以 article.html 和 article-ch01.html 各有各的书签，互不覆盖。
   读不到 / 写不进（隐私模式、某些 file:// 环境）就只记在内存里，本次会话照常可用。
   ============================================================ */
(function () {
  'use strict';

  var BRA = window.BRA = window.BRA || {};

  var bar = document.getElementById('progress');
  var tb  = document.getElementById('topbar');
  if (!tb) return;                       /* 没有顶栏就什么都不用做 */

  /* ---- 顶栏显隐只认方向，不认位置 ----
     向下滚（dy>0）：累积超过 9px 才收起，滤掉手指/触控板的微抖；
     向上滚（dy<0）：累积超过 5px 就展开，回看的意图要立刻响应；
     dy===0（停住、惯性停摆）：什么都不做，保持当前状态。
     所以"往下看"才收，"往回看"和"不动"都留着。 */
  var tbShown = true;
  var lastY = document.documentElement.scrollTop || window.pageYOffset || 0;
  var acc = 0;
  var skipUntil = 0;            /* 程序化跳转期间别拿逐帧滚动去判方向（见 tbTick） */
  var bmSync = null;            /* 书签那边的"标题该改了吗"，定义在文件后半段 */

  function tbSet(on) {
    if (on === tbShown) return;
    tbShown = on;
    tb.classList.toggle('show', on);              /* 收起后由 CSS 的 visibility 延迟移出焦点树 */
    if (bar) bar.classList.toggle('tb-low', on);  /* 进度线跟着贴住顶栏下边缘 */
  }

  function tbTick(y) {
    var dy = y - lastY;

    /* 程序化跳转（书签 / 回到顶部）期间：一段平滑滚动会连着吐出几十个 scroll 事件，
       方向判断会把顶栏甩上甩下。这段时间只对齐基准、不动状态，
       等落定之后再照常按方向走。 */
    if (skipUntil && now() < skipUntil) { lastY = y; return; }

    if (!dy) return;                    /* 停住：保持现状 */

    if (dy > 0) {
      acc = acc > 0 ? acc + dy : dy;
      if (acc > 9) tbSet(false);
    } else {
      acc = acc < 0 ? acc + dy : dy;
      if (acc < -5) tbSet(true);
    }
    lastY = y;
    tb.classList.toggle('solid', y > 6);   /* 离开页顶才画分割线和投影 */
  }

  function update() {
    var doc = document.documentElement;
    var y = doc.scrollTop || window.pageYOffset || 0;
    var max = doc.scrollHeight - doc.clientHeight;
    var p = max > 0 ? y / max : 0;
    if (p < 0) p = 0; else if (p > 1) p = 1;
    if (bar) bar.style.transform = 'scaleX(' + p + ')';   /* 进度只靠这条线表达，不显示百分比 */
    tbTick(y);
    if (bmSync) bmSync();          /* 书签：位置变了，title 可能换一种说法 */
  }

  /* 约 60fps 的节流，且保证尾巴上补算一次。
     不用 requestAnimationFrame 单点解锁：一帧没来（后台标签页、被节流的
     iframe、某些 WebView）就会把开关永久卡住，滚动再也不响应。
     这里等待窗口内先挂一个尾调用，最后一帧永远不会丢。 */
  var lastRun = 0, tail = 0;
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  function onScroll() {
    var gap = 16 - (now() - lastRun);
    if (gap > 0) {
      if (!tail) tail = setTimeout(function () { tail = 0; onScroll(); }, gap);
      return;
    }
    lastRun = now();
    update();
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', function () {
    /* 视口变化会让 scrollTop 跳一下，重新对基准，免得误判成"往下看" */
    lastY = document.documentElement.scrollTop || window.pageYOffset || 0;
    acc = 0;
    /* 版式变了，书签所在的那一段也挪了位置；onScroll 里会按元素重算并顺手改 title，
       所以这里不用另外处理 */
    onScroll();
  });

  update();

  /* ---- 回到顶部（交给 CSS 的 scroll-behavior，尊重"减少动效"偏好） ---- */
  var tbTop = document.getElementById('tbtop');
  if (tbTop) tbTop.addEventListener('click', function () {
    lastY = 0; acc = 0;      /* 先对好基准：这一跳不算"往上回看" */
    window.scrollTo(0, 0);
    /* 程序化滚动不保证派发 scroll 事件（部分 WebView、无头环境都不发），
       所以状态在这里直接落定，别等监听器 */
    tbSet(true);             /* 回到顶部，顶栏一定是展开的 */
    tb.classList.remove('solid');
    update();                /* 进度条归零 */
  });

  /* ============================================================
     书签
     ============================================================ */
  var bmBtn  = document.getElementById('tbbm');
  var BM_KEY = 'bra.bookmark:' + location.pathname;
  var bmRec  = null;      /* 存下来的那一份：{ path, dy, y, ratio, t } */
  var bmHas  = false;     /* 现在有没有书签 */
  var bmHere = null;      /* 上一次判定的"人在不在书签上"，只用来减少无谓的属性写入 */
  var BM_TOL = 70;        /* 落在这几十像素内就算"人就在书签上"——一段话的距离 */

  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function Y() { return document.documentElement.scrollTop || window.pageYOffset || 0; }

  /* ---- 元素 → 路径 → 元素 ----
     路径是一串"在父元素里排第几"，从 body 一路数下来，只数元素、不数文本节点。
     只要正文结构没被改写，这串下标就是稳的；比记 nth-child 选择器省事，
     也不必给每个段落预先编号。 */
  function pathOf(el) {
    var seg = [];
    while (el && el.nodeType === 1 && el !== document.body) {
      var p = el.parentNode;
      if (!p || p.nodeType !== 1) return '';
      var i = 0, c = p.firstElementChild;
      while (c && c !== el) { i++; c = c.nextElementSibling; }
      if (!c) return '';
      seg.unshift(i);
      el = p;
    }
    return seg.join('.');
  }

  function nodeAt(path) {
    var el = document.body;
    if (!path) return el;
    var parts = path.split('.');
    for (var i = 0; i < parts.length; i++) {
      el = el && el.children[+parts[i]];
      if (!el) return null;
    }
    return el;
  }

  /* ---- 视口顶上那一块是谁 ----
     从正文里所有能当"落点"的元素中，挑"顶端已经在视口上沿之上、但离上沿最近"的那一个：
     它就是此刻正被读的那一段。一个都没跨过线（人还在刊头）时，取下面第一个可见块。 */
  var BLOCKS = 'p, h2, h3, blockquote, figure, figcaption, li, .sec-head, .seg';
  function blockOf() {
    var root = document.querySelector('main.page') || document.body;
    var all = root.querySelectorAll(BLOCKS);
    var best = null, bestTop = -Infinity, below = null;
    for (var i = 0; i < all.length; i++) {
      var r = all[i].getBoundingClientRect();
      if (!r.height && !r.width) continue;          /* 折叠收起、看不见的，不当落点 */
      if (r.top <= 2) { if (r.top > bestTop) { bestTop = r.top; best = all[i]; } }
      else if (!below) below = all[i];
    }
    return best || below || root;
  }

  /* ---- 书签现在在文档的第几像素 ----
     每次都按元素现算，所以展开中译、改字号、换窗口宽度之后它自己就跟过去了。
     只有元素已经不在了（正文被换掉）才退到比例法。 */
  function bmAt() {
    if (!bmRec) return null;
    var el = nodeAt(bmRec.path);
    if (el) {
      var r = el.getBoundingClientRect();
      if (r.height || r.width) return r.top + Y() - bmRec.dy;
    }
    var doc = document.documentElement;
    var max = doc.scrollHeight - doc.clientHeight;
    if (bmRec.ratio != null && max > 0) return bmRec.ratio * max;
    return bmRec.y != null ? bmRec.y : 0;
  }

  /* "人在不在书签上"。每次现算，不缓存：版式随时会变（放下几条中译、改字号、转屏幕），
     位置一旦存成一个数放在那儿，过一会儿就不作数了，而算一次只是一个 rect。 */
  function onBookmark() {
    if (!bmHas) return false;
    var at = bmAt();
    return at != null && Math.abs(Y() - at) < BM_TOL;
  }

  /* ---- 一个按钮，三种说法 ----
     站在书签上再点一下就取消——这件事光看图标看不出来，所以 title 得跟着位置改口。
     h 可以传进来（调用者刚算过，别再算一遍）。 */
  function paint(h) {
    if (!bmBtn) return;
    if (typeof h !== 'boolean') h = onBookmark();
    bmBtn.classList.toggle('bm', bmHas);
    bmBtn.setAttribute('aria-pressed', bmHas ? 'true' : 'false');
    var label = !bmHas ? '在这里加书签' : (h ? '取消这个书签' : '回到书签');
    bmBtn.title = label;
    bmBtn.setAttribute('aria-label', label);
    bmHere = h;
  }

  /* 记上 / 改记时跳一下。先摘类再读一次布局，动画才会重放。 */
  function pop() {
    if (!bmBtn) return;
    bmBtn.classList.remove('pop');
    void bmBtn.offsetWidth;
    bmBtn.classList.add('pop');
  }

  /* 跳转期间把方向判断冻住（见 tbTick）。基准也一起对好，这一跳不算"往下看"。 */
  function lockScroll(ms) {
    skipUntil = now() + ms;
    lastY = Y();
    acc = 0;
  }

  function store() {
    try {
      if (bmRec) localStorage.setItem(BM_KEY, JSON.stringify(bmRec));
      else localStorage.removeItem(BM_KEY);
    } catch (e) { /* 隐私模式 / 某些 file:// 环境：只记在内存里，本次会话照常可用 */ }
  }

  function load() {
    try {
      var o = JSON.parse(localStorage.getItem(BM_KEY) || 'null');
      if (o && typeof o.path === 'string') return o;
    } catch (e) { /* 存的东西坏了就当没记过 */ }
    return null;
  }

  function save() {
    var y = Y();
    var el = blockOf();
    var doc = document.documentElement;
    var max = doc.scrollHeight - doc.clientHeight;
    bmRec = {
      path:  el ? pathOf(el) : '',
      dy:    el ? Math.round(el.getBoundingClientRect().top) : 0,
      y:     Math.round(y),
      ratio: max > 0 ? Math.round((y / max) * 1e5) / 1e5 : 0,
      t:     Date.now()
    };
    bmHas = true;
    store();
    paint();
    pop();
  }

  function clear() {
    bmRec = null;
    bmHas = false;
    store();
    paint();
  }

  function restore() {
    var top = bmAt();
    if (top == null) return;
    var doc = document.documentElement;
    var max = doc.scrollHeight - doc.clientHeight;
    if (top < 0) top = 0; else if (max > 0 && top > max) top = max;
    lockScroll(reduce ? 160 : 900);
    try { window.scrollTo({ top: top, behavior: reduce ? 'auto' : 'smooth' }); }
    catch (e) { window.scrollTo(0, top); }
    /* 程序化滚动不一定派发 scroll 事件（部分 WebView、无头环境都不发），
       所以顶栏状态在这里先落定，别等监听器 */
    tbSet(true);
    tb.classList.toggle('solid', top > 6);
    paint();
  }

  function toggle() {
    if (!bmHas) save();
    else if (onBookmark()) clear();
    else restore();
  }

  /* ---- 事件 ----
     点 = 记 / 回 / 撤；长按 0.6 秒 或 右键 = 改记到当前位置。
     长按之后手指抬起还会补一个 click，得吃掉，不然刚记上又被自己撤掉。 */
  var pressTimer = 0, eatClick = false;
  function pressStart() {
    eatClick = false;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(function () {
      pressTimer = 0;
      eatClick = true;
      save();
    }, 600);
  }
  function pressStop() { clearTimeout(pressTimer); pressTimer = 0; }

  if (bmBtn) {
    bmBtn.addEventListener('click', function () {
      if (eatClick) { eatClick = false; return; }
      toggle();
    });
    bmBtn.addEventListener('pointerdown', function (e) { if (e.button === 0 || e.pointerType !== 'mouse') pressStart(); });
    bmBtn.addEventListener('pointerup', pressStop);
    bmBtn.addEventListener('pointercancel', pressStop);
    bmBtn.addEventListener('pointerleave', pressStop);
    bmBtn.addEventListener('contextmenu', function (e) { e.preventDefault(); pressStop(); save(); });
  }

  /* 滚动时看 title 要不要改口；判定结果没变就一个属性都不碰。 */
  bmSync = function () {
    if (!bmHas) return;
    var h = onBookmark();
    if (h !== bmHere) paint(h);
  };

  /* 载入：只点亮，不跳。
     刷新时把人从阅读位置拽走是很讨厌的——浏览器自己有恢复滚动的机制，
     书签该做的是"你说回，我才回"。 */
  bmRec = load();
  bmHas = !!bmRec;
  paint();

  BRA.motion = {
    set: tbSet,
    update: update,
    bookmark: {
      has: function () { return bmHas; },
      at: function () { return bmHas ? bmAt() : null; },   /* 现算，别给缓存 */
      save: save,
      clear: clear,
      restore: restore
    }
  };
})();