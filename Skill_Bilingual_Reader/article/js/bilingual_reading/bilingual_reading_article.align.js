/* ============================================================
   中英导读_文章 / bilingual_reading_article
   align · 中英对照荧光笔（引擎）
   ------------------------------------------------------------
   选中一侧的文字，自动给另一侧的对应项打荧光笔。三级精度，逐级回退：

     ① 词 / 短语级  —— lexicon.js 的 ALIGN 词表，加载时自动包 span[data-w]
     ② 术语级       —— 手写的 <span class="k" data-k="green">，中英两侧同名
     ③ 意群级       —— <span class="seg" data-a="a1">，一个可独立对应的分句

   适用范围：正文 09 各小节，以及 08 引言（引言不在 .sec 里，编号用 L1/L2…）。
   图注、术语表、下期预告属附属信息，没有独立对照，选中不响应。

   规则只有两条：
     · 选区完整落在一个「对照单元」内（一个词条或一个术语）→ 只亮另一侧那一个词
     · 选区跨出了单元（选了半句、几个词、整句）→ 扩散到所在意群，亮整句译文
   理由：中英语序不同，从半句截出来的片段常常对不上，整句才是唯一可靠的单位。

   本文件是通用引擎，不含任何本期内容；词表在 lexicon.js。
   挂在 window.BRA 上：pairs = 实际生效的词级对照组数。
   ============================================================ */
(function () {
  'use strict';

  var BRA = window.BRA = window.BRA || {};

  var scope = document.querySelector('.body');
  if (!scope) { BRA.pairs = 0; return; }

  var ALIGN = window.BRA_ALIGN || {};     /* 词级对齐词典，见 lexicon.js */

  /* ---------- 1. 工具：文本节点 / 区间包装 / 落点规划 ---------- */

  /* 取元素内全部文本节点（含嵌套 span 中的），按文档顺序 */
  function textNodes(el) {
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null, false);
    var out = [], n;
    while ((n = w.nextNode())) out.push(n);
    return out;
  }

  /* 把 el 内 [start,end) 这段字符包进 span[data-w=id]。
     只切分文本节点、不增删字符，所以字符偏移在多次调用之间保持稳定。 */
  function wrapRange(el, start, end, id) {
    var nodes = textNodes(el), pos = 0;
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i], from = pos, to = pos + node.nodeValue.length;
      pos = to;
      if (to <= start || from >= end) continue;
      var a = Math.max(start, from) - from;   /* 该节点内的起点 */
      var b = Math.min(end, to) - from;       /* 该节点内的终点 */
      var t = node;
      if (a > 0) t = node.splitText(a);                    /* 切掉前面，t 从 a 起 */
      if (b - a < t.nodeValue.length) t.splitText(b - a);  /* 在终点截断，余下留在原地 */
      var s = document.createElement('span');
      s.setAttribute('data-w', id);
      t.parentNode.insertBefore(s, t);
      s.appendChild(t);
    }
  }

  /* 为每个短语挑一个互不重叠的落点：长短语优先，免得被短词抢先切开 */
  function plan(text, phrases) {
    var items = [], used = [], out = {};
    for (var i = 0; i < phrases.length; i++) {
      var p = phrases[i];
      if (!p) continue;
      var occ = [], at = 0;
      while ((at = text.indexOf(p, at)) > -1) { occ.push(at); at += p.length; }
      if (occ.length) items.push({ i: i, n: p.length, occ: occ });
    }
    items.sort(function (x, y) { return y.n - x.n; });
    function free(s, e) {
      for (var k = 0; k < used.length; k++) if (s < used[k][1] && e > used[k][0]) return false;
      return true;
    }
    for (var j = 0; j < items.length; j++) {
      var it = items[j];
      for (var m = 0; m < it.occ.length; m++) {
        var s = it.occ[m], e = s + it.n;
        if (free(s, e)) { used.push([s, e]); out[it.i] = [s, e]; break; }
      }
    }
    return out;
  }

  /* 一个意群该去哪个范围里找它的"另一半"？
     · 在小节里 → 就锁在这一节，不同节的同号 seg 不会串台；
     · 不在小节里（引言这类）→ 退到整篇文章 .body，
       靠 data-a 本身唯一来保证配得上（引言的编号是 L1/L2…，与 a1/a2 不会撞）。 */
  function pairScope(el) {
    return (el.closest && el.closest('.sec')) || scope;
  }

  /* 列出全篇所有意群，并给出它在词表里的索引键。
     小节 → "S<节序>/<data-a>"（节内会重号，所以必须带节序）
     引言 → 直接就是 "L1"/"L2"…（seg 编号自带 L 前缀、全篇唯一，不用再加组名） */
  function segmentsOf() {
    var out = [], i;
    var secs = scope.querySelectorAll('.sec');
    for (i = 0; i < secs.length; i++) {
      var segs = secs[i].querySelectorAll('.seg[data-a]');
      for (var g = 0; g < segs.length; g++) {
        out.push({ el: segs[g], key: 'S' + (i + 1) + '/' + segs[g].getAttribute('data-a') });
      }
    }
    /* 引言不在 .sec 里，单独扫一遍 */
    var lede = scope.querySelectorAll('.lede .seg[data-a], .lede-cn .seg[data-a]');
    for (i = 0; i < lede.length; i++) {
      out.push({ el: lede[i], key: lede[i].getAttribute('data-a') });
    }
    return out;
  }

  /* 给每个意群的中英两侧自动打词级锚点，返回英文侧的锚点数（≈ 组数） */
  function buildWords() {
    var list = segmentsOf();
    for (var si = 0; si < list.length; si++) {
      var item = list[si], segEl = item.el;
      var dict = ALIGN[item.key];
      if (!dict) continue;
      /* 判英中：正文侧是 .en 或带 lang="en" 的块（引言就是这么标的），
         其余一律当中文侧。只认 .en 的话，引言会被误判成中文，
         结果中文侧被打了锚点、英文侧没有，配对直接断掉。 */
      var isEn = !!(segEl.closest('.en') || segEl.closest('[lang="en"]'));
      var phrases = [];
      for (var pi = 0; pi < dict.length; pi++) phrases.push(isEn ? dict[pi][1] : dict[pi][0]);
      var hit = plan(segEl.textContent, phrases);
      for (var idx in hit) {
        /* 两侧用同一个 id：索引键 + 词条序号 */
        wrapRange(segEl, hit[idx][0], hit[idx][1],
                  'w' + item.key.replace('/', '-') + '-' + idx);
      }
    }
    /* 统计真正落到英文侧的组数（跨标签的短语会拆成几段，按 id 去重）。
       正文在 .en 里，引言在 .lede 里，两处都要算。 */
    var seen = {}, els = scope.querySelectorAll('.en [data-w], .lede [data-w]');
    for (var e = 0; e < els.length; e++) seen[els[e].getAttribute('data-w')] = 1;
    return Object.keys(seen).length;
  }

  /* ---------- 2. 打包词级锚点，留好三级索引 ---------- */
  var PAIRS = buildWords();
  BRA.pairs = PAIRS;                       /* stats.js 会把数字写进「N 组词级对照」 */

  var SEGS  = Array.prototype.slice.call(scope.querySelectorAll('.seg'));
  var KWS   = Array.prototype.slice.call(scope.querySelectorAll('[data-k]'));
  var WORDS = Array.prototype.slice.call(scope.querySelectorAll('[data-w]'));

  /* ---------- 3. 高亮与选区判定 ---------- */

  /* 两个范围是否真的相交（不含仅仅相邻的情况） */
  function overlap(range, el) {
    var r = document.createRange();
    r.selectNodeContents(el);
    return range.compareBoundaryPoints(Range.END_TO_START, r) < 0 &&
           range.compareBoundaryPoints(Range.START_TO_END, r) > 0;
  }

  /* 要标的地方如果正收在中译里，先把那一处展开 —— 否则荧光笔打在看不见的文本上 */
  function reveal(el) {
    var F = BRA.fold;
    if (!F || !el.closest) return;
    var host = el.closest('.sec');
    var node = host || el.closest('.fold');
    if (!node) return;
    for (var i = 0; i < F.parts.length; i++) {
      if (F.parts[i].node === node && !node.classList.contains('open')) {
        F.setPart(F.parts[i], true);
        F.refresh();
      }
    }
  }

  /* 只增删差异，避免拖选过程中反复触发过渡动画 */
  function paint(targets) {
    for (var t = 0; t < targets.length; t++) reveal(targets[t]);

    var cur = document.querySelectorAll('.hl');
    for (var i = 0; i < cur.length; i++) {
      if (targets.indexOf(cur[i]) === -1) cur[i].classList.remove('hl');
    }
    for (var j = 0; j < targets.length; j++) {
      if (!targets[j].classList.contains('hl')) targets[j].classList.add('hl');
    }
  }

  /* 用户主动收起某块中译时由 fold.js 喊一声，把这一块的对照一起收掉。
     高亮是"选区的影子"：选区还在原文里，下一次 selectionchange 就会把高亮
     重新算出来、并顺手把折叠块重新展开——按钮看起来就是"点了没反应"。
     所以这里清高亮的同时必须把选区也撤掉，才是真的收起来了。
     这块没在亮时直接返回，免得顺手清掉别处正在看的对照。 */
  function dismiss(node) {
    if (!node || !node.querySelector) return;
    if (!node.querySelector('.hl')) return;

    var cur = node.querySelectorAll('.hl');
    for (var i = 0; i < cur.length; i++) cur[i].classList.remove('hl');

    var sel = window.getSelection && window.getSelection();
    if (sel && sel.rangeCount) sel.removeAllRanges();
  }

  function sameIn(sec, selector) {
    return sec ? Array.prototype.slice.call(sec.querySelectorAll(selector)) : [];
  }
  function squash(el) { return el.textContent.replace(/\s+/g, ''); }
  /* 只留文字本身：标点、引号、破折号都不参与比对，"products," 和 "products" 同等看待 */
  function bare(s) { return s.replace(/[\s\p{P}]/gu, ''); }

  /* 选区是不是"完整待在一个对照单元里"？
     单元 = 一个词条 [data-w]（跨标签时会拆成几段，按 id 归组）或一个手写术语 [data-k]。
     是 → { attr, val, sec }；否 → null（跨了单元、或压根没落在单元里），交给整句扩散。 */
  function unitOf(range, text) {
    var i, grp = [], seen = {}, attr = 'data-w';

    for (i = 0; i < WORDS.length; i++) {
      if (overlap(range, WORDS[i])) {
        seen[WORDS[i].getAttribute('data-w')] = 1;
        grp.push(WORDS[i]);
      }
    }
    if (!grp.length) {                       /* 没踩到词条，再试手写术语 */
      attr = 'data-k';
      for (i = 0; i < KWS.length; i++) {
        if (overlap(range, KWS[i])) {
          seen[KWS[i].getAttribute('data-k')] = 1;
          grp.push(KWS[i]);
        }
      }
      if (!grp.length) return null;
    }

    var ids = Object.keys(seen);
    if (ids.length !== 1) return null;        /* 横跨两个以上单元 → 不猜 */

    var joined = '';
    for (i = 0; i < grp.length; i++) joined += squash(grp[i]);
    var probe = bare(text);
    if (!probe || bare(joined).indexOf(probe) === -1) return null;   /* 有字跑出单元了 → 不猜 */

    return { attr: attr, val: ids[0], root: pairScope(grp[0]) };
  }

  function sync() {
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) { paint([]); return; }

    var range = sel.getRangeAt(0);
    if (!scope.contains(range.commonAncestorContainer)) { paint([]); return; }

    /* 注意：内容收在折叠区（高度 0、overflow:hidden）时，Selection.toString() 会返回空串，
       因为它按"可见渲染"取文本；Range.toString() 直接拼接文本节点，不受显示状态影响。 */
    var text = (sel.toString() || range.toString()).replace(/\s+/g, '');
    if (!text) { paint([]); return; }

    var hitSegs = SEGS.filter(function (s) { return overlap(range, s); });
    if (hitSegs.length > 10) { paint([]); return; }      /* 整页全选时不打扰 */

    /* ① 单个对照单元（一个词或一个术语）→ 只亮另一侧的那一个对应词。
          只标"另一侧"：被选中的那侧交给系统选区，避免两种底色叠在一起。 */
    var u = unitOf(range, text);
    if (u) {
      var pair = sameIn(u.root, '[' + u.attr + '="' + u.val + '"]');
      var other = pair.filter(function (el) { return !overlap(range, el); });
      if (other.length) { paint(other); return; }
    }

    /* ② 其余情况（半句、几个词、整句）→ 扩散到所在意群，亮另一侧的整句译文。
          中英语序不同，从半句截出来的片段经常对不上，整句才是可靠的对应单位。 */
    var t2 = [];
    hitSegs.forEach(function (s) {
      t2 = t2.concat(sameIn(pairScope(s), '.seg[data-a="' + s.getAttribute('data-a') + '"]'));
    });
    paint(t2.filter(function (el) { return !overlap(range, el); }));
  }

  /* ---------- 4. 监听选区 ---------- */
  var timer = null;
  document.addEventListener('selectionchange', function () {
    if (timer) clearTimeout(timer);
    timer = setTimeout(sync, 90);
  });
  /* 松手/抬手后立刻校准一次，移动端选区落定较慢，多等一拍 */
  document.addEventListener('mouseup', function () { setTimeout(sync, 0); });
  document.addEventListener('touchend', function () { setTimeout(sync, 160); }, { passive: true });

  BRA.align = { sync: sync, clear: function () { paint([]); }, dismiss: dismiss };
})();
