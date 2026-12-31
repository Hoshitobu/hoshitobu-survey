// 記録の引き継ぎの入口（2026-12-29 本人「人のデータを使うところのページには、記録の引継ぎを上の方に置いておくべき」）
// 題のすぐ下に <script src="hiki.js"></script> と書くと、その場所に1行が出る。文を変えるときは data-text。別の機種とつないだ機種では、つながっていることを出す
(function () {
  var me = document.currentScript, on = false; if (!me) return;
  try { on = !!localStorage.getItem("hoshitobu-sync:key"); } catch (e) { /* 読めない機種 */ }
  if (!document.getElementById("hikiCss")) {
    var st = document.createElement("style"); st.id = "hikiCss";
    st.textContent = ".hiki{display:grid;grid-template-columns:var(--label,220px) minmax(0,1fr);column-gap:var(--gap,24px);align-items:baseline;border-top:1px solid var(--line);padding:12px 0;margin:16px 0 8px;font-size:15px;line-height:1.75}" +
      ".hiki-k{font-size:14px;color:var(--faint)}.hiki-b{color:var(--ink)}.hiki-b a{font-size:14px;white-space:nowrap;margin-right:12px}.hiki-b span{margin-right:12px}@media (max-width:760px){.hiki{grid-template-columns:minmax(0,1fr)}}@media print{.hiki{display:none}}";
    document.head.appendChild(st);
  }
  var d = document.createElement("div"), k = document.createElement("span"), b = document.createElement("span"), t = document.createElement("span"), a = document.createElement("a"), own = me.getAttribute("data-text");
  d.className = "hiki"; k.className = "hiki-k"; k.textContent = "記録の引き継ぎ"; b.className = "hiki-b";
  t.textContent = (on ? "この機種は、別の機種とつながっています。" : own ? "" : "スマホとパソコンで、同じ記録を使えます。") + (own || "");
  a.href = new URL("hikitsugi.html", me.src).href; a.textContent = on ? "つながりを見る →" : "別の機種とつなぐ →";
  b.append(t, " ", a); d.append(k, b); me.parentNode.insertBefore(d, me);
})();
