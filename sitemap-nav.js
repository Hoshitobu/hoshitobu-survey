// ナビの動き（全ページで読まれる）：ヘッダーの「検索・地図」ボタンで、検索の欄と木の形の地図が1つの箱で開く。
// 子の行（ヘッダーのすぐ下）とフッターの地図は、生成した HTML にあればそれを使い、無いページ（手で書いたページ・別の生成元のページ）にはここで足す。
// ナビの定義は site-nav.js（_横断/サイト_入口ページ/site_header.py が書き出す window.SITE_NAV）。同じものを下の EMBED（SITE_NAV の印の間）にも書きこむ（site_header.write_site_nav_js）。
// 検索の索引は search-index.json（build_pages.py が作る。箱を初めて開いたときに読む）。
// 2026-12-03 本人「この形で入れる」：ヘッダーは「今日／解く／記録／知識／動画」の5つ。HTML に古い形のヘッダー・子の行・フッターがあるページ
// （ほかの生成元のページ・前に書き出したページ）は、ここで新しい定義に作り直す（nav の data-nav が定義の rev と同じなら、そのまま使う）。
// いま全ページの一番上に出していた「みんなで解こう」の大きな告知は、ヘッダーのすぐ下の「時期の1行」に置きかえた（mountSeason）。
(function () {
  var me = document.currentScript;
  var src = me ? me.src : "";
  var base = src.replace(/sitemap-nav\.js(\?.*)?$/, "");
  var ver = (src.match(/\?(v=[^&#]*)/) || [, ""])[1];
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // 記録の自動の引き継ぎ（2026-12-19）：合言葉を持つ機種でだけ sync.js を読む。持たない人には何も読みこまない（通信もしない）。
  try {
    if (localStorage.getItem("hoshitobu-sync:key") && !window.HoshitobuSync) {
      var loadJs = function (f, done) { var s = document.createElement("script"); s.src = base + f + ver.replace(/^v=/, "?v="); s.async = true; s.onload = s.onerror = done || function () {}; document.head.appendChild(s); };
      var go = function () { loadJs("sync.js"); };
      if (window.HOSHITOBU_FIREBASE || window.HOSHITOBU_SYNC_URL) go(); else loadJs("firebase-config.js", go);
    }
  } catch (e) { /* 記録が使えない機種では何もしない */ }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]; }); }

  // ホーム画面に置ける形（PWA。2026-12-02 本人「PWAだな」）：全ページに manifest と iPhone 用の印を足し、sw.js（電波がなくても開ける）を登録する。
  // 手で書いたページにも、生成したページにも、ここ1か所で入る。案内は app.html
  // アプリとして入れた印（2026-12-03 本人「アプリ版を使っているか、それを既に実行したことが分かるところでは表示しないでほしい」）：
  //   localStorage の hoshitobu-app:installed に、入れたとき（appinstalled）と、ホーム画面のアプリとして開いたときに印を残す。
  //   トップの「アプリで使う」は、この印があるとき・アプリとして開いているときは出さない。
  //   iPhone は、Safari とホーム画面のアプリで記録（localStorage）が別なので、Safari で開いたときには、入れたかどうか分からないことがある（仕方ない）。
  var APP_KEY = "hoshitobu-app:installed";
  function isStandalone() { return !!((window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true); }
  function markApp() { try { localStorage.setItem(APP_KEY, new Date().toISOString()); } catch (e) { /* 保存できない機種 */ } }
  if (isStandalone()) markApp();
  window.addEventListener("appinstalled", markApp);
  // 入れたことが分かるか：done(true)＝分かる（アプリで開いている・印がある）。Android の Chrome などは getInstalledRelatedApps でも確かめる
  window.hsAppKnown = function (done) {
    var known = isStandalone();
    try { known = known || !!localStorage.getItem(APP_KEY); } catch (e) { /* 読めない機種 */ }
    if (known || !navigator.getInstalledRelatedApps) { done(known); return; }
    navigator.getInstalledRelatedApps().then(function (list) { if (list && list.length) { markApp(); done(true); } else done(false); }).catch(function () { done(false); });
  };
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

  // いまいる所：[親の鍵, 子の鍵]（鍵は site_header.py の nav() と同じ。2026-12-03 の5つ：today_p・solve・record・seiri・videos）
  function where() {
    var bp = base.replace(/^[a-z]+:\/\/[^/]*/i, "");
    var rel = decodeURIComponent(location.pathname);
    rel = rel.indexOf(bp) === 0 ? rel.slice(bp.length) : rel.replace(/^\//, "");
    if (rel === "" || /\/$/.test(rel)) rel = rel + "index.html";
    if (rel === "index.html") return ["top", null];
    if (rel === "kakomon.html") return /[?&]view=quick/.test(location.search) ? ["record", "quick"] : ["solve", "kakomon"];
    if (rel === "enshu/index.html") return ["solve", "kakomon"];
    if (/^ruidai\//.test(rel)) return ["solve", "ruidai"];
    if (rel === "marksheet.html") return ["solve", "marksheet"];
    if (rel === "books.html") return ["solve", "books"];
    if (rel === "yotei.html") return ["today_p", "yotei"];
    if (rel === "kaijo.html") return ["today_p", "kaijo"];
    if (rel === "jikosaiten.html" || /^jikosaiten\//.test(rel)) return ["today_p", "jikosaiten"];
    if (rel === "kiroku.html") return ["record", "kiroku"];
    if (rel === "shindan.html") return ["record", "shindan"];
    if (rel === "results.html") return ["record", "results"];
    if (/^kyotsu\//.test(rel)) return ["record", "kyotsu"];
    if (rel === "videos.html") return ["videos", null];
    if (rel === "app.html") return [null, "app"];
    if (rel === "hikitsugi.html") return [null, "hikitsugi"];
    if (/^muki\//.test(rel)) return ["seiri", "muki"];
    if (rel === "seiri/zukei.html" || /^seiri\/(hansha|kusari)/.test(rel)) return ["seiri", "zukei"];
    if (/^seiri\/keiryo/.test(rel)) return ["seiri", "keiryo"];
    if (/^hayaoshi\/muki/.test(rel)) return ["seiri", "muki"];
    if (/^hayaoshi\/zukei/.test(rel)) return ["seiri", "zukei"];
    if (/^hayaoshi\/keiryo/.test(rel)) return ["seiri", "keiryo"];
    if (/^hayaoshi\//.test(rel)) return ["seiri", "today_10"];
    if (/^(seiri|yuki)\//.test(rel)) return ["seiri", null];
    return [null, null];
  }

  // ナビの定義：site_header.py が下の SITE_NAV の印の間に書きこむ（site-nav.js と同じもの）。window.SITE_NAV が新しければそれを使う
  var EMBED = /*SITE_NAV*/{"rev":"20261220b","nav":[["today_p","今日の予定","yotei.html",[["今日やること","yotei.html","過去問・解き直し・早押し","yotei"],["予定を組む","yotei.html#ytSetupCard","何を・いつを自分で決める","setup"],["みんなで解こう","kaijo.html","週末に、同じ時刻でいっしょに解く","kaijo"],["本番の自己採点","jikosaiten.html","1月16日・17日","jikosaiten"]]],["solve","解く","kakomon.html",[["過去問演習","kakomon.html","時間を計って、1年分を解く","kakomon"],["問題 PDF の一覧","mondai.html","2021〜2026・全科目の問題冊子","mondai"],["解説 PDF・動画","kaisetsu.html","解いたあとに。まちがえた1問から引ける","kaisetsu_s"],["類題演習","ruidai/index.html","テーマごとに、同じ型の問題を解く","ruidai"],["マークシートを印刷","marksheet.html","A4 で印刷して、紙で解く","marksheet"],["予想問題集","books.html","パックと科目別の本の選び方","books"]]],["record","記録","kakomon.html?view=quick",[["点数を入れる","kakomon.html?view=quick","偏差値と順位が出る","quick"],["成績の推移・予想得点","seiseki.html","点数と偏差値の流れ、本番の予想点","seiseki"],["勉強時間","kiroku.html","日ごと・参考書ごとに見る","kiroku"],["つまずき診断","shindan.html","全国と比べて、落としやすい分野を出す","shindan"],["平均点・正答率","kyotsu/index.html","2021〜2026・年度×科目","kyotsu"],["みんなの集計","results.html","送られた点数の分布とランキング","results"]]],["seiri","知識","seiri/index.html",[["今日の10分","seiri/index.html#today","まちがえた問い・早押し・類題","today_10"],["無機化学","seiri/index.html#muki","化学｜早押し・類題演習・流れをつかむ・辞書","muki"],["図形の性質","seiri/index.html#zukei","数学ⅠA｜早押し・類題演習・流れをつかむ","zukei"],["図形と計量","seiri/index.html#keiryo","数学ⅠA｜早押し・類題演習","keiryo"]]],["videos","解説","kaisetsu.html",[["解説 PDF・動画","kaisetsu.html","年度・科目ごと。まちがえた1問から引ける","kaisetsu"],["動画の一覧","videos.html","全問解説・図形シリーズ・過去問の使い方","videolist"]]]],"foot":[["トップ","index.html","top",false],["ホーム画面に置く","app.html","app",false],["記録を別の端末へ","hikitsugi.html","hikitsugi",false],["解説 PDF・動画","kaisetsu.html","kaisetsu",false],["動画の一覧","videos.html","videolist",false],["YouTube「星飛ぶ」↗","https://www.youtube.com/channel/UCr70QjMPBkxJ1PT0CQhJvQA","",true],["大学入試センター（問題・正解PDF）↗","https://www.dnc.ac.jp/kyotsu/kakomondai/","",true]],"short":{"today_p":"予定"},"boxes":{"muki":[["早押し","無機化学の早押し","hayaoshi/muki.html"],["類題演習","化学の類題","ruidai/index.html#subj2"],["流れをつかむ","粒で見る","muki/card.html"],["辞書","無機化学の辞書","muki/index.html"]],"zukei":[["早押し","図形の性質の早押し","hayaoshi/zukei.html"],["類題演習","図形の性質の類題","ruidai/index.html#subj1"],["流れをつかむ","誘導をたどる","seiri/kusari.html"]],"keiryo":[["早押し","図形と計量の早押し","hayaoshi/keiryo.html"],["類題演習","図形と計量の類題","ruidai/math-keiryo-1.html"]]},"tiers":{"muki":["早押し","hayaoshi/muki.html","辞書","muki/index.html"],"zukei":["早押し","hayaoshi/zukei.html","辞書",null],"keiryo":["早押し","hayaoshi/keiryo.html","辞書",null]},"yt":"https://www.youtube.com/channel/UCr70QjMPBkxJ1PT0CQhJvQA","dnc":"https://www.dnc.ac.jp/kyotsu/kakomondai/","site":"星飛ぶの勉強部屋","src":"平均点・正答率などの数値の出典：大学入試センター『実施結果の概要』『科目別成績分布』『設問別得点率及び正答率』"}/*/SITE_NAV*/;
  var N = null, W = where();

  function headerNavHtml() {
    return N.nav.map(function (p) {
      var kids = p[3], drop = "";
      if (kids.length) drop = '<div class="hd-drop">' + kids.map(function (k) {
        return k[1] ? '<a href="' + base + k[1] + '">' + k[0] + "<small>" + k[2] + "</small></a>" : '<span class="soon">' + k[0] + "<small>" + k[2] + "</small></span>";
      }).join("") + "</div>";
      return '<div class="hd-item' + (kids.length ? " has-kids" : "") + '"><a href="' + base + p[2] + '"' + (p[0] === W[0] ? ' aria-current="true"' : "") + ">" + (N.short && N.short[p[0]] ? '<span class="nl">' + p[1] + '</span><span class="ns" aria-hidden="true" style="display:none">' + N.short[p[0]] + "</span>" : p[1]) +
        (kids.length ? '<i class="cv" aria-hidden="true"></i>' : "") + "</a>" + drop + "</div>";
    }).join("") + '<button type="button" class="hd-find" data-focus="1" aria-expanded="false" aria-controls="fd">' + I_FIND + "<span>検索・地図</span></button>";
  }
  function subHtml() {
    for (var i = 0; i < N.nav.length; i++) {
      var p = N.nav[i];
      if (p[0] !== W[0] || !p[3].length) continue;
      return '<nav class="sub" aria-label="「' + p[1] + '」の中" data-nav="' + N.rev + '"><div class="sub-in">' + p[3].map(function (k) {
        return k[1] ? '<a href="' + base + k[1] + '"' + (k[3] === W[1] ? ' aria-current="page"' : "") + ">" + k[0] + "</a>"
                    : '<span class="soon">' + k[0] + "<small>Coming soon</small></span>";
      }).join("") + "</div></nav>";
    }
    return "";
  }
  // サイトの地図（木の形）：ヘッダーと同じ並びの列（今日・解く・記録・知識）＋「このサイト」。site_header.py の tree_html と同じ形
  function treeHtml() {
    var here = W[1] || W[0], B = N.boxes || {};
    function cur(k) { return k && k === here ? ' aria-current="page"' : ""; }
    var lis = [];
    N.nav.forEach(function (p) {
      if (!p[3].length) return;
      var rows = p[3].map(function (k) {
        var extra = "";
        if (k[3] === "kyotsu") extra = "<ul><li><span>各年度・科目のページ</span></li></ul>";
        if (B[k[3]]) extra = "<ul>" + B[k[3]].map(function (b) { return '<li><a href="' + base + b[2] + '">' + b[0] + "<small>" + b[1] + "</small></a></li>"; }).join("") + "</ul>";
        return k[1] ? '<li><a href="' + base + k[1] + '"' + cur(k[3]) + ">" + k[0] + "</a>" + extra + "</li>" : '<li><span class="soon">' + k[0] + "<small>Coming soon</small></span></li>";
      });
      lis.push('<li><a class="t-p" href="' + base + p[2] + '"' + cur(p[0]) + ">" + p[1] + "</a><ul>" + rows.join("") + "</ul></li>");
    });
    lis.push('<li><span class="t-p">このサイト</span><ul>' + (N.foot || []).map(function (f) {
      return f[3] ? '<li><a href="' + f[1] + '" target="_blank" rel="noopener">' + f[0] + "</a></li>" : '<li><a href="' + base + f[1] + '"' + cur(f[2]) + ">" + f[0] + "</a></li>";
    }).join("") + "</ul></li>");
    return '<ul class="tree" data-nav="' + N.rev + '">' + lis.join("") + "</ul>";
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
    // ヘッダーの名前（今日・解く・記録・知識・動画、2026-12-03）と、練習の箱の名前（早押し｜類題演習｜流れをつかむ｜辞書、2026-11-25）にそろえる
    if (/^muki\/card/.test(u)) return "知識 › 無機化学 › 粒で見る";
    if (/^muki\//.test(u)) return "知識 › 無機化学 › 辞書";
    if (/^seiri\/zukei/.test(u)) return "知識 › 図形の性質 › 辞書";
    if (/^seiri\/hansha/.test(u)) return "知識 › 図形の性質 › 早押し";
    if (/^seiri\/kusari/.test(u)) return "知識 › 図形の性質 › 誘導をたどる";
    if (/^seiri\/keiryo/.test(u)) return "知識 › 図形と計量 › 早押し";
    if (/^hayaoshi\/muki/.test(u)) return "知識 › 無機化学 › 早押し";
    if (/^hayaoshi\/zukei/.test(u)) return "知識 › 図形の性質 › 早押し";
    if (/^hayaoshi\/keiryo/.test(u)) return "知識 › 図形と計量 › 早押し";
    if (/^hayaoshi\//.test(u)) return "知識 › 早押し";
    if (/^ruidai\//.test(u)) return "解く › 類題演習";
    if (/^seiri\//.test(u)) return "知識";
    if (/^kyotsu\//.test(u)) return "記録 › 平均点・正答率";
    if (/^kakomon/.test(u)) return "解く › 過去問演習";
    if (/^results/.test(u)) return "記録 › みんなの集計";
    if (/^books/.test(u)) return "解く › 予想問題集";
    if (/^videos/.test(u)) return "動画";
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
    // 古い形のヘッダー（nav の data-nav が定義の rev でない）は、新しい定義で作り直す（ほかの生成元のページ・前に書き出したページ）。
    // style.css が、作り直すまで古いメニューを隠している（ちらつかないように。JS が動かなくても 1.2 秒で出る）
    var nv = $("nav.hd-nav", hd) || $("nav", hd);
    if (nv && nv.getAttribute("data-nav") !== N.rev) {
      nv.className = "hd-nav"; nv.setAttribute("aria-label", "サイトのメニュー");
      nv.innerHTML = headerNavHtml();
      nv.setAttribute("data-nav", N.rev);
      if (!hd.classList.contains("hd")) hd.classList.add("hd", "hd-a");
    }
    // 点数を入れる画面（kakomon.html?view=quick）では、ナビの現在地を「記録」にする（HTML は過去問演習＝解く で書いてある）
    if (W[0] === "record" && W[1] === "quick") {
      $$(".hd-item > a[aria-current]", hd).forEach(function (a) { a.removeAttribute("aria-current"); });
      var li = $$(".hd-item > a", hd).filter(function (a) { return /view=quick/.test(a.getAttribute("href") || ""); })[0];
      if (li) li.setAttribute("aria-current", "true");
    }
    var s = $("nav.sub");
    if (s && (s.getAttribute("data-nav") !== N.rev || (W[0] === "record" && W[1] === "quick"))) {   // 古い形の子の行、または点数を入れる画面
      var h0 = subHtml();
      if (h0) { s.insertAdjacentHTML("afterend", h0); s.parentNode.removeChild(s); s = $("nav.sub"); }
    }
    if (!s && W[0]) { var h = subHtml(); if (h) hd.insertAdjacentHTML("afterend", h); }
    var ft = $("footer.ft"), tr = ft && $(".tree", ft);
    if (tr && tr.getAttribute("data-nav") !== N.rev) {   // 古い形のフッターの地図
      tr.outerHTML = treeHtml();
      $$(".ft-hk", ft).forEach(function (x) { x.parentNode.removeChild(x); });
    }
    if (!ft) {
      var f = document.createElement("footer"); f.className = "ft";
      f.innerHTML = '<div class="ft-in"><p class="ft-h">' + I_MAP + "サイトの地図</p>" + treeHtml() +
        '<p class="ft-src">' + esc(N.src) + '（<a href="https://www.dnc.ac.jp/" rel="noopener">大学入試センター</a>）。名前やメールアドレスは聞きません。<a href="' + base + 'kakomon.html?view=quick">送る内容について</a></p></div>';
      document.body.appendChild(f);
    }
    mountSeason();
    mountOfuse();
    mountFind();
    mountBnav();
  }

  // ---------- スマホの下の入口の帯（2026-12-03 本人「この形で入れる」。幅760px以下だけ。見た目は style.css の .hs-bn） ----------
  // 上はサイト名だけの細い帯にし、「予定・解く・記録・知識・動画」を画面の下に浮かせる。押すと帯のすぐ上に、同じ幅の箱で子の項目（SITE_NAV と同じもの）。
  // 下に固定の帯があるあいだは、入口の帯を下へ隠す：過去問演習の時計（.kk-dock）・類題演習の時計（.rd-dock）・自己採点の入力（.js-pad）・無機化学の操作の行（.fs-ctl）と、時間を計っている最中（html.kk-running）。
  // 過去問演習の時計の帯の「メニュー」（data-hs-menu）を押すと、時計の帯の上に出す（もう一度押すと隠す）。ruidai/ と jikosaiten の部品には手を入れず、ここで見えているかを見る。
  // 勉強時間の札（study-timer.js）は window.hsBnLift() で帯の上に上がる（帯が動くと "hs-bn" のイベントを出す）。
  var BN_ICON = {
    today_p: '<rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/><path d="M8.5 15l2.2 2.2 4.6-4.6"/>',
    solve: '<path d="M15.2 5.2l3.6 3.6L9 18.6l-4.4.8.8-4.4z"/><path d="M13 7.4l3.6 3.6"/><path d="M14 20h6"/>',
    record: '<path d="M4 20h16"/><rect x="5.5" y="12" width="3" height="5.5" rx="1"/><rect x="10.5" y="8" width="3" height="9.5" rx="1"/><rect x="15.5" y="4.5" width="3" height="13" rx="1"/>',
    seiri: '<path d="M12 7C10.2 5.7 7.8 5.2 4.5 5.4v12.2c3.3-.2 5.7.3 7.5 1.6 1.8-1.3 4.2-1.8 7.5-1.6V5.4C16.2 5.2 13.8 5.7 12 7z"/><path d="M12 7v12.2"/>',
    videos: '<rect x="3.5" y="5.5" width="17" height="13" rx="3.5"/><path d="M10.3 9.3v5.4l4.6-2.7z"/>'
  };
  var bnLift = 0;
  window.hsBnLift = function () { return bnLift; };
  function mountBnav() {
    var html = document.documentElement;
    if (!N || !N.nav || $(".hs-bn") || !document.body) return;
    // style.css に帯の見た目があるときだけ出す（古い style.css が残っていると、見た目のない帯になるため）。まだ読みこみ中なら、読み終わってからもう一度見る
    if (getComputedStyle(html).getPropertyValue("--hs-bn-css").trim() !== "1") {
      if (document.readyState !== "complete" && !mountBnav.wait) { mountBnav.wait = 1; window.addEventListener("load", mountBnav); }
      return;
    }
    var mq = window.matchMedia ? window.matchMedia("(max-width: 760px)") : null;
    var items = N.nav.filter(function (p) { return BN_ICON[p[0]]; });
    var nav = document.createElement("nav");
    nav.className = "hs-bn"; nav.setAttribute("aria-label", "サイトのメニュー");
    nav.innerHTML = items.map(function (p) {
      var name = (N.short && N.short[p[0]]) || p[1], cur = p[0] === W[0];
      var ic = '<svg viewBox="0 0 24 24" aria-hidden="true">' + BN_ICON[p[0]] + "</svg>";
      return p[3].length
        ? '<button type="button" class="hs-bn-i' + (cur ? " is-cur" : "") + '" data-k="' + p[0] + '" aria-expanded="false" aria-controls="hs-bn-sheet"' + (cur ? ' aria-current="true"' : "") + ">" + ic + "<span>" + esc(name) + "</span></button>"
        : '<a class="hs-bn-i' + (cur ? " is-cur" : "") + '" href="' + base + p[2] + '"' + (cur ? ' aria-current="page"' : "") + ">" + ic + "<span>" + esc(name) + "</span></a>";
    }).join("");
    var scrim = document.createElement("div"); scrim.className = "hs-bn-scrim"; scrim.hidden = true;
    var sheet = document.createElement("div"); sheet.className = "hs-bn-sheet"; sheet.id = "hs-bn-sheet"; sheet.hidden = true;
    document.body.appendChild(scrim); document.body.appendChild(sheet); document.body.appendChild(nav);
    html.classList.add("hs-bn-on");
    var openK = null, forced = false, away = false;

    function openSheet(k) {
      var p = items.filter(function (x) { return x[0] === k; })[0]; if (!p) return;
      openK = k;
      sheet.innerHTML = '<div class="hs-bn-grip" aria-hidden="true"></div><h2>' + esc(p[1]) + "</h2>" + p[3].map(function (c) {
        var here = c[3] === W[1] && p[0] === W[0];
        return c[1] ? '<a href="' + base + c[1] + '"' + (here ? ' class="is-here" aria-current="page"' : "") + '><span class="hs-bn-tx"><b>' + esc(c[0]) + "</b><span>" + esc(c[2]) + '</span></span><i class="hs-bn-cv" aria-hidden="true"></i></a>'
                    : '<span class="hs-bn-soon"><span class="hs-bn-tx"><b>' + esc(c[0]) + "</b><span>Coming soon</span></span></span>";
      }).join("");
      sheet.setAttribute("aria-label", "「" + p[1] + "」の中");
      sheet.hidden = false; scrim.hidden = false; html.classList.add("hs-bn-open");
      $$(".hs-bn-i", nav).forEach(function (b) {
        var on = b.getAttribute("data-k") === k;
        b.classList.toggle("is-open", on);
        b.classList.toggle("is-dim", b.classList.contains("is-cur") && !on);
        if (b.hasAttribute("aria-expanded")) b.setAttribute("aria-expanded", String(on));
      });
    }
    function closeSheet() {
      if (!openK) return;
      openK = null; sheet.hidden = true; scrim.hidden = true; html.classList.remove("hs-bn-open");
      $$(".hs-bn-i", nav).forEach(function (b) {
        b.classList.remove("is-open", "is-dim");
        if (b.hasAttribute("aria-expanded")) b.setAttribute("aria-expanded", "false");
      });
    }
    nav.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("button.hs-bn-i"); if (!b) return;
      var k = b.getAttribute("data-k");
      if (openK === k) closeSheet(); else openSheet(k);
    });
    scrim.addEventListener("click", closeSheet);
    sheet.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("a")) closeSheet(); });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !openK) return;
      var b = $('.hs-bn-i[data-k="' + openK + '"]', nav); closeSheet(); if (b) b.focus();
    });

    // 下に固定の帯の高さ（見えていなければ 0）
    function dockH() {
      var h = 0, vh = window.innerHeight;
      $$(".kk-dock, .rd-dock").forEach(function (d) {
        var cs = getComputedStyle(d);
        if (cs.position === "fixed" && cs.display !== "none" && cs.visibility !== "hidden") h = Math.max(h, d.getBoundingClientRect().height);
      });
      $$(".js-pad, .fs-ctl").forEach(function (d) {   // 下に貼りつく部品：自己採点の入力（入力している間だけ出る）・無機化学の「流れをつかむ」の操作の行
        if (d.hidden || getComputedStyle(d).display === "none") return;
        var r = d.getBoundingClientRect();
        if (r.height && r.top < vh && r.bottom > vh - 4) h = Math.max(h, vh - r.top);
      });
      return h;
    }
    var lastKey = "";
    function sync() {
      raf = 0;
      var small = !mq || mq.matches, dh = small ? dockH() : 0, busy = small && (html.classList.contains("kk-running") || dh > 0);
      if (!busy) forced = false;
      away = busy && !forced;
      var up = busy && forced ? Math.max(0, Math.round(dh) - 4) : 0;
      nav.classList.toggle("is-away", away);
      html.classList.toggle("hs-bn-away", away);
      html.style.setProperty("--hs-bn-up", up + "px");
      if (away && openK) closeSheet();
      if (!small && openK) closeSheet();
      $$("[data-hs-menu]").forEach(function (b) { b.setAttribute("aria-expanded", String(busy && forced)); });
      bnLift = small && !away ? up + 60 + 8 : 0;
      var key = away + ":" + up + ":" + small;
      if (key !== lastKey) { lastKey = key; try { window.dispatchEvent(new CustomEvent("hs-bn")); } catch (e) { /* 古いブラウザ */ } }
    }
    var raf = 0;
    function later() { if (!raf) raf = requestAnimationFrame(sync); }
    // 時計の帯の「メニュー」：入口の帯を出す・隠す
    document.addEventListener("click", function (e) {
      var m = e.target.closest && e.target.closest("[data-hs-menu]");
      if (m) { forced = !forced; if (!forced) closeSheet(); sync(); return; }
      // 時計の帯の上に出しているときは、帯と箱の外を押すと隠す
      if (forced && !away && !nav.contains(e.target) && !sheet.contains(e.target) && !scrim.contains(e.target)) { forced = false; sync(); }
    });
    addEventListener("scroll", later, {passive: true});
    addEventListener("resize", later);
    if (mq && mq.addEventListener) mq.addEventListener("change", later);
    new MutationObserver(later).observe(html, {attributes: true, attributeFilter: ["class", "hidden"], subtree: true});
    sync();
  }

  // ---------- 時期の1行（ヘッダーのすぐ下。2026-12-03 本人「この形で入れる」） ----------
  // 出すのは2つの時期だけ：
  //   1. 「みんなで解こう」の当日（kaijo-data.js の window.KAIJO_ROUNDS の date）。会場（kaijo.html?r=<回の id>）へ
  //   2. 共通テストの本番の 2027-01-16・17。自己採点（jikosaiten.html）へ
  // ほかの日は何も出さない。解いている最中（html.kk-running）は style.css で隠す。
  // 前の大きな告知（MINNAS）の回はどれも終わったか KAIJO_ROUNDS にある（11/29・12/6）ので、回の表をここで読みなおす形にした。
  var HONBAN = {"2027-01-16": "1日目", "2027-01-17": "2日目"};
  var SEASON_END = "2027-01-17";   // これより後は、回の表（kaijo-data.js）を読みにいかない
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function ymdNow(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function toMin(s) { var m = /^(\d{1,2}):(\d{2})$/.exec(s || ""); return m ? +m[1] * 60 + +m[2] : 0; }
  function hm(s) { return String(s || "").replace(/^0/, ""); }
  function seasonLine() {
    var now = new Date(), t = ymdNow(now), mins = now.getHours() * 60 + now.getMinutes();
    if (HONBAN[t]) return {k: "honban", h: "本番" + HONBAN[t], w: "終わった科目から", go: "自己採点へ", href: "jikosaiten.html"};   // スマホ幅（375px）で1行に収まる長さ
    var R = (window.KAIJO_ROUNDS || []).filter(function (r) { return r.date === t; })[0];
    if (!R) return null;
    var T = (window.KAIJO_TIMES && (window.KAIJO_TIMES[R.course] || window.KAIJO_TIMES["new"])) || {};
    var vs = R.videos || [], v1 = vs.filter(function (v) { return v.part === 1; })[0] || {}, v2 = vs.filter(function (v) { return v.part === 2; })[0] || {};
    var d2 = T[2] || [], end = d2.length ? toMin(d2[d2.length - 1].to) : 22 * 60;
    var when, go = "会場へ";
    if (v1.start && mins < toMin(v1.start)) when = "今日" + hm(v1.start) + "から";
    else if (v2.start && mins < toMin(v2.start)) when = "いま1日目";
    else if (mins < end) when = "いま2日目";
    else { when = "今日の回"; go = "点数を送る"; }
    return {k: "kaijo", h: when, w: "みんなで解こう " + R.title, go: go, href: "kaijo.html?r=" + encodeURIComponent(R.id)};
  }
  function drawSeason() {
    var old = $(".hs-season"), L = seasonLine();
    if (!L) { if (old) old.parentNode.removeChild(old); return; }
    var hd = $("body > header"); if (!hd) return;
    var d = old || document.createElement("aside");
    d.className = "hs-season is-" + L.k; d.setAttribute("aria-label", "お知らせ");
    d.innerHTML = '<a class="hs-season-in" href="' + base + L.href + '"><span class="hs-season-t"><b>' + esc(L.h) + "</b>" + esc(L.w) + '</span><span class="hs-season-go">' + esc(L.go) + " →</span></a>";
    if (!old) hd.insertAdjacentElement("afterend", d);
  }
  function mountSeason() {
    var t = ymdNow(new Date());
    if (t > SEASON_END) return;
    setInterval(drawSeason, 5 * 60 * 1000);   // 開いたままでも、時刻が進めば文を変える
    if (HONBAN[t] || window.KAIJO_ROUNDS) { drawSeason(); return; }
    var s = document.createElement("script");
    s.src = base + "kaijo-data.js" + (ver ? "?" + ver : "");
    s.onload = drawSeason;
    document.head.appendChild(s);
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
    // 書きこんだ定義（EMBED）と site-nav.js の新しいほう。どちらもなければ site-nav.js を読む
    N = window.SITE_NAV && window.SITE_NAV.rev && (!EMBED || window.SITE_NAV.rev >= EMBED.rev) ? window.SITE_NAV : EMBED;
    if (N && N.rev) { mount(); return; }
    var s = document.createElement("script");
    s.src = base + "site-nav.js" + (ver ? "?" + ver : "");
    s.onload = function () { N = window.SITE_NAV; if (N && N.rev) mount(); };
    document.head.appendChild(s);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
