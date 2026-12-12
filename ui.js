// 하네뜨 백오피스 · 공통 부품 (docs/SHELL-DESIGN.md 4장). 화면 js 는 여기 것을 쓰고 같은 것을 다시 짓지 않는다.
// 글자는 모두 textContent 로 넣는다(innerHTML 을 쓰지 않는다).
window.HanetteUI = (function () {
  "use strict";
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (k === "text") n.textContent = v;
      else if (k === "class") n.className = v;
      else if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  // 서버 답 풀기: 오류면 던지고 아니면 자료를 돌려준다
  function ok(r) { if (r.error) throw r.error; return r.data; }
  function fail(e) { return e && e.message ? e.message : String(e); }
  // 표 · 칸이 아직 서버에 없다(서버 준비 전) / 이 계정으로는 할 수 없다
  function notReady(e) { return /does not exist|schema cache|Could not find|PGRST205|42P01/i.test(fail(e)); }
  function rls(e) { return /row-level security/i.test(fail(e)); }
  function won(n) { return n == null || n === "" ? "" : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "원"; }
  // 토큰 값 읽기(캔버스처럼 css 변수를 직접 못 쓰는 곳에서)
  function token(name) { return (getComputedStyle(document.documentElement).getPropertyValue("--" + name) || "").trim(); }
  // 잠깐 떴다 사라지는 알림(화면 아래 가운데). 나쁜 소식은 더 오래 둔다.
  var toastTimer = null;
  function toast(text, isBad, ms) {
    var old = document.getElementById("toast"); if (old) old.remove();
    document.body.appendChild(el("div", { id: "toast", class: "toast" + (isBad ? " bad" : ""), role: "status", text: text }));
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { var t = document.getElementById("toast"); if (t) t.remove(); }, isBad ? 8000 : ms || 4000);
  }
  return { el: el, ok: ok, fail: fail, notReady: notReady, rls: rls, won: won, token: token, toast: toast };
})();
