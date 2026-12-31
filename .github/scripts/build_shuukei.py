# 「みんなの集計」の科目ごとのページ（shuukei/<page>.html）を作る。手で動かす：python -X utf8 .github/scripts/build_shuukei.py
# ヘッダー・ナビ・フッターは results.html から取り、相対パスを ../ に直す。results.html を直したら、もう一度動かす。
# あわせて、results.html の科目の目次（<!-- mokuji:start --> と <!-- mokuji:end --> の間）、shuukei/pages.js、sitemap.xml も書く。
import html
import json
import pathlib
import re
import sys
import urllib.parse

sys.dont_write_bytecode = True
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from split_stats import PAGES  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[2]
SITE = "https://hoshitobu.github.io/hoshitobu-survey/"
KYOKA = list(dict.fromkeys(p["kyoka"] for p in PAGES))
e = html.escape


def read(name):
    return (ROOT / name).read_bytes().decode("utf-8")


def write(name, text, crlf=False):
    text = text.replace("\r\n", "\n")
    data = (text.replace("\n", "\r\n") if crlf else text).encode("utf-8")
    path = ROOT / name
    if not path.exists() or path.read_bytes() != data:
        path.write_bytes(data)


def up(block):   # 相対の href・src に ../ を足す
    return re.sub(r'\b(href|src)="(?!https?:|//|#|/|mailto:|data:|\.\./)([^"]*)"', r'\1="../\2"', block)


def one(pattern, text):
    m = re.search(pattern, text, re.S)
    if not m:
        sys.exit("results.html に見つからない：" + pattern)
    return m.group(0)


def q(s):
    return urllib.parse.quote(s)


def mokuji():
    out = []
    for k in KYOKA:
        items = "".join(f'<li data-page="{p["id"]}"><a class="mk-s" href="shuukei/{p["id"]}.html">{e(p["name"])}</a><span class="mk-n"></span></li>'
                        for p in PAGES if p["kyoka"] == k)
        out.append(f'    <div class="mk-row" id="k-{k}"><h3>{k}</h3><ul>{items}</ul></div>')
    out.append('    <div class="mk-row"><h3>合計</h3><ul class="mk-sum"><li><a class="mk-s" href="#s-%s">1000点満点の予想</a></li>'
               '<li><a class="mk-s" href="#keisan">計算方法について</a></li></ul></div>' % q("合計"))
    return "\n".join(out)


def mini(now):
    rows = []
    for k in KYOKA:
        links = "".join(f'<a href="{p["id"]}.html"' + (' aria-current="page"' if p is now else "") + f'>{e(p["short"])}</a>'
                        for p in PAGES if p["kyoka"] == k)
        rows.append(f"<dt>{k}</dt><dd>{links}</dd>")
    return '<details class="mini-d" open><summary>ほかの科目へ</summary><nav class="mini" aria-label="科目の切りかえ"><dl>' + "".join(rows) + "</dl></nav></details>"


def page(p, src):
    header = up(one(r'<header class="hd hd-a">.*?</header>', src))
    sub = up(one(r'<nav class="sub" .*?</nav>', src))
    footer = up(one(r'<p class="foot">.*?</p>\s*<footer class="src">.*?</footer>', src))
    head = up(src[:src.index("<title>")]).rstrip()
    fonts = "\n".join(re.findall(r"^<link rel=\"(?:preconnect|stylesheet)\" href=\"https://[^>]*>", src.replace("\r\n", "\n"), re.M))
    css = up("\n".join(re.findall(r'<link rel="stylesheet" href="(?!https)[^"]*">', src)))
    icons = up("\n".join(re.findall(r'<link rel="(?:icon|apple-touch-icon)"[^>]*>', src)))
    nav = up(one(r'<script src="sitemap-nav\.js[^"]*" defer></script>', src))
    name = p["name"]
    title = f"{name}の点数分布と順位 — 共通テスト みんなの集計｜星飛ぶの勉強部屋"
    desc = f"共通テスト{name}の過去問・パック・予想問題集・模試の点数集計です。全国の分布（公表または予想）と、点数を入れたときの順位、回ごとの平均点を見られます。"
    url = f"{SITE}shuukei/{p['id']}.html"
    scripts = up("\n".join(re.findall(r'<script src="(?!sitemap-nav|kyotsu/|keisan|model|shuukei/)[^"]*"></script>', src)))
    bunpu = '<script src="../bunpu.js?v=20261229b"></script>'
    scripts = scripts.replace("\n", "\n").replace('<script src="../books-data', bunpu + '\n<script src="../books-data')
    own = up("\n".join(re.findall(r'<script src="shuukei/[^"]*"></script>', src)))
    same = [x for x in PAGES if x["kyoka"] == p["kyoka"]]
    i = same.index(p)
    prev = f'<a href="{same[i-1]["id"]}.html">← {e(same[i-1]["name"])}</a>' if i else ""
    nxt = f'<a href="{same[i+1]["id"]}.html">{e(same[i+1]["name"])} →</a>' if i + 1 < len(same) else ""
    around = (f'<div class="mae-s">{prev}{nxt}</div>' if prev or nxt else "")
    return f"""{head}
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="星飛ぶの勉強部屋">
<meta property="og:locale" content="ja_JP">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}img/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
{fonts}
{css}
{icons}
{nav}
</head>
<body data-page="{p['id']}">
{header}
{sub}
<main>

<nav class="pan" aria-label="パンくず"><a href="../results.html">みんなの集計</a><span aria-hidden="true">›</span><a href="../results.html#k-{q(p['kyoka'])}">{p['kyoka']}</a><span aria-hidden="true">›</span><span aria-current="page">{e(name)}</span></nav>
{mini(p)}

<div class="page-title">
  <h1>{'<wbr>'.join(f'<span>{e(x)}</span>' for x in re.split(r'(?<=・)', name))}</h1>
  <div><div class="note" id="summary">読み込み中…</div><a class="title-act" href="../kakomon.html?view=quick">点数を入れる</a></div>
</div>
<script src="../hiki.js?v=20261229a"></script>

<nav class="page-toc" id="pageToc" aria-label="このページの中"></nav>
<noscript><p class="note">表とグラフを出すには、JavaScript を有効にしてください。</p></noscript>

<div class="card" id="detailCard" hidden>
  <h2>分布と順位</h2>
  <div class="sel-row">
    <div class="sel-k"><label for="detailCell">問題集・回</label><select id="detailCell"></select></div>
    <div class="zen-in"><label for="zenScore">点数</label><div><input id="zenScore" type="number" inputmode="numeric" min="0" step="1" autocomplete="off"><span id="zenMax"></span></div></div>
  </div>
  <div class="zen" id="zenBox">
    <div class="seg" role="group" aria-label="分布の種類"><button type="button" id="zenAll" aria-pressed="false">全国の分布</button><button type="button" id="zenSent" aria-pressed="true">送った人の分布</button></div>
    <p id="zenOut" role="status" aria-live="polite"></p>
  </div>
  <div class="stat-row" id="detailStats"></div>
  <div class="myrank" id="myRank" hidden></div>
  <div class="chart-wrap">
    <canvas id="hist" role="img"></canvas>
    <div class="tip" id="tip" hidden></div>
  </div>
  <div class="note" id="histNote"></div>
  <button type="button" class="secondary" id="savePng">分布グラフを画像（PNG）で保存</button>
  <h3>ランキング</h3>
  <div class="note">満点の7割以上で、ニックネームの掲載を希望した人だけを載せています。順位は全体の中での順位です。</div>
  <div class="tablewrap"><table id="rankTable"></table></div>
  <p class="note" id="rankEmpty" hidden>7割以上でニックネームの掲載を希望した人が、ここに載ります。</p>
  <button type="button" class="link" id="showAll" style="margin-top:8px" hidden></button>
</div>

<div class="card">
  <h2>点数の表</h2>
  <div class="inline">
    <div><label for="view">表示</label>
      <select id="view">
        <option value="main">人数・平均・中央値</option>
        <option value="bands">学力帯（偏差値）別の平均点</option>
      </select>
    </div>
  </div>
  <p class="note" id="yosouNote">「本番換算」は、全国の受験生が本番で受けたときの平均点です。予想問題集・パック・模試も、本番に換算した点で、模試の実際の平均点ではありません。「平均点」と「中央値」は、このサイトに点数を送った人の値です。本番換算の点は、本試は公表の全国平均、ほかは、解いた人がほかの回で取った点数と、解いた時期から出した予想です（<span id="yosouDate"></span>時点）。±は、3回に2回ほどがその幅に入る目安で、解いた人が少ない回ほど広くなります。<a href="../results.html#keisan">計算方法について</a></p>
</div>

<div class="hs-skel" id="skel" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
<p class="note" id="buyNote" hidden>「PR」のついたリンクは、Amazonの商品ページに移る紹介リンクです。Amazonのアソシエイトとして、星飛ぶは適格販売により収入を得ています。</p>
<div id="honban"></div>
<div id="practice"></div>

<nav class="mae" aria-label="ほかの科目とページ">{around}<div><a href="../results.html#s-{q('合計')}">全科目の合計（1000点満点）</a><a href="../results.html#keisan">計算方法について</a><a href="../results.html">科目の一覧</a></div></nav>

{footer}
</main>
{scripts}
{own}
</body>
</html>
"""


def main():
    write("shuukei/pages.js", "// .github/scripts/build_shuukei.py が書き出す（正本は split_stats.py の PAGES）\nwindow.SHUUKEI_PAGES = "
          + json.dumps(PAGES, ensure_ascii=False, separators=(",", ":")) + ";\n")
    src = read("results.html")
    crlf = "\r\n" in src
    new = re.sub(r"(<!-- mokuji:start -->).*?(<!-- mokuji:end -->)", lambda m: m.group(1) + "\n" + mokuji() + "\n    " + m.group(2), src.replace("\r\n", "\n"), flags=re.S)
    write("results.html", new, crlf)
    src = read("results.html")
    for p in PAGES:
        write(f"shuukei/{p['id']}.html", page(p, src))
    sm = read("sitemap.xml")
    nl = "\r\n" if "\r\n" in sm else "\n"
    add = "".join(f"  <url><loc>{SITE}shuukei/{p['id']}.html</loc><lastmod>2026-12-29</lastmod></url>{nl}"
                  for p in PAGES if f"shuukei/{p['id']}.html</loc>" not in sm)
    if add:
        (ROOT / "sitemap.xml").write_bytes(sm.replace("</urlset>", add + "</urlset>").encode("utf-8"))
    print(f"{len(PAGES)} ページを書いた")


if __name__ == "__main__":
    main()
