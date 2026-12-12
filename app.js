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
  // 화면: 처음(문 셋) · orders/ (주문 취합 · 발송 준비표는 그 안의 탭) · manual/ (업무 매뉴얼) · stock/ (재고 관리) · admin/ (사용자와 권한 · 관리자만).
  // 어느 화면인지는 body 의 data-page 가 알려 준다. 누가 무엇을 쓰는지는 서버의 access_rules 가 정한다(관리자는 언제나 다 쓴다).
  // 셸(한 문서): index.html 하나가 맨 위 줄 · 로그인 · 권한을 한 번만 올리고, 화면 이동은 #화면/탭 주소로 본문만 바꾼다(docs/SHELL-DESIGN.md).
  // 아직 옮기지 않은 화면은 제 문서(orders/ 등)에서 전처럼 돈다. 옮긴 화면의 이름은 MOVED 에 있고, 그 화면의 js 는 index.html 이 싣는다.
  var DOC = document.body.getAttribute("data-page") || "home";     // 이 문서가 무엇인가: home = 셸
  var SHELL = DOC === "home";
  var HOME = document.body.getAttribute("data-home") || "./";
  var MOVED = ["board", "buy", "admin", "products", "stock", "manual", "orders"];
  var SITE = "하네뜨 - 온라인 오피스";
  var PAGES = {
    home: ["하네뜨 - 온라인 오피스", "주문 취합 · 업무 매뉴얼 · 재고 관리"],
    orders: ["주문 취합", "주문을 택배 양식 하나로 모으고, 송장번호를 나눠 주고, 발송 준비표를 만듭니다."],
    manual: ["업무 매뉴얼", "테스크를 정의하고, 제품별 순서에 넣고, 누가 언제 하는지 판 위에 놓습니다."],
    stock: ["재고 관리", "하루의 시작과 끝에, 어디에 어떤 제품이 몇 개 있는지 세어 남깁니다."],
    products: ["제품 등록", "제품마다 속성, 가격, 원재료를 적어 두고 제조 과정을 매뉴얼과 이어 봅니다."],
    board: ["개선사항 게시판", "고칠 것을 적어 두고, 댓글로 검토하고, 끝나면 해결 완료로 표시합니다."],
    buy: ["구매 요청", "살 것을 올리고, 컨펌 · 구매 · 수령을 체크합니다."],
    admin: ["사용자 · 권한 관리", "누가 들어오고, 직원에게 어느 화면을 열지 정합니다."]
  };
  // 주소 읽기: 셸에서는 #화면/탭, 옛 문서에서는 화면 = 문서 · 탭 = # 뒤 글자
  function route() {
    var h = location.hash.slice(1);
    if (!SHELL) return { page: DOC, tab: h };
    var i = h.indexOf("/"), pg = i < 0 ? h : h.slice(0, i);
    return MOVED.indexOf(pg) >= 0 ? { page: pg, tab: i < 0 ? "" : h.slice(i + 1) } : { page: "home", tab: "" };
  }
  // 화면으로 가는 주소: 옮긴 화면은 셸의 #화면, 아직인 화면은 제 문서
  function pageHref(key) { return key === "home" ? (SHELL ? "#" : HOME) : MOVED.indexOf(key) >= 0 ? (SHELL ? "#" + key : HOME + "#" + key) : HOME + key + "/"; }
  // 화면 js 가 탭을 읽고 탭 주소를 지을 때 쓴다(화면은 location 을 직접 읽지 않는다)
  window.HanetteRoute = {
    page: function () { return route().page; },
    tab: function (page) { var r = route(); return r.page === page ? r.tab : ""; },
    href: function (page, tab) { return SHELL ? "#" + page + "/" + tab : "#" + tab; }
  };
  var PAGE = route().page;
  var h1 = document.querySelector("header h1"), sub = document.querySelector("header .sub");
  function drawTitle() {
    if (!SHELL) return;
    var p = PAGES[PAGE] || PAGES.home;
    if (h1 && h1.textContent !== p[0]) h1.textContent = p[0];
    if (sub && sub.textContent !== p[1]) sub.textContent = p[1];
    document.title = PAGE === "home" ? SITE : p[0] + " · " + SITE;
  }
  var TABS = [["tasks", "테스크 정의"], ["products", "제품별 순서"], ["board", "배치판"]];
  var manual = null, orders = null, stock = null, admin = null, prods = null, board = null, buy = null, member = null, userId = null;
  var rules = null;   // { key: 직원에게 열렸는가 }. null = 서버에 권한 표가 아직 없음(그때는 전처럼 구성원이면 다 쓴다)
  var NEED = { orders: ["orders"], manual: ["manual"], stock: ["inv_count", "inv_day", "inv_soon", "inv_stats"], products: ["products"], board: ["board"], buy: ["buy"] };
  function can(key) { return !!member && (member.role === "owner" || (!rules && key !== "board") || (!!rules && rules[key] === true)); }
  function canPage(page) { return page === "admin" ? !!member && member.role === "owner" : (NEED[page] || []).some(can); }
  function tab() { var h = route().tab; return TABS.some(function (p) { return p[0] === h; }) ? h : "tasks"; }

  // 맨 위 줄은 화면을 넘길 때마다 새로 그려지므로, 마지막으로 그린 모습(쓸 수 있는 화면 · 이름)을 이 창에 기억해 두었다가
  // 서버 답을 기다리지 않고 바로 그린다. 그래야 줄이 사라졌다 나타나며 흔들리지 않는다. 로그아웃하면 지운다.
  var BAR_KEY = "hanette.bar", bar = null;
  try { bar = JSON.parse(sessionStorage.getItem(BAR_KEY) || "null"); if (!bar || !Array.isArray(bar.pages)) bar = null; } catch (e) { bar = null; }
  var LINKS = [["orders", "주문"], ["manual", "매뉴얼"], ["stock", "재고"], ["products", "제품"], ["board", "개선사항"], ["buy", "구매"], ["admin", "관리"]];
  function keepBar() {
    if (!member) return;
    bar = { pages: LINKS.map(function (l) { return l[0]; }).filter(canPage), board: can("board"), who: member.name + " · " + (member.role === "owner" ? "관리자" : "직원"), email: whoEmail };
    try { sessionStorage.setItem(BAR_KEY, JSON.stringify(bar)); } catch (e) {}
  }
  function dropBar() { bar = null; try { sessionStorage.removeItem(BAR_KEY); } catch (e) {} }
  function preBar() {
    if (!bar) return;
    drawNav(); drawWho(String(bar.who || ""), String(bar.email || ""));
  }
  // 누구인지: 맨 위 줄에는 이름만 보이고, 이름을 누르면 역할 · 이메일 · 로그아웃이 아래에 뜬다(바깥을 누르면 닫힌다)
  var whoOpen = false, whoEmail = "";
  function drawWho(role, email) {
    whoEmail = email || "";
    var name = role ? role.split(" · ")[0] : email;
    who.textContent = ""; if (!name) return;
    who.appendChild(el("button", { type: "button", id: "who-btn", "aria-expanded": whoOpen ? "true" : "false", text: name + " ▾", onclick: function () { whoOpen = !whoOpen; drawWho(role, email); } }));
    who.appendChild(el("div", { class: "who-box", id: "who-box", hidden: !whoOpen }, [
      role ? el("strong", { id: "who-role", text: role }) : null, el("span", { class: "hint", text: email }),
      el("button", { type: "button", id: "who-out", text: "로그아웃", onclick: function () { db.auth.signOut(); } })]));
  }
  document.addEventListener("pointerdown", function (e) { if (whoOpen && !who.contains(e.target)) { whoOpen = false; var b = document.getElementById("who-box"), t = document.getElementById("who-btn"); if (b) b.hidden = true; if (t) t.setAttribute("aria-expanded", "false"); } });
  function drawNav() {
    if (member) keepBar();
    drawMemo();
    var keys = member ? LINKS.map(function (l) { return l[0]; }).filter(canPage) : bar ? bar.pages : null;
    nav.textContent = ""; nav.hidden = !keys;
    if (nav.hidden) return;
    // 머리 줄의 화면 이동: 홈 + 이 사람이 쓸 수 있는 화면들(지금 화면은 색으로 표시)
    nav.appendChild(el("a", { href: pageHref("home"), id: "nav-home", text: "홈", "aria-current": PAGE === "home" ? "page" : null }));
    LINKS.forEach(function (l) {
      if (keys.indexOf(l[0]) >= 0) nav.appendChild(el("a", { href: pageHref(l[0]), id: "nav-" + l[0], text: l[1], "aria-current": PAGE === l[0] ? "page" : null }));
    });
  }
  // 업무 매뉴얼의 탭(주문 취합 · 재고 관리와 같은 꼴): 화면 위쪽 메뉴에는 「홈으로」만 두고, 탭은 본문 위에 붙인다
  var manualTabs = null, manualWrap = null;
  function drawManualTabs() {
    var cur = tab(); manualTabs.textContent = "";
    TABS.forEach(function (p) { manualTabs.appendChild(el("a", { href: window.HanetteRoute.href("manual", p[0]), text: p[1], "aria-current": cur === p[0] ? "page" : null })); });
  }
  // 개선사항 메모: 어느 화면에서든 머리 줄의 단추로 짧게 적어 두면 개선사항 게시판에 쌓인다(게시판이 열린 사람에게만 보인다)
  var PAGENAME = { home: "홈", orders: "주문 취합", manual: "업무 매뉴얼", stock: "재고 관리", products: "제품 등록", board: "개선사항 게시판", buy: "구매 요청", admin: "사용자 · 권한 관리" };
  var memo = { open: false, text: "", busy: false, note: "", bad: false }, memoNode = null;
  function drawMemo() {
    if (memoNode) { memoNode.remove(); memoNode = null; }
    if (!(member ? can("board") : bar && bar.board) || PAGE === "board") { memo.open = false; return; }
    var kids = [], host = document.querySelector("header > .row");
    if (!host) return;
    kids.push(el("button", { type: "button", class: "memo-fab", id: "memo-fab", "aria-expanded": memo.open ? "true" : "false", text: "✎ 메모", title: "개선사항 메모", onclick: function () { if (memo.open) { closeMemo(); return; } memo.open = true; memo.note = ""; drawMemo(); var t = document.getElementById("memo-text"); if (t) t.focus(); } }));
    if (memo.open) {
      var ta = el("textarea", { id: "memo-text", rows: "4", maxlength: "5000", placeholder: "고쳤으면 하는 점을 적어 주세요", "aria-label": "개선사항 메모" }); ta.value = memo.text;
      ta.addEventListener("input", function () { memo.text = ta.value; });
      kids.push(el("div", { class: "memo-box", id: "memo-box", role: "dialog", "aria-label": "개선사항 메모" }, [
        el("div", { class: "row between" }, [el("strong", { text: "개선사항 메모" }), el("button", { type: "button", class: "quiet memo-x", id: "memo-close", text: "×", title: "닫기", "aria-label": "닫기", onclick: closeMemo })]),
        ta,
        memo.note ? el("p", { class: memo.bad ? "warn" : "hint", id: "memo-note", role: "status", text: memo.note }) : null,
        el("div", { class: "row" }, [el("button", { type: "button", class: "primary", id: "memo-save", disabled: memo.busy, text: memo.busy ? "저장하는 중…" : "메모 저장", onclick: saveMemo }),
          el("span", { class: "hint", text: "「개선사항 게시판」에 쌓입니다." })])]));
    }
    memoNode = el("div", { class: "memo" }, kids); host.insertBefore(memoNode, document.getElementById("who"));
  }
  // 닫기: × 를 누르거나 바깥을 누르면 닫힌다. 적던 내용이 있으면 지울지 먼저 묻는다(아니오면 그대로 둔다).
  function closeMemo() {
    if (!memo.open) return;
    if (memo.text.trim() && !window.confirm("적던 내용을 삭제하시겠습니까?")) return;
    memo.text = ""; memo.open = false; memo.note = ""; drawMemo();
  }
  document.addEventListener("pointerdown", function (e) { if (memo.open && memoNode && !memoNode.contains(e.target)) closeMemo(); });
  function saveMemo() {
    var t = memo.text.trim();
    if (!t) { memo.note = "메모를 적어 주세요."; memo.bad = true; drawMemo(); return; }
    var first = t.split("\n")[0].trim(), title = first.length > 60 ? first.slice(0, 60) + "…" : first;
    memo.busy = true; drawMemo();
    db.from("board_posts").insert({ title: title || "메모", body: t + "\n\n(" + (PAGENAME[PAGE] || PAGE) + " 화면에서 적음)", done: false }).then(function (r) {
      memo.busy = false;
      if (r.error) { memo.note = "저장하지 못했습니다: " + (/row-level security/i.test(r.error.message) ? "이 계정으로는 할 수 없습니다." : r.error.message); memo.bad = true; }
      else { memo.text = ""; memo.note = "저장했습니다. 개선사항 게시판에서 볼 수 있습니다."; memo.bad = false; }
      drawMemo(); var x = document.getElementById("memo-text"); if (x && r.error) x.focus();
    });
  }
  function homeView() {
    var doors = [
      ["orders", "orders/", "1", "주문 취합", "주문을 택배 양식 하나로 모으고, 송장번호를 다시 나눠 줍니다. 발송 준비표도 여기에 있습니다."],
      ["manual", "manual/", "2", "업무 매뉴얼", "테스크, 제품별 순서, 누가 언제 하는지 놓는 배치판."],
      ["stock", "stock/", "3", "재고 관리", "하루의 시작과 끝에 어디에 어떤 제품이 몇 개 있는지 세어 남깁니다. 소비기한이 가까운 것도 여기서 봅니다."],
      ["products", "products/", "4", "제품 등록", "제품마다 속성, 가격, 원재료를 적어 두고, 제조 과정을 매뉴얼과 이어 봅니다."],
      ["board", "board/", "5", "개선사항 게시판", "고칠 것을 적어 두고, 댓글로 검토하고, 끝나면 해결 완료로 표시합니다."],
      ["buy", "buy/", "6", "구매 요청", "살 것을 올리고, 컨펌 · 구매 · 수령을 체크합니다."]
    ].filter(function (d) { return canPage(d[0]); });
    if (member.role === "owner") doors.push(["admin", "admin/", "7", "사용자 · 권한 관리", "누가 들어오고 어떤 화면을 쓰는지 정합니다. 관리자만 봅니다."]);
    show([el("div", { class: "doors" }, doors.map(function (d) {
      return el("a", { class: "door", href: pageHref(d[0]), id: d[0] === "admin" ? "to-admin" : "door-" + d[0] }, [el("span", { class: "door-no", text: d[2] }), el("span", { class: "door-name", text: d[3] }), el("span", { class: "hint", text: d[4] })]);
    })),
    !doors.length ? el("section", { class: "panel center" }, [el("p", { class: "hint", text: "볼 수 있는 화면이 없습니다. 관리자에게 알려 주세요." })]) : null]);
  }
  // 제품 자료는 로그인한 구성원만 서버에서 받는다(사이트 파일에 두지 않는다).
  // 꼴: items[{label, kg, parts}] · names{부르는 이름 → 판매 단위} · aliases{naver, idus}{상품명 → 판매 단위} · boxes[[박스, 최대무게, 부피, 크기, 택배사]]
  function loadProductData() {
    return Promise.all([
      db.from("items").select("id, label, weight_kg").eq("active", true).order("id"),
      db.from("products").select("id, name"),
      db.from("item_components").select("item_id, product_id, qty"),
      db.from("channel_aliases").select("channel, source_text, item_id"),
      db.from("box_rules").select("box, max_weight_kg, volume, size_label, carrier").order("max_weight_kg")
    ]).then(function (r) {
      var bad = r.filter(function (x) { return x.error; })[0];
      if (bad) throw new Error(bad.error.message);
      var pname = {}, label = {}, parts = {};
      r[1].data.forEach(function (p) { pname[p.id] = p.name; });
      r[0].data.forEach(function (i) { label[i.id] = i.label; });
      r[2].data.forEach(function (c) { if (pname[c.product_id]) { (parts[c.item_id] = parts[c.item_id] || {})[pname[c.product_id]] = c.qty; } });
      var data = { items: [], names: {}, aliases: { naver: {}, idus: {} }, boxes: [] };
      r[0].data.forEach(function (i) {
        data.items.push({ label: i.label, kg: parseFloat(i.weight_kg), parts: parts[i.id] || null });
        [i.label, i.label.replace(/ /g, ""), i.label.replace(/-/g, "")].forEach(function (n) { if (n && !data.names[n]) data.names[n] = i.label; });
      });
      r[3].data.forEach(function (a) {
        var to = label[a.item_id]; if (!to) return;
        if (a.channel === "naver" || a.channel === "idus") data.aliases[a.channel][a.source_text.split(/\s+/).filter(Boolean).join(" ")] = to;
        else if (!data.names[a.source_text]) data.names[a.source_text] = to;
      });
      r[4].data.forEach(function (b) { data.boxes.push([b.box, parseFloat(b.max_weight_kg), b.volume, b.size_label, b.carrier === "post" ? "우체국" : "CJ"]); });
      return data;
    });
  }
  // 주문을 서버에 남기고 읽는 길. 쓰기는 서버 함수 둘(save_orders · save_tracking)로만 한다: 한 묶음이 통째로 들어가거나 통째로 안 들어간다.
  function ordersApi() {
    function ok(r) {
      if (r.error) {
        // 서버 함수가 아직 없을 때(관리자가 SQL 을 넣기 전)의 안내
        if (r.error.code === "PGRST202" || /Could not find the function/i.test(r.error.message || "")) throw new Error("서버에 이 기능이 아직 준비되지 않았습니다. 관리자가 준비를 마친 뒤에 쓸 수 있습니다.");
        throw new Error(r.error.message);
      }
      return r.data;
    }
    return {
      save: function (shipDate, rows) { return db.rpc("save_orders", { p_ship_date: shipDate, p_orders: rows }).then(ok); },
      saveTracking: function (rows) { return db.rpc("save_tracking", { p_rows: rows }).then(ok); },
      pending: function () {
        return db.from("orders").select("channel, channel_order_no, recipient_name, phone").is("tracking_no", null).order("id").limit(2000).then(ok)
          .then(function (d) { return d.map(function (r) { return { channel: r.channel, order_no: r.channel_order_no, name: r.recipient_name, phone: r.phone || "" }; }); });
      },
      // 저장한 주문 하나를 고치려고 읽는다(품목 줄까지)
      one: function (channel, orderNo) {
        return db.from("orders").select("id, channel, channel_order_no, recipient_name, phone, zip, address, message, order_amount, grade, gift, tracking_no, updated_at")
          .eq("channel", channel).eq("channel_order_no", orderNo).limit(1).then(ok).then(function (d) {
            if (!d.length) throw new Error("그 주문을 찾지 못했습니다. 새로 고친 뒤 다시 해 주세요.");
            var o = d[0];
            return Promise.all([db.from("order_lines").select("source_product, item_id, qty").eq("order_id", o.id).order("id").then(ok), db.from("items").select("id, label").then(ok)]).then(function (r) {
              var label = {}; r[1].forEach(function (i) { label[i.id] = i.label; });
              return { channel: o.channel, orderNo: o.channel_order_no, name: o.recipient_name, phone: o.phone || "", zip: o.zip || "", addr: o.address, memo: o.message || "",
                amount: o.order_amount, grade: o.grade || "", gift: o.gift, tracking_no: o.tracking_no, seen: o.updated_at || null,
                lines: r[0].map(function (l) { return { src: l.source_product, label: label[l.item_id] || "", qty: l.qty }; }) };
            });
          });
      },
      // 저장하려는 주문 가운데 서버에 이미 있는 것을 품목 줄까지 읽는다(저장 전에 견주어 보려고). keys = [{channel, orderNo}]
      many: function (keys) {
        var want = {}, nos = [], chunks = [];
        keys.forEach(function (k) { if (!want["|" + k.orderNo]) { want["|" + k.orderNo] = 1; nos.push(k.orderNo); } want[k.channel + "|" + k.orderNo] = 1; });
        for (var i = 0; i < nos.length; i += 100) chunks.push(nos.slice(i, i + 100));
        return Promise.all(chunks.map(function (c) {
          return db.from("orders").select("id, batch_id, channel, channel_order_no, recipient_name, phone, zip, address, message, tracking_no, updated_at").in("channel_order_no", c).then(ok);
        })).then(function (parts) {
          var rows = [], ids = [], idChunks = [], bids = [];
          parts.forEach(function (d) { d.forEach(function (o) { if (want[o.channel + "|" + o.channel_order_no]) { rows.push(o); ids.push(o.id); if (bids.indexOf(o.batch_id) < 0) bids.push(o.batch_id); } }); });
          if (!rows.length) return [];
          for (var j = 0; j < ids.length; j += 100) idChunks.push(ids.slice(j, j + 100));
          return Promise.all([
            Promise.all(idChunks.map(function (c) { return db.from("order_lines").select("order_id, source_product, item_id, qty").in("order_id", c).order("id").then(ok); })),
            db.from("items").select("id, label").then(ok),
            db.from("batches").select("id, ship_date").in("id", bids).then(ok)
          ]).then(function (r) {
            var label = {}, dateOf = {}, lines = {};
            r[1].forEach(function (i) { label[i.id] = i.label; });
            r[2].forEach(function (b) { dateOf[b.id] = b.ship_date; });
            r[0].forEach(function (d) { d.forEach(function (l) { (lines[l.order_id] = lines[l.order_id] || []).push({ src: l.source_product, label: label[l.item_id] || "", qty: l.qty }); }); });
            return rows.map(function (o) {
              return { channel: o.channel, orderNo: o.channel_order_no, name: o.recipient_name, phone: o.phone || "", zip: o.zip || "", addr: o.address, memo: o.message || "",
                tracking_no: o.tracking_no, seen: o.updated_at || null, ship_date: dateOf[o.batch_id] || "", lines: lines[o.id] || [] };
            });
          });
        });
      },
      // 「둘 다 저장」 때 쓸 번호를 고르려고, 같은 주문번호 뒤에 -2, -3 … 이 붙어 이미 저장된 번호들을 읽는다
      copies: function (channel, orderNo) {
        return db.from("orders").select("channel_order_no").eq("channel", channel).like("channel_order_no", orderNo + "-%").limit(200).then(ok)
          .then(function (d) { return d.map(function (r) { return r.channel_order_no; }); });
      },
      edit: function (channel, orderNo, order, seen) { return db.rpc("edit_order", { p_channel: channel, p_order_no: orderNo, p_order: order, p_seen: seen }).then(ok); },
      remove: function (channel, orderNo) { return db.rpc("delete_order", { p_channel: channel, p_order_no: orderNo }).then(ok); },
      // 발송일 기간 안의 저장된 주문(저장된 주문 탭 · 건별주문 송장 목록). 서버는 한 번에 1000줄까지만 주므로 나눠 읽는다.
      range: function (from, to) {
        return db.from("batches").select("id, ship_date").gte("ship_date", from).lte("ship_date", to).order("ship_date", { ascending: false }).limit(200).then(ok).then(function (bs) {
          if (!bs.length) return [];
          var dateOf = {}, all = [];
          bs.forEach(function (b) { dateOf[b.id] = b.ship_date; });
          function page(n) {
            return db.from("orders").select("batch_id, channel, channel_order_no, recipient_name, buyer_name, phone, zip, address, message, label_text, box, carrier, grade, gift, tracking_no")
              .in("batch_id", bs.map(function (b) { return b.id; })).order("id", { ascending: false }).range(n * 1000, n * 1000 + 999).then(ok).then(function (d) {
                all = all.concat(d);
                return d.length === 1000 && n < 9 ? page(n + 1) : all;
              });
          }
          return page(0).then(function (d) {
            return d.map(function (r) { return { ship_date: dateOf[r.batch_id], channel: r.channel, order_no: r.channel_order_no, name: r.recipient_name, buyer: r.buyer_name || "", phone: r.phone || "", zip: r.zip || "", address: r.address || "", memo: r.message || "",
              label: r.label_text, box: r.box, carrier: r.carrier, grade: r.grade || "", gift: r.gift || "", tracking_no: r.tracking_no }; });
          });
        });
      }
    };
  }
  // 발송 준비표가 읽는 길: 제품 낱개 수와 박스 수만 센다. 받는 분 이름·연락처·주소는 읽지 않는다.
  function prepApi() {
    function ok(r) { if (r.error) throw new Error(r.error.message); return r.data; }
    function chunks(ids, fn) { // 주문 번호를 200개씩 나눠 묻는다(주소 길이 한도)
      var parts = []; for (var i = 0; i < ids.length; i += 200) parts.push(ids.slice(i, i + 200));
      return Promise.all(parts.map(fn)).then(function (rs) { return [].concat.apply([], rs); });
    }
    return {
      batches: function () { return db.from("batches").select("id, ship_date").order("ship_date", { ascending: false }).limit(60).then(ok); },
      load: function (batchId) {
        return Promise.all([
          db.from("products").select("id, name, shelf_days").eq("active", true).order("id").then(ok),
          db.from("item_components").select("item_id, product_id, qty").then(ok),
          db.from("box_rules").select("box").order("max_weight_kg").then(ok),
          db.from("orders").select("id, box, gift").eq("batch_id", batchId).limit(5000).then(ok)
        ]).then(function (r) {
          return chunks(r[3].map(function (o) { return o.id; }), function (ids) { return db.from("order_lines").select("item_id, qty").in("order_id", ids).limit(10000).then(ok); }).then(function (lines) {
            var pname = {}, counts = {}, boxCount = {}, giftCount = {};
            r[3].forEach(function (o) { if (o.gift) giftCount[o.gift] = (giftCount[o.gift] || 0) + 1; });
            r[0].forEach(function (p) { pname[p.id] = p.name; });
            lines.forEach(function (l) { r[1].forEach(function (c) { if (c.item_id === l.item_id && pname[c.product_id]) counts[pname[c.product_id]] = (counts[pname[c.product_id]] || 0) + c.qty * l.qty; }); });
            r[3].forEach(function (o) { boxCount[o.box || ""] = (boxCount[o.box || ""] || 0) + 1; });
            return { products: r[0].map(function (p) { return { name: p.name, shelf_days: p.shelf_days }; }), counts: counts, boxes: r[2].map(function (b) { return b.box; }), boxCount: boxCount, giftCount: giftCount, orders: r[3].length };
          });
        });
      }
    };
  }
  drawTitle(); preBar();
  function draw() {
    PAGE = route().page; drawTitle();
    if (!member) return;
    drawNav();
    if (PAGE === "home") { if (!document.querySelector(".doors")) homeView(); return; }
    if (!canPage(PAGE)) {
      show([el("section", { class: "panel center" }, [el("h2", { text: "이 화면을 볼 권한이 없습니다" }), el("p", { class: "hint", text: "필요하면 관리자에게 알려 주세요." }), el("div", { class: "row" }, [el("a", { class: "button", href: pageHref("home"), text: "홈으로" })])])]);
      return;
    }
    if (PAGE === "buy") {
      if (!buy) { buy = el("div", { class: "board buy" }); window.HanetteBuy(buy, db, { name: member.name, isOwner: member.role === "owner", userId: userId }); }
      if (!buy.isConnected) show([buy]);
      return;
    }
    if (PAGE === "board") {
      if (!board) { board = el("div", { class: "board" }); window.HanetteBoard(board, db, { name: member.name, isOwner: member.role === "owner" }); }
      if (!board.isConnected) show([board]);
      return;
    }
    if (PAGE === "products") {
      if (!prods) { prods = el("div", { class: "products" }); window.HanetteProducts(prods, db); }
      if (!prods.isConnected) show([prods]);
      return;
    }
    if (PAGE === "stock" || PAGE === "admin") {
      var holder = PAGE === "stock" ? stock : admin;
      if (!holder) {
        holder = el("div", { class: PAGE });
        if (PAGE === "stock") { stock = holder; window.HanetteStock(holder, db, { can: can, isOwner: member.role === "owner" }); }
        else { admin = holder; window.HanetteAdmin(holder, db, { userId: userId }); }
      }
      if (!holder.isConnected) show([holder]);
      return;
    }
    if (PAGE === "orders") {
      // 붙여 넣은 내용은 이 화면 안에서만 계산한다. 서버로 보내거나 저장하지 않는다.
      if (!orders) {
        var box = el("div", { class: "orders" }, [el("p", { class: "hint", role: "status", text: "제품 목록을 불러오는 중입니다." })]);
        orders = el("div", { style: "display:flex;flex-direction:column;gap:16px" }, [
          box
        ]);
        loadProductData().then(function (data) {
          box.textContent = "";
          if (!data.items.length) {
            box.appendChild(el("section", { class: "panel" }, [
              el("h2", { text: "제품 목록이 아직 서버에 없습니다" }),
              el("p", { class: "hint", text: "제품과 무게, 사이트별 상품명을 서버에 한 번 넣어야 이 화면을 쓸 수 있습니다. 관리자에게 알려 주세요." })]));
            return;
          }
          var api = ordersApi(); api.prep = prepApi();   // 발송 준비표는 주문 취합의 탭이다
          window.HanetteOrders(box, data, api);
        }, function (e) {
          box.textContent = "";
          box.appendChild(el("p", { class: "warn", role: "alert", text: "제품 목록을 불러오지 못했습니다: " + (e && e.message ? e.message : e) }));
        });
      }
      if (!orders.isConnected) show([orders]);
      return;
    }
    if (!manual) { manual = window.HanetteManual(db, { isOwner: member.role === "owner" }); manual.load(); }
    manual.setRoute(tab());
    if (!manualWrap || manualWrap.lastChild !== manual.node) {
      manualTabs = el("div", { class: "tabs", role: "navigation", "aria-label": "업무 매뉴얼 화면" });
      manualWrap = el("div", { class: "tabwrap manualwrap" }, [manualTabs, manual.node]);
    }
    drawManualTabs();
    if (!manualWrap.isConnected) show([manualWrap]);
  }
  window.addEventListener("hashchange", draw);

  var stage = "";     // "" | "in"

  function signedIn(session) {
    if (userId === session.user.id && member) return; // 토큰 갱신 때마다 화면을 다시 그리지 않는다
    userId = session.user.id; member = null; rules = null; manual = null; orders = null; stock = null; admin = null; prods = null; board = null; buy = null; stage = "";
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
      if (!r.data) {
        status.textContent = "로그인은 되었지만 구성원으로 등록되어 있지 않습니다. 관리자에게 등록을 부탁해 주세요."; return;
      }
      // 화면별 권한을 읽는다. 표가 아직 없으면(서버 준비 전) 전처럼 구성원이면 다 쓴다.
      db.from("access_rules").select("key, staff").then(function (a) {
        rules = null;
        if (!a.error) { rules = {}; a.data.forEach(function (x) { rules[x.key] = !!x.staff; }); }
        member = r.data;
        drawWho(member.name + " · " + (member.role === "owner" ? "관리자" : "직원"), whoEmail);
        draw();
      });
    });
  }
  function signedOut() { dropBar(); userId = null; member = null; rules = null; manual = null; orders = null; stock = null; admin = null; prods = null; board = null; buy = null; stage = ""; drawNav(); loginView(); }

  db.auth.onAuthStateChange(function (event, session) {
    // 콜백 안에서 바로 다른 요청을 보내면 멈출 수 있어 한 박자 늦춘다
    setTimeout(function () { if (session) signedIn(session); else signedOut(); }, 0);
  });
})();
