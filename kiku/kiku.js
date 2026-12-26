// 解説に質問する（kiku.html）。中継役の住所は kiku/config.js の KIKU_API。空のときは「準備中」を出す。
// 質問と答えは localStorage「kiku:log」に残す。サーバーに残るのは、「残してよい」を選んだときの質問の文（問題文を除く）と1行の要約だけ。
(function () {
  "use strict";
  var API = window.KIKU_API || "", V = window.KIKU_V || "";
  var PDF = "https://hoshitobu.github.io/kaisetsu-pdf/niji/todai_math_2026-2021.pdf";
  // 質問の形。空らん（r）を埋めると、そのまま具体的な質問になる。{D} は選んだ段、{0}{1} は空らん
  var KATA = {
    omoi: {b: "この手を思いつかない", q: "{0}まではできました。そこから{D}に進むには、どこを見て、何に気づけばよいですか。", r: [["自分でできた所", "例：微分して f'(θ) を出す所"]]},
    shiki: {b: "式の変わり方が分からない", q: "{D}で、「{0}」が「{1}」になる理由が分かりません。間の計算を書いてください。", r: [["変わる前の式", "例：sin(cos x − x)"], ["変わった後の式", "例：cos x sin(cos x) − sin x cos(cos x)"]]},
    jibun: {b: "自分は別のやり方をした", q: "{D}の所で、自分は「{0}」としました。このまま進められますか。進めないなら、どこで止まりますか。", r: [["自分のやり方", "例：sin を2倍角の式で直した"]]},
    miss: {b: "この間違え方をした", q: "{D}で「{M}」に当てはまりました。自分の答案は「{0}」です。なぜ点を落とすのか、どう直せばよいかを教えてください。", r: [["自分が書いた所", "例：f(cos x) ≥ −M だから、積分は −4M 以上"]]},
    ten: {b: "書いた答案が点になるか知りたい", q: "{D}を、次のように書きました。\n{0}\n点になる所と、落とす所を分けて教えてください。", r: [["自分の答案（この段だけ）", "書いたとおりに写す", 1]]},
    tsugi: {b: "ほかの問題でも使いたい", q: "{D}の手を、ほかの問題でも使いたいです。自分は「{0}」があったら使う、と思いました。合っていますか。ほかに目印はありますか。", r: [["問題文に何があったら使うと思う？", "例：前の小問で不等式を示している"]]},
    hajime: {b: "最初の1手が出ない", q: "まだ手が出ません。求める物（示す物）は「{0}」です。手が出ないのは、「{1}」からです。最初の1手をどう決めればよいですか。", r: [["求める物（示す物）", "例：積分の値が 7π/8 + 4M 以下であること"], ["手が出ない理由", "例：sin の中に cos x と x が両方あって、積分できない", 250, 0, 5]]},
    imi: {b: "問題文の意味が分からない", q: "問題文の「{0}」の意味が分かりません。自分は「{1}」という意味だと思いました。合っていますか。", r: [["分からない所", "例：P が動くときの R の軌跡"], ["自分が思った意味", "例：R が通る線を全部かく"]]},
    tsuzuki: {b: "さっきの答えが分からない", q: "さっきの答えの「{0}」が分かりません。その1つ手前から説明してください。", r: [["答えの中で分からない所", "その文や式を写す"]]},
    // 自分の問題：まず「いま、どうなっているか」を選び、できない理由を自分の言葉にする。空らんの5つ目は、書いてほしい字数の下限
    imiF: {b: "問題文に、意味の分からない所がある", q: "【問題】\n{0}\n【分からない言葉や式】\n{1}\n【自分はこう読んだ】\n{2}", r: [["問題文か式", "例：x>0, y>0, x+2y=4 のとき、1/x + 1/y の最小値を求めよ。", 500, 1], ["分からない言葉や式", "例：「x の値によらず成り立つ」", 200], ["自分はこう読んだ", "例：どれか1つの x で成り立てばよい、と読んだ", 200, 0, 4]]},
    teF: {b: "聞かれていることは分かる。最初の1手が出ない", q: "【問題】\n{0}\n【求める物】\n{1}\n【手が出ない理由】\n{2}", r: [["問題文か式", "例：x>0, y>0, x+2y=4 のとき、1/x + 1/y の最小値を求めよ。", 500, 1], ["求める物", "例：1/x + 1/y の最小値", 200], ["手が出ない理由", "例：x も y も動くから、どちらから見ればよいか決まらない", 250, 0, 5]]},
    kaiF: {b: "解説を読んでも、分からない所がある", q: "【問題】\n{0}\n【解説の分からない行】\n{1}\n【どこまでは分かるか】\n{2}", r: [["問題文か式", "例：x>0, y>0, x+2y=4 のとき、1/x + 1/y の最小値を求めよ。", 500, 1], ["解説の分からない行", "例：「両辺に (x+2y)/4 をかけて」。解説の写真を付けたら「写真の3行目」でもよい", 300, 0, 4], ["どこまでは分かるか", "例：かけても等しいのは分かる。なぜ、かけようと思うのかが分からない", 250, 0, 5]]},
    komaF: {b: "やってみたら、途中で困った", q: "【問題】\n{0}\n【自分でやった所】\n{1}\n【困ったこと】\n{2}", r: [["問題文か式", "例：x>0, y>0, x+2y=4 のとき、1/x + 1/y の最小値を求めよ。", 500, 1], ["自分でやった所", "例：相加・相乗平均を2回使った。ノートの写真を付けたら「写真の3行目まで」でもよい", 400, 0, 5], ["困ったこと", "例：等号が成り立つ x, y が、2つの式で合わなくなった", 200, 0, 4]]},
    awaF: {b: "最後まで解いたけれど、合わない・自信がない", q: "【問題】\n{0}\n【自分の答えと、そこまでの式】\n{1}\n【あやしいと思う所】\n{2}", r: [["問題文か式", "例：x>0, y>0, x+2y=4 のとき、1/x + 1/y の最小値を求めよ。", 500, 1], ["自分の答えと、そこまでの式", "例：最小値は √2。1/x+1/y ≥ 2/√(xy) に、xy ≤ 2 を入れた", 400, 0, 5], ["あやしいと思う所", "例：2つの不等式を続けて使った所", 200, 0, 4]]},
    kotobaF: {b: "言葉や公式の意味を確かめたい（0.25回分）", q: "「{0}」の意味を確かめたいです。自分は「{1}」だと思っています。合っていますか。", r: [["確かめたい言葉や公式", "例：必要条件", 120], ["自分はこう思っている", "例：それがあれば必ず成り立つ条件", 200, 0, 4]]},
    // 何が分からないのかも言えないとき：下の SAGASU を上から選ぶと、止まっている所が決まる（AI は使わない）
    saga: {b: "何が分からないのかも、分からない", saga: 1, q: "まだ手が出ません。\n{S}", r: []},
    sagaF: {b: "何が分からないのかも、分からない", saga: 1, q: "【問題】\n{0}\n{S}", r: [["問題文か式", "例：x>0, y>0, x+2y=4 のとき、1/x + 1/y の最小値を求めよ。", 500, 1]]},
    // ここから3つは、答えを教えずに、方針を一緒に考える（bure: 1）
    bure: {b: "一緒に方針を考える（答えは言わない）", bure: 1, q: "方針を一緒に考えてください。いま考えていることは、「{0}」です。", r: [["思いついた手か、手が出ない理由", "例：加法定理で cos x と x を離したい。でも、そのあとが積分できなさそう", 300, 0, 4]]},
    bureF: {b: "一緒に方針を考える（答えは言わない）", bure: 1, q: "【問題】\n{0}\n【いま考えていること】\n{1}", r: [["問題文か式", "例：x>0, y>0, x+2y=4 のとき、1/x + 1/y の最小値を求めよ。", 500, 1], ["思いついた手か、手が出ない理由", "例：y を消して x だけの式にしたい。でも、分数の式になって重そう", 300, 0, 4]]},
    bure2: {b: "", bure: 1, q: "{0}", r: [["あなたの考え", "例：x を固定すると、y の1次関数です。端だけ調べればいい？", 400]]},
    jiyu: {b: "自分の言葉で書く", q: "{0}", r: [["質問", "段の番号、自分の式、どこまでできたかを入れると、答えが具体的になります", 1]]}
  };
  // t＝聞くこと、ok＝次へ進んだら「分かる」に入れる言葉、a＝[選ぶ物, 止まった所, 書きたい人のための欄（空でもよい）]。止まった所が無い物は、次へ進む
  var SAGASU = [
    {t: "問題文に、意味を言えない言葉や記号はある？", ok: "言葉の意味", a: [["ない"], ["ある", "問題文の言葉や記号の意味が分からない", "どの言葉や記号？"]]},
    {t: "何を答えればよいか、言える？", ok: "答える物", a: [["言える"], ["言えない", "何を答えればよいのかが分からない"]]},
    {t: "問題文の条件を、式か図にできた？", ok: "条件の式や図", a: [["全部できた"], ["できない条件がある", "式や図にできない条件がある", "どの条件？"], ["どこから手を付けるか分からない", "どの条件から式や図にすればよいか分からない"]]},
    {t: "最初に何をするか、思いつく？", ok: "最初の1手", a: [["思いついて、やってみた"], ["1つも思いつかない", "条件は式や図にできたが、最初にすることが思いつかない"], ["いくつかあって、選べない", "最初にすることがいくつかあって、選べない", "どれとどれ？"], ["使いたい物はあるが、使い方が分からない", "使いたい公式や考え方はあるが、この問題での使い方が分からない", "何を使いたい？"]]},
    {t: "やってみて、どうなった？", a: [["文字が多くて、減らせない", "やってみたが、文字が多くて減らせない", "いまの式は？"], ["計算が重くて、進まない", "やってみたが、計算が重くて進まない", "いまの式は？"], ["次に何を目指すか分からない", "やってみたが、次に何を目指せばよいか分からない", "いまの式は？"], ["答えは出たが、合っているか分からない", "答えは出たが、合っているか分からない", "出した答えは？"]]}
  ];
  var SG = [];   // 選んだ物。{n: 何番目（-1 は「そのほか」）, x: 書いた文}
  function sagaS() {
    var ok = [], end = "";
    SG.forEach(function (g, i) {
      var a = g.n < 0 ? null : SAGASU[i].a[g.n];
      if (a && !a[1]) ok.push(SAGASU[i].ok); else end = a ? a[1] + (g.x ? "。「" + g.x + "」" : "") : g.x;
    });
    return {ok: ok, end: end};
  }
  function saga(x) {
    x.textContent = "";
    SAGASU.some(function (s, i) {
      var g = SG[i], b = el("div", "kk-list");
      x.appendChild(el("p", "kk-sagaq", s.t)); x.appendChild(b);
      s.a.concat([["そのほか"]]).forEach(function (a, n) {
        n = n === s.a.length ? -1 : n;
        btn(b, g && g.n === n, "", a[0], function () { SG = SG.slice(0, i); SG.push({n: n, x: ""}); saga(x); pre(); var t = x.querySelector("textarea"); if (t && n < 0) t.focus(); }, n < 0 ? "kk-more" : "");
      });
      if (!g) return true;
      var a = g.n < 0 ? ["", "", "いまの様子を、そのまま書く"] : s.a[g.n];
      if (g.n >= 0 && !a[1]) return false;
      if (g.n >= 0) x.appendChild(el("p", "kk-title", "止まっているのは、ここです：" + a[1]));
      if (a[2]) {
        var l = el("label", "", a[2] + (g.n < 0 ? "" : "（書けなければ、空のままでよい）")), t = el("textarea"); t.id = "kk-saga"; l.htmlFor = t.id; t.rows = 2; t.maxLength = 250; t.value = g.x; t.autocomplete = "off";
        if (g.n < 0) t.placeholder = "例：読んでいるうちに、何の話か分からなくなった";
        t.oninput = function () { g.x = t.value.trim(); pre(); }; x.appendChild(l); x.appendChild(t);
      }
      return true;
    });
  }
  // 1問で減る回数（中継役の WEIGHT と同じ。書いていない種類と、写真つきは 1.5。bure2 は写真があっても 1）
  var HERU = {kotobaF: 0.25, shiki: 1, imi: 1, miss: 1, imiF: 1, kaiF: 1};
  function heru() { return kata === "bure2" ? 1 : !kata || IMG || (/^(tsuzuki|bure2)$/.test(kata) && MAE[cur.id]) ? 1.5 : HERU[kata] || 1.5; }
  var FREE = {id: "free", steps: [], miss: []};
  function $(i) { return document.getElementById(i); }
  function el(t, c, s) { var e = document.createElement(t); if (c) e.className = c; if (s != null) e.textContent = s; return e; }
  var ls = {
    get: function (k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 使えない機種でも止めない */ } }
  };
  var dev = ls.get("kiku:dev", "");
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(dev)) {
    dev = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(24)), function (x) { return "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"[x % 64]; }).join("");
    ls.set("kiku:dev", dev);
  }
  var log = ls.get("kiku:log", {}), IDX = [], cur = null, dan = null, kata = "", ma = null, left = null, upn = 0, busy = false, IMG = "", MAE = {};

  function post(b) {
    b.dev = dev;
    return fetch(API, {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(b)}).then(function (r) { return r.json(); });
  }
  // 文を入れてから数式だけを組む。HTML としては読まないので、答えに何が書いてあっても動かない
  function text(box, s) {
    box.textContent = "";
    var parts = String(s).split(/(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\begin\{(align\*?|aligned|cases|gather\*?)\}[\s\S]+?\\end\{\2\})/), p = null;
    // split は2つの組を返すので、2つ目（環境の名前）は飛ばす
    for (var i = 0; i < parts.length; i++) {
      if (i % 3 === 2 || parts[i] == null || parts[i] === "") continue;
      if (i % 3 === 1) { box.appendChild(el("div", "", parts[i])); continue; }
      parts[i].split(/\n+/).forEach(function (line) {
        if (!line.trim()) return;
        p = el("p"); box.appendChild(p);
        line.split(/\*\*([^*$]+)\*\*/).forEach(function (x, n) { if (x) p.appendChild(n % 2 ? el("strong", "", x) : document.createTextNode(x)); });
      });
    }
    math(box);
  }
  function math(box) {
    if (window.renderMathInElement) renderMathInElement(box, {throwOnError: false, strict: "ignore", trust: false, delimiters: [
      {left: "$$", right: "$$", display: true}, {left: "\\[", right: "\\]", display: true}, {left: "\\(", right: "\\)", display: false}, {left: "$", right: "$", display: false},
      {left: "\\begin{align*}", right: "\\end{align*}", display: true}, {left: "\\begin{align}", right: "\\end{align}", display: true},
      {left: "\\begin{gather*}", right: "\\end{gather*}", display: true}]});
  }
  function fill(s, list, v) {
    s.textContent = "";
    list.forEach(function (x) { var o = el("option", "", x[1]); o.value = x[0]; s.appendChild(o); });
    s.value = v; if (s.selectedIndex < 0) s.selectedIndex = 0;
  }
  function show() {
    var free = $("kk-y").value === "free";
    if (IMG) { IMG = ""; pics(); }
    cur = free ? FREE : IDX.filter(function (x) { return x.y === +$("kk-y").value && x.q === +$("kk-q").value; })[0];
    $("kk-qbox").hidden = $("kk-kai").hidden = free; $("kk-fs1").hidden = false; $("kk-fs1t").textContent = free ? "続きを話す" : "1　どこで止まった？"; $("kk-fs3t").textContent = free ? "2　できない理由を、自分の言葉にする" : "3　空らんを埋める";
    if (free) {
      $("kk-title").textContent = "高校数学や二次試験の数学で、自分が解いている問題について聞けます。この部屋の解説を読むのは東大数学だけで、ここでは AI が自分で解いて答えます。";
      $("kk-title").className = "note"; try { history.replaceState(null, "", "#free"); } catch (e) { /* file: など */ }
      dan = null; kata = ""; ma = null; thread(); dans(); return;
    }
    $("kk-title").className = "kk-title";
    text($("kk-title"), "第" + cur.q + "問　" + cur.title);
    $("kk-pdf").href = PDF + "#page=" + cur.page;
    $("kk-pdf").textContent = "この問題の解説を開く（PDF " + cur.page + "ページ）";
    $("kk-src").textContent = "出典：東京大学 " + cur.y + "年度 第2次学力試験（前期日程）数学（理科） 第" + cur.q + "問（問題文は、文字に打ち直して載せています。図は解説の PDF で描き直しています）";
    $("kk-det").open = false; $("kk-montext").textContent = "";
    try { history.replaceState(null, "", "#" + cur.id); } catch (e) { /* file: など */ }
    dan = null; kata = ""; ma = null;
    thread(); dans();
  }
  // ---- 質問を組み立てる
  function btn(box, on, small, label, f, cls) {
    var b = el("button", cls || ""), t = el("span"); b.type = "button"; b.setAttribute("aria-pressed", on ? "true" : "false");
    if (small) b.appendChild(el("small", "", small));
    t.textContent = label; b.appendChild(t); math(t); b.onclick = f; box.appendChild(b); return b;
  }
  // 一緒に方針を考えるのは3往復まで。いま続いている分が、何往復したか（考え直しは数えない）
  var OUFUKU = 3;
  function ou(l) { var i = l.map(function (y) { return y.b; }).lastIndexOf(2); return i < 0 || !l.length || !l[l.length - 1].b ? 0 : l.slice(i).filter(function (y) { return y.up !== 2; }).length; }
  function tsuzu() { var n = ou(log[cur.id] || []); return n && n < OUFUKU ? "bure2" : "tsuzuki"; }
  function dans() {
    var x = $("kk-dan"); x.textContent = "";
    var l = log[cur.id] || [];
    if (cur === FREE) { if (!dan) dan = {n: -3}; if (l.length && dan.n === -3) btn(x, false, "続き", "さっきの答え", function () { dan = {n: -1}; kata = tsuzu(); dans(); }); $("kk-fs1").hidden = !l.length || dan.n !== -3; katas(); return; }
    function pick(d) { return function () { dan = d; kata = ""; ma = null; dans(); if (d.n < 0) { kata = tsuzu(); } katas(); }; }
    if (l.length) btn(x, dan && dan.n === -1, "続き", "さっきの答え", pick({n: -1}));
    btn(x, dan && dan.n === 0, "始め", "まだ手が出ない・問題文が分からない", pick({n: 0}));
    cur.steps.forEach(function (d) { btn(x, dan === d, d.n > 100 ? "(" + d.s + ") 始め" : (d.s ? "(" + d.s + ") " : "") + "段" + d.n, d.t, pick(d)); });
    btn(x, dan && dan.n === -2, "ほか", "上のどれでもない", pick({n: -2}));
    katas();
  }
  function katas() {
    var x = $("kk-kata"); x.textContent = ""; $("kk-fs2").hidden = !dan || (dan.n < 0 && dan.n !== -3); $("kk-fs2t").textContent = cur === FREE ? "1　いま、どうなっている？" : "2　どう止まった？";
    if (dan && dan.n === -2) kata = "jiyu";
    if (dan && dan.n === -3) ["kotobaF", "imiF", "teF", "kaiF", "komaF", "awaF", "sagaF", "bureF"].forEach(add);
    if (dan && dan.n >= 0) {
      (dan.n ? ["omoi", "shiki", "jibun"] : ["hajime", "imi", "saga", "bure"]).forEach(add);
      if (dan.n) cur.miss.filter(function (m) { return m.n === dan.n; }).forEach(function (m) { btn(x, kata === "miss" && ma === m, "よくある間違え方", m.t, function () { kata = "miss"; ma = m; katas(); focus(); }); });
      (dan.n ? ["ten", "tsugi", "jiyu"] : ["jiyu"]).forEach(add);
    }
    function add(k) { btn(x, kata === k, "", KATA[k].b, function () { kata = k; ma = null; katas(); focus(); }, k === "jiyu" ? "kk-more" : ""); }
    rans();
  }
  function focus() { var i = $("kk-ran").querySelector("input,textarea"); if (i) i.focus(); }
  function rans() {
    var x = $("kk-ran"), old = {}; Array.prototype.forEach.call(x.querySelectorAll("input,textarea"), function (t) { old[t.dataset.l] = t.value; });
    x.textContent = ""; $("kk-fs3").hidden = !kata; if (!kata) return;
    var m = MAE[cur.id] && /^(tsuzuki|bure2)$/.test(kata); $("kk-mae").hidden = !m || !!IMG;
    KATA[kata].r.forEach(function (r, i) {
      var l = el("label", "", r[0] + (kata === "bure2" ? "（" + OUFUKU + "往復のうち" + (ou(log[cur.id] || []) + 1) + "回目）" : "") + (r[3] ? "（写真に写っていれば、書かなくてよい）" : "")), t = el(r[2] ? "textarea" : "input"); t.id = "kk-r" + i; l.htmlFor = t.id; t.placeholder = cur !== FREE && cur.id !== "2026-1" && kata !== "bure2" ? r[1].replace(/^例：/, "ほかの問題の例：") : r[1]; t.maxLength = r[2] > 1 ? r[2] : r[2] ? 500 : 120; if (r[2]) t.rows = r[2] > 1 && r[2] < 300 ? 2 : 5;
      t.autocomplete = "off"; t.oninput = pre; t.dataset.l = kata.slice(0, 1) === "t" ? "" : r[0]; if (cur === FREE && r[3] && old[r[0]]) t.value = old[r[0]]; x.appendChild(l); x.appendChild(t);
    });
    if (KATA[kata].saga) { var g = el("div"); g.id = "kk-sagabox"; SG = []; x.appendChild(g); saga(g); }
    if (cur === FREE) $("kk-fs3t").textContent = kata === "kotobaF" ? "2　自分の思っている意味を書く" : KATA[kata].saga ? "2　選んで、止まった所を見つける" : "2　できない理由を、自分の言葉にする";
    pre();
  }
  function vals() { return KATA[kata].r.map(function (r, i) { return $("kk-r" + i).value.trim(); }); }
  function build(v) {
    var g = KATA[kata].saga ? sagaS() : null;
    return KATA[kata].q.replace("{S}", function () { return (g.ok.length ? "【ここまでは分かる】\n" + g.ok.join("、") + "\n" : "") + "【止まった所】\n" + (g.end || "［上から選ぶ］"); }).replace(/\{(D|M|\d)\}/g, function (a, k) {
      return k === "D" ? (dan.n > 100 ? "(" + dan.s + ")の始め" : "段" + dan.n) + "「" + dan.t + "」" : k === "M" ? ma.t : v[+k] || (IMG && KATA[kata].r[+k][3] ? "（写真）" : "［" + KATA[kata].r[+k][0].replace(/（.*/, "") + "］");
    });
  }
  // 写真：長い辺を1500pxまで縮めて JPEG にする。描き直すので、撮った場所などの記録は消える
  function photo(f) {
    if (!f) return;
    if (!/^image\//.test(f.type) && f.type) { msg("写真か画像を選んでください。", true); return; }
    var u = URL.createObjectURL(f), i = new Image();
    i.onload = function () {
      var k = Math.min(1, 1500 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement("canvas"), g, q = .8, s;
      c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
      g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height);
      do { s = c.toDataURL("image/jpeg", q); q -= .15; } while (s.length > 880000 && q > .2);
      URL.revokeObjectURL(u);
      if (s.length > 880000 || s.indexOf("data:image/jpeg;base64,/9j/") !== 0) { msg("この写真は使えませんでした。文字で書いてください。", true); return; }
      IMG = s.slice(23); $("kk-img").src = s; pics(); msg("");
    };
    i.onerror = function () { URL.revokeObjectURL(u); msg("この写真は開けませんでした。スクリーンショットにするか、文字で書いてください。", true); };
    i.src = u;
  }
  function pics() { $("kk-imgbox").hidden = !IMG; $("kk-file").value = ""; $("kk-filet").textContent = IMG ? "写真を選びなおす" : "写真を付ける"; if (kata) { $("kk-mae").hidden = !!IMG || !(MAE[cur.id] && /^(tsuzuki|bure2)$/.test(kata)); pre(); } }
  function pre() { text($("kk-pre"), build(vals())); if (!busy) $("kk-send").textContent = "この質問を送る（" + heru() + "回分）"; }
  function mondai() {
    if (!$("kk-det").open || $("kk-montext").firstChild) return;
    var id = cur.id;
    fetch("kiku/data/" + id + ".json" + V).then(function (r) { return r.json(); }).then(function (j) {
      if (cur.id !== id) return;
      text($("kk-montext"), j.text.split("## 問題\n")[1].split("\n\n## ")[0].replace(/〔図[^〕]*〕/g, "（図は、解説の PDF にあります。）"));
    }).catch(function () { $("kk-montext").textContent = "読みこめませんでした。解説の PDF を開いてください。"; });
  }
  // 考え直してもらえるのは、上の AI がある答え（x.c）で、この機種のいちばん新しい答えだけ。1つの答えに1回まで
  function canUp(x) { return x.c && !x.used && !x.w && upn > 0 && !busy && ls.get("kiku:last", 0) === x.t && x.t; }
  function again(x) {
    if (busy) return;
    var l = log[cur.id], i = l.indexOf(x), hj = x.b ? l.slice(0, i + 1).map(function (y) { return y.b; }).lastIndexOf(2) : i;
    go(cur, {q: x.q, s: x.s, k: x.k, b: x.b ? 1 : undefined, up: 2, st: x.st === 1 ? 2 : 1}, {id: cur.id, sub: x.s, q: x.q, kind: x.k, up: true, step: x.st === 1 ? 2 : 1, mode: x.b ? "bure" : undefined, last: ou(l.slice(0, i + 1)) === OUFUKU || undefined, rc: x.rc, img: (x.p && MAE[cur.id]) || undefined,
      prev: l.slice(Math.max(hj, 0), i + 1).slice(-5).map(function (y) { return {q: y.q, a: y.a}; })}, function () { x.used = 1; });
  }
  function one(x, i) {
    var d = el("div", "kk-one");
    d.appendChild(el("p", "kk-who", "あなたの質問"));
    var m = el("div", "kk-mine kk-text"); text(m, x.up === 2 ? "（同じ質問を、もう少し深く考え直してもらう）" : x.q); d.appendChild(m);
    d.appendChild(el("p", "kk-who", "AI の答え"));
    var a = el("div", "kk-text"); text(a, x.a); d.appendChild(a);
    var r = el("div", "kk-rate");
    if (x.r) r.appendChild(el("span", "", x.r === "good" ? "「わかった」を送りました。" : "「まだわからない」を送りました。" + (canUp(x) ? "考え直してもらうか、" : "") + "分からない所を、下の空らんに写してください。"));
    else [["good", "わかった"], ["bad", "まだわからない"]].forEach(function (v) {
      var b = el("button", "", v[1]); b.type = "button";
      b.onclick = function () { x.r = v[0]; ls.set("kiku:log", log); post({a: "rate", v: v[0], rc: x.rc, kind: x.k, up: x.up === 2 || undefined, step: x.st}).catch(function () {}); thread(); if (v[0] === "bad" && !$("kk-form").hidden) { dan = {n: -1}; kata = tsuzu(); dans(); focus(); } };
      r.appendChild(b);
    });
    if (canUp(x) && x.r !== "good") { var u = el("button", "kk-up"); u.appendChild(el("span", "", "もう少し深く考え直す")); u.appendChild(el("small", "", x.cc + "回分使います" + "・残り" + upn + "回")); u.type = "button"; u.onclick = function () { again(x); }; r.appendChild(u); }
    // 控え（rc）のある答えは、間違いを知らせられる。考え直した答えがあるときは、新しいほうにだけ出す
    if (x.rc && !x.w && !x.used) { var g = el("button", "", "答えが間違っている"); g.type = "button"; g.onclick = function () { var o = d.querySelector(".kk-hou"); if (o) d.removeChild(o); else { o = hou(x); d.appendChild(o); o.querySelector("textarea").focus(); } }; r.appendChild(g); }
    d.appendChild(r);
    var li = log[cur.id] || [];
    if (i === li.length - 1 && ou(li) >= OUFUKU) d.appendChild(el("p", "note small", OUFUKU + "往復したので、ここで区切ります。次は、ノートで手を動かす番です。止まったら、そこまでの式を書いて、また聞いてください。"));
    if (x.w) d.appendChild(el("p", "note small", "間違いを知らせてくれて、ありがとうございます。" + (x.w > 0 ? x.w + "回分を戻しました。" : "自動で戻せるのは1台につき3回までなので、今回は回数を戻していません。")));
    return d;
  }
  // 間違いを知らせる。ここで送った文だけが、サイトの側に残る
  function hou(x) {
    var f = el("div", "kk-hou"), l = el("label", "", "どこが違うと思いましたか"), t = el("textarea"), e = el("p", "note small"), y = el("button", "primary", "送って、回数を戻す"), n = el("button", "", "やめる");
    t.id = "kk-why"; l.htmlFor = t.id; t.maxLength = 300; t.rows = 2; t.placeholder = "例：3行目の符号が逆。x=1 を入れると合わない"; y.type = n.type = "button"; e.setAttribute("role", "status");
    y.onclick = function () {
      if (t.value.trim().length < 4) { e.className = "note small kk-err"; e.textContent = "どの行か、何が合わないかを、ひとことだけ書いてください。"; t.focus(); return; }
      y.disabled = true; y.textContent = "送っています";
      post({a: "wrong", rc: x.rc, sub: x.s, why: t.value.trim(), q: x.q, ans: x.a}).then(function (z) {
        if (!z.ok) throw new Error("断られた");
        x.w = z.back || -1; ls.set("kiku:log", log); left = z.left; upn = z.up || 0; thread();
        if (left > 0 && z.open) { $("kk-end").hidden = true; $("kk-form").hidden = false; count(); }
      }).catch(function () { y.disabled = false; y.textContent = "送って、回数を戻す"; e.className = "note small kk-err"; e.textContent = "送れませんでした。少し待って、もう一度押してください。"; });
    };
    n.onclick = function () { f.parentNode.removeChild(f); };
    [l, t, el("p", "note small", "この質問と答え、いま書いた文を、星飛ぶに送ります。名前などが入っていないか、確かめてください。写真は送りません。答えを確かめて直すためだけに使い、90日で消します。"), y, n, e].forEach(function (k) { f.appendChild(k); });
    return f;
  }
  function thread() { var t = $("kk-thread"); t.textContent = ""; (log[cur.id] || []).forEach(function (x, i) { t.appendChild(one(x, i)); }); }

  // 質問の文を残してよいか。最初に1回だけ聞き（null＝まだ）、あとは「設定」で変える
  var KEEP = ls.get("kiku:keep", null);
  function keep() {
    $("kk-keepq").hidden = KEEP !== null; $("kk-keepv").textContent = KEEP === null ? "まだ選んでいません" : KEEP ? "残してよい" : "残さない";
    $("kk-keepb").textContent = KEEP === true ? "「残さない」に変える" : "「残してよい」にする";
  }
  function setKeep(v) {
    var was = KEEP; KEEP = v; ls.set("kiku:keep", v); keep(); $("kk-keepm").textContent = "";
    if (was !== true || v) return;
    var l = []; Object.keys(log).forEach(function (k) { log[k].forEach(function (x) { if (x.rc) l.push(x.rc); }); });
    if (!l.length) return;
    post({a: "kesu", rcs: l.slice(-80)}).then(function (z) { if (!z.ok) throw new Error("断られた"); $("kk-keepm").textContent = "これまでの質問の記録も消しました。"; })
      .catch(function () { $("kk-keepm").textContent = "これからの質問は残しません。これまでの記録は、つながらなくて消せませんでした。もう一度「残してよい」にしてから変え直すと、消し直せます。"; });
  }
  function msg(s, err) { $("kk-left").textContent = s; $("kk-left").className = "note small" + (err ? " kk-err" : ""); }
  function count(rest) {
    if (left == null) return;
    msg("あと " + left + "回分です。" + (rest != null ? "（全員分の残り：約" + rest + "%）" : ""));
    if (left <= 0) close("used");
  }
  // 聞けなくなったときの画面。続きがほしいかを1回だけ聞く
  function close(why) {
    var e = $("kk-end"), h = {used: "この機種で聞ける " + $("kk-per").textContent + "回を使いきりました。", end: "用意した分は、全部なくなりました。", today: "今日の分はなくなりました。あしたの0時に、また聞けるようになります。", off: "いま準備をしています。もう少し待ってください。"}[why];
    $("kk-form").hidden = true; e.hidden = false; e.textContent = "";
    e.appendChild(el("p", "kk-title", h));
    if (why !== "used" && why !== "end") return;
    if (!ls.get("kiku:used", false)) return;
    if (ls.get("kiku:vote", "")) { e.appendChild(el("p", "note", "答えてくれて、ありがとうございます。")); return; }
    e.appendChild(el("p", "note", "有料の続きがあったら、どれを使いますか？"));
    var b = el("div", "kk-vote");
    [["mini", "100円の券（15回分）"], ["use", "500円の券（100回分）"], ["big", "2,000円の券（415回分）"], ["no", "使わない"]].forEach(function (v) {
      var t = el("button", "", v[1]); t.type = "button";
      t.onclick = function () { ls.set("kiku:vote", v[0]); post({a: "vote", v: v[0]}).catch(function () {}); close(why); };
      b.appendChild(t);
    });
    e.appendChild(b); e.appendChild(el("p", "note small", "押しても、申し込みにはなりません。始めるかどうかと値段は、まだ決めていません。決めるために、数だけを数えます。"));
  }
  function send(ev) {
    ev.preventDefault();
    if (busy || !kata) return;
    var c = cur, s = dan.s || "", v = vals(), aki = v.findIndex(function (x, i) { var w = KATA[kata].r[i]; return (x.length < (w[4] || 2) || /^(特に)?(なし|無し|ない|分かりません|わかりません|分からない|わからない|分からん|わからん|全部|ぜんぶ|すべて)[。．.！!]*$/.test(x)) && !(IMG && w[3]); }), bu = !!KATA[kata].bure, img = IMG || (/^(tsuzuki|bure2)$/.test(kata) && MAE[c.id]) || "";
    if (aki >= 0) {
      var na = KATA[kata].r[aki][0].replace(/（.*/, "");
      msg("「" + na + "」を" + (KATA[kata].r[aki][3] ? "書くか、写真を付けてください。" : "、もう少し書いてください。うまく言えなくて大丈夫です。どこまでは分かって、何が決まらないのかを書くと、そこから答えられます。それも言えないときは、上の「何が分からないのかも、分からない」を選んでください。" + (/^例：/.test(KATA[kata].r[aki][1]) ? "（" + KATA[kata].r[aki][1] + "）" : "")).replace(/^、/, ""), true);
      $("kk-r" + aki).focus(); return;
    }
    if (KATA[kata].saga && sagaS().end.length < 2) {
      var gl = SG[SG.length - 1]; msg(gl && gl.n < 0 ? "「そのほか」に、いまの様子を書いてください。思ったままで大丈夫です。" : "上から順に、当てはまる物を選んでください。止まっている所が見つかったら送れます。", true);
      var gt = $("kk-saga"); if (gt) gt.focus(); return;
    }
    var q = build(v) + (IMG ? "\n（写真1枚）" : "");
    if (!$("kk-age").checked) { msg("「18歳以上です。または、保護者の了解をもらっています。」に印を付けてください。", true); $("kk-age").focus(); return; }
    if (KEEP === null) { msg("「質問の文を残してもよいですか？」の、どちらかを選んでください。", true); $("kk-keepq").querySelector("button").focus(); return; }
    ls.set("kiku:age", true);
    var old = log[c.id] || [], hj = bu ? old.map(function (y) { return y.b; }).lastIndexOf(2) : -1, prev = old.slice(Math.max(hj, 0)).slice(bu ? -5 : -1).map(function (y) { return {q: y.q, a: y.a}; });
    if (kata === "bure" || (c === FREE && !/^(tsuzuki|bure2)$/.test(kata))) prev = [];   // 新しく始めるときは、前の話を持ちこまない
    var k0 = kata;
    go(c, {q: q, s: s, k: kata, b: !bu ? undefined : kata === "bure2" ? 1 : 2, p: img ? 1 : undefined}, {id: c.id, sub: s, q: q, prev: prev, img: img || undefined, mode: bu ? "bure" : undefined, last: (kata === "bure2" && ou(old) === OUFUKU - 1) || undefined, kind: kata, keep: KEEP === true},
      function () { if (img) MAE[c.id] = img; else delete MAE[c.id]; IMG = ""; }, function () { if (cur.id === c.id && kata === k0) $("kk-fs3").hidden = false; });
    $("kk-fs3").hidden = true;
  }
  // 送って、答えを少しずつ出す。x＝残す記録、b＝送る中身、done＝うまくいったとき、fail＝だめだったとき（書いた空らんを戻す）
  function go(c, x, b, done, fail) {
    var bu = !!x.b; x.a = ""; b.a = "ask"; b.dev = dev; b.age = true;
    busy = true; $("kk-send").disabled = true; $("kk-send").textContent = "答えを待っています";
    // 送ったら、すぐ質問を上に出す。答えはその下に少しずつ出る
    var d = el("div", "kk-one"), mq = el("div", "kk-mine kk-text"), box = el("div", "kk-text"), last = 0;
    d.appendChild(el("p", "kk-who", "あなたの質問")); text(mq, x.up === 2 ? "（同じ質問を、もう少し深く考え直してもらう）" : x.q); d.appendChild(mq); d.appendChild(el("p", "kk-who", "AI の答え"));
    box.appendChild(el("p", "kk-wait", "考えています。10〜30秒ほどかかります。")); d.appendChild(box);
    Array.prototype.forEach.call(document.querySelectorAll(".kk-up"), function (y) { y.hidden = true; });
    $("kk-thread").appendChild(d); msg("");
    if (d.scrollIntoView) d.scrollIntoView({block: "start", behavior: "smooth"});
    function draw() {
      last = Date.now();
      // 書きかけの数式と太字は、終わりの印がそろうまで出さない
      var t = x.a, open = "", at = 0;
      t.replace(/\$\$|\$|\*\*/g, function (m, i) { if (!open) { open = m; at = i; } else if (open === m || (open === "$" && m === "$$")) open = ""; return m; });
      if (open) t = t.slice(0, at);
      if (t.trim()) text(box, t);
    }
    var fin = null;
    fetch(API, {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(b)}).then(function (r) {
      var rd = r.body.getReader(), dec = new TextDecoder(), buf = "";
      return (function next() {
        return rd.read().then(function (z) {
          if (!z.done) buf += dec.decode(z.value, {stream: true});
          var l = buf.split("\n"); buf = z.done ? "" : l.pop();
          l.forEach(function (y) {
            if (!y.trim()) return;
            var o = JSON.parse(y);
            if (o.t) x.a += o.t;
            else if (o.w && !x.a) box.firstChild.textContent = o.w + "。このまま待っていてください。";
            else if (o.end) fin = o.end;
            else if (o.ok === false) fin = o;
          });
          if (x.a && Date.now() - last > 250) draw();
          return z.done ? null : next();
        });
      })();
    }).then(function () {
      if (!fin) throw new Error("切れた");
      if (fin.left != null) { left = fin.left; upn = fin.up || 0; }
      if (fin.ok) {
        ls.set("kiku:used", true);
        busy = false; x.c = fin.can ? 1 : undefined; x.cc = fin.cost || undefined; x.rc = fin.rc; x.t = Date.now(); ls.set("kiku:last", x.t);
        (log[c.id] = log[c.id] || []).push(x); if (done) done(); ls.set("kiku:log", log);
        if (cur.id === c.id) { var tz = bu && tsuzu() === "bure2"; dan = tz ? {n: -1} : null; kata = tz ? "bure2" : ""; ma = null; $("kk-ran").textContent = ""; thread(); dans(); }
        pics(); count(fin.rest); return;
      }
      back();
      if (/^(used|end|today|off)$/.test(fin.error)) { close(fin.error); return; }
      msg(fin.error === "net" ? "同じ回線からの質問が、今日の分に届きました。あしたの0時に、また聞けるようになります。学校などの Wi-Fi なら、スマホの回線に替えると聞けることがあります。" : fin.error === "noup" ? "この質問は、もう考え直せません。分からない所を写して、続きを聞いてください。" : fin.error === "img" ? "写真を読めませんでした。撮り直すか、文字で書いてください。回数は減っていません。" : fin.error === "no" ? "この質問には答えられませんでした。書き方を変えて、もう一度聞いてください。回数は減っていません。" : "いま混み合っています。10秒ほど待って、もう一度押してください。回数は減っていません。", true);
    }).catch(function () { back(); msg("とちゅうで切れました。つながりを確かめて、もう一度押してください。", true); })
      .then(function () { busy = false; $("kk-send").disabled = false; $("kk-send").textContent = "この質問を送る（" + heru() + "回分）"; });
    // うまくいかなかったら、書いた空らんをそのまま戻す
    function back() { busy = false; if (d.parentNode) d.parentNode.removeChild(d); if (fail) fail(); if (cur.id === c.id) thread(); }
  }

  fetch("kiku/data/index.json" + V).then(function (r) { return r.json(); }).then(function (j) {
    IDX = j;
    var m = /^#(20\d\d)-([1-6])$/.exec(location.hash) || [0, location.hash === "#free" ? "free" : j[0].y, j[0].q], ys = [];
    j.forEach(function (x) { if (ys.indexOf(x.y) < 0) ys.push(x.y); });
    fill($("kk-y"), ys.map(function (y) { return [y, "東大数学 " + y + "年"]; }).concat([["free", "自分の問題（ほかの数学）"]]), m[1]);
    fill($("kk-q"), [1, 2, 3, 4, 5, 6].map(function (n) { return [n, "第" + n + "問"]; }), m[2]);
    $("kk-y").onchange = $("kk-q").onchange = show; $("kk-det").ontoggle = mondai;
    $("kk-age").checked = ls.get("kiku:age", false); keep();
    Array.prototype.forEach.call($("kk-keepq").querySelectorAll("button"), function (y) { y.onclick = function () { setKeep(y.dataset.v === "1"); msg(""); $("kk-send").focus(); }; });
    $("kk-keepb").onclick = function () { setKeep(KEEP !== true); };
    $("kk-form").onsubmit = send;
    $("kk-file").onchange = function () { photo(this.files[0]); };
    $("kk-imgx").onclick = function () { IMG = ""; pics(); };
    document.addEventListener("paste", function (e) {
      var f = Array.prototype.filter.call((e.clipboardData && e.clipboardData.files) || [], function (y) { return /^image\//.test(y.type); })[0];
      if (f && kata && !busy && !$("kk-form").hidden) { e.preventDefault(); photo(f); }
    });
    $("kk-clear").onclick = function () { if (confirm("この機種に残っている質問と答えを、全部消しますか？")) { log = {}; ls.set("kiku:log", log); thread(); dans(); } };
    show();
    if (!API) { close("off"); return; }
    post({a: "left"}).then(function (s) {
      if (!s.ok) return;
      $("kk-per").textContent = s.per; left = s.left; upn = s.up || 0; thread();
      if (!s.open) close(s.why); else count(s.rest);
    }).catch(function () { msg("いまの残りを読みこめませんでした。質問は送れます。"); });
  }).catch(function () { $("kk-title").textContent = "読みこめませんでした。ページを開き直してください。"; });
})();
