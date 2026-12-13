// 하네뜨 백오피스 · 일반 주문 (docs/GENERAL-ORDERS-DESIGN.md)
// 전화 · 문자 · 쪽지로 받은 주문을 적는다(택배 주문 취합과 따로 선다). 탭 둘: 목록(#gorders/list) · 받기(#gorders/new).
// 받은 글을 붙여 넣으면 날짜 · 시각 · 전화 · 「이름 수량」 줄을 읽어 칸에 미리 채운다 — 사람이 고친 뒤 저장한다.
// 합계 · 올린 사람 · 고객 잇기는 서버가 한다(화면은 보내지 않는다). 화면 글자는 모두 textContent 로 넣는다.
window.HanetteUI.screen("gorders", "gorders", function (box, ctx) {
  "use strict";
  var db = ctx.db;
  var UI = window.HanetteUI, el = UI.el, ok = UI.ok, fail = UI.fail, won = UI.won;
  var HOWS = ["방문", "배달", "택배", "기타"], STATES = ["접수", "준비", "완료", "취소"];
  var COLS = "id, title, how, due_date, due_time, pack_date, contact_name, contact_phone, raw, note, amount, paid, status, author, user_id, created_at";
  var orders = null, lines = {}, prods = [], hideDone = false, editId = null;
  var note = "", bad = false, err = "", missing = false, busy = false;
  function blank() { return { raw: "", title: "", how: "방문", due_date: "", due_time: "", pack_date: "", contact_name: "", contact_phone: "", note: "", items: [{ name: "", qty: "", price: "" }] }; }
  var draft = blank();
  function say(text, isBad) { note = text; bad = !!isBad; }
  function z(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(d) { return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()); }
  function today() { return ymd(new Date()); }
  var WD = ["일", "월", "화", "수", "목", "금", "토"];
  function dayText(s) { if (!s) return ""; var p = s.split("-"), d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); return Number(p[1]) + "/" + Number(p[2]) + " (" + WD[d.getDay()] + ")"; }
  function digits(v) { return String(v || "").replace(/[^0-9]/g, ""); }
  function phoneText(v) { v = String(v || ""); return v.length === 11 ? v.slice(0, 3) + "-" + v.slice(3, 7) + "-" + v.slice(7) : v.length === 10 ? v.slice(0, 3) + "-" + v.slice(3, 6) + "-" + v.slice(6) : v; }
  function num(v) { v = String(v == null ? "" : v).replace(/,/g, "").trim(); return v !== "" && /^\d+(\.\d+)?$/.test(v) ? Number(v) : NaN; }

  // 받은 글 읽기(순수 함수): { due_date, due_time, phone, items: [{ name, qty, price }] }. 못 읽은 것은 "" · 빈 목록.
  // base = 오늘(Date). 해가 없는 날짜는 올해로 보되, 한 달 넘게 지난 날이면 내년으로 본다.
  function parse(text, base) {
    var out = { due_date: "", due_time: "", phone: "", items: [] }, m;
    text = String(text || "");
    m = /(?:^|[^0-9])(0\d{1,2})[\s.\-]?(\d{3,4})[\s.\-]?(\d{4})(?![0-9])/.exec(text);
    if (m) out.phone = m[1] + m[2] + m[3];
    var rest = m ? text.replace(m[0], " ") : text;
    function date(mon, day) {
      if (mon < 1 || mon > 12 || day < 1 || day > 31) return "";
      var d = new Date(base.getFullYear(), mon - 1, day);
      if (d.getMonth() !== mon - 1) return "";
      if (base.getTime() - d.getTime() > 31 * 86400000) d = new Date(base.getFullYear() + 1, mon - 1, day);
      return ymd(d);
    }
    if ((m = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(rest))) out.due_date = date(Number(m[1]), Number(m[2]));
    if (!out.due_date && (m = /(?:^|[^0-9])(\d{1,2})\s*[\/.]\s*(\d{1,2})(?![0-9])/.exec(rest))) out.due_date = date(Number(m[1]), Number(m[2]));
    if (!out.due_date && (m = /(?:^|[^0-9월])(\d{1,2})\s*일(?![가-힣])/.exec(rest))) {
      var dn = Number(m[1]), mo = base.getMonth() + 1;
      if (dn < base.getDate()) mo += 1;
      out.due_date = mo > 12 ? ymd(new Date(base.getFullYear() + 1, 0, dn)) : date(mo, dn);
    }
    if ((m = /(오전|오후)?\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분|\s*(반))?/.exec(rest))) {
      var h = Number(m[2]), mi = m[4] ? 30 : Number(m[3] || 0);
      if (m[1] === "오후" && h < 12) h += 12;
      if (m[1] === "오전" && h === 12) h = 0;
      if (h <= 23 && mi <= 59) out.due_time = z(h) + ":" + z(mi);
    } else if ((m = /(?:^|[^0-9])([0-2]?\d):([0-5]\d)(?![0-9])/.exec(rest))) {
      if (Number(m[1]) <= 23) out.due_time = z(Number(m[1])) + ":" + m[2];
    }
    var UNIT = "(?:개|병|통|세트|셋트|박스|팩|봉|줄|판|kg|g|L|l|ml)";
    rest.split(/\n/).forEach(function (line) {
      line = line.trim(); if (!line) return;
      var a = new RegExp("^(.+?)\\s+([\\d,]+)\\s*원\\s*[×xX*]\\s*(\\d+(?:\\.\\d+)?)\\s*" + UNIT + "?").exec(line);
      if (a && /[^\d\s]/.test(a[1])) { out.items.push({ name: a[1].trim(), qty: a[3], price: a[2].replace(/,/g, "") }); return; }
      var b = new RegExp("^(.+?)\\s*(\\d+(?:\\.\\d+)?)\\s*" + UNIT + "(?![가-힣A-Za-z])").exec(line);
      if (b && /[가-힣A-Za-z]/.test(b[1]) && !/[월일시]\s*$/.test(b[1].trim())) out.items.push({ name: b[1].trim().replace(/[\s\-·:,]+$/, ""), qty: b[2], price: "" });
    });
    return out;
  }

  var fresh = UI.latest();
  function load() {
    var mine = fresh();
    return Promise.all([
      db.from("gorders").select(COLS).order("due_date").limit(2000).then(ok),
      db.from("gorder_items").select("id, order_id, name, product_id, qty, unit_price, sort").order("sort").limit(20000).then(ok),
      // 제품 이름(품목 칸의 고르기 목록). 못 읽어도 주문은 받는다.
      db.from("products").select("id, name").order("name").then(ok).then(function (d) { return d || []; }, function () { return []; })])
      .then(function (r) {
        if (!mine()) return;
        orders = r[0] || []; lines = {}; (r[1] || []).forEach(function (x) { (lines[x.order_id] = lines[x.order_id] || []).push(x); });
        prods = r[2]; err = ""; missing = false;
      }, function (e) { if (!mine()) return; if (UI.notReady(e)) missing = true; else err = fail(e); });
  }
  function run(q, done) {
    busy = true; render();
    q.then(function () { return load(); }).then(function () { busy = false; done(); render(); },
      function (e) { busy = false; say("하지 못했습니다: " + UI.why(e), true); load().then(render); });
  }
  function itemsText(id) {
    return (lines[id] || []).map(function (x) { return x.name + " " + Number(x.qty); }).join(" · ");
  }
  function bind(input, obj, key) { input.value = obj[key] == null ? "" : obj[key]; input.addEventListener("input", function () { obj[key] = input.value; }); input.addEventListener("change", function () { obj[key] = input.value; }); return input; }

  function fill() {
    var p = parse(draft.raw, new Date()), n = 0;
    if (p.due_date) { draft.due_date = p.due_date; n++; }
    if (p.due_time) { draft.due_time = p.due_time; n++; }
    if (p.phone) { draft.contact_phone = p.phone; n++; }
    if (p.items.length) { draft.items = p.items.map(function (x) { return { name: x.name, qty: x.qty, price: x.price }; }); n += p.items.length; }
    say(n ? "읽어서 채웠습니다. 틀린 곳을 고친 뒤 저장해 주세요." : "읽을 수 있는 날짜 · 시각 · 전화 · 품목이 없습니다. 칸에 직접 적어 주세요.", !n);
    render();
  }
  function save() {
    if (busy) return;
    var its = draft.items.filter(function (x) { return String(x.name).trim() || String(x.qty).trim() || String(x.price).trim(); });
    if (!draft.due_date) { say("전달하는 날을 넣어 주세요.", true); render(); return; }
    if (!its.length) { say("품목을 한 줄 이상 넣어 주세요.", true); render(); return; }
    var rows = [], wrong = "";
    its.forEach(function (x, i) {
      var name = String(x.name).trim(), q = num(x.qty), pr = String(x.price).trim() === "" ? null : num(x.price);
      if (!name) wrong = wrong || (i + 1) + "째 줄의 품목 이름을 넣어 주세요.";
      else if (!(q > 0)) wrong = wrong || "「" + name + "」의 수량은 0보다 큰 숫자로 넣어 주세요.";
      else if (pr !== null && !(pr >= 0 && Math.floor(pr) === pr)) wrong = wrong || "「" + name + "」의 낱개 값은 원 단위 숫자로 넣어 주세요.";
      var hit = prods.filter(function (p) { return p.name === name; })[0];
      rows.push({ name: name.slice(0, 200), product_id: hit ? hit.id : null, qty: q, unit_price: pr, sort: i });
    });
    if (wrong) { say(wrong, true); render(); return; }
    var phone = digits(draft.contact_phone);
    if (phone.length > 15) { say("전화는 숫자 15자리까지입니다.", true); render(); return; }
    if (draft.due_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.due_time)) { say("시각은 10:30 꼴로 넣어 주세요.", true); render(); return; }
    var row = { title: draft.title.trim().slice(0, 100), how: draft.how, due_date: draft.due_date, due_time: draft.due_time || "", pack_date: draft.pack_date || null,
      contact_name: draft.contact_name.trim().slice(0, 100), contact_phone: phone, raw: draft.raw.slice(0, 4000), note: draft.note.trim().slice(0, 1000) };
    var was = editId, label = row.title || rows[0].name;
    function put(id) { return db.from("gorder_items").insert(rows.map(function (x) { return Object.assign({ order_id: id }, x); })).then(ok); }
    var q = was
      ? db.from("gorders").update(row).eq("id", was).select("id").then(ok).then(function (r) { if (!r || !r.length) throw new Error("이 주문을 찾지 못했습니다. 지워졌을 수 있습니다."); })
          .then(function () { return db.from("gorder_items").delete().eq("order_id", was).then(ok); }).then(function () { return put(was); })
      : db.from("gorders").insert(row).select("id").single().then(ok).then(function (o) { return put(o.id); });
    run(q, function () { draft = blank(); editId = null; say("「" + label + "」 " + (was ? "고쳤습니다." : "받았습니다.")); location.hash = window.HanetteRoute.href("gorders", "list"); });
  }
  function openEdit(o) {
    editId = o.id; note = "";
    draft = { raw: o.raw || "", title: o.title || "", how: o.how || "방문", due_date: o.due_date || "", due_time: o.due_time || "", pack_date: o.pack_date || "", contact_name: o.contact_name || "", contact_phone: o.contact_phone || "", note: o.note || "",
      items: (lines[o.id] || []).map(function (x) { return { name: x.name, qty: String(Number(x.qty)), price: x.unit_price == null ? "" : String(x.unit_price) }; }) };
    if (!draft.items.length) draft.items = [{ name: "", qty: "", price: "" }];
    if (window.HanetteRoute.tab("gorders") === "new") render(); else location.hash = window.HanetteRoute.href("gorders", "new");
  }
  function cancelEdit() { draft = blank(); editId = null; note = ""; location.hash = window.HanetteRoute.href("gorders", "list"); }

  function newView(into) {
    var rawIn = bind(el("textarea", { id: "go-raw", rows: "5", maxlength: "4000", placeholder: "문자나 쪽지 내용을 그대로 붙여 넣으세요" }), draft, "raw");
    var howSel = el("select", { id: "go-how" }, HOWS.map(function (h) { return el("option", { value: h, text: h }); })); bind(howSel, draft, "how");
    var dl = el("datalist", { id: "go-prods" }, prods.slice(0, 500).map(function (p) { return el("option", { value: p.name }); }));
    var itemRows = draft.items.map(function (x, i) {
      return el("div", { class: "goitem" }, [
        bind(el("input", { type: "text", id: "go-item-" + i, class: "gi-name", maxlength: "200", list: "go-prods", autocomplete: "off", placeholder: "품목", "aria-label": (i + 1) + "째 품목 이름" }), x, "name"),
        bind(el("input", { type: "text", id: "go-qty-" + i, class: "gi-qty", inputmode: "decimal", maxlength: "12", placeholder: "수량", "aria-label": (i + 1) + "째 수량" }), x, "qty"),
        bind(el("input", { type: "text", id: "go-price-" + i, class: "gi-price", inputmode: "numeric", maxlength: "9", placeholder: "낱개 값(원)", "aria-label": (i + 1) + "째 낱개 값" }), x, "price"),
        el("button", { type: "button", class: "quiet", id: "go-item-del-" + i, "aria-label": (i + 1) + "째 줄 지우기", text: "×", disabled: draft.items.length < 2, onclick: function () { draft.items.splice(i, 1); render(); } })]);
    });
    into.appendChild(el("div", { class: "inner" }, [
      el("h2", { text: "받은 글 붙여넣기" }),
      rawIn,
      el("div", { class: "row" }, [el("button", { type: "button", id: "go-fill", text: "읽어서 채우기", onclick: fill }),
        el("span", { class: "hint", text: "날짜 · 시각 · 전화 · 「이름 수량」 줄을 읽습니다. 사진 쪽지는 보고 아래 칸에 적어 주세요." })])]));
    into.appendChild(el("div", { class: "inner" }, [
      el("h2", { text: editId ? "주문 고치기" : "주문 적기" }),
      UI.note("go-note", note, bad),
      dl,
      el("div", { class: "goform" }, [
        UI.field("한 줄 이름 (받는 곳 · 행사 이름. 사람 이름은 연락 이름 칸에)", bind(el("input", { type: "text", id: "go-title", maxlength: "100" }), draft, "title"), "wide"),
        UI.field("받는 길", howSel),
        UI.field("전달하는 날 (꼭)", bind(el("input", { type: "date", id: "go-due" }), draft, "due_date")),
        UI.field("시각", bind(el("input", { type: "time", id: "go-time" }), draft, "due_time")),
        UI.field("포장하는 날 (전달하는 날과 다르면)", bind(el("input", { type: "date", id: "go-pack" }), draft, "pack_date")),
        UI.field("연락 이름", bind(el("input", { type: "text", id: "go-name", maxlength: "100", autocomplete: "off" }), draft, "contact_name")),
        UI.field("전화 (숫자만 남깁니다)", bind(el("input", { type: "tel", id: "go-phone", maxlength: "20", inputmode: "tel", autocomplete: "off" }), draft, "contact_phone"))]),
      el("div", { class: "goitems", id: "go-items" }, [el("p", { class: "golabel", text: "품목 (이름 · 수량 · 낱개 값은 몰라도 됨)" })].concat(itemRows).concat([
        el("div", { class: "row" }, [el("button", { type: "button", id: "go-item-add", text: "줄 더하기", onclick: function () { draft.items.push({ name: "", qty: "", price: "" }); render(); var f = document.getElementById("go-item-" + (draft.items.length - 1)); if (f) f.focus(); } })])])),
      UI.field("메모", bind(el("textarea", { id: "go-memo", rows: "2", maxlength: "1000" }), draft, "note"), "wide"),
      el("div", { class: "row goacts" }, [
        el("button", { type: "button", class: "primary", id: "go-save", disabled: busy, text: busy ? "저장하는 중…" : editId ? "고친 내용 저장" : "주문 저장", onclick: save }),
        editId ? el("button", { type: "button", id: "go-cancel", disabled: busy, text: "고치기 그만", onclick: cancelEdit }) : null,
        el("span", { class: "hint", text: "합계 · 올린 사람은 서버가 적습니다." })])]));
  }

  function rowView(o) {
    var done = o.status === "완료" || o.status === "취소";
    var st = el("select", { id: "go-status-" + o.id, "aria-label": "상태", disabled: busy }, STATES.map(function (s) { return el("option", { value: s, text: s }); }));
    st.value = o.status;
    st.addEventListener("change", function () { var v = st.value; run(db.from("gorders").update({ status: v }).eq("id", o.id).then(ok), function () { say("상태를 「" + v + "」(으)로 바꿨습니다."); }); });
    var paid = el("input", { type: "checkbox", id: "go-paid-" + o.id, disabled: busy }); paid.checked = !!o.paid;
    paid.addEventListener("change", function () { var v = paid.checked; run(db.from("gorders").update({ paid: v }).eq("id", o.id).then(ok), function () { say(v ? "결제 체크했습니다." : "결제 체크를 풀었습니다."); }); });
    var canDel = ctx.isOwner || (o.user_id === ctx.userId && o.status === "접수");
    var label = o.title || ((lines[o.id] || [])[0] || {}).name || "주문";
    return el("tr", { id: "go-row-" + o.id, class: (done ? "isdone " : "") + (o.status === "취소" ? "iscancel" : "") }, [
      el("td", { class: "when" }, [el("span", { class: "d", text: dayText(o.due_date) }), el("span", { class: "t", text: o.due_time || "" }),
        o.pack_date && o.pack_date !== o.due_date ? el("span", { class: "sub", text: "포장 " + dayText(o.pack_date) }) : null]),
      el("td", { class: "what" }, [el("span", { class: "ttl", text: (o.title || "(이름 없음)") + " · " + o.how }), el("span", { class: "sub", text: itemsText(o.id) }), o.note ? el("span", { class: "sub", text: o.note }) : null]),
      el("td", { class: "amt", text: o.amount ? won(o.amount) : "" }),
      el("td", { class: "who" }, [el("span", { text: o.contact_name || "" }), o.contact_phone ? el("a", { class: "sub", href: "tel:" + o.contact_phone, text: phoneText(o.contact_phone) }) : null]),
      el("td", { class: "st" }, [st]),
      el("td", { class: "pay" }, [el("label", { class: "check" }, [paid, el("span", { class: "hint", text: o.paid ? "결제됨" : "" })])]),
      el("td", { class: "acts" }, [
        el("button", { type: "button", id: "go-edit-" + o.id, disabled: busy, text: "고치기", onclick: function () { openEdit(o); } }),
        canDel ? UI.confirmButton("지우기", "정말 지우기", function () {
          run(db.from("gorders").delete().eq("id", o.id).select("id").then(ok).then(function (r) { if (!r || !r.length) throw new Error("지우지 못했습니다. 이미 준비에 들어간 주문은 관리자만 지울 수 있습니다."); }), function () { say("「" + label + "」 을(를) 지웠습니다."); });
        }, { id: "go-del-" + o.id, disabled: busy }) : null])]);
  }
  function listView(into) {
    var t = today();
    var shown = orders.filter(function (o) { return !hideDone || (o.status !== "완료" && o.status !== "취소"); });
    var ahead = shown.filter(function (o) { return o.due_date >= t; }).sort(function (a, b) { return a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : (a.due_time || "99") < (b.due_time || "99") ? -1 : (a.due_time || "99") > (b.due_time || "99") ? 1 : a.id - b.id; });
    var past = shown.filter(function (o) { return o.due_date < t; }).sort(function (a, b) { return a.due_date > b.due_date ? -1 : a.due_date < b.due_date ? 1 : b.id - a.id; });
    var nOpen = orders.filter(function (o) { return o.status === "접수" || o.status === "준비"; }).length;
    var hide = el("input", { type: "checkbox", id: "go-hide-done" }); hide.checked = hideDone;
    hide.addEventListener("change", function () { hideDone = hide.checked; render(); });
    var rows = ahead.concat(past);
    into.appendChild(el("div", { class: "inner" }, [
      el("div", { class: "row between" }, [el("h2", { text: "일반 주문" }),
        el("div", { class: "row" }, [el("span", { class: "hint", id: "go-count", text: "진행 중 " + nOpen + " · 끝남 " + (orders.length - nOpen) }), el("label", { class: "check" }, [hide, el("span", { text: "끝난 것 숨기기" })])])]),
      UI.note("go-note", note, bad),
      rows.length ? el("div", { class: "scroll" }, [el("table", { class: "golist list", id: "go-table" }, [
        el("thead", null, [el("tr", null, [["전달", "when"], ["주문", "what"], ["합계", "amt"], ["연락", "who"], ["상태", "st"], ["결제", "pay"], ["", "acts"]].map(function (h) { return el("th", { scope: "col", class: h[1], text: h[0] }); }))]),
        el("tbody", null, rows.map(rowView))])])
        : el("p", { class: "hint", id: "go-empty", text: orders.length ? "진행 중인 주문이 없습니다. 끝난 것은 숨겨 두었습니다." : "아직 받은 주문이 없습니다. 「받기」에서 적어 주세요." })]));
  }
  function render() {
    var view = window.HanetteRoute.tab("gorders") === "new" ? "new" : "list";
    var keep = document.activeElement && document.activeElement.id, pos = keep && document.activeElement.selectionStart;
    box.textContent = "";
    if (missing) { box.appendChild(UI.notReadyPanel("일반 주문이")); return; }
    if (!orders) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: err ? "warn" : "hint", role: "status", id: "go-loading", text: err ? "불러오지 못했습니다: " + err : "불러오는 중입니다." })])); return; }
    var into = el("section", { class: "panel tabbody" });
    box.appendChild(el("div", { class: "tabwrap" }, [UI.tabs("gorders", "일반 주문 화면", [["list", "목록 " + orders.length, "goview-list"], ["new", editId ? "고치기" : "받기", "goview-new"]], view), into]));
    if (view === "new") newView(into); else listView(into);
    var f = keep && document.getElementById(keep);
    if (f) { f.focus(); try { if (pos != null && f.setSelectionRange && /^(text|tel)$/.test(f.type || "text")) f.setSelectionRange(pos, pos); } catch (e) { /* 날짜 칸 등은 자리 지정이 없다 */ } }
  }
  window.addEventListener("hashchange", function () { if (box.isConnected) { if (window.HanetteRoute.tab("gorders") !== "new") note = note && !bad ? note : ""; render(); } });
  render();
  load().then(render);
  // 적던 것: 받기 칸에 적은 글 · 고치는 중인 주문
  function dirty() {
    return busy || !!editId || !!(draft.raw.trim() || draft.title.trim() || draft.due_date || draft.contact_name.trim() || String(draft.contact_phone).trim() || draft.note.trim()
      || draft.items.some(function (x) { return String(x.name).trim() || String(x.qty).trim() || String(x.price).trim(); }));
  }
  // 시험 · 다른 화면이 같은 읽기 규칙을 쓰도록 순수 함수를 내어 둔다
  window.HanetteGordersParse = parse;
  return { busy: dirty, show: function () { if (!dirty()) load().then(render); } };
});
