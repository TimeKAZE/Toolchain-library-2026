#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
换稿后重新切字体子集，并内嵌回 fonts.css。

用法（在本文件夹里执行）：
    python3 build-fonts.py                        # 根目录所有页面，取并集
    python3 build-fonts.py ../article-ch01.html   # 只按指定页面切（会挤掉别页的字，慎用）

它会做四件事：
1. 从项目根目录下的所有 .html 页面（默认 article*.html 全算，也可以命令行指定）
   以及 ../CSS、../JS 下的样式与脚本里抽出所有可见字符
2. 用 fonttools 给三套字体各切一份子集（只保留当期用到的字）
3. 把子集以 base64 写进 css/bilingual_reading/bilingual_reading_article.fonts.css
   的 FONTS:BEGIN / FONTS:END 之间（整段覆盖，别手改那段）
4. 顺带把字符数写进那段注释里

依赖：
    pip3 install --user fonttools brotli

源字体放在本目录的 src/ 下，缺了会自动下载（首次约 10 MB），之后复用。
三套字体全部允许免费商用，授权文件见本目录的 OFL-*.txt 与 MiSans-LICENSE.txt。
"""

import base64
import glob
import html as html_mod
import os
import re
import subprocess
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..'))
# 一份 fonts.css 由所有页面共用，所以子集必须取"所有页面的并集"，
# 否则换了页面就有字掉回系统宋体。具体扫哪些页面由 main() 决定。
HTML_FALLBACK = os.path.join(ROOT, 'article.html')
CSS_DIR = os.path.join(ROOT, 'css', 'bilingual_reading')
JS_DIR = os.path.join(ROOT, 'js', 'bilingual_reading')
FONTS = os.path.join(CSS_DIR, 'bilingual_reading_article.fonts.css')
SRC = os.path.join(HERE, 'src')

# 排版可能用到、但正文里不一定出现的标点，永远带上
PUNCT = '“”‘’—…·、。，；：？！（）《》〈〉「」『』【】'

# 源字体：文件名 → 下载地址
SOURCES = {
    'source-serif-4-latin-400-normal.woff2':
        'https://cdn.jsdelivr.net/npm/@fontsource/source-serif-4@5/files/source-serif-4-latin-400-normal.woff2',
    'source-serif-4-latin-600-normal.woff2':
        'https://cdn.jsdelivr.net/npm/@fontsource/source-serif-4@5/files/source-serif-4-latin-600-normal.woff2',
    'source-serif-4-latin-700-normal.woff2':
        'https://cdn.jsdelivr.net/npm/@fontsource/source-serif-4@5/files/source-serif-4-latin-700-normal.woff2',
    'source-serif-4-latin-400-italic.woff2':
        'https://cdn.jsdelivr.net/npm/@fontsource/source-serif-4@5/files/source-serif-4-latin-400-italic.woff2',
    'noto-serif-sc-full.woff2':
        'https://cdn.jsdelivr.net/npm/@fontsource/noto-serif-sc@5/files/noto-serif-sc-chinese-simplified-400-normal.woff2',
    'MiSans-Regular.ttf':
        'https://cdn.jsdelivr.net/gh/whjkd2005/MiSans-Fonts@main/MiSans-Regular.ttf',
}

# 写进 fonts.css 的字体：家族名、字重、字形、源文件、是否需要按字符切
FACES = [
    ('Source Serif 4', 400, 'normal', 'source-serif-4-latin-400-normal.woff2', False),
    ('Source Serif 4', 600, 'normal', 'source-serif-4-latin-600-normal.woff2', False),
    ('Source Serif 4', 700, 'normal', 'source-serif-4-latin-700-normal.woff2', False),
    ('Source Serif 4', 400, 'italic', 'source-serif-4-latin-400-italic.woff2', False),
    ('Noto Serif SC', 400, 'normal', 'noto-serif-sc-full.woff2', True),
    ('MiSans', 400, 'normal', 'MiSans-Regular.ttf', True),
]

HEAD = """/* FONTS:BEGIN —— 下面这段由 fonts/build-fonts.py 生成，换稿后重跑即可，别手改 */
  /* 内嵌字体 · 自动生成
     三套西文/中文主力字体，全部可商用、可随文件分发，离线可用。
     · Source Serif 4 (SIL OFL 1.1, Adobe) —— 英文正文与标题
     · Noto Serif SC / 思源宋体 (SIL OFL 1.1, Adobe·Google) —— 中文衬线
     · MiSans (小米字体授权，免费商用) —— 中文黑体 / 界面
     已按站点所有页面的可见字符做子集（%(n)d 字，其中汉字 %(cn)d），加了页面或换稿后重跑脚本。
     base64 内嵌是为了保住「双击即看、断网可读」：不连 CDN、不发额外请求，
     字体也不会被墙。 */"""


def need_tools():
    try:
        import fontTools  # noqa: F401
        import brotli   # noqa: F401
    except ImportError:
        sys.exit('缺少依赖，请先执行：pip3 install --user fonttools brotli')


def fetch_sources():
    os.makedirs(SRC, exist_ok=True)
    for name, url in SOURCES.items():
        path = os.path.join(SRC, name)
        if os.path.exists(path) and os.path.getsize(path) > 1024:
            continue
        print('下载 %s …' % name, end='', flush=True)
        try:
            urllib.request.urlretrieve(url, path)
            print(' %.0f KB' % (os.path.getsize(path) / 1024))
        except Exception as e:
            sys.exit('\n下载失败：%s\n请手动把字体放到 %s' % (e, SRC))


def visible_text(html):
    body = re.sub(r'<script\b.*?</script>', '', html, flags=re.S | re.I)
    body = re.sub(r'<style\b.*?</style>', '', body, flags=re.S | re.I)
    body = re.sub(r'<!--.*?-->', '', body, flags=re.S)
    body = re.sub(r'<[^>]+>', '', body)
    body = html_mod.unescape(body)

    # 会被渲染/朗读但不在正文里的字：悬停提示、无障碍标签、CSS 生成内容
    attrs = ' '.join(re.findall(
        r'(?:title|alt|aria-label|placeholder|content)\s*=\s*"([^"]*)"',
        html, flags=re.I))
    css = ' '.join(m.group(2) for m in
                   re.finditer(r'content\s*:\s*(["\'])(.*?)\1', html, flags=re.S))

    chars = {c for c in body + attrs + css if not c.isspace() and ord(c) > 31}
    chars |= set(PUNCT)
    return ''.join(sorted(chars))


def injected_text(paths):
    """样式表与脚本里会被"写进页面"的字。

    切成三份文件之后，正文之外还有两处会往屏幕上加字：
      · CSS 的 content:"…"（比如引用卡那枚开引号）
      · JS 动态生成的文案（'中译' / '隐藏全部中译' / 词表里的中文…）
    这些字也必须进子集，否则换稿后会出现"某个字突然变宋体"的破绽。
    做法：先去掉块注释（那里面全是给人看的说明，不进字体），
    再只留汉字 —— 拉丁字不参与子集，混进来只是白占体积。
    """
    text = []
    for p in paths:
        s = open(p, encoding='utf-8').read()
        s = re.sub(r'/\*.*?\*/', ' ', s, flags=re.S)
        text.append(s)
    joined = '\n'.join(text)
    return ''.join(sorted({c for c in joined if '\u4e00' <= c <= '\u9fff'}))


def subset(src, dst, text_file):
    cmd = [sys.executable, '-m', 'fontTools.subset', src,
           '--text-file=' + text_file,
           '--flavor=woff2',
           '--output-file=' + dst,
           '--layout-features=kern,liga',
           '--no-hinting',
           '--desubroutinize']
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0 or not os.path.exists(dst):
        sys.exit('子集化失败：%s\n%s' % (os.path.basename(src), r.stderr[-800:]))


def pages():
    """要抽字符的页面：命令行给了就只算那些，否则根目录所有 .html 取并集。"""
    if len(sys.argv) > 1:
        out = [os.path.abspath(a) for a in sys.argv[1:]]
    else:
        out = sorted(glob.glob(os.path.join(ROOT, '*.html')))
    if not out:
        out = [HTML_FALLBACK]
    return out


def main():
    need_tools()
    for p, what in ((FONTS, 'fonts.css'),):
        if not os.path.exists(p):
            sys.exit('找不到 %s：%s' % (what, p))

    htmls = pages()
    for p in htmls:
        if not os.path.exists(p):
            sys.exit('找不到页面：%s' % p)
    html = ''.join(open(p, encoding='utf-8').read() for p in htmls)
    css = open(FONTS, encoding='utf-8').read()
    if '/* FONTS:BEGIN' not in css or '/* FONTS:END */' not in css:
        sys.exit('fonts.css 里找不到 FONTS:BEGIN / FONTS:END 标记，无法替换。')

    fetch_sources()

    extra = sorted(glob.glob(os.path.join(CSS_DIR, '*.css')) +
                   glob.glob(os.path.join(JS_DIR, '*.js')))

    text = ''.join(sorted(set(visible_text(html)) | set(injected_text(extra))))
    tmp = os.path.join(HERE, '.chars.txt')
    open(tmp, 'w', encoding='utf-8').write(text)
    n_cn = sum(1 for c in text if '\u4e00' <= c <= '\u9fff')
    print('页面 %d 个：%s' % (len(htmls), '、'.join(os.path.basename(p) for p in htmls)))
    print('可见字符：%d 个（其中汉字 %d 个，另扫了 %d 份样式/脚本）'
          % (len(text), n_cn, len(extra)))

    blocks = [HEAD % {'n': len(text), 'cn': n_cn}]
    total = 0
    for fam, weight, style, src_name, do_subset in FACES:
        src = os.path.join(SRC, src_name)
        if do_subset:
            out = os.path.join(HERE, '.tmp.woff2')
            subset(src, out, tmp)
            data = open(out, 'rb').read()
            os.remove(out)
        else:
            data = open(src, 'rb').read()
        total += len(data)
        print('  %-16s %3d %-6s %6.1f KB' % (fam, weight, style, len(data) / 1024))
        blocks.append(
            "  @font-face{font-family:'%s';font-style:%s;font-weight:%d;font-display:swap;"
            "src:url(data:font/woff2;base64,%s) format('woff2')}"
            % (fam, style, weight, base64.b64encode(data).decode()))

    os.remove(tmp)
    blocks.append('  /* FONTS:END */')
    new_block = '\n'.join(blocks)

    start = css.index('/* FONTS:BEGIN')
    end = css.index('/* FONTS:END */') + len('/* FONTS:END */')
    css = css[:start] + new_block + css[end:]
    open(FONTS, 'w', encoding='utf-8').write(css)

    print('\n字体合计 %.1f KB，fonts.css 现在 %.0f KB'
          % (total / 1024, os.path.getsize(FONTS) / 1024))


if __name__ == '__main__':
    main()
