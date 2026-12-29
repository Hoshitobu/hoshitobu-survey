// ホーム画面に置いたとき（PWA）に、電波がなくても開けるようにする（2026-12-02 本人「PWAだな」）。
// 方針：いつもネットを先に見る（サイトはよく更新するので、古いページを先に出さない）。ネットにつながらないときだけ、写しを出す。
// 写しは3つの箱に分ける：
//   hoshitobu-core-vN … 入れたときに自動で取りこむ部品と主なページ（約2MB）。版を上げると入れかわる
//   hoshitobu-run      … 開いたページの写し（古いものから消す）
//   hoshitobu-pack     … app.html の「まとめて取りこむ」で、本人が選んで入れたもの（全ページ・類題の問題・過去問の PDF）。版を上げても消さない
// 本人「一度開いたことが無ければ、結構きついのでは」→ 主なページと部品は自動で、残りは app.html でまとめて取りこめるようにした。
// ?v= の版がちがっても、つながらないときは ? より前が同じ写しを出す（部品の版が上がっても、前の写しで動く）。
// 運ぶのはこのサイト（/hoshitobu-survey/）の中だけ。集計サーバー・YouTube・フォントなど外のものには触らない。
var CORE = "hoshitobu-core-v24", RUN = "hoshitobu-run", PACK = "hoshitobu-pack";
var MAX = 400;   // 開いたページの写しの上限
var SHELL = [
  "./", "index.html", "kakomon.html", "oto.html", "app.html", "hikitsugi.html", "kiroku.html", "shindan.html", "yotei.html", "plan-store.js", "yotei-week.js", "jikosaiten.html", "jikosaiten/jiko-core.js", "jikosaiten/jikosaiten-config.js", "jikosaiten/sheet-layout.js", "omr.js", "marksheet.html", "kaijo.html", "kaijo-data.js", "social.js", "study-timer.js", "results.html", "shuukei/shuukei.css", "shuukei/shuukei.js", "shuukei/pages.js", "shuukei/data/index.json", "bunpu.js", "books.html", "videos.html",
  "seiri/index.html", "ruidai/index.html", "hayaoshi/index.html", "hayaoshi/muki.html", "hayaoshi/zukei.html", "hayaoshi/keiryo.html", "kyotsu/index.html",
  "manifest.webmanifest", "img/app/icon-192.png", "config.json",
  "app-config.js", "books-data.js", "books.js", "firebase-config.js", "home.css", "hub.css", "national-stats.js", "pick-data.js", "pick.js",
  "kaita.css", "kaita.js", "quick-entry.js", "score-grid.css", "score-grid.js", "site-nav.js", "sitemap-nav.js", "style.css",
  "hayaoshi/data/keiryo.js", "hayaoshi/data/muki.js", "hayaoshi/data/zukei.js", "hayaoshi/engine.css", "font/hoshitobu-math.woff", "hayaoshi/engine.js",
  "kakomon/hoshitobu-link.js", "kakomon/kakomon-adjust.js", "kakomon/kakomon-core.js", "kakomon/view.js", "kakomon/kakikomi.js", "kakomon/view-data.js", "kakomon/cover-data.js", "kakomon/siro-data.js", "kakomon/part-data.js", "kakomon/kaisetsu-data.js", "kakomon/note.css", "note.html", "kakomon/view.css", "kakomon/note.js", "kakomon/kakomon-data.js", "kakomon/kakomon-pdf.js",
  "kakomon/kakomon-series.js", "kakomon/kakomon.css", "kyotsu/kyotsu.css", "kyotsu/toc.js", "muki/muki.css", "ruidai/ruidai.css", "ruidai/ruidai.js", "yuki/yuki.css"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CORE).then(function (c) {
    return Promise.all(SHELL.map(function (u) { return c.add(new Request(u, {cache: "reload"})).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return /^hoshitobu-(core-|v\d)/.test(k) && k !== CORE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function trim() {
  return caches.open(RUN).then(function (c) {
    return c.keys().then(function (ks) {
      if (ks.length <= MAX) return;
      return Promise.all(ks.slice(0, ks.length - MAX).map(function (k) { return c.delete(k); }));
    });
  });
}

var OFFLINE = '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>つながっていません — 星飛ぶの勉強部屋</title><body style="font-family:sans-serif;padding:32px 20px;line-height:1.8;color:#15171c">' +
  '<h1 style="font-size:20px">インターネットにつながっていません</h1>' +
  '<p>このページは、まだこの機種に取りこんでいないため、つながっていないときには出せません。</p>' +
  '<p>つながっているときに「<a href="./app.html#offline">ホーム画面に置く</a>」のページで「まとめて取りこむ」を使うと、全部のページを電波なしで開けるようになります。</p>' +
  '<p><a href="./">トップへ</a>　<a href="./kakomon.html">過去問演習へ</a></p></body></html>';

// 3つの箱から探す（まずそのまま、なければ ? より前が同じもの）
function fromCaches(req) {
  return caches.match(req).then(function (hit) { return hit || caches.match(req, {ignoreSearch: true}); });
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  var scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || url.pathname.indexOf(scope.pathname) !== 0) return;   // 外のもの・ほかのアプリには触らない
  if (/\.mp3$/i.test(url.pathname)) return;   // 音声は途中から読む（Range）ので、ブラウザにまかせる
  var nav = req.mode === "navigate";
  if (/\.pdf$/i.test(url.pathname)) {
    // PDF は大きいので、開いただけでは写さない。「まとめて取りこむ」で入れてあれば、つながらないときに出す
    e.respondWith(fetch(req).catch(function () { return caches.match(req, {ignoreSearch: true}).then(function (hit) { return hit || Response.error(); }); }));
    return;
  }
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok && res.type === "basic") {
        var copy = res.clone();
        e.waitUntil(caches.open(RUN).then(function (c) { return c.put(req, copy); }).then(trim));
      }
      return res;
    }).catch(function () {
      return fromCaches(req).then(function (hit) {
        if (hit) return hit;
        if (nav) return new Response(OFFLINE, {headers: {"Content-Type": "text/html; charset=utf-8"}});
        return Response.error();
      });
    })
  );
});
