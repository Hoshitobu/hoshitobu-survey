/* 連絡先のメール（results.html・sensei.html）。<p data-mail="件名"> の中に、宛先のリンクとコピーのボタンを作る。
   自動で集める相手に拾われにくいように、宛先はここで組み立てる */
(function () {
  "use strict";
  var to = ["h0shit0bu2", "gmail.com"].join(String.fromCharCode(64));
  document.querySelectorAll("[data-mail]").forEach(function (p) {
    var a = document.createElement("a"), b = document.createElement("button"), s = document.createElement("small");
    a.href = "mailto:" + to + "?subject=" + encodeURIComponent(p.dataset.mail); a.textContent = to; a.style.cssText = "font-weight:700;font-size:18px;overflow-wrap:anywhere";
    b.type = "button"; b.className = "secondary"; b.textContent = "アドレスをコピー"; b.style.cssText = "width:auto;margin:0;min-height:40px;padding:0 14px;font-size:15px";
    b.addEventListener("click", function () { var ok = function () { b.textContent = "コピーしました"; setTimeout(function () { b.textContent = "アドレスをコピー"; }, 2000); }; if (navigator.clipboard) navigator.clipboard.writeText(to).then(ok, function () { prompt("このアドレスをコピーしてください", to); }); else prompt("このアドレスをコピーしてください", to); });
    s.textContent = "「0」は、2つとも数字のゼロです。"; s.style.cssText = "flex:1 1 100%;font-size:14px";
    p.textContent = ""; p.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px"; p.append(a, b, s);
  });
})();
