window.SURVEY_API_URL = "https://script.google.com/macros/s/AKfycbzweAZmpLGl2PB5OcjPVMm3oakEWJh2av8DbAeorch-Sr1iaYU9E_GSY6SR0z0EjDlx/exec";

(function () {
const ROOT = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[^\/]*$/, "") : "";
const BOX = "https://hoshitobu-question.hoshitobu.workers.dev/p";
let BOXP = null;
function box() {
  return BOXP || (BOXP = fetch(BOX, {cache: "no-store", signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined})
    .then(r => r.json()).then(s => !!(s && s.hako === 1 && s.ready)).catch(() => false));
}

window.surveyApi = {
  get(action) {
    const url = window.SURVEY_API_URL, st = action === "stats", now = Date.now();
    const file = () => fetch(ROOT + "stats.json", {cache: "no-cache"}).then(r => r.json());
    if (st && now >= Date.parse("2027-01-16T18:00:00+09:00") && now < Date.parse("2027-01-19T00:00:00+09:00")) return file();
    const p = fetch(url + (url.includes("?") ? "&" : "?") + "action=" + action, st && window.AbortSignal && AbortSignal.timeout ? {signal: AbortSignal.timeout(40000)} : {}).then(r => r.json());
    return st ? p.catch(file) : p;
  },
  async post(body) {
    const m = body && (body.mode === "practice" || body.mode === "honban" || body.action === "withdraw" || body.action === "solved");
    const wait = ms => new Promise(r => setTimeout(r, ms)), text = JSON.stringify(body);
    const send = url => fetch(url, {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: text}).then(r => r.json());
    for (let i = 0; ; i++) {
      let r = null;
      if (m && await box()) {
        try { r = await send(BOX); }
        catch (e) { await wait(1500); try { r = await send(BOX); } catch (e2) { r = null; } }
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

(function () {
  if (window.parent === window || typeof ResizeObserver === "undefined") return;
  const send = () => window.parent.postMessage(
    {type: "hoshitobu-survey-height", height: document.documentElement.scrollHeight}, "*");
  window.addEventListener("load", () => new ResizeObserver(send).observe(document.body));
})();
