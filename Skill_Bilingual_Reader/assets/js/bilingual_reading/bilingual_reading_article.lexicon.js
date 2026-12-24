/* ============================================================
   中英导读_文章 / bilingual_reading_article
   lexicon · 本页词级对齐词典（生成内容时只改这一个文件）
   ------------------------------------------------------------
   中英对照的第一级精度就是靠这张表：把「中文片段 ↔ 英文片段」
   成对写进来，align.js 会在页面加载时把两侧各自包一层 span[data-w]，
   因为同属一个 id，选一侧就会亮另一侧的那一个词。

   写法：
     key   = "S<节序>/<data-a>"，节序从 1 数起，与 .sec-num 上的「01」一致
             引言不在 .sec 里，它的 seg 编号自带 L 前缀、全篇唯一，
             所以键就直接写 "L1" / "L2" / "L3"，不再加组名
     value = [[中文, 英文], …]，按英文语序书写

   ────────────────────────────────────────────────────────────
   八条硬规矩（都是踩过的坑，按这个写就不会返工）
   ────────────────────────────────────────────────────────────

   ① 每一对必须落在**同一个 .seg 里**。
      align.js 的 plan() 只拿单个意段的 textContent 去做 indexOf：
      跨意段写的对子不报错，只是永远不生效。切 .seg 之前先想清楚
      「这一对词在英文里属于哪一句、那句对应中文的哪一块」。
      → check-pairs.py 的第 ④ 条检查专抓这个。

   ② 长短语自动优先，但「互相包含」的对子写了也白写。
      plan() 按短语长度降序占位，写 "the broader concept of sustainable
      design" 不会被 "concept" 抢走落点——但如果你同时写了
      "concept" 和 "the concept of"，短的那条永远占不到位置。
      要短词生效，就把它换成一个不与长条重叠的独立片段。

   ③ 一条只匹配第一次出现。同一意群里重复出现的词只会标第一处。
      所以短词（as / to / of / 的 / 是）尽量别单写，容易绑错位置；
      宁可写成 "as “sustainable”" 这种带上下文的片段。

   ④ 中文侧同一个 data-a 允许出现两次（源文件的中译常把英文一句拆成两句、
      或两句并作一句）。这时一个键的值会被两处中文各自命中一次，是有意的。

   ⑤ 中文并列句必须拆成词级对子。
      反面例子：中文写「满足多个组织、利益相关者、生产商和用户群的期望」，
      你若写成 ["满足多个组织的期望", "meet the expectations of many organizations"]，
      这串中文在原句里根本不存在（中间被顿号断开），永远不生效。
      正解：拆成 ["满足","meet"], ["期望","expectations"],
      ["多个组织","many organizations"], ["利益相关者","stakeholders"] …

   ⑥ 中文片段要照抄页面里的原字，包括标点与空格。
      弯引号 “ ” 和直引号 " 不是一回事；全角括号（）和半角 () 也不是。

   ⑦ 一条意段配 3–8 对比较合适。太少选词就落空，太多会互相抢位置。
      整页建议覆盖 80% 以上的意段（probe 会查这一条）。

   ⑧ 表里没覆盖到的词，选中后会安全地回退到「术语级 → 整句」，
      所以这张表可以慢慢补，缺词不影响可用性。

   ────────────────────────────────────────────────────────────
   下面两个示例演示正确写法，生成内容时整段替换掉。
   ──────────────────────────────────────────────────────────── */

window.BRA_ALIGN = {
  /* ---------- 08 引言（三句意群 L1–L3） ---------- */
  "L1": [["译文和原文","The translation and the original"],
         ["两个地方","two different places"]],
  "L2": [["放回同一处","puts them back together"],
         ["中文只在你需要的地方放下来","lower the Chinese only where you need it"]],
  "L3": [["你指着哪一句","Point at one sentence"],
         ["另一侧就亮起来","the other side lights up"]],

  /* ---------- 09 正文 · 小节 01 ---------- */
  "S1/a1": [["英文是正文","English is the body text"]],
  "S1/a2": [["中文藏在下面","The Chinese waits underneath"],
            ["折叠着","folded"],
            ["等你要它","until you ask for it"]],
  "S1/a3": [["一个词","A single word"],
            ["对应的分句","the matching clause"],
            ["书签","bookmark"]],

  /* ---------- 09 正文 · 小节 02 ---------- */
  "S2/a1": [["标记长在文章上","Marks live on the article"],
            ["不另开一个本子","not in a separate notebook"]],
  "S2/a2": [["加粗、下划线、划掉、荧光笔","Bold, underline, strike and highlight"],
            ["叠在同一段字上","stack on one passage"]],
  "S2/a3": [["书签记的是哪一段","A bookmark remembers a paragraph"],
            ["不是第几像素","not a scroll offset"]],
  "S2/a4": [["放下译文","Unfold the translation"],
            ["拉宽窗口","resize the window"],
            ["同一句话","the same sentence"]]
};
