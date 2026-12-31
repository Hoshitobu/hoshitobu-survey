// 回答の送信先（Apps Script のウェブアプリ URL）。Code.gs を「新バージョン」で更新しても URL は変わらない。
window.SURVEY_API_URL = "https://script.google.com/macros/s/AKfycbzweAZmpLGl2PB5OcjPVMm3oakEWJh2av8DbAeorch-Sr1iaYU9E_GSY6SR0z0EjDlx/exec";

(function () {
const ROOT = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[^\/]*$/, "") : "";
const BOX = "https://hoshitobu-question.hoshitobu.workers.dev/p";
let BOXP = null;
function box() {
  return BOXP || (BOXP = fetch(BOX, {cache: "no-store", signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined})
    .then(r => r.json()).then(s => !!(s && s.hako === 1 && s.ready)).catch(() => false));
}

// API 呼び出しの共通処理（フォーム・集計ページで共用）
window.surveyApi = {
  // 集計（stats）は1.3MBあり、集計サーバーで作るのに10秒ほどかかる。本番の点数が集まるあいだと、読めなかったときは、10分ごとに書き出している stats.json を読む
  get(action) {
    const url = window.SURVEY_API_URL, st = action === "stats", now = Date.now();
    const file = () => fetch(ROOT + "stats.json", {cache: "no-cache"}).then(r => r.json());
    if (st && now >= Date.parse("2027-01-16T18:00:00+09:00") && now < Date.parse("2027-01-19T00:00:00+09:00")) return file();
    const p = fetch(url + (url.includes("?") ? "&" : "?") + "action=" + action, st && window.AbortSignal && AbortSignal.timeout ? {signal: AbortSignal.timeout(40000)} : {}).then(r => r.json());
    return st ? p.catch(file) : p;
  },
  // 点数の送信・取り消し・解いた日は、Cloudflare の「点数の箱」（worker.js の /p）が開いていればそちらへ、閉じていれば今までどおり Apps Script へ（2026-12-29）。
  // 混み合っているという返事のときは、少し待って自動で送り直す
  async post(body) {
    const m = body && (body.mode === "practice" || body.mode === "honban" || body.action === "withdraw" || body.action === "solved");
    const wait = ms => new Promise(r => setTimeout(r, ms)), text = JSON.stringify(body);
    // text/plain で送ると CORS のプリフライトが発生せず Apps Script でも受け取れる
    const send = url => fetch(url, {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: text}).then(r => r.json());
    for (let i = 0; ; i++) {
      let r = null;
      if (m && await box()) {
        try { r = await send(BOX); }
        catch (e) { await wait(1500); try { r = await send(BOX); } catch (e2) { r = null; } }   // 同じ物は、箱の側で1回だけ残る
        if (r && r.tojiru) r = null;
        if (!r) BOXP = Promise.resolve(false);
      }
      if (!r) r = await send(window.SURVEY_API_URL);
      if (!m || i >= 3 || r.ok || !/混み合/.test(r.error || "")) return r;
      await wait(5000 + Math.random() * 7000 + i * 4000);
    }
  },
};
})();

// ホームページに iframe で埋め込んだとき、親ページへ高さを知らせる（README の埋め込みコード用）
(function () {
  if (window.parent === window || typeof ResizeObserver === "undefined") return;
  const send = () => window.parent.postMessage(
    {type: "hoshitobu-survey-height", height: document.documentElement.scrollHeight}, "*");
  window.addEventListener("load", () => new ResizeObserver(send).observe(document.body));
})();
