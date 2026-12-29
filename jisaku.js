// 星飛ぶが自分で作った広告の枠。外の広告は入れない。books-data.js（HOSHITOBU_PACKS）を先に読み込む。
// 置く所：<div data-jisaku></div>。解いている画面・会場・先生方へ・本番のページには置かない。
// PC で右の余白が 268px 以上あれば、そこに縦長で置く（本文には重ねない）。足りない幅とスマホは <div data-jisaku> の所に置く。data-jisaku="naka" ならいつも本文の中。
// data-jisaku="kaisetsu"（解説ページ）は、パック1つだけをランダムに出す。写真も商品ページへ飛ぶ。
// Amazon の決まり：画面に重なる帯（レイヤー広告）の中に紹介リンクを置かない → ページの中か、重ならない右の余白にだけ置く。
// 1回に1枚。ページを開くたびに順番に替わる。閉じるとその日は出ない。1/17 からは出さない。
(function () {
  "use strict";
  var UNTIL = new Date("2027-01-17T00:00:00+09:00"), now = new Date();
  var me = document.currentScript, BASE = me && me.src ? me.src.replace(/[?#].*$/, "").replace(/[^\/]*$/, "") : "";
  var P = Object.assign({ enpitsu: { title: "無地鉛筆セット", url: "https://link.amazon/B02pQ8d9D",
      img: "https://m.media-amazon.com/images/I/71nbq54ewWL._AC_SL1500_.jpg" } }, window.HOSHITOBU_PACKS);
  var DAY = new Date(now.getTime() + 9 * 36e5).toISOString().slice(0, 10);
  var ADS = [
    { k: "kawai", c: "#a8405f", until: "2027-01-07", h: "桃パックは、|各自で|お持ちください。",
      t: "1月6日（水）、「みんなで解こう 共通テスト」で桃パックを解きます。参加は無料です。冊子だけは、こちらで用意できませんでした。" },
    // 鉛筆の決まり：大学入試センター「令和9年度 受験上の注意」。写真は保存せず、Amazon の画像URLを指す（切らない・加工しない）。出ないときは自分で描いた絵に替わる
    { k: "enpitsu", c: "#27408b", until: "2027-01-15", h: "シャーペンは、|マークには|使えません。",
      t: "使えるのは、黒鉛筆のH・F・HBだけです。格言の入った鉛筆も使えません。これは、無地です。",
      name: "トンボ鉛筆「無地鉛筆セット」",
      no: "向かない人：条件に合う鉛筆がもうある人。削れば使えます。" },
    { free: 1, h: "この広告を閉じて、|勉強に戻る。", t: "本日いちばんのおすすめです。", shut: 1 },
    { k: "sundai", c: "#2c5a9c", until: "2027-01-10", h: "本番の1週間前に、|本番をもう1回。",
      t: "1月9日（土）、「みんなで解こう 共通テスト」で青パックを通して解きます。1回分です。2回目は、会場でどうぞ。" },
    { free: 1, h: "解説、|約6,000ページ。", t: "全部は読まないでください。間違えた1問だけ、引いてください。", go: ["解説を引く", "kaisetsu.html"] },
    { k: "zkai", c: "#247563", h: "平均点は、|解いた人にしか|見せません。",
      t: "緑パックの平均点の予想は、点数を入れた人にだけ出しています。気になる人は、解いてからどうぞ。" }
  ].filter(function (a) { return (!a.k || P[a.k]) && (!a.until || DAY < a.until); });
  // 解説ページ：1つだけ。文はどれも同じにして、本だけ替える
  var NAMES = { kawai: ["桃パック（河合塾）", "#a8405f"], sundai: ["青パック（駿台）", "#2c5a9c"], zkai: ["緑パック（Z会）", "#247563"] };
  var ONE = Object.keys(NAMES).filter(function (k) { return P[k]; }).map(function (k) {
    return { k: k, c: NAMES[k][1], h: "過去問が終わった人へ。", t: "パックはいかがでしょう。", name: NAMES[k][0] + "。全科目1回分が入っています。", one: 1 }; });
  var css = ".js-one .js-in{padding:14px 16px;gap:18px}.js-one .js-cv img{height:132px!important}.js-one p{margin:0 0 6px}.js-one .js-h{font-size:19px!important;margin:0 0 2px}.js-one .js-go{margin-top:4px}.js-one .js-ft{padding:6px 14px;font-size:11.5px;line-height:1.6}"
    + ".js-k .js-cv:hover img{outline:2px solid var(--js-c);outline-offset:2px}.js-k{position:relative;margin:28px 0;border:1px solid var(--line-strong);border-radius:var(--radius);background:var(--surface);color:var(--ink)}"
    + ".js-k .js-top{display:flex;align-items:center;gap:10px;padding:6px 6px 6px 14px;border-bottom:1px solid var(--line);font-size:13px;color:var(--sub)}"
    + ".js-k .js-top b{color:var(--ink);letter-spacing:.2em}"
    + ".js-k .js-x{margin-left:auto;min-height:36px;padding:0 12px;border:0;background:none;color:var(--sub);font:inherit;cursor:pointer}"
    + ".js-k .js-in{display:flex;gap:22px;align-items:center;padding:20px 22px}"
    + ".js-k .js-cv{flex:none;line-height:0}.js-k .js-e{display:block;height:168px;width:auto}.js-k .js-cv img{height:168px;width:auto;border:1px solid var(--line);background:#fff}"
    + ".js-k .js-h{margin:0 0 8px;font-size:clamp(20px,3.1vw,28px);font-weight:700;line-height:1.4}.js-k .js-h span{display:inline-block}"
    + ".js-k p{margin:0 0 10px;line-height:1.8}"
    + ".js-k .js-no{font-size:14px;color:var(--sub)}"
    + ".js-k .js-go{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border:0;border-radius:var(--radius);background:var(--js-c,var(--accent-fill));color:#fff;font:inherit;font-weight:700;text-decoration:none;cursor:pointer}"
    + ".js-k .js-ft{padding:8px 14px;border-top:1px solid var(--line);font-size:12.5px;line-height:1.7;color:var(--sub)}"
    + ".js-rail{position:absolute;z-index:1;pointer-events:none}.js-rail .js-k{position:sticky;top:calc(var(--hdr-h,56px) + 24px);margin:0;pointer-events:auto}"
    + ".js-rail .js-in{display:block;padding:16px 14px}.js-rail .js-cv{display:block;margin-bottom:14px}.js-rail .js-cv img{height:150px}.js-rail .js-e{height:100px}"
    + ".js-rail .js-h{font-size:20px}.js-rail p{font-size:14.5px;line-height:1.75}.js-rail .js-no{font-size:13px}.js-rail .js-go{padding:0 14px;font-size:14.5px}.js-rail .js-ft{font-size:11.5px}"
    + "@media print{.js-k,.js-rail{display:none}}"
    + "@media(max-width:560px){.js-k .js-in{padding:16px 14px;gap:14px;align-items:flex-start}.js-k .js-cv img,.js-k .js-e{height:118px}.js-k .js-go{padding:0 14px}}";
  // 無地の鉛筆3本（自分で描いた絵。商品のロゴ・しま模様は入れない）
  var ENP = '<svg class="js-e" viewBox="0 0 108 168" role="img" aria-hidden="true"><rect x=".5" y=".5" width="107" height="167" fill="#f4f1ea" stroke="#cfcabd"/>' + [18, 45, 72].map(function (x) {
    return '<g transform="translate(' + x + ' 16)"><path d="M9 0 0 27h18z" fill="#e8c79a"/><path d="M9 0 6 9h6z" fill="#2a2a2e"/><path d="M0 27q3-4 6 0q3-4 6 0q3-4 6 0v109H0z" fill="#23283a"/><path d="M6 27v109M12 27v109" stroke="#3a415a" stroke-width="1"/></g>'; }).join("") + "</svg>";
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; }
  function link(c, x, h, out) { var a = el("a", c, x); a.href = h; if (out) { a.target = "_blank"; a.rel = "sponsored noopener"; a.referrerPolicy = "origin";   /* Amazon の決まり：どのサイトから来たかを隠さない。伝えるのはサイトの名前だけ（ページは伝えない） */ } return a; }
  function make(a) {
    var s = el("aside", "js-k"), top = el("div", "js-top"), x = el("button", "js-x", "閉じる ×"), inn = el("div", "js-in"), tx = el("div"), b = a.k && P[a.k];
    s.setAttribute("aria-label", "星飛ぶが作った広告"); if (a.one) s.classList.add("js-one"); if (a.c) s.style.setProperty("--js-c", a.c);
    top.append(el("b", "", b ? "広告・PR" : "広告"), x); x.type = "button";
    var shut = function () { try { localStorage.setItem("hs-jisaku-shut", DAY); } catch (e) {} s.remove(); if (rail) rail.remove(); rail = null; };
    x.addEventListener("click", shut);
    if (b) {
      var cv = link("js-cv", "", b.url, 1), im;
      if (b.img) { im = el("img"); im.alt = b.title; im.referrerPolicy = "origin"; if (a.k === "enpitsu") im.onerror = function () { cv.innerHTML = ENP; };
        im.src = /^https:/.test(b.img) ? b.img : BASE + b.img; cv.append(im); }
      else { cv.setAttribute("aria-label", b.title + "をAmazonで見る"); cv.innerHTML = ENP; }
       inn.append(cv);
    }
    var h = el("p", "js-h"); a.h.split("|").forEach(function (w) { h.append(el("span", "", w)); });
    tx.append(h, el("p", "", a.t));
    if (b) {
      if (a.name) tx.append(el("p", "js-no", a.name));
      if (!a.one) { var no = el("p", "js-no", a.no || "向かない人：過去問がまだ残っている人。"); if (!a.no) no.append(link("", "先に過去問をどうぞ", BASE + "kakomon.html")); tx.append(no); }
      tx.append(link("js-go", "Amazonで見る ↗", b.url, 1));
    } else if (a.go) tx.append(link("js-go", a.go[0], BASE + a.go[1]));
    else if (a.shut) { var g = el("button", "js-go", "閉じて、戻る"); g.type = "button"; g.addEventListener("click", shut); tx.append(g); }
    inn.append(tx);
    s.append(top, inn, el("div", "js-ft", b
      ? a.one ? "リンクから売れると、星飛ぶに紹介料が入ります。Amazonのアソシエイトとして、星飛ぶは適格販売により収入を得ています。" : "広告主：星飛ぶ。" + (a.no ? "メーカー" : "出版社") + "から頼まれたものではありません。リンクから売れると、星飛ぶに紹介料が入ります。Amazonのアソシエイトとして、星飛ぶは適格販売により収入を得ています。"
      : "広告主：星飛ぶ　広告料：0円"));
    return s;
  }
  var rail = null;
  function place(card, box) {
    if (!card.isConnected && card.dataset.on) return;
    card.dataset.on = "1";
    var m = document.querySelector("main"), q = m && m.getBoundingClientRect(), aki = q ? document.documentElement.clientWidth - q.right : 0;
    if (box.dataset.jisaku !== "naka" && aki >= 268) {
      if (!rail) { rail = el("div", "js-rail"); document.body.append(rail); }
      rail.style.left = q.right + 16 + "px"; rail.style.width = Math.min(280, aki - 32) + "px";
      rail.style.top = q.top + scrollY + 24 + "px"; rail.style.height = Math.max(0, q.height - 48) + "px";
      if (card.parentNode !== rail) rail.append(card);
    } else { if (card.parentNode !== box) box.append(card); if (rail) { rail.remove(); rail = null; } }
  }
  function start() {
    var box = document.querySelector("[data-jisaku]"); if (!box || now >= UNTIL || !ADS.length) return;
    var n = 0, t = /[?&]jisaku=(\d)/.exec(location.search);
    try { if (localStorage.getItem("hs-jisaku-shut") === DAY && !t) return; n = +localStorage.getItem("hs-jisaku-n") || 0; localStorage.setItem("hs-jisaku-n", (n + 1) % 60); } catch (e) {}
    if (t) n = +t[1];
    if (box.dataset.jisaku === "kaisetsu") { ADS = ONE; if (!ONE.length) return; if (!t) n = Math.floor(Math.random() * ONE.length); }
    var st = el("style"); st.textContent = css; document.head.append(st);
    var card = make(ADS[n % ADS.length]), again = function () { place(card, box); };
    again(); addEventListener("resize", again);
    var m = document.querySelector("main"); if (m && window.ResizeObserver) new ResizeObserver(again).observe(m);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
