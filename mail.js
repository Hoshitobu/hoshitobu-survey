(function () {
  "use strict";
  var a1 = "h0shit0bu2", a2 = "gmail", to = function () { return a1 + String.fromCharCode(64) + a2 + ".com"; };
  document.querySelectorAll("[data-mail]").forEach(function (p) {
    var a = document.createElement("a"), b = document.createElement("button"), s = document.createElement("small"), sub = p.dataset.mail;
    a.href = "#mail"; a.textContent = a1 + "［at］" + a2 + ".com"; a.style.cssText = "font-weight:700;font-size:18px;overflow-wrap:anywhere";
    a.setAttribute("aria-label", "メールを書く");
    a.addEventListener("click", function (e) { e.preventDefault(); location.href = "mail" + "to:" + to() + "?subject=" + encodeURIComponent(sub); });
    b.type = "button"; b.className = "secondary"; b.textContent = "アドレスをコピー"; b.style.cssText = "width:auto;margin:0;min-height:40px;padding:0 14px;font-size:15px";
    b.addEventListener("click", function () { var ok = function () { b.textContent = "コピーしました"; setTimeout(function () { b.textContent = "アドレスをコピー"; }, 2000); }; if (navigator.clipboard) navigator.clipboard.writeText(to()).then(ok, function () { prompt("このアドレスをコピーしてください", to()); }); else prompt("このアドレスをコピーしてください", to()); });
    s.textContent = "手で打つときは、［at］を @ に直してください。「0」は、2つとも数字のゼロです。"; s.style.cssText = "flex:1 1 100%;font-size:14px";
    p.textContent = ""; p.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px"; p.append(a, b, s);
  });
})();
