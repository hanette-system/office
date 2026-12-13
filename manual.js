// 하네뜨 백오피스 · 업무 매뉴얼 (테스크 정의 · 제품별 순서 · 배치판)
// 시안(prototypes/manual-board)의 화면을 그대로 옮기고, 저장만 이 브라우저 대신 Supabase 로 바꿨다.
// 저장 방식: 화면은 먼저 고치고, 고친 뒤의 모습과 서버에 마지막으로 맞춘 모습을 견주어 달라진 줄만 보낸다.
// 화면 글자는 모두 textContent 로 넣는다.
window.HanetteUI.screen("manual", "tabwrap manualwrap", function (box, ctx) {
  "use strict";
  var UI = window.HanetteUI, el = UI.el;
  var db = ctx.db, isOwner = !!ctx.isOwner;

  // 부모 표가 먼저 온다(넣을 때는 이 순서, 지울 때는 거꾸로).
  var TABLES = [
    { key: "tasks", table: "manual_tasks", pre: "t", refs: {},
      from: function (r) { return { name: r.name, desc: r.description || "" }; },
      to: function (o) { return { name: o.name, description: o.desc || null }; } },
    { key: "products", table: "manual_products", pre: "g", refs: {},
      from: function (r) { return { name: r.name }; },
      to: function (o) { return { name: o.name }; } },
    { key: "people", table: "manual_people", pre: "p", refs: {},
      from: function (r) { return { name: r.name, person: r.person_name || "" }; },
      to: function (o) { return { name: o.name, person_name: o.person || null }; } },
    { key: "slots", table: "manual_slots", pre: "s", refs: {},
      from: function (r) { return { name: r.name, kind: r.kind }; },
      to: function (o) { return { name: o.name, kind: o.kind }; } },
    { key: "steps", table: "manual_steps", pre: "k", child: true, refs: { product_id: "products", task_id: "tasks" },
      from: function (r) { return { productId: "g" + r.product_id, taskId: "t" + r.task_id, note: r.note || "", parallel: !!r.parallel, hours: parseFloat(r.hours) || 0 }; },
      to: function (o) { return { product_id: o.productId, task_id: o.taskId, note: o.note || null, parallel: !!o.parallel, hours: o.hours || 0 }; } },
    { key: "placements", table: "manual_placements", pre: "x", child: true, noOrder: true,
      refs: { task_id: "tasks", person_id: "people", slot_id: "slots", product_id: "products" },
      from: function (r) { return { taskId: "t" + r.task_id, personId: "p" + r.person_id, slotId: "s" + r.slot_id, productId: r.product_id == null ? null : "g" + r.product_id }; },
      to: function (o) { return { task_id: o.taskId, person_id: o.personId, slot_id: o.slotId, product_id: o.productId || null }; } }
  ];

  var state = { tasks: [], products: [], steps: [], people: [], slots: [], placements: [] };
  var ids = {};     // 표마다: 화면 안의 id → 서버 id
  var synced = {};  // 표마다: 화면 안의 id → 서버에 마지막으로 맞춘 줄
  var loaded = false, syncing = false, dirty = false, sayTimer = null;
  var route = "tasks";
  var selected = null; // { type: "task" | "place", id }
  var boardProduct = "";   // 배치판에서 고른 제품("" = 전체)
  var currentProduct = ""; // 제품별 순서 화면에서 보고 있는 제품

  var statusEl = el("p", { class: "status", role: "status", text: "불러오는 중입니다." });
  var view = el("main", {});
  var root = el("div", { style: "display:flex;flex-direction:column;gap:12px" }, [
    el("div", { class: "row", style: "justify-content:space-between" }, [
      statusEl,
      el("button", { type: "button", text: "다시 불러오기", onclick: function () { if (!syncing && !dirty) reload(); } })
    ]),
    view
  ]);
  function setStatus(text, warn) { statusEl.textContent = text; statusEl.className = "status" + (warn ? " warn" : ""); }
  // 잠깐 보여 주는 안내(같은 이름이 있을 때 등)
  function say(text) {
    setStatus(text, true); clearTimeout(sayTimer);
    sayTimer = setTimeout(function () { if (!syncing && !dirty) setStatus("저장되어 있습니다."); }, 4000);
  }
  function taken(list, name, except) { return list.some(function (z) { return z !== except && z.name === name; }); }

  // 지금 화면의 모습을 서버 줄 꼴로 옮긴다. 순서는 목록에 놓인 차례이고, 차례가 어긋난 줄만 번호를 새로 받는다.
  function snap() {
    var out = {};
    TABLES.forEach(function (T) {
      var m = {}, prev = -1;
      state[T.key].forEach(function (o) {
        var row = T.to(o);
        if (!T.noOrder) {
          if (typeof o._ord !== "number" || o._ord <= prev) o._ord = prev + 1;
          prev = o._ord; row.sort_order = o._ord;
        }
        m[o.id] = row;
      });
      out[T.key] = m;
    });
    return out;
  }
  // 다른 표를 가리키는 칸을 서버 id 로 바꾼다
  function wire(T, row) {
    var out = {};
    Object.keys(row).forEach(function (c) {
      var v = row[c];
      if (T.refs[c] && v != null) { v = ids[T.refs[c]][v]; if (v == null) throw new Error("가리키는 줄이 서버에 없습니다."); }
      out[c] = v;
    });
    return out;
  }
  async function pushDiff() {
    var cur = snap(), i, T, id, r;
    for (i = 0; i < TABLES.length; i++) {
      T = TABLES[i];
      for (id in cur[T.key]) {
        var want = cur[T.key][id], have = synced[T.key][id];
        if (!have) {
          r = await db.from(T.table).insert(wire(T, want)).select("id").single();
          UI.ok(r);
          ids[T.key][id] = r.data.id; synced[T.key][id] = want;
        } else {
          var patch = {}, n = 0;
          Object.keys(want).forEach(function (c) { if (want[c] !== have[c]) { patch[c] = want[c]; n++; } });
          if (!n) continue;
          r = await db.from(T.table).update(wire(T, patch)).eq("id", ids[T.key][id]).select("id");
          UI.ok(r);
          if (!r.data || !r.data.length) throw new Error("고치려는 줄이 서버에 없습니다. 다른 사람이 지웠을 수 있습니다.");
          synced[T.key][id] = want;
        }
      }
    }
    for (i = TABLES.length - 1; i >= 0; i--) {
      T = TABLES[i];
      for (id in synced[T.key]) {
        if (cur[T.key][id]) continue;
        r = await db.from(T.table).delete().eq("id", ids[T.key][id]).select("id");
        UI.ok(r);
        // 자식 줄은 부모와 함께 이미 지워졌을 수 있다. 부모 줄이 0줄이면 권한이 없거나 이미 없는 것이다.
        if ((!r.data || !r.data.length) && !T.child) throw new Error("지우지 못했습니다. 지우기는 관리자만 할 수 있습니다.");
        delete synced[T.key][id]; delete ids[T.key][id];
      }
    }
  }
  function save() {
    if (!loaded) return;
    dirty = true; clearTimeout(sayTimer); setStatus("저장하는 중입니다.");
    if (!syncing) run();
  }
  async function run() {
    syncing = true;
    try {
      while (dirty) { dirty = false; await pushDiff(); }
      setStatus("저장되어 있습니다.");
    } catch (e) {
      dirty = false;
      var msg = "저장하지 못했습니다: " + (e && e.message ? e.message : e) + " 서버에 있는 내용으로 다시 불러왔습니다.";
      try { await fetchAll(); render(); setStatus(msg, true); }
      catch (e2) { setStatus("저장하지 못했고 다시 불러오지도 못했습니다. 인터넷 연결을 확인한 뒤 「다시 불러오기」를 눌러 주세요.", true); }
    }
    syncing = false;
  }
  var fresh = UI.latest();
  async function fetchAll() {
    var mine = fresh();
    var results = await Promise.all(TABLES.map(function (T) {
      var q = db.from(T.table).select("*");
      if (!T.noOrder) q = q.order("sort_order");
      return q.order("id");
    }));
    UI.okAll(results);
    if (!mine()) return;
    // 이번에 새로 만든 줄은 화면 안의 id 가 임시 id 다. 보고 있던 제품을 놓치지 않게 서버 id 로 옮겨 둔다.
    function keep(v) { var d = v && ids.products ? ids.products[v] : null; return d == null ? "" : "g" + d; }
    currentProduct = keep(currentProduct); boardProduct = keep(boardProduct); selected = null;
    var next = {}, nextIds = {};
    TABLES.forEach(function (T, i) {
      nextIds[T.key] = {};
      next[T.key] = results[i].data.map(function (r) {
        var o = T.from(r); o.id = T.pre + r.id;
        if (!T.noOrder) o._ord = r.sort_order;
        nextIds[T.key][o.id] = r.id;
        return o;
      });
    });
    state = next; ids = nextIds; loaded = true;
    synced = snapClean();
  }
  // 불러온 직후에는 서버 번호를 그대로 둔 모습이 기준이다(snap 이 번호를 고치기 전의 값)
  function snapClean() {
    var out = {};
    TABLES.forEach(function (T) {
      var m = {};
      state[T.key].forEach(function (o) { var row = T.to(o); if (!T.noOrder) row.sort_order = o._ord; m[o.id] = row; });
      out[T.key] = m;
    });
    return out;
  }
  async function reload() {
    setStatus("불러오는 중입니다.");
    try { await fetchAll(); render(); setStatus("저장되어 있습니다."); }
    catch (e) { setStatus("불러오지 못했습니다: " + (e && e.message ? e.message : e), true); }
  }
  function uid(p) { return p + "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }

  // 화면 글자는 모두 textContent로 넣는다(붙여넣은 글이 코드로 실행되지 않게).

  // 두 번 눌러야 지워지는 버튼

  function placementsOf(taskId) { return state.placements.filter(function (x) { return x.taskId === taskId; }); }

  function stepsOf(productId) { return state.steps.filter(function (k) { return k.productId === productId; }); }
  function productsOfTask(taskId) {
    return state.products.filter(function (g) { return state.steps.some(function (k) { return k.productId === g.id && k.taskId === taskId; }); });
  }
  function same(a, b) { return (a || null) === (b || null); }
  function place(taskId, personId, slotId, productId) {
    var dup = state.placements.some(function (x) { return x.taskId === taskId && x.personId === personId && x.slotId === slotId && same(x.productId, productId); });
    if (!dup) state.placements.push({ id: uid("x"), taskId: taskId, personId: personId, slotId: slotId, productId: productId || null });
  }
  function movePlacement(id, personId, slotId) {
    var p = byId(state.placements, id);
    if (!p) return;
    var dup = state.placements.some(function (x) { return x.id !== id && x.taskId === p.taskId && x.personId === personId && x.slotId === slotId && same(x.productId, p.productId); });
    if (dup) state.placements = state.placements.filter(function (x) { return x.id !== id; });
    else { p.personId = personId; p.slotId = slotId; }
  }
  function removePlacement(id) { state.placements = state.placements.filter(function (x) { return x.id !== id; }); }
  function applyTo(personId, slotId, what) {
    if (!what) return;
    if (what.type === "task") place(what.id, personId, slotId, boardProduct || null);
    else movePlacement(what.id, personId, slotId);
    selected = null; save(); render();
  }
  function placeLabel(x) {
    var person = byId(state.people, x.personId), slot = byId(state.slots, x.slotId), g = x.productId ? byId(state.products, x.productId) : null;
    if (!person || !slot) return null;
    return { text: (g ? g.name + " · " : "") + who(person) + " · " + slot.name, cond: slot.kind === "condition" };
  }
  function parseDrag(e) {
    var d = ""; try { d = e.dataTransfer.getData("text/plain"); } catch (err) {}
    var m = /^(task|place):(.+)$/.exec(d || "");
    return m ? { type: m[1], id: m[2] } : null;
  }

  /* ---------- 테스크 정의 ---------- */
  // 보기 둘(44장): 일반 보기 = 펼쳐진 입력 꼴 · 간단히 보기 = 정리된 글만(고치기는 모달). 고른 보기는 이 창에서 기억한다.
  var taskView = "full"; try { if (sessionStorage.getItem("hanette.taskview") === "simple") taskView = "simple"; } catch (e) {}
  var editTask = null, editFocus = false;   // 간단히 보기에서 모달로 고치는 테스크 id · 막 열었는가(초점)
  function setTaskView(v) { taskView = v; editTask = null; try { sessionStorage.setItem("hanette.taskview", v); } catch (e) {} render(); }
  function openTaskEdit(id) { editTask = id; editFocus = true; render(); }
  function closeTaskEdit() { if (!editTask) return; editTask = null; render(); }
  var WEEK = ["월", "화", "수", "목", "금", "토", "일"];
  function dayNames(on) {
    var key = WEEK.filter(function (x) { return on.indexOf(x) >= 0; }).join("");
    if (!key || key === "월화수목금토일") return ["매일"];
    if (key === "월화수목금") return ["평일"];
    if (key === "토일") return ["주말"];
    return WEEK.filter(function (x) { return on.indexOf(x) >= 0; });
  }
  // 설명 칸: 내용만큼 아래로 자란다(너비는 그대로)
  function grow(ta) { ta.style.height = "auto"; ta.style.height = (ta.scrollHeight + ta.offsetHeight - ta.clientHeight) + "px"; }
  function growAll() { requestAnimationFrame(function () { [].forEach.call(view.querySelectorAll("textarea.autogrow"), grow); }); }
  window.addEventListener("resize", function () { if (root.isConnected && route === "tasks") growAll(); });
  function descBox(id, value, placeholder) {
    var d = el("textarea", { class: "autogrow", rows: "1", id: id, "aria-label": "설명", placeholder: placeholder || null, maxlength: "2000" });
    d.value = value || ""; d.addEventListener("input", function () { grow(d); });
    return d;
  }
  // 제품 연결(44장): 고르면 그 제품의 제조 순서 맨 끝에 이 테스크가 블럭으로 들어간다. 순서는 「제품별 순서」에서 제품마다 따로 바꾼다.
  function linkProduct(taskId, productId) {
    if (!byId(state.products, productId) || state.steps.some(function (k) { return k.productId === productId && k.taskId === taskId; })) return false;
    state.steps.push({ id: uid("k"), productId: productId, taskId: taskId, note: "", parallel: false, hours: 0 }); return true;
  }
  function unlinkProduct(taskId, productId) { state.steps = state.steps.filter(function (k) { return !(k.productId === productId && k.taskId === taskId); }); }
  function productSelect(key, label) {
    return el("select", { id: "link-" + key, class: "linksel", "aria-label": label + " 제품 연결" },
      [el("option", { value: "", text: state.products.length ? "제품 연결…" : "제품 연결… (제품별 순서에서 제품을 먼저 만듭니다)" })].concat(state.products.map(function (g) { return el("option", { value: g.id, text: g.name }); })));
  }
  // 누가 · 언제 칸 한 벌(있는 줄 · 새 테스크 줄 · 모달이 같이 쓴다). pick(): 적힌 것을 읽는다 — null = 누가가 빔 · false = 모자람(그 칸에 초점) · {who, slots}
  function whenInputs(key, label) {
    var whoIn = el("input", { type: "text", id: "who-" + key, list: "who-list", maxlength: "40", placeholder: "담당 이름", "aria-label": label + " 누가" });
    var kindSel = el("select", { id: "kind-" + key, "aria-label": label + " 언제 종류" }, [
      el("option", { value: "time", text: "요일 · 시간" }), el("option", { value: "condition", text: "조건" }),
      state.slots.length ? el("option", { value: "have", text: "있는 줄에서" }) : null]);
    // 요일: 체크 칸 일곱. 여러 요일을 한 번에 놓는다(43장). 하나도 안 고르면 「매일」.
    var dayBoxes = WEEK.map(function (x) { return el("input", { type: "checkbox", id: "day-" + key + "-" + x, value: x, "aria-label": label + " " + x + "요일" }); });
    var daySel = el("div", { class: "days", id: "days-" + key, role: "group", "aria-label": label + " 요일 (안 고르면 매일)", title: "여러 요일을 함께 고를 수 있습니다. 안 고르면 매일." },
      WEEK.map(function (x, i) { return el("label", { class: "dayck" }, [el("span", { text: x }), dayBoxes[i]]); }));
    var timeIn = el("input", { type: "text", id: "time-" + key, maxlength: "20", placeholder: "시간대 (예: 오전)", "aria-label": label + " 시간대" });
    var condIn = el("input", { type: "text", id: "cond-" + key, list: "cond-list", maxlength: "40", placeholder: "조건 (예: 카이막을 넣으면)", "aria-label": label + " 조건", hidden: "" });
    var haveSel = el("select", { id: "have-" + key, "aria-label": label + " 있는 줄", hidden: "" }, state.slots.map(function (s) { return el("option", { value: s.id, text: s.name + (s.kind === "condition" ? " (조건)" : "") }); }));
    kindSel.addEventListener("change", function () {
      var k = kindSel.value; daySel.hidden = timeIn.hidden = k !== "time"; condIn.hidden = k !== "condition"; haveSel.hidden = k !== "have";
    });
    function pick() {
      var wn = whoIn.value.trim(); if (!wn) return null;
      var k = kindSel.value, names = [];
      if (k === "have") { var z = byId(state.slots, haveSel.value); return z ? { who: wn, slots: [z] } : false; }
      // 고른 요일마다 줄 하나. 일곱 다 = 매일 · 월~금만 = 평일 · 토일만 = 주말(있던 줄 이름과 같게)
      if (k === "time") names = dayNames(dayBoxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; })).map(function (dn) { return (dn + " " + timeIn.value.trim()).trim(); });
      else { var sn = condIn.value.trim(); if (!sn) { condIn.focus(); return false; } names = [sn]; }
      return { who: wn, kind: k, names: names };
    }
    // 읽은 것을 놓는다: 없는 담당 · 줄은 만들어지고 배치판에도 그대로 나온다(같은 people · slots · placements)
    function put(taskId, p) {
      var slots = p.slots || p.names.map(function (sn) { var z = state.slots.filter(function (s) { return s.name === sn; })[0]; if (!z) { z = { id: uid("s"), name: sn, kind: p.kind }; state.slots.push(z); } return z; });
      var person = state.people.filter(function (q) { return q.name === p.who; })[0];
      if (!person) { person = { id: uid("p"), name: p.who, person: "" }; state.people.push(person); }
      slots.forEach(function (z) { place(taskId, person.id, z.id, null); });
    }
    return { whoIn: whoIn, pick: pick, put: put, whoCol: el("div", { class: "whocol" }, [whoIn]), whenKids: [kindSel, daySel, timeIn, condIn, haveSel] };
  }
  function prodTags(t, editable) {
    return productsOfTask(t.id).map(function (g) {
      return el("span", { class: "tag prod" }, [el("span", { text: g.name }), !editable ? null :
        el("button", { type: "button", class: "tagx", title: "이 제품 연결 떼기(그 제품의 순서에서 빠집니다)", "aria-label": g.name + " 연결 떼기", text: "×", onclick: function () { unlinkProduct(t.id, g.id); save(); render(); } })]);
    });
  }
  function placeTags(t, editable) {
    var out = [];
    placementsOf(t.id).forEach(function (x) {
      var l = placeLabel(x); if (!l) return;
      out.push(el("span", { class: "tag" + (l.cond ? " cond" : "") }, [el("span", { text: l.text }), !editable ? null :
        el("button", { type: "button", class: "tagx", title: "이 배치 빼기", "aria-label": l.text + " 배치 빼기", text: "×", onclick: function () { removePlacement(x.id); save(); render(); } })]));
    });
    return out;
  }
  // 테스크 한 줄의 편집 꼴(일반 보기의 줄 · 모달이 같이 쓴다). 칸 순서: 이름 · 제품 연결+설명 · 누가 · 언제 · 놓인 곳 · 저장/지우기
  function taskEditor(t, inModal) {
    var n = el("input", { type: "text", value: t.name, "aria-label": "테스크 이름", id: "name-" + t.id });
    n.value = t.name;
    function keepName() { var v = n.value.trim(); if (v) t.name = v; else n.value = t.name; }
    n.addEventListener("change", function () { keepName(); save(); });
    var d = descBox("desc-" + t.id, t.desc);
    d.addEventListener("change", function () { t.desc = d.value.trim(); save(); });
    var link = productSelect(t.id, t.name);
    link.addEventListener("change", function () { if (linkProduct(t.id, link.value)) { keepName(); t.desc = d.value.trim(); save(); render(); } else link.value = ""; });
    var descCol = el("div", { class: "desccol" }, [el("div", { class: "linkrow" }, [link].concat(prodTags(t, true))), d]);

    var ps = placementsOf(t.id), tags = placeTags(t, true);
    var where = el("div", { class: "where" }, tags.length ? tags : [el("span", { class: "none", text: "아직 놓지 않음" })]);
    var w = whenInputs(t.id, t.name);
    var assignBtn = el("button", { type: "button", id: "assign-" + t.id, text: "할당", onclick: function () {
      var p = w.pick(); if (p === null) { w.whoIn.focus(); return; } if (!p) return;
      w.put(t.id, p); save(); render();
    } });
    var whenCol = el("div", { class: "whencol" }, w.whenKids.concat([assignBtn]));
    var saveBtn = el("button", { type: "button", id: "save-" + t.id, text: "저장", onclick: function () { keepName(); t.desc = d.value.trim(); save(); if (inModal) render(); } });
    var del = !isOwner ? null : UI.confirmButton("지우기", ps.length ? "배치 " + ps.length + "곳도 함께 지우기" : "정말 지우기", function () {
      state.tasks = state.tasks.filter(function (z) { return z.id !== t.id; });
      state.placements = state.placements.filter(function (z) { return z.taskId !== t.id; });
      state.steps = state.steps.filter(function (z) { return z.taskId !== t.id; });
      if (editTask === t.id) editTask = null;
      save(); render();
    }, { cls: "quiet own" });   // 관리자만 보는 단추
    return el("div", { class: "task" + (inModal ? " inmodal" : "") }, [n, descCol, w.whoCol, whenCol, where, el("div", { class: "row taskact" }, [saveBtn, del])]);
  }
  // 간단히 보기의 한 줄: 정리된 글만(입력 칸 없음). 뒤에 칸을 더 붙이려면 kids 에 더한다.
  function taskSimpleRow(t) {
    var prods = prodTags(t, false), places = placeTags(t, false);
    return el("div", { class: "srow", id: "srow-" + t.id }, [
      el("div", { class: "sname", text: t.name }),
      el("div", { class: "sdesc", text: t.desc || "" }),
      el("div", { class: "where" }, prods.length ? prods : [el("span", { class: "none", text: "—" })]),
      el("div", { class: "where" }, places.length ? places : [el("span", { class: "none", text: "아직 놓지 않음" })]),
      el("div", { class: "row taskact" }, [el("button", { type: "button", id: "edit-" + t.id, text: "수정", "aria-label": t.name + " 수정", onclick: function () { openTaskEdit(t.id); } })])
    ]);
  }
  function taskModal(t) {
    var back = el("div", { class: "modal-back", id: "task-modal" }, [
      el("div", { class: "modal wide taskmodal", role: "dialog", "aria-modal": "true", "aria-label": t.name + " 고치기" }, [
        el("h2", { text: "테스크 고치기" }),
        taskEditor(t, true),
        el("div", { class: "row taskact" }, [el("button", { type: "button", id: "task-modal-close", text: "닫기", onclick: closeTaskEdit })])
      ])
    ]);
    back.addEventListener("mousedown", function (e) { if (e.target === back) closeTaskEdit(); });
    if (editFocus) { editFocus = false; requestAnimationFrame(function () { var x = document.getElementById("name-" + t.id); if (x) x.focus(); }); }
    return back;
  }
  function viewTasks() {
    var simple = taskView === "simple";
    var viewPick = el("div", { class: "picks taskview", role: "group", "aria-label": "보기" }, [
      el("button", { type: "button", id: "task-view-full", "aria-pressed": simple ? "false" : "true", text: "일반 보기", onclick: function () { setTaskView("full"); } }),
      el("button", { type: "button", id: "task-view-simple", "aria-pressed": simple ? "true" : "false", text: "간단히 보기", onclick: function () { setTaskView("simple"); } })
    ]);
    // 적을 때 고를 수 있게: 있는 담당 이름 · 있는 조건 줄
    var lists = el("div", { hidden: "" }); lists.appendChild(el("datalist", { id: "who-list" }, state.people.map(function (p) { return el("option", { value: p.name }); })));
    lists.appendChild(el("datalist", { id: "cond-list" }, state.slots.filter(function (s) { return s.kind === "condition"; }).map(function (s) { return el("option", { value: s.name }); })));

    if (simple) {
      var slist = el("div", { class: "tasklist simple" }, [
        el("div", { class: "srow head" }, [el("span", { text: "테스크" }), el("span", { text: "설명" }), el("span", { text: "연결된 제품" }), el("span", { text: "누가 · 언제" }), el("span", { text: "" })])
      ].concat(state.tasks.map(taskSimpleRow)));
      if (!state.tasks.length) slist.appendChild(el("p", { class: "hint", text: "아직 테스크가 없습니다. 「일반 보기」에서 더합니다." }));
      var et = editTask ? byId(state.tasks, editTask) : null; if (!et) editTask = null;
      var out = el("div", { style: "display:flex;flex-direction:column;gap:16px" }, [
        viewPick,
        el("section", { class: "panel" }, [
          el("h2", { text: "테스크 " + state.tasks.length + "개" }),
          el("p", { class: "hint", text: "정리된 내용만 보입니다. 「수정」을 누르면 창이 떠서 그 테스크를 고칩니다. 새 테스크는 「일반 보기」에서 더합니다." }),
          slist
        ]),
        et ? lists : null, et ? taskModal(et) : null
      ]);
      growAll();
      return out;
    }
    editTask = null;
    var nameIn = el("input", { type: "text", id: "new-name", placeholder: "테스크 이름", "aria-label": "테스크 이름" });
    var descIn = descBox("new-desc", "", "설명: 무엇을 어떻게 한다");
    var newLink = productSelect("new", "새 테스크"), nw = whenInputs("new", "새 테스크");
    // 목록 맨 아래의 한 줄로 더한다(목록과 같은 칸). 누가가 적혀 있으면 더하면서 바로 놓는다.
    var addForm = el("form", { class: "task add", id: "task-add", onsubmit: function (e) {
      e.preventDefault();
      var name = nameIn.value.trim(); if (!name) { nameIn.focus(); return; }
      var p = nw.pick(); if (p === false) return;
      var t = { id: uid("t"), name: name, desc: descIn.value.trim() };
      state.tasks.push(t);
      if (newLink.value) linkProduct(t.id, newLink.value);
      if (p) nw.put(t.id, p);
      save(); render(); document.getElementById("new-name").focus();
    } }, [nameIn, el("div", { class: "desccol" }, [el("div", { class: "linkrow" }, [newLink]), descIn]), nw.whoCol, el("div", { class: "whencol" }, nw.whenKids),
      el("span", { class: "hint addhint", text: "새 테스크를 적고 「추가」를 누릅니다. 누가 · 언제를 같이 적으면 바로 놓입니다(비워도 됩니다)." }),
      el("div", { class: "row taskact" }, [el("button", { type: "submit", class: "primary", text: "추가" })])]);

    var bulk = el("textarea", { id: "bulk", rows: "4", placeholder: "호스 물 빼기: 압이 차 있는 호스의 물을 빼낸다.\n착유실 바닥 물청소: 착유가 끝나면 바닥을 물로 씻어 낸다.", "aria-label": "여러 줄 붙여넣기" });
    var bulkBtn = el("button", { type: "button", text: "붙여넣은 줄 모두 추가", onclick: function () {
      var added = 0;
      bulk.value.split(/\r?\n/).forEach(function (line) {
        line = line.trim(); if (!line) return;
        var i = line.search(/[:：\t]/);
        var name = (i < 0 ? line : line.slice(0, i)).trim();
        var desc = i < 0 ? "" : line.slice(i + 1).trim();
        if (name) { state.tasks.push({ id: uid("t"), name: name, desc: desc }); added++; }
      });
      if (added) { save(); render(); }
    } });

    var list = el("div", { class: "tasklist" }, [
      el("div", { class: "task head" }, [
        el("span", { text: "테스크" }), el("span", { text: "제품 연결 · 설명" }), el("span", { text: "누가" }), el("span", { text: "언제 (요일 · 시간 또는 조건)" }), el("span", { text: "놓인 곳" }), el("span", { text: "" })
      ])
    ]);
    state.tasks.forEach(function (t) { list.appendChild(taskEditor(t, false)); });
    list.appendChild(addForm);
    growAll();

    return el("div", { style: "display:flex;flex-direction:column;gap:16px" }, [
      viewPick,
      // 여러 줄 붙여넣기는 가려 둔다(회원님 12-13: 나중에 세부 입력을 띄우는 창으로 옮긴다)
      el("section", { class: "panel", id: "task-bulk", hidden: "" }, [
        el("h2", { text: "여러 줄 붙여넣기" }),
        el("p", { class: "hint", text: "정리해 둔 목록이 있으면 한 줄에 하나씩 「이름: 설명」 꼴로 붙여넣으세요." }),
        bulk, el("div", { class: "row" }, [bulkBtn])
      ]),
      el("section", { class: "panel" }, [
        el("h2", { text: "테스크 " + state.tasks.length + "개" }),
        el("p", { class: "hint", text: "이름과 설명을 고친 뒤 「저장」을 누릅니다. 「제품 연결」에서 제품을 고르면 그 제품의 제조 순서 끝에 이 테스크가 들어갑니다(순서는 「제품별 순서」에서 제품마다 따로 바꿉니다). 「누가」에 담당 이름, 「언제」에 요일을 체크하고(여러 요일을 함께 · 안 고르면 매일) 시간대를 적거나 조건을 적고 「할당」을 누르면 배치판에도 놓입니다(없는 담당 · 줄은 새로 생깁니다). 새 테스크는 맨 아래 줄에서 더합니다." }),
        list, lists
      ])
    ]);
  }

  /* ---------- 제품별 순서 ---------- */
  function viewProducts() {
    if (!byId(state.products, currentProduct)) currentProduct = state.products.length ? state.products[0].id : "";
    var tabs = el("div", { class: "picks" });
    state.products.forEach(function (g) {
      tabs.appendChild(el("button", { type: "button", "aria-pressed": g.id === currentProduct ? "true" : "false", text: g.name + " " + stepsOf(g.id).length,
        onclick: function () { currentProduct = g.id; render(); } }));
    });
    var gIn = el("input", { type: "text", id: "new-product", placeholder: "제품 이름", "aria-label": "제품 이름" });
    var gForm = el("form", { class: "row", onsubmit: function (e) {
      e.preventDefault(); var v = gIn.value.trim(); if (!v) return;
      if (taken(state.products, v)) { say("같은 이름의 제품이 이미 있습니다."); return; }
      var g = { id: uid("g"), name: v }; state.products.push(g); currentProduct = g.id; save(); render();
    } }, [gIn, el("button", { type: "submit", text: "제품 추가" })]);

    var top = el("section", { class: "panel" }, [
      el("h2", { text: "제품" }),
      el("p", { class: "hint", text: "같은 테스크를 여러 제품의 순서에 넣을 수 있습니다. 제품마다 다른 점은 그 줄에 적습니다." }),
      tabs, gForm
    ]);
    var g = byId(state.products, currentProduct);
    if (!g) return el("div", { style: "display:flex;flex-direction:column;gap:16px" }, [top]);

    var list = el("div", {}, [el("div", { class: "step head" }, [
      el("span", { text: "순서" }), el("span", { text: "테스크" }), el("span", { text: "앞 단계와" }), el("span", { text: "걸리는 시간" }),
      el("span", { text: "이 제품에서 다른 점" }), el("span", { text: "배치 (누가 · 언제)" }), el("span", { text: "" })
    ])]);
    var mine = stepsOf(g.id), no = 0, cum = 0, groupMax = 0;
    mine.forEach(function (k, idx) {
      var t = byId(state.tasks, k.taskId); if (!t) return;
      var par = k.parallel && idx > 0;
      if (!par) { no++; cum += groupMax; groupMax = 0; }
      groupMax = Math.max(groupMax, k.hours || 0);
      var dayNo = Math.floor(cum / 24);
      var chk = el("input", { type: "checkbox", id: "par-" + k.id });
      chk.checked = !!k.parallel; chk.disabled = idx === 0;
      chk.addEventListener("change", function () { k.parallel = chk.checked; save(); render(); });
      var hrs = el("input", { type: "number", min: "0", step: "0.5", id: "hrs-" + k.id, "aria-label": "이 단계가 끝나기까지 걸리는 시간(시간 단위)" });
      hrs.value = k.hours || 0;
      hrs.addEventListener("change", function () { var v = parseFloat(hrs.value); k.hours = v > 0 ? Math.min(Math.round(v * 10) / 10, 99999.9) : 0; save(); render(); });
      var day = el("span", { class: "row", style: "gap:4px;flex-wrap:nowrap" }, [hrs, el("span", { text: "시간", style: "white-space:nowrap" })]);
      var note = el("input", { type: "text", id: "note-" + k.id, placeholder: "같으면 비워 둡니다", "aria-label": "이 제품에서 다른 점" });
      note.value = k.note || "";
      note.addEventListener("change", function () { k.note = note.value.trim(); save(); });

      var where = el("div", { class: "where" });
      var ps = state.placements.filter(function (x) { return x.taskId === t.id && (x.productId === g.id || !x.productId); });
      if (!ps.length) where.appendChild(el("span", { class: "none", text: "아직 놓지 않음" }));
      ps.forEach(function (x) {
        var person = byId(state.people, x.personId), slot = byId(state.slots, x.slotId); if (!person || !slot) return;
        where.appendChild(el("span", { class: "tag" + (slot.kind === "condition" ? " cond" : ""), text: (x.productId ? "" : "공통 · ") + who(person) + " · " + slot.name }));
      });

      function swap(d) {
        var other = mine[idx + d]; if (!other) return;
        var a = state.steps.indexOf(k), b = state.steps.indexOf(other);
        state.steps[a] = other; state.steps[b] = k; save(); render();
      }
      var ctl = el("span", { class: "row", style: "gap:2px;flex-wrap:nowrap" }, [
        el("button", { type: "button", class: "quiet", text: "↑", title: "위로", "aria-label": t.name + " 위로", disabled: idx === 0, onclick: function () { swap(-1); } }),
        el("button", { type: "button", class: "quiet", text: "↓", title: "아래로", "aria-label": t.name + " 아래로", disabled: idx === mine.length - 1, onclick: function () { swap(1); } }),
        UI.confirmButton("×", "순서에서 빼기", function () { state.steps = state.steps.filter(function (z) { return z.id !== k.id; }); save(); render(); })
      ]);
      list.appendChild(el("div", { class: "step" + (par ? " par" : "") }, [
        el("span", { class: "no", text: par ? no + " 같이" : String(no) }),
        el("span", { class: "stepname" }, [el("span", { text: t.name })].concat(dayNo >= 1 ? [el("span", { class: "tag cond", style: "margin-left:6px", text: "시작 +" + dayNo + "일" })] : []).concat(t.desc ? [el("span", { class: "stepdesc", text: t.desc })] : [])),
        el("label", { for: "par-" + k.id }, [chk, el("span", { text: "같이 진행" })]),
        day, note, where, ctl
      ]));
    });
    if (!mine.length) list.appendChild(el("p", { class: "hint", text: "아직 순서가 없습니다. 아래에서 테스크를 골라 넣으세요." }));

    var sel = el("select", { id: "add-step", "aria-label": "넣을 테스크" });
    state.tasks.forEach(function (t) { sel.appendChild(el("option", { value: t.id, text: t.name })); });
    var addForm = el("form", { class: "row", onsubmit: function (e) {
      e.preventDefault(); if (!sel.value) return;
      state.steps.push({ id: uid("k"), productId: g.id, taskId: sel.value, note: "", parallel: false, hours: 0 }); save(); render();
    } }, [sel, el("button", { type: "submit", class: "primary", text: "순서 끝에 넣기" })]);

    var gName = el("input", { type: "text", id: "product-name", "aria-label": "제품 이름 바꾸기" });
    gName.value = g.name;
    gName.addEventListener("change", function () { var v = gName.value.trim(); if (v && !taken(state.products, v, g)) { g.name = v; save(); render(); } else { if (v) say("같은 이름의 제품이 이미 있습니다."); gName.value = g.name; } });
    var gDel = !isOwner ? null : UI.confirmButton("이 제품 지우기", "순서 " + mine.length + "줄과 이 제품의 배치도 함께 지우기", function () {
      state.products = state.products.filter(function (z) { return z.id !== g.id; });
      state.steps = state.steps.filter(function (z) { return z.productId !== g.id; });
      state.placements = state.placements.filter(function (x) { return x.productId !== g.id; });
      if (boardProduct === g.id) boardProduct = "";
      currentProduct = ""; save(); render();
    }, { cls: "quiet own" });   // 관리자만 보는 단추

    return el("div", { style: "display:flex;flex-direction:column;gap:16px" }, [
      top,
      el("section", { class: "panel" }, [
        el("div", { class: "row", style: "justify-content:space-between" }, [el("h2", { text: g.name + " 생산 순서" }), el("span", { class: "row" }, [gName, gDel])]),
        el("p", { class: "hint", text: "여기 순서는 만드는 차례입니다. 배치판의 시간 순서와 달라도 됩니다. 「같이 진행」은 앞 단계와 나란히 하는 일, 「걸리는 시간」은 그 단계가 끝나 다음 단계로 넘어가기까지의 경과 시간입니다. 앞 단계들의 시간이 24시간을 넘으면 다음 단계에 「시작 +1일」처럼 날짜 차이가 자동으로 붙습니다." }),
        list, addForm
      ])
    ]);
  }

  /* ---------- 배치판 ---------- */
  function chip(label, what, extra) {
    var c = el("div", { class: "chip" + (selected && selected.type === what.type && selected.id === what.id ? " sel" : ""), draggable: "true", tabindex: "0", role: "button" }, [
      el("span", { text: label }), extra || null
    ]);
    c.addEventListener("dragstart", function (e) { e.dataTransfer.setData("text/plain", what.type + ":" + what.id); e.dataTransfer.effectAllowed = "copyMove"; });
    function pick(e) {
      e.stopPropagation();
      selected = (selected && selected.type === what.type && selected.id === what.id) ? null : what;
      render();
      // 휴대폰: 고르면 판이 화면 아래 멀리 있다 — 판으로 데려간다(설계 33장)
      var g = selected && window.matchMedia("(max-width: 640px)").matches && root.querySelector(".gridwrap");
      if (g) g.scrollIntoView({ block: "start" });
    }
    c.addEventListener("click", pick);
    c.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(e); } });
    return c;
  }

  function who(p) { return p.name + (p.person ? " (" + p.person + ")" : ""); }
  function editableHead(obj, cls, sub, onRemoveLabel, onRemove, withPerson) {
    var label = el("span", {}, [el("span", { text: obj.name }), sub ? el("span", { class: "kind", text: sub }) : null]);
    var box = el("div", { class: cls }, [label]);
    function editor(key, text, title, allowEmpty) {
      var b = el("button", { type: "button", class: "quiet", text: text, title: title });
      b.addEventListener("click", function () {
        var input = el("input", { type: "text", "aria-label": title, style: "width:100%" });
        input.value = obj[key] || "";
        if (allowEmpty) input.placeholder = "비워 두어도 됩니다";
        var cancelled = false;
        function done() { if (cancelled) return; var v = input.value.trim(); var list = state.people.indexOf(obj) >= 0 ? state.people : state.slots;
          if (key === "name" && v && taken(list, v, obj)) { say("같은 이름이 이미 있습니다."); render(); return; }
          if (v || allowEmpty) obj[key] = v; save(); render(); }
        input.addEventListener("keydown", function (e) { if (e.key === "Enter") done(); if (e.key === "Escape") { cancelled = true; render(); } });
        input.addEventListener("blur", done);
        box.textContent = ""; box.appendChild(input); input.focus(); input.select();
      });
      return b;
    }
    var btns = withPerson
      ? [editor("name", "담당", "담당 이름 바꾸기", false), editor("person", "사람", "사람 이름 넣기 (선택)", true)]
      : [editor("name", "이름", "이름 바꾸기", false)];
    box.appendChild(el("span", { style: "display:flex;flex-shrink:0" }, btns.concat([isOwner ? UI.confirmButton("×", onRemoveLabel, onRemove, { cls: "quiet own" }) : null])));
    return box;
  }

  function viewBoard() {
    if (boardProduct && !byId(state.products, boardProduct)) boardProduct = "";
    var pool = el("div", { class: "pool", id: "pool" });
    var poolTasks = [];
    if (boardProduct) {
      stepsOf(boardProduct).forEach(function (k) { var t = byId(state.tasks, k.taskId); if (t && poolTasks.indexOf(t) < 0) poolTasks.push(t); });
    } else poolTasks = state.tasks.slice();
    poolTasks.forEach(function (t, i) {
      var n = state.placements.filter(function (x) { return x.taskId === t.id && (!boardProduct || x.productId === boardProduct); }).length;
      var c = chip((boardProduct ? (i + 1) + ". " : "") + t.name, { type: "task", id: t.id }, el("span", { class: "n", text: n ? n + "곳" : "미배치" }));
      c.title = t.desc || "";
      pool.appendChild(c);
    });
    if (!poolTasks.length) pool.appendChild(el("p", { class: "hint", text: "이 제품의 순서에 든 테스크가 없습니다." }));
    var filter = el("select", { id: "board-product", "aria-label": "제품 고르기" }, [el("option", { value: "", text: "전체 (제품 구분 없이)" })]);
    state.products.forEach(function (g) { filter.appendChild(el("option", { value: g.id, text: g.name })); });
    filter.value = boardProduct;
    filter.addEventListener("change", function () { boardProduct = filter.value; selected = null; render(); });
    pool.addEventListener("dragover", function (e) { e.preventDefault(); pool.classList.add("over"); });
    pool.addEventListener("dragleave", function () { pool.classList.remove("over"); });
    pool.addEventListener("drop", function (e) {
      e.preventDefault(); pool.classList.remove("over");
      var w = parseDrag(e); if (w && w.type === "place") { removePlacement(w.id); save(); render(); }
    });

    var grid = el("div", { class: "grid", style: "grid-template-columns: 170px repeat(" + state.people.length + ", minmax(150px, 1fr))" });
    grid.appendChild(el("div", { class: "corner", text: "시간·조건 ↓  담당 →" }));
    state.people.forEach(function (p) {
      grid.appendChild(editableHead(p, "colhead", p.person || "사람 미정", "담당 지우기", function () {
        state.people = state.people.filter(function (z) { return z.id !== p.id; });
        state.placements = state.placements.filter(function (z) { return z.personId !== p.id; });
        save(); render();
      }, true));
    });
    state.slots.forEach(function (s) {
      grid.appendChild(editableHead(s, "rowhead" + (s.kind === "condition" ? " cond" : ""), s.kind === "condition" ? "조건" : "시간", "줄 지우기", function () {
        state.slots = state.slots.filter(function (z) { return z.id !== s.id; });
        state.placements = state.placements.filter(function (z) { return z.slotId !== s.id; });
        save(); render();
      }));
      state.people.forEach(function (p) {
        var cell = el("div", { class: "cell" + (selected ? " target" : ""), "aria-label": p.name + ", " + s.name });
        state.placements.forEach(function (x) {
          if (x.personId !== p.id || x.slotId !== s.id) return;
          var t = byId(state.tasks, x.taskId); if (!t) return;
          var rm = el("button", { type: "button", class: "x", text: "×", title: "이 칸에서 빼기", "aria-label": t.name + " 빼기" });
          rm.addEventListener("click", function (e) { e.stopPropagation(); removePlacement(x.id); if (selected && selected.id === x.id) selected = null; save(); render(); });
          var g = x.productId ? byId(state.products, x.productId) : null;
          var c = chip(t.name + (g ? " · " + g.name : ""), { type: "place", id: x.id }, rm);
          if (boardProduct && x.productId !== boardProduct) c.classList.add("dim");
          c.title = t.desc || "";
          cell.appendChild(c);
        });
        cell.addEventListener("dragover", function (e) { e.preventDefault(); cell.classList.add("over"); });
        cell.addEventListener("dragleave", function () { cell.classList.remove("over"); });
        cell.addEventListener("drop", function (e) { e.preventDefault(); cell.classList.remove("over"); applyTo(p.id, s.id, parseDrag(e)); });
        cell.addEventListener("click", function () { if (selected) applyTo(p.id, s.id, selected); });
        grid.appendChild(cell);
      });
    });

    var personIn = el("input", { type: "text", id: "new-person", placeholder: "담당 (예: 생산 담당)", "aria-label": "담당" });
    var personNameIn = el("input", { type: "text", id: "new-person-name", placeholder: "사람 이름 (선택)", "aria-label": "사람 이름 (선택)" });
    var personForm = el("form", { onsubmit: function (e) {
      e.preventDefault(); var v = personIn.value.trim(); if (!v) return;
      if (taken(state.people, v)) { say("같은 이름의 담당이 이미 있습니다. 사람만 다르면 담당 이름을 조금 다르게 적어 주세요."); return; }
      state.people.push({ id: uid("p"), name: v, person: personNameIn.value.trim() }); save(); render();
    } }, [personIn, personNameIn, el("button", { type: "submit", text: "담당 추가" })]);

    var slotIn = el("input", { type: "text", id: "new-slot", placeholder: "예: 17:00 저녁 착유 전", "aria-label": "시간 또는 조건" });
    var kindSel = el("select", { id: "new-slot-kind", "aria-label": "종류" }, [
      el("option", { value: "time", text: "시간" }), el("option", { value: "condition", text: "조건" })
    ]);
    var slotForm = el("form", { onsubmit: function (e) {
      e.preventDefault(); var v = slotIn.value.trim(); if (!v) return;
      if (taken(state.slots, v)) { say("같은 이름의 줄이 이미 있습니다."); return; }
      state.slots.push({ id: uid("s"), name: v, kind: kindSel.value }); save(); render();
    } }, [slotIn, kindSel, el("button", { type: "submit", text: "줄 추가" })]);

    var hint = selected
      ? "고른 테스크를 놓을 칸을 누르세요. 다시 누르면 고르기가 풀립니다."
      : "테스크를 끌어다 칸에 놓습니다. 끌기가 어려우면 테스크를 누른 뒤 칸을 누르세요. 한 테스크를 여러 칸에 놓을 수 있습니다."
        + (boardProduct ? " 지금 놓는 것은 고른 제품의 일로 표시됩니다." : "");

    var pickbar = selected ? el("div", { class: "pickbar", id: "pickbar", role: "status" }, [
      el("span", { text: "놓을 칸을 누르세요" }),
      el("button", { type: "button", id: "pick-cancel", text: "고르기 풀기", onclick: function () { selected = null; render(); } })
    ]) : null;
    return el("div", { class: selected ? "board picking" : "board" }, [pickbar,
      el("section", { class: "panel" }, [
        el("h2", { text: boardProduct ? "제품 순서대로" : "테스크 " + state.tasks.length + "개" }),
        filter,
        el("p", { class: "hint", text: "제품을 고르면 그 제품의 생산 순서대로 보입니다. 칸에 놓인 것을 여기로 끌어오면 빠집니다." }),
        pool
      ]),
      el("section", { class: "panel" }, [
        el("h2", { text: "배치판" }),
        el("p", { class: "hint", text: hint }),
        el("div", { class: "gridwrap" }, [grid]),
        el("div", { class: "adders" }, [personForm, slotForm])
      ])
    ]);
  }

  /* ---------- 틀 ---------- */
  function render() {
    view.textContent = "";
    if (!loaded) return;
    view.appendChild(route === "board" ? viewBoard() : route === "products" ? viewProducts() : viewTasks());
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && selected && root.isConnected) { selected = null; render(); } });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && editTask && root.isConnected) { e.preventDefault(); closeTaskEdit(); } });
  // 다른 창에 다녀오면 다른 사람이 고친 내용을 받아 온다(저장할 것이 남아 있지 않을 때만)
  window.addEventListener("focus", function () { if (loaded && root.isConnected && !dirty && !syncing) reload(); });

  // 탭(주문 취합 · 재고 관리와 같은 꼴): 어느 탭인지는 주소(#manual/탭)가 정한다
  var TABS = [["tasks", "테스크 정의"], ["products", "제품별 순서"], ["board", "배치판"]];
  var tabs = null;
  function go() {
    var h = window.HanetteRoute.tab("manual");
    route = TABS.some(function (p) { return p[0] === h; }) ? h : "tasks"; selected = null;
    var next = UI.tabs("manual", "업무 매뉴얼 화면", TABS, route);
    if (tabs) box.replaceChild(next, tabs); else box.appendChild(next);
    tabs = next;
    render();
  }
  window.addEventListener("hashchange", function () { if (window.HanetteRoute.page() === "manual") go(); });
  go(); box.appendChild(root); reload();
  // 적던 것: 아직 서버에 보내지 않은 고침 · 보내는 중. 창 닫기 묻기는 셸이 이 busy 로 한다.
  function unsaved() { return dirty || syncing; }
  return { busy: unsaved, show: function () { if (loaded && !unsaved()) reload(); } };
});
