/* ============================================================
   中英导读_文章 / bilingual_reading_article
   stats · 术语计数 / 字数估算 / 词级对照组数
   ------------------------------------------------------------
   把三处「本期有多少」的数字算出来写进页面，省掉手工维护：
     #kcount    已标注术语数   ← 数 .k 的个数
     #wcount    词级对照的组数 ← 取 align.js 实际打包成功的组数
     #wordcount 英文正文字数   ← 数 .en p 与导语的词数，取整到十位

   数字全部来自 DOM 实测，所以换稿后什么都不用填。
   本文件必须放在 align.js 之后加载（要读 BRA.pairs）。
   ============================================================ */
(function () {
  'use strict';

  var BRA = window.BRA = window.BRA || {};

  /* ---------- 已标注术语数 ---------- */
  var k = document.querySelectorAll('.k').length;
  var kc = document.getElementById('kcount');
  if (kc && k) kc.textContent = k;

  /* ---------- 词级对照的组数（由 align.js 写入） ---------- */
  var wcEl = document.getElementById('wcount');
  if (wcEl && BRA.pairs) wcEl.textContent = BRA.pairs;

  /* ---------- 英文正文字数 ----------
     只数英文层（.en p 与导语 .lede），中文对照层不参与；
     取整到十位，读者只需要一个量级。 */
  var body = document.querySelector('.body');
  if (body) {
    var nodes = body.querySelectorAll('.en p, .lede');
    var n = 0;
    for (var i = 0; i < nodes.length; i++) {
      var t = nodes[i].innerText.trim();
      if (t) n += t.split(/\s+/).length;
    }
    var wc = document.getElementById('wordcount');
    if (wc) wc.textContent = '≈ ' + (Math.round(n / 10) * 10).toLocaleString('en-US') + ' words';
  }
})();
