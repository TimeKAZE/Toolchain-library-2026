/* ============================================================
   中英导读_文章 / bilingual_reading_article
   mark · 文本标记 + 记笔记（独立组件 · 14）　v1.23
   ------------------------------------------------------------
   选中一段文字 → 选区下方浮起一条黑色圆角工具条：

     [ 文本操作 ]  [ 划重点 ]        ←── 一级，两个白色图标，宽恒定 74
          │             │
          │             └─ 整段划过重点之后，它下面挂着**图钉**：
          │                [ 记笔记 ]     ←── 二级，宽恒定 42
          └─ 点「文本操作」在它下面弹出**另一枚黑胶囊**：
             [ 加粗 ] [ 划线 ] [ 划掉 ]   ←── 二级，宽恒定 106

   为什么分两级、还竖着叠：横着长有物理上限。选中的字贴着屏幕右边时，
   一级已经贴着视口边，再往右长只能被夹住，最后几颗按钮就露不全。
   竖着叠以后，横向永远只有 74 / 106 / 42 三个固定宽度，怎么夹都放得下；
   以后要加操作也只往二级那一行里加，一级不会变宽。
   两枚二级各自对齐**它所属的那颗按钮**（不是整条条子的中心），
   所以一眼能看出是谁弹出来的；同一时刻只摊开一枚。

   「划重点」是浅绿荧光笔（--mk-hl）；三种文字格式各给文字加一层
   <span class="mk" data-mk="b|u|s">，不动字号行高，正文不会重排。

   标完不走：点某一项格式后，条子原地留着，只有那颗按钮亮起来，
   选区、展开区都不动。可以接着点下一项（加粗 → 划重点 → 划掉），
   一口气把一条文字收拾完。
   条子只在「真的点到别处」时收：空白、正文外、另选一段字、Esc、方向键。

   ---------- 记笔记（note）----------
   笔记挂在「划重点」上，不挂在任意一段字上——一道浅绿涂过去，说明
   "这一段是我在意的地方"，笔记才有个落脚的锚。图钉不是"点划重点才弹"，
   而是"这段字整段划了重点就自己出现"：划重点本身是开关，对着旧重点再点
   一下是取消，按开关来等于"补笔记要先取消再划回来"。

   一次划重点产生的几个 hl 壳靠 data-mk-gid 认亲，正文存在 NOTES[gid]
   （不写进 DOM：它是给人看的浮层，不是正文的一部分）。
   点图钉 → 展开编辑器 .mk-note-ed（输入框 + 取消 / 确定）；
   写完点这段重点里的任何一个词 → 笔记卡 .mk-note-card 浮出来；
   卡片上两颗灰图标：改（带回原文接着改）、删（只删笔记，绿底留着）。
   点空白、滚动、Esc 收回。

   编辑器与笔记卡都挂在 body 上、各自 fixed，不进 .mk-bar：
   ① 条子 user-select:none，编辑器要能打字选字；② 编辑器 232 宽，
   塞进去会把"一级永远 74 宽"这条规矩作废。

   笔记卡有两种摆法，由 fitCard() 决定：
     · 一行 → 横排，文字与图标竖向居中、整组横向居中；
     · 多行 → 竖排，图标退到底部一条固定高的白底工具条，卡有高度上限，
              文字超出就在卡里滚（右侧自绘 6px 滚动条）。
   判据是**竖排那一版**的行数（更宽：图标那格让给了文字），不是横排那一版。
   按横排判，有的笔记会渲染成"一行字 + 一条空页脚"，中间空一大块。
   数的是行盒（Range.getClientRects().length），不是"高度 ÷ 行高"——
   竖排时文字区上下带 padding，按高度算会多数出小半行。
   横排但正好挤成两行的（临界长度）挂 .tall，图标贴最后一行。

   摆位的公共算法是 placeAt(el, r, gap, dir, bounds, side)：
     r       锚矩形（选区、图钉胶囊，或以重点本身）
     dir     'above' / 'below' 强制方向；不给就自动挑放得下的一侧
     bounds  {left,right} 横向别越出这块（笔记卡用它贴着重点）
     side    两侧至少留多少（卡与编辑器传 20：它们是"一张纸"，
             贴到屏幕边看着就像被裁掉了；工具条不传，它可以贴边）
   两边都塞不下时挑空得多的一侧；连 side 都留不出来就直接对称居中。

   选中最小单位是**一个词**：拖选很难正好停在字上，松手后把选区两端
   各推一次，推到最近的词边界（Intl.Segmenter 切词，中英各自按词典；
   太老的浏览器退回到"拉丁字母连成串算一个词"）。所以标出来的东西
   不会是"reen desig"这种半个词。推的时机只有三个：鼠标松手、触摸结束、
   落笔之前——拖选过程中绝不推，那会把正在拖的那只手甩开。

   关键的一条：**选区被浏览器自己收掉，不等于用户走开了**。
   缩放、合成器刷新、输入法弹出、换个浏览器，都会顺手把选区清掉；
   如果把这当成"用户走了"，表现就是"点完加粗，条子立刻消失"。
   所以标完一项之后，条子认的是那批文本节点（targets），不是实时选区：
   选区没了照样能亮按钮、照样能再点一次撤回。

   和「中英对照荧光笔」（align.js）完全独立，互不干涉：
     · 那边用 .hl，黄底，自动打在「另一侧」，跟着选区走；
     · 这边用 .mk，绿底 / 加粗 / 线条，手动打「选中的这一侧」，留下不走。
   两套各管各的类名，同一条文字上叠着也不会互相擦掉，所以这边改 DOM
   （只往文字节点外面套 span、拆合文本节点）时，那边的三级配对全都还认得出
   自己的元素——它缓存的都是元素引用，不是文本。

   ---------- 对外接口（window.BRA.mark）----------
     version        版本号字符串（"1.23"）：控制台敲一下就知道有没有旧缓存
     update()       按当前选区决定显示 / 隐藏（一般由事件自动调）
     hide()         立刻收掉工具条（连带笔记编辑器与笔记卡）
     apply(t)       对当前选区施加一种标记：'b' | 'u' | 's' | 'hl'
     bar            工具条元素本身，方便外部定位或调试
     notes          笔记表的引用（gid → 正文），只读着看，别直接改
     editor / card  笔记编辑器与笔记卡元素

   组件不读任何其它 BRA.* 状态、也不往别处写；DOM 全由本文件生成，
   HTML 里不用写一行。配合 mark.css 一起拷走即可复用（见文件末尾的
   「复用清单」注释）。mark.css 里的颜色全部来自 tokens.color.css 的
   --mk-* 与 --ink-*，一个色值字面量都没有。

   选区的处理有个关键动作：动手之前先把选区两端的文本节点切开
   （splitBoundary），让选区正好对齐到整个文本节点。切开之后
   「哪几个文本节点完全落在选区里」就是一个确定的问题，
   加标记只管往这些节点外面套壳、取消只管把壳摘掉，
   不会出现"标记到一半"的碎片。
   ============================================================ */
(function () {
  'use strict';

  var BRA = window.BRA = window.BRA || {};

  /* 可标记的范围：整篇文章（刊头 + 正文 + 文末）。顶栏在 .page 之外，
     选到它身上不会弹条子。 */
  var HOST = document.querySelector('.page') || document.body;

  /* ---------- 0. 图标 ----------
     assets/icons/*.svg 原样内联：路径、粗细 2、圆头都照抄，
     只把 stroke 换成 currentColor（颜色由 .mk-btn 的 color 决定），
     并把逐条 stroke 属性提到 <svg> 上，少写十几遍。
     内联而不是 <img>：file:// 下读外链 SVG 会被 CORS 拦掉，
     内联才能保证「双击即看、断网也在」。 */
  var ICONS = {
    /* ic_text_edit.svg —— 四角取景框 + 中间一个 A */
    edit: '<path d="M16 3H21V8"/>' +
          '<path d="M8.5 16L9.59375 13.5M9.59375 13.5L12 8L14.4062 13.5M9.59375 13.5H14.4062M15.5 16L14.4062 13.5"/>' +
          '<path d="M8 3H3V8"/>' +
          '<path d="M16 21H21V16"/>' +
          '<path d="M8 21H3V16"/>',
    /* ic_text_highlight.svg —— 一支记号笔 */
    hl:   '<path d="M3 22V12.5H6V8.5H18V12.5H21V22H3Z"/>' +
          '<path d="M8.5 8.5V4L15.5 2V8.5"/>',
    /* ic_text_bold.svg —— 大写 B */
    b:    '<path d="M12 12C14.7528 12 16.9844 9.7614 16.9844 7C16.9844 4.23857 14.7528 2 12 2H5.5V12H12Z"/>' +
          '<path d="M14.0156 22C16.7684 22 19 19.7614 19 17C19 14.2386 16.7684 12 14.0156 12H5.5V22H14.0156Z"/>',
    /* ic_text_underline.svg —— 大写 U + 底线 */
    u:    '<path d="M4 22H20"/>' +
          '<path d="M18.5 3.04883V11.0003C18.5 14.5902 15.5898 17.5003 12 17.5003C8.41015 17.5003 5.5 14.5902 5.5 11.0003V3.04883"/>',
    /* ic_text_crossout.svg —— 大写 S + 一道横穿线 */
    s:    '<path d="M2.5 12H21.5"/>' +
          '<path d="M12 12C20 15 17 22 12 22C6.99995 22 6 18 6 18"/>' +
          '<path d="M17.999 6C17.999 6 16.499 2 11.999 2C7.49898 2 5.71698 5.79975 7.80383 9"/>' +
          '<path d="M6 18C6 18 7.99995 22 12 22C16 22 18.282 18.2002 16.1952 15"/>',
    /* ic_text_highlight_note.svg —— 一竖顶天立地、两头各一道横杠：
       像打字时闪的那根竖线，意思是"在这段字上写句话" */
    note: '<path d="M4 5.46665V3H20V5.46665"/>' +
          '<path d="M12 3V21"/>' +
          '<path d="M8 21H16"/>',
    /* ic_note_edit.svg —— 一个框 + 伸出来的笔：改这条笔记 */
    pen:  '<path d="M21 13V20C21 20.5523 20.5523 21 20 21H4C3.44771 21 3 20.5523 3 20V4' +
          'C3 3.44771 3.44771 3 4 3H11"/>' +
          '<path d="M7 13.36V17H10.6586L21 6.65405L17.3475 3L7 13.36Z"/>',
    /* ic_note_delete.svg —— 垃圾桶：删掉这条笔记（重点本身留着） */
    del:  '<path d="M4.5 5V22H19.5V5H4.5Z"/>' +
          '<path d="M10 10V16.5"/>' +
          '<path d="M14 10V16.5"/>' +
          '<path d="M2 5H22"/>' +
          '<path d="M8 5L9.6445 2H14.3885L16 5H8Z"/>'
  };

  function svg(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"' +
           ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
           ICONS[name] + '</svg>';
  }

  /* ---------- 1. 搭工具条 ----------
     HTML 里一个字都不用写：结构全在这里生成，换页面时整份拷走即可。
     三层，但只有两层是"看得到的"：
       一级 .mk-bar-in  两颗主功能（文本操作 / 划重点），宽度恒定 74；
       二级 .mk-ops     加粗 / 划线 / 划掉，点「文本操作」时从**下面**弹出；
       二级 .mk-notes   记笔记，贴在「划重点」下面（整段都划过重点时才出现）。
     三块是兄弟关系（不是父子嵌套在 .mk-bar-in 里），这样一级的浮起动画
     （transform）不会变成二级的包含块，二级的定位永远是相对 .mk-bar 的，
     展开、收起、翻上翻下都不会跟着抖。
     两枚二级同一时刻只摊开一枚：.expanded（格式）优先于 .note-on（笔记），
     否则两枚胶囊会在条子下面撞成一团。 */
  var bar = document.createElement('div');
  bar.className = 'mk-bar';
  bar.innerHTML =
    '<div class="mk-bar-in" role="toolbar" aria-label="文本标记">' +
      '<button type="button" class="mk-btn" data-mk-act="edit" aria-expanded="false"' +
              ' aria-label="文本操作" title="文本操作">' + svg('edit') + '</button>' +
      '<button type="button" class="mk-btn" data-mk-act="hl" aria-pressed="false"' +
              ' aria-label="划重点" title="划重点">' + svg('hl') + '</button>' +
    '</div>' +
    '<div class="mk-ops"><div class="mk-ops-in" role="toolbar" aria-label="文本格式">' +
      '<button type="button" class="mk-btn" data-mk-act="b" aria-pressed="false"' +
              ' aria-label="加粗" title="加粗">' + svg('b') + '</button>' +
      '<button type="button" class="mk-btn" data-mk-act="u" aria-pressed="false"' +
              ' aria-label="划线" title="划线">' + svg('u') + '</button>' +
      '<button type="button" class="mk-btn" data-mk-act="s" aria-pressed="false"' +
              ' aria-label="划掉" title="划掉">' + svg('s') + '</button>' +
    '</div></div>' +
    '<div class="mk-notes"><div class="mk-notes-in" role="toolbar" aria-label="笔记">' +
      '<button type="button" class="mk-btn" data-mk-act="note" aria-pressed="false"' +
              ' aria-label="记笔记" title="记笔记">' + svg('note') + '</button>' +
    '</div></div>';
  document.body.appendChild(bar);

  var editBtn = bar.querySelector('[data-mk-act="edit"]');
  var opsBox = bar.querySelector('.mk-ops');
  var notesBox = bar.querySelector('.mk-notes');
  var noteBtn = bar.querySelector('[data-mk-act="note"]');
  var BTNS = {
    hl: bar.querySelector('[data-mk-act="hl"]'),
    b:  bar.querySelector('[data-mk-act="b"]'),
    u:  bar.querySelector('[data-mk-act="u"]'),
    s:  bar.querySelector('[data-mk-act="s"]')
  };

  /* ---------- 2. 选区 → 文本节点 ---------- */

  function liveRange() {
    var sel = window.getSelection && window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    return sel.getRangeAt(0);
  }

  /* ---------- 2a. 选区对齐到词边界 ----------
     鼠标拖选很难正好停在字上，多半停在字中间（"reen desig"）。
     那样标出来的东西两头都是半个词，读起来别扭，也跟"标一段字"的直觉不符。
     所以松手之后把选区两端各推一次，推到最近的词边界——**最小单位是一个词**。

     切词用 Intl.Segmenter：英文按空格与词形，中文按词典（ICU 自带），
     中英混排也不用分开处理。浏览器太老没有这个东西时，退回到
     "拉丁字母连成串 → 一个词；其余每个字 → 一个单位"，是个保守的兜底。

     只在三种时机推：鼠标松手、触摸结束、真正要落笔（apply）之前。
     拖选过程中绝不推——那会把正在拖的那只手甩开。 */
  var SEG_CACHE = {};

  function segFor(text) {
    var zh = /[\u3400-\u9fff\uf900-\ufaff]/.test(text);
    var key = zh ? 'zh' : 'en';
    if (key in SEG_CACHE) return SEG_CACHE[key];
    var s = null;
    try {
      s = (typeof Intl !== 'undefined' && Intl.Segmenter)
        ? new Intl.Segmenter(key === 'zh' ? 'zh' : 'en', { granularity: 'word' })
        : null;
    } catch (e) { s = null; }
    SEG_CACHE[key] = s;
    return s;
  }

  /* 返回 [[起点, 长度], ...]，只用来判断"这个词从哪到哪" */
  function segList(text) {
    var out = [], i;
    var s = segFor(text);
    if (s) {
      var arr = Array.from(s.segment(text));
      for (i = 0; i < arr.length; i++) out.push([arr[i].index, arr[i].segment.length]);
      return out;
    }
    var re = /[A-Za-z0-9][A-Za-z0-9'’._-]*|[\s\S]/g, m;
    while ((m = re.exec(text))) out.push([m.index, m[0].length]);
    return out;
  }

  function snapInText(text, offset, isStart) {
    var len = text.length;
    if (!len) return offset;
    offset = Math.max(0, Math.min(len, offset));

    /* 先把"脏边"清掉：拖选两头常常多带一格空格 */
    if (isStart) { while (offset < len && /\s/.test(text.charAt(offset))) offset++; }
    else { while (offset > 0 && /\s/.test(text.charAt(offset - 1))) offset--; }
    if (offset <= 0) return 0;
    if (offset >= len) return len;

    var list = segList(text), st, en;
    for (var i = 0; i < list.length; i++) {
      st = list[i][0]; en = st + list[i][1];
      /* 落在词中间 → 起点退回词首、终点推到词尾；已经在边界上就不动 */
      if (offset > st && offset < en) return isStart ? st : en;
      if (offset === st || offset === en) return offset;
    }
    return offset;
  }

  function firstText(el) {
    if (!el) return null;
    if (el.nodeType === 3) return el;
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null, false);
    var n = w.nextNode();
    return n && n.nodeValue.length ? n : n;
  }
  function lastText(el) {
    if (!el) return null;
    if (el.nodeType === 3) return el;
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null, false);
    var n, last = null;
    while ((n = w.nextNode())) last = n;
    return last;
  }

  /* 一个端点 → 对齐后的端点 */
  function snapPoint(node, offset, isStart) {
    if (!node) return { node: node, offset: offset };

    /* 边界落在元素上（整块选中）：换成"那个子元素里的第一个 / 最后一个字" */
    if (node.nodeType === 1) {
      var kids = node.childNodes;
      if (!kids.length) return { node: node, offset: offset };
      if (isStart) {
        var a = firstText(kids[Math.min(offset, kids.length - 1)]);
        if (a && a.nodeValue.length) return { node: a, offset: 0 };
      } else {
        var b = lastText(kids[Math.max(0, Math.min(offset - 1, kids.length - 1))]);
        if (b && b.nodeValue.length) return { node: b, offset: b.nodeValue.length };
      }
      return { node: node, offset: offset };
    }

    if (node.nodeType !== 3) return { node: node, offset: offset };
    return { node: node, offset: snapInText(node.nodeValue, offset, isStart) };
  }

  /* 把当前选区推到词边界上。返回 true 表示真的动过。 */
  function snapSelection() {
    var sel = window.getSelection && window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return false;

    var r = sel.getRangeAt(0);
    var a = snapPoint(r.startContainer, r.startOffset, true);
    var b = snapPoint(r.endContainer, r.endOffset, false);
    if (a.node === r.startContainer && a.offset === r.startOffset &&
        b.node === r.endContainer && b.offset === r.endOffset) return false;

    var nr = document.createRange();
    try {
      nr.setStart(a.node, a.offset);
      nr.setEnd(b.node, b.offset);
    } catch (e) { return false; }
    if (nr.collapsed) return false;                 /* 两头推到一处了，不如不动 */

    var mid = nr.commonAncestorContainer;
    if (mid.nodeType === 3) mid = mid.parentNode;
    if (!mid || !HOST.contains(mid)) return false;  /* 推出正文了，不动 */

    sel.removeAllRanges();
    sel.addRange(nr);
    return true;
  }

  /* ---------- 2b. 这个条子到底管哪段字 ----------
     不能只靠实时选区。浏览器随时会把选区收掉：手指碰按钮、页面缩放、
     换个浏览器、输入法弹一下……都会。而选区没了**不代表用户走开了**，
     条子没理由跟着消失（只有点黑色条子以外的地方才该收）。

     所以状态拆成两份：
       targets  这段字里所有的文本节点——精确、不随选区变，是真正的事实依据
       saved    由 targets 算出来的 Range，量位置时用
     点完某一项之后，条子认下的就是 targets，直到点别处才清空。
     注意 Range 快照只在**动 DOM 之前**不可靠（节点被搬走时它会跟着塌），
     动完 DOM 之后重新框出来的 Range 是稳的，收掉选区不会影响它。 */
  var targets = null;
  var saved = null;

  function rangeOf(list) {
    if (!list || !list.length) return null;
    var a = list[0], b = list[list.length - 1];
    if (!a.parentNode || !b.parentNode) return null;
    var r = document.createRange();
    r.setStart(a, 0);
    r.setEnd(b, (b.nodeValue || '').length);
    return r;
  }

  function setTargets(list) {
    targets = (list && list.length) ? list.slice() : null;
    saved = targets ? rangeOf(targets) : null;
  }

  function clearTargets() {
    targets = null;
    saved = null;
  }

  /* 把选区两端的文本节点切开，让选区正好落在节点边界上。
     切完以后，"完全落在选区里的文本节点"就是精确的目标集合。 */
  function splitBoundary(range, atStart) {
    var c = atStart ? range.startContainer : range.endContainer;
    var o = atStart ? range.startOffset : range.endOffset;
    if (!c || c.nodeType !== 3) return;              /* 边界已经在元素上，不用切 */
    if (o <= 0 || o >= c.nodeValue.length) return;   /* 已经在两端，不用切 */
    var t = c.splitText(o);
    if (atStart) range.setStart(t, 0); else range.setEnd(t, 0);
  }

  /* 选出「整个都落在选区里」的文本节点。动 DOM 之前必须调一次。 */
  function pieces(range) {
    splitBoundary(range, true);
    splitBoundary(range, false);

    var root = range.commonAncestorContainer;
    if (root.nodeType === 3) root = root.parentNode;
    if (!root || root.nodeType !== 1) return [];

    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
    var out = [], n;
    while ((n = w.nextNode())) {
      if (!n.nodeValue.length) continue;
      var r = document.createRange();
      r.selectNodeContents(n);
      if (range.compareBoundaryPoints(Range.START_TO_START, r) <= 0 &&
          range.compareBoundaryPoints(Range.END_TO_END, r) >= 0) out.push(n);
    }
    return out;
  }

  /* 只看不动的版本：给"按钮当前是不是已经生效"用，绝不能切开节点，
     否则每选一次字都会把正文的文本节点拆一遍。 */
  function touched(range) {
    var root = range.commonAncestorContainer;
    if (root.nodeType === 3) root = root.parentNode;
    if (!root || root.nodeType !== 1) return [];
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
    var out = [], n;
    while ((n = w.nextNode())) {
      if (n.nodeValue.trim() && range.intersectsNode(n)) out.push(n);
    }
    return out;
  }

  /* ---------- 3. 加壳 / 摘壳 ----------
     一个壳只包一个文本节点：取消时按节点摘，绝不会顺手把旁边
     已经标好的同级文字一起摘掉。 */
  var SEL = '.mk[data-mk="';

  function markedBy(node, type) {
    var p = node.parentElement;
    return !!(p && p.closest && p.closest(SEL + type + '"]'));
  }

  function wrap(node, type) {
    var s = document.createElement('span');
    s.className = 'mk';
    s.setAttribute('data-mk', type);
    node.parentNode.insertBefore(s, node);
    s.appendChild(node);
  }

  function unwrap(node, type) {
    var w = node.parentElement && node.parentElement.closest(SEL + type + '"]');
    if (!w || !w.parentNode) return;
    var p = w.parentNode;
    while (w.firstChild) p.insertBefore(w.firstChild, w);
    p.removeChild(w);
  }

  /* ---------- 4. 施加一种标记 ----------
     整段都标过 → 全取消；否则只补没标过的那些。
     这样"选一半再点一次"是补齐，而不是把已有的一起反向擦掉。 */
  function apply(type) {
    /* 落笔前再对齐一次词边界：松手时已经推过，但键盘改选段（Shift+方向键）
       不会经过 mouseup，那一路要靠这里兜住。 */
    if (liveRange()) snapSelection();

    /* 三段取法，从最新到最旧：
       ① 实时选区——用户刚改了选段，以它为准；
       ② saved Range——选区刚被浏览器收掉，但它框的那几个节点还在；
       ③ targets 节点表——连 Range 都不好使时的兜底（节点对象自始至终没换）。
       少了 ②③，点按钮的瞬间选区一塌，按钮就像"按不动"。 */
    var range = liveRange() || saved;
    var list;

    if (range && !range.collapsed && range.toString().replace(/\s+/g, '')) {
      list = pieces(range);
    } else {
      list = targets ? targets.filter(function (n) { return !!n.parentNode; }) : [];
    }
    if (!list.length) return false;

    /* 兜底那条路没有 Range 可以查范围，单独确认一下还在正文里 */
    var host = list[0].parentNode;
    if (!host || !HOST.contains(host)) return false;

    var all = true, i;
    for (i = 0; i < list.length; i++) {
      if (!markedBy(list[i], type)) { all = false; break; }
    }
    for (i = 0; i < list.length; i++) {
      if (all) unwrap(list[i], type);
      else if (!markedBy(list[i], type)) wrap(list[i], type);
    }

    /* 认下这批节点：从这里开始，"标哪段"不再取决于浏览器给不给面子。 */
    setTargets(list);

    /* 改完 DOM 必须把选区重新框一遍。
       原因：wrap() 用 appendChild 把文本节点挪进新壳，而**移动节点
       会让浏览器把落在它内部的实时选区一路收窄**（表现是选好的
       "Green design foc" 变成 " foc"）。动 DOM 之前的 Range 快照也没用——
       节点被搬走时它跟着一起塌。
       好在 list 里的文本节点对象自始至终没换（只是换了个父节点），
       所以直接拿"第一个的开头 → 最后一个的结尾"重框一次，最准。 */
    restoreRange(list);

    /* 有的浏览器会晚一两帧才把选区收掉（缩放、合成器刷新之后），
       补两次，只补不抢：选区还在就什么都不做。 */
    reassert(list);

    /* 刚划上重点：格式面板让位给图钉胶囊。
       两枚二级横向只差 32px，同时摊开必然叠在一起——一次只留一枚。 */
    if (type === 'hl' && !all) setOps(false);

    /* 标完条子不收，就停在那儿。
       选区、条子、展开区全部保持原样，只是把按钮状态刷一遍——
       这样「加粗 → 顺手再划个重点 → 再划掉」可以一口气点完，
       点同一个图标第二次就是撤回它。
       收起的时机只有一个：点到别处（空白、正文外、另一段字）或按 Esc，
       见下面的 mousedown / keydown 监听。 */
    reflect();
    place();
    return true;
  }

  /* 补选区：只在"选区已经没了"时补，别的时候绝不打扰 */
  function reassert(list) {
    if (!list || !list.length) return;
    [40, 160, 380].forEach(function (ms) {
      setTimeout(function () {
        if (!bar.classList.contains('on')) return;
        if (liveRange()) return;
        restoreRange(list);
        reflect();
      }, ms);
    });
  }

  /* 把选区重新框回刚才处理的那批文本节点上 */
  function restoreRange(list) {
    var sel = window.getSelection && window.getSelection();
    if (!sel || !list || !list.length) return;
    var a = list[0], b = list[list.length - 1];
    /* 极端情况：节点被别的东西整体拿走了，就不硬来 */
    if (!a.parentNode || !b.parentNode) return;
    try {
      sel.setBaseAndExtent(a, 0, b, (b.nodeValue || '').length);
    } catch (e) { /* 节点已不在文档里，放弃 */ }
  }

  /* ---------- 5. 按钮状态：这段字已经标过什么 ---------- */
  function isMarked(type) {
    /* 选区还在就按选区算（用户可能刚换了选段）；
       选区被收掉就按认下的那批节点算，按钮不会集体灭掉。 */
    var range = liveRange();
    var list = range ? touched(range) : targets;
    if (!list || !list.length) return false;
    for (var i = 0; i < list.length; i++) {
      if (!markedBy(list[i], type)) return false;
    }
    return true;
  }

  function reflect() {
    ['hl', 'b', 'u', 's'].forEach(function (t) {
      var on = isMarked(t);
      BTNS[t].classList.toggle('on', on);
      BTNS[t].setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    /* 图钉胶囊的出场与点亮跟着一起刷：它认的是"这段字有没有划重点" */
    syncNotes();
  }

  /* ---------- 6. 出现在哪 ----------
     一级（两颗按钮，宽恒定 74）：贴在选区**可见的末行**下方 10px，
       下面放不下就翻到上面；水平以选区中心为准，再按自身宽度夹回视口内。
     二级（宽恒定）：挂在一级下面 7px，**对齐它所属的那颗按钮**（格式 106 /
       笔记 42）；下面放不下、或一级本来就已经翻到选区上方，就翻到一级上面；
       贴到视口左右边时整块平移回来（--sub-x，写在胶囊自己身上）。

     各层宽度都不随展开变化，所以量一次就够——这也是"靠右边缘展开不全"
     从根上没了的原因：横向永远只有几个固定宽度。 */
  function place() {
    var range = liveRange() || saved;
    if (!range) return false;

    var vw = window.innerWidth, vh = window.innerHeight;

    /* 选了几行、最后一行又拖到屏幕下面：原来取"最后一个矩形"就会拿到屏外那条，
       接着被判成"选区不在视口里"，整条条子干脆不出现——选一长段就没工具条。
       改成从后往前挑**第一个还看得见的**矩形，条子贴着可见的末行浮起来；
       一个都看不见才是真的在屏外，那时才不摆位置（也别顺手收掉，
       等滚动把字带进视野，follow() 会重新算）。 */
    var rects = range.getClientRects();
    var r = null, i;
    for (i = rects.length - 1; i >= 0; i--) {
      if (!rects[i].width && !rects[i].height) continue;
      if (rects[i].bottom > 0 && rects[i].top < vh) { r = rects[i]; break; }
    }
    if (!r) {
      var whole = range.getBoundingClientRect();
      if (!whole || (!whole.width && !whole.height)) return false;
      if (whole.bottom < 0 || whole.top > vh) return false;
      r = whole;
    }

    var w = bar.offsetWidth, h = bar.offsetHeight;
    var gap = 10;

    var flipped = false;
    var top = r.bottom + gap;
    if (top + h > vh - 8) { top = Math.max(8, r.top - h - gap); flipped = true; }

    var cx = r.left + r.width / 2;
    var half = w / 2;
    cx = Math.min(cx, vw - 8 - half);
    cx = Math.max(cx, 8 + half);

    bar.style.setProperty('--mk-x', Math.round(cx) + 'px');
    bar.style.setProperty('--mk-y', Math.round(top) + 'px');

    /* ---- 二级：翻上翻下 ---- */
    var oh = opsBox.offsetHeight;
    var roomBelow = (vh - 8) - (top + h + 7);      /* 一级下面还剩多少 */
    var roomAbove = top - 7 - 8;                   /* 一级上面还剩多少 */

    /* 一级已经翻到选区上方时，"下面"就是正文，优先往上让；
       其余情况能往下就往下，放不下才翻上去。
       两枚二级高度一样（都是 30 的按钮 + 12 的留白），所以一个类管两枚。 */
    var up = (flipped ? roomAbove >= oh : (roomBelow < oh && roomAbove >= oh));
    bar.classList.toggle('ops-up', up);

    /* ---- 二级：横向位置 ----
       不是"以整条条子的中心居中"，而是**对齐它所属那颗按钮**：
       格式那枚在「文本操作」正下方，笔记那枚在「划重点」正下方。
       一眼就能看出这枚胶囊是谁弹出来的，两枚同时有可能出现时也不会重叠。
       偏移量写在胶囊自己身上（--sub-x），贴到视口左右边时整块夹回来。 */
    subX(opsBox, editBtn, cx, vw);
    subX(notesBox, BTNS.hl, cx, vw);
    return true;
  }

  /* 二级胶囊的横向偏移：先对齐按钮中心，再夹回视口。
     cx 是一级条子的中心（视口坐标），btn 是它所属的那颗一级按钮。 */
  function subX(box, btn, cx, vw) {
    if (!box || !btn) return;
    var want = btn.offsetLeft + btn.offsetWidth / 2 - bar.offsetWidth / 2;
    var w = box.offsetWidth || 0;
    var c = cx + want;
    if (c - w / 2 < 8) c = 8 + w / 2;
    else if (c + w / 2 > vw - 8) c = (vw - 8) - w / 2;
    box.style.setProperty('--sub-x', Math.round(c - cx) + 'px');
  }

  /* ---------- 6b. 记笔记 ----------
     笔记是挂在「划重点」上的，不是挂在任意一段字上：
     一道浅绿涂过去，说明"这一段是我在意的地方"，笔记才有个落脚的锚。

     怎么认出"同一段重点"：一次划重点会产生好几个 hl 壳（一个壳只包一个
     文本节点），它们同属一组，靠 data-mk-gid 认亲。笔记正文存在 NOTES[gid]，
     不写进 DOM——那是给人看的浮层，不是正文的一部分。

     入口长在「划重点」下面：只要当前选的这段字**整段都划过重点**，
     那枚图钉胶囊就自己出现。为什么不"点一下划重点才弹"：
     划重点本身是个开关，对着早就划好的字再点一下是取消，不是"我要记笔记"；
     真按开关来，给旧重点补笔记就变成了"先取消、再划回来"。

     写完之后，点这段重点里的任何一个词，笔记就浮出来；
     点空白、滚动、按 Esc 收回去。读的时候不挡着改，也不占正文位置。 */
  var editing = false;          /* 笔记编辑器开着：此时别去碰文档选区 */
  var noteSpans = null;         /* 编辑器钉住的那几个 hl 壳（编辑器一开，选区就没了） */
  var edAnchor = null;          /* 编辑器改贴"这块重点"（从笔记卡点「编辑」时） */
  var returningTo = null;       /* 从笔记卡进来的：收工时把卡还回去 */
  var cardSpan = null;          /* 笔记卡现在挂在哪块重点上 */
  var gidSeq = 0;
  var NOTES = {};               /* gid → 笔记正文 */
  var GID = 'data-mk-gid';

  function newGid() { gidSeq += 1; return 'g' + gidSeq; }

  /* 这几个壳是不是同一组：同组给组号，混着好几组就给空串（先不认亲） */
  function gidOf(spans) {
    var gid = spans[0].getAttribute(GID) || '', i;
    for (i = 1; i < spans.length; i++) {
      if ((spans[i].getAttribute(GID) || '') !== gid) return '';
    }
    return gid;
  }

  /* 当前这段字和「划重点」的关系：
       all    是不是整段都划了重点（决定图钉胶囊出不出来）
       spans  碰到的所有 hl 壳
       gid    这些壳同属一组就给组号；混着好几组就是空串（先不认亲） */
  function hlInfo() {
    /* 编辑器开着的时候，文档选区已经被文本框抢走了（拿到的甚至不是文章里的
       选区）。这时候只认 openEditor 钉住的那几个壳——那正是这条笔记该记的字。 */
    if (editing && noteSpans) {
      return { all: true, spans: noteSpans, gid: gidOf(noteSpans) };
    }

    var range = liveRange();
    var list = range ? touched(range) : targets;

    /* 选区没了、targets 也空了，但刚记过笔记：还按那几个壳算，
       不然「确定」一按，图钉胶囊会跟着灭掉，看着像没记上。 */
    if (!list || !list.length) {
      if (noteSpans && document.contains(noteSpans[0])) {
        return { all: true, spans: noteSpans, gid: gidOf(noteSpans) };
      }
      return null;
    }

    var spans = [], all = true, i, s;
    for (i = 0; i < list.length; i++) {
      var p = list[i].parentElement;
      s = (p && p.closest) ? p.closest('.mk[data-mk="hl"]') : null;
      if (!s) { all = false; continue; }
      if (spans.indexOf(s) < 0) spans.push(s);
    }
    if (!spans.length) return null;

    return { all: all, spans: spans, gid: gidOf(spans) };
  }

  function noteOfSpan(s) {
    var g = s && s.getAttribute(GID);
    return (g && NOTES[g]) || '';
  }

  /* 同一组重点的所有壳（同一个 gid）。
     笔记是记在**组**上的，所以"这块重点有多高"要按整组合起来算，
     不能只算点中的那一个壳——跨行、跨 <strong> 的重点会被拆成好几个壳。 */
  function groupSpans(span) {
    var gid = span && span.getAttribute(GID);
    if (!gid) return span ? [span] : [];
    var all = HOST.querySelectorAll('.mk[data-mk="hl"]'), out = [], i;
    for (i = 0; i < all.length; i++) {
      if (all[i].getAttribute(GID) === gid) out.push(all[i]);
    }
    return out.length ? out : [span];
  }

  /* 几个壳的并集矩形（跨行时就是一块高过一行的框）。
     只用来"躲开"，所以不需要精确到字。 */
  function unionRect(spans) {
    var box = null, i, b;
    for (i = 0; i < spans.length; i++) {
      b = spans[i].getBoundingClientRect();
      if (!b || (!b.width && !b.height)) continue;
      if (!box) box = { top: b.top, bottom: b.bottom, left: b.left, right: b.right };
      else {
        box.top = Math.min(box.top, b.top);
        box.bottom = Math.max(box.bottom, b.bottom);
        box.left = Math.min(box.left, b.left);
        box.right = Math.max(box.right, b.right);
      }
    }
    if (!box) return null;
    return {
      top: box.top, bottom: box.bottom,
      left: box.left, right: box.right, width: box.right - box.left
    };
  }

  /* 图钉胶囊出不出、图钉亮不亮，全看这一处。
     reflect() 每次都调它，所以划重点一上、格式面板一开一合，状态都跟得上。 */
  function syncNotes() {
    var info = hlInfo();
    var ok = !!(info && info.all);
    var has = false, i;

    if (ok) {
      for (i = 0; i < info.spans.length; i++) {
        if (noteOfSpan(info.spans[i])) { has = true; break; }
      }
    }
    /* 格式面板摊开时让位：两枚二级不在同一时刻出现。
       还得看清一级在不在：二级是绝对定位挂在条子上的，visibility 又允许
       子级把它改回来——条子收了之后只要 note-on 还亮着，底下就会留一枚
       孤零零的图钉（落笔 / 改完笔记接一次 syncNotes 正好会撞上）。 */
    bar.classList.toggle('note-on',
      ok && bar.classList.contains('on') && !bar.classList.contains('expanded'));
    noteBtn.classList.toggle('on', has);
    noteBtn.setAttribute('aria-pressed', has ? 'true' : 'false');
    if (!ok) closeEditor();
    return ok;
  }

  /* ---- 两个浮层：编辑器与笔记卡 ----
     都挂在 body 上，不进 .mk-bar：
       ① 条子带 user-select:none，编辑器要能选字、能打字，得另起一层；
       ② 编辑器比条子宽得多，塞进去会把"一级永远 74 宽"这条规矩作废。 */
  var ed = document.createElement('div');
  ed.className = 'mk-note-ed';
  ed.setAttribute('role', 'dialog');
  ed.setAttribute('aria-label', '记笔记');
  ed.innerHTML =
    '<textarea class="mk-note-ta" rows="3" placeholder="记一句……"></textarea>' +
    '<div class="mk-note-acts">' +
      '<button type="button" class="mk-note-btn ghost" data-mk-note="cancel">取消</button>' +
      '<button type="button" class="mk-note-btn solid" data-mk-note="ok">确定</button>' +
    '</div>';
  document.body.appendChild(ed);
  var ta = ed.querySelector('.mk-note-ta');

  var card = document.createElement('div');
  card.className = 'mk-note-card';
  card.setAttribute('role', 'note');
  /* 文字 + 两个工具。工具贴右下：单行笔记时它就在字右边，
     多行笔记时落到最后一行的右下角——同一个 flex-end 管两种情形。 */
  card.innerHTML =
    '<div class="mk-note-txt"></div>' +
    '<div class="mk-note-tools">' +
      '<button type="button" class="mk-note-ico" data-mk-note="pen"' +
              ' aria-label="编辑笔记" title="编辑">' + svg('pen') + '</button>' +
      '<button type="button" class="mk-note-ico" data-mk-note="del"' +
              ' aria-label="删除笔记" title="删除">' + svg('del') + '</button>' +
    '</div>';
  document.body.appendChild(card);
  var cardTxt = card.querySelector('.mk-note-txt');

  /* 通用摆位：给一个锚矩形，卡片贴在它下面；下面放不下就翻上去；
     水平以锚为中心，再夹回视口。和一级条子用的是同一套算法。
     dir 传 'above' / 'below' 就是"只许往这边"（编辑器要用，见 placeEditor）。
     bounds 传 {left,right}：横向别越出这块（笔记卡用它贴着重点待着）。
     side 传一个数：两侧至少留这么多（笔记的卡和输入框用 20）。
       条子可以贴边——它是选区旁边的一颗按钮；卡和输入框不行，它们是"一张纸"，
       贴着屏幕边看着就是被裁掉了。给了 side 还实在放不下，就干脆对称居中。
     翻到上面时给元素挂 near-up，动画就从底边长出来。 */
  function placeAt(el, r, gap, dir, bounds, side) {
    if (!r) return;
    gap = gap || 8;
    var w = el.offsetWidth, h = el.offsetHeight;
    var vw = window.innerWidth, vh = window.innerHeight;

    var belowTop = r.bottom + gap;
    var aboveTop = r.top - gap - h;
    var fitsBelow = belowTop + h <= vh - 8;
    var fitsAbove = aboveTop >= 8;

    var up;
    if (dir === 'above') up = true;
    else if (dir === 'below') up = false;
    else if (fitsBelow) up = false;
    else if (fitsAbove) up = true;
    /* 两边都塞不下（重点比视口还高）：挑空得多的一侧，剩下的交给下面的夹取 */
    else up = r.top > vh - r.bottom;

    var top = up ? aboveTop : belowTop;
    if (top < 8) top = 8;
    if (top + h > vh - 8) top = Math.max(8, vh - 8 - h);

    var half = w / 2;
    var cx = r.left + r.width / 2;

    /* 横向：先别越出这块（重点）的两端，再夹回视口。
       块比卡还窄时不套块的约束——那时"挂在这块上"已经无从谈起，
       交给视口夹取，卡才不会因为块的中心偏左而跟着偏左。 */
    if (bounds && (bounds.right - bounds.left) > w) {
      cx = Math.min(Math.max(cx, bounds.left + half), bounds.right - half);
    }

    if (side && w + side * 2 > vw) {
      /* 连"两边各留 side"都做不到：别硬贴某一边，对称居中 */
      cx = vw / 2;
    } else {
      var pad = side || 8;
      cx = Math.min(cx, vw - pad - half);
      cx = Math.max(cx, pad + half);
    }
    /* 卡本身就快占满屏（窄手机）时，跟着点走没意义，两边留白对齐更稳 */
    if (w + 24 >= vw) cx = vw / 2;

    el.classList.toggle('near-up', up);
    el.style.setProperty('--mk-x', Math.round(cx) + 'px');
    el.style.setProperty('--mk-y', Math.round(top) + 'px');
  }

  /* 编辑器挂在图钉胶囊上。方向要跟着条子走：
       条子在选区下面 → 胶囊在条子下面，编辑器接着往下；
       条子翻到了选区上面（.ops-up）→ 胶囊在条子上面，编辑器必须接着往上，
       否则它就长在条子和胶囊中间，把刚点的那枚按钮盖住了。
     往下/往上都塞不进时，退到条子的另一侧。
     从笔记卡点「编辑」进来的没有条子（条子早收了），锚换成那块重点本身，
     见 edAnchor。 */
  function placeEditor() {
    if (!ed.classList.contains('on')) return;
    var h = ed.offsetHeight, vh = window.innerHeight, gap = 7, SIDE = 20;

    if (edAnchor) {
      /* 下面放得下就往下，放不下翻到重点上方——两边都躲开重点本身 */
      placeAt(ed, edAnchor, gap, null, null, SIDE);
      return;
    }

    var pr = notesBox.getBoundingClientRect();
    var br = bar.getBoundingClientRect();
    var up = bar.classList.contains('ops-up');

    if (up) {
      if (pr.top - gap - h >= 8) placeAt(ed, pr, gap, 'above', null, SIDE);
      else placeAt(ed, br, gap, 'below', null, SIDE);
    } else {
      if (pr.bottom + gap + h <= vh - 8) placeAt(ed, pr, gap, 'below', null, SIDE);
      else placeAt(ed, br, gap, 'above', null, SIDE);
    }
  }

  function openEditor() {
    var info = hlInfo();
    if (!info || !info.all) return false;      /* 没划重点就没什么可记的 */
    edAnchor = null;                           /* 跟着条子走，不贴重点 */
    return openEditorWith(info.spans);
  }

  /* 打开编辑器的共同部分：钉住那几个壳、带出原文、摆位、聚焦 */
  function openEditorWith(spans) {
    noteSpans = spans.slice();

    var pre = '', i;
    for (i = 0; i < spans.length; i++) {
      pre = noteOfSpan(spans[i]);
      if (pre) break;                          /* 已有笔记就接着改，不是从零写 */
    }
    ta.value = pre;

    ed.classList.add('on');
    editing = true;
    placeEditor();
    /* 等一帧再摆一次并聚焦：`.on` 进去时宽度已经定了，但滚动条出现会改高度 */
    setTimeout(function () {
      if (!ed.classList.contains('on')) return;
      placeEditor();
      try {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      } catch (e) { ta.focus(); }
    }, 40);
    return true;
  }

  /* 从笔记卡点「编辑」：没有选区、也没有条子，只能靠 gid 把那几个壳找回来 */
  function openEditorFrom(span) {
    var spans = groupSpans(span);
    if (!spans.length) return false;
    edAnchor = unionRect(spans);       /* 贴在重点下方/上方，不遮住重点 */
    returningTo = span;                /* 改完或取消，把这张卡放回去 */
    return openEditorWith(spans);
  }

  /* 取消：不只是关掉。从笔记卡点进来的，要把卡还回去（笔记一个字没动） */
  function cancelEditor() {
    var back = returningTo;
    returningTo = null;
    closeEditor();
    if (back && document.contains(back) && noteOfSpan(back)) openCard(back);
  }

  function closeEditor() {
    editing = false;
    edAnchor = null;
    if (!ed.classList.contains('on')) return;
    ed.classList.remove('on');
    /* 藏起来之后焦点还挂在 textarea 上的话，键盘事件会继续被它吃掉 */
    if (document.activeElement === ta) ta.blur();
  }

  /* 落笔记：把选到的几个 hl 壳并成一组，正文记在组上 */
  function commitNote() {
    var info = hlInfo();
    if (!info) { closeEditor(); return; }

    var gid = info.gid, i, g;
    if (!gid) {
      /* 跨着两组重点记一条笔记：优先并到"本来就有笔记"的那一组上 */
      for (i = 0; i < info.spans.length; i++) {
        g = info.spans[i].getAttribute(GID);
        if (g && NOTES[g]) { gid = g; break; }
      }
    }
    if (!gid) gid = newGid();
    for (i = 0; i < info.spans.length; i++) info.spans[i].setAttribute(GID, gid);

    var t = ta.value.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    if (t) NOTES[gid] = t; else delete NOTES[gid];   /* 清空＝删掉这条笔记 */

    /* 从笔记卡点进来的：改完把卡放回原处，让人看见改成了什么样 */
    var back = returningTo;
    returningTo = null;

    closeEditor();
    syncNotes();

    if (back && document.contains(back) && noteOfSpan(back)) openCard(back);
  }

  /* ---- 读笔记：点重点里的任何一个词 ---- */
  function rectAt(x, y, fallback) {
    var r = null;
    try {
      if (typeof document.caretRangeFromPoint === 'function') {
        r = document.caretRangeFromPoint(x, y);
      } else if (typeof document.caretPositionFromPoint === 'function') {
        var p = document.caretPositionFromPoint(x, y);
        if (p) { r = document.createRange(); r.setStart(p.offsetNode, p.offset); r.collapse(true); }
      }
    } catch (e) { r = null; }

    if (r && r.getBoundingClientRect) {
      var b = r.getBoundingClientRect();
      /* 光标矩形宽 0、高一行——高度能认出"这一行在哪"就够用了 */
      if (b && b.height > 1) return b;
    }
    return fallback ? fallback.getBoundingClientRect() : null;
  }

  /* 单行还是多行，决定卡片怎么摆（CSS 里 .multi 那一支）：
       单行 → 一行横排，文字与图标竖向居中、整组横向居中；
       多行 → 竖排，图标退到底部那条固定高的白底工具条，文字超出卡高自己滚。
     量的是**竖排那一版**（更宽：图标的位置让给了文字），不是横排那一版。
     因为竖排比横排宽 50px 左右，有的笔记横排要两行、竖排一行；按横排判，
     这种就会变成"一行字 + 一条空页脚"，中间空一大块，像卡里漏了内容。
     按最宽的那一版判，页脚就只出现在真的排不下一行的笔记上。 */
  function fitCard() {
    card.classList.add('multi');
    /* 数行盒，而不是"高度 ÷ 行高"：竖排时文字区上下带着 padding，
       按高度算会多数出小半行，一行字也会被误判成两行。
       Range 的每个矩形正好对应一个行盒。 */
    if (linesOf() <= 1) {
      card.classList.remove('multi');
      /* 退回横排之后文字可能正好被挤成两行：那两颗图标该贴最后一行（右下），
         不能停在两行中间——这是"图标跟在文字旁边"的默认姿势。 */
      card.classList.toggle('tall', linesOf() > 1);
    } else {
      card.classList.remove('tall');
    }
  }

  function linesOf() {
    var r = document.createRange();
    r.selectNodeContents(cardTxt);
    return r.getClientRects().length;
  }

  function openCard(span, x, y) {
    var t = noteOfSpan(span);
    if (!t) return false;
    cardSpan = span;
    cardTxt.textContent = t;
    card.classList.add('on');
    fitCard();

    var box = unionRect(groupSpans(span));
    placeAt(card, cardAnchor(span, x, y), 9, null, box, 20);

    /* 卡的宽高是按文字量出来的：第一遍量到的还是"没换行"的那一版，
       窄屏上宽度偏小，算出来的 --mk-x 会把卡甩到屏幕外面去。
       等一帧、换行定下来，按真实尺寸再摆一次。 */
    setTimeout(function () {
      if (cardSpan !== span || !card.classList.contains('on')) return;
      placeAt(card, cardAnchor(span, x, y), 9, null, unionRect(groupSpans(span)), 20);
    }, 0);
    return true;
  }

  /* 笔记卡贴在**整块重点的下方**，不是贴在点中那一行的下方。
     为什么：一块重点常常跨好几行，按行贴的话卡就正好压在下几行的绿底上，
     把刚划出来的东西盖住一半。按整块的并集贴，卡永远在绿色的下面。
     竖向取并集（整块多高），横向仍取点中的那个字（卡跟手走，不跑到段落中间）。 */
  function cardAnchor(span, x, y) {
    var box = unionRect(groupSpans(span));
    var click = (typeof x === 'number' && typeof y === 'number') ? rectAt(x, y, span) : null;
    if (!box) return click;
    if (!click) return box;
    return {
      top: box.top,
      bottom: box.bottom,
      left: click.left,
      width: click.width || 0
    };
  }

  function closeCard() {
    cardSpan = null;
    if (card.classList.contains('on')) card.classList.remove('on');
  }

  /* 删掉一条笔记：只删笔记，绿色的重点原样留着。
     gid 一起摘掉——壳上挂着一个指向空条目的组号，只会让下一轮认亲出岔子。 */
  function deleteNote(span) {
    var gid = span && span.getAttribute(GID);
    if (!gid) { closeCard(); return false; }

    delete NOTES[gid];
    var spans = groupSpans(span), i;
    for (i = 0; i < spans.length; i++) spans[i].removeAttribute(GID);

    closeCard();
    syncNotes();
    return true;
  }

  /* ---------- 7. 显示 / 隐藏 ---------- */

  function show() {
    if (!place()) return;                 /* 量不到位置就别硬弹 */
    bar.classList.add('on');
    /* 荧光笔可能顺手把收起的译文展开了，正文会顿一下才落位，
       补两次量尺，条子才跟得准。 */
    setTimeout(place, 130);
    setTimeout(place, 360);
  }

  /* 「文本操作」那一组的开合。收起条子时要一起复位，
     这样每次浮出来的都是同一条两图标的条子，不用记上次停在哪个状态。
     开合还会连带挪一下图钉胶囊：格式面板一摊开，笔记那枚先让位。 */
  function setOps(on) {
    bar.classList.toggle('expanded', on);
    editBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
    syncNotes();
  }

  function hide() {
    /* 笔记的两只浮层跟着一起收：编辑器算"取消"，卡片直接消失。
       这就是"点空白处笔记消失"那一条的落点。 */
    closeEditor();
    closeCard();
    noteSpans = null;
    returningTo = null;        /* 用户走开了，就别再把卡请回来 */

    if (!bar.classList.contains('on')) {
      clearTargets();
      return;
    }
    bar.classList.remove('on');
    /* 条子收了就把它管着的那段字也放开：下次浮出来必须重新选 */
    clearTargets();
    /* 等淡出走完再收回展开区：不然条子会在渐隐的同时"缩一截"，很难看 */
    setTimeout(function () {
      if (bar.classList.contains('on')) return;
      bar.classList.remove('note-on');
      setOps(false);
    }, 220);
  }

  function inScope(range) {
    var c = range.commonAncestorContainer;
    if (c.nodeType === 3) c = c.parentNode;
    return !!(c && HOST.contains(c));
  }

  var dragging = false;    /* 正在拖选：此时不弹，松手再说，免得挡住鼠标 */
  var downPt = null;       /* 按下时的坐标：用来分「点」和「拖」 */
  var timer = null;

  function update() {
    /* 正在笔记编辑器里打字：文档那边的选区是什么状态都与它无关。
       这时候去 restoreRange 会把手里的焦点抢回正文，字就打不进去了。 */
    if (editing) return;

    var range = liveRange();

    /* ① 选区没了 / 空了 —— **不等于用户走开**，绝不在这里收。
       点完某一项之后浏览器经常顺手把选区收掉（缩放、合成器刷新、
       输入法、换浏览器都可能），跟着 hide() 就是用户看到的
       "点了加粗，条子马上没了"。条子开着就留着；手里还认着一段字的话，
       顺手把选区补回来，按钮状态继续按那段字算。 */
    if (!range || !range.toString().replace(/\s+/g, '')) {
      if (bar.classList.contains('on') && targets) {
        restoreRange(targets);
        reflect();
      }
      return;
    }

    /* ② 选区整体跑到正文外面（顶栏、页脚之类）：这才是真走了 */
    if (!inScope(range)) { hide(); return; }

    if (bar.contains(range.commonAncestorContainer)) return;
    saved = range.cloneRange();        /* 存一份，手机上当兜底 */
    show();
    reflect();
  }

  /* ---------- 8. 事件 ---------- */

  document.addEventListener('selectionchange', function () {
    if (dragging) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(update, 60);
  });

  /* 判断"这一下是不是点在浮层上"（工具条 / 笔记编辑器 / 笔记卡）。
     除了看 target，再按坐标问一次 elementFromPoint —— 有些外壳（预览面板、
     Electron webview、某些输入法）会把事件的 target 换成外层元素，
     坐标却还在浮层上；只信 target 就会把"点按钮"误判成"点别处"，当场收起。 */
  function hit(el, e) {
    if (!el) return false;
    if (el.contains(e.target)) return true;
    if (typeof e.clientX !== 'number') return false;
    var h = document.elementFromPoint(e.clientX, e.clientY);
    return !!(h && el.contains(h));
  }

  function onFloat(e) {
    return hit(bar, e) || hit(ed, e) || hit(card, e);
  }

  /* 拖选时先收起来：条子正好压在文字下方，不收会挡住继续拖的那只手 */
  document.addEventListener('mousedown', function (e) {
    if (typeof e.clientX === 'number') downPt = { x: e.clientX, y: e.clientY };
    if (onFloat(e)) return;
    dragging = true;
    hide();
  }, true);
  /* 松手后重新判断。点在条子上时不判断：那一下的 mouseup 会在 click 之前
     把条子收掉，按钮就白点了 —— 交给 click 自己处理。
     点在文章之外（顶栏、滚动条）也不重新弹：那里根本选不了字。 */
  document.addEventListener('mouseup', function (e) {
    dragging = false;
    if (onFloat(e)) return;
    if (!HOST.contains(e.target)) return;
    snapSelection();                  /* 松手就对齐到词边界 */
    setTimeout(update, 0);
  });

  document.addEventListener('touchstart', function (e) {
    if (onFloat(e)) return;
    dragging = true;
    hide();
  }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (onFloat(e)) return;
    dragging = false;
    /* 手机上选区落定比鼠标慢一拍，等它稳了再对齐词边界 */
    setTimeout(function () { snapSelection(); update(); }, 190);
  }, { passive: true });

  /* 点重点里的词 → 翻出它的笔记。
     怎么分"点"和"拖"：看按下的点与松开的点隔了多远（超过 4px 就算拖）。
     这里**不能**用"选区塌没塌"来判断——想读的那个词，常常正好还压在
     刚才那段选区里（刚划完重点、刚写完笔记都是这样），这时候浏览器
     不会把选区收掉，按选区判就永远读不到那条笔记。 */
  document.addEventListener('click', function (e) {
    if (onFloat(e)) return;

    var moved = downPt &&
      (Math.abs(e.clientX - downPt.x) > 4 || Math.abs(e.clientY - downPt.y) > 4);
    downPt = null;
    if (moved) return;

    var span = (e.target && e.target.closest)
      ? e.target.closest('.mk[data-mk="hl"]') : null;
    if (!span) { closeCard(); return; }

    if (!openCard(span, e.clientX, e.clientY)) closeCard();
  });

  /* 滚动 / 转屏时跟着走。
     笔记卡钉在"某个词"上，词一走它就错位了，直接收掉；
     条子已经亮着 → 只重新量位置（编辑器跟着一起挪）；
     条子藏着但选区还在 → 说明它之前因为"选区不在视口里"没能摆出来，
     这会儿滚进来了，再判断一次该不该浮出来。 */
  var tick = false;
  function follow() {
    if (card.classList.contains('on')) closeCard();
    if (bar.classList.contains('on')) {
      place();
      placeEditor();
      return;
    }
    if (!liveRange()) return;
    if (tick) return;
    tick = true;
    requestAnimationFrame(function () { tick = false; update(); });
  }
  window.addEventListener('scroll', follow, { passive: true });
  window.addEventListener('resize', follow);

  document.addEventListener('keydown', function (e) {
    /* 在笔记编辑器里打字：方向键、Home/End 都是挪光标，不是"走了"。
       Esc 关掉编辑器（等于取消），⌘/Ctrl + Enter 直接落笔记。 */
    if (ed.contains(e.target)) {
      if (e.key === 'Escape') { e.preventDefault(); cancelEditor(); }
      else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        commitNote();
      }
      return;
    }

    /* 方向键 / Home / End：用户在正文里挪光标，是真的走了，收起 */
    if (bar.classList.contains('on') &&
        /^(Arrow(Up|Down|Left|Right)|Home|End|Page(Up|Down))$/.test(e.key)) {
      hide();
      return;
    }
    if (e.key !== 'Escape') return;
    /* Esc 先把笔记卡收掉；条子还亮着就一起收（连选区） */
    if (!bar.classList.contains('on')) { closeCard(); return; }
    hide();
    /* 连选区一起收掉：留着它的话，随便滚一下 follow() 又会把条子请回来，
       按下 Esc 就成了"暂时藏一下"，不是收起。标记本身留在正文里，不受影响。 */
    var sel = window.getSelection && window.getSelection();
    if (sel && sel.rangeCount) sel.removeAllRanges();
  });

  /* ---------- 9. 点按钮 ----------
     mousedown 一律 preventDefault：不这么做，按下的一瞬间选区就塌了，
     等 click 触发时已经不知道该标哪段字。
     这是整个组件里最要紧的一行——没有它，按钮永远"标不上"。 */
  bar.addEventListener('mousedown', function (e) { e.preventDefault(); });

  bar.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.mk-btn') : null;
    if (!btn) return;
    var act = btn.getAttribute('data-mk-act');

    if (act === 'edit') {
      setOps(!bar.classList.contains('expanded'));
      /* 二级就算藏着也量得到宽度（只是 opacity/visibility 变），
         所以立刻摆一次，弹出来就已经夹在视口里，不会先溢出再弹回来。 */
      place();
      setTimeout(place, 280);
      return;
    }

    if (act === 'note') {
      if (ed.classList.contains('on')) closeEditor();
      else openEditor();
      place();
      return;
    }

    apply(act);
  });

  /* 编辑器里的两颗按钮：取消只是关掉，不改任何东西 */
  ed.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-mk-note]') : null;
    if (!b) return;
    if (b.getAttribute('data-mk-note') === 'ok') commitNote();
    else cancelEditor();
  });

  /* 笔记卡右边那两个小图标：改 / 删。
     点它们是"在卡上动手"，不是"走开"——onFloat 已经把这类点击挡在
     "点空白就收起"之外了，所以这里只管做事。 */
  card.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-mk-note]') : null;
    if (!b) return;
    var act = b.getAttribute('data-mk-note');
    var span = cardSpan;

    if (act === 'pen') {
      if (!span) return;
      closeCard();
      openEditorFrom(span);
      return;
    }
    if (act === 'del') deleteNote(span);
  });

  /* 外部接口。version 是给"改了却看不到变化"准备的：
     控制台里敲 BRA.mark.version，不是 1.2 就说明浏览器还在用旧缓存。 */
  BRA.mark = {
    version: '1.23',
    update: update,
    hide: hide,
    apply: apply,
    bar: bar,
    notes: NOTES,
    editor: ed,
    card: card
  };
})();

/* ============================================================
   复用清单（把 mark 这套搬到另一个页面时，照这张单子走）
   ------------------------------------------------------------
   1. 拷两个文件，别的都不用动：
         css/…mark.css      ← 自带断点（767 / 359），不进 responsive.css
         js/…mark.js        ← 自成 IIFE，只往 window.BRA.mark 上挂东西
      页面里按顺序引一次即可（样式在前、脚本在后）：
         <link rel="stylesheet" href="…mark.css">
         <script src="…mark.js"></script>

   2. 配色与字体：mark.css 里一个色值字面量都没有，全部来自 token：
      组件专属（在 tokens.color.css 里，共 11 个）
        --mk-bar-bg / --mk-bar-fg / --mk-bar-hover / --mk-bar-press
        --mk-bar-lift / --mk-hl / --mk-hl-deep
        --mk-note-bg / --mk-note-line / --mk-note-edge / --mk-note-lift
      页面通用（新页面本来就该有）
        --ink / --ink-soft / --ink-mute / --ink-faint / --ink-strong
        --ink-rgb（透明度的唯一出处） / --font-sans
      只换配色时改这 11 个 --mk-* 就够，CSS 一行都不用碰。

   3. DOM：不用写。工具条、编辑器、笔记卡、标记的 span 全由脚本生成。
      脚本只认一个宿主：document.querySelector('.page')，没有就退回 body。
      换页面时把这句话指着文章容器即可（见 var HOST）。

   4. 文案：按钮的可读名字在 aria-label / title 上（「编辑」「删除」
      「取消」「确定」「记一句……」），改文案只改这几处字符串，
      不影响任何逻辑。

   5. 状态：全在闭包里，不写 localStorage，也不读别人的状态。
      笔记正文在 BRA.mark.notes（gid → 字符串），要持久化时在这里
      接一层存储即可，DOM 上只留 data-mk-gid 这一个钩子。

   6. 版本号：BRA.mark.version 与 mark.css / mark.js 的 ?v= 同步改。
      前端"改了却没生效"十次有九次是缓存，先敲这一下再查代码。
   ============================================================ */
