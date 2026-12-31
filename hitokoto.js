(function () {
  "use strict";
  var ENQ = "https://docs.google.com/forms/d/e/1FAIpQLSdCxVMKI2pL7_dlVUjle-TQZ-81_RwDzgfrWIeuuhA72JOYag/viewform";
  var KEY = "hitokoto.2027newyear", KEY2 = "hitokoto.2027enquete", DAY = 864e5;
  var FROM = Date.parse("2027-01-01T00:00:00+09:00"), UNTIL = Date.parse("2027-01-08T00:00:00+09:00"), EXAM = Date.parse("2027-01-16T00:00:00+09:00");
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function seen() { return get(KEY) && (!ENQ || get(KEY2)); }
  if (seen() || Date.now() >= UNTIL) return;

  var CSS = ".hk{position:fixed;z-index:61;right:20px;bottom:20px;width:min(400px,calc(100vw - 24px));max-height:calc(100vh - 150px);overflow-y:auto;box-sizing:border-box;padding:20px 20px 16px;" +
    "background:var(--surface);color:var(--ink);border:1px solid var(--line-strong);border-radius:12px;box-shadow:0 10px 36px rgba(10,12,40,.28);font-family:var(--sans);" +
    "opacity:0;transform:translateY(14px);transition:opacity .35s ease,transform .35s ease}" +
    ".hk.on{opacity:1;transform:none}.hk p{margin:0 0 .9em;font-size:15px;line-height:1.8;word-break:auto-phrase}.hk .hk-h{font-size:16px;font-weight:700;line-height:1.7}" +
    ".hk .hk-a{display:inline-flex;align-items:center;min-height:44px;color:var(--accent-ink,var(--ink));font-weight:700;text-decoration:underline;text-underline-offset:4px}" +
    ".hk-f{display:flex;align-items:center;justify-content:space-between;gap:12px}.hk-f span{font-size:14px;color:var(--sub)}" +
    ".hk button{min-height:44px;padding:0 22px;border:0;border-radius:22px;background:var(--accent-fill);color:var(--on-accent);font:inherit;font-size:15px;font-weight:700;cursor:pointer}" +
    "@media (max-width:760px){.hk{left:12px;right:12px;width:auto;bottom:calc(var(--hs-bn-base,12px) + var(--hs-bn-h,60px) + 12px)}}" +
    "@media (prefers-reduced-motion:reduce){.hk{transition:none}}";

  function show() {
    if (seen() || document.querySelector(".hk")) return;
    var now = Date.now(); if (now < FROM || now >= UNTIL) return;
    var n = Math.ceil((EXAM - now) / DAY);
    var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    var d = document.createElement("section"); d.className = "hk"; d.setAttribute("role", "region"); d.setAttribute("aria-label", "星飛ぶからのひとこと");
    var h1 = get(KEY) ? "" : '<p class="hk-h">明けましておめでとうございます。</p>' +
      '<p>いつもサイトをご利用いただき、ありがとうございます。星飛ぶです。</p>' +
      '<p>今この画面を見ている人の中には、模試の点数に落ち込んでいる人も、思うように伸びず焦っている人も、あるいは確かな手応えを掴みつつある人もいると思います。<br>ただ、どんな現在地にいても、試験のその日を迎えるまで結果は決まっていません。</p>' +
      '<p>共通テストまでの' + n + '日間は、知識が繋がり、点数が一番動きやすい時期でもあります。<span style="white-space:nowrap">今日</span>解いた1問が、本番の会場で自分を助けてくれることは、本当によくあります。</p>' +
      '<p>どうか、まだ伸びると信じて続けていってください。<br>' + n + '日後、皆さんが自信を持って問題と対峙できることを、心から願っています。</p>';
    var h2 = !ENQ || get(KEY2) ? "" : '<p class="hk-h">【アンケートのお願い】</p>' +
      '<p>サイトをより良くしていくため、本日より「住んでいる場所による学習環境の差」を調べるアンケートを実施しています（所要時間7〜8分ほど・匿名）。勉強の息抜きやスキマ時間に、ぜひご協力いただけると嬉しいです。</p>' +
      '<p><a class="hk-a" href="' + ENQ + '" target="_blank" rel="noopener">アンケートに答える ↗</a></p>';
    d.innerHTML = h1 + h2 +
      '<div class="hk-f"><span>星飛ぶ</span><button type="button">閉じる</button></div>';
    document.body.appendChild(d);
    d.querySelector("button").onclick = function () {
      try { localStorage.setItem(KEY, "1"); if (ENQ) localStorage.setItem(KEY2, "1"); } catch (e) {}
      d.classList.remove("on"); setTimeout(function () { d.remove(); }, 380);
    };
    setTimeout(function () { d.classList.add("on"); }, 40);
  }
  var wait = FROM - Date.now();
  if (wait <= 0) setTimeout(show, 1500);
  else if (wait < DAY) setTimeout(show, wait + 300);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) show(); });
})();
