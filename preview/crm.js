// 하네뜨 백오피스 · 고객 (관리자만 · docs/GENERAL-ORDERS-DESIGN.md)
// 「출처 줄 ≠ 사람」: 주문은 먼저 들어오고(일반 주문 화면), 사람 잇기는 여기서 관리자가 누를 때 서버의 다리(crm_bridge)가 한다.
// 자동 잇기는 전화가 꼭 같은 것만. 손으로 잇기 · 떼기는 서버 함수(crm_assign · crm_unmerge)가 하고 기록(crm_merge_log)이 남는다.
// 화면 글자는 모두 textContent 로 넣는다. 합침 기록 탭에는 전화가 보이지 않는다.
window.HanetteUI.screen("crm", "board crm", function (box, ctx) {
  "use strict";
  var db = ctx.db;
  var UI = window.HanetteUI, el = UI.el, ok = UI.ok, fail = UI.fail, won = UI.won;
  var people = null, sources = [], log = [], orders = {}, view = "people";
  var openId = null, draft = null, find = "", pick = {};
  var note = "", bad = false, err = "", missing = false, busy = false;
  var KINDS = ["", "개인", "단체", "업체"];
  var WHY = { ignored: "전화가 없거나 쓸 수 없는 번호", rejected: "관리자가 뗌", pending: "아직 안 이음" };
  var ACT = { merge: "이음", unmerge: "뗌", create_canonical: "고객 만듦", reject: "거름" };
  var RULE = { phone_exact: "전화 일치", by_hand: "손으로" };
  function say(text, isBad) { note = text; bad = !!isBad; }
  // 전화는 숫자로만 들어 있다. 화면에 보일 때만 끊어 적는다.
  function tel(p) {
    p = String(p || ""); if (!p) return "";
    if (p.length === 11) return p.slice(0, 3) + "-" + p.slice(3, 7) + "-" + p.slice(7);
    if (p.length === 10) return p.slice(0, 3) + "-" + p.slice(3, 6) + "-" + p.slice(6);
    return p;
  }
  function z(n) { return (n < 10 ? "0" : "") + n; }
  function when(s) { if (!s) return ""; var d = new Date(s); if (isNaN(d)) return ""; return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + " " + z(d.getHours()) + ":" + z(d.getMinutes()); }
  function who(p) { return p ? (p.name || "이름 없음") : "(지워진 고객)"; }
  function byId(id) { return (people || []).filter(function (p) { return p.id === id; })[0] || null; }
  function queue() { return sources.filter(function (s) { return !s.deleted_at && WHY[s.merge_status]; }); }
  function mineOf(id) { return sources.filter(function (s) { return !s.deleted_at && s.canonical_id === id && s.merge_status === "merged"; }); }
  // 주문 읽기: 필요한 것만(안 이어진 줄 + 열어 둔 고객의 줄) · 200개씩 끊어서
  function loadOrders(list) {
    var ids = list.filter(function (s) { return s.source === "gorder" && /^[0-9]+$/.test(s.source_id); }).map(function (s) { return Number(s.source_id); });
    var parts = []; for (var i = 0; i < ids.length; i += 200) parts.push(ids.slice(i, i + 200));
    return Promise.all(parts.map(function (p) { return db.from("gorders").select("id, title, due_date, amount, status, contact_name").in("id", p).then(ok); }))
      .then(function (rs) { var m = {}; rs.forEach(function (r) { (r || []).forEach(function (o) { m[o.id] = o; }); }); return m; });
  }
  var fresh = UI.latest();
  function load() {
    var mine = fresh();
    return Promise.all([
      db.from("crm_people").select("id, phone, name, kind, org, note, total_orders, total_spend, last_order_date, merged_source_count").is("deleted_at", null).order("last_order_date", { ascending: false }).limit(2000).then(ok),
      db.from("crm_sources").select("id, source, source_id, name, merge_status, canonical_id, deleted_at").order("id", { ascending: false }).limit(5000).then(ok),
      db.from("crm_merge_log").select("id, canonical_id, source_row_id, action, actor, detail, created_at").order("id", { ascending: false }).limit(100).then(ok)])
      .then(function (r) {
        var live = r[1].filter(function (s) { return !s.deleted_at; });
        var need = live.filter(function (s) { return WHY[s.merge_status] || (openId != null && s.canonical_id === openId); });
        return loadOrders(need).then(function (m) {
          if (!mine()) return;
          people = r[0].slice().sort(function (a, b) { var x = a.last_order_date || "", y = b.last_order_date || ""; return x === y ? b.id - a.id : (x < y ? 1 : -1); });
          sources = r[1]; log = r[2]; orders = m; err = ""; missing = false;
          if (openId != null && !byId(openId)) { openId = null; draft = null; }
        });
      })
      .then(null, function (e) { if (!mine()) return; if (UI.notReady(e)) missing = true; else err = fail(e); });
  }
  function run(q, done) {
    busy = true; render();
    q.then(ok).then(function (d) { return load().then(function () { return d; }); }).then(function (d) { busy = false; done(d); render(); },
      function (e) { busy = false; say("하지 못했습니다: " + UI.why(e), true); load().then(render); });
  }
  function dirty() {
    var p = openId != null && byId(openId); if (!p || !draft) return false;
    return draft.name !== (p.name || "") || draft.kind !== (p.kind || "") || draft.org !== (p.org || "") || draft.note !== (p.note || "");
  }
  function bind(n, obj, key) { n.value = obj[key]; n.addEventListener("input", function () { obj[key] = n.value; }); n.addEventListener("change", function () { obj[key] = n.value; }); return n; }
  function bridge() {
    run(db.rpc("crm_bridge"), function (d) {
      d = d || {};
      say("주문에서 고객을 이었습니다: 새 줄 " + (d.new_sources || 0) + " · 새 고객 " + (d.new_people || 0) + " · 이은 것 " + (d.merged || 0) + " · 거른 것 " + (d.ignored || 0));
    });
  }
  function openPerson(p) {
    if (openId === p.id) { openId = null; draft = null; render(); return; }
    openId = p.id; draft = { name: p.name || "", kind: p.kind || "", org: p.org || "", note: p.note || "" }; note = "";
    load().then(render);
  }
  function savePerson(p) {
    var name = draft.name.trim();
    if (name.length > 100 || draft.org.trim().length > 100 || draft.note.length > 2000) { say("글이 너무 깁니다(이름 · 소속 100자, 메모 2000자).", true); render(); return; }
    run(db.from("crm_people").update({ name: name || null, kind: draft.kind, org: draft.org.trim(), note: draft.note.trim() }).eq("id", p.id), function () {
      var q = byId(p.id); if (q) draft = { name: q.name || "", kind: q.kind || "", org: q.org || "", note: q.note || "" };
      say("고객 정보를 저장했습니다.");
    });
  }
  function removePerson(p) {
    run(db.from("crm_people").update({ deleted_at: new Date().toISOString() }).eq("id", p.id), function () { openId = null; draft = null; say("고객을 지웠습니다. 주문은 그대로 있습니다."); });
  }
  function unmerge(s) { run(db.rpc("crm_unmerge", { p_source: s.id }), function () { say("주문 한 건을 이 고객에게서 뗐습니다. 「안 이어진 주문」에서 다시 이을 수 있습니다."); }); }
  function assign(s) {
    var pid = Number(pick[s.id] || 0);
    if (!pid) { say("이을 고객을 골라 주세요.", true); render(); return; }
    run(db.rpc("crm_assign", { p_source: s.id, p_person: pid }), function () { delete pick[s.id]; say("주문 한 건을 고객에게 이었습니다."); });
  }
  function th(list) { return el("thead", null, [el("tr", null, list.map(function (h) { return el("th", { scope: "col", class: h[1] || null, text: h[0] }); }))]); }
  function ordOf(s) { return orders[Number(s.source_id)] || null; }
  function detail(p) {
    var mine = mineOf(p.id).sort(function (a, b) { var x = (ordOf(a) || {}).due_date || "", y = (ordOf(b) || {}).due_date || ""; return x < y ? 1 : x > y ? -1 : b.id - a.id; });
    var nameIn = bind(el("input", { type: "text", id: "crm-name", maxlength: "100" }), draft, "name");
    var kindIn = bind(el("select", { id: "crm-kind" }, KINDS.map(function (k) { return el("option", { value: k, text: k || "(정하지 않음)" }); })), draft, "kind");
    var orgIn = bind(el("input", { type: "text", id: "crm-org", maxlength: "100" }), draft, "org");
    var noteIn = bind(el("textarea", { id: "crm-memo", rows: "3", maxlength: "2000" }), draft, "note");
    return UI.section("고객 상세 · " + who(p), el("button", { type: "button", class: "quiet", id: "crm-close", text: "닫기", onclick: function () { openId = null; draft = null; render(); } }), [
      el("div", { class: "editrow" }, [
        UI.field("이름", nameIn), UI.field("갈래", kindIn), UI.field("소속 (단체 · 업체 이름)", orgIn, "grow")]),
      UI.field("메모", noteIn),
      el("div", { class: "row" }, [
        el("button", { type: "button", class: "primary", id: "crm-save", disabled: busy, text: "저장", onclick: function () { savePerson(p); } }),
        el("span", { class: "hint", id: "crm-tel", text: p.phone ? "전화 " + tel(p.phone) + " (전화는 주문에서 오며 여기서 고치지 않습니다)" : "전화 없음" })]),
      el("h3", { text: "주문 " + mine.length + "건" }),
      mine.length ? el("div", { class: "tablewrap" }, [el("table", { class: "list crm-orders", id: "crm-orders" }, [
        th([["전달하는 날", "day"], ["한 줄 이름"], ["합계", "amt"], ["상태", "st"], ["", "acts"]]),
        el("tbody", null, mine.map(function (s) {
          var o = ordOf(s);
          return el("tr", { id: "crm-ord-" + s.id, class: o && o.status === "취소" ? "off" : null }, [
            el("td", { class: "day", text: o ? o.due_date || "" : "" }),
            el("td", { text: o ? o.title || "(이름 없음)" : "(주문을 읽지 못했습니다)" }),
            el("td", { class: "amt", text: o ? won(o.amount) : "" }),
            el("td", { class: "st", text: o ? o.status : "" }),
            el("td", { class: "acts" }, [UI.confirmButton("떼기", "정말 뗄까요?", function () { unmerge(s); }, { id: "crm-unmerge-" + s.id, disabled: busy })])]);
        }))])])
        : el("p", { class: "hint", id: "crm-orders-empty", text: "이어진 주문이 없습니다." }),
      el("div", { class: "row between" }, [
        el("p", { class: "hint", text: "고객을 지워도 주문은 지워지지 않습니다. 취소한 주문은 주문 수 · 합계에 넣지 않습니다." }),
        UI.confirmButton("고객 지우기", "정말 지울까요?", function () { removePerson(p); }, { id: "crm-del", cls: "quiet danger", disabled: busy })])
    ], "crm-detail");
  }
  function peopleView(into) {
    var q = find.trim().toLowerCase(), qd = q.replace(/[^0-9]/g, "");
    var shown = people.filter(function (p) {
      if (!q) return true;
      return (p.name || "").toLowerCase().indexOf(q) >= 0 || (p.org || "").toLowerCase().indexOf(q) >= 0 || (qd.length >= 2 && String(p.phone || "").slice(-qd.length) === qd);
    });
    var findIn = el("input", { type: "text", id: "crm-find", maxlength: "40", autocomplete: "off", placeholder: "이름 · 전화 뒷자리 · 소속" }); findIn.value = find;
    findIn.addEventListener("input", function () { find = findIn.value; render(); });
    into.appendChild(el("div", { class: "inner" }, [
      el("div", { class: "row between" }, [
        el("h2", { text: "고객 " + people.length + "명" }),
        el("button", { type: "button", class: "primary", id: "crm-bridge", disabled: busy, text: "주문에서 고객 잇기", onclick: bridge })]),
      el("p", { class: "hint", id: "crm-help", text: "전화가 꼭 같은 주문만 한 사람으로 잇습니다. 주문을 받은 뒤 이 단추를 눌러야 여기에 보입니다." }),
      UI.note("crm-note", note, bad),
      UI.field("찾기", findIn, "find"),
      shown.length ? el("div", { class: "tablewrap" }, [el("table", { class: "list crm-people", id: "crm-table" }, [
        th([["이름"], ["전화", "tel"], ["갈래", "kind"], ["소속", "org"], ["주문 수", "amt"], ["합계", "amt"], ["마지막 주문", "day"], ["", "acts"]]),
        el("tbody", null, shown.map(function (p) {
          return el("tr", { id: "crm-row-" + p.id, class: p.id === openId ? "open" : null }, [
            el("td", { class: "name", text: who(p) }),
            el("td", { class: "tel", text: tel(p.phone) }),
            el("td", { class: "kind", text: p.kind || "" }),
            el("td", { class: "org", text: p.org || "" }),
            el("td", { class: "amt", text: String(p.total_orders || 0) }),
            el("td", { class: "amt", text: won(p.total_spend || 0) }),
            el("td", { class: "day", text: p.last_order_date || "" }),
            el("td", { class: "acts" }, [el("button", { type: "button", class: "quiet", id: "crm-open-" + p.id, "aria-expanded": p.id === openId ? "true" : "false", text: p.id === openId ? "닫기" : "열기", onclick: function () { openPerson(p); } })])]);
        }))])])
        : el("p", { class: "hint", id: "crm-empty", text: people.length ? "찾는 고객이 없습니다." : "아직 고객이 없습니다. 「주문에서 고객 잇기」를 눌러 주세요." })]));
    var p = openId != null && byId(openId);
    if (p && draft) into.appendChild(detail(p));
  }
  function queueView(into) {
    var list = queue().slice(0, 200), total = queue().length;
    into.appendChild(el("div", { class: "inner" }, [
      el("h2", { text: "안 이어진 주문 " + total + "건" }),
      el("p", { class: "hint", text: "전화가 없거나 쓸 수 없는 번호라서 저절로 이어지지 않은 주문, 관리자가 뗀 주문입니다. 고객을 골라 손으로 이을 수 있습니다." + (total > list.length ? " (먼저 " + list.length + "건만 보입니다)" : "") }),
      UI.note("crm-note", note, bad),
      list.length ? el("div", { class: "tablewrap" }, [el("table", { class: "list crm-queue", id: "crm-queue" }, [
        th([["전달하는 날", "day"], ["한 줄 이름"], ["연락 이름", "who"], ["까닭", "why"], ["고객 고르기", "pick wide"]]),
        el("tbody", null, list.map(function (s) {
          var o = ordOf(s);
          var sel = el("select", { id: "crm-pick-" + s.id, "aria-label": "이을 고객" }, [el("option", { value: "", text: "(고객 고르기)" })].concat(people.map(function (p) {
            return el("option", { value: String(p.id), text: who(p) + (p.phone ? " · " + String(p.phone).slice(-4) : "") });
          })));
          sel.value = pick[s.id] || ""; sel.addEventListener("change", function () { pick[s.id] = sel.value; });
          return el("tr", { id: "crm-q-" + s.id, "data-status": s.merge_status }, [
            el("td", { class: "day", text: o ? o.due_date || "" : "" }),
            el("td", { text: o ? o.title || "(이름 없음)" : "" }),
            el("td", { class: "who", text: (o && o.contact_name) || s.name || "" }),
            el("td", { class: "why", text: WHY[s.merge_status] }),
            el("td", { class: "pick wide" }, [el("div", { class: "row" }, [sel, el("button", { type: "button", id: "crm-assign-" + s.id, disabled: busy || !people.length, text: "잇기", onclick: function () { assign(s); } })])])]);
        }))])])
        : el("p", { class: "hint", id: "crm-queue-empty", text: "안 이어진 주문이 없습니다." })]));
  }
  function logView(into) {
    var all = {}; (people || []).forEach(function (p) { all[p.id] = p; });
    into.appendChild(el("div", { class: "inner" }, [
      el("h2", { text: "합침 기록 (최근 " + log.length + "줄)" }),
      el("p", { class: "hint", text: "누가 무슨 규칙으로 잇고 뗐는지 남습니다. 전화는 여기에 적지 않습니다." }),
      log.length ? el("div", { class: "tablewrap" }, [el("table", { class: "list crm-log", id: "crm-log" }, [
        th([["때", "when"], ["무엇", "act"], ["누가", "who"], ["규칙", "rule"], ["고객"]]),
        el("tbody", null, log.map(function (g) {
          var rule = g.detail && g.detail.rule;
          return el("tr", null, [
            el("td", { class: "when", text: when(g.created_at) }),
            el("td", { class: "act", text: ACT[g.action] || g.action }),
            el("td", { class: "who", text: g.actor || "" }),
            el("td", { class: "rule", text: RULE[rule] || "" }),
            el("td", { text: g.canonical_id == null ? "" : who(all[g.canonical_id]) })]);
        }))])])
        : el("p", { class: "hint", id: "crm-log-empty", text: "아직 기록이 없습니다." })]));
  }
  function render() {
    var t = window.HanetteRoute.tab("crm"); view = t === "queue" || t === "log" ? t : "people";   // 화면 전환은 주소(#crm/queue)가 정한다
    var keep = document.activeElement && document.activeElement.id, pos = keep === "crm-find" ? document.activeElement.selectionStart : null;
    box.textContent = "";
    if (missing) { box.appendChild(UI.notReadyPanel("고객이")); return; }
    if (!people) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: err ? "warn" : "hint", role: "status", text: err ? "불러오지 못했습니다: " + err : "불러오는 중입니다." })])); return; }
    var into = el("section", { class: "panel tabbody" });
    box.appendChild(el("div", { class: "tabwrap" }, [UI.tabs("crm", "고객 화면", [["people", "고객 " + people.length, "crmview-people", true], ["queue", "안 이어진 주문 " + queue().length, "crmview-queue", true], ["log", "합침 기록", "crmview-log", true]], view), into]));
    if (view === "queue") queueView(into); else if (view === "log") logView(into); else peopleView(into);
    var f = keep && document.getElementById(keep); if (f) { f.focus(); if (pos != null && f.setSelectionRange) f.setSelectionRange(pos, pos); }
  }
  window.addEventListener("hashchange", function () { if (box.isConnected) { note = ""; render(); } });
  render(); load().then(render);
  return { busy: dirty, show: function () { if (!dirty()) { load().then(render); } } };
});
