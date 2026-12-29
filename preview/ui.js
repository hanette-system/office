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
  // 여러 답을 한꺼번에: 하나라도 오류면 던지고 아니면 자료들을 돌려준다
  function okAll(rs) { return rs.map(ok); }
  function fail(e) { return e && e.message ? e.message : String(e); }
  // 표 · 칸이 아직 서버에 없다(서버 준비 전) / 이 계정으로는 할 수 없다
  function notReady(e) { return /does not exist|schema cache|Could not find|PGRST205|42P01/i.test(fail(e)); }
  function rls(e) { return /row-level security/i.test(fail(e)); }
  // 사람에게 보일 까닭 한 줄(권한 오류는 서버 글 대신 쉬운 말로)
  function why(e) { return rls(e) ? "이 계정으로는 할 수 없습니다." : fail(e); }
  // 「서버 준비 전」 판: 그 화면의 표 · 함수가 아직 서버에 없을 때 화면마다 같은 꼴로 보인다
  function notReadyPanel(title) {
    return el("section", { class: "panel" }, [el("h2", { text: title + " 아직 서버에 준비되지 않았습니다" }), el("p", { class: "hint", text: "관리자가 서버 준비(SQL)를 마친 뒤에 쓸 수 있습니다." })]);
  }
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
  // 알림 한 줄(저장했습니다 · 하지 못했습니다). 글이 없으면 아무것도 두지 않는다.
  // 83장(회원님 12-17 「안 보이다가 뜨는 안내는 모두 토스트 방식으로. 레이아웃이 움직여 흔들린다」): 화면 흐름에 끼우지 않고
  //   화면 아래 가운데에 떠서(position: fixed) 좋은 소식 4초 · 나쁜 소식 8초 뒤 사라진다. 화면을 다시 그려도 같은 글이면
  //   처음 뜬 때부터 이어서 센다(animation-delay 를 음수로) — 다시 그릴 때마다 새로 뜨지 않는다. 요소는 DOM 에 남는다(id 그대로).
  var noteSeen = {};
  function toastAttrs(key, text, isBad) {
    if (!text) { delete noteSeen[key]; return null; }
    var now = Date.now(), s = noteSeen[key];
    if (!s || s.text !== text) s = noteSeen[key] = { text: text, t0: now };
    var base = parseInt(token("toast-life"), 10) || 4000;   // css 변수 --toast-life 로 바꿀 수 있다(시험이 길게 둔다)
    var life = isBad ? base * 2 : base, age = now - s.t0;
    return { cls: " toast-note" + (age >= life ? " gone" : ""), style: "animation-duration:" + life + "ms;animation-delay:-" + Math.min(age, life) + "ms" };
  }
  function note(id, text, isBad) {
    if (!text) { if (id) delete noteSeen[id]; return null; }   // 글이 비면 다음 같은 글도 새로 뜬다
    var t = toastAttrs(id || text, text, isBad);
    return el("p", { class: (isBad ? "warn" : "notice") + t.cls, role: "status", id: id, text: text, style: t.style });
  }
  // 구역 한 벌(새 화면 · 새 판은 이것으로만 짓는다): 머리띠(이름 + 오른쪽 조각) + 몸. 띠는 class 로 정해진다(css 의 .section-head).
  // 옛 화면의 판(.panel · .inner)은 이름으로 시작하면 css 가 띠로 만들어 준다 — 그 꼴은 새로 늘리지 않는다.
  function section(title, side, kids, id) {
    return el("div", { class: "section", id: id || null }, [
      el("div", { class: "section-head" }, [el("h2", { text: title })].concat(side ? (Array.isArray(side) ? side : [side]) : [])),
      el("div", { class: "section-body" }, kids || [])]);
  }
  // 입력 칸 한 벌: 라벨 + 칸. more = 더할 class("grow" · "wide" · "miss"). 칸이 여럿이면 배열로 준다.
  // 라벨의 for 는 칸의 id 에서 가져온다. link 로 id 를 따로 주거나(칸이 다른 것에 싸여 있을 때) false 로 잇지 않을 수 있다.
  // 값 읽고 쓰기 · 경고 판정은 화면이 한다. 여기는 겉(라벨 + 칸 + class)만 맡는다.
  function field(label, input, more, link) {
    var kids = Array.isArray(input) ? input : [input];
    var to = link === false ? null : link || (kids[0] && kids[0].id) || null;
    return el("div", { class: ("field " + (more || "")).replace(/\s+/g, " ").trim() }, [el("label", { for: to, text: label })].concat(kids));
  }
  // 2단 확인 단추(지우기처럼 되돌릴 수 없는 일). 한 번 누르면 글자가 다시 묻는 글자로 바뀌고, 3초 안에 다시 눌러야 할 일을 한다.
  // 3초가 지나면 처음 글자로 되돌아간다. 화면을 다시 그리지 않는다. window.confirm · alert 은 쓰지 않는다(일부 기기에서 안 뜬다).
  function confirmButton(label, armedLabel, action, o) {
    o = o || {};
    var b = el("button", { type: "button", id: o.id || null, class: o.cls == null ? "quiet" : o.cls, disabled: !!o.disabled, text: label });
    var armed = false, timer = null;
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      if (!armed) {
        armed = true; b.textContent = armedLabel; b.classList.add("armed");
        timer = setTimeout(function () { armed = false; b.textContent = label; b.classList.remove("armed"); }, 3000);
      } else { clearTimeout(timer); armed = false; action(); }
    });
    return b;
  }
  // 탭 줄(화면 안에서 보기 바꾸기 · 주소 #화면/탭). list = [[탭 이름, 보이는 글자, id(선택), 관리자만 보는 탭인가(선택)]] · 빈 칸(null)은 건너뛴다.
  // 관리자만 보는 탭은 class own 으로 색이 다르다(docs/SHELL-DESIGN.md 19장).
  // 화면은 탭 줄을 손수 짓지 않고 이것만 쓴다(tools/check-ui.sh 가 본다).
  function tabs(page, label, list, cur) {
    return el("div", { class: "tabs", role: "navigation", "aria-label": label }, list.filter(Boolean).map(function (t) {
      return el("a", { href: window.HanetteRoute.href(page, t[0]), id: t[2] || null, class: t[3] ? "own" : null, text: t[1], "aria-current": t[0] === cur ? "page" : null });
    }));
  }
  // 읽기 번호: 같은 자료를 다시 읽을 때 늦게 온 옛 답이 새 답을 덮지 않게 한다.
  // var fresh = UI.latest();  읽기 시작: var mine = fresh();  답이 오면: if (!mine()) return;
  function latest() { var n = 0; return function () { var my = ++n; return function () { return my === n; }; }; }
  // 화면 등록: 화면 js 는 모두 screen(이름, 담는 칸의 class, mount) 한 꼴로 자신을 알린다.
  // 셸이 그 화면을 처음 열 때 mount(box, ctx) 를 한 번 부른다. ctx = { db, name, isOwner, userId, can(권한 이름), open(권한 이름) = 직원에게 열려 있나, ruleChanged(권한 이름, 열림) }
  // mount 는 { busy(), show() } 를 돌려준다. busy() = 적던 것이 있나(셸이 창을 닫을 때 묻고, 화면은 show 에서 다시 읽을지 정한다).
  // show() = 다른 화면에 다녀와 다시 붙을 때 셸이 부른다(처음 올릴 때는 부르지 않는다). 적던 것이 없으면 자료를 다시 읽는다.
  // 제품 색면 색(SQL 0016 · products.color): 글자가 읽히는 옅은 색 열둘. 제품 등록이 고르고, 재고 표가 제품 칸의 바탕으로 쓴다.
  var PRODUCT_COLORS = [["#fbdcdc", "분홍"], ["#ffdcc4", "주황"], ["#fdebc8", "살구"], ["#fff3bf", "노랑"], ["#e4f3cf", "연두"], ["#d3efdf", "민트"],
    ["#d2ecf4", "하늘"], ["#d9e4fb", "파랑"], ["#e5dcf9", "보라"], ["#f5d9ee", "자주"], ["#eae1d3", "베이지"], ["#e1e5ea", "회색"]];
  // 색 값은 서버가 '#rrggbb' 만 받는다. 화면도 그 꼴일 때만 바탕으로 쓴다(그 밖의 글자는 style 에 넣지 않는다).
  // 색은 css 변수(--face)로만 넘긴다: 바탕을 입히는 일은 css 의 .pface · .pcolor 가 한다(휴대폰 카드 표가 칸 바탕을 지우는 규칙보다 뒤에 서야 해서다).
  function face(color) { return /^#[0-9a-f]{6}$/.test(color || "") ? "--face:" + color : null; }
  // 원가표 셈 한 벌(제품 원가 · 제품 등록이 함께 쓴다): 줄 = 수량 × 단가 · 개당 = 합계 ÷ 생산 수량 · 마진율 = (판매가 − 개당) ÷ 판매가
  function costNum(v) { var s = String(v == null ? "" : v).replace(/[,\s원]/g, ""); if (s === "") return 0; var n = Number(s); return isFinite(n) && n >= 0 ? n : NaN; }
  function costCalc(s) {
    var by = {}, total = 0, out = costNum(s.output), price = costNum(s.price);
    (s.lines || []).forEach(function (l) { var v = costNum(l.qty) * costNum(l.price); total += v; by[l.cat] = (by[l.cat] || 0) + v; });
    var unit = out > 0 ? total / out : NaN;
    return { by: by, total: total, out: out, unit: unit, price: price, gain: price > 0 ? price - unit : NaN, margin: price > 0 ? (price - unit) / price * 100 : null };
  }
  var screens = {};
  function screen(key, cls, mount) { screens[key] = { cls: cls, mount: mount }; }
  return { costNum: costNum, costCalc: costCalc, PRODUCT_COLORS: PRODUCT_COLORS, face: face, screen: screen, screens: screens, section: section, field: field, tabs: tabs, confirmButton: confirmButton, latest: latest, note: note, toastAttrs: toastAttrs, el: el, ok: ok, okAll: okAll, why: why, notReadyPanel: notReadyPanel, fail: fail, notReady: notReady, rls: rls, won: won, token: token, toast: toast };
})();
