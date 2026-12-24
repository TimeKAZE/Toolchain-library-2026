/* ============================================================
   中英导读_文章 / bilingual_reading_article
   fold · 中译折叠 + 顶栏总开关
   ------------------------------------------------------------
   默认只读英文，中文按需放下。一共三类折叠单元：
     · 每个小节 .sec  —— 「中译」开关，整节连中文副题一起展开
     · 导语 .lede-cn  —— 自己的开关，贴在英文段落下面
     · 附属信息 .pull-cn / .fig-cn / .next-cn
                        不给独立箭头，只归顶栏那枚总开关统管
   结构统一是 .fold > .fold-in，靠 CSS 的 grid 0fr→1fr 做高度动画，
   内容多长都适用，不用写死 max-height。

   对外接口（挂到 window.BRA.fold）：
     parts     折叠单元数组 [{ node, btn }]，align.js 靠它自动展开高亮目标
     setPart() 开/关单个单元（同步 aria-expanded / aria-hidden）
     refresh() 重新核算总开关状态
   ============================================================ */
(function () {
  'use strict';

  var BRA = window.BRA = window.BRA || {};

  var PARTS = [];            /* { node, btn }：node 是 <section> 或 .fold，统一开关 */

  /* 把一个元素收进 .fold > .fold-in 里，返回外层 .fold */
  function makeFold(el) {
    if (!el || (el.parentNode && el.parentNode.classList.contains('fold-in'))) return null;
    var wrap = document.createElement('div');
    wrap.className = 'fold';
    var inner = document.createElement('div');
    inner.className = 'fold-in';
    el.parentNode.insertBefore(wrap, el);
    wrap.appendChild(inner);
    inner.appendChild(el);
    return wrap;
  }

  function newBtn() {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tr-btn';
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<span>中译</span><i class="chev"></i>';
    return btn;
  }

  function setPart(p, on) {
    /* 收起之前先跟荧光笔打个招呼。
       场景：选中英文 → 这一块被自动展开、中文侧亮起荧光笔 →
       用户看着对照结果够了，点「中译 ⌃」想收起来。
       但驱动高亮的那个选区还在原文里，下一次同步会立刻把它重新展开，
       按钮看起来"点了没反应"。所以收起时把这块的高亮和选区一起撤掉。
       （只有这块真的在亮时才动手，不会误伤别处的选区。） */
    if (!on && BRA.align && BRA.align.dismiss) BRA.align.dismiss(p.node);

    p.node.classList.toggle('open', on);
    if (p.btn) p.btn.setAttribute('aria-expanded', on ? 'true' : 'false');
    /* 收起时内容只是被 overflow 裁掉，读屏软件照样会念出来，
       所以同步一个 aria-hidden。用属性而不是 visibility，动画不受影响。 */
    var inner = p.node.querySelector('.fold-in');
    if (inner) inner.setAttribute('aria-hidden', on ? 'false' : 'true');
  }

  /* ---------- ① 各小节：把 .tr 里的中文搬进折叠块，把「中译」标签换成开关 ---------- */
  var secs = document.querySelectorAll('.body .sec');
  Array.prototype.forEach.call(secs, function (sec) {
    var tr = sec.querySelector('.tr');
    if (!tr) return;
    var zhs = Array.prototype.slice.call(tr.querySelectorAll('.zh'));
    if (!zhs.length) return;

    var wrap = document.createElement('div');
    wrap.className = 'fold';
    var inner = document.createElement('div');
    inner.className = 'fold-in';
    zhs.forEach(function (p) { inner.appendChild(p); });   /* 按原顺序搬进去 */
    wrap.appendChild(inner);

    var btn = newBtn();
    var part = { node: sec, btn: btn };
    btn.addEventListener('click', function () {
      setPart(part, !part.node.classList.contains('open'));
      refresh();
    });

    var tag = tr.querySelector('.tag');
    if (tag) tr.replaceChild(btn, tag); else tr.insertBefore(btn, tr.firstChild);
    tr.appendChild(wrap);
    PARTS.push(part);
  });

  /* ---------- ② 导语的译文：自带开关，夹在英文段落和折叠块之间 ---------- */
  (function () {
    var cn = document.querySelector('.lede-cn');
    var lede = document.querySelector('.lede');
    if (!cn || !lede) return;
    var fold = makeFold(cn);
    if (!fold) return;
    fold.classList.add('fold-lede');
    var btn = newBtn();
    btn.classList.add('lede-btn');
    var part = { node: fold, btn: btn };
    btn.addEventListener('click', function () {
      setPart(part, !part.node.classList.contains('open'));
      refresh();
    });
    lede.parentNode.insertBefore(btn, fold);
    PARTS.push(part);
  })();

  /* ---------- ③ 附属信息里的中文：没有独立箭头，交给顶栏总开关 ----------
     刊头的中文主标题 .h1-cn 与文末术语表不参与折叠，它们不是"译文"。 */
  ['.pull-cn', '.fig-cn', '.next-cn'].forEach(function (sel) {
    var f = makeFold(document.querySelector(sel));
    if (f) PARTS.push({ node: f, btn: null });
  });

  /* 初始一律收起，顺便把 aria-hidden / aria-expanded 标好 */
  PARTS.forEach(function (p) { setPart(p, false); });

  /* ---------- 顶栏那枚胶囊总开关 ---------- */
  var allBtn = document.getElementById('allzh');

  function isAllOpen() {
    if (!PARTS.length) return false;
    return PARTS.every(function (p) { return p.node.classList.contains('open'); });
  }

  /* 文案固定是「中译」，开合状态交给 .on 和 aria-pressed。
     全部展开才算开；用户手动开了一两节，开关自己会回到关的位置。 */
  function refresh() {
    if (!allBtn) return;
    var on = isAllOpen();
    allBtn.classList.toggle('on', on);
    allBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    allBtn.setAttribute('aria-label', on ? '隐藏全部中译' : '显示全部中译');
    allBtn.setAttribute('title', on ? '隐藏全部中译' : '显示全部中译');
  }

  if (allBtn) {
    allBtn.addEventListener('click', function () {
      var on = !isAllOpen();
      PARTS.forEach(function (p) { setPart(p, on); });
      refresh();
    });
  }
  refresh();

  BRA.fold = { parts: PARTS, setPart: setPart, refresh: refresh, isAllOpen: isAllOpen };
})();
