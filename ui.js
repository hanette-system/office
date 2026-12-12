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
  // 섹션: 머리띠(이름 + 오른쪽 곁글) + 몸
  function section(title, side, kids, attrs) {
    var a = Object.assign({ class: "section" }, attrs || {}); if (attrs && attrs.class) a.class = "section " + attrs.class;
    return el("div", a, [el("div", { class: "section-head" }, [el("h2", { text: title }), side ? (typeof side === "string" ? el("span", { class: "hint", text: side }) : side) : null]),
      el("div", { class: "section-body" }, kids)]);
  }
  // 「서버 준비 전」 판
  function notReadyPanel(name) {
    return el("section", { class: "panel" }, [el("h2", { text: name + " 아직 서버에 준비되지 않았습니다" }), el("p", { class: "hint", text: "관리자가 서버 준비(SQL)를 마친 뒤에 쓸 수 있습니다." })]);
  }
  return { el: el, ok: ok, fail: fail, notReady: notReady, rls: rls, won: won, token: token, section: section, notReadyPanel: notReadyPanel };
})();
