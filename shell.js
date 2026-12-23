// 하네뜨 백오피스 · 셸: 로그인 · 권한 · 맨 위 줄 · 주소 · 화면 올리고 내리기
(function () {
  "use strict";
  var UI = window.HanetteUI, el = UI.el;
  var app = document.getElementById("app"), who = document.getElementById("who");
  var cfg = window.HANETTE_CONFIG || {};
  // 휴대폰 카드 꼴(docs/SHELL-DESIGN.md 29장): 「적는 표」(줄에 글 칸 · 고르개 · 단추 · 체크가 든 표)는 휴대폰에서 줄마다 카드가 된다(css 의 table.cardtable).
  // 어느 표가 적는 표인지와 칸 이름(머리글)을 여기 한 곳에서 붙인다 — 화면 js 는 모른다. class nocard 를 준 표는 건드리지 않는다.
  // 휴대폰: 긴 설명 글(p.hint · id 없는 것 · 80자 넘는 것)은 두 줄로 접고, 누르면 펴진다(설계 37장). 알림 글(id 있는 것)은 안 접는다.
  function hints() {
    app.querySelectorAll("p.hint").forEach(function (p) {
      var on = phone.matches && !p.id && p.textContent.length > 80;
      if (p.classList.contains("fold") !== on) p.classList.toggle("fold", on);
      if (!on && p.classList.contains("open")) p.classList.remove("open");
    });
  }
  app.addEventListener("click", function (e) { var p = e.target.closest && e.target.closest("p.hint.fold"); if (p && !e.target.closest("a, button")) p.classList.toggle("open"); });
  function cards() {
    hints();
    app.querySelectorAll("table").forEach(function (t) {
      if (t.classList.contains("nocard")) return;
      // 큰 화면에서는 아무것도 안 붙인다(붙어 있으면 뗀다) — 이름은 cardtable: 옛 배치 도구 .stack 과 겹쳐 29장에서 PC 표가 깨졌다
      var form = (phone.matches || (tab.matches && t.classList.contains("card2"))) && !!t.querySelector("tbody input, tbody select, tbody button, tbody textarea");
      if (t.classList.contains("cardtable") !== form) t.classList.toggle("cardtable", form);
      if (!form) return;
      var heads = [].map.call(t.querySelectorAll("thead tr:last-child th"), function (h) { return h.textContent.replace(/[▲▼]/g, "").trim(); });
      t.querySelectorAll("tbody > tr").forEach(function (tr) {
        var i = 0, lead = null;
        [].forEach.call(tr.children, function (td) { if (!lead && td.offsetParent !== null) lead = td; });
        [].forEach.call(tr.children, function (td) { var on = td === lead; if (td.classList.contains("lead") !== on) td.classList.toggle("lead", on); });
        [].forEach.call(tr.children, function (td) { var l = heads[i] || ""; if (td.getAttribute("data-l") !== l) td.setAttribute("data-l", l); i += td.colSpan || 1; });
      });
    });
  }
  var phone = window.matchMedia("(max-width: 640px)");
  // 97장: 태블릿 세로(641~1040)에서는 class card2 를 준 표(재고 세기)만 두 줄 카드 — 제품 이름 칸을 넓게 쓴다
  var tab = window.matchMedia("(min-width: 641px) and (max-width: 1040px)");
  if (phone.addEventListener) { phone.addEventListener("change", function () { cards(); }); tab.addEventListener("change", function () { cards(); }); }
  var cardWait = 0;
  new MutationObserver(function () { if (!cardWait) cardWait = requestAnimationFrame(function () { cardWait = 0; cards(); }); }).observe(app, { childList: true, subtree: true });
  function show(nodes) { app.textContent = ""; nodes.forEach(function (n) { if (n) app.appendChild(n); }); }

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

  // 로그인 · 회원가입(97장 뒤 · 0026): 가입한 계정은 관리자가 승인(사용자 화면에서 역할을 정함)하기 전까지 「승인 대기」 — 서버가 모든 자료를 0줄로 막는다.
  var joinMode = false;
  function loginView(message) {
    who.textContent = "";
    var note = el("p", { class: "warn", role: "alert", id: "login-note", text: message || "" });
    var tabs = el("div", { class: "seg", role: "tablist", "aria-label": "로그인 또는 회원가입" }, [["로그인", false, "tab-login"], ["회원가입", true, "tab-join"]].map(function (t) {
      return el("button", { type: "button", id: t[2], role: "tab", class: joinMode === t[1] ? "on" : "", "aria-selected": joinMode === t[1] ? "true" : "false", text: t[0],
        onclick: function () { if (joinMode !== t[1]) { joinMode = t[1]; loginView(); } } });
    }));
    if (joinMode) { show([joinForm(tabs, note)]); return; }
    var email = el("input", { type: "email", id: "email", autocomplete: "username", required: true });
    var pass = el("input", { type: "password", id: "pass", autocomplete: "current-password", required: true });
    var btn = el("button", { type: "submit", class: "primary", text: "로그인" });
    var form = el("form", { class: "panel center", onsubmit: function (e) {
      e.preventDefault(); btn.disabled = true; note.textContent = "";
      db.auth.signInWithPassword({ email: email.value.trim(), password: pass.value }).then(function (r) {
        btn.disabled = false;
        if (r.error) { note.textContent = /confirm/i.test(r.error.message || "") ? "이메일 확인이 아직 안 되었습니다. 가입할 때 받은 메일의 확인 링크를 먼저 눌러 주세요." : "로그인하지 못했습니다. 이메일과 비밀번호를 확인해 주세요."; pass.value = ""; }
      });
    } }, [
      tabs, el("h2", { text: "로그인" }),
      UI.field("이메일", email),
      UI.field("비밀번호", pass),
      note, el("div", { class: "row" }, [btn]),
      el("p", { class: "hint", text: "계정이 없으면 「회원가입」으로 신청하세요. 관리자가 승인하면 쓸 수 있습니다." })
    ]);
    show([form]);
  }
  function joinForm(tabs, note) {
    var name = el("input", { type: "text", id: "join-name", autocomplete: "name", maxlength: "40", required: true });
    var email = el("input", { type: "email", id: "join-email", autocomplete: "email", required: true });
    var pass = el("input", { type: "password", id: "join-pass", autocomplete: "new-password", minlength: "8", required: true });
    var pass2 = el("input", { type: "password", id: "join-pass2", autocomplete: "new-password", required: true });
    var btn = el("button", { type: "submit", class: "primary", id: "join-go", text: "가입 신청" });
    return el("form", { class: "panel center", id: "join-form", onsubmit: function (e) {
      e.preventDefault(); note.textContent = ""; note.className = "warn";
      var n = name.value.trim();
      if (!n) { note.textContent = "이름을 넣어 주세요. 관리자가 누구인지 알아볼 수 있게 실명을 적어 주세요."; return; }
      if (pass.value.length < 8) { note.textContent = "비밀번호는 8자 이상으로 넣어 주세요."; return; }
      if (pass.value !== pass2.value) { note.textContent = "비밀번호 확인이 다릅니다. 같은 비밀번호를 두 번 넣어 주세요."; pass2.value = ""; return; }
      btn.disabled = true;
      db.auth.signUp({ email: email.value.trim(), password: pass.value, options: { data: { name: n }, emailRedirectTo: location.origin + location.pathname } }).then(UI.ok).then(function (d) {
        btn.disabled = false; pass.value = pass2.value = "";
        // 세션이 오면 onAuthStateChange 가 「승인 대기」 화면으로 넘긴다. 이메일 확인을 켜 두었으면 세션 없이 온다.
        if (!d || !d.session) { joinMode = false; loginView(); var t = document.getElementById("login-note"); if (t) { t.className = "hint"; t.textContent = "가입 신청을 받았습니다. 메일함의 확인 링크를 누른 뒤 로그인해 주세요. 관리자가 승인하면 쓸 수 있습니다."; } }
      }, function (e) {
        btn.disabled = false; pass.value = pass2.value = "";
        var m = UI.fail(e);
        note.textContent = /not allowed|disabled/i.test(m) ? "지금은 가입을 받지 않습니다. 관리자에게 문의해 주세요."
          : /already|registered|exists/i.test(m) ? "이미 가입된 이메일입니다. 「로그인」으로 들어가 주세요."
          : /password/i.test(m) ? "비밀번호가 너무 쉽습니다. 더 길게, 숫자와 글자를 섞어 넣어 주세요."
          : /rate|too many|seconds/i.test(m) ? "잠시 뒤에 다시 해 주세요(가입 시도가 너무 잦습니다)."
          : "가입하지 못했습니다: " + m;
      });
    } }, [
      tabs, el("h2", { text: "회원가입" }),
      UI.field("이름", name), UI.field("이메일", email), UI.field("비밀번호 (8자 이상)", pass), UI.field("비밀번호 확인", pass2),
      note, el("div", { class: "row" }, [btn]),
      el("p", { class: "hint", text: "가입하면 「승인 대기」가 됩니다. 관리자가 직원이나 관리자로 승인하기 전까지는 아무 화면도 열리지 않습니다." })
    ]);
  }
  // 승인 대기: 로그인은 되었지만 members 에 줄이 없다
  function pendingView(session) {
    var meta = session.user.user_metadata || {};
    show([el("section", { class: "panel center", id: "pending" }, [
      el("h2", { text: "승인 대기 중입니다" }),
      el("p", { text: (meta.name ? meta.name + " 님, " : "") + "가입은 되었습니다. 관리자가 승인하면 바로 쓸 수 있습니다." }),
      el("p", { class: "hint", text: "관리자에게 가입했다고 알려 주세요. 승인된 뒤 「다시 확인」을 누르면 들어갑니다." }),
      el("div", { class: "row" }, [el("button", { type: "button", class: "primary", id: "pending-again", text: "다시 확인", onclick: function () { enter(session); } }),
        el("button", { type: "button", id: "pending-out", text: "로그아웃", onclick: function () { db.auth.signOut(); } })])])]);
  }

  var nav = document.getElementById("nav"), navOwn = document.getElementById("nav-own");
  // 한 문서: index.html 하나가 맨 위 줄 · 로그인 · 권한을 한 번만 올리고, 화면 이동은 #화면/탭 주소로 본문만 바꾼다(docs/SHELL-DESIGN.md).
  // 화면은 저마다 제 js 에서 HanetteUI.screen 으로 등록한다. 누가 무엇을 쓰는지는 서버의 access_rules 가 정한다(관리자는 언제나 다 쓴다).
  var SITE = "하네뜨 - 온라인 오피스";
  var PAGES = {
    home: ["하네뜨 - 온라인 오피스", ""],
    orders: ["택배 취합", "주문을 택배 양식 하나로 모으고, 송장번호를 나눠 주고, 발송 준비표를 만듭니다."],
    manual: ["업무 매뉴얼", "테스크를 정의하고, 제품별 순서에 넣고, 누가 언제 하는지 판 위에 놓습니다."],
    print: ["매뉴얼 인쇄", "사진과 글을 컷으로 적어 A4 한 장으로 인쇄합니다."],
    stock: ["재고 관리", "하루의 시작과 끝에, 어디에 어떤 제품이 몇 개 있는지 세어 남깁니다."],
    products: ["제품 등록", "제품마다 속성, 가격, 원재료를 적어 두고 제조 과정을 매뉴얼과 이어 봅니다."],
    board: ["개선사항 게시판", "고칠 것을 적어 두고, 댓글로 검토하고, 끝나면 해결 완료로 표시합니다."],
    buy: ["구매 요청", "살 것을 올리고, 컨펌 · 구매 · 수령을 체크합니다."],
    gorders: ["일반 주문", "전화 · 문자 · 쪽지로 받은 주문을 적고, 전달하는 날까지 챙깁니다."],
    todo: ["할 일 · 달력", "오늘 할 일과 주문에서 나온 포장 · 전달을 한곳에서 봅니다."],
    attend: ["직원 출퇴근", "출근 · 퇴근을 이름 줄의 단추로 남기고, 달마다 일한 시간을 봅니다."],
    crm: ["고객", "주문한 고객과 주문 내역을 봅니다. 관리자만 봅니다."],
    plan: ["주간 계획", "거래처마다 한 주에 필요한 물량을 적고, 정기 · 비정기를 합쳐 생산할 총 리터를 봅니다. 관리자만 봅니다."],
    cost: ["제품 원가", "제품마다 재료 · 포장 · 인건비를 적어 개당 원가와 마진율을 봅니다. 관리자만 봅니다."],
    admin: ["사용자 · 권한 관리", "누가 들어오고, 직원에게 어느 화면을 열지 정합니다."]
  };
  // 주소 읽기: #화면/탭
  function route() {
    var h = location.hash.slice(1), i = h.indexOf("/"), pg = i < 0 ? h : h.slice(0, i);
    return UI.screens[pg] ? { page: pg, tab: i < 0 ? "" : h.slice(i + 1) } : { page: "home", tab: "" };
  }
  function pageHref(key) { return key === "home" ? "#" : "#" + key; }
  // 화면 js 가 탭을 읽고 탭 주소를 지을 때 쓴다(화면은 location 을 직접 읽지 않는다)
  window.HanetteRoute = {
    page: function () { return route().page; },
    tab: function (page) { var r = route(); return r.page === page ? r.tab : ""; },
    href: function (page, tab) { return "#" + page + "/" + tab; }
  };
  var PAGE = route().page;
  var h1 = document.querySelector("header h1"), sub = document.querySelector("header .sub");
  function drawTitle() {
    var p = PAGES[PAGE] || PAGES.home;
    if (h1 && h1.textContent !== p[0]) h1.textContent = p[0];
    if (sub && sub.textContent !== p[1]) sub.textContent = p[1];
    document.title = PAGE === "home" ? SITE : p[0] + " · " + SITE;
  }
  var held = {}, inst = {}, member = null, userId = null;   // held = 올려 둔 화면(이름 → 담는 칸) · inst = 그 화면이 mount 에서 돌려준 { busy, show }
  // 103장 · v2 시작(회원님 12-21 「주문 취합 외로는 사이트 기능을 모두 하이드 · 내 권한을 개발자로 · 개발자만 모두 볼수 있게 · 일반 직원 모드도 없고」):
  //   v2 화면 = 주문 취합(제품 리스트는 그 안의 탭) · 제품 원가(113장 · 관리자만). 그 밖은 v1 화면 — 개발자(서버 site_devs 에 제 줄이 있는 사람 · SQL 0029)에게만 보인다.
  //   보이기만 가른다. 서버 권한(관리자 · 표 정책)은 그대로다. site_devs 표가 아직 없으면 dev = null → 전처럼 관리자에게 모두 보인다.
  var V2 = { orders: true, cost: true }, dev = null;
  // 106장: 개발자가 «관리자로 보기»를 켜면 이 탭에서만 dev = false(개발자 아닌 관리자와 같은 화면)로 본다. 서버 권한은 그대로.
  var AS_KEY = "hanette.asOwner", realDev = null;
  function asOwner() { try { return sessionStorage.getItem(AS_KEY) === "1"; } catch (e) { return false; } }
  function setDev(v) { realDev = v; dev = v === true && asOwner() ? false : v; }
  function toggleAs() {
    try { if (asOwner()) sessionStorage.removeItem(AS_KEY); else sessionStorage.setItem(AS_KEY, "1"); } catch (e) { UI.toast("이 브라우저에서는 바꿀 수 없습니다.", true); return; }
    setDev(realDev); keepBar();
    if (PAGE !== "home" && !canPage(PAGE)) history.replaceState(null, "", location.pathname + location.search + pageHref("home"));
    location.reload();
  }
  // v1 화면이 열리는가: 0029 전(dev = null)에는 누구에게나 전처럼 · 0029 뒤에는 개발자에게만
  // 112장(회원님 12-23 「홈 화면 복구 · 관리자용 · 하이드 했던걸 다 풀어줘」): 관리자에게는 숨기지 않는다(개발자 여부와 상관없음). 직원은 전처럼 V2 화면만.
  function seesAll() { return !!member && (dev === null || member.role === "owner"); }
  function roleName() { return !member ? "" : dev === true ? "개발자" : realDev === true ? "관리자로 보는 중(개발자)" : member.role === "owner" ? "관리자" : "직원"; }
  var rules = null;   // { key: 직원에게 열렸는가 }. null = 서버에 권한 표가 아직 없음(그때는 전처럼 구성원이면 다 쓴다)
  var NEED = { orders: ["orders"], manual: ["manual"], print: ["print"], stock: ["inv_count", "inv_day", "inv_soon", "inv_stats"], products: ["products"], board: ["board"], buy: ["buy"], gorders: ["gorders"], todo: ["todo"], attend: ["attend"], crm: ["crm"] };
  function can(key) { return !!member && (member.role === "owner" || (!rules && key !== "board") || (!!rules && rules[key] === true)); }
  // 관리자용 화면(docs/SHELL-DESIGN.md 19장): 직원에게는 열려 있지 않아 관리자만 보는 화면. 맨 위 줄과 홈에서 오른쪽에 따로 모은다.
  function staffOpen(key) { return rules ? rules[key] === true : key !== "board"; }
  function ownPage(page) { return page === "admin" || page === "crm" || page === "plan" || page === "cost" || !(NEED[page] || []).some(staffOpen); }
  // 103장: 개발자에게는 오른쪽 묶음 = v1 화면(개발자만) · 표가 없을 때(dev = null)는 전처럼 관리자용 화면
  function ownPages(keys) { return member && member.role === "owner" ? keys.filter(ownPage) : []; }
  function canPage(page) { return (V2[page] || seesAll()) && (page === "admin" || page === "crm" || page === "plan" || page === "cost" ? !!member && member.role === "owner" : (NEED[page] || []).some(can)); }

  // 맨 위 줄은 화면을 넘길 때마다 새로 그려지므로, 마지막으로 그린 모습(쓸 수 있는 화면 · 이름)을 이 창에 기억해 두었다가
  // 서버 답을 기다리지 않고 바로 그린다. 그래야 줄이 사라졌다 나타나며 흔들리지 않는다. 로그아웃하면 지운다.
  var BAR_KEY = "hanette.bar", bar = null;
  try { bar = JSON.parse(sessionStorage.getItem(BAR_KEY) || "null"); if (!bar || !Array.isArray(bar.pages)) bar = null; } catch (e) { bar = null; }
  // 맨 위 메뉴: PAGES 의 화면은 모두 여기 있어야 한다(tools/check-ui.sh 가 견준다 — 매뉴얼 인쇄가 빠져 있던 구멍을 막음)
  var LINKS = [["orders", "택배 취합"], ["manual", "매뉴얼"], ["print", "인쇄"], ["stock", "재고"], ["products", "제품"], ["board", "개선사항"], ["buy", "구매"], ["gorders", "일반주문"], ["todo", "할 일"], ["attend", "출퇴근"], ["crm", "고객"], ["plan", "주간 계획"], ["cost", "제품 원가"], ["admin", "관리"]];
  // 112장(회원님 12-23 「홈화면 복구」): 홈을 되살린다. 열리는 화면이 둘 이상이면 홈이 첫 화면, 하나뿐인 사람(직원)만 그 화면이 바로 뜬다.
  function soloPage() { if (!member || dev === null) return ""; var k = LINKS.map(function (l) { return l[0]; }).filter(canPage); return k.length === 1 ? k[0] : ""; }
  function keepBar() {
    if (!member) return;
    var pgs = LINKS.map(function (l) { return l[0]; }).filter(canPage);
    bar = { pages: pgs, own: ownPages(pgs), board: can("board"), dev: seesAll(), v1: dev === true, solo: soloPage(), as: realDev === true && dev === false, who: member.name + " · " + roleName(), email: whoEmail, big: big };
    try { sessionStorage.setItem(BAR_KEY, JSON.stringify(bar)); } catch (e) {}
  }
  function dropBar() { bar = null; try { sessionStorage.removeItem(BAR_KEY); } catch (e) {} }
  // 큰 글씨(계정에 귀속 · docs/SHELL-DESIGN.md 17장): 로그인 계정의 user_metadata.big_text 에 간직한다. <html class="big"> 이면 글자 토큰이 커진다.
  // 이 값은 글자 크기에만 쓴다(본인이 고칠 수 있는 칸이라 권한 판정에는 쓰지 않는다).
  var big = false;
  function applyBig(v) { big = v === true; document.documentElement.classList.toggle("big", big); }
  function setBig(v) {
    applyBig(v); keepBar();
    db.auth.updateUser({ data: { big_text: big } }).then(UI.ok).catch(function (e) {
      applyBig(!v); keepBar(); drawWho(lastRole, whoEmail); UI.toast("글씨 크기를 저장하지 못했습니다: " + UI.fail(e), true);
    });
  }
  function preBar() {
    if (!bar) return;
    applyBig(bar.big === true);
    drawNav(); drawWho(String(bar.who || ""), String(bar.email || ""));
  }
  // 누구인지: 맨 위 줄에는 이름만 보이고, 이름을 누르면 역할 · 이메일 · 로그아웃이 아래에 뜬다(바깥을 누르면 닫힌다)
  var whoOpen = false, whoEmail = "", lastRole = "";
  function drawWho(role, email) {
    whoEmail = email || ""; lastRole = role || "";
    var bigIn = el("input", { type: "checkbox", id: "big-text" }); bigIn.checked = big;
    bigIn.addEventListener("change", function () { setBig(bigIn.checked); });
    var name = role ? role.split(" · ")[0] : email;
    who.textContent = ""; if (!name) return;
    var asNow = member ? realDev === true && dev === false : !!(bar && bar.as), devReal = member ? realDev === true : !!(bar && (bar.v1 || bar.as));
    if (asNow) who.appendChild(el("button", { type: "button", class: "as-pill", id: "as-pill", title: "개발자 화면으로 돌아가기", "aria-label": "관리자 보기 중 · 개발자 화면으로 돌아가기", onclick: toggleAs }, [el("span", { text: "관리자 보기" }), el("span", { class: "long", text: " 중 · 돌아가기" })]));
    who.appendChild(el("button", { type: "button", id: "who-btn", "aria-expanded": whoOpen ? "true" : "false", text: name + " ▾", onclick: function () { whoOpen = !whoOpen; drawWho(role, email); } }));
    who.appendChild(el("div", { class: "who-box", id: "who-box", hidden: !whoOpen }, [
      role ? el("strong", { id: "who-role", text: role }) : null, el("span", { class: "hint", text: email }),
      role ? el("label", { class: "check", id: "big-row" }, [bigIn, el("span", { text: "큰 글씨" })]) : null,
      role && devReal ? el("button", { type: "button", id: "who-as", text: asNow ? "개발자 화면으로 돌아가기" : "관리자 계정으로 보기", onclick: toggleAs }) : null,
      role && devReal && !asNow ? el("span", { class: "hint", text: "개발자 아닌 관리자에게 보이는 화면으로 바뀝니다(이 탭만)." }) : null,
      el("button", { type: "button", id: "who-out", text: "로그아웃", onclick: function () { db.auth.signOut(); } })]));
  }
  document.addEventListener("pointerdown", function (e) { if (whoOpen && !who.contains(e.target)) { whoOpen = false; var b = document.getElementById("who-box"), t = document.getElementById("who-btn"); if (b) b.hidden = true; if (t) t.setAttribute("aria-expanded", "false"); } });
  function drawNav() {
    if (member) keepBar();
    drawMemo();
    if (window.HanetteNotes) window.HanetteNotes.mount(db, member ? seesAll() : !!(bar && bar.dev), userId || (bar && bar.email) || "");   // 내 메모(memo.js): 「개선메모」 왼쪽 · 구성원 누구나
    var keys = member ? LINKS.map(function (l) { return l[0]; }).filter(canPage) : bar ? bar.pages : null;
    var own = !keys ? [] : member ? ownPages(keys) : Array.isArray(bar.own) ? bar.own : [];
    nav.textContent = ""; nav.hidden = !keys; navOwn.textContent = ""; navOwn.hidden = !own.length; nav.classList.toggle("joined", own.length > 0);
    if (nav.hidden) return;
    // 머리 줄의 화면 이동: 홈 + 이 사람이 쓸 수 있는 화면들(지금 화면은 색으로 표시)
    if (!(member ? soloPage() : bar && bar.solo)) nav.appendChild(el("a", { href: pageHref("home"), id: "nav-home", text: "홈", "aria-current": PAGE === "home" ? "page" : null }));
    LINKS.forEach(function (l) {
      if (keys.indexOf(l[0]) >= 0) (own.indexOf(l[0]) >= 0 ? navOwn : nav).appendChild(el("a", { href: pageHref(l[0]), id: "nav-" + l[0], text: l[1], "aria-current": PAGE === l[0] ? "page" : null }));
    });
    // 메뉴 띠가 길어 옆으로 밀리는 꼴에서는 지금 화면의 이름이 보이게 맞춘다
    var curLink = document.querySelector(".navs a[aria-current]"), strip = document.querySelector(".navs");
    if (curLink && strip && strip.scrollWidth > strip.clientWidth) { var cr = curLink.getBoundingClientRect(), sr = strip.getBoundingClientRect(); if (cr.left < sr.left || cr.right > sr.right) strip.scrollLeft += cr.left - sr.left - 24; }
  }
  // 개선사항 메모: 어느 화면에서든 머리 줄의 단추로 짧게 적어 두면 개선사항 게시판에 쌓인다(게시판이 열린 사람에게만 보인다)
  var PAGENAME = { home: "홈" }; Object.keys(PAGES).forEach(function (k) { if (k !== "home") PAGENAME[k] = PAGES[k][0]; });   // 화면 이름은 PAGES 한 곳에서 온다
  var memo = { open: false, text: "", busy: false, note: "", bad: false, ask: false }, memoNode = null;
  function drawMemo() {
    if (memoNode) { memoNode.remove(); memoNode = null; }
    if (!(member ? can("board") : bar && bar.board)) { memo.open = false; return; }   // 104장(회원님 «개선 메모는 두자»): 개선메모 단추는 v2 에서도 둔다(게시판 화면은 개발자만)   // 게시판 화면에서도 둔다(화면마다 맨 위 줄이 같다)
    var kids = [], host = document.querySelector("header > .row");
    if (!host) return;
    kids.push(el("button", { type: "button", class: "memo-fab", id: "memo-fab", "aria-expanded": memo.open ? "true" : "false", title: "개선사항 메모", "aria-label": "개선메모", onclick: function () { if (memo.open) { closeMemo(); return; } memo.open = true; memo.note = ""; drawMemo(); var t = document.getElementById("memo-text"); if (t) t.focus(); } }, [el("span", { text: "✎" }), el("span", { class: "lbl", text: " 개선메모" })]));
    if (memo.open) {
      var ta = el("textarea", { id: "memo-text", rows: "4", maxlength: "5000", placeholder: "고쳤으면 하는 점을 적어 주세요", "aria-label": "개선사항 메모" }); ta.value = memo.text;
      ta.addEventListener("input", function () { memo.text = ta.value; });
      kids.push(el("div", { class: "memo-box", id: "memo-box", role: "dialog", "aria-label": "개선사항 메모" }, [
        el("div", { class: "row between" }, [el("strong", { text: "개선사항 메모" }), el("button", { type: "button", class: "quiet memo-x", id: "memo-close", text: "×", title: "닫기", "aria-label": "닫기", onclick: closeMemo })]),
        ta,
        UI.note("memo-note", memo.note, memo.bad),
        memo.ask ? el("div", { class: "row", id: "memo-ask", role: "alert" }, [el("span", { class: "warn", text: "적던 내용이 있습니다." }),
          UI.confirmButton("지우고 닫기", "정말 지우고 닫기", dropMemo, { id: "memo-drop" }),
          el("button", { type: "button", id: "memo-keep", text: "계속 적기", onclick: function () { memo.ask = false; drawMemo(); var t = document.getElementById("memo-text"); if (t) t.focus(); } })]) : null,
        el("div", { class: "row" }, [el("button", { type: "button", class: "primary", id: "memo-save", disabled: memo.busy, text: memo.busy ? "저장하는 중…" : "메모 저장", onclick: saveMemo }),
          el("span", { class: "hint", text: "「개선사항 게시판」에 쌓입니다." })])]));
    }
    memoNode = el("div", { class: "memo" }, kids); host.insertBefore(memoNode, document.getElementById("who"));
  }
  // 닫기: × 를 누르거나 바깥을 누르면 닫힌다. 적던 내용이 있으면 지울지 먼저 묻는다(아니오면 그대로 둔다).
  function dropMemo() { memo.text = ""; memo.open = false; memo.note = ""; memo.ask = false; drawMemo(); }
  function closeMemo() {
    if (!memo.open) return;
    // 적던 내용이 있으면 닫지 않고 창 안에서 묻는다(브라우저 확인 창은 일부 기기에서 안 뜬다)
    if (memo.text.trim()) { if (!memo.ask) { memo.ask = true; drawMemo(); } return; }
    dropMemo();
  }
  document.addEventListener("pointerdown", function (e) { if (memo.open && memoNode && !memoNode.contains(e.target)) closeMemo(); });
  function saveMemo() {
    var t = memo.text.trim();
    if (!t) { memo.note = "메모를 적어 주세요."; memo.bad = true; drawMemo(); return; }
    var first = t.split("\n")[0].trim(), title = first.length > 60 ? first.slice(0, 60) + "…" : first;
    memo.busy = true; drawMemo();
    db.from("board_posts").insert({ title: title || "메모", body: t + "\n\n(" + (PAGENAME[PAGE] || PAGE) + " 화면에서 적음)", done: false }).then(function (r) {
      memo.busy = false;
      if (r.error) { memo.note = "저장하지 못했습니다: " + (UI.rls(r.error) ? "이 계정으로는 할 수 없습니다." : UI.fail(r.error)); memo.bad = true; }
      else { memo.text = ""; memo.ask = false; memo.note = PAGE === "board" ? "저장했습니다. 목록에는 이 화면을 다시 열면 보입니다." : "저장했습니다. 개선사항 게시판에서 볼 수 있습니다."; memo.bad = false; }
      drawMemo(); var x = document.getElementById("memo-text"); if (x && r.error) x.focus();
    });
  }
  function homeView() {
    var doors = [
      ["orders", "orders/", "1", "택배 취합", "주문을 택배 양식 하나로 모으고, 송장번호를 다시 나눠 줍니다. 발송 준비표도 여기에 있습니다."],
      ["manual", "manual/", "2", "업무 매뉴얼", "테스크, 제품별 순서, 누가 언제 하는지 놓는 배치판."],
      ["print", "print/", "3", "매뉴얼 인쇄", "사진과 글을 1~8컷으로 적어 A4 한 장으로 크게 인쇄합니다. 만든 장은 목록에 남습니다."],
      ["stock", "stock/", "4", "재고 관리", "하루의 시작과 끝에 어디에 어떤 제품이 몇 개 있는지 세어 남깁니다. 소비기한이 가까운 것도 여기서 봅니다."],
      ["products", "products/", "5", "제품 등록", "제품마다 속성, 가격, 원재료를 적어 두고, 제조 과정을 매뉴얼과 이어 봅니다."],
      ["board", "board/", "6", "개선사항 게시판", "고칠 것을 적어 두고, 댓글로 검토하고, 끝나면 해결 완료로 표시합니다."],
      ["buy", "buy/", "7", "구매 요청", "살 것을 올리고, 컨펌 · 구매 · 수령을 체크합니다."],
      ["gorders", "gorders/", "8", "일반 주문", "전화 · 문자 · 쪽지로 받은 주문을 적고, 전달하는 날까지 챙깁니다."],
      ["todo", "todo/", "9", "할 일 · 달력", "오늘 할 일과 주문에서 나온 포장 · 전달을 한곳에서 봅니다."],
      ["attend", "attend/", "11", "직원 출퇴근", "출근 · 퇴근을 이름 줄의 단추로 남기고, 달마다 일한 시간을 봅니다."],
      ["crm", "crm/", "10", "고객", "주문한 고객과 주문 내역을 봅니다. 관리자만 봅니다."],
      ["plan", "plan/", "12", "주간 계획", "거래처마다 한 주에 필요한 물량을 적고, 정기 · 비정기를 합쳐 생산할 총 리터를 봅니다. 관리자만 봅니다."],
      ["cost", "cost/", "13", "제품 원가", "제품마다 재료 · 포장 · 인건비를 적어 개당 원가와 마진율을 봅니다. 관리자만 봅니다."]
    ].filter(function (d) { return canPage(d[0]); });
    if (canPage("admin")) doors.push(["admin", "admin/", "8", "사용자 · 권한 관리", "누가 들어오고 어떤 화면을 쓰는지 정합니다. 관리자만 봅니다."]);
    function door(d) {
      return el("a", { class: "door", href: pageHref(d[0]), id: d[0] === "admin" ? "to-admin" : "door-" + d[0] }, [el("span", { class: "door-name", text: d[3] }), el("span", { class: "hint", text: d[4] })]);
    }
    // 한 단 짓기: 이름 + 문들. 격자의 열 · 줄 번호를 매겨 두 단의 같은 줄이 높이를 맞춘다(좁은 화면에서는 css 가 한 단으로 쌓는다)
    function col(cls, id, title, list, c) {
      var kids = [el("h2", { text: title })].concat(list.map(door));
      kids.forEach(function (k, i) { k.style.gridColumn = c; k.style.gridRow = String(i + 1); });
      return el("div", { class: cls, id: id }, kids);
    }
    // 관리자에게는 두 단: 왼쪽 = 직원도 쓰는 화면 · 오른쪽 = 관리자용. 직원에게는 한 단(자기가 쓰는 화면만 보인다).
    var own = ownPages(doors.map(function (d) { return d[0]; }));
    var left = doors.filter(function (d) { return own.indexOf(d[0]) < 0; }), right = doors.filter(function (d) { return own.indexOf(d[0]) >= 0; });
    // 문 줄은 모두 같은 높이(가장 긴 설명에 맞춘다)
    show([right.length
      ? UI.el("div", { class: "doors two", style: "grid-template-rows: auto repeat(" + Math.max(left.length, right.length) + ", 1fr)" }, [
        col("doorcol", "doors-all", "함께 쓰는 화면", left, "1"),
        col("doorcol own", "doors-own", "관리자용", right, "2")])
      : el("div", { class: "doors" }, doors.map(door)),
    !doors.length ? el("section", { class: "panel center" }, [el("p", { class: "hint", text: "볼 수 있는 화면이 없습니다. 관리자에게 알려 주세요." })]) : null]);
  }
  drawTitle(); preBar();
  function draw() {
    PAGE = route().page;
    var solo = member ? soloPage() : (bar && typeof bar.solo === "string" && PAGES[bar.solo] ? bar.solo : "");
    if (solo && PAGE === "home") { history.replaceState(null, "", location.pathname + location.search + pageHref(solo)); PAGE = solo; }
    drawTitle();
    if (!member) return;
    drawNav();
    if (PAGE === "home") { if (!document.querySelector(".doors")) homeView(); return; }
    if (!canPage(PAGE)) {
      show([el("section", { class: "panel center" }, [el("h2", { text: "이 화면을 볼 권한이 없습니다" }), el("p", { class: "hint", text: "필요하면 관리자에게 알려 주세요." }), el("div", { class: "row" }, [el("a", { class: "button", href: pageHref("home"), text: soloPage() ? PAGES[soloPage()][0] + "(으)로" : "홈으로" })])])]);
      return;
    }
    // 화면은 처음 열 때 한 번 올리고, 다른 화면에 다녀와도 그대로 둔다(적던 내용 · 올린 파일이 남는다)
    var h = held[PAGE], sc = UI.screens[PAGE];
    if (!h) {
      h = held[PAGE] = el("div", { class: sc.cls });
      inst[PAGE] = sc.mount(h, { db: db, name: member.name, isOwner: member.role === "owner", userId: userId, can: can, open: staffOpen, canPage: canPage,
        ruleChanged: function (key, v) { if (rules) { rules[key] = !!v; drawNav(); } } }) || {};
      show([h]);
    } else if (!h.isConnected) {
      show([h]);
      if (inst[PAGE].show) inst[PAGE].show();   // 다녀온 화면: 적던 것이 없으면 자료를 다시 읽는다
    }
  }
  window.addEventListener("hashchange", draw);
  // 적던 것이 남은 화면이 하나라도 있으면 창을 닫을 때 한 번 묻는다(화면 사이 이동은 묻지 않는다 · 화면이 살아 있으므로)
  window.addEventListener("beforeunload", function (e) {
    if (Object.keys(inst).some(function (k) { return inst[k].busy && inst[k].busy(); })) { e.preventDefault(); e.returnValue = ""; }
  });

  var stage = "";     // "" | "in"

  function signedIn(session) {
    if (userId === session.user.id && member) return; // 토큰 갱신 때마다 화면을 다시 그리지 않는다
    userId = session.user.id; member = null; rules = null; dev = null; realDev = null; held = {}; inst = {}; stage = "";
    applyBig(!!session.user.user_metadata && session.user.user_metadata.big_text === true);
    if (!(bar && bar.email === session.user.email)) drawWho("", session.user.email); else whoEmail = session.user.email;
    show([el("section", { class: "panel" }, [el("p", { class: "hint", role: "status", text: "확인하는 중입니다." })])]);
    enter(session);
  }
  function enter(session) {
    stage = "in";
    var status = el("p", { class: "hint", role: "status", text: "확인하는 중입니다." });
    show([el("section", { class: "panel" }, [status])]);
    // 구성원인지 먼저 본다. 구성원이 아니면 표마다 잠금 때문에 0줄만 보인다.
    db.from("members").select("name, role").eq("user_id", session.user.id).maybeSingle().then(function (r) {
      if (r.error) { status.textContent = "서버에 닿지 못했습니다: " + r.error.message; return; }
      if (!r.data) { drawWho("승인 대기", whoEmail); pendingView(session); return; }
      // 화면별 권한을 읽는다. 표가 아직 없으면(서버 준비 전) 전처럼 구성원이면 다 쓴다.
      db.from("access_rules").select("key, staff").then(function (a) {
        rules = null;
        if (!a.error) { rules = {}; a.data.forEach(function (x) { rules[x.key] = !!x.staff; }); }
        // 103장: 개발자인지(제 줄만 읽힌다). 표가 없거나 못 읽으면 null = 전처럼.
        function go(v) { setDev(v); member = r.data; drawWho(member.name + " · " + roleName(), whoEmail); draw(); }
        db.from("site_devs").select("user_id").eq("user_id", session.user.id).maybeSingle().then(UI.ok).then(function (x) { go(!!x); }, function () { go(null); });
      });
    });
  }
  // 로그아웃하면 문서를 다시 읽는다: 올려 둔 화면 · 적던 내용 · 올린 주문이 메모리에서 모두 사라진다(공용 태블릿).
  function signedOut() {
    try { sessionStorage.removeItem(AS_KEY); } catch (e) {}
    if (userId) { dropBar(); location.reload(); return; }
    dropBar(); userId = null; member = null; rules = null; held = {}; inst = {}; stage = ""; drawNav(); loginView();
  }

  db.auth.onAuthStateChange(function (event, session) {
    // 콜백 안에서 바로 다른 요청을 보내면 멈출 수 있어 한 박자 늦춘다
    setTimeout(function () { if (session) signedIn(session); else signedOut(); }, 0);
  });
})();
