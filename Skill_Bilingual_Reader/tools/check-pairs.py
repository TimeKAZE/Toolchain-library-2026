#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
校验一个 bilingual_reading_article 页面 + 它的词表是否配得上。

用法（在项目根目录执行）：
    python3 tools/check-pairs.py article-ch01.html js/bilingual_reading/bilingual_reading_article.lexicon.ch01.js

检查四件事：
  1. 每一节里，.en 侧与 .tr 侧的 data-a 是否一一对应（不多、不少、不孤）
  2. 每一节里，data-k 是否两边成对（有一侧没另一侧，选中就永远亮不出东西）
  3. 词表里的每个键，是不是真的落在一个存在的意段上
  4. 词表里的每一对词，中文是否在该键的中文意段里、英文是否在该键的英文意段里
     —— 这条最关键：align.js 的 plan() 只拿单个意段的 textContent 去 indexOf，
        跨意段写的对子不会报错，只是永远不生效。

退出码 0 = 全过；1 = 有问题（逐条列出来）。
"""

import html
import re
import sys
from html.parser import HTMLParser

VOID = {'br', 'img', 'hr', 'meta', 'link', 'input', 'source', 'path', 'circle',
        'line', 'rect', 'text', 'g', 'svg', 'polyline', 'use'}


class Node:
    __slots__ = ('tag', 'attrs', 'children', 'parent')

    def __init__(self, tag, attrs=None, parent=None):
        self.tag = tag
        self.attrs = dict(attrs or {})
        self.children = []
        self.parent = parent

    def cls(self):
        return self.attrs.get('class', '').split()

    def has(self, name):
        return name in self.cls()

    def find_all(self, tag=None, klass=None):
        out = []
        for c in self.children:
            if not isinstance(c, Node):
                continue
            if (tag is None or c.tag == tag) and (klass is None or c.has(klass)):
                out.append(c)
            out.extend(c.find_all(tag, klass))
        return out

    def text(self):
        out = []
        for c in self.children:
            out.append(c if isinstance(c, str) else c.text())
        return html.unescape(''.join(out))


class Tree(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.root = Node('#root')
        self.cur = self.root

    def handle_starttag(self, tag, attrs):
        n = Node(tag, attrs, self.cur)
        self.cur.children.append(n)
        if tag not in VOID:
            self.cur = n

    def handle_startendtag(self, tag, attrs):
        self.cur.children.append(Node(tag, attrs, self.cur))

    def handle_endtag(self, tag):
        n = self.cur
        while n is not self.root:
            if n.tag == tag:
                self.cur = n.parent
                return
            n = n.parent

    def handle_data(self, data):
        self.cur.children.append(data)

    def handle_entityref(self, name):
        self.cur.children.append('&%s;' % name)

    def handle_charref(self, name):
        self.cur.children.append('&#%s;' % name)


def parse(path):
    p = Tree()
    p.feed(open(path, encoding='utf-8').read())
    return p.root


def lex_pairs(path):
    src = open(path, encoding='utf-8').read()
    # 去掉注释，避免把注释里的示例当成词条
    src = re.sub(r'/\*.*?\*/', '', src, flags=re.S)
    src = re.sub(r'^\s*//.*$', '', src, flags=re.M)
    out = {}
    # 一条词条可以写成一行，也可以把每一对折行写（Agent 生成时多半会折行），
    # 所以不能靠「] 之后紧跟换行」判断结尾——那样只认得第一对。
    # 这里按键定位起点，再数括号深度找配对的右方括号。
    for m in re.finditer(r'"([A-Za-z0-9]+(?:/[A-Za-z0-9]+)?)"\s*:\s*\[', src):
        key = m.group(1)
        i = m.end() - 1          # 指向那一对的最外层 '['
        depth, j = 0, i
        while j < len(src):
            if src[j] == '[':
                depth += 1
            elif src[j] == ']':
                depth -= 1
                if depth == 0:
                    break
            j += 1
        body = src[i:j + 1]
        pairs = re.findall(r'\["((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"\]', body)
        if pairs:
            out[key] = [(a, b) for a, b in pairs]
    return out


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    page, lex = sys.argv[1], sys.argv[2]
    root = parse(page)
    pairs = lex_pairs(lex)

    problems = []
    secs = [n for n in root.find_all('section') if n.has('sec')]
    if not secs:
        print('没找到 .sec 小节')
        return 1

    seg_index = {}     # key -> {'en': text, 'zh': [text, ...]}
    total_seg = 0

    for i, sec in enumerate(secs, 1):
        num = sec.find_all('span', 'sec-num')
        label = num[0].text().strip() if num else str(i)

        en_box = [d for d in sec.find_all('div') if d.has('en')]
        tr_box = [d for d in sec.find_all('div') if d.has('tr')]
        if not en_box:
            problems.append('第 %s 节：没有 .en 正文块' % label)
            continue

        en_segs, zh_segs = {}, {}
        for d in en_box:
            for s in d.find_all('span'):
                if s.has('seg') and s.attrs.get('data-a'):
                    en_segs.setdefault(s.attrs['data-a'], []).append(s.text())
        for d in tr_box:
            for s in d.find_all('span'):
                if s.has('seg') and s.attrs.get('data-a'):
                    zh_segs.setdefault(s.attrs['data-a'], []).append(s.text())

        total_seg += len(en_segs)

        # ① data-a 对应
        for a in sorted(set(en_segs) - set(zh_segs)):
            problems.append('第 %s 节：英文有 a=%s，中文侧没有对应意段' % (label, a))
        for a in sorted(set(zh_segs) - set(en_segs)):
            problems.append('第 %s 节：中文有 a=%s，英文侧没有对应意段' % (label, a))

        for a in en_segs:
            seg_index['S%d/%s' % (i, a)] = {
                'en': ' '.join(en_segs[a]),
                'zh': zh_segs.get(a, []),
            }

        # ② data-k 成对
        def ks(boxes):
            out = {}
            for d in boxes:
                for s in d.find_all('span'):
                    k = s.attrs.get('data-k')
                    if k:
                        out.setdefault(k, []).append(s.text())
            return out

        en_k, zh_k = ks(en_box), ks(tr_box)
        for k in sorted(set(en_k) - set(zh_k)):
            problems.append('第 %s 节：术语 data-k=%s 只在英文侧有（中文侧没标，选中永远不亮）' % (label, k))
        for k in sorted(set(zh_k) - set(en_k)):
            problems.append('第 %s 节：术语 data-k=%s 只在中文侧有' % (label, k))

    # 引言
    for s in root.find_all('span'):
        if s.has('seg') and s.attrs.get('data-a', '').startswith('L'):
            key = s.attrs['data-a']
            inside_en = 'en' in (p.attrs.get('lang', '') for p in [s])
            seg_index.setdefault(key, {'en': '', 'zh': []})
            # 用最近的 .lede / .lede-cn 判定
            n, side = s.parent, 'zh'
            while n is not None:
                if n.has('lede'):
                    side = 'en'
                    break
                if n.has('lede-cn'):
                    side = 'zh'
                    break
                n = n.parent
            if side == 'en':
                seg_index[key]['en'] = s.text()
            else:
                seg_index[key]['zh'].append(s.text())
            total_seg += 1

    # ③ ④ 词表
    for key, items in pairs.items():
        if key not in seg_index:
            problems.append('词表键 %s 落空：页面里没有这个意段' % key)
            continue
        en_text = re.sub(r'\s+', ' ', seg_index[key]['en'])
        zh_text = re.sub(r'\s+', ' ', ' '.join(seg_index[key]['zh']))
        for zh, en in items:
            if en not in en_text:
                problems.append('词表 %s：英文 "%s" 不在该意段里' % (key, en))
            if zh not in zh_text:
                problems.append('词表 %s：中文 "%s" 不在该意段里' % (key, zh))

    n_pair = sum(len(v) for v in pairs.values())
    print('小节 %d 个 · 意段 %d 个 · 词表 %d 键 / %d 对'
          % (len(secs), total_seg, len(pairs), n_pair))
    if problems:
        print('')
        for p in problems:
            print('  ✗ %s' % p)
        print('\n共 %d 处问题' % len(problems))
        return 1
    print('✓ 全部通过：意段对齐、术语成对、词表落点都对得上')
    return 0


if __name__ == '__main__':
    sys.exit(main())
