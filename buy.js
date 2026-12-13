// 하네뜨 백오피스 · 구매 요청 (직원까지 쓴다)
// 품목은 서버의 품목 표(supplies)에 한 번만 있고 요청 줄이 그것을 가리킨다(재고 · 회계가 뒤에 같은 품목을 쓴다). 이름을 치면 서버가 찾아 잇거나 새로 만든다.
// 살 것을 한 줄씩 올린다 → 관리자 컨펌 → 구매 체크 → 수령 체크. 날짜는 서버가 찍는다. 화면 글자는 모두 textContent 로 넣는다.
window.HanetteUI.screen("buy", "board buy", function (box, ctx) {
  "use strict";
  var db = ctx.db, opts = ctx;
  var UI = window.HanetteUI, el = UI.el, ok = UI.ok, fail = UI.fail, won = UI.won;
  var items = null, sups = [], supBy = {}, view = "list", hideDone = false, draft = { item: "", qty: "", note: "", link: "" }, hasLink = false, editId = null, edit = { item: "", qty: "", amount: "", note: "", link: "" }, sdraft = {};
  var KINDS = ["", "원재료", "병·포장재", "소모품", "기타"];
  var note = "", bad = false, err = "", missing = false, busy = false, armed = null;
  function say(text, isBad) { note = text; bad = !!isBad; }
  var into = null;   // 탭 몸통(그릴 때마다 새로 짓는다)
  function day(s) { if (!s) return ""; var d = new Date(s); if (isNaN(d)) return ""; function z(n) { return (n < 10 ? "0" : "") + n; } return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()); }
  var COLS = "id, supply_id, item, qty, amount, note, author, user_id, confirmed, confirmed_at, bought, bought_at, received, received_at, created_at";
  // 구매 링크: http(s) 주소만 받는다. 앞머리 없이 치면 https:// 를 붙인다. 빈칸은 "", 주소가 아니면 undefined
  function linkOf(v) {
    v = String(v || "").trim(); if (!v) return "";
    if (!/^https?:\/\//i.test(v)) v = "https://" + v;
    try { var u = new URL(v); if ((u.protocol !== "https:" && u.protocol !== "http:") || u.hostname.indexOf(".") < 0 || /\s/.test(v) || v.length > 1000) return undefined; return v; } catch (e) { return undefined; }
  }
  function host(v) { try { return new URL(v).hostname.replace(/^www\./, ""); } catch (e) { return "링크"; } }
  var fresh = UI.latest();
  function load() {
    var mine = fresh();
    return Promise.all([
      // 구매 링크 칸(link)은 서버 준비(SQL) 뒤에만 있다. 없으면 빼고 읽는다.
      db.from("buy_items").select(COLS + ", link").order("id", { ascending: false }).limit(1000).then(function (r) {
        if (!r.error) { hasLink = true; return r.data; }
        if (!/link/i.test(fail(r.error))) throw r.error;
        hasLink = false; return db.from("buy_items").select(COLS).order("id", { ascending: false }).limit(1000).then(ok);
      }),
      db.from("supplies").select("id, name, kind, unit, active").order("name").then(ok)])
      .then(function (r) { if (!mine()) return; items = r[0]; sups = r[1]; supBy = {}; sups.forEach(function (x) { supBy[x.id] = x; }); err = ""; missing = false; },
        function (e) { if (!mine()) return; if (UI.notReady(e)) missing = true; else err = fail(e); });
  }
  function run(q, done) {
    busy = true; render();
    q.then(ok).then(function () { return load(); }).then(function () { busy = false; done(); render(); },
      function (e) { busy = false; say("하지 못했습니다: " + (UI.rls(e) ? "이 계정으로는 할 수 없습니다." : fail(e)), true); load().then(render); });
  }
  function mine(r) { return opts.isOwner || (!!opts.userId && r.user_id === opts.userId); }
  function nameOf(r) { var x = supBy[r.supply_id]; return x ? x.name : r.item; }
  function unitOf(r) { var x = supBy[r.supply_id]; return x && x.unit ? x.unit : ""; }
  // 빈칸이면 null, 숫자가 아니거나 범위를 벗어나면 undefined
  function num(v, whole) { v = String(v == null ? "" : v).replace(/,/g, "").trim(); if (!v) return null; var n = Number(v); if (!isFinite(n) || n < 0 || (!whole && n === 0) || (whole && n !== Math.floor(n)) || n > 999999999) return undefined; return n; }
  function add() {
    var t = draft.item.trim(), q = num(draft.qty);
    if (!t) { say("품목을 넣어 주세요.", true); render(); return; }
    if (q === undefined) { say("수량은 0보다 큰 숫자로 넣어 주세요. 모르면 비워 두셔도 됩니다.", true); render(); return; }
    var row = { item: t, qty: q, note: draft.note.trim() };
    if (hasLink) { row.link = linkOf(draft.link); if (row.link === undefined) { say("구매 링크는 인터넷 주소(https://…)로 넣어 주세요. 없으면 비워 둡니다.", true); render(); return; } }
    run(db.from("buy_items").insert(row), function () { draft = { item: "", qty: "", note: "", link: "" }; say("「" + t + "」 을(를) 올렸습니다."); });
  }
  var WORD = { confirmed: "컨펌", bought: "구매", received: "수령" };
  function setFlag(r, key, v) {
    var p = {}; p[key] = v;
    run(db.from("buy_items").update(p).eq("id", r.id), function () { say("「" + nameOf(r) + "」 " + WORD[key] + (v ? " 체크했습니다." : " 체크를 풀었습니다.")); });
  }
  function saveEdit(r) {
    var p = { note: edit.note.trim(), qty: num(edit.qty), amount: num(edit.amount, true) };
    if (p.qty === undefined) { say("수량은 0보다 큰 숫자로 넣어 주세요.", true); render(); return; }
    if (p.amount === undefined) { say("구매 금액은 원 단위 숫자로 넣어 주세요.", true); render(); return; }
    if (hasLink) { p.link = linkOf(edit.link); if (p.link === undefined) { say("구매 링크는 인터넷 주소(https://…)로 넣어 주세요. 없으면 비워 둡니다.", true); render(); return; } }
    if (mine(r)) { p.item = edit.item.trim(); if (!p.item) { say("품목을 넣어 주세요.", true); render(); return; } }
    run(db.from("buy_items").update(p).eq("id", r.id), function () { editId = null; say("고쳤습니다."); });
  }
  function saveSup(x) {
    var d = sdraft[x.id], n = d.name.trim();
    if (!n) { say("품목 이름을 넣어 주세요.", true); render(); return; }
    if (sups.some(function (o) { return o.id !== x.id && o.name.toLowerCase() === n.toLowerCase(); })) { say("「" + n + "」 은(는) 이미 있는 품목입니다.", true); render(); return; }
    run(db.from("supplies").update({ name: n, kind: d.kind, unit: d.unit.trim(), active: !!d.active }).eq("id", x.id), function () { delete sdraft[x.id]; say("「" + n + "」 을(를) 저장했습니다."); });
  }
  function bind(node, obj, key) { node.value = obj[key] || ""; node.addEventListener("input", function () { obj[key] = node.value; }); return node; }
  function flag(r, key, canDo) {
    var chk = el("input", { type: "checkbox", id: "buy-" + key + "-" + r.id, "aria-label": nameOf(r) + " " + WORD[key], disabled: busy || !canDo }); chk.checked = !!r[key];
    chk.addEventListener("change", function () { setFlag(r, key, chk.checked); });
    return el("td", { class: "flag" }, [el("label", { class: "check" }, [chk, el("span", { class: "hint", text: r[key] ? day(r[key + "_at"]) : "" })])]);
  }
  function rowView(r) {
    if (editId === r.id) {
      return el("tr", { id: "buy-row-" + r.id, class: "editing" }, [el("td", { colspan: hasLink ? "11" : "10" }, [
        el("div", { class: "field" }, [el("label", { for: "be-item", text: "품목" }), bind(el("input", { type: "text", id: "be-item", maxlength: "200", disabled: !mine(r), list: "buy-names" }), edit, "item")]),
        !mine(r) ? el("p", { class: "hint", text: "품목 이름은 올린 사람과 관리자만 고칠 수 있습니다. 비고는 누구나 고칠 수 있습니다." }) : null,
        el("div", { class: "addrow" }, [
          el("div", { class: "field" }, [el("label", { for: "be-qty", text: "수량" + (unitOf(r) ? " (" + unitOf(r) + ")" : "") }), bind(el("input", { type: "text", id: "be-qty", inputmode: "decimal", maxlength: "12" }), edit, "qty")]),
          el("div", { class: "field" }, [el("label", { for: "be-amount", text: "구매 금액 (원 · 산 뒤에)" }), bind(el("input", { type: "text", id: "be-amount", inputmode: "numeric", maxlength: "12" }), edit, "amount")]),
          el("div", { class: "field grow" }, [el("label", { for: "be-note", text: "비고 (남은 수량, 일부만 샀을 때 등)" }), bind(el("input", { type: "text", id: "be-note", maxlength: "1000" }), edit, "note")])]),
        hasLink ? el("div", { class: "field" }, [el("label", { for: "be-link", text: "구매 링크 (없으면 비움)" }), bind(el("input", { type: "url", id: "be-link", maxlength: "1000", inputmode: "url", placeholder: "https://" }), edit, "link")]) : null,
        el("div", { class: "row" }, [el("button", { type: "button", class: "primary", id: "be-save", disabled: busy, text: "고친 내용 저장", onclick: function () { saveEdit(r); } }),
          el("button", { type: "button", text: "그만두기", onclick: function () { editId = null; render(); } })])])]);
    }
    var canDel = opts.isOwner || (mine(r) && !r.confirmed && !r.bought);
    return el("tr", { id: "buy-row-" + r.id, class: r.received ? "isdone" : "" }, [
      el("td", { class: "date", text: day(r.created_at) }),
      // 좁은 화면에서는 입력일 · 작성자 · 링크 · 비고 칸을 숨기고, 같은 내용을 품목 아래 한 줄로 보인다(site.css .narrow-sub)
      el("td", { class: "item" }, [el("span", { text: nameOf(r) }), el("div", { class: "narrow-sub" }, [
        el("span", { text: [day(r.created_at), r.author || ""].filter(Boolean).join(" · ") }),
        r.note ? el("span", { text: r.note }) : null,
        hasLink && r.link && linkOf(r.link) ? el("a", { href: linkOf(r.link), target: "_blank", rel: "noopener noreferrer", title: r.link, text: host(r.link) + " ↗" }) : null])]),
      el("td", { class: "qty", text: r.qty == null ? "" : String(Number(r.qty)) + (unitOf(r) ? " " + unitOf(r) : "") }),
      el("td", { class: "who", text: r.author || "" }),
      flag(r, "confirmed", opts.isOwner), flag(r, "bought", true), flag(r, "received", true),
      el("td", { class: "qty", text: won(r.amount) }),
      hasLink ? el("td", { class: "link" }, [r.link && linkOf(r.link) ? el("a", { id: "buy-link-" + r.id, href: linkOf(r.link), target: "_blank", rel: "noopener noreferrer", title: r.link, text: host(r.link) + " ↗" }) : null]) : null,
      el("td", { class: "note", text: r.note || "" }),
      el("td", { class: "acts" }, [
        el("button", { type: "button", id: "buy-edit-" + r.id, disabled: busy, text: "고치기", onclick: function () { editId = r.id; edit = { item: nameOf(r), qty: r.qty == null ? "" : String(Number(r.qty)), amount: r.amount == null ? "" : String(r.amount), note: r.note || "", link: r.link || "" }; armed = null; render(); } }),
        canDel ? el("button", { type: "button", id: "buy-del-" + r.id, class: armed === r.id ? "armed" : "quiet", disabled: busy, text: armed === r.id ? "정말 지우기" : "지우기",
          onclick: function () { if (armed !== r.id) { armed = r.id; render(); return; } armed = null; run(db.from("buy_items").delete().eq("id", r.id), function () { say("「" + nameOf(r) + "」 을(를) 지웠습니다."); }); } }) : null])]);
  }
  function supsView() {
    var used = {}; items.forEach(function (r) { used[r.supply_id] = (used[r.supply_id] || 0) + 1; });
    into.appendChild(el("div", { class: "inner" }, [
      el("h2", { text: "품목 정리" }),
      el("p", { class: "hint", text: "요청을 올릴 때 새 이름을 치면 여기에 품목이 생깁니다. 이름을 바로잡고 분류와 단위를 정해 두면, 뒤에 재고와 회계가 같은 품목으로 이어집니다. 안 쓰는 품목은 「쓰는 중」을 끄면 고르는 목록에서 빠집니다." }),
      UI.note("buy-note", note, bad),
      sups.length ? el("div", { class: "scroll" }, [el("table", { class: "buylist", id: "sup-table" }, [
        el("thead", null, [el("tr", null, ["품목 이름", "분류", "단위", "쓰는 중", "요청", ""].map(function (h) { return el("th", { scope: "col", text: h }); }))]),
        el("tbody", null, sups.map(function (x) {
          var d = sdraft[x.id] = sdraft[x.id] || { name: x.name, kind: x.kind || "", unit: x.unit || "", active: x.active };
          var sel = el("select", { id: "sup-kind-" + x.id, "aria-label": x.name + " 분류" }, KINDS.map(function (k) { return el("option", { value: k, text: k || "(정하지 않음)" }); }));
          sel.value = d.kind; sel.addEventListener("change", function () { d.kind = sel.value; });
          var chk = el("input", { type: "checkbox", id: "sup-active-" + x.id, "aria-label": x.name + " 쓰는 중" }); chk.checked = !!d.active; chk.addEventListener("change", function () { d.active = chk.checked; });
          return el("tr", { id: "sup-row-" + x.id }, [
            el("td", null, [bind(el("input", { type: "text", id: "sup-name-" + x.id, maxlength: "200", "aria-label": "품목 이름" }), d, "name")]),
            el("td", null, [sel]),
            el("td", null, [bind(el("input", { type: "text", id: "sup-unit-" + x.id, maxlength: "20", class: "short", "aria-label": x.name + " 단위", placeholder: "개 · 박스 · kg" }), d, "unit")]),
            el("td", { class: "flag" }, [chk]),
            el("td", { class: "qty", text: (used[x.id] || 0) + "건" }),
            el("td", { class: "acts" }, [el("button", { type: "button", id: "sup-save-" + x.id, disabled: busy, text: "저장", onclick: function () { saveSup(x); } })])]);
        }))])])
        : el("p", { class: "hint", id: "sup-empty", text: "아직 품목이 없습니다. 구매 요청을 올리면 생깁니다." })]));
  }
  function render() {
    view = opts.isOwner && window.HanetteRoute.tab("buy") === "sups" ? "sups" : "list";   // 화면 전환은 주소(#buy/sups)가 정한다
    var keep = document.activeElement && document.activeElement.id;
    box.textContent = "";
    if (missing) { box.appendChild(UI.notReadyPanel("구매 요청이")); return; }
    if (!items) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: err ? "warn" : "hint", role: "status", text: err ? "불러오지 못했습니다: " + err : "불러오는 중입니다." })])); return; }
    var names = sups.filter(function (x) { return x.active; }).map(function (x) { return x.name; });
    var nOpen = items.filter(function (r) { return !r.received; }).length;
    // 수령한 줄은 사라지지 않고 회색으로 남는다. 「수령한 것 숨기기」를 켜면 가린다.
    var shown = items.filter(function (r) { return !hideDone || !r.received; });
    var hide = el("input", { type: "checkbox", id: "buy-hide-done" }); hide.checked = hideDone;
    hide.addEventListener("change", function () { hideDone = hide.checked; render(); });
    var seg = el("div", { class: "row buycount" }, [el("span", { class: "hint", id: "buy-count", text: "진행 중 " + nOpen + " · 수령 " + (items.length - nOpen) }), el("label", { class: "check" }, [hide, el("span", { text: "수령한 것 숨기기" })])]);
    // 화면 전환은 다른 화면과 같은 탭 줄(관리자만 화면이 둘이다)
    // 직원에게는 탭이 「구매 목록」 하나만 보인다. 꼴은 주문 취합 · 재고 관리와 같다(탭 줄 + 붙은 몸통).
    into = el("section", { class: "panel tabbody" });
    box.appendChild(el("div", { class: "tabwrap" }, [el("div", { class: "tabs", role: "navigation", "aria-label": "구매 요청 화면" }, [["list", "구매 목록"], opts.isOwner ? ["sups", "품목 정리 " + sups.length] : null].filter(Boolean).map(function (f) {
      return el("a", { href: window.HanetteRoute.href("buy", f[0]), id: "buyview-" + f[0], "aria-current": view === f[0] ? "page" : null, text: f[1] });
    })), into]));
    if (opts.isOwner && view === "sups") { supsView(); var f0 = keep && document.getElementById(keep); if (f0) f0.focus(); return; }
    into.appendChild(el("datalist", { id: "buy-names" }, names.slice(0, 500).map(function (n) { return el("option", { value: n }); })));
    var itemIn = bind(el("input", { type: "text", id: "buy-item", maxlength: "200", list: "buy-names", autocomplete: "off" }), draft, "item");
    var noteIn = bind(el("input", { type: "text", id: "buy-note-in", maxlength: "1000" }), draft, "note");
    var qtyIn = bind(el("input", { type: "text", id: "buy-qty", inputmode: "decimal", maxlength: "12" }), draft, "qty");
    var linkIn = hasLink ? bind(el("input", { type: "url", id: "buy-link", maxlength: "1000", inputmode: "url", placeholder: "https://" }), draft, "link") : null;
    [itemIn, qtyIn, noteIn, linkIn].filter(Boolean).forEach(function (n) { n.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.isComposing && !busy) add(); }); });
    into.appendChild(el("div", { class: "inner" }, [
      el("h2", { text: "살 것 올리기" }),
      el("div", { class: "addrow" }, [
        el("div", { class: "field grow" }, [el("label", { for: "buy-item", text: "품목 (전에 쓴 이름이 있으면 골라 주세요)" }), itemIn]),
        el("div", { class: "field" }, [el("label", { for: "buy-qty", text: "수량 (비워도 됨)" }), qtyIn]),
        el("div", { class: "field grow" }, [el("label", { for: "buy-note-in", text: "비고 (남은 수량 등)" }), noteIn]),
        linkIn ? el("div", { class: "field grow" }, [el("label", { for: "buy-link", text: "구매 링크 (있으면)" }), linkIn]) : null,
        el("button", { type: "button", class: "primary", id: "buy-add", disabled: busy, text: "요청 올리기", onclick: add })]),
      el("p", { class: "hint", text: "입력일과 작성자는 자동으로 들어갑니다. 컨펌은 관리자만, 구매 · 수령 체크는 누구나 할 수 있습니다. 산 뒤에 「고치기」에서 구매 금액을 적어 두면 뒤에 회계에 씁니다." })]));
    into.appendChild(el("div", { class: "inner" }, [
      el("div", { class: "row between" }, [el("h2", { text: "구매 목록" }), seg]),
      UI.note("buy-note", note, bad),
      shown.length ? el("div", { class: "scroll" }, [el("table", { class: "buylist", id: "buy-table" }, [
        el("thead", null, [el("tr", null, ["입력일", "품목", "수량", "작성자", "컨펌", "구매", "수령", "금액", hasLink ? "링크" : null, "비고", ""].filter(function (h) { return h !== null; }).map(function (h) { return el("th", { scope: "col", class: { "입력일": "date", "작성자": "who", "링크": "link", "비고": "note" }[h] || null, text: h }); }))]),
        el("tbody", null, shown.map(rowView))])])
        : el("p", { class: "hint", id: "buy-empty", text: items.length ? "진행 중인 요청이 없습니다. 수령한 것은 숨겨 두었습니다." : "아직 요청이 없습니다." })]));
    var f = keep && document.getElementById(keep); if (f) f.focus();
  }
  window.addEventListener("hashchange", function () { if (box.isConnected) { note = ""; render(); } });
  render();
  load().then(render);
  // 적던 것: 올리던 줄 · 고치는 줄 · 품목 정리에서 고치던 줄
  function dirty() { return busy || !!editId || !!(draft.item.trim() || String(draft.qty).trim() || draft.note.trim() || draft.link.trim()) || Object.keys(sdraft).some(function (k) { var x = supBy[k], d = sdraft[k]; return !x || d.name !== x.name || d.kind !== (x.kind || "") || d.unit !== (x.unit || "") || !!d.active !== !!x.active; }); }
  return { busy: dirty, show: function () { if (!dirty()) { sdraft = {}; load().then(render); } } };
});
