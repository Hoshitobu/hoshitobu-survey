/* 運営の回答者コードが入っている機種では、点数を入れていなくても、パックの平均点・分布を出す（2026-12-29 本人）。
 * コードは書かず、もとに戻せない印だけを置く。使い方：HSZENBU().then(v => …)。v が true なら全部出す */
window.HSZENBU = window.HSZENBU || (function () {
  "use strict";
  var SALT = "72492488aa16fa2e6eeaed795ce1848e", MARK = ["e58df8454fbed9621756e49a431e1ca3096b69202d61bef46fb3e911fff8541b", "d91d5ea4eb51be6ba42d29fb5fe4c326c99becf02b02c7a70beaa1b6786029d7"], N = 300000, KEY = "hoshitobu-zenbu2", run = null;
  function get(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function hex(s) { return new Uint8Array(s.match(/../g).map(function (x) { return parseInt(x, 16); })); }
  function test(code) {
    var seen = ""; try { seen = sessionStorage.getItem(KEY) || ""; } catch (e) {}
    if (seen === code + ":1") return Promise.resolve(true);
    if (seen === code + ":0") return Promise.resolve(false);
    return crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveBits"]).then(function (k) {
      return crypto.subtle.deriveBits({name: "PBKDF2", hash: "SHA-256", salt: hex(SALT), iterations: N}, k, 256);
    }).then(function (b) {
      var ok = MARK.indexOf(Array.from(new Uint8Array(b), function (x) { return (x + 256).toString(16).slice(1); }).join("")) >= 0;
      try { sessionStorage.setItem(KEY, code + (ok ? ":1" : ":0")); } catch (e) {}
      return ok;
    }).catch(function () { return false; });
  }
  return function () {
    var a = get("hoshitobu-link:code"), b = get("hoshitobu-survey:code"), L = [a, b].filter(function (c, i, A) { return /^[A-Z2-9]{6}$/.test(c) && A.indexOf(c) === i; });
    if (!run || run.k !== L.join()) {
      run = L.reduce(function (p, c) { return p.then(function (v) { return v || test(c); }); }, Promise.resolve(false)); run.k = L.join();
    }
    return run;
  };
})();
