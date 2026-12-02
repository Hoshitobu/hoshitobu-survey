// ナビの動き（全ページで読まれる）：ヘッダーの「検索・地図」ボタンで、検索の欄と木の形の地図が1つの箱で開く。
// 子の行（ヘッダーのすぐ下）とフッターの地図は、生成した HTML にあればそれを使い、無いページ（手で書いたページ・別の生成元のページ）にはここで足す。
// ナビの定義は site-nav.js（_横断/サイト_入口ページ/site_header.py が書き出す window.SITE_NAV）。検索の索引は search-index.json（build_pages.py が作る。箱を初めて開いたときに読む）。
(function () {
  var me = document.currentScript;
  var src = me ? me.src : "";
  var base = src.replace(/sitemap-nav\.js(\?.*)?$/, "");
  var ver = (src.match(/\?(v=[^&#]*)/) || [, ""])[1];
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]; }); }

  // ホーム画面に置ける形（PWA。2026-12-02 本人「PWAだな」）：全ページに manifest と iPhone 用の印を足し、sw.js（電波がなくても開ける）を登録する。
  // 手で書いたページにも、生成したページにも、ここ1か所で入る。案内は app.html
  (function mountPwa() {
    var h = document.head;
    if (!h || !base) return;
    function add(tag, attrs) { var e = document.createElement(tag); for (var k in attrs) e.setAttribute(k, attrs[k]); h.appendChild(e); }
    if (!$('link[rel="manifest"]')) add("link", {rel: "manifest", href: base + "manifest.webmanifest"});
    if (!$('meta[name="apple-mobile-web-app-capable"]')) {
      add("meta", {name: "apple-mobile-web-app-capable", content: "yes"});
      add("meta", {name: "mobile-web-app-capable", content: "yes"});
      add("meta", {name: "apple-mobile-web-app-title", content: "星飛ぶ"});
      add("meta", {name: "apple-mobile-web-app-status-bar-style", content: "default"});
    }
    if ("serviceWorker" in navigator && /^https:|^http:\/\/(localhost|127\.0\.0\.1)/.test(base)) {
      window.addEventListener("load", function () { navigator.serviceWorker.register(base + "sw.js", {scope: base}).catch(function () {}); });
    }
  })();

  // 勉強時間のタイマー（右下の札。中身は study-timer.js）
  (function mountStudy() {
    if (!base || window.HSStudy || $('script[src*="study-timer.js"]')) return;
    var s = document.createElement("script"); s.src = base + "study-timer.js" + (ver ? "?" + ver : ""); s.defer = true;
    document.head.appendChild(s);
  })();

  // いまいる所：[親の鍵, 子の鍵]
  function where() {
    var bp = base.replace(/^[a-z]+:\/\/[^/]*/i, "");
    var rel = decodeURIComponent(location.pathname);
    rel = rel.indexOf(bp) === 0 ? rel.slice(bp.length) : rel.replace(/^\//, "");
    if (rel === "" || /\/$/.test(rel) && !/^(muki|seiri|kyotsu|ruidai|enshu)\/$/.test(rel)) rel = rel + "index.html";
    if (/^(muki|seiri|kyotsu|ruidai|enshu|hayaoshi)\/$/.test(rel)) rel += "index.html";
    if (rel === "index.html") return ["top", null];
    if (rel === "kakomon.html") return /[?&]view=quick/.test(location.search) ? ["score", "quick"] : ["solve", "kakomon"];
    if (rel === "enshu/index.html") return ["solve", "kakomon"];
    if (/^ruidai\//.test(rel)) return ["solve", "ruidai"];
    if (rel === "results.html") return ["score", "results"];
    if (/^kyotsu\//.test(rel)) return ["score", "kyotsu"];
    if (rel === "videos.html") return ["videos", null];
    if (/^muki\//.test(rel)) return ["seiri", "muki"];
    if (rel === "seiri/zukei.html" || /^seiri\/(hansha|kusari)/.test(rel)) return ["seiri", "zukei"];
    if (/^seiri\/keiryo/.test(rel)) return ["seiri", "keiryo"];
    if (/^hayaoshi\/muki/.test(rel)) return ["seiri", "muki"];
    if (/^hayaoshi\/zukei/.test(rel)) return ["seiri", "zukei"];
    if (/^hayaoshi\/keiryo/.test(rel)) return ["seiri", "keiryo"];
    if (/^hayaoshi\//.test(rel)) return ["seiri", "today"];
    if (/^seiri\//.test(rel)) return ["seiri", null];
    return [null, null];
  }

  var N = null, W = where();

  function subHtml() {
    for (var i = 0; i < N.nav.length; i++) {
      var p = N.nav[i];
      if (p[0] !== W[0] || !p[3].length) continue;
      return '<nav class="sub" aria-label="「' + p[1] + '」の中"><div class="sub-in">' + p[3].map(function (k) {
        return k[1] ? '<a href="' + base + k[1] + '"' + (k[3] === W[1] ? ' aria-current="page"' : "") + ">" + k[0] + "</a>"
                    : '<span class="soon">' + k[0] + "<small>Coming soon</small></span>";
      }).join("") + "</div></nav>";
    }
    return "";
  }
  function treeHtml() {
    var here = W[1] || W[0], T = N.tiers, B = N.boxes;
    function cur(k) { return k === here ? ' aria-current="page"' : ""; }
    function soon(n) { return '<li><span class="soon">' + n + "<small>Coming soon</small></span></li>"; }
    var lis = ['<li><a class="t-p" href="' + base + 'index.html"' + cur("top") + '>トップ</a><ul><li><a href="' + base + 'index.html#pick">年度と科目を選ぶ</a></li></ul></li>'];
    N.nav.forEach(function (p) {
      var rows = p[3].map(function (k) {
        var extra = "";
        if (k[3] === "kyotsu") extra = "<ul><li><span>各年度・科目のページ</span></li></ul>";
        if (B && B[k[3]]) {        // 知識の整理の分野：練習の箱（早押し・類題演習・流れをつかむ・辞書のうち、中身のあるもの）
          extra = "<ul>" + B[k[3]].map(function (b) { return '<li><a href="' + base + b[2] + '">' + b[0] + "<small>" + b[1] + "</small></a></li>"; }).join("") + "</ul>";
        } else if (T && T[k[3]]) {  // 古い形（site-nav.js が古いまま残っているとき）
          var t = T[k[3]];
          extra = "<ul>" + (t[1] ? '<li><a href="' + base + t[1] + '">' + t[0] + "</a></li>" : soon(t[0])) + (t[3] ? '<li><a href="' + base + t[3] + '">' + t[2] + "</a></li>" : soon(t[2])) + "</ul>";
        }
        return k[1] ? '<li><a href="' + base + k[1] + '"' + cur(k[3]) + ">" + k[0] + "</a>" + extra + "</li>" : soon(k[0]);
      });
      if (p[0] === "videos") rows.push('<li><a href="' + N.yt + '" target="_blank" rel="noopener">YouTube ↗</a></li>');
      lis.push('<li><a class="t-p" href="' + base + p[2] + '"' + cur(p[0]) + ">" + p[1] + "</a>" + (rows.length ? "<ul>" + rows.join("") + "</ul>" : "") + "</li>");
    });
    lis.push('<li class="t-ext"><span class="t-p">外のサイト</span><ul><li><a href="' + N.dnc + '" target="_blank" rel="noopener">大学入試センター（問題・正解PDF）↗</a></li><li><a href="' + N.yt + '" target="_blank" rel="noopener">YouTube「星飛ぶ」↗</a></li></ul></li>');
    return '<ul class="tree">' + lis.join("") + "</ul>";
  }
  var I_FIND = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12.8 12.8L17 17" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  var I_MAP = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 5l5-2 6 2 5-2v12l-5 2-6-2-5 2z M7 3v12 M13 5v12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';

  // ---------- 検索 ----------
  var INDEX = null, loading = false;
  function loadIndex(done) {
    if (INDEX) return done();
    if (loading) return;
    loading = true;
    fetch(base + "search-index.json" + (ver ? "?" + ver : "")).then(function (r) { return r.json(); }).then(function (j) { INDEX = j; loading = false; done(); })
      .catch(function () { INDEX = []; loading = false; done(); });
  }
  function crumb(u) {
    // 練習の箱の名前（早押し｜類題演習｜流れをつかむ｜辞書、2026-11-25）にそろえる
    if (/^muki\/card/.test(u)) return "知識の整理 › 無機化学 › 粒で見る";
    if (/^muki\//.test(u)) return "知識の整理 › 無機化学 › 辞書";
    if (/^seiri\/zukei/.test(u)) return "知識の整理 › 図形の性質 › 辞書";
    if (/^seiri\/hansha/.test(u)) return "知識の整理 › 図形の性質 › 早押し";
    if (/^seiri\/kusari/.test(u)) return "知識の整理 › 図形の性質 › 誘導をたどる";
    if (/^seiri\/keiryo/.test(u)) return "知識の整理 › 図形と計量 › 早押し";
    if (/^hayaoshi\/muki/.test(u)) return "知識の整理 › 無機化学 › 早押し";
    if (/^hayaoshi\/zukei/.test(u)) return "知識の整理 › 図形の性質 › 早押し";
    if (/^hayaoshi\/keiryo/.test(u)) return "知識の整理 › 図形と計量 › 早押し";
    if (/^hayaoshi\//.test(u)) return "知識の整理 › 早押し";
    if (/^ruidai\//.test(u)) return "解く › 類題演習";
    if (/^seiri\//.test(u)) return "知識の整理";
    if (/^kyotsu\//.test(u)) return "点数と集計 › 平均点・正答率";
    if (/^kakomon/.test(u)) return "解く › 過去問演習";
    if (/^results/.test(u)) return "点数と集計 › サイトの集計";
    if (/^videos/.test(u)) return "解説動画";
    return "トップ";
  }
  function hl(s, words) { s = esc(s); words.forEach(function (w) { s = s.split(esc(w)).join("<mark>" + esc(w) + "</mark>"); }); return s; }
  function norm(s) { return s.toLowerCase().replace(/[Ⅰ]/g, "i").replace(/[Ⅱ]/g, "ii").replace(/\s+/g, " "); }

  function mountFind() {
    var fd = $("#fd");
    if (!fd) {
      fd = document.createElement("div"); fd.className = "fd"; fd.id = "fd"; fd.hidden = true;
      fd.innerHTML = '<label class="fd-q">' + I_FIND + '<input type="search" placeholder="ことば・年度・科目で探す" aria-label="サイト内を検索" autocomplete="off"></label>' +
        '<p class="fd-try">たとえば <button type="button">希硝酸</button><button type="button">錯イオン</button><button type="button">2025 化学</button><button type="button">正弦定理</button></p>' +
        '<div class="fd-res" aria-live="polite"></div><div class="fd-map"><p class="fd-h">サイトの地図</p>' + treeHtml() + "</div>";
      document.body.appendChild(fd);
    }
    var hd = $("body > header"), q = $("input", fd), res = $(".fd-res", fd), map = $(".fd-map", fd), tryBox = $(".fd-try", fd), opener = null;
    var btns = $$(".hd-find");
    if (!btns.length && hd) {   // 古い形のヘッダー：ボタンを足す
      var nv = $("nav", hd), b = document.createElement("button");
      b.type = "button"; b.className = "hd-find"; b.dataset.focus = "1"; b.setAttribute("aria-expanded", "false"); b.setAttribute("aria-controls", "fd");
      b.innerHTML = I_FIND + "<span>検索・地図</span>"; if (nv) nv.appendChild(b); btns = [b];
    }
    function place() {
      var r = hd.getBoundingClientRect();
      fd.style.top = (Math.max(0, r.bottom) + 8) + "px";
      fd.style.maxHeight = "calc(100vh - " + (Math.max(0, r.bottom) + 16) + "px)";
    }
    function openFd(btn, focus) {
      opener = btn; place(); fd.hidden = false;
      btns.forEach(function (x) { x.setAttribute("aria-expanded", String(x === btn)); });
      if (focus) q.focus();
      loadIndex(function () { if (q.value.trim()) search(); });
    }
    function closeFd() { if (fd.hidden) return; fd.hidden = true; btns.forEach(function (x) { x.setAttribute("aria-expanded", "false"); }); }
    btns.forEach(function (b) {
      b.addEventListener("click", function (ev) { ev.stopPropagation(); if (!fd.hidden && opener === b) closeFd(); else openFd(b, b.dataset.focus === "1"); });
    });
    document.addEventListener("click", function (ev) { if (!fd.hidden && !fd.contains(ev.target)) closeFd(); });
    document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && !fd.hidden) { closeFd(); if (opener) opener.focus(); } });
    addEventListener("resize", function () { if (!fd.hidden) place(); });
    addEventListener("scroll", function () { if (!fd.hidden) place(); }, {passive: true});

    function search() {
      var raw = q.value.trim();
      if (!raw) { res.innerHTML = ""; map.hidden = false; tryBox.hidden = false; return; }
      if (!INDEX) { loadIndex(search); return; }
      var words = raw.split(/[\s　]+/).filter(Boolean), nw = words.map(norm), out = [];
      INDEX.forEach(function (p) {
        var t = norm(p.t), hs = p.h || [], body = norm(p.k || ""), score = 0, hit = null;
        for (var i = 0; i < nw.length; i++) {
          var w = nw[i], ok = false;
          if (t.indexOf(w) >= 0) { score += 10; ok = true; }
          for (var j = 0; j < hs.length; j++) if (norm(hs[j]).indexOf(w) >= 0) { score += 4; ok = true; if (!hit) hit = hs[j]; break; }
          if (body.indexOf(w) >= 0) { score += 2; ok = true; }
          if (!ok) return;
        }
        out.push({p: p, s: score, hit: hit});
      });
      out.sort(function (a, b) { return b.s - a.s; });
      var n = out.length; out = out.slice(0, 8);
      res.innerHTML = '<p class="fd-n">' + (n ? "「" + esc(raw) + "」 " + n + " ページ" + (n > 8 ? "（上から 8 つ）" : "") : "「" + esc(raw) + "」は見つかりませんでした。") + "</p>" +
        out.map(function (o) {
          return '<a href="' + base + o.p.u + '"><span class="r-c">' + crumb(o.p.u) + '</span><span class="r-t">' + hl(o.p.t, words) + "</span>" +
            (o.hit ? '<span class="r-h">' + hl(o.hit, words) + "</span>" : '<span class="r-h">本文に「' + esc(words[0]) + "」</span>") + "</a>";
        }).join("");
      map.hidden = true; tryBox.hidden = true;
    }
    q.addEventListener("input", search);
    $$("button", tryBox).forEach(function (b) { b.addEventListener("click", function () { q.value = b.textContent; search(); q.focus(); }); });
  }

  function mount() {
    var hd = $("body > header");
    if (!hd) return;
    // 点数を入れる画面（kakomon.html?view=quick）では、ナビの現在地を「点数と集計」にする
    if (W[0] === "score" && W[1] === "quick") {
      $$(".hd-item > a[aria-current]", hd).forEach(function (a) { a.removeAttribute("aria-current"); });
      var li = $$(".hd-item > a", hd).filter(function (a) { return /view=quick/.test(a.getAttribute("href") || ""); })[0];
      if (li) li.setAttribute("aria-current", "true");
    }
    var s = $("nav.sub");
    if (!s && W[0]) { var h = subHtml(); if (h) hd.insertAdjacentHTML("afterend", h); }
    if (s && W[0] === "score" && W[1] === "quick") {   // 生成した子の行の下線も合わせる
      $$("a", s).forEach(function (a) { if (/view=quick/.test(a.getAttribute("href") || "")) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    }
    if (!$("footer.ft")) {
      var f = document.createElement("footer"); f.className = "ft";
      f.innerHTML = '<div class="ft-in"><p class="ft-h">' + I_MAP + "サイトの地図</p>" + treeHtml() +
        '<p class="ft-src">' + esc(N.src) + '（<a href="https://www.dnc.ac.jp/" rel="noopener">大学入試センター</a>）。名前やメールアドレスは聞きません。<a href="' + base + 'kakomon.html?view=quick">送る内容について</a></p></div>';
      document.body.appendChild(f);
    }
    mountMinna();
    mountHikitsugi();
    mountOfuse();
    mountFind();
  }

  // 「みんなで解こう」の告知：全ページの一番上（ヘッダーの上）。from〜until の回だけ出す（前の回が終わると、次の回に自動で切りかわる）。
  // 解いている最中（html.kk-running）は style.css で隠す。回が増えたら MINNAS に足す。img が無い回は文字だけ、url が無い回はチャンネルへ。
  var MINNAS = [
    { from: "2026-11-25T00:00:00+09:00", until: "2026-11-29T21:30:00+09:00", title: "今週末、過去問をみんなで解こう！",
      items: [
        { tag: "二次試験", when: "11/28（土）8:45〜", what: "東大・京大・科学大", url: "https://youtu.be/VuhEJvX7pUI", img: "img/minna-1128.webp" },
        { tag: "共通テスト", when: "11/29（日）8:15〜", what: "2026 本試（2日目の科目は 15:10〜）", url: "https://youtu.be/Gcr4PpO0fs4", img: "img/minna-1129.webp" }
      ] },
    // 12/6 のプレミアの URL とサムネイルができたら、url と img を入れる（それまではチャンネルへ・文字だけ）
    { from: "2026-11-29T21:30:00+09:00", until: "2026-12-06T21:30:00+09:00", title: "次の日曜、過去問をみんなで解こう！",
      items: [
        { tag: "共通テスト", when: "12/6（日）8:15〜", what: "2025 本試（2日目の科目は 15:10〜）", url: "", img: "" }
      ] }
  ];
  var MINNA_CH = "https://www.youtube.com/channel/UCr70QjMPBkxJ1PT0CQhJvQA";
  function mountMinna() {
    var now = Date.now(), MINNA = MINNAS.filter(function (m) { return now >= Date.parse(m.from) && now < Date.parse(m.until); })[0];
    if ($(".minna") || !MINNA) return;
    var d = document.createElement("aside"); d.className = "minna"; d.setAttribute("aria-label", "みんなで解こう");
    d.innerHTML = '<div class="minna-in"><p class="minna-h">' + esc(MINNA.title) + '</p><ul class="minna-list">' +
      MINNA.items.map(function (it) {
        return '<li><a class="minna-card" href="' + esc(it.url || MINNA_CH) + '" target="_blank" rel="noopener">' +
          (it.img ? '<img src="' + base + esc(it.img) + '" alt="" width="160" height="90" loading="lazy">' : "") +
          '<span class="minna-t"><b>' + esc(it.tag) + '</b><span>' + esc(it.when) + '</span><span class="minna-w">' + esc(it.what) + '</span></span></a></li>';
      }).join("") + "</ul></div>";
    document.body.insertBefore(d, document.body.firstChild);
  }

  // 小さな動き（style.css の .hs-*）：トースト通知と入力欄のシェイク。点数のマス目・演習アプリが使う
  var toastEl = null, toastT = 0;
  window.hsFx = {
    // heart：点数を送れたときの「いいね」（ハートが弾む）。本人「点数を送ったら、いいねを出すのは良いと思う」
    toast: function (msg, warn, heart) {
      if (!toastEl) { toastEl = document.createElement("div"); toastEl.className = "hs-toast"; toastEl.setAttribute("role", "status"); toastEl.setAttribute("aria-live", "polite"); document.body.appendChild(toastEl); }
      toastEl.textContent = msg; toastEl.classList.toggle("is-warn", !!warn);
      if (heart) { var hs = document.createElement("span"); hs.className = "hs-heart"; hs.setAttribute("aria-hidden", "true"); hs.textContent = "♥"; toastEl.insertBefore(hs, toastEl.firstChild); }
      requestAnimationFrame(function () { toastEl.classList.add("is-on"); });
      clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove("is-on"); }, 2600);
    },
    shake: function (el) { replay(el, "hs-shake"); },
    pop: function (el, cls) { replay(el, cls || "hs-pop"); }
  };
  function replay(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(function () { el.classList.remove(cls); }, 400); }

  // 応援（OFUSE）の欄：全ページのフッター（地図）の下に、小さく。外のスクリプト（OFUSE の widget.js）は読まず、ふつうのリンクにする。
  // 文は本人の言葉（言いかえない）。時間を計って解いている最中（html.kk-running）は style.css で隠す
  // 記録の引き継ぎ（hikitsugi.html）への入口：全ページのフッター（地図）の出典の行の下に1行
  function mountHikitsugi() {
    var f = $("footer.ft .ft-in");
    if (!f || $(".ft-hk", f)) return;
    var p = document.createElement("p"); p.className = "ft-src ft-hk";
    p.innerHTML = '<a href="' + base + 'yotei.html">共通テストまでの予定</a>　<a href="' + base + 'jikosaiten.html">自己採点</a>　<a href="' + base + 'kaijo.html">みんなで解こう（会場）</a>　<a href="' + base + 'shindan.html">つまずき診断</a>　<a href="' + base + 'kiroku.html">勉強時間の記録</a>　記録は、使っている機種のブラウザに保存しています。<a href="' + base + 'hikitsugi.html">別の機種（スマホ・パソコン）へ記録を引き継ぐ</a>　<a href="' + base + 'app.html">ホーム画面に置いてアプリのように使う</a>';
    f.appendChild(p);
  }

  function mountOfuse() {
    var f = $("footer.ft");
    if (!f || $(".ft-ofuse", f)) return;
    var d = document.createElement("div"); d.className = "ft-ofuse";
    d.innerHTML = '<div class="ft-in"><p>このサイトには広告がないため、サイトからの収益はありません。YouTube の動画からは収益がありますが、過去問解説の動画は、集中を切らさないよう、大問の区切りにだけ広告を入れています。そのため、収益は多くありません。</p>' +
      "<p>このサイトを続けていくためにも、ぜひ応援をお願いします。</p>" +
      '<p><a class="ft-ofuse-go" href="https://ofuse.me/hoshitobu" target="_blank" rel="noopener">OFUSEで応援する ↗</a></p></div>';
    f.appendChild(d);
  }

  // YouTube の動画はサイトの中の窓で再生する（本人 2026-12-01「YouTube に遷移しないように」）。
  // 動画へのリンク（watch?v=・youtu.be・shorts・live）の押下をページ全体で受けて、埋め込みの窓を開く。&t= の時刻から始める。
  // Ctrl/⌘/Shift・中ボタンの押下と、チャンネルへのリンクは今までどおり YouTube へ。窓の中の「YouTubeで開く」も YouTube へ。
  // 埋め込みは youtube-nocookie.com（プライバシー強化モード。広告は非パーソナライズになる。再生前に何も残さないとは言い切れない）。
  // 埋め込みで見ても再生回数に数えられ、広告の収益は動画の持ち主に入る（本人 2026-12-01、ふつうの youtube.com には切りかえない）。
  var YT_CSS = ".yt-dlg{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(8,10,20,.78)}"
    + ".yt-dlg[hidden]{display:none}"
    + ".yt-box{width:min(960px,100%);display:flex;flex-direction:column;gap:8px}"
    + ".yt-box.is-short{width:min(380px,100%)}"
    + ".yt-frame{position:relative;width:100%;aspect-ratio:16/9;background:#000;border-radius:8px;overflow:hidden}"
    + ".yt-box.is-short .yt-frame{aspect-ratio:9/16;max-height:80vh}"
    + ".yt-frame iframe{position:absolute;inset:0;width:100%;height:100%;border:0}"
    + ".yt-bar{display:flex;justify-content:space-between;align-items:center;gap:12px}"
    + ".yt-bar a{color:#dfe3f0;font-size:14px}"
    + ".yt-x{font:inherit;font-size:15px;width:auto;margin:0;padding:6px 14px;border:1px solid rgba(255,255,255,.5);border-radius:999px;background:transparent;color:#fff;cursor:pointer}"
    + ".yt-x:hover{background:rgba(255,255,255,.12)}"
    + "html.yt-open{overflow:hidden}";
  function ytParse(href) {
    var u; try { u = new URL(href, location.href); } catch (e) { return null; }
    var h = u.hostname.replace(/^(www\.|m\.)/, ""), id = null, short = false;
    if (h === "youtu.be") id = u.pathname.slice(1).split("/")[0];
    else if (h === "youtube.com" || h === "youtube-nocookie.com") {
      if (u.pathname === "/watch") id = u.searchParams.get("v");
      else { var m = u.pathname.match(/^\/(shorts|live|embed)\/([A-Za-z0-9_-]{11})/); if (m) { id = m[2]; short = m[1] === "shorts"; } }
    }
    if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
    var t = u.searchParams.get("t") || u.searchParams.get("start") || "", s = 0;
    if (/^\d+s?$/.test(t)) s = parseInt(t, 10);
    else { var mm = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/); if (mm) s = (+mm[1] || 0) * 3600 + (+mm[2] || 0) * 60 + (+mm[3] || 0); }
    return {id: id, start: s, short: short, url: u.href};
  }
  var ytDlg = null, ytBack = null;
  function ytClose() {
    if (!ytDlg || ytDlg.hidden) return;
    ytDlg.hidden = true; $(".yt-frame", ytDlg).innerHTML = "";   // 窓を閉じたら止める（iframe を外す）
    document.documentElement.classList.remove("yt-open");
    if (ytBack && ytBack.focus) ytBack.focus();
  }
  function ytOpen(v, from) {
    if (!ytDlg) {
      var st = document.createElement("style"); st.textContent = YT_CSS; document.head.appendChild(st);
      ytDlg = document.createElement("div"); ytDlg.className = "yt-dlg"; ytDlg.hidden = true;
      ytDlg.setAttribute("role", "dialog"); ytDlg.setAttribute("aria-modal", "true"); ytDlg.setAttribute("aria-label", "動画");
      ytDlg.innerHTML = '<div class="yt-box"><div class="yt-frame"></div><div class="yt-bar">'
        + '<a class="yt-out" data-yt-out href="#" target="_blank" rel="noopener">YouTubeで開く ↗</a><button type="button" class="yt-x">閉じる ✕</button></div></div>';
      document.body.appendChild(ytDlg);
      ytDlg.addEventListener("click", function (e) { if (e.target === ytDlg || e.target.closest(".yt-x")) ytClose(); });
      document.addEventListener("keydown", function (e) { if (e.key === "Escape") ytClose(); });
    }
    ytBack = from || null;
    $(".yt-box", ytDlg).classList.toggle("is-short", v.short);
    $(".yt-out", ytDlg).href = v.url;
    $(".yt-frame", ytDlg).innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + v.id + "?autoplay=1&rel=0&playsinline=1" + (v.start ? "&start=" + v.start : "")
      + '" title="YouTube の動画" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>';
    ytDlg.hidden = false; document.documentElement.classList.add("yt-open");
    $(".yt-x", ytDlg).focus();
  }
  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a || a.hasAttribute("data-yt-out")) return;
    var v = ytParse(a.getAttribute("href"));
    if (!v) return;
    e.preventDefault();
    ytOpen(v, a);
  });

  function start() {
    if (window.SITE_NAV) { N = window.SITE_NAV; mount(); return; }
    var s = document.createElement("script");
    s.src = base + "site-nav.js" + (ver ? "?" + ver : "");
    s.onload = function () { N = window.SITE_NAV; mount(); };
    document.head.appendChild(s);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
