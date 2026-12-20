// 하네뜨 백오피스 · 재고 관리 (하루 시작·끝에 제품 수를 센다)
// 탭: 세기 · 날짜별 보기 · 소비기한 임박 · 추이와 통계 · 설정(관리자). 어느 탭이 보이는지는 관리자 화면의 권한이 정한다.
// 공용 계정 하나로 여러 사람이 쓰므로, 누가 셌는지는 이름을 골라서 줄마다 남긴다.
// 화면 글자는 모두 textContent 로 넣는다.
window.HanetteUI.screen("stock", "stock", function (box, ctx) {
  "use strict";
  var db = ctx.db, opts = ctx;
  var UI = window.HanetteUI, el = UI.el, ok = UI.ok, fail = UI.fail, notReady = UI.notReady;
  var can = opts.can, isOwner = !!opts.isOwner;
  var TABS = [["count", "세기", "inv_count"], ["day", "날짜별 보기", "inv_day"], ["soon", "소비기한 임박", "inv_soon"], ["stats", "추이와 통계", "inv_stats"], ["setup", "설정", null]];
  var PHASE = { open: "하루 시작", close: "하루 끝" };
  var DOW = ["일", "월", "화", "수", "목", "금", "토"];

  /* ---------- 작은 도구 ---------- */
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function today() { return iso(new Date()); }
  function parse(s) { var p = String(s).split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  function daysBetween(a, b) { return Math.round((parse(b) - parse(a)) / 86400000); }
  function short(s) { var d = parse(s); return (d.getMonth() + 1) + "/" + d.getDate() + " (" + DOW[d.getDay()] + ")"; }
  function num(v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; }
  function fmt(n) { n = Math.round(num(n) * 100) / 100; return String(n); }
  // 박스 단위로 읽기: 제품마다 1박스에 몇 개인지(box_qty)가 있으면 「1박스 반」처럼 말로 바꾼다. 없으면 빈 글.
  var box1 = {};
  function boxText(pid, q) {
    var b = box1[pid]; q = num(q); if (!b || !(q > 0)) return "";
    var whole = Math.floor(q / b + 1e-9), rem = Math.round((q - whole * b) * 100) / 100;
    if (!rem) return whole + "박스";
    if (rem * 2 === b) return whole ? whole + "박스 반" : "반 박스";
    return whole ? whole + "박스 " + fmt(rem) + "개" : "낱개 " + fmt(rem) + "개";
  }
  function bx(pid, q) { var t = boxText(pid, q); return t ? el("span", { class: "bx", text: t }) : null; }
  // 수량 칸: 숫자 옆에 박스 단위를 작게 붙인다
  function qcell(pid, v, cls) { return el("td", { class: "num" + (cls || "") }, [el("span", { text: v == null ? "-" : fmt(v) }), v == null ? null : bx(pid, v)]); }
  function signed(n) { n = Math.round(n * 100) / 100; return (n > 0 ? "+" : "") + n; }
  function toast(text, isBad) { UI.toast(text, isBad, 3500); }
  function chunks(ids, fn) {
    var parts = []; for (var i = 0; i < ids.length; i += 100) parts.push(ids.slice(i, i + 100));
    return Promise.all(parts.map(fn)).then(function (rs) { return [].concat.apply([], rs); });
  }

  /* ---------- 상태 ---------- */
  var places = [], people = [], products = [], pname = {}, plname = {}, shelf = {}, prank = {}, pface = {};
  function rank(id) { return prank[id] == null ? 1e9 : prank[id]; }
  function byRank(a, b) { return rank(a) - rank(b) || a - b; }
  function label(id) { var p = products.filter(function (x) { return x.id === id; })[0]; return p ? p.short_name || p.name : "?"; }
  // 제품 칸: 그 제품의 색면 색을 바탕으로 입힌다(색이 없으면 그대로)
  function pcell(id, text, cls) { return el("td", { class: "pn" + (pface[id] ? " pface" : "") + (cls || ""), style: pface[id] || null, text: text }); }
  // 만드는 제품 전부 + 줄이 있는 제품(안 만드는 것이라도) — 제품 순서대로
  function shownIds(has) { return products.filter(function (p) { return p.active !== false || has[p.id]; }).map(function (p) { return p.id; }); }
  var loaded = false, loadErr = "", missing = false;
  var date = today(), phase = new Date().getHours() < 14 ? "open" : "close", who = "";
  var sheet = null, lines = [], sheetState = "", busy = false;          // sheetState: "" | "loading" | "ready" | "error"
  var dayDate = today(), daySort = "place", day = null;
  var soonDays = 7, soon = null;
  var statDays = 14, stats = null;

  function tabs() { return TABS.filter(function (t) { return t[2] ? can(t[2]) : isOwner; }); }
  function tab() { var h = window.HanetteRoute.tab("stock"), ts = tabs(); return ts.some(function (t) { return t[0] === h; }) ? h : (ts[0] ? ts[0][0] : ""); }
  // 날짜는 줄마다 생산일(made) · 소비기한(exp) 두 칸이다. 둘 다 있을 수도, 하나만 있을 수도, 둘 다 모를 수도 있다.
  // dual = 서버에 두 칸이 준비되었는가. 준비 전에는 옛 칸 하나(date_kind · lot_date)에 맞춰 읽고 쓴다.
  var dual = false;
  // has16 = 서버에 0016 의 칸(줄의 확인 · 폐기 수, 장의 「세지 못함」)이 있는가. 없으면 그 셋만 숨는다.
  var has16 = false;
  // has13 = 서버에 0013 의 칸(공간의 tm 전용 표시 · 줄의 출처)이 있는가. tm(사르르 재고 앱)에서 받은 줄은 읽기만 한다(54장).
  var has13 = false;
  // has17 = 서버에 0017(tm 줄을 하네뜨에서만 고치기)이 있는가. 없으면 tm 줄은 읽기만 한다(54장 꼴 그대로).
  var has17 = false;
  // has27 = 서버에 0027(공간마다 숨긴 제품 · inv_place_hidden)이 있는가. 없으면 「숨기기」만 안 보이고, 모든 제품이 0 줄로 나온다(100장).
  var has27 = false, hidden = {};
  function isHidden(place, pid) { return !!(hidden[place] && hidden[place][pid]); }
  function isTm(l) { return l.source === "tm"; }
  function tmPlace(id) { return places.some(function (p) { return p.id === id && p.tm_only; }); }
  var SHEET = "id, count_date, phase, note, done, done_by";
  function sheetCols(base) { return base + (has16 ? ", skipped" : ""); }
  function lineCols(base) { return cols(base) + (has16 ? ", checked, discard_qty" : "") + (has13 ? ", source" : "") + (has17 ? ", tm_qty, tm_edited, tm_changed" : ""); }
  var LINE = "id, sheet_id, place_id, product_id, qty, note, counted_by";
  function skippedOf(s) { return !!(s && s.skipped); }
  function cols(base) { return base + ", date_kind, lot_date" + (dual ? ", made_date, exp_date" : ""); }
  function norm(l) {
    l.made = l.made_date || null; l.exp = l.exp_date || null;
    if (!l.made && !l.exp && l.lot_date) { if (l.date_kind === "made") l.made = l.lot_date; else if (l.date_kind === "expiry") l.exp = l.lot_date; }
    return l;
  }
  function dateCols(made, exp) {
    var r = { date_kind: exp ? "expiry" : made ? "made" : "none", lot_date: exp || made || null };
    if (dual) { r.made_date = made || null; r.exp_date = exp || null; }
    return r;
  }
  function expiryOf(l) {
    if (l.exp) return l.exp;
    if (l.made && shelf[l.product_id] != null) return addDays(l.made, shelf[l.product_id]);
    return null;
  }
  // 특이사항 고르기(101장): 자주 쓰는 말은 칸을 누르면 목록에서 고른다(직접 적어도 된다). 화면에 목록 하나(datalist)를 두고 특이사항 칸마다 잇는다.
  var NOTE_OPTS = ["마트 다녀옴"];
  function noteList() { return el("datalist", { id: "inv-note-opts" }, NOTE_OPTS.map(function (t) { return el("option", { value: t }); })); }
  function dateText(l) { var a = []; if (l.made) a.push("생산 " + l.made); if (l.exp) a.push("소비 " + l.exp); return a.length ? a.join(" · ") : "모름"; }

  /* ---------- 읽기 ---------- */
  var fresh = UI.latest();
  function loadBase() {
    var mine = fresh();
    return Promise.all([
      // tm 전용 표시 칸(tm_only)은 SQL 0013 뒤에만 있다. 없으면 그 칸 없이 읽는다.
      db.from("inv_places").select("id, name, sort, active, tm_only").order("sort").order("id").then(ok).then(function (d) { return { rows: d, tm: true }; }, function () {
        return db.from("inv_places").select("id, name, sort, active").order("sort").order("id").then(ok).then(function (d) { return { rows: d, tm: false }; });
      }),
      db.from("inv_people").select("id, name, active").order("name").then(ok),
      // 약식 이름 · 박스 단위 칸(short_name · box_qty)은 서버 준비(SQL) 뒤에만 있다. 없으면 정식 이름만 읽는다.
      // 순서 · 색 칸(sort_order · color)은 SQL 0016 뒤에만 있다. 없으면 id 순 · 색 없음.
      db.from("products").select("id, name, short_name, box_qty, shelf_days, active, sort_order, color").order("sort_order").order("id").then(ok).then(null, function () {
        return db.from("products").select("id, name, short_name, box_qty, shelf_days, active").order("id").then(function (r) { return r.error ? db.from("products").select("id, name, shelf_days, active").order("id").then(ok) : r.data; });
      }),
      db.from("inv_lines").select("made_date").limit(1).then(function (r) { return !r.error; }),
      db.from("inv_lines").select("checked, discard_qty").limit(1).then(ok).then(function () { return db.from("inv_sheets").select("skipped").limit(1).then(ok); }).then(function () { return true; }, function () { return false; }),
      db.from("inv_lines").select("tm_qty, tm_edited, tm_changed").limit(1).then(ok).then(function () { return true; }, function () { return false; }),
      db.from("inv_place_hidden").select("place_id, product_id").then(ok).then(null, function () { return null; })
    ]).then(function (r) {
      if (!mine()) return;
      dual = r[3]; has16 = r[4]; has13 = r[0].tm; has17 = has13 && r[5];
      places = r[0].rows; people = r[1]; pname = {}; plname = {}; shelf = {}; box1 = {}; prank = {}; pface = {};
      // 제품 순서(50장): 제품 등록에서 정한 순서(sort_order)가 세기 · 날짜별 보기의 줄 순서다
      products = r[2].slice().sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0) || a.id - b.id; });
      products.forEach(function (p, i) { pname[p.id] = p.name; shelf[p.id] = p.shelf_days; if (p.box_qty > 0) box1[p.id] = +p.box_qty; prank[p.id] = i; pface[p.id] = UI.face(p.color); });
      places.forEach(function (p) { plname[p.id] = p.name; });
      has27 = !!r[6]; hidden = {}; (r[6] || []).forEach(function (h) { (hidden[h.place_id] = hidden[h.place_id] || {})[h.product_id] = 1; });
      loaded = true;
    });
  }
  function readSheet(d, ph) {
    return db.from("inv_sheets").select(sheetCols(SHEET)).eq("count_date", d).eq("phase", ph).maybeSingle().then(ok).then(function (s) {
      if (!s) return { sheet: null, lines: [] };
      return db.from("inv_lines").select(lineCols(LINE)).eq("sheet_id", s.id).order("id").then(ok).then(function (ls) { return { sheet: s, lines: ls.map(norm) }; });
    });
  }
  function loadSheet() {
    sheetState = "loading"; sheet = null; lines = [];
    var d = date, ph = phase;
    readSheet(d, ph).then(function (r) {
      if (d !== date || ph !== phase) return;
      sheet = r.sheet; lines = r.lines; sheetState = "ready"; render();
    }, function (e) { sheetState = "error"; loadErr = fail(e); render(); });
  }
  function ensureSheet() {
    if (sheet) return Promise.resolve(sheet);
    return db.from("inv_sheets").insert({ count_date: date, phase: phase }).select(sheetCols(SHEET)).single().then(function (r) {
      if (r.error) return readSheet(date, phase).then(function (x) { if (!x.sheet) throw new Error(r.error.message); sheet = x.sheet; lines = x.lines; return sheet; });   // 다른 기기가 먼저 만들었을 때
      sheet = r.data; return sheet;
    });
  }
  function locked() { return !!(sheet && sheet.done && !isOwner); }

  /* ---------- 세기 ---------- */
  function productSelect(id, current, label) {
    var s = el("select", { id: id, "aria-label": label });
    s.appendChild(el("option", { value: "", text: "제품 고르기" }));
    products.forEach(function (p) { if (!p.active && p.id !== current) return; var o = el("option", { value: p.id, text: p.short_name || p.name }); if (p.id === current) o.selected = true; s.appendChild(o); });
    return s;
  }
  // 작성자: 들어올 때 한 번 고르면 이 기기에 기억해 두고 이어 쓴다. 한동안(30분) 손을 대지 않았으면 같은 사람인지 다시 묻는다.
  var WHO_KEY = "hanette.stock.who", STALE = 30 * 60 * 1000, whoAt = 0, whoAsk = false, pending = null;
  try { var sv = JSON.parse(localStorage.getItem(WHO_KEY) || "null"); if (sv && sv.name) { who = String(sv.name).slice(0, 40); whoAt = +sv.at || 0; whoAsk = Date.now() - whoAt > STALE; } } catch (e) {}
  function keepWho() { whoAt = Date.now(); try { if (who) localStorage.setItem(WHO_KEY, JSON.stringify({ name: who, at: whoAt })); else localStorage.removeItem(WHO_KEY); } catch (e) {} }
  function setWho(name) { who = name; whoAsk = false; keepWho(); var fn = who ? pending : null; pending = null; render(); if (fn) fn(); }
  // 하던 일(fn)은 작성자를 고르거나 확인한 바로 뒤에 이어서 한다. 넣던 글자는 지우지 않는다.
  function needWho(fn) {
    if (who && !whoAsk && Date.now() - whoAt > STALE) whoAsk = true;
    if (who && !whoAsk) { keepWho(); return true; }
    pending = fn || null;
    toast(who ? "작성자가 " + who + " 님이 맞는지 위에서 확인해 주세요." : "작성자를 먼저 골라 주세요.", true);
    render(); var r = document.getElementById("who-row"); if (r && r.scrollIntoView) r.scrollIntoView({ block: "center" });
    return false;
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden && who && !whoAsk && Date.now() - whoAt > STALE && box.isConnected && tab() === "count") { whoAsk = true; render(); } });
  function saveLine(l, patch, node) {
    var next = Object.assign({}, l, patch);
    if (!(num(next.qty) >= 0) || next.qty === "") { toast("수량은 0 이상의 숫자로 넣어 주세요.", true); render(); return; }
    if (!dual && next.made && next.exp) toast("서버 준비(SQL) 전이라 소비기한만 저장합니다.", true);
    var row = Object.assign({ place_id: next.place_id, product_id: next.product_id, qty: num(next.qty), note: next.note || "", counted_by: who || l.counted_by }, dateCols(next.made, next.exp));
    db.from("inv_lines").update(row).eq("id", l.id).then(function (r) {
      if (r.error) { toast("고치지 못했습니다: " + UI.why(r.error), true); render(); return; }
      Object.assign(l, row); norm(l);
      if (node) { node.classList.add("saved"); setTimeout(function () { node.classList.remove("saved"); }, 900); }
      var by = document.getElementById("by-" + l.id); if (by) by.textContent = l.counted_by;
      var dd = document.getElementById("dd-" + l.id); if (dd) { var c = dday(l); dd.textContent = c[0]; dd.className = c[1] + " k-dd"; }
    });
  }
  function dday(l) { var ex = expiryOf(l), left = ex ? daysBetween(today(), ex) : null; return [left == null ? "" : left < 0 ? "지남" : left === 0 ? "오늘" : "D-" + left, left != null && left <= 3 ? "bad" : "hint"]; }
  // 수량 칸 아래에 박스 단위를 바로 보여 준다(넣는 동안에도 바뀐다)
  function boxHint(prod, qty, id) {
    var sp = el("span", { class: "bx under", id: id });
    function up() { sp.textContent = boxText(+prod.value, qty.value); }
    prod.addEventListener("change", up); qty.addEventListener("input", up); up();
    return sp;
  }
  // 비어 있는 날짜 칸은 회색으로 보이게 표시를 붙인다
  function dim(inputs) {
    function up() { inputs.forEach(function (i) { i.classList.toggle("empty", !i.value); }); }
    inputs.forEach(function (i) { i.addEventListener("input", up); i.addEventListener("change", up); }); up();
    return up;
  }
  // 확인(51장 · 52장에서 제품 칸 안으로): 이 줄을 눈으로 확인했다는 표시. 누르는 대로 바로 저장된다. 수량 · 날짜와는 따로다(확인을 눌러도 수는 안 바뀐다).
  function checkCell(l, tr, off) {
    var c = el("input", { type: "checkbox", id: "lc-" + l.id, "aria-label": "확인함", disabled: off }); c.checked = !!l.checked;
    c.addEventListener("change", function () {
      var v = c.checked;
      function go() {
        db.from("inv_lines").update({ checked: v }).eq("id", l.id).then(ok).then(function () {
          l.checked = v; tr.classList.toggle("chk", v); var n = document.getElementById("chk-count"); if (n) n.textContent = chkText();
        }, function (e) { c.checked = !v; toast("확인을 적지 못했습니다: " + fail(e), true); });
      }
      if (!needWho(go)) { c.checked = !v; return; }
      go();
    });
    return c;
  }
  function chkText() { var mine = lines.filter(function (l) { return !isTm(l); }); return "확인 " + mine.filter(function (l) { return l.checked; }).length + "/" + mine.length; }
  // 폐기(51장): 이 줄에서 버린 수. 「폐기」 → 수를 적고(처음에는 그 줄 전부) 「확인」 → 수량에서 그만큼 빠지고 폐기 수에 쌓인다. 「되돌리기」는 폐기 수를 수량으로 돌려놓는다.
  var discOpen = null;
  function writeDisc(l, patch, done) {
    db.from("inv_lines").update(Object.assign({ counted_by: who || l.counted_by }, patch)).eq("id", l.id).then(ok).then(function () {
      Object.assign(l, patch); l.counted_by = who || l.counted_by; discOpen = null; done(); render();
    }, function (e) { toast("폐기를 적지 못했습니다: " + fail(e), true); render(); });
  }
  // 줄 끝의 작은 단추(너비 고정): 폐기한 수가 있으면 「폐기 3」처럼 수가 같이 보인다. 누르면 그 줄 바로 아래에 적는 줄(discRow)이 열린다.
  //   52장: 칸을 따로 두면 세기 표가 옆으로 넘쳤다(1280 · 1024 · 800) — 단추는 지우기 칸에, 적는 칸은 아래 줄에 둔다.
  function discardButton(l, off) {
    var dq = num(l.discard_qty), open = discOpen === l.id;
    return el("button", { type: "button", class: "disbtn" + (dq > 0 ? " has" : ""), id: "dis-" + l.id, disabled: off || (!(num(l.qty) > 0) && !(dq > 0)), "aria-expanded": open ? "true" : "false",
      "aria-label": dq > 0 ? "폐기 " + fmt(dq) + "개 적혀 있음 — 더 폐기하거나 되돌리기" : "폐기 적기", title: off ? (dq > 0 ? "폐기 " + fmt(dq) + "개" : "") : num(l.qty) > 0 || dq > 0 ? "이 줄에서 버린 수를 적습니다" : "남은 수량이 없습니다",
      text: dq > 0 ? "폐기 " + fmt(dq) : "폐기", onclick: function () { discOpen = open ? null : l.id; render(); var f = document.getElementById("dq-" + l.id); if (f && !f.disabled) { f.focus(); f.select(); } } });
  }
  function discRow(l, span) {
    var dq = num(l.discard_qty), left = num(l.qty);
    var n = el("input", { type: "number", id: "dq-" + l.id, min: "0", step: "any", inputmode: "decimal", "aria-label": "폐기할 수", disabled: !(left > 0) }); n.value = left > 0 ? fmt(left) : "";
    function apply() {
      var v = num(n.value);
      if (n.value === "" || !(v > 0)) { toast("폐기할 수를 0보다 크게 넣어 주세요.", true); n.focus(); return; }
      if (v > left + 1e-9) { toast("지금 수량(" + fmt(left) + ")보다 많이 폐기할 수 없습니다.", true); n.focus(); return; }
      if (!needWho(apply)) return;
      writeDisc(l, { qty: Math.round((left - v) * 100) / 100, discard_qty: Math.round((dq + v) * 100) / 100 }, function () { toast("폐기 " + fmt(v) + "개를 적었습니다. 남은 수량 " + fmt(num(l.qty)) + "개."); });
    }
    function close() { discOpen = null; render(); var b = document.getElementById("dis-" + l.id); if (b) b.focus(); }
    n.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); apply(); } if (e.key === "Escape") close(); });
    return el("tr", { class: "disline", id: "disline-" + l.id }, [el("td", { colspan: String(span) }, [el("div", { class: "disrow" }, [
      el("label", { for: "dq-" + l.id, text: label(l.product_id) + " 폐기할 수" }), n,
      el("button", { type: "button", class: "primary", id: "dok-" + l.id, disabled: !(left > 0), text: "폐기 적기", onclick: apply }),
      dq > 0 ? el("button", { type: "button", id: "dundo-" + l.id, text: "폐기 " + fmt(dq) + "개 되돌리기", title: "폐기한 수를 수량으로 되돌립니다", onclick: function () {
        if (!needWho()) return;
        writeDisc(l, { qty: Math.round((left + dq) * 100) / 100, discard_qty: 0 }, function () { toast("폐기 " + fmt(dq) + "개를 수량으로 되돌렸습니다."); });
      } }) : null,
      el("button", { type: "button", id: "dno-" + l.id, text: "닫기", onclick: close }),
      el("span", { class: "hint", text: "지금 수량 " + fmt(left) + "개" + (dq > 0 ? " · 폐기 " + fmt(dq) + "개" : "") + ". 적으면 수량에서 그만큼 빠집니다." })])])]);
  }
  // tm 에서 받은 줄(54장): 글자로만 보인다 — 고치는 칸 · 확인 · 폐기 · 지우기가 없다. tm 전용 공간의 표는 다섯 칸(제품 · 수량 · 생산일 · 소비기한 · 남은 날)이다.
  // 55장(SQL 0017 뒤): 여섯째 칸에 「수정」(하네뜨에서만 고친다 — tm 의 수는 안 바뀐다) · 고친 줄에는 「tm 12 → 수정 10」과 「수정 취소」 · 고친 뒤 tm 값이 바뀌었으면 「tm 값이 바뀜」.
  var tmOpen = null;
  function tmDone(text) {
    tmOpen = null; day = null; soon = null; stats = null;
    var d = date, ph = phase;
    return readSheet(d, ph).then(function (r) { if (d !== date || ph !== phase) return; sheet = r.sheet; lines = r.lines; toast(text); render(); });   // 서버가 그 날 · 장의 tm 줄을 다시 지어 줄 번호가 바뀐다
  }
  function tmRow(l) {
    var dd = dday(l), off = locked(), open = tmOpen === l.id;
    return el("tr", { id: "line-" + l.id, class: "tmline" + (l.tm_edited ? " tmedited" : "") }, [
      el("td", { class: "pn" + (pface[l.product_id] ? " pface" : ""), style: pface[l.product_id] || null }, [el("div", { class: "pwrap" }, [el("span", { class: "tmtag", title: "tm(사르르 재고 앱)에서 받은 줄입니다.", text: "tm" }), el("span", { class: "tmname", text: label(l.product_id) })])]),
      el("td", { class: "num", "data-l": "수량" }, [el("strong", { id: "tq-" + l.id, text: fmt(l.qty) }), bx(l.product_id, l.qty),
        l.tm_edited ? el("span", { class: "hint tmwas", id: "tmwas-" + l.id, text: "tm " + fmt(l.tm_qty) + " → 수정 " + fmt(l.qty) }) : null,
        l.tm_changed ? el("span", { class: "bad tmchg", id: "tmchg-" + l.id, title: "하네뜨에서 고친 뒤에 tm 쪽 값이 바뀌었습니다. 고친 값은 그대로 두었습니다.", text: "tm 값이 바뀜" }) : null]),
      el("td", { "data-l": "생산일", text: l.made || "" }), el("td", { class: !l.made && !l.exp ? "hint" : "", "data-l": "소비기한", text: l.exp || (l.made ? "" : "모름") }),
      el("td", { class: dd[1], text: dd[0] }),
      has17 ? el("td", { class: "tmacts" }, off ? [] : [
        el("button", { type: "button", id: "tme-" + l.id, "aria-expanded": open ? "true" : "false", title: "하네뜨에서만 고칩니다. tm 의 수는 바뀌지 않습니다.", text: "수정", onclick: function () { tmOpen = open ? null : l.id; render(); var f = document.getElementById("tmq-" + l.id); if (f) { f.focus(); f.select(); } } }),
        l.tm_edited ? el("button", { type: "button", id: "tmc-" + l.id, title: "고친 값을 버리고 tm 에서 받은 값으로 되돌립니다", text: "수정 취소", onclick: function () {
          if (busy || !needWho()) return;
          busy = true;
          db.rpc("tm_line_clear", { p_line_id: l.id }).then(ok).then(function () { busy = false; return tmDone("수정을 취소했습니다. tm 에서 받은 값으로 되돌렸습니다."); }).then(null, function (e) { busy = false; toast("취소하지 못했습니다: " + fail(e), true); render(); });
        } }) : null]) : null]);
  }
  function tmEditRow(l) {
    var qty = el("input", { type: "number", id: "tmq-" + l.id, min: "0", step: "any", inputmode: "decimal", "aria-label": "수량" }); qty.value = fmt(l.qty);
    var made = el("input", { type: "date", id: "tmm-" + l.id, "aria-label": "생산일" }); made.value = l.made || "";
    var exp = el("input", { type: "date", id: "tmx-" + l.id, "aria-label": "소비기한" }); exp.value = l.exp || "";
    function close() { tmOpen = null; render(); var b = document.getElementById("tme-" + l.id); if (b) b.focus(); }
    function save() {
      if (busy) return;
      if (qty.value === "" || !(num(qty.value) >= 0)) { toast("수량은 0 이상의 숫자로 넣어 주세요.", true); qty.focus(); return; }
      if (!needWho(save)) return;
      busy = true;
      db.rpc("tm_line_set", { p_line_id: l.id, p_qty: num(qty.value), p_made: made.value || null, p_exp: exp.value || null, p_by: who }).then(ok).then(function () { busy = false; return tmDone("하네뜨에서만 고쳤습니다. tm 의 수는 그대로입니다."); })
        .then(null, function (e) { busy = false; toast("고치지 못했습니다: " + fail(e), true); render(); });
    }
    [qty, made, exp].forEach(function (i) { i.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); save(); } if (e.key === "Escape") close(); }); });
    return el("tr", { class: "tmeditline", id: "tmedit-" + l.id }, [el("td", { colspan: "6" }, [el("div", { class: "disrow" }, [
      el("span", { class: "tmpair" }, [el("label", { for: "tmq-" + l.id, text: label(l.product_id) + " 수량" }), qty]), el("span", { class: "tmpair" }, [el("label", { for: "tmm-" + l.id, text: "생산일" }), made]), el("span", { class: "tmpair" }, [el("label", { for: "tmx-" + l.id, text: "소비기한" }), exp]),
      el("button", { type: "button", class: "primary", id: "tms-" + l.id, text: "하네뜨만 수정", onclick: save }),
      el("button", { type: "button", id: "tmn-" + l.id, text: "닫기", onclick: close }),
      el("span", { class: "hint", text: "여기서 고친 값은 하네뜨에만 남습니다. tm(사르르 재고 앱)의 수는 바뀌지 않고, tm 이 다시 보내도 고친 값이 남습니다. tm 에서 받은 수 " + fmt(l.tm_qty == null ? l.qty : l.tm_qty) + "개." })])])]);
  }
  function lineRow(l) {
    if (isTm(l)) return tmRow(l);
    var off = locked();
    var tr = el("tr", { id: "line-" + l.id });
    var prod = productSelect("lp-" + l.id, l.product_id, "제품"); prod.disabled = off;
    var qty = el("input", { type: "number", id: "lq-" + l.id, min: "0", step: "any", inputmode: "decimal", "aria-label": "수량", disabled: off }); qty.value = fmt(l.qty);
    var made = el("input", { type: "date", id: "lm-" + l.id, "aria-label": "생산일", disabled: off }); made.value = l.made || "";
    var exp = el("input", { type: "date", id: "le-" + l.id, "aria-label": "소비기한", disabled: off }); exp.value = l.exp || "";
    var unk = el("input", { type: "checkbox", id: "lu-" + l.id, "aria-label": "생산일 · 소비기한 알 수 없음", disabled: off }); unk.checked = !l.made && !l.exp; made.disabled = exp.disabled = off || unk.checked;
    var note = el("input", { type: "text", id: "ln-" + l.id, "aria-label": "특이사항", placeholder: "특이사항", list: "inv-note-opts", disabled: off }); note.value = l.note || "";
    function guard(fn) { return function () { if (!needWho(fn)) return; fn(); }; }
    prod.addEventListener("change", guard(function () { if (!prod.value) { render(); return; } saveLine(l, { product_id: +prod.value }, tr); }));
    qty.addEventListener("change", guard(function () { saveLine(l, { qty: qty.value }, tr); }));
    function dates() {
      if (!made.value && !exp.value && !unk.checked) { toast("생산일이나 소비기한을 넣어 주세요. 둘 다 모르면 「알 수 없음」에 체크합니다.", true); return; }
      saveLine(l, { made: made.value || null, exp: exp.value || null }, tr);
    }
    made.addEventListener("change", guard(dates)); exp.addEventListener("change", guard(dates));
    unk.addEventListener("change", guard(function () {
      if (unk.checked) { made.value = ""; exp.value = ""; made.disabled = exp.disabled = true; saveLine(l, { made: null, exp: null }, tr); }
      else { made.disabled = exp.disabled = false; made.focus(); }
    }));
    note.addEventListener("change", guard(function () { saveLine(l, { note: note.value.trim() }, tr); }));
    var dd = dday(l), dimUp = dim([made, exp]); unk.addEventListener("change", dimUp);
    if (has16 && l.checked) tr.className = "chk";
    [el("td", { class: "k-prod pn" + (pface[l.product_id] ? " pface" : ""), style: pface[l.product_id] || null }, [has16 ? el("div", { class: "pwrap" }, [checkCell(l, tr, off), prod]) : prod]), el("td", { class: "k-qty num" }, [qty, boxHint(prod, qty, "lb-" + l.id)]), el("td", { class: "k-made" }, [made]), el("td", { class: "k-exp" }, [exp]), el("td", { class: "k-unk unk" }, [unk]),
      el("td", { class: dd[1] + " k-dd", id: "dd-" + l.id, text: dd[0] }),
      el("td", { class: "k-note grow" }, [note]), el("td", { class: "k-by hint", id: "by-" + l.id, text: l.counted_by }),
      el("td", { class: "k-del" }, [off ? null : el("button", { type: "button", class: "quiet plus1", id: "lx-" + l.id, text: "+", title: "같은 제품을 한 줄 더 넣습니다(날짜가 다를 때)", "aria-label": label(l.product_id) + " 한 줄 더",
          onclick: function () { var key = l.place_id + "-" + l.product_id; extra[key] = true; focusNext = "xq-" + key; render(); } }),
        has16 ? discardButton(l, off) : null, off ? null : el("button", { type: "button", class: "quiet", text: "×", title: "이 줄 지우기", "aria-label": "이 줄 지우기", onclick: function () {
        db.from("inv_lines").delete().eq("id", l.id).then(ok).then(function () {
          lines.splice(lines.indexOf(l), 1); keepUndo(l);
          toast("「" + label(l.product_id) + "」 줄을 지웠습니다. 잘못 지웠으면 오른쪽 아래 「되돌리기」를 누르세요."); render();
        }, function (e) { toast("지우지 못했습니다: " + fail(e), true); });
      } })])
    ].forEach(function (td) { if (td) tr.appendChild(td); });
    return tr;
  }
  var drafts = {};     // 공간마다 「더하기」 줄에 넣던 값
  function addRow(place) {
    var pid = "ap-" + place.id;
    var prod = productSelect(pid, null, place.name + "에 더할 제품");
    var qty = el("input", { type: "number", id: "aq-" + place.id, min: "0", step: "any", inputmode: "decimal", placeholder: "수량", "aria-label": "수량" });
    var made = el("input", { type: "date", id: "am-" + place.id, "aria-label": "생산일" });
    var exp = el("input", { type: "date", id: "ae-" + place.id, "aria-label": "소비기한" });
    var unk = el("input", { type: "checkbox", id: "au-" + place.id, "aria-label": "생산일 · 소비기한 알 수 없음" });
    var note = el("input", { type: "text", id: "an-" + place.id, placeholder: "특이사항", list: "inv-note-opts", "aria-label": "특이사항" });
    // 넣던 값은 화면을 다시 그려도 남는다(작성자를 고르거나 다른 칸을 저장해도 지워지지 않게)
    var df = drafts[place.id] = drafts[place.id] || { prod: "", qty: "", made: "", exp: "", unk: false, note: "" };
    prod.value = df.prod; if (prod.value !== df.prod) df.prod = ""; qty.value = df.qty; made.value = df.made; exp.value = df.exp; unk.checked = df.unk; made.disabled = exp.disabled = df.unk; note.value = df.note;
    var dimUp = dim([made, exp]); unk.addEventListener("change", function () { setTimeout(dimUp, 0); });
    function keep() { df.prod = prod.value; df.qty = qty.value; df.made = made.value; df.exp = exp.value; df.unk = unk.checked; df.note = note.value; }
    prod.addEventListener("change", keep);
    unk.addEventListener("change", function () { made.disabled = exp.disabled = unk.checked; if (unk.checked) { made.value = ""; exp.value = ""; } keep(); });
    [qty, made, exp, note].forEach(function (i) { i.addEventListener("input", keep); i.addEventListener("change", keep); });
    function add() {
      if (busy || !needWho(add)) return;
      if (!prod.value) { toast("제품을 골라 주세요.", true); prod.focus(); return; }
      if (qty.value === "" || !(num(qty.value) >= 0)) { toast("수량을 넣어 주세요.", true); qty.focus(); return; }
      if (!made.value && !exp.value && !unk.checked) { toast("생산일이나 소비기한을 넣어 주세요. 둘 다 모르면 「알 수 없음」에 체크합니다.", true); made.focus(); return; }
      if (!dual && made.value && exp.value) toast("서버 준비(SQL) 전이라 소비기한만 저장합니다.", true);
      busy = true;
      var row = Object.assign({ place_id: place.id, product_id: +prod.value, qty: num(qty.value), note: note.value.trim(), counted_by: who }, dateCols(made.value, exp.value));
      ensureSheet().then(function (s) {
        row.sheet_id = s.id;
        return db.from("inv_lines").insert(row).select(lineCols(LINE)).single().then(ok);
      }).then(function (l) { busy = false; lines.push(norm(l)); delete drafts[place.id]; focusNext = pid; render(); },
        function (e) { busy = false; toast("더하지 못했습니다: " + fail(e), true); });
    }
    [qty, made, exp, note].forEach(function (i) { i.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); add(); } }); });
    return el("tr", { class: "addrow" }, [el("td", { class: "k-prod" }, [has16 ? el("div", { class: "pwrap" }, [el("span", { class: "chkgap" }), prod]) : prod]), el("td", { class: "k-qty num" }, [qty, boxHint(prod, qty, "ab-" + place.id)]), el("td", { class: "k-made" }, [made]), el("td", { class: "k-exp" }, [exp]), el("td", { class: "k-unk unk" }, [unk]), el("td", { class: "k-dd" }), el("td", { class: "k-note grow" }, [note]),
      el("td", { class: "k-add", colspan: "2" }, [el("button", { type: "button", class: "primary", id: "add-" + place.id, text: "더하기", onclick: add })])]);
  }
  var focusNext = null;
  // 지우기 되돌리기(101장): 이 장(날짜 · 시작/끝)에서 × 로 지운 줄을 최근 것부터 10번까지 되살린다. 되살린 줄은 지우기 전 값(수량 · 날짜 · 특이사항 · 확인 · 폐기) 그대로다.
  var undo = [], UNDO_MAX = 10;
  var LINE_KEEP = ["sheet_id", "place_id", "product_id", "qty", "note", "counted_by", "date_kind", "lot_date", "made_date", "exp_date", "checked", "discard_qty"];
  function keepUndo(l) {
    var row = {}; LINE_KEEP.forEach(function (c) { if (l[c] !== undefined) row[c] = l[c]; });
    undo.push({ row: row, at: date + "|" + phase }); if (undo.length > UNDO_MAX) undo.shift();
  }
  function undoList() { var at = date + "|" + phase; return undo.filter(function (u) { return u.at === at; }); }
  function undoLast() {
    var mine = undoList(); if (busy || !mine.length) return;
    var u = mine[mine.length - 1]; busy = true;
    db.from("inv_lines").insert(u.row).select(lineCols(LINE)).single().then(ok).then(function (l) {
      busy = false; undo.splice(undo.indexOf(u), 1); lines.push(norm(l)); focusNext = "undo-del";
      toast("「" + label(l.product_id) + "」 줄을 되살렸습니다." + (undoList().length ? " 더 되돌릴 수 있는 줄 " + undoList().length + "개." : "")); render();
    }, function (e) { busy = false; toast("되돌리지 못했습니다: " + fail(e), true); render(); });
  }
  function undoButton() {
    var n = undoList().length;
    if (!n || locked()) return null;
    return el("button", { type: "button", id: "undo-del", class: "undo", disabled: busy, title: "× 로 지운 줄을 최근 것부터 되살립니다", text: "↶ 되돌리기 (" + n + ")", onclick: undoLast });
  }
  // 0 줄(100장): 공간마다 쓰는 중인 제품이 모두 서고, 센 줄이 없는 제품은 수량 0 으로 보인다. 수량(0보다 큼)과 날짜(또는 「알 수 없음」)를 넣으면 그 자리에서 줄로 저장된다.
  //   그 공간에서 숨긴 제품(0027)은 0 줄로 나오지 않는다. 센 줄이 있으면 숨겼어도 그 줄은 보인다.
  var zdrafts = {};
  function zeroIds(place, mine) {
    var has = {}; mine.forEach(function (l) { has[l.product_id] = 1; });
    return products.filter(function (p) { return p.active !== false && !has[p.id] && !isHidden(place.id, p.id); }).map(function (p) { return p.id; });
  }
  // 센 줄과 0 줄을 한 표에: 기본 순서면 제품 순서대로 끼워 넣고, 칸으로 줄을 세웠으면 0 줄은 아래에 둔다
  function withZeros(ls, zs, place) {
    var out, i = 0;
    if (csort.key) out = ls.map(function (l) { return { l: l }; }).concat(zs.map(function (z) { return { z: z }; }));
    else {
      out = [];
      ls.forEach(function (l) { while (i < zs.length && rank(zs[i]) < rank(l.product_id)) out.push({ z: zs[i++] }); out.push({ l: l }); });
      while (i < zs.length) out.push({ z: zs[i++] });
    }
    // 「+」로 연 빈 줄: 그 제품의 마지막 줄 바로 아래
    Object.keys(extra).forEach(function (key) {
      var pp = key.split("-"); if (+pp[0] !== place.id) return;
      var pid = +pp[1], last = -1; out.forEach(function (x, j) { if (x.l && x.l.product_id === pid) last = j; });
      if (last < 0) { delete extra[key]; return; }
      out.splice(last + 1, 0, { x: pid });
    });
    return out;
  }
  // 같은 제품 한 줄 더(101장 · 게시판 6번): 센 줄의 「+」 → 그 제품의 마지막 줄 아래에 빈 줄(ex). 날짜가 다른 같은 제품을 넣는다. 꼴과 저장은 0 줄과 같다.
  var extra = {};
  function zeroRow(place, pid, ex) {
    var k = place.id + "-" + pid, off = locked(), P = ex ? "x" : "z", dk = P + k;
    if (ex && off) return null;
    var tr = el("tr", { class: "zero" + (ex ? " extra" : ""), id: (ex ? "extra-" : "zero-") + k, "data-pid": pid });
    var name = el("td", { class: "k-prod pn" + (pface[pid] ? " pface" : ""), style: pface[pid] || null }, [has16 ? el("div", { class: "pwrap" }, [el("span", { class: "chkgap" }), el("span", { class: "zname", text: label(pid) })]) : el("span", { class: "zname", text: label(pid) })]);
    if (off) {
      [name, el("td", { class: "k-qty num" }, [el("span", { id: "zq-" + k, text: "0" })]), el("td", { class: "k-made" }), el("td", { class: "k-exp" }), el("td", { class: "k-unk" }), el("td", { class: "k-dd" }), el("td", { class: "k-note" }), el("td", { class: "k-by" }), el("td", { class: "k-del" })].forEach(function (td) { tr.appendChild(td); });
      return tr;
    }
    var df = zdrafts[dk] = zdrafts[dk] || { qty: ex ? "" : "0", made: "", exp: "", unk: false, note: "" };
    var qty = el("input", { type: "number", id: P + "q-" + k, placeholder: "수량", min: "0", step: "any", inputmode: "decimal", "aria-label": label(pid) + " 수량" }); qty.value = df.qty;
    var made = el("input", { type: "date", id: P + "m-" + k, "aria-label": "생산일" }); made.value = df.made;
    var exp = el("input", { type: "date", id: P + "e-" + k, "aria-label": "소비기한" }); exp.value = df.exp;
    var unk = el("input", { type: "checkbox", id: P + "u-" + k, "aria-label": "생산일 · 소비기한 알 수 없음" }); unk.checked = df.unk; made.disabled = exp.disabled = df.unk;
    var note = el("input", { type: "text", id: P + "n-" + k, placeholder: "특이사항", list: "inv-note-opts", "aria-label": "특이사항" }); note.value = df.note;
    var say = el("td", { class: "k-dd hint", id: P + "s-" + k });
    var zbx = el("span", { class: "bx under", id: P + "b-" + k });
    var dimUp = dim([made, exp]);
    function keep() { df.qty = qty.value; df.made = made.value; df.exp = exp.value; df.unk = unk.checked; df.note = note.value; if (df.qty === (ex ? "" : "0") && !df.made && !df.exp && !df.unk && !df.note.trim()) delete zdrafts[dk]; else zdrafts[dk] = df; }
    function ready() { return num(qty.value) > 0 && (made.value || exp.value || unk.checked); }
    function tell() { zbx.textContent = boxText(pid, qty.value); var need = num(qty.value) > 0 && !(made.value || exp.value || unk.checked); say.textContent = need ? "날짜를 넣어 주세요" : ""; say.className = (need ? "warn" : "hint") + " k-dd"; }
    function save() {
      keep(); tell();
      if (!ready() || busy) return;
      if (!needWho(save)) return;
      if (!dual && made.value && exp.value) toast("서버 준비(SQL) 전이라 소비기한만 저장합니다.", true);
      // 저장한 뒤에는 다음 0 줄의 수량 칸으로 간다
      var nx = tr.nextElementSibling; while (nx && !nx.classList.contains("zero")) nx = nx.nextElementSibling;
      var nq = nx && nx.querySelector("input[type=number]"), nextId = nq ? nq.id : null;
      busy = true;
      var row = Object.assign({ place_id: place.id, product_id: pid, qty: num(qty.value), note: note.value.trim(), counted_by: who }, dateCols(made.value, exp.value));
      ensureSheet().then(function (s) { row.sheet_id = s.id; return db.from("inv_lines").insert(row).select(lineCols(LINE)).single().then(ok); })
        .then(function (l) { busy = false; lines.push(norm(l)); delete zdrafts[dk]; if (ex) delete extra[k]; focusNext = nextId; render(); },
          function (e) { busy = false; toast("저장하지 못했습니다: " + fail(e), true); render(); });
    }
    qty.addEventListener("focus", function () { if (qty.value === "0") qty.select(); });
    [qty, made, exp, note].forEach(function (i) { i.addEventListener("input", function () { keep(); tell(); }); i.addEventListener("change", save); });
    unk.addEventListener("change", function () { made.disabled = exp.disabled = unk.checked; if (unk.checked) { made.value = ""; exp.value = ""; } dimUp(); save(); });
    qty.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); if (ready()) save(); else if (num(qty.value) > 0) made.focus(); } });
    [made, exp, note].forEach(function (i) { i.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); save(); } }); });
    tell();
    [name, el("td", { class: "k-qty num" }, [qty, zbx]), el("td", { class: "k-made" }, [made]), el("td", { class: "k-exp" }, [exp]), el("td", { class: "k-unk unk" }, [unk]), say,
      el("td", { class: "k-note grow" }, [note]), el("td", { class: "k-by" }),
      el("td", { class: "k-del" }, [ex ? el("button", { type: "button", class: "quiet", id: "xc-" + k, text: "취소", title: "이 빈 줄을 닫습니다", onclick: function () { delete extra[k]; delete zdrafts[dk]; render(); } })
        : has27 ? el("button", { type: "button", class: "quiet zhide", id: "zh-" + k, text: "숨기기", title: "이 공간에서 이 제품을 0 줄로 보이지 않게 합니다. 아래 「숨긴 제품」에서 다시 보이게 합니다.", onclick: function () { setHidden(place, pid, true); } }) : null])
    ].forEach(function (td) { tr.appendChild(td); });
    return tr;
  }
  // 숨기기 · 다시 보이기(0027): 모든 기기 · 모든 사람에게 같다. 센 줄은 건드리지 않는다.
  var hideOpen = {};
  function setHidden(place, pid, on) {
    if (busy) return;
    busy = true;
    var q = on ? db.from("inv_place_hidden").insert({ place_id: place.id, product_id: pid, hidden_by: (who || "").slice(0, 40) })
      : db.from("inv_place_hidden").delete().eq("place_id", place.id).eq("product_id", pid);
    q.then(ok).then(function () {
      busy = false;
      if (on) { (hidden[place.id] = hidden[place.id] || {})[pid] = 1; delete zdrafts["z" + place.id + "-" + pid]; } else if (hidden[place.id]) delete hidden[place.id][pid];
      toast(on ? "「" + label(pid) + "」을(를) " + place.name + "에서 숨겼습니다. 아래 「숨긴 제품」에서 다시 보이게 할 수 있습니다." : "「" + label(pid) + "」을(를) " + place.name + "에 다시 보이게 했습니다.");
      focusNext = on ? null : "zq-" + place.id + "-" + pid; render();
    }, function (e) { busy = false; toast((on ? "숨기지" : "다시 보이게 하지") + " 못했습니다: " + (/duplicate|unique/i.test(fail(e)) ? "이미 숨긴 제품입니다." : fail(e)), true); render(); });
  }
  function hiddenBox(place) {
    if (!has27) return null;
    var ids = products.filter(function (p) { return isHidden(place.id, p.id); }).map(function (p) { return p.id; });
    if (!ids.length) return null;
    var open = !!hideOpen[place.id];
    return el("div", { class: "hidbox", id: "hidbox-" + place.id }, [
      el("button", { type: "button", class: "quiet", id: "hid-toggle-" + place.id, "aria-expanded": open ? "true" : "false", text: "숨긴 제품 " + ids.length + "개 " + (open ? "접기" : "보기"), onclick: function () { hideOpen[place.id] = !open; render(); } }),
      open ? el("div", { class: "hidlist" }, ids.map(function (pid) {
        return el("span", { class: "hiditem" }, [el("span", { text: label(pid) }), el("button", { type: "button", id: "unhide-" + place.id + "-" + pid, text: "다시 보이기", onclick: function () { setHidden(place, pid, false); } })]);
      })) : null]);
  }
  // 직전 기록(바로 앞의 시작 또는 끝)을 그대로 가져와서, 달라진 곳만 고치게 한다
  function copyPrevious() {
    if (busy || !needWho(copyPrevious)) return;
    busy = true; render();
    db.from("inv_sheets").select(sheetCols("id, count_date, phase")).lte("count_date", date).order("count_date", { ascending: false }).limit(12).then(ok).then(function (ss) {
      ss = ss.filter(function (s) { return !skippedOf(s); }).filter(function (s) { return s.count_date < date || (s.count_date === date && phase === "close" && s.phase === "open"); })
        .sort(function (a, b) { return a.count_date === b.count_date ? (a.phase === "close" ? -1 : 1) : (a.count_date < b.count_date ? 1 : -1); });
      function tryAt(i) {
        if (i >= ss.length) return null;
        // tm 에서 받은 줄 · tm 전용 공간의 줄은 가져오지 않는다(54장 · 서버도 막는다)
        return db.from("inv_lines").select(cols("place_id, product_id, qty, note") + (has13 ? ", source" : "")).eq("sheet_id", ss[i].id).order("id").then(ok).then(function (ls) {
          ls = ls.filter(function (l) { return !isTm(l) && !tmPlace(l.place_id); });
          return ls.length ? { from: ss[i], lines: ls } : tryAt(i + 1);
        });
      }
      return tryAt(0);
    }).then(function (found) {
      if (!found) { busy = false; toast("가져올 직전 기록이 없습니다."); render(); return; }
      return ensureSheet().then(function (s) {
        return db.from("inv_lines").insert(found.lines.map(function (l) { norm(l); return Object.assign({ sheet_id: s.id, place_id: l.place_id, product_id: l.product_id, qty: num(l.qty), note: l.note || "", counted_by: who }, dateCols(l.made, l.exp)); }))
          .select(lineCols(LINE)).then(ok);
      }).then(function (ls) {
        busy = false; lines = lines.concat(ls.map(norm));
        toast(short(found.from.count_date) + " " + PHASE[found.from.phase] + " 기록 " + ls.length + "줄을 가져왔습니다(특이사항 " + ls.filter(function (l) { return l.note; }).length + "줄 포함). 달라진 수량 · 특이사항만 고쳐 주세요."); render();
      });
    }).then(null, function (e) { busy = false; toast("가져오지 못했습니다: " + fail(e), true); render(); });
  }
  function whoPicker() {
    var act = people.filter(function (p) { return p.active; });
    if (who && whoAsk) return el("div", { class: "row whos ask", id: "who-row", role: "alert" }, [
      el("strong", { text: "작성자가 " + who + " 님이 맞나요?" }),
      el("button", { type: "button", class: "primary", id: "who-yes", text: "네, 맞습니다", onclick: function () { setWho(who); } }),
      el("button", { type: "button", id: "who-no", text: "아니요, 다른 사람입니다", onclick: function () { who = ""; whoAsk = false; keepWho(); render(); } }),
      el("span", { class: "hint", text: "한동안 쓰지 않아 다시 여쭙니다. 넣던 내용은 그대로 있습니다." })]);
    if (who) return el("div", { class: "row whos", id: "who-row" }, [el("span", { class: "label", text: "작성자" }), el("strong", { id: "who-now", text: who }),
      el("button", { type: "button", id: "who-change", text: "바꾸기", onclick: function () { who = ""; keepWho(); render(); } })]);
    var kids = [el("strong", { text: "누가 세나요? 이름을 눌러 주세요." })];
    act.forEach(function (p) { kids.push(el("button", { type: "button", class: "who", text: p.name, onclick: function () { setWho(p.name); } })); });
    if (!act.length) {
      var free = el("input", { type: "text", id: "who-free", placeholder: "이름", "aria-label": "작성자 이름" });
      function take() { var v = free.value.trim(); if (v) setWho(v); }
      free.addEventListener("change", take);
      kids.push(free, el("button", { type: "button", class: "primary", id: "who-ok", text: "확인", onclick: take }), el("span", { class: "hint", text: isOwner ? "「설정」에서 작성자 이름을 넣어 두면 단추로 고릅니다." : "관리자가 작성자 이름을 넣어 두면 단추로 고릅니다." }));
    }
    kids.push(el("span", { class: "hint", text: "한 번 고르면 이 기기에서 계속 이어집니다. 넣던 내용은 지워지지 않습니다." }));
    return el("div", { class: "row whos pick", id: "who-row" }, kids);
  }
  // 세기 표의 줄 순서: 기본은 제품 순서(제품 등록에서 정한 순서 · 같은 제품은 넣은 순서). 칸 이름을 누르면 그 칸으로, 한 번 더 누르면 거꾸로, 또 누르면 기본으로 돌아간다. 빈 값은 늘 아래.
  var csort = { key: "", dir: 1 };
  var SORTV = { prod: function (l) { var p = products.filter(function (x) { return x.id === l.product_id; })[0]; return p ? p.short_name || p.name : ""; }, qty: function (l) { return num(l.qty); },
    made: function (l) { return l.made || ""; }, exp: function (l) { return l.exp || ""; }, note: function (l) { return l.note || ""; }, by: function (l) { return l.counted_by || ""; } };
  function sorted(ls) {
    var f = SORTV[csort.key];
    if (!f) return ls.map(function (l, i) { return [rank(l.product_id), i, l]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (x) { return x[2]; });
    return ls.map(function (l, i) { return [f(l), i, l]; }).sort(function (a, b) {
      var ea = a[0] === "", eb = b[0] === ""; if (ea !== eb) return ea ? 1 : -1;
      var d = typeof a[0] === "number" ? a[0] - b[0] : String(a[0]).localeCompare(String(b[0]), "ko");
      return d ? d * csort.dir : a[1] - b[1];
    }).map(function (x) { return x[2]; });
  }
  function sortHead(text, key) {
    if (!key) return el("th", { text: text });
    var on = csort.key === key;
    return el("th", { "aria-sort": on ? (csort.dir > 0 ? "ascending" : "descending") : null }, [el("button", { type: "button", class: "sorth" + (on ? " on" : ""), "data-sort": key, title: "누르면 이 칸으로 줄을 세웁니다",
      text: text + (on ? (csort.dir > 0 ? " ▲" : " ▼") : ""), onclick: function () { if (!on) csort = { key: key, dir: 1 }; else if (csort.dir > 0) csort.dir = -1; else csort = { key: "", dir: 1 }; render(); } })]);
  }
  // 공간 안에서 제품별로 모아 보기: 같은 제품이 날짜가 달라 여러 줄이어도 한 줄로 합친다
  var cmode = "lines";
  function placeSum(p, mine, sum) {
    var by = {}, order = [];
    mine.forEach(function (l) {
      var g = by[l.product_id]; if (!g) { g = by[l.product_id] = { id: l.product_id, qty: 0, n: 0, first: null }; order.push(g); }
      g.qty += num(l.qty); g.n++; var ex = expiryOf(l); if (ex && (!g.first || ex < g.first)) g.first = ex;
    });
    function nm(g) { return label(g.id); }
    order.sort(function (a, b) { return byRank(a.id, b.id); });
    var tb = el("tbody", {}, order.map(function (g) {
      var left = g.first ? daysBetween(today(), g.first) : null;
      return el("tr", {}, [pcell(g.id, nm(g)), qcell(g.id, g.qty), el("td", { class: "num", text: g.n + "줄" }),
        el("td", { class: left != null && left <= 3 ? "bad" : "", text: g.first ? g.first + " (" + (left < 0 ? "지남" : left === 0 ? "오늘" : "D-" + left) + ")" : "" })]);
    }));
    return el("div", { class: "inner place", id: "place-" + p.id }, [
      el("div", { class: "row", style: "justify-content:space-between" }, [el("h2", { text: p.name }), el("span", { class: "hint", text: order.length + "가지 · " + fmt(sum) + "개" })]),
      order.length ? el("div", { class: "tablewrap" }, [el("table", { class: "inv psum", id: "psum-" + p.id }, [el("thead", {}, [el("tr", {}, ["제품", "합계", "줄 수", "가장 빠른 소비기한"].map(function (h) { return el("th", { text: h }); }))]), tb])])
        : el("p", { class: "hint", text: "센 것이 없습니다." })]);
  }
  // 모든 공간을 합친 제품 표(50장): 만드는 제품이 모두 제품 순서대로 서고, 센 것이 없는 제품은 0 이다
  function allSum() {
    var by = {}, has = {}, total = 0;
    lines.forEach(function (l) { has[l.product_id] = 1; var g = by[l.product_id] = by[l.product_id] || { qty: 0, n: 0 }; g.qty += num(l.qty); g.n++; total += num(l.qty); });
    var ids = shownIds(has);
    var tb = el("tbody", {}, ids.map(function (id) {
      var g = by[id] || { qty: 0, n: 0 };
      return el("tr", { class: g.n ? "" : "zero", "data-pid": id }, [pcell(id, label(id)), qcell(id, g.qty), el("td", { class: "num", text: g.n + "줄" })]);
    }));
    return el("div", { class: "inner place", id: "place-all" }, [
      el("div", { class: "row", style: "justify-content:space-between" }, [el("h2", { text: "전체 (모든 공간)" }), el("span", { class: "hint", text: ids.length + "가지 · " + fmt(total) + "개" })]),
      el("p", { class: "hint", text: "만드는 제품이 모두 제품 순서대로 나옵니다. 센 것이 없는 제품은 0 입니다." }),
      el("div", { class: "tablewrap" }, [el("table", { class: "inv psum", id: "psum-all" }, [el("thead", {}, [el("tr", {}, ["제품", "합계", "줄 수"].map(function (h) { return el("th", { text: h }); }))]), tb])])]);
  }
  function countView() {
    var d = el("input", { type: "date", id: "count-date", "aria-label": "날짜" }); d.value = date;
    d.addEventListener("change", function () { if (d.value) { date = d.value; loadSheet(); render(); } });
    var kids = [el("div", { class: "row tabbar" }, [el("label", { for: "count-date", text: "날짜" }), d,
      el("div", { class: "seg", role: "group", "aria-label": "언제 세는가" }, Object.keys(PHASE).map(function (p) {
        return el("button", { type: "button", id: "phase-" + p, class: phase === p ? "on" : "", "aria-pressed": phase === p ? "true" : "false", text: PHASE[p], onclick: function () { if (phase !== p) { phase = p; loadSheet(); render(); } } });
      })),
      date !== today() ? el("span", { class: "warn", text: "오늘이 아닌 날짜입니다." }) : null]), whoPicker()];
    if (sheetState === "") { loadSheet(); }
    if (sheetState !== "ready") { kids.push(el("p", { class: sheetState === "error" ? "warn" : "hint", role: "status", text: sheetState === "error" ? "불러오지 못했습니다: " + loadErr : "불러오는 중입니다." })); return kids; }
    var act = places.filter(function (p) { return p.active || lines.some(function (l) { return l.place_id === p.id; }); });
    if (!act.length) { kids.push(el("p", { class: "hint", text: isOwner ? "먼저 「설정」에서 공간(어디에 두는지)을 넣어 주세요." : "관리자가 공간을 넣어 두어야 셀 수 있습니다." })); return kids; }
    var total = 0; lines.forEach(function (l) { total += num(l.qty); });
    var skip = has16 && skippedOf(sheet), disc = 0; lines.forEach(function (l) { disc += num(l.discard_qty); });
    kids.push(el("div", { class: "stats" }, [
      el("span", { text: short(date) + " " + PHASE[phase] }), el("span", { text: lines.length + "줄 · 합계 " + fmt(total) + "개" }),
      has16 && lines.length ? el("span", { id: "chk-count", text: chkText() }) : null, has16 && disc > 0 ? el("span", { id: "disc-total", class: "bad", text: "폐기 " + fmt(disc) + "개" }) : null,
      skip ? el("span", { class: "bad", id: "skip-mark", text: "세지 못함" }) : null,
      sheet && sheet.done ? el("span", { class: "done", id: "done-mark", text: "마침" + (sheet.done_by ? " (" + sheet.done_by + ")" : "") }) : el("span", { class: "hint", text: "세는 중" })]));
    kids.push(noteList(), calcButton());
    var ub = undoButton(); if (ub) kids.push(ub);   // 오른쪽 아래(계산기 위)에 떠 있다 — 아래에서 지워도 바로 누른다
    if (locked()) kids.push(el("p", { class: "hint", text: "마친 기록입니다. 고칠 일이 있으면 관리자에게 알려 주세요." }));
    // 세지 못함(51장): 이 때(하루 시작 · 하루 끝)를 제대로 세지 못했다는 표시. 켜면 날짜별 보기 · 통계가 이 때의 수를 0 으로 읽지 않는다.
    if (has16) {
      var sk = el("input", { type: "checkbox", id: "skip-box", disabled: locked() || busy }); sk.checked = skip;
      sk.addEventListener("change", function () {
        var v = sk.checked;
        function go() {
          busy = true;
          ensureSheet().then(function (s2) { return db.from("inv_sheets").update({ skipped: v }).eq("id", s2.id).then(ok); }).then(function () {
            busy = false; sheet.skipped = v; day = null; soon = null; stats = null;
            toast(v ? PHASE[phase] + "을 「세지 못함」으로 적었습니다." : "「세지 못함」을 풀었습니다."); render();
          }, function (e) { busy = false; toast("적지 못했습니다: " + fail(e), true); render(); });
        }
        if (!needWho(go)) { sk.checked = !v; return; }
        go();
      });
      kids.push(el("label", { class: "check skipline" + (skip ? " on" : ""), id: "skip-row" }, [sk, el("span", { text: "이번 " + PHASE[phase] + "은 세지 못함" }),
        el("span", { class: "hint", text: "제대로 세지 못한 때에 체크합니다. 날짜별 보기에 0 이 아니라 「세지 못함」으로 나옵니다." })]));
      if (skip) {
        kids.push(el("p", { class: "hint", id: "skip-note", text: lines.length ? "넣어 둔 " + lines.length + "줄은 그대로 있습니다. 체크를 풀면 다시 보이고 다시 셈에 들어갑니다." : "센 줄이 없습니다. 세게 되면 체크를 풀고 넣습니다." }));
        return kids.concat(noteBox());
      }
    }
    if (!lines.some(function (l) { return !isTm(l); }) && !locked()) kids.push(el("div", { class: "row" }, [
      el("button", { type: "button", id: "copy-prev", disabled: busy, text: "직전 기록 가져오기", onclick: copyPrevious }),
      el("span", { class: "hint", text: "바로 앞에 센 기록을 그대로 가져와서, 달라진 수량만 고칩니다. 처음부터 세려면 아래에서 한 줄씩 더합니다." })]));
    if (lines.length) kids.push(el("div", { class: "row" }, [el("span", { class: "label", text: "보기" }), el("div", { class: "seg", role: "group", "aria-label": "보기" }, [["lines", "줄별 (넣고 고치기)"], ["sum", "제품별 합계"]].map(function (m) {
      return el("button", { type: "button", id: "cmode-" + m[0], class: cmode === m[0] ? "on" : "", "aria-pressed": cmode === m[0] ? "true" : "false", text: m[1], onclick: function () { cmode = m[0]; render(); } });
    }))]));
    else cmode = "lines";
    if (cmode === "sum") kids.push(allSum());
    act.forEach(function (p) {
      var mine = lines.filter(function (l) { return l.place_id === p.id; }), sum = 0;
      mine.forEach(function (l) { sum += num(l.qty); });
      if (cmode === "sum") { kids.push(placeSum(p, mine, sum)); return; }
      var zs = p.tm_only ? [] : zeroIds(p, mine);
      var tb = el("tbody"); withZeros(sorted(mine), zs, p).forEach(function (x) { if (x.z || x.x) { var zr = zeroRow(p, x.z || x.x, !!x.x); if (zr) tb.appendChild(zr); return; } var l = x.l; tb.appendChild(lineRow(l)); if (has16 && discOpen === l.id && !locked() && !isTm(l)) tb.appendChild(discRow(l, 9)); if (has17 && isTm(l) && tmOpen === l.id && !locked()) tb.appendChild(tmEditRow(l)); });
      if (!locked() && !p.tm_only) tb.appendChild(addRow(p));
      kids.push(el("div", { class: "inner place" + (p.tm_only ? " tmplace" : ""), id: "place-" + p.id }, [
        el("div", { class: "row", style: "justify-content:space-between" }, [el("h2", { text: p.name }), el("span", { class: "hint", id: "place-sum-" + p.id, text: mine.length + "줄 · " + fmt(sum) + "개" + (zs.length ? " · 0인 제품 " + zs.length + "가지" : "") })]),
        p.tm_only ? el("p", { class: "hint", id: "tm-note-" + p.id, text: "tm(사르르 재고 앱)에서 보낸 수가 자동으로 들어옵니다. " + (has17 ? "줄을 더할 수는 없고, 「수정」으로 고친 값은 하네뜨에만 남습니다." : "여기서는 넣거나 고치지 않습니다.") + (mine.length ? "" : " 이 때에 받은 줄이 없습니다.") }) : null,
        p.tm_only && !mine.length ? null : el("div", { class: "tablewrap" }, [el("table", { class: "inv" + (p.tm_only ? " tmtable nocard" : " card2") }, [el("thead", {}, [el("tr", {}, [[has16 ? "확인 · 제품" : "제품", "prod"], ["수량", "qty"], ["생산일", "made"], ["소비기한", "exp"], ["알 수 없음"], [""], ["특이사항", "note"], ["작성자", "by"], [has16 ? "폐기" : ""]].filter(function (h, i) { return !p.tm_only || i < 4 || i === 5 || (has17 && i === 8); }).map(function (h) { return sortHead(!p.tm_only ? h[0] : h[0] === "확인 · 제품" ? "제품" : h[0] === "폐기" ? "" : h[0], h[1]); }))]), tb])]), p.tm_only ? null : hiddenBox(p)]));
    });
    return kids.concat(noteBox());
  }
  // 특이사항 칸 + 「마침」 · 「다시 열기」 단추(세지 못함으로 적은 때에도 그대로 나온다)
  function noteBox() {
    var note = el("textarea", { id: "sheet-note", rows: "2", placeholder: "오늘의 특이사항 (예: 냉장고 2번 온도 높음, 파손 3개 폐기)", "aria-label": "특이사항", disabled: locked() }); note.value = sheet ? sheet.note || "" : "";
    note.addEventListener("change", function () {
      var v = note.value.trim();
      ensureSheet().then(function (s) { return db.from("inv_sheets").update({ note: v }).eq("id", s.id).then(ok); }).then(function () { sheet.note = v; toast("특이사항을 적어 두었습니다."); }, function (e) { toast("적지 못했습니다: " + fail(e), true); });
    });
    return [el("div", { class: "inner" }, [el("h2", { text: "특이사항" }), note,
      el("div", { class: "row" }, [
        sheet && sheet.done
          ? (isOwner ? el("button", { type: "button", id: "reopen", class: "own", text: "다시 열기", onclick: function () {
              db.from("inv_sheets").update({ done: false, done_by: "" }).eq("id", sheet.id).then(function (r) { if (r.error) { toast("다시 열지 못했습니다: " + UI.why(r.error), true); return; } sheet.done = false; sheet.done_by = ""; render(); });
            } }) : null)
          : el("button", { type: "button", class: "primary", id: "finish", disabled: !lines.length && !(has16 && skippedOf(sheet)), text: PHASE[phase] + " 세기 마침", onclick: function () {
              if (!needWho()) return;
              db.from("inv_sheets").update({ done: true, done_by: who }).eq("id", sheet.id).then(function (r) {
                if (r.error) { toast("마치지 못했습니다: " + UI.why(r.error), true); return; }
                sheet.done = true; sheet.done_by = who; toast(short(date) + " " + PHASE[phase] + " 세기를 마쳤습니다."); render();
              });
            } }),
        el("span", { class: "hint", text: "줄은 넣는 대로 바로 저장됩니다. 「마침」을 누르면 이 기록을 잠급니다(관리자만 다시 엽니다)." })])])];
  }

  /* ---------- 날짜별 보기 ---------- */
  function loadDay() {
    var d = dayDate; day = { state: "loading" };
    Promise.all([readSheet(d, "open"), readSheet(d, "close")]).then(function (r) { if (d !== dayDate) return; day = { state: "ready", open: r[0], close: r[1] }; render(); },
      function (e) { day = { state: "error", note: fail(e) }; render(); });
  }
  // 날짜별 보기: 공간마다 표 하나(아래로 쌓기) 또는 공간을 가로로 나란히(같은 제품이 같은 줄). 위의 찾기 칸으로 제품을 걸러 본다.
  var dayLay = "tables", dayQ = "";
  function dayView() {
    var d = el("input", { type: "date", id: "day-date", "aria-label": "날짜" }); d.value = dayDate;
    d.addEventListener("change", function () { if (d.value) { dayDate = d.value; day = null; render(); } });
    if (daySort !== "date") daySort = "product";
    var sort = el("select", { id: "day-sort", "aria-label": "줄 순서" });
    [["product", "제품 순서"], ["date", "소비기한 빠른 순"]].forEach(function (o) { var op = el("option", { value: o[0], text: o[1] }); if (daySort === o[0]) op.selected = true; sort.appendChild(op); });
    sort.addEventListener("change", function () { daySort = sort.value; render(); });
    var q = el("input", { type: "search", id: "day-q", placeholder: "제품 이름 찾기 (예: 우유)", "aria-label": "제품 이름 찾기", autocomplete: "off" }); q.value = dayQ;
    var kids = [el("div", { class: "row tabbar" }, [el("label", { for: "day-date", text: "날짜" }), d,
      el("button", { type: "button", text: "◀ 하루 전", onclick: function () { dayDate = addDays(dayDate, -1); day = null; render(); } }),
      el("button", { type: "button", text: "하루 뒤 ▶", onclick: function () { dayDate = addDays(dayDate, 1); day = null; render(); } })]),
      el("div", { class: "row tabbar" }, [q,
        el("div", { class: "seg", role: "group", "aria-label": "표 놓는 방식" }, [["tables", "공간별 표"], ["wide", "가로로 나란히"]].map(function (m) {
          return el("button", { type: "button", id: "daylay-" + m[0], class: dayLay === m[0] ? "on" : "", "aria-pressed": dayLay === m[0] ? "true" : "false", text: m[1], onclick: function () { dayLay = m[0]; render(); } });
        })),
        dayLay === "tables" ? el("label", { for: "day-sort", text: "줄 순서" }) : null, dayLay === "tables" ? sort : null])];
    if (!day) loadDay();
    if (day.state !== "ready") { kids.push(el("p", { class: day.state === "error" ? "warn" : "hint", role: "status", text: day.state === "error" ? "불러오지 못했습니다: " + day.note : "불러오는 중입니다." })); return kids; }
    var body = el("div", { class: "daybody" }); fillDay(body);
    // 찾기 칸은 그대로 두고 아래만 다시 그린다(한글을 치는 중에 칸이 다시 만들어지면 글자가 끊긴다)
    q.addEventListener("input", function () { dayQ = q.value; fillDay(body); });
    kids.push(body);
    return kids;
  }
  function noteCell(notes) {
    return el("td", { class: "wide" }, notes.map(function (n, i) {
      if (!n.ph) return el("span", { class: "nt bad", text: n.text + (i < notes.length - 1 ? " / " : "") });
      return el("span", { class: "nt", tabindex: "0", "data-tip": PHASE[n.ph] + "에 작성함", title: PHASE[n.ph] + "에 작성함", text: n.text + (i < notes.length - 1 ? " / " : "") });
    }));
  }
  function fillDay(body) {
    body.textContent = "";
    var kids = { push: function (n) { if (n) body.appendChild(n); } };
    var heads = [];
    ["open", "close"].forEach(function (ph) {
      var x = day[ph], n = x.lines.length, by = {};
      x.lines.forEach(function (l) { if (l.counted_by) by[l.counted_by] = 1; });
      heads.push(el("div", { class: "inner" }, [el("h2", { text: PHASE[ph] }),
        skippedOf(x.sheet) ? el("p", { class: "bad", id: "day-skip-" + ph, text: "세지 못함" + (x.sheet.done && x.sheet.done_by ? " (" + x.sheet.done_by + ")" : "") + " — 이 때의 수는 0 이 아니라 모르는 값입니다." }) :
        el("p", { class: x.sheet ? "" : "hint", text: !x.sheet ? "기록이 없습니다." : n + "줄 · " + (x.sheet.done ? "마침" + (x.sheet.done_by ? " (" + x.sheet.done_by + ")" : "") : "세는 중") + (Object.keys(by).length ? " · 작성자 " + Object.keys(by).join(", ") : "") }),
        x.sheet && x.sheet.note ? el("p", { class: "note", text: "특이사항: " + x.sheet.note }) : null]));
    });
    kids.push(el("div", { class: "pair" }, heads));
    // 하루 끝은 「마침」을 눌러야 숫자를 보인다(세는 중인 숫자는 아직 믿을 수 없다)
    // 세지 못함(51장)으로 적힌 때는 줄이 있어도 수로 모으지 않는다(0 도 아니다 · 「-」)
    var skipped = { open: skippedOf(day.open.sheet), close: skippedOf(day.close.sheet) };
    // 53장(회원님 12-14): 하루 시작도 「마침」 뒤에만 아래 표에 나온다 — 세는 중인 수는 시작 · 끝 모두 아래에 안 뜬다
    var okPh = { open: !!(day.open.sheet && day.open.sheet.done) && !skipped.open, close: !!(day.close.sheet && day.close.sheet.done) && !skipped.close };
    var waitPh = { open: !okPh.open && !skipped.open && day.open.lines.length > 0, close: !okPh.close && !skipped.close && day.close.lines.length > 0 };
    var endOk = okPh.close, endWait = waitPh.close;
    // 같은 공간 · 제품 · 날짜인 줄을 시작과 끝으로 나란히 놓는다
    var rows = {}, order = [];
    ["open", "close"].forEach(function (ph) {
      if (!okPh[ph]) return;
      day[ph].lines.forEach(function (l) {
        var k = l.place_id + "|" + l.product_id + "|" + (l.made || "") + "|" + (l.exp || "");
        if (!rows[k]) { rows[k] = { place_id: l.place_id, product_id: l.product_id, made: l.made, exp: l.exp, open: null, close: null, notes: [], by: {}, disc: 0 }; order.push(k); }
        rows[k][ph] = (rows[k][ph] || 0) + num(l.qty); rows[k].disc += num(l.discard_qty);
        if (l.note) rows[k].notes.push({ ph: ph, text: l.note });
        if (l.counted_by) rows[k].by[l.counted_by] = 1;
      });
    });
    var all = order.map(function (k) { return rows[k]; });
    // 그 때를 셌는가(50장): 센 때는 줄이 없는 제품이 0 이고, 안 센 때는 「-」다. 하루 끝은 「마침」 뒤에만 센 것으로 본다.
    // 하루 시작은 줄이 하나라도 있어야 센 것으로 본다 — 장만 열리고(특이사항만 적는 등) 줄이 없는 때가 「전부 0」으로 읽히지 않게(51장)
    var counted = { open: okPh.open, close: okPh.close };
    function zero(ph) { return counted[ph] ? 0 : null; }
    if (!all.length && !counted.open && !counted.close && (skipped.open || skipped.close)) { kids.push(el("p", { class: "hint", id: "day-allskip", text: "이 날은 센 수가 없습니다(세지 못함)." })); return; }
    if (!all.length && !counted.open && !counted.close) { kids.push(el("p", { class: "hint", id: "day-none", text: waitPh.open || waitPh.close ? [waitPh.open ? "하루 시작" : null, waitPh.close ? "하루 끝" : null].filter(Boolean).join(" · ") + "은 세는 중입니다. 「마침」을 누르면 여기에 나옵니다." : "이 날에 센 기록이 없습니다." })); return; }
    if (waitPh.open) kids.push(el("p", { class: "hint", id: "day-openwait", text: "하루 시작은 세는 중이라 숫자를 보이지 않습니다. 세기 화면에서 「하루 시작 세기 마침」을 누르면 나옵니다." }));
    if (endWait) kids.push(el("p", { class: "hint", id: "day-endwait", text: "하루 끝은 세는 중이라 숫자를 보이지 않습니다. 세기 화면에서 「하루 끝 세기 마침」을 누르면 나옵니다." }));
    var byId = {}; products.forEach(function (p) { byId[p.id] = p; });
    function names(id) { var p = byId[id]; return p ? p.name + " " + (p.short_name || "") : ""; }
    function names0(k) { return products.some(function (p) { return p.active !== false && names(p.id).replace(/\s+/g, "").toLowerCase().indexOf(k) >= 0; }); }
    var key = dayQ.replace(/\s+/g, "").toLowerCase();
    var list = !key ? all : all.filter(function (r) { return names(r.product_id).replace(/\s+/g, "").toLowerCase().indexOf(key) >= 0; });
    function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
    function total(rs, ph) { var t = null; rs.forEach(function (r) { if (r[ph] != null) t = (t || 0) + r[ph]; }); return t; }
    // 폐기 수(51장): 그날 두 때에 적힌 것을 더한다. 0 이면 빈칸.
    function discOf(rs) { var t = 0; rs.forEach(function (r) { t += r.disc || 0; }); return t; }
    function discCell(v) { return el("td", { class: "num disc" + (v > 0 ? " bad" : ""), text: v > 0 ? fmt(v) : "" }); }
    var showDisc = has16;
    if (key) {
      var kinds = {}; list.forEach(function (r) { kinds[r.product_id] = 1; });
      kids.push(el("div", { class: "stats", id: "day-found" }, [el("span", { text: "「" + dayQ.trim() + "」 찾은 제품 " + Object.keys(kinds).length + "가지" }),
        el("span", { text: "시작 " + (total(list, "open") == null ? "-" : fmt(total(list, "open")) + "개") }), el("span", { text: "끝 " + (total(list, "close") == null ? "-" : fmt(total(list, "close")) + "개") })]));
      if (!list.length && !names0(key)) { kids.push(el("p", { class: "hint", text: "그런 이름의 제품이 없습니다." })); return; }
    }
    var act = places.filter(function (p) { return list.some(function (r) { return r.place_id === p.id; }); });
    // 표에 설 제품: 만드는 제품 전부(찾기 칸에 글이 있으면 그 이름만) + 이 날 줄이 있는 제품 — 제품 순서대로
    var hasRow = {}; list.forEach(function (r) { hasRow[r.product_id] = 1; });
    var showIds = shownIds(hasRow).filter(function (id) { return !key || hasRow[id] || names(id).replace(/\s+/g, "").toLowerCase().indexOf(key) >= 0; });
    function ptotal(rs, ph) { var t = total(rs, ph); return t == null ? zero(ph) : t; }
    function diffCell(o, c) { var df = o != null && c != null ? c - o : null; return el("td", { class: "num" + (df ? " diff" : ""), text: df == null ? "" : signed(df) }); }
    if (dayLay === "wide") {
      // 가로로 나란히: 줄 = 제품, 칸 = 공간(시작 · 끝). 날짜가 다른 줄은 제품으로 합친다.
      var ids = showIds;
      var h1 = el("tr", {}, [el("th", { rowspan: "2", text: "제품" })].concat(act.map(function (p) { return el("th", { colspan: "2", class: "grp", text: p.name }); })).concat([el("th", { colspan: showDisc ? "4" : "3", class: "grp sum", text: "합계" })]));
      var h2 = el("tr", {}, []); act.forEach(function () { h2.appendChild(el("th", { class: "grpstart", text: "시작" })); h2.appendChild(el("th", { text: "끝" })); });
      ["시작", "끝", "차이"].concat(showDisc ? ["폐기"] : []).forEach(function (t, i) { h2.appendChild(el("th", { class: i ? "" : "grpstart", text: t })); });
      var wb = el("tbody", {}, ids.map(function (id) {
        var mine = list.filter(function (r) { return r.product_id === id; });
        var tr = el("tr", { class: mine.length ? "" : "zero", "data-pid": id }, [pcell(id, pname[id] || "?")]);
        act.forEach(function (p) {
          var here = mine.filter(function (r) { return r.place_id === p.id; });
          var o = qcell(id, ptotal(here, "open")), c = qcell(id, ptotal(here, "close"));
          o.className += " grpstart"; tr.appendChild(o); tr.appendChild(c);
        });
        var so = qcell(id, ptotal(mine, "open")); so.className += " grpstart";
        tr.appendChild(so); tr.appendChild(qcell(id, ptotal(mine, "close"))); tr.appendChild(diffCell(ptotal(mine, "open"), ptotal(mine, "close")));
        if (showDisc) tr.appendChild(discCell(discOf(mine)));
        return tr;
      }));
      kids.push(el("div", { class: "tablewrap" }, [el("table", { class: "holds inv-day", id: "day-wide" }, [el("thead", {}, [h1, h2]), wb])]));
      kids.push(el("p", { class: "hint", text: "만드는 제품이 모두 제품 순서대로 나옵니다. 센 때에 줄이 없는 제품은 0, 세지 않은 때는 「-」 입니다. 날짜가 다른 줄은 제품별로 합쳤습니다. 날짜 · 특이사항은 「공간별 표」에서 봅니다." }));
      return;
    }
    list.sort(function (a, b) {
      var ea = expiryOf(a) || "9999", eb = expiryOf(b) || "9999";
      return daySort === "date" ? cmp(ea, eb) || byRank(a.product_id, b.product_id) : byRank(a.product_id, b.product_id) || cmp(ea, eb);
    });
    act.forEach(function (p) {
      var mine = list.filter(function (r) { return r.place_id === p.id; });
      var tb = el("tbody", {}, mine.map(function (r) {
        return el("tr", {}, [pcell(r.product_id, pname[r.product_id] || "?"), qcell(r.product_id, r.open), qcell(r.product_id, r.close), diffCell(r.open, r.close),
          el("td", { text: dateText(r) }), el("td", { class: dday(r)[1], text: dday(r)[0] }), noteCell((r.disc > 0 ? [{ ph: "", text: "폐기 " + fmt(r.disc) }] : []).concat(r.notes)), el("td", { class: "hint", text: Object.keys(r.by).join(", ") })]);
      }));
      var to = total(mine, "open"), tc = total(mine, "close");
      kids.push(el("div", { class: "inner place", id: "dayplace-" + p.id }, [
        el("div", { class: "row", style: "justify-content:space-between" }, [el("h2", { text: p.name }), el("span", { class: "hint", text: mine.length + "줄 · 시작 " + (to == null ? "-" : fmt(to)) + " · 끝 " + (tc == null ? "-" : fmt(tc)) })]),
        el("div", { class: "tablewrap" }, [el("table", { class: "holds inv-day byplace", id: "day-table-" + p.id }, [
          // 공간마다 표가 따로지만 칸 너비는 모두 같다(숫자가 위아래로 한 줄에 선다 · css 의 table.byplace)
          el("colgroup", {}, ["c-pn", "c-n", "c-n", "c-n", "c-date", "c-soon", "c-note", "c-who"].map(function (c) { return el("col", { class: c }); })),
          el("thead", {}, [el("tr", {}, ["제품", "시작", "끝", "차이", "날짜", "임박", "특이사항", "작성자"].map(function (h) { return el("th", { text: h }); }))]), tb])])]));
    });
    var sum = {}, so = [];
    list.forEach(function (r) { if (!sum[r.product_id]) { sum[r.product_id] = { open: null, close: null, disc: 0 }; so.push(r.product_id); } sum[r.product_id].disc += r.disc || 0; ["open", "close"].forEach(function (ph) { if (r[ph] != null) sum[r.product_id][ph] = (sum[r.product_id][ph] || 0) + r[ph]; }); });
    var sb = el("tbody");
    showIds.forEach(function (id) {
      var x = sum[id], o = x && x.open != null ? x.open : zero("open"), c = x && x.close != null ? x.close : zero("close");
      sb.appendChild(el("tr", { class: x ? "" : "zero", "data-pid": id }, [pcell(id, pname[id] || "?"), qcell(id, o), qcell(id, c), diffCell(o, c), showDisc ? discCell(x ? x.disc : 0) : null]));
    });
    kids.push(el("div", { class: "inner", id: "daysum-box" }, [el("h2", { text: "제품별 합계" }), el("p", { class: "hint", text: "차이 = 끝 − 시작. 음수면 그날 줄어든 수(출고·사용), 양수면 늘어난 수(생산·입고)입니다." }),
      el("div", { class: "tablewrap" }, [el("table", { class: "holds bycols" + (showDisc ? " d5" : ""), id: "day-sum" }, [
        el("colgroup", {}, ["c-pn", "c-n", "c-n", "c-n"].concat(showDisc ? ["c-n"] : []).map(function (c) { return el("col", { class: c }); })),   // 공간별 표와 같은 칸 너비
        el("thead", {}, [el("tr", {}, ["제품", "시작", "끝", "차이"].concat(showDisc ? ["폐기"] : []).map(function (h) { return el("th", { text: h }); }))]), sb])])]));
  }

  /* ---------- 소비기한 임박 ---------- */
  // 가장 최근에 센 기록 하나를 지금의 재고로 본다
  function latestSheet(upTo) {
    return db.from("inv_sheets").select(sheetCols("id, count_date, phase, done")).lte("count_date", upTo).order("count_date", { ascending: false }).limit(12).then(ok).then(function (ss) {
      ss = ss.filter(function (s) { return !skippedOf(s); });   // 세지 못한 장은 지금의 재고가 아니다
      ss.sort(function (a, b) { return a.count_date === b.count_date ? (a.phase === "close" ? -1 : 1) : (a.count_date < b.count_date ? 1 : -1); });
      function tryAt(i) {
        if (i >= ss.length) return null;
        return db.from("inv_lines").select(cols("place_id, product_id, qty, note")).eq("sheet_id", ss[i].id).then(ok).then(function (ls) { return ls.length ? { sheet: ss[i], lines: ls.map(norm) } : tryAt(i + 1); });
      }
      return tryAt(0);
    });
  }
  function soonView() {
    var pick = el("select", { id: "soon-days", "aria-label": "며칠 안" });
    [3, 7, 14, 30].forEach(function (n) { var o = el("option", { value: n, text: n + "일 안" }); if (n === soonDays) o.selected = true; pick.appendChild(o); });
    pick.addEventListener("change", function () { soonDays = +pick.value; render(); });
    var kids = [el("div", { class: "row tabbar" }, [el("label", { for: "soon-days", text: "기준" }), pick, el("button", { type: "button", text: "새로 읽기", onclick: function () { soon = null; render(); } })])];
    if (!soon) { soon = { state: "loading" }; latestSheet(today()).then(function (x) { soon = { state: "ready", data: x }; render(); }, function (e) { soon = { state: "error", note: fail(e) }; render(); }); }
    if (soon.state !== "ready") { kids.push(el("p", { class: soon.state === "error" ? "warn" : "hint", role: "status", text: soon.state === "error" ? "불러오지 못했습니다: " + soon.note : "불러오는 중입니다." })); return kids; }
    if (!soon.data) { kids.push(el("p", { class: "hint", text: "아직 센 기록이 없습니다." })); return kids; }
    var t = today(), rows = [], unknown = {}, nodate = 0;
    soon.data.lines.forEach(function (l) {
      if (!(num(l.qty) > 0)) return;
      var ex = expiryOf(l);
      if (!ex) { if (!l.made && !l.exp) nodate++; else unknown[pname[l.product_id] || "?"] = 1; return; }
      var left = daysBetween(t, ex);
      if (left <= soonDays) rows.push({ l: l, ex: ex, left: left });
    });
    rows.sort(function (a, b) { return a.left - b.left || (pname[a.l.product_id] || "").localeCompare(pname[b.l.product_id] || ""); });
    var past = rows.filter(function (r) { return r.left < 0; }).length;
    kids.push(el("div", { class: "stats" }, [
      el("span", { text: "기준 기록: " + short(soon.data.sheet.count_date) + " " + PHASE[soon.data.sheet.phase] + (soon.data.sheet.done ? "" : " (세는 중)") }),
      el("span", { class: past ? "bad" : "", text: "소비기한 지남 " + past + "줄" }), el("span", { id: "soon-count", text: soonDays + "일 안 " + (rows.length - past) + "줄" })]));
    if (!rows.length) kids.push(el("p", { class: "hint", text: soonDays + "일 안에 소비기한이 오는 재고가 없습니다." }));
    else {
      var tb = el("tbody");
      rows.forEach(function (r) {
        tb.appendChild(el("tr", { class: r.left < 0 ? "past" : r.left <= 3 ? "near" : "" }, [
          el("td", { class: r.left <= 3 ? "bad" : "", text: r.left < 0 ? "지남 " + (-r.left) + "일" : r.left === 0 ? "오늘" : "D-" + r.left }),
          el("td", { text: r.ex + " (" + DOW[parse(r.ex).getDay()] + ")" }), el("td", { text: pname[r.l.product_id] || "?" }), el("td", { text: plname[r.l.place_id] || "?" }),
          qcell(r.l.product_id, r.l.qty),
          el("td", { class: "hint", text: r.l.exp ? "소비기한 표기" + (r.l.made ? " (생산 " + r.l.made + ")" : "") : "생산 " + r.l.made + " + " + shelf[r.l.product_id] + "일" }), el("td", { class: "wide", text: r.l.note || "" })]));
      });
      kids.push(el("div", { class: "tablewrap" }, [el("table", { class: "holds inv-soon", id: "soon-table" }, [el("thead", {}, [el("tr", {}, ["남은 날", "소비기한", "제품", "공간", "수량", "근거", "특이사항"].map(function (h) { return el("th", { text: h }); }))]), tb])]));
    }
    var un = Object.keys(unknown);
    if (un.length) kids.push(el("p", { class: "warn", text: "생산일로 센 제품 가운데 소비기한 일수를 모르는 것이 있어 임박 계산에서 빠졌습니다: " + un.join(", ") }));
    if (nodate) kids.push(el("p", { class: "hint", text: "날짜 없이 센 " + nodate + "줄은 여기에 나오지 않습니다." }));
    return kids;
  }

  /* ---------- 추이와 통계 ---------- */
  function loadStats() {
    var to = today(), from = addDays(to, -(statDays - 1)), n = statDays; stats = { state: "loading" };
    db.from("inv_sheets").select(sheetCols("id, count_date, phase")).gte("count_date", from).lte("count_date", to).order("count_date").limit(400).then(ok).then(function (ss) {
      ss = ss.filter(function (s) { return !skippedOf(s); });   // 세지 못한 장은 추이에 0 으로 들어가면 안 된다
      if (!ss.length) return { sheets: ss, lines: [] };
      return chunks(ss.map(function (s) { return s.id; }), function (ids) { return db.from("inv_lines").select("sheet_id, product_id, qty, counted_by").in("sheet_id", ids).limit(10000).then(ok); }).then(function (ls) { return { sheets: ss, lines: ls }; });
    }).then(function (x) { if (n !== statDays) return; stats = { state: "ready", from: from, to: to, sheets: x.sheets, lines: x.lines }; render(); }, function (e) { stats = { state: "error", note: fail(e) }; render(); });
  }
  function spark(vals) {
    var NS = "http://www.w3.org/2000/svg", w = 120, h = 28, pts = vals.map(function (v, i) { return v == null ? null : [i, v]; }).filter(Boolean);
    var svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 " + w + " " + h); svg.setAttribute("width", w); svg.setAttribute("height", h); svg.setAttribute("class", "spark"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "추이");
    if (pts.length < 2) return svg;
    var max = Math.max.apply(null, pts.map(function (p) { return p[1]; })), min = Math.min.apply(null, pts.map(function (p) { return p[1]; })), span = max - min || 1, n = vals.length - 1 || 1;
    var line = document.createElementNS(NS, "polyline");
    line.setAttribute("points", pts.map(function (p) { return (2 + p[0] / n * (w - 4)).toFixed(1) + "," + (h - 3 - (p[1] - min) / span * (h - 6)).toFixed(1); }).join(" "));
    line.setAttribute("fill", "none"); line.setAttribute("stroke", "currentColor"); line.setAttribute("stroke-width", "1.5");
    svg.appendChild(line); return svg;
  }
  function statsView() {
    var pick = el("select", { id: "stat-days", "aria-label": "기간" });
    [7, 14, 30, 60].forEach(function (n) { var o = el("option", { value: n, text: "최근 " + n + "일" }); if (n === statDays) o.selected = true; pick.appendChild(o); });
    pick.addEventListener("change", function () { statDays = +pick.value; stats = null; render(); });
    var kids = [el("div", { class: "row tabbar" }, [el("label", { for: "stat-days", text: "기간" }), pick])];
    if (!stats) loadStats();
    if (stats.state !== "ready") { kids.push(el("p", { class: stats.state === "error" ? "warn" : "hint", role: "status", text: stats.state === "error" ? "불러오지 못했습니다: " + stats.note : "불러오는 중입니다." })); return kids; }
    var tot = {}, by = {}, sheetOf = {};
    stats.sheets.forEach(function (s) { sheetOf[s.id] = s; });
    stats.lines.forEach(function (l) {
      var s = sheetOf[l.sheet_id]; if (!s) return;
      var k = s.count_date + "|" + s.phase; tot[k] = tot[k] || {}; tot[k][l.product_id] = (tot[k][l.product_id] || 0) + num(l.qty);
      if (l.counted_by) by[l.counted_by] = (by[l.counted_by] || 0) + 1;
    });
    var dates = []; for (var d = stats.from; d <= stats.to; d = addDays(d, 1)) dates.push(d);
    var ids = products.filter(function (p) { return Object.keys(tot).some(function (k) { return tot[k][p.id] != null; }); }).map(function (p) { return p.id; });
    if (!ids.length) { kids.push(el("p", { class: "hint", text: "이 기간에 센 기록이 없습니다." })); return kids; }
    // 그날의 재고 = 끝 기록, 끝이 없으면 시작 기록
    function stockAt(dt, id) { var c = tot[dt + "|close"], o = tot[dt + "|open"]; return c ? (c[id] || 0) : o ? (o[id] || 0) : null; }
    var shown = dates.length > 14 ? dates.slice(-14) : dates;
    var tb = el("tbody");
    ids.forEach(function (id) {
      var vals = dates.map(function (dt) { return stockAt(dt, id); }), use = [], last = null;
      dates.forEach(function (dt) { var o = tot[dt + "|open"], c = tot[dt + "|close"]; if (o && c) use.push((o[id] || 0) - (c[id] || 0)); });
      vals.forEach(function (v) { if (v != null) last = v; });
      var avg = use.length ? use.reduce(function (a, b) { return a + b; }, 0) / use.length : null;
      var tr = el("tr", {}, [el("td", { text: pname[id] }), el("td", {}, [spark(vals)]), qcell(id, last),
        el("td", { class: "num", text: avg == null ? "-" : fmt(avg) }), el("td", { class: "num", text: avg > 0 && last != null ? fmt(last / avg) + "일" : "-" })]);
      shown.forEach(function (dt) { var v = stockAt(dt, id); tr.appendChild(el("td", { class: "num scell", text: v == null ? "" : fmt(v) })); });
      tb.appendChild(tr);
    });
    kids.push(el("p", { class: "hint", text: "그날의 재고는 「하루 끝」 기록으로 봅니다(끝이 없는 날은 시작 기록). 하루 평균 줄어듦 = 시작과 끝을 둘 다 센 날의 (시작 − 끝) 평균. 남은 일수 = 마지막 재고 ÷ 하루 평균 줄어듦." }));
    kids.push(el("div", { class: "tablewrap" }, [el("table", { class: "holds inv-stats", id: "stats-table" }, [el("thead", {}, [el("tr", {}, ["제품", "추이", "마지막 재고", "하루 평균 줄어듦", "남은 일수"].concat(shown.map(function (dt) { var p = parse(dt); return (p.getMonth() + 1) + "/" + p.getDate(); })).map(function (h) { return el("th", { text: h }); }))]), tb])]));
    if (dates.length > shown.length) kids.push(el("p", { class: "hint", text: "날짜 칸은 최근 14일만 보여 줍니다. 추이 선과 평균은 고른 기간 전체로 계산합니다." }));
    var names = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; });
    var counted = {}; stats.sheets.forEach(function (s) { counted[s.count_date] = 1; });
    kids.push(el("div", { class: "inner" }, [el("h2", { text: "기록 현황" }),
      el("p", { text: "센 날 " + Object.keys(counted).length + "일 / " + dates.length + "일 · 줄 " + stats.lines.length + "개" }),
      names.length ? el("p", { class: "hint", text: "작성자별 줄 수: " + names.map(function (n) { return n + " " + by[n]; }).join(" · ") }) : null]));
    return kids;
  }

  /* ---------- 설정 (관리자) ---------- */
  function listEditor(title, hint, table, rows, withSort, idp) {
    var tb = el("tbody");
    rows.forEach(function (r) {
      var name = el("input", { type: "text", "aria-label": "이름" }); name.value = r.name;
      var act = el("input", { type: "checkbox", "aria-label": r.name + " 쓰는 중" }); act.checked = r.active;
      var sort = withSort ? el("input", { type: "number", step: "1", "aria-label": "순서" }) : null; if (sort) sort.value = r.sort;
      function save(patch) { db.from(table).update(patch).eq("id", r.id).then(function (x) { if (x.error) { toast("고치지 못했습니다: " + UI.why(x.error), true); render(); return; } Object.assign(r, patch); places.forEach(function (p) { plname[p.id] = p.name; }); toast("고쳤습니다."); }); }
      name.addEventListener("change", function () { var v = name.value.trim(); if (!v) { name.value = r.name; return; } save({ name: v }); });
      act.addEventListener("change", function () { save({ active: act.checked }); });
      if (sort) sort.addEventListener("change", function () { save({ sort: parseInt(sort.value, 10) || 0 }); });
      tb.appendChild(el("tr", {}, [el("td", { class: "grow" }, [name]), withSort ? el("td", { class: "num" }, [sort]) : null, el("td", {}, [el("label", { class: "check" }, [act, el("span", { text: "쓰는 중" })])])]));
    });
    var add = el("input", { type: "text", id: idp + "-new", placeholder: "새 이름", "aria-label": title + " 새 이름" });
    function doAdd() {
      var v = add.value.trim(); if (!v) return;
      var row = withSort ? { name: v, sort: (rows.length + 1) * 10 } : { name: v };
      db.from(table).insert(row).select("*").single().then(function (x) { if (x.error) { toast("더하지 못했습니다: " + (/duplicate|unique/i.test(x.error.message) ? "같은 이름이 이미 있습니다." : x.error.message), true); return; } rows.push(x.data); places.forEach(function (p) { plname[p.id] = p.name; }); focusNext = idp + "-new"; render(); });
    }
    add.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); doAdd(); } });
    return el("div", { class: "inner" }, [el("h2", { text: title }), el("p", { class: "hint", text: hint }),
      rows.length ? el("div", { class: "tablewrap" }, [el("table", { class: "inv setup" }, [el("thead", {}, [el("tr", {}, ["이름", withSort ? "순서" : null, ""].filter(function (h) { return h !== null; }).map(function (h) { return el("th", { text: h }); }))]), tb])]) : null,
      el("div", { class: "row" }, [add, el("button", { type: "button", class: "primary", id: idp + "-add", text: "더하기", onclick: doAdd })])]);
  }
  // tm 제품 짝짓기(54장): tm 이 보낸 제품 이름마다 하네뜨 제품을 고른다. 짝이 없는 제품의 줄은 받아만 두고 재고에 놓지 않는다. 고르면 서버가 지난 날까지 다시 놓는다.
  var tm = null;
  function when(isoText) { var d = new Date(isoText); return isNaN(d) ? "" : short(iso(d)) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  // 답이 오면 이 상자만 바꿔 끼운다 — 화면 전체를 다시 그리면 그 사이 옆 칸(공간 · 작성자 새 이름)에 넣던 글자가 지워진다
  function tmShow() { var old = document.getElementById("tm-box"); if (old && tab() === "setup") old.replaceWith(tmBox()); }
  function loadTm() {
    tm = { state: "loading" };
    Promise.all([db.from("tm_product_map").select("tm_product_id, tm_name, product_id").order("tm_name").order("tm_product_id").then(ok),
      db.from("tm_sync_state").select("count_date, phase, received_at").order("received_at", { ascending: false }).limit(1).then(ok),
      db.from("tm_sync_keys").select("id, label, active, created_at, last_used_at").order("id").then(ok).then(null, function () { return null; })]).then(function (r) {
      var last = r[1][0] || null;
      if (!last) { tm = { state: "ready", maps: r[0], last: null, n: 0, keys: r[2] }; tmShow(); return; }
      return db.from("tm_inv_lines").select("id").eq("count_date", last.count_date).eq("phase", last.phase).then(ok).then(function (ls) { tm = { state: "ready", maps: r[0], last: last, n: ls.length, keys: r[2] }; tmShow(); });
    }).then(null, function (e) { tm = { state: "error", note: fail(e) }; tmShow(); });
  }
  function tmBox() {
    if (!has13) return null;
    if (!tm) loadTm();
    var kids = [el("h2", { text: "tm 제품 짝짓기" }), el("p", { class: "hint", text: "tm(사르르 재고 앱)에서 보낸 제품마다 하네뜨 제품을 골라 줍니다. 짝을 고르면 그 제품의 수가 「사르르목장」 공간에 놓입니다(지난 날 것도 함께). 짝이 없는 제품은 받아만 두고 재고에 놓지 않습니다." })];
    if (tm.state !== "ready") { kids.push(el("p", { class: tm.state === "error" ? "warn" : "hint", role: "status", text: tm.state === "error" ? "불러오지 못했습니다: " + tm.note : "불러오는 중입니다." })); return el("div", { class: "inner", id: "tm-box" }, kids); }
    var none = tm.maps.filter(function (m) { return m.product_id == null; }).length;
    kids.push(el("div", { class: "stats", id: "tm-stat" }, [
      el("span", { id: "tm-last", text: tm.last ? "마지막으로 받은 때 " + when(tm.last.received_at) + " — " + short(tm.last.count_date) + " " + PHASE[tm.last.phase] + " " + tm.n + "줄" : "아직 받은 적이 없습니다" }),
      el("span", { text: "tm 제품 " + tm.maps.length + "가지" }),
      none ? el("span", { class: "bad", id: "tm-none", text: "짝 없음 " + none + "가지" }) : null]));
    if (tm.last && !tm.n) kids.push(el("p", { class: "hint", id: "tm-empty", text: "마지막으로 받은 것에 줄이 없습니다(tm 이 빈 목록을 보냈습니다)." }));
    if (!tm.maps.length) { kids.push(el("p", { class: "hint", text: "tm 에서 제품이 든 재고를 보내면 여기에 그 제품 이름이 나옵니다." })); return el("div", { class: "inner", id: "tm-box" }, kids.concat(keyRows())); }
    var tb = el("tbody");
    tm.maps.forEach(function (m, i) {
      var sel = productSelect("tmmap-" + i, m.product_id, (m.tm_name || m.tm_product_id) + "의 하네뜨 제품"); sel.options[0].textContent = "짝 없음";
      sel.addEventListener("change", function () {
        var v = sel.value ? +sel.value : null; sel.disabled = true;
        db.rpc("tm_map_set", { p_tm_product_id: m.tm_product_id, p_product_id: v }).then(ok).then(function (n) {
          m.product_id = v; sheetState = ""; day = null; soon = null; stats = null;
          toast(v == null ? "짝을 풀었습니다. 이 제품의 줄은 재고에서 빠집니다." : "짝을 지었습니다: " + (m.tm_name || m.tm_product_id) + " → " + label(v) + (n ? " (" + n + "개 기록을 다시 놓았습니다)" : "")); render();
        }, function (e) { toast("짝을 고르지 못했습니다: " + fail(e), true); render(); });
      });
      tb.appendChild(el("tr", { class: m.product_id == null ? "nomap" : "" }, [el("td", { class: "grow lead" }, [el("span", { text: m.tm_name || "(이름 없음)" })]), el("td", { class: "wide" }, [sel]),
        el("td", { class: m.product_id == null ? "bad" : "hint", text: m.product_id == null ? "짝 없음" : "" })]));
    });
    kids.push(el("div", { class: "tablewrap" }, [el("table", { class: "inv setup", id: "tm-maps" }, [el("thead", {}, [el("tr", {}, ["tm 제품", "하네뜨 제품", ""].map(function (h) { return el("th", { text: h }); }))]), tb])]));
    return el("div", { class: "inner", id: "tm-box" }, kids.concat(keyRows()));
  }
  // tm 열쇠(57장): tm 이 하네뜨에 보낼 때 쓰는 열쇠의 목록. 여기에는 해시(64자)만 있고 원문은 tm 쪽에만 있다. 끄면 그 열쇠로 보내는 것이 들어오지 않는다(다시 켜면 들어온다). 지우기는 두지 않았다.
  function keyRows() {
    if (!tm.keys) return [];
    var tb = el("tbody");
    tm.keys.forEach(function (k) {
      var on = el("input", { type: "checkbox", id: "tmkey-on-" + k.id, "aria-label": (k.label || "이름 없는 열쇠") + " 켜짐" }); on.checked = !!k.active;
      on.addEventListener("change", function () {
        var v = on.checked; on.disabled = true;
        db.from("tm_sync_keys").update({ active: v }).eq("id", k.id).then(ok).then(function () { k.active = v; toast(v ? "열쇠를 켰습니다. 이 열쇠로 보내는 수가 다시 들어옵니다." : "열쇠를 껐습니다. 이 열쇠로 보내는 수는 들어오지 않습니다(다시 켜면 들어옵니다).", !v); tmShow(); },
          function (e) { toast("바꾸지 못했습니다: " + fail(e), true); tmShow(); });
      });
      tb.appendChild(el("tr", { class: k.active ? "" : "nomap" }, [el("td", { class: "grow lead", text: k.label || "(이름 없음)" }), el("td", { class: "wide" }, [el("label", { class: "check" }, [on, el("span", { text: "켜짐" })])]),
        el("td", { class: "hint wide", text: "만든 때 " + when(k.created_at) }), el("td", { class: (k.last_used_at ? "" : "hint ") + "wide", id: "tmkey-used-" + k.id, text: k.last_used_at ? "마지막으로 쓴 때 " + when(k.last_used_at) : "아직 쓴 적 없음" })]));
    });
    var hash = el("input", { type: "text", id: "tmkey-hash", maxlength: "64", autocapitalize: "off", autocomplete: "off", spellcheck: "false", placeholder: "해시 64자 (tm 쪽에서 받은 것)", "aria-label": "새 열쇠 해시" });
    var lab = el("input", { type: "text", id: "tmkey-label", maxlength: "60", placeholder: "이름 (예: tm 재고 보내기)", "aria-label": "새 열쇠 이름" });
    function add() {
      var h = hash.value.trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(h)) { toast("해시는 숫자와 a~f 로 된 64자입니다. 열쇠 원문은 여기에 넣지 않습니다.", true); hash.focus(); return; }
      db.from("tm_sync_keys").insert({ key_hash: h, label: lab.value.trim() }).select("id, label, active, created_at, last_used_at").single().then(ok).then(function (row) { tm.keys.push(row); toast("열쇠를 더했습니다."); tmShow(); },
        function (e) { toast(/duplicate|unique/i.test(fail(e)) ? "같은 해시가 이미 있습니다." : "더하지 못했습니다: " + fail(e), true); });
    }
    return [el("h2", { id: "tmkey-head", text: "tm 열쇠" }),
      el("p", { class: "hint", text: "tm 이 하네뜨에 수를 보낼 때 쓰는 열쇠입니다. 여기에는 해시만 두고 원문은 tm 쪽에만 있습니다. 열쇠를 바꿀 때는 새 해시를 더하고 → tm 쪽을 바꾸고 → 들어오는 것을 본 뒤 → 옛 열쇠를 끕니다." }),
      tm.keys.length ? el("div", { class: "tablewrap" }, [el("table", { class: "inv setup", id: "tm-keys" }, [el("thead", {}, [el("tr", {}, ["이름", "", "", ""].map(function (h) { return el("th", { text: h }); }))]), tb])]) : el("p", { class: "hint", id: "tmkey-none", text: "열쇠가 없습니다. tm 에서 보내는 수가 들어오지 않습니다." }),
      el("div", { class: "row" }, [hash, lab, el("button", { type: "button", id: "tmkey-add", text: "열쇠 더하기", onclick: add })])];
  }
  function setupView() {
    return [tmBox(), el("div", { class: "pair" }, [
      listEditor("공간", "재고를 두는 곳입니다(예: 냉장고 1, 냉동고, 포장실 선반). 순서 숫자가 작은 것부터 세기 화면에 나옵니다. 안 쓰는 곳은 지우지 말고 「쓰는 중」을 끕니다.", "inv_places", places, true, "place"),
      listEditor("작성자", "세는 사람의 이름입니다. 공용 계정 하나로 여러 사람이 쓰므로, 세기 화면에서 이름 단추를 눌러 누가 셌는지 남깁니다.", "inv_people", people, false, "person")]),
      el("p", { class: "hint", text: "세는 제품은 서버의 제품 목록(쓰는 중인 제품)을 그대로 씁니다. 생산일로 센 재고의 소비기한은 제품의 소비기한 일수로 계산합니다." })];
  }

  /* ---------- 계산기(101장) ---------- */
  // 묶음으로 센 수를 더할 때(15+26 등): 오른쪽 아래 「계산기」 → 창 하나. 숫자 · + − × ÷ · 괄호 없이 곱셈 · 나눗셈 먼저.
  // 창을 열기 직전에 누르던 수량 칸이 있으면 「○○ 수량에 넣기」로 그 칸에 넣고 저장까지 한다(그 칸에서 바꾼 것과 같다).
  var calc = { open: false, expr: "", target: null, last: "" };
  box.addEventListener("focusin", function (e) { var t = e.target; if (t && t.id && /^(lq|zq|xq|aq)-/.test(t.id)) calc.target = t.id; });
  function calcEval(x) {
    var toks = String(x).replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").match(/\d+(?:\.\d+)?|\.\d+|[-+*/]/g);
    if (!toks || toks.join("") !== String(x).replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/\s+/g, "")) return NaN;
    var terms = [], sign = 1, cur = null, op = null, want = true;
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i];
      if (want) {
        if (t === "-" && cur === null && op === null) { sign = -sign; continue; }
        if (!/^[\d.]/.test(t)) return NaN;
        var v = parseFloat(t);
        if (op === "*") cur *= v; else if (op === "/") { if (v === 0) return NaN; cur /= v; } else cur = v;
        want = false; op = null;
      } else {
        if (t === "*" || t === "/") { op = t; want = true; }
        else { terms.push(sign * cur); sign = t === "-" ? -1 : 1; cur = null; op = null; want = true; }
      }
    }
    if (want) return NaN;
    terms.push(sign * cur);
    var sum = terms.reduce(function (a, b) { return a + b; }, 0);
    return Math.round(sum * 100) / 100;
  }
  function calcTarget() { var t = calc.target && document.getElementById(calc.target); return t && !t.disabled && t.isConnected ? t : null; }
  function calcName(t) { var tr = t.closest("tr"), pid = tr && (tr.dataset.pid || (tr.querySelector("select") || {}).value); return pid ? label(+pid) : "고른"; }
  function calcClose() { calc.open = false; var m = document.getElementById("calc-modal"); if (m) m.remove(); var b = document.getElementById(calc.target || "calc-open") || document.getElementById("calc-open"); if (b) b.focus(); }
  function calcDraw() {
    var old = document.getElementById("calc-modal"); if (old) old.remove();
    if (!calc.open) return;
    var r = calc.expr ? calcEval(calc.expr) : NaN, t = calcTarget();
    function press(k) {
      if (k === "C") calc.expr = "";
      else if (k === "⌫") calc.expr = calc.expr.slice(0, -1);
      else if (k === "=") { if (!isNaN(r)) { calc.last = calc.expr + " = " + fmt(r); calc.expr = fmt(r); } }
      else calc.expr = (calc.expr + k).slice(0, 80);
      calcDraw(); var f = document.getElementById("calc-disp"); if (f) f.focus();
    }
    function put() {
      if (!t || isNaN(r) || r < 0) return;
      t.value = fmt(r); t.dispatchEvent(new Event("input", { bubbles: true })); t.dispatchEvent(new Event("change", { bubbles: true }));
      var nm = calcName(t); calc.expr = ""; calc.last = ""; calcClose(); toast(nm + " 수량에 " + fmt(r) + "을(를) 넣었습니다.");
    }
    var disp = el("input", { type: "text", id: "calc-disp", inputmode: "none", "aria-label": "계산식", autocomplete: "off", value: calc.expr, placeholder: "예: 15+26" });
    disp.value = calc.expr;
    disp.addEventListener("input", function () { calc.expr = disp.value.replace(/[^0-9.+\-*/×÷−\s]/g, "").slice(0, 80); var c = disp.selectionStart; calcDraw(); var f = document.getElementById("calc-disp"); if (f) { f.focus(); try { f.setSelectionRange(c, c); } catch (e2) {} } });
    disp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); if (t && !isNaN(r)) put(); else press("="); } });
    var keys = ["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "0", ".", "⌫", "+"];
    var back = el("div", { class: "modal-back calc-back", id: "calc-modal", onclick: function (e) { if (e.target === e.currentTarget) calcClose(); }, onkeydown: function (e) { if (e.key === "Escape") calcClose(); } }, [
      el("div", { class: "modal calc", role: "dialog", "aria-modal": "true", "aria-labelledby": "calc-title" }, [
        el("div", { class: "row", style: "justify-content:space-between" }, [el("h2", { id: "calc-title", text: "계산기" }), el("button", { type: "button", class: "quiet", id: "calc-x", text: "×", "aria-label": "닫기", onclick: calcClose })]),
        disp,
        el("p", { class: "calc-out", id: "calc-out", role: "status", text: calc.expr ? (isNaN(r) ? "식을 마저 넣어 주세요" : "= " + fmt(r)) : (calc.last || "숫자와 + − × ÷ 를 누르세요") }),
        el("div", { class: "calc-keys" }, keys.map(function (k) { return el("button", { type: "button", class: /[÷×−+]/.test(k) ? "op" : "", "data-k": k, text: k, "aria-label": k === "⌫" ? "한 글자 지우기" : k, onclick: function () { press(k); } }); })),
        el("div", { class: "row calc-act" }, [
          el("button", { type: "button", id: "calc-c", text: "C 지우기", onclick: function () { press("C"); } }),
          el("button", { type: "button", id: "calc-eq", text: "=", onclick: function () { press("="); } }),
          t ? el("button", { type: "button", class: "primary", id: "calc-put", disabled: isNaN(r) || r < 0, text: calcName(t) + " 수량에 넣기", onclick: put }) : el("span", { class: "hint", text: "수량 칸을 누른 뒤 열면 그 칸에 바로 넣을 수 있습니다." })])])]);
    document.body.appendChild(back);
  }
  function calcButton() {
    return el("button", { type: "button", class: "calc-fab", id: "calc-open", title: "계산기 (묶음 수 더하기)", text: "계산기", onclick: function () { calc.open = true; calc.expr = ""; calc.last = ""; calcDraw(); var f = document.getElementById("calc-disp"); if (f) f.focus(); } });
  }

  /* ---------- 그리기 ---------- */
  function render() {
    var keep = focusNext || (document.activeElement && document.activeElement.id), t = tab(), ts = tabs();
    focusNext = null; box.textContent = "";
    if (missing) { box.appendChild(UI.notReadyPanel("재고 관리가")); return; }
    if (!loaded) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: loadErr ? "warn" : "hint", role: "status", text: loadErr ? "불러오지 못했습니다: " + loadErr : "불러오는 중입니다." })])); return; }
    if (!ts.length) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: "hint", text: "볼 수 있는 화면이 없습니다. 관리자에게 알려 주세요." })])); return; }
    var body = t === "day" ? dayView() : t === "soon" ? soonView() : t === "stats" ? statsView() : t === "setup" ? setupView() : countView();
    box.appendChild(el("div", { class: "tabwrap stock" }, [
      UI.tabs("stock", "재고 관리 화면", ts.map(function (x) { return [x[0], x[1], x[2], isOwner && (x[2] ? !opts.open(x[2]) : true)]; }), t),   // 직원에게 닫힌 탭 · 설정 = 관리자만(색이 다르다)
      el("section", { class: "panel tabbody" }, body)]));
    var f = keep && document.getElementById(keep); if (f) f.focus();
  }
  window.addEventListener("hashchange", function () { if (box.isConnected && window.HanetteRoute.page() === "stock") render(); });
  render();
  loadBase().then(render, function (e) { if (notReady(e)) missing = true; else loadErr = fail(e); render(); });
  // 적던 것: 「더하기」 줄에 넣던 값 · 저장하는 중 · 작성자를 묻는 중(고르기 전의 할 일이 걸려 있다)
  function dirty() {
    return busy || !!pending || calc.open || Object.keys(zdrafts).length > 0 || Object.keys(drafts).some(function (k) { var d = drafts[k]; return !!(d.prod || String(d.qty).trim() || d.made || d.exp || d.unk || String(d.note).trim()); });
  }
  // 돌아올 때(적던 것이 없을 때만): 제품 · 공간 · 사람 목록과 그날 센 줄을 다시 읽는다. 다른 기기가 넣은 줄이 새로고침 없이 보이게 한다.
  // 세던 표는 「불러오는 중」으로 비우지 않고 답이 온 뒤에 바꿔 끼운다. 고른 작성자 · 날짜 · 시작/끝은 그대로 둔다. 다른 탭의 자료는 그 탭을 열 때 새로 읽는다.
  var freshSheet = UI.latest();
  function reread() {
    if (!loaded || dirty()) return;
    day = null; soon = null; stats = null;
    loadBase().then(render, function () {});
    if (sheetState !== "ready") return;
    var mine = freshSheet(), d = date, ph = phase;
    readSheet(d, ph).then(function (r) {
      if (!mine() || d !== date || ph !== phase || sheetState !== "ready" || dirty()) return;
      sheet = r.sheet; lines = r.lines; render();
    }, function () {});
  }
  return { busy: dirty, show: reread };
});
