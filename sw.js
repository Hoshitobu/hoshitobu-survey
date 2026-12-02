// ホーム画面に置いたとき（PWA）に、電波がなくても開けるようにする（2026-12-02 本人「PWAだな」）。
// 方針：いつもネットを先に見る（サイトはよく更新するので、古いページを先に出さない）。
// ネットにつながらないときだけ、前に開いたときの写しを出す。写しが無いページは、短い案内を出す。
// 運ぶのはこのサイト（/hoshitobu-survey/）の中だけ。集計サーバー・YouTube・フォントなど外のものには触らない。PDF は大きいので写さない。
var CACHE = "hoshitobu-v1";
var MAX = 400;   // 写しの数の上限（?v= の古い版がたまり続けないように、古いものから消す）
var SHELL = ["./", "index.html", "kakomon.html", "hikitsugi.html", "app.html", "seiri/index.html", "manifest.webmanifest", "img/app/icon-192.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(SHELL.map(function (u) { return c.add(new Request(u, {cache: "reload"})).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf("hoshitobu-") === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function trim() {
  return caches.open(CACHE).then(function (c) {
    return c.keys().then(function (ks) {
      if (ks.length <= MAX) return;
      return Promise.all(ks.slice(0, ks.length - MAX).map(function (k) { return c.delete(k); }));
    });
  });
}

var OFFLINE = '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>つながっていません — 星飛ぶの勉強部屋</title><body style="font-family:sans-serif;padding:32px 20px;line-height:1.8;color:#15171c">' +
  '<h1 style="font-size:20px">インターネットにつながっていません</h1>' +
  '<p>このページは、まだこの機種で開いたことがないため、つながっていないときには出せません。</p>' +
  '<p>一度開いたページ（トップ・過去問演習など）は、つながっていなくても開けます。</p>' +
  '<p><a href="./">トップへ</a>　<a href="./kakomon.html">過去問演習へ</a></p></body></html>';

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  var scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || url.pathname.indexOf(scope.pathname) !== 0) return;   // 外のもの・ほかのアプリには触らない
  if (/\.pdf$/i.test(url.pathname)) return;
  var nav = req.mode === "navigate";
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok && res.type === "basic") {
        var copy = res.clone();
        e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(req, copy); }).then(trim));
      }
      return res;
    }).catch(function () {
      return caches.match(req, {ignoreSearch: nav}).then(function (hit) {
        if (hit) return hit;
        if (nav) return new Response(OFFLINE, {headers: {"Content-Type": "text/html; charset=utf-8"}});
        return Response.error();
      });
    })
  );
});
