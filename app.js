// 하네뜨 백오피스 · 로그인과 화면 전환
(function () {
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
  var app = document.getElementById("app"), who = document.getElementById("who");
  var cfg = window.HANETTE_CONFIG || {};
  function show(nodes) { app.textContent = ""; nodes.forEach(function (n) { app.appendChild(n); }); }

  if (!cfg.url || !cfg.publishableKey) {
    show([el("section", { class: "panel center" }, [
      el("h2", { text: "접속 정보가 아직 없습니다" }),
      el("p", { class: "hint", text: "config.js 에 프로젝트 주소와 공개용 열쇠를 넣어야 합니다." })
    ])]);
    return;
  }
  if (/service_role|sb_secret_/.test(cfg.publishableKey)) {
    show([el("section", { class: "panel center" }, [el("p", { class: "warn", text: "config.js 에 비밀 열쇠가 들어 있습니다. 공개용 열쇠로 바꾸고, 이 비밀 열쇠는 Supabase 에서 새로 발급해 주세요." })])]);
    return;
  }
  var db = window.supabase.createClient(cfg.url, cfg.publishableKey);

  function loginView(message) {
    who.textContent = "";
    var email = el("input", { type: "email", id: "email", autocomplete: "username", required: true });
    var pass = el("input", { type: "password", id: "pass", autocomplete: "current-password", required: true });
    var note = el("p", { class: "warn", role: "alert", text: message || "" });
    var btn = el("button", { type: "submit", class: "primary", text: "로그인" });
    var form = el("form", { class: "panel center", onsubmit: function (e) {
      e.preventDefault(); btn.disabled = true; note.textContent = "";
      db.auth.signInWithPassword({ email: email.value.trim(), password: pass.value }).then(function (r) {
        btn.disabled = false;
        if (r.error) { note.textContent = "로그인하지 못했습니다. 이메일과 비밀번호를 확인해 주세요."; pass.value = ""; }
      });
    } }, [
      el("h2", { text: "로그인" }),
      el("div", { class: "field" }, [el("label", { for: "email", text: "이메일" }), email]),
      el("div", { class: "field" }, [el("label", { for: "pass", text: "비밀번호" }), pass]),
      note, el("div", { class: "row" }, [btn]),
      el("p", { class: "hint", text: "계정은 관리자가 만들어 드립니다. 직접 가입할 수 없습니다." })
    ]);
    show([form]);
  }

  var nav = document.getElementById("nav");
  var PAGES = [["home", "홈"], ["tasks", "테스크 정의"], ["products", "제품별 순서"], ["board", "배치판"]];
  var manual = null, member = null, userId = null;
  function page() { var h = location.hash.slice(1); return PAGES.some(function (p) { return p[0] === h; }) ? h : "home"; }

  function drawNav() {
    nav.textContent = ""; nav.hidden = !member;
    if (!member) return;
    var cur = page();
    PAGES.forEach(function (p) {
      nav.appendChild(el("a", { href: "#" + p[0], text: p[1], "aria-current": cur === p[0] ? "page" : null }));
    });
  }
  function homeView() {
    var cards = el("div", { class: "cards" });
    show([el("section", { class: "panel" }, [
      el("h2", { text: "연결 확인" }),
      el("p", { class: "hint", text: member.name + " 님, 연결되었습니다. 역할: " + (member.role === "owner" ? "관리자" : "구성원") }),
      cards
    ])]);
    [["batches", "발송 묶음"], ["orders", "주문"], ["items", "판매 단위"], ["manual_tasks", "업무 테스크"]].forEach(function (t) {
      var num = el("span", { class: "num", text: "…" });
      cards.appendChild(el("div", { class: "panel" }, [el("span", { class: "hint", text: t[1] }), num]));
      db.from(t[0]).select("*", { count: "exact", head: true }).then(function (c) { num.textContent = c.error ? "오류" : String(c.count); });
    });
  }
  function draw() {
    if (!member) return;
    drawNav();
    var p = page();
    if (p === "home") { homeView(); return; }
    if (!manual) { manual = window.HanetteManual(db, { isOwner: member.role === "owner" }); manual.load(); }
    manual.setRoute(p);
    if (!manual.node.isConnected) show([manual.node]);
  }
  window.addEventListener("hashchange", draw);

  function signedIn(session) {
    if (userId === session.user.id && member) return; // 토큰 갱신 때마다 화면을 다시 그리지 않는다
    userId = session.user.id; member = null; manual = null;
    who.textContent = "";
    who.appendChild(el("span", { class: "hint", text: session.user.email }));
    who.appendChild(el("button", { type: "button", text: "로그아웃", onclick: function () { db.auth.signOut(); } }));
    var status = el("p", { class: "hint", role: "status", text: "확인하는 중입니다." });
    show([el("section", { class: "panel" }, [status])]);
    // 구성원인지 먼저 본다. 구성원이 아니면 표마다 잠금 때문에 0줄만 보인다.
    db.from("members").select("name, role").eq("user_id", session.user.id).maybeSingle().then(function (r) {
      if (r.error) { status.textContent = "서버에 닿지 못했습니다: " + r.error.message; return; }
      if (!r.data) { status.textContent = "로그인은 되었지만 구성원으로 등록되어 있지 않습니다. 관리자에게 등록을 부탁해 주세요."; return; }
      member = r.data; draw();
    });
  }
  function signedOut() { userId = null; member = null; manual = null; drawNav(); loginView(); }

  db.auth.onAuthStateChange(function (event, session) {
    // 콜백 안에서 바로 다른 요청을 보내면 멈출 수 있어 한 박자 늦춘다
    setTimeout(function () { if (session) signedIn(session); else signedOut(); }, 0);
  });
})();
