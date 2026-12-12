// 하네뜨 백오피스 · 구매 요청 (직원까지 쓴다)
// 살 것을 한 줄씩 올린다 → 관리자 컨펌 → 구매 체크 → 수령 체크. 날짜는 서버가 찍는다. 화면 글자는 모두 textContent 로 넣는다.
window.HanetteBuy = function (box, db, opts) {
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
  var items = null, filter = "open", draft = { item: "", note: "" }, editId = null, edit = { item: "", note: "" };
  var note = "", bad = false, err = "", missing = false, busy = false, armed = null;
  function ok(r) { if (r.error) throw r.error; return r.data; }
  function fail(e) { return e && e.message ? e.message : String(e); }
  function say(text, isBad) { note = text; bad = !!isBad; }
  function day(s) { if (!s) return ""; var d = new Date(s); if (isNaN(d)) return ""; function z(n) { return (n < 10 ? "0" : "") + n; } return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()); }
  function load() {
    return db.from("buy_items").select("id, item, note, author, user_id, confirmed, confirmed_at, bought, bought_at, received, received_at, created_at").order("id", { ascending: false }).limit(1000).then(ok)
      .then(function (r) { items = r; err = ""; missing = false; },
        function (e) { var m = fail(e); if (/Could not find|does not exist|schema cache/i.test(m)) missing = true; else err = m; });
  }
  function run(q, done) {
    busy = true; render();
    q.then(ok).then(function () { return load(); }).then(function () { busy = false; done(); render(); },
      function (e) { busy = false; say("하지 못했습니다: " + (/row-level security/i.test(fail(e)) ? "이 계정으로는 할 수 없습니다." : fail(e)), true); load().then(render); });
  }
  function mine(r) { return opts.isOwner || (!!opts.userId && r.user_id === opts.userId); }
  function add() {
    var t = draft.item.trim();
    if (!t) { say("품목을 넣어 주세요.", true); render(); return; }
    run(db.from("buy_items").insert({ item: t, note: draft.note.trim() }), function () { draft = { item: "", note: "" }; if (filter === "done") filter = "open"; say("「" + t + "」 을(를) 올렸습니다."); });
  }
  var WORD = { confirmed: "컨펌", bought: "구매", received: "수령" };
  function setFlag(r, key, v) {
    var p = {}; p[key] = v;
    run(db.from("buy_items").update(p).eq("id", r.id), function () { say("「" + r.item + "」 " + WORD[key] + (v ? " 체크했습니다." : " 체크를 풀었습니다.")); });
  }
  function saveEdit(r) {
    var p = { note: edit.note.trim() };
    if (mine(r)) { p.item = edit.item.trim(); if (!p.item) { say("품목을 넣어 주세요.", true); render(); return; } }
    run(db.from("buy_items").update(p).eq("id", r.id), function () { editId = null; say("고쳤습니다."); });
  }
  function bind(node, obj, key) { node.value = obj[key] || ""; node.addEventListener("input", function () { obj[key] = node.value; }); return node; }
  function flag(r, key, canDo) {
    var chk = el("input", { type: "checkbox", id: "buy-" + key + "-" + r.id, "aria-label": r.item + " " + WORD[key], disabled: busy || !canDo }); chk.checked = !!r[key];
    chk.addEventListener("change", function () { setFlag(r, key, chk.checked); });
    return el("td", { class: "flag" }, [el("label", { class: "check" }, [chk, el("span", { class: "hint", text: r[key] ? day(r[key + "_at"]) : "" })])]);
  }
  function rowView(r) {
    if (editId === r.id) {
      return el("tr", { id: "buy-row-" + r.id, class: "editing" }, [el("td", { colspan: "8" }, [
        el("div", { class: "field" }, [el("label", { for: "be-item", text: "품목" }), bind(el("input", { type: "text", id: "be-item", maxlength: "200", disabled: !mine(r), list: "buy-names" }), edit, "item")]),
        !mine(r) ? el("p", { class: "hint", text: "품목 이름은 올린 사람과 관리자만 고칠 수 있습니다. 비고는 누구나 고칠 수 있습니다." }) : null,
        el("div", { class: "field" }, [el("label", { for: "be-note", text: "비고 (남은 수량, 일부만 샀을 때 등)" }), bind(el("input", { type: "text", id: "be-note", maxlength: "1000" }), edit, "note")]),
        el("div", { class: "row" }, [el("button", { type: "button", class: "primary", id: "be-save", disabled: busy, text: "고친 내용 저장", onclick: function () { saveEdit(r); } }),
          el("button", { type: "button", text: "그만두기", onclick: function () { editId = null; render(); } })])])]);
    }
    var canDel = opts.isOwner || (mine(r) && !r.confirmed && !r.bought);
    return el("tr", { id: "buy-row-" + r.id, class: r.received ? "isdone" : "" }, [
      el("td", { class: "date", text: day(r.created_at) }),
      el("td", { class: "item", text: r.item }),
      el("td", { text: r.author || "" }),
      flag(r, "confirmed", opts.isOwner), flag(r, "bought", true), flag(r, "received", true),
      el("td", { class: "note", text: r.note || "" }),
      el("td", { class: "acts" }, [
        el("button", { type: "button", id: "buy-edit-" + r.id, disabled: busy, text: "고치기", onclick: function () { editId = r.id; edit = { item: r.item, note: r.note || "" }; armed = null; render(); } }),
        canDel ? el("button", { type: "button", id: "buy-del-" + r.id, class: armed === r.id ? "armed" : "quiet", disabled: busy, text: armed === r.id ? "정말 지우기" : "지우기",
          onclick: function () { if (armed !== r.id) { armed = r.id; render(); return; } armed = null; run(db.from("buy_items").delete().eq("id", r.id), function () { say("「" + r.item + "」 을(를) 지웠습니다."); }); } }) : null])]);
  }
  function render() {
    var keep = document.activeElement && document.activeElement.id;
    box.textContent = "";
    if (missing) { box.appendChild(el("section", { class: "panel" }, [el("h2", { text: "구매 요청이 아직 서버에 준비되지 않았습니다" }), el("p", { class: "hint", text: "서버 준비(SQL)를 마친 뒤에 쓸 수 있습니다." })])); return; }
    if (!items) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: err ? "warn" : "hint", role: "status", text: err ? "불러오지 못했습니다: " + err : "불러오는 중입니다." })])); return; }
    var seen = {}, names = [];
    items.forEach(function (r) { if (!seen[r.item]) { seen[r.item] = 1; names.push(r.item); } });
    var nOpen = items.filter(function (r) { return !r.received; }).length;
    var shown = items.filter(function (r) { return filter === "all" || (filter === "done") === !!r.received; });
    var seg = el("div", { class: "seg", role: "group", "aria-label": "보기" }, [["open", "진행 중 " + nOpen], ["done", "수령 완료 " + (items.length - nOpen)], ["all", "전체 " + items.length]].map(function (f) {
      return el("button", { type: "button", id: "buyfilter-" + f[0], class: filter === f[0] ? "on" : "", "aria-pressed": filter === f[0] ? "true" : "false", text: f[1], onclick: function () { filter = f[0]; render(); } });
    }));
    box.appendChild(el("datalist", { id: "buy-names" }, names.slice(0, 300).map(function (n) { return el("option", { value: n }); })));
    var itemIn = bind(el("input", { type: "text", id: "buy-item", maxlength: "200", list: "buy-names", autocomplete: "off" }), draft, "item");
    var noteIn = bind(el("input", { type: "text", id: "buy-note-in", maxlength: "1000" }), draft, "note");
    [itemIn, noteIn].forEach(function (n) { n.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.isComposing && !busy) add(); }); });
    box.appendChild(el("section", { class: "panel" }, [
      el("h2", { text: "살 것 올리기" }),
      el("div", { class: "addrow" }, [
        el("div", { class: "field grow" }, [el("label", { for: "buy-item", text: "품목 (전에 쓴 이름이 있으면 골라 주세요)" }), itemIn]),
        el("div", { class: "field grow" }, [el("label", { for: "buy-note-in", text: "비고 (남은 수량 등)" }), noteIn]),
        el("button", { type: "button", class: "primary", id: "buy-add", disabled: busy, text: "요청 올리기", onclick: add })]),
      el("p", { class: "hint", text: "입력일과 작성자는 자동으로 들어갑니다. 컨펌은 관리자만, 구매 · 수령 체크는 누구나 할 수 있습니다." })]));
    box.appendChild(el("section", { class: "panel" }, [
      el("div", { class: "row between" }, [el("h2", { text: "구매 목록" }), seg]),
      note ? el("p", { class: bad ? "warn" : "notice", role: "status", id: "buy-note", text: note }) : null,
      shown.length ? el("div", { class: "scroll" }, [el("table", { class: "buylist", id: "buy-table" }, [
        el("thead", null, [el("tr", null, ["입력일", "품목", "작성자", "컨펌", "구매", "수령", "비고", ""].map(function (h) { return el("th", { scope: "col", text: h }); }))]),
        el("tbody", null, shown.map(rowView))])])
        : el("p", { class: "hint", id: "buy-empty", text: filter === "open" ? "진행 중인 요청이 없습니다." : filter === "done" ? "수령 완료한 것이 없습니다." : "아직 요청이 없습니다." })]));
    var f = keep && document.getElementById(keep); if (f) f.focus();
  }
  render();
  load().then(render);
};
