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
    try { await fetchAll(); await loadExtra(); render(); setStatus("저장되어 있습니다."); }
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
  // 보기 둘(44장 · 47장에서 순서와 기본을 바꿨다): 간단히 보기(기본 · 첫째) = 정리된 글 + 간단한 더하기 · 자세한 것은 모달 / 펼쳐보기(둘째) = 펼쳐진 입력 꼴. 고른 보기는 이 창에서 기억한다.
  var taskView = "simple"; try { if (sessionStorage.getItem("hanette.taskview") === "full") taskView = "full"; } catch (e) {}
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
  // 제품 연결 고르개(48장): 작은 단추 하나 — 이어진 제품의 앞 글자만 보인다(없으면 ＋). 누르면 바로 아래에 제품 목록이 뜨고, 누를 때마다 잇고 뗀다.
  //   ids() = 지금 이어진 제품 id 들 · toggle(제품 id) = 잇기/떼기(있는 테스크는 저장하고 다시 그린다 · 새 테스크 줄은 이 고르개만 다시 그린다)
  var linkOpen = null;                       // 목록이 열려 있는 고르개의 key
  var pendingLinks = { "new": [], snew: [] };   // 새 테스크 줄에서 미리 고른 제품(더하면 비운다)
  function initial(name) { return Array.from(String(name || "").trim())[0] || "?"; }
  //   confirmOff(49장) = 참이면 떼기만 두 번 눌러야 한다(첫 누름 = 「한 번 더 눌러 떼기」로 바뀜 · 목록을 닫거나 다른 칸을 누르면 풀린다).
  //   떼면 그 제품 순서의 그 줄(자리 · 메모 · 병행 · 시간)이 지워지고 되이어도 안 돌아오기 때문이다. 아직 저장 안 된 새 줄은 잃을 것이 없어 한 번에 뗀다.
  function productPicker(key, label, ids, toggle, confirmOff) {
    var box = el("div", { class: "linkrow", id: "linkrow-" + key }), armed = null;
    function draw() {
      var cur = ids(), linked = state.products.filter(function (g) { return cur.indexOf(g.id) >= 0; });
      var names = linked.map(function (g) { return g.name; }).join(", "), open = linkOpen === key;
      var btn = el("button", { type: "button", class: "prodbtn" + (linked.length ? " on" : ""), id: "link-" + key, "aria-haspopup": "true", "aria-expanded": open ? "true" : "false",
        "aria-label": label + " 제품 연결" + (linked.length ? ": " + names : ""), title: linked.length ? "연결된 제품: " + names : "제품 연결",
        onclick: function () { linkOpen = linkOpen === key ? null : key; armed = null; closeOtherLinks(key); draw(); } },
        linked.length ? linked.map(function (g) { return el("span", { class: "pini", text: initial(g.name) }); }) : [el("span", { class: "pini none", text: "＋" })]);
      var menu = el("div", { class: "prodmenu", id: "linkmenu-" + key, role: "group", "aria-label": label + " 제품 고르기", hidden: open ? null : "" },
        state.products.length ? state.products.map(function (g) {
          var on = cur.indexOf(g.id) >= 0;
          var arm = on && armed === g.id;
          return el("button", { type: "button", class: "prodopt" + (on ? " on" : "") + (arm ? " arm" : ""), id: "linkopt-" + key + "-" + g.id, "aria-pressed": on ? "true" : "false",
            "aria-label": arm ? g.name + " 연결 떼기 — 한 번 더 누르면 뗍니다(이 제품 순서에서 빠집니다)" : null,
            onclick: function () {
              if (confirmOff && on && !arm) { armed = g.id; draw(); var again = document.getElementById("linkopt-" + key + "-" + g.id); if (again) again.focus(); return; }
              armed = null; toggle(g.id); draw();
            } },
            [el("span", { class: "pini", text: initial(g.name) }), el("span", { class: "pname", text: arm ? "한 번 더 눌러 떼기" : g.name })]);
        }) : [el("p", { class: "hint", text: "「제품별 순서」에서 제품을 먼저 만듭니다." })]);
      box.className = "linkrow" + (open ? " open" : "");
      box.replaceChildren(btn, menu);
    }
    draw();
    return box;
  }
  function closeOtherLinks(keep) {
    Array.prototype.forEach.call(root.querySelectorAll(".linkrow.open"), function (b) {
      if (b.id === "linkrow-" + keep) return;
      b.classList.remove("open"); var m = b.querySelector(".prodmenu"), x = b.querySelector(".prodbtn"); if (m) m.hidden = true; if (x) x.setAttribute("aria-expanded", "false");
    });
  }
  function closeLinks() { if (linkOpen == null) return false; linkOpen = null; closeOtherLinks(null); return true; }
  function pendingPicker(key, label) {
    return productPicker(key, label, function () { return pendingLinks[key]; }, function (pid) {
      var a = pendingLinks[key], i = a.indexOf(pid); if (i < 0) a.push(pid); else a.splice(i, 1);
    });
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
  // 테스크 한 줄의 편집 꼴(펼쳐보기의 줄 · 모달이 같이 쓴다). 칸 순서: 이름 · 제품 연결+설명 · 누가 · 언제 · 놓인 곳 · 저장/지우기
  function taskEditor(t, inModal) {
    var n = el("input", { type: "text", value: t.name, "aria-label": "테스크 이름", id: "name-" + t.id });
    n.value = t.name;
    function keepName() { var v = n.value.trim(); if (v) t.name = v; else n.value = t.name; }
    n.addEventListener("change", function () { keepName(); save(); });
    var d = descBox("desc-" + t.id, t.desc);
    d.addEventListener("change", function () { t.desc = d.value.trim(); save(); });
    var link = productPicker(t.id, t.name, function () { return productsOfTask(t.id).map(function (g) { return g.id; }); }, function (pid) {
      if (!linkProduct(t.id, pid)) unlinkProduct(t.id, pid);
      keepName(); t.desc = d.value.trim(); save(); render();
    }, true);
    var descCol = el("div", { class: "desccol" }, [link, d]);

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
    var need = extra.ready === true ? openIssues(t).length : 0, mats = extra.ready === true ? matTags(t, false) : [];
    return el("div", { class: "srow" + (need ? " needcheck" : ""), id: "srow-" + t.id }, [
      el("div", { class: "sname" }, [el("span", { text: t.name })].concat(need ? [needTag(t, need)] : [])),
      el("div", { class: "sdesc", text: t.desc || "" }),
      el("div", { class: "where" }, prods.length ? prods : [el("span", { class: "none", text: "—" })]),
      el("div", { class: "where" }, places.length ? places : [el("span", { class: "none", text: "아직 놓지 않음" })]),
      el("div", { class: "row taskact" }, [el("button", { type: "button", id: "edit-" + t.id, text: "수정", "aria-label": t.name + " 수정", onclick: function () { openTaskEdit(t.id); } })]),
      mats.length ? el("div", { class: "smats" }, [el("span", { class: "exlabel", text: "자료" })].concat(mats)) : null
    ]);
  }
  function taskModal(t) {
    var back = el("div", { class: "modal-back", id: "task-modal" }, [
      el("div", { class: "modal wide taskmodal", role: "dialog", "aria-modal": "true", "aria-label": t.name + " 고치기" }, [
        el("h2", { text: "테스크 고치기" }),
        taskEditor(t, true), taskExtra(t, true),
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
      el("button", { type: "button", id: "task-view-simple", "aria-pressed": simple ? "true" : "false", text: "간단히 보기", onclick: function () { setTaskView("simple"); } }),
      el("button", { type: "button", id: "task-view-full", "aria-pressed": simple ? "false" : "true", text: "펼쳐보기", onclick: function () { setTaskView("full"); } })
    ]);
    // 적을 때 고를 수 있게: 있는 담당 이름 · 있는 조건 줄
    var lists = el("div", { hidden: "" }); lists.appendChild(el("datalist", { id: "who-list" }, state.people.map(function (p) { return el("option", { value: p.name }); })));
    lists.appendChild(el("datalist", { id: "cond-list" }, state.slots.filter(function (s) { return s.kind === "condition"; }).map(function (s) { return el("option", { value: s.name }); })));

    if (simple) {
      var slist = el("div", { class: "tasklist simple" }, [
        el("div", { class: "srow head" }, [el("span", { text: "테스크" }), el("span", { text: "설명" }), el("span", { text: "연결된 제품" }), el("span", { text: "누가 · 언제" }), el("span", { text: "" })])
      ].concat(state.tasks.map(taskSimpleRow)));
      if (!state.tasks.length) slist.appendChild(el("p", { class: "hint", text: "아직 테스크가 없습니다. 아래 줄에 이름을 적고 「추가」를 누릅니다." }));
      // 간단한 더하기(47장 · 48장에서 제품 연결 단추를 더함): 이름 · 제품 연결 · 설명. 누가 · 언제 · 확인필요 · 자료는 더한 뒤 그 줄의 「수정」(모달)에서 적는다.
      var sName = el("input", { type: "text", id: "snew-name", placeholder: "테스크 이름", "aria-label": "새 테스크 이름", maxlength: "200" });
      var sDesc = descBox("snew-desc", "", "설명: 무엇을 어떻게 한다");
      slist.appendChild(el("form", { class: "srow add", id: "stask-add", onsubmit: function (e) {
        e.preventDefault();
        var name = sName.value.trim(); if (!name) { sName.focus(); return; }
        var st = { id: uid("t"), name: name, desc: sDesc.value.trim() }; state.tasks.push(st);
        pendingLinks.snew.forEach(function (pid) { linkProduct(st.id, pid); }); pendingLinks.snew = [];
        save(); render(); var x = document.getElementById("snew-name"); if (x) x.focus();
      } }, [sName, el("div", { class: "sadddesc desccol" }, [pendingPicker("snew", "새 테스크"), sDesc]),
        el("div", { class: "row taskact" }, [el("button", { type: "submit", class: "primary", id: "stask-add-btn", text: "추가" })])]));
      var et = editTask ? byId(state.tasks, editTask) : null; if (!et) editTask = null;
      var out = el("div", { style: "display:flex;flex-direction:column;gap:16px" }, [
        viewPick,
        el("section", { class: "panel" }, [
          el("h2", { text: "테스크 " + state.tasks.length + "개" }),
          el("p", { class: "hint", text: "정리된 내용이 보입니다. 맨 아래 줄에 이름과 설명을 적어 바로 더하고(설명 앞의 ＋ 단추 = 제품 연결), 누가 · 언제 같은 자세한 것은 그 줄의 「수정」을 눌러 뜨는 창에서 적습니다. 한 화면에서 펼쳐 놓고 적으려면 「펼쳐보기」를 누릅니다." }),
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
    var newLink = pendingPicker("new", "새 테스크"), nw = whenInputs("new", "새 테스크");
    // 목록 맨 아래의 한 줄로 더한다(목록과 같은 칸). 누가가 적혀 있으면 더하면서 바로 놓는다.
    var addForm = el("form", { class: "task add", id: "task-add", onsubmit: function (e) {
      e.preventDefault();
      var name = nameIn.value.trim(); if (!name) { nameIn.focus(); return; }
      var p = nw.pick(); if (p === false) return;
      var t = { id: uid("t"), name: name, desc: descIn.value.trim() };
      state.tasks.push(t);
      pendingLinks["new"].forEach(function (pid) { linkProduct(t.id, pid); }); pendingLinks["new"] = [];
      if (p) nw.put(t.id, p);
      save(); render(); document.getElementById("new-name").focus();
    } }, [nameIn, el("div", { class: "desccol" }, [newLink, descIn]), nw.whoCol, el("div", { class: "whencol" }, nw.whenKids),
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
    state.tasks.forEach(function (t) { var row = taskEditor(t, false), ex = taskExtra(t, false); if (openIssues(t).length) row.classList.add("needcheck"); list.appendChild(row); if (ex) list.appendChild(ex); });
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
        el("p", { class: "hint", text: "이름과 설명을 고친 뒤 「저장」을 누릅니다. 설명 앞의 작은 단추(＋ · 제품 앞 글자)를 눌러 제품을 고르면 그 제품의 제조 순서 끝에 이 테스크가 들어갑니다(순서는 「제품별 순서」에서 제품마다 따로 바꿉니다). 「누가」에 담당 이름, 「언제」에 요일을 체크하고(여러 요일을 함께 · 안 고르면 매일) 시간대를 적거나 조건을 적고 「할당」을 누르면 배치판에도 놓입니다(없는 담당 · 줄은 새로 생깁니다). 새 테스크는 맨 아래 줄에서 더합니다." }),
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
      ]),
      videoPanel(g)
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
  /* ---------- 확인필요 · 이슈 리스트 · 자료 잇기 (46장 · SQL 0015) ---------- */
  // 이 세 표(manual_issues · manual_issue_notes · manual_task_links)는 위의 동기화(state → save)에 넣지 않고 바로 읽고 쓴다.
  // ready: true = 읽음 · false = 서버 준비 전(0015 없음) · null = 아직 안 읽었거나 읽지 못함(err 에 까닭)
  var extra = { ready: null, issues: [], notes: [], links: [], sheets: null, err: "" };
  var issueDraft = {};       // 테스크 id → true(이슈 글을 적는 중) | "close"(열린 이슈를 해결로 바꿀지 묻는 중)
  var matOpen = {};          // 테스크 id → 자료 잇기 칸이 펼쳐져 있는가
  var hideDone = true, showGone = false, focusTask = null;   // 이슈 리스트: 해결된 것 숨기기 · 테스크 줄의 꼬리표를 눌러 왔으면 그 테스크(서버 id)
  var freshX = UI.latest();
  async function loadExtra() {
    var mine = freshX(), next;
    try {
      var d = UI.okAll(await Promise.all([
        db.from("manual_issues").select("*").order("created_at").order("id"),
        db.from("manual_issue_notes").select("*").order("created_at").order("id"),
        db.from("manual_task_links").select("*").order("id")]));
      var sheets = null;   // 인쇄 매뉴얼 화면이 닫혀 있거나 읽지 못하면 고르개만 숨긴다
      if (ctx.can && ctx.can("print")) { try { sheets = UI.ok(await db.from("print_sheets").select("id, title").order("title")); } catch (e2) { sheets = null; } }
      next = { ready: true, issues: d[0] || [], notes: d[1] || [], links: d[2] || [], sheets: sheets, err: "" };
    } catch (e) {
      next = { ready: UI.notReady(e) ? false : null, issues: [], notes: [], links: [], sheets: null, err: UI.notReady(e) ? "" : UI.why(e) };
    }
    // 제품 영상 주소(56장 · SQL 0018): 표가 없으면(서버 준비 전) 그 상자만 안 나온다. 위의 셋과 따로 읽는다(한쪽이 없어도 다른 쪽은 나온다).
    var pv;
    try { pv = { ready: true, links: UI.ok(await db.from("manual_product_links").select("*").order("id")) || [] }; } catch (e3) { pv = { ready: false, links: [] }; }
    if (!mine()) return;
    extra = next; prodVideos = pv; drawTabs();
  }
  var prodVideos = { ready: false, links: [] };
  function psidOf(g) { var v = ids.products ? ids.products[g.id] : null; return v == null ? null : v; }
  async function serverProduct(g) {
    for (var i = 0; i < 100 && (dirty || syncing); i++) await new Promise(function (res) { setTimeout(res, 100); });
    var v = psidOf(g); if (v == null) throw new Error("이 제품이 아직 서버에 저장되지 않았습니다. 잠시 뒤 다시 해 주세요.");
    return v;
  }
  // 제품의 생산 영상(56장): 영상 파일은 다른 곳에 올리고 주소만 잇는다. 누르면 새 창에서 열린다.
  function videoPanel(g) {
    if (!prodVideos.ready) return null;
    var sid = psidOf(g), mine = sid == null ? [] : prodVideos.links.filter(function (x) { return x.product_id === sid; });
    var tags = mine.map(function (l) {
      var vt = "▶ " + (l.label || hostOf(l.url));
      return el("span", { class: "tag mat", id: "pv-" + l.id }, [
        /^https:\/\//.test(l.url || "") ? el("a", { href: l.url, target: "_blank", rel: "noopener noreferrer", title: l.url + " (새 창에서 열립니다)", text: vt }) : el("span", { text: vt }),
        !mineOrOwner(l) ? null : el("button", { type: "button", class: "tagx", title: "이 영상 떼기", "aria-label": (l.label || "영상") + " 떼기", text: "×", onclick: function () {
          act(async function () { UI.ok(await db.from("manual_product_links").delete().eq("id", l.id)); });
        } })]);
    });
    var urlIn = el("input", { type: "text", inputmode: "url", autocapitalize: "off", id: "pv-url", maxlength: "500", placeholder: "영상 주소 (https://…)", "aria-label": g.name + " 영상 주소" });
    var labIn = el("input", { type: "text", id: "pv-label", maxlength: "100", placeholder: "이름 (안 적어도 됨)", "aria-label": g.name + " 영상 이름" });
    function add() {
      var u = urlIn.value.trim();
      if (!/^https:\/\/\S{4,500}$/.test(u)) { UI.toast("영상 주소는 https:// 로 시작해야 합니다.", true); urlIn.focus(); return; }
      var lab = labIn.value.trim();
      act(async function () { var v = await serverProduct(g); UI.ok(await db.from("manual_product_links").insert({ product_id: v, url: u, label: lab }).select("id")); }, "영상을 이었습니다.");
    }
    [urlIn, labIn].forEach(function (i) { i.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); add(); } }); });
    return el("section", { class: "panel", id: "pvid" }, [
      el("h2", { text: g.name + " 생산 영상" }),
      el("p", { class: "hint", text: "영상은 다른 곳(유튜브 등)에 올리고, 그 주소를 여기에 붙입니다. 이름을 누르면 새 창에서 열립니다. 영상 파일은 하네뜨에 저장되지 않습니다." }),
      el("div", { class: "row", id: "pv-list" }, tags.length ? tags : [el("span", { class: "hint", id: "pv-none", text: "이어 둔 영상이 없습니다." })]),
      el("div", { class: "exform matform" }, [urlIn, labIn, el("button", { type: "button", id: "pv-add", text: "잇기", onclick: add })])]);
  }
  function sidOf(t) { var v = ids.tasks ? ids.tasks[t.id] : null; return v == null ? null : v; }
  function taskBySid(sid) { for (var i = 0; i < state.tasks.length; i++) if (sidOf(state.tasks[i]) === sid) return state.tasks[i]; return null; }
  // 막 만든 테스크는 서버에 올라간 뒤에야 번호가 생긴다: 저장이 끝나기를 잠깐 기다렸다가 번호를 읽는다
  async function serverTask(t) {
    for (var i = 0; i < 100 && (dirty || syncing); i++) await new Promise(function (res) { setTimeout(res, 100); });
    var v = sidOf(t); if (v == null) throw new Error("이 테스크가 아직 서버에 저장되지 않았습니다. 잠시 뒤 다시 해 주세요.");
    return v;
  }
  // 「열린 이슈」를 정하는 곳은 여기 하나다(안 끝남 ∧ 안 치움). 테스크 줄 · 탭의 수 · 이슈 리스트가 모두 이것을 쓴다.
  function allOpen() { return extra.issues.filter(function (x) { return !x.resolved_at && !x.deleted_at; }); }
  function openIssues(t) { var v = sidOf(t); return v == null ? [] : allOpen().filter(function (x) { return x.task_id === v; }); }
  function linksOf(t) { var v = sidOf(t); return v == null ? [] : extra.links.filter(function (x) { return x.task_id === v; }); }
  function openCount() { return allOpen().length; }
  function mineOrOwner(row) { return isOwner || (!!ctx.userId && row.user_id === ctx.userId); }
  function when(iso) {
    if (!iso) return ""; var d = new Date(iso); if (isNaN(d)) return "";
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return (d.getMonth() + 1) + "/" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  // 서버에 쓰는 일 하나: 하고 → 다시 읽고 → 다시 그린다. 실패하면 까닭을 알림으로(적던 화면을 오류 글로 덮지 않는다).
  async function act(fn, done) {
    try { await fn(); if (done) UI.toast(done); }
    catch (e) { UI.toast(/duplicate|unique/i.test(UI.fail(e)) ? "이미 이어져 있습니다." : "하지 못했습니다: " + UI.why(e), true); }
    await loadExtra(); render();
  }
  function issuesHref() { return window.HanetteRoute.href("manual", "issues"); }
  function needTag(t, n) {
    return el("a", { class: "tag need", id: "need-" + t.id, href: issuesHref(), title: "이슈 리스트에서 보기", text: "확인필요 " + n, onclick: function () { focusTask = sidOf(t); } });
  }
  function hostOf(u) { try { return new URL(u).hostname; } catch (e) { return "영상"; } }
  function sheetTitle(id) { var z = (extra.sheets || []).filter(function (x) { return x.id === id; })[0]; return z ? z.title : "인쇄 매뉴얼"; }
  // 자료 꼬리표: 인쇄 매뉴얼 = 그 장으로 간다(인쇄 화면이 닫힌 사람에게는 글만) · 영상 = 새 창 링크로만 연다(화면 안에 끼워 넣지 않는다)
  function matTags(t, editable) {
    return linksOf(t).map(function (l) {
      var body;
      if (l.kind === "print") {
        var text = "인쇄 · " + (l.label || sheetTitle(l.print_sheet_id));   // 그림 글자는 기기 글꼴에 따라 빈 네모로 나와서 글로 적는다
        body = extra.sheets ? el("a", { href: window.HanetteRoute.href("print", l.print_sheet_id), text: text }) : el("span", { text: text, title: "인쇄 매뉴얼 화면이 열려 있지 않습니다" });
      } else {
        var vt = "▶ " + (l.label || hostOf(l.url));
        body = /^https:\/\//.test(l.url || "") ? el("a", { href: l.url, target: "_blank", rel: "noopener noreferrer", title: l.url, text: vt }) : el("span", { text: vt });
      }
      return el("span", { class: "tag mat", id: "mat-" + l.id }, [body, !(editable && mineOrOwner(l)) ? null :
        el("button", { type: "button", class: "tagx", title: "이 자료 떼기", "aria-label": "자료 떼기", text: "×", onclick: function () {
          act(async function () { UI.ok(await db.from("manual_task_links").delete().eq("id", l.id)); });
        } })]);
    });
  }
  // 테스크 줄 바로 아래의 한 줄(펼쳐보기 · 모달): 확인필요 체크 칸 · 이슈 글 · 자료
  function taskExtra(t, inModal) {
    if (extra.ready !== true) return null;   // 서버 준비 전이면 칸을 숨긴다
    var key = t.id, n = openIssues(t).length, draft = issueDraft[key];
    var ck = el("input", { type: "checkbox", id: "issue-ck-" + key, "aria-label": t.name + " 확인필요" });
    ck.checked = n > 0 || draft === true;
    ck.addEventListener("change", function () {
      if (ck.checked) issueDraft[key] = true;
      else if (n) issueDraft[key] = "close";   // 열린 이슈가 있으면 바로 풀지 않고 묻는다
      else delete issueDraft[key];
      render();
      if (issueDraft[key] === true) { var b = document.getElementById("issue-body-" + key); if (b) b.focus(); }
    });
    var head = [el("label", { class: "check needck" }, [ck, el("span", { text: "확인필요" })])];
    if (n) head.push(needTag(t, n));
    if (draft === "close") {
      head.push(UI.confirmButton("열린 이슈 " + n + "건을 해결로", "정말 해결로", function () {
        delete issueDraft[key];
        act(async function () {
          var open = openIssues(t), stamp = new Date().toISOString();
          for (var i = 0; i < open.length; i++) UI.ok(await db.from("manual_issues").update({ resolved_at: stamp }).eq("id", open[i].id).select("id"));
        }, "해결로 바꿨습니다.");
      }, { id: "issue-close-" + key, cls: "" }));
      head.push(el("button", { type: "button", class: "quiet", text: "그대로 두기", onclick: function () { delete issueDraft[key]; render(); } }));
    }
    var mats = matTags(t, true);
    var matBtn = el("button", { type: "button", id: "mat-open-" + key, "aria-expanded": matOpen[key] ? "true" : "false", text: matOpen[key] ? "자료 잇기 닫기" : "자료 잇기", onclick: function () { matOpen[key] = !matOpen[key]; render(); } });
    var kids = [el("div", { class: "exhead" }, head.concat([el("span", { class: "exmats" }, [el("span", { class: "exlabel", text: "자료" })].concat(mats.length ? mats : [el("span", { class: "none", text: "없음" })])), matBtn]))];
    if (draft === true) {
      var body = el("textarea", { class: "autogrow", rows: "2", id: "issue-body-" + key, maxlength: "2000", placeholder: "무엇을 확인해야 하는지 적습니다", "aria-label": t.name + " 이슈 글" });
      body.addEventListener("input", function () { grow(body); });
      kids.push(el("div", { class: "exform" }, [body, el("div", { class: "row" }, [
        el("button", { type: "button", class: "primary", id: "issue-add-" + key, text: "이슈 올리기", onclick: function () {
          var v = body.value.trim(); if (!v) { body.focus(); return; }
          delete issueDraft[key];
          act(async function () { var sid = await serverTask(t); UI.ok(await db.from("manual_issues").insert({ task_id: sid, body: v }).select("id")); }, "이슈를 올렸습니다. 「이슈 리스트」에 보관됩니다.");
        } }),
        el("button", { type: "button", class: "quiet", text: "취소", onclick: function () { delete issueDraft[key]; render(); } })])]));
    }
    if (matOpen[key]) {
      var form = [];
      if (extra.sheets) {
        var has = linksOf(t).filter(function (l) { return l.kind === "print"; }).map(function (l) { return l.print_sheet_id; });
        var sel = el("select", { id: "mat-print-" + key, "aria-label": t.name + " 인쇄 매뉴얼 잇기" },
          [el("option", { value: "", text: extra.sheets.length ? "인쇄 매뉴얼 잇기…" : "인쇄 매뉴얼 잇기… (매뉴얼 인쇄에서 장을 먼저 만듭니다)" })].concat(extra.sheets.map(function (z) { return el("option", { value: String(z.id), text: z.title + (has.indexOf(z.id) >= 0 ? " (이어짐)" : "") }); })));
        sel.addEventListener("change", function () {
          var pid = Number(sel.value); if (!pid) return;
          act(async function () { var sid = await serverTask(t); UI.ok(await db.from("manual_task_links").insert({ task_id: sid, kind: "print", print_sheet_id: pid }).select("id")); });
        });
        form.push(sel);
      }
      var urlIn = el("input", { type: "text", inputmode: "url", autocapitalize: "off", id: "mat-url-" + key, maxlength: "500", placeholder: "영상 주소 (https://…)", "aria-label": t.name + " 영상 주소" });
      var labIn = el("input", { type: "text", id: "mat-label-" + key, maxlength: "100", placeholder: "이름 (안 적어도 됨)", "aria-label": t.name + " 영상 이름" });
      form.push(urlIn, labIn, el("button", { type: "button", id: "mat-add-" + key, text: "잇기", onclick: function () {
        var u = urlIn.value.trim();
        if (!/^https:\/\/\S{4,500}$/.test(u)) { UI.toast("영상 주소는 https:// 로 시작해야 합니다.", true); urlIn.focus(); return; }
        var lab = labIn.value.trim();
        act(async function () { var sid = await serverTask(t); UI.ok(await db.from("manual_task_links").insert({ task_id: sid, kind: "video", url: u, label: lab }).select("id")); });
      } }));
      kids.push(el("div", { class: "exform matform" }, form));
    }
    requestAnimationFrame(function () { var b = document.getElementById("issue-body-" + key); if (b) grow(b); });
    return el("div", { class: "taskextra" + (n ? " needcheck" : "") + (inModal ? " inmodal" : ""), id: "extra-" + key }, kids);
  }

  /* ---------- 이슈 리스트 ---------- */
  function issueCard(x) {
    var t = taskBySid(x.task_id), done = !!x.resolved_at;
    var notes = extra.notes.filter(function (z) { return z.issue_id === x.id; });
    var noteIn = el("textarea", { class: "autogrow", rows: "1", id: "issue-note-" + x.id, maxlength: "2000", placeholder: "메모: 확인한 것 · 한 일을 적습니다", "aria-label": "이슈 메모" });
    noteIn.addEventListener("input", function () { grow(noteIn); });
    var toggle = done
      ? el("button", { type: "button", id: "issue-reopen-" + x.id, text: "다시 열기", onclick: function () { act(async function () { UI.ok(await db.from("manual_issues").update({ resolved_at: null }).eq("id", x.id).select("id")); }, "다시 열었습니다."); } })
      : el("button", { type: "button", class: "primary", id: "issue-resolve-" + x.id, text: "해결", onclick: function () { act(async function () { UI.ok(await db.from("manual_issues").update({ resolved_at: new Date().toISOString() }).eq("id", x.id).select("id")); }, "해결로 바꿨습니다."); } });
    // 이슈와 그 메모는 기록이다(0015 3판): 줄을 지우지 않고 「치움」 표시만 한다. 치운 것은 「치운 것 보기」를 켜야 보인다.
    var gone = !!x.deleted_at;
    var del = !isOwner ? null : gone
      ? el("button", { type: "button", class: "quiet own", id: "issue-back-" + x.id, text: "되살리기", onclick: function () { act(async function () { UI.ok(await db.from("manual_issues").update({ deleted_at: null }).eq("id", x.id).select("id")); }, "되살렸습니다."); } })
      : UI.confirmButton("치우기", "정말 치우기(기록은 남습니다)", function () {
        act(async function () { UI.ok(await db.from("manual_issues").update({ deleted_at: new Date().toISOString() }).eq("id", x.id).select("id")); }, "치웠습니다. 기록은 남아 있고 「치운 것 보기」에서 보입니다.");
      }, { id: "issue-del-" + x.id, cls: "quiet own" });   // 관리자만 보는 단추
    if (!showGone) notes = notes.filter(function (z) { return !z.deleted_at; });
    return el("section", { class: "issue" + (gone ? " gone" : done ? " done" : " open"), id: "issue-" + x.id, "data-task": x.task_id == null ? "" : String(x.task_id) }, [
      el("div", { class: "ihead" }, [
        el("strong", { class: "itask", text: t ? t.name : (x.task_name || "이름 없음") + " (지운 테스크)" }),
        el("span", { class: "tag " + (done ? "idone" : "need"), text: done ? "해결됨" : "확인필요" }),
        gone ? el("span", { class: "tag igone", text: "치움" }) : null]),
      el("p", { class: "ibody", text: x.body }),
      el("p", { class: "imeta" }, [
        el("span", { class: "iopened", text: "연 때 " + when(x.created_at) + (x.author ? " · " + x.author : "") }),
        done ? el("span", { class: "iresolved", text: "해결 " + when(x.resolved_at) + (x.resolved_by ? " · " + x.resolved_by : "") }) : null,
        gone ? el("span", { class: "igoneat", text: "치운 때 " + when(x.deleted_at) + (x.deleted_by ? " · " + x.deleted_by : "") }) : null]),
      notes.length ? el("ul", { class: "inotes" }, notes.map(function (z) {
        return el("li", { id: "inote-" + z.id, class: z.deleted_at ? "gone" : null }, [
          el("span", { class: "nmeta", text: when(z.created_at) + (z.author ? " · " + z.author : "") + (z.deleted_at ? " · 치움 " + when(z.deleted_at) + (z.deleted_by ? " " + z.deleted_by : "") : "") }),
          el("span", { class: "nbody", text: z.body }),
          !mineOrOwner(z) ? null : z.deleted_at
            ? el("button", { type: "button", class: "quiet nx", id: "inote-back-" + z.id, text: "↺", title: "되살리기", "aria-label": "되살리기", onclick: function () { act(async function () { UI.ok(await db.from("manual_issue_notes").update({ deleted_at: null }).eq("id", z.id).select("id")); }); } })
            : UI.confirmButton("×", "치우기", function () { act(async function () { UI.ok(await db.from("manual_issue_notes").update({ deleted_at: new Date().toISOString() }).eq("id", z.id).select("id")); }); }, { cls: "quiet nx" })]);
      })) : null,
      el("div", { class: "iform" }, [noteIn, el("button", { type: "button", id: "issue-note-add-" + x.id, text: "메모", onclick: function () {
        var v = noteIn.value.trim(); if (!v) { noteIn.focus(); return; }
        act(async function () { UI.ok(await db.from("manual_issue_notes").insert({ issue_id: x.id, body: v }).select("id")); });
      } })]),
      el("div", { class: "row iact" }, [toggle, del])
    ]);
  }
  function viewIssues() {
    if (extra.ready === false) return UI.notReadyPanel("이슈 리스트가");
    if (extra.ready !== true) return el("section", { class: "panel" }, [el("h2", { text: "이슈 리스트" }), el("p", { class: extra.err ? "warn" : "hint", text: extra.err ? "불러오지 못했습니다: " + extra.err : "불러오는 중입니다." })]);
    var live = extra.issues.filter(function (x) { return !x.deleted_at; }), gone = extra.issues.filter(function (x) { return !!x.deleted_at; });
    var open = allOpen();   // 오래된 것부터(읽을 때 그 순서)
    var done = live.filter(function (x) { return !!x.resolved_at; }).sort(function (a, b) { return a.resolved_at < b.resolved_at ? 1 : a.resolved_at > b.resolved_at ? -1 : b.id - a.id; });
    var hide = el("input", { type: "checkbox", id: "issues-hide-done" }); hide.checked = hideDone;
    hide.addEventListener("change", function () { hideDone = hide.checked; render(); });
    var sg = el("input", { type: "checkbox", id: "issues-show-gone" }); sg.checked = showGone;
    sg.addEventListener("change", function () { showGone = sg.checked; render(); });
    var cards = open.concat(hideDone ? [] : done).concat(showGone ? gone : []).map(issueCard);
    var out = el("section", { class: "panel issues" }, [
      el("div", { class: "row ibar" }, [
        el("h2", { id: "issues-count", text: "열린 이슈 " + open.length + "건 · 해결 " + done.length + "건" }),
        el("span", { class: "row icks" }, [el("label", { class: "check needck" }, [hide, el("span", { text: "해결된 것 숨기기" })]),
          el("label", { class: "check needck" }, [sg, el("span", { id: "issues-gone-count", text: "치운 것 보기 " + gone.length })])])]),
      el("p", { class: "hint", text: "테스크 정의에서 「확인필요」를 체크하고 글을 올리면 여기에 보관됩니다. 메모를 달아 가며 해결하고, 끝나면 「해결」을 누릅니다(연 때 · 해결한 때가 남습니다). 이슈와 메모는 지워지지 않습니다 — 「치우기」는 목록에서 감추기만 하고, 테스크를 지워도 이슈는 남습니다." })
    ].concat(cards.length ? cards : [el("p", { class: "none", id: "issues-empty", text: open.length || !done.length ? "이슈가 없습니다." : "열린 이슈가 없습니다. 해결된 것은 숨겨져 있습니다." })]));
    var ft = focusTask; focusTask = null;
    requestAnimationFrame(function () {
      [].forEach.call(out.querySelectorAll("textarea.autogrow"), grow);
      var c = ft == null ? null : out.querySelector('.issue.open[data-task="' + String(ft).replace(/[^0-9a-zA-Z_-]/g, "") + '"]');
      if (c) { c.classList.add("focus"); c.scrollIntoView({ block: "center" }); }
    });
    return out;
  }


  /* ---------- 틀 ---------- */
  function render() {
    view.textContent = "";
    if (!loaded) return;
    view.appendChild(route === "board" ? viewBoard() : route === "products" ? viewProducts() : route === "issues" ? viewIssues() : viewTasks());
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && selected && root.isConnected) { selected = null; render(); } });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && linkOpen != null && root.isConnected) { e.preventDefault(); e.stopImmediatePropagation(); closeLinks(); } }, true);
  document.addEventListener("pointerdown", function (e) { if (linkOpen != null && !(e.target.closest && e.target.closest(".linkrow.open"))) closeLinks(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && editTask && root.isConnected) { e.preventDefault(); closeTaskEdit(); } });
  // 다른 창에 다녀오면 다른 사람이 고친 내용을 받아 온다(저장할 것이 남아 있지 않을 때만)
  // (이슈 글 · 메모를 적는 중이면 다시 그리지 않는다 — 적던 글이 지워진다)
  function typing() { return [].some.call(view.querySelectorAll(".exform textarea, .iform textarea, .matform input"), function (x) { return !!x.value.trim(); }); }
  window.addEventListener("focus", function () { if (loaded && root.isConnected && !dirty && !syncing && !typing()) reload(); });

  // 탭(주문 취합 · 재고 관리와 같은 꼴): 어느 탭인지는 주소(#manual/탭)가 정한다
  var TABS = [["tasks", "테스크 정의"], ["products", "제품별 순서"], ["board", "배치판"], ["issues", "이슈 리스트"]];
  var tabs = null;
  // 탭 줄: 이슈 리스트 탭에는 열린 이슈 수가 붙는다(이슈를 읽거나 바꿀 때마다 다시 짓는다)
  function drawTabs() {
    var n = extra.ready === true ? openCount() : 0;
    var next = UI.tabs("manual", "업무 매뉴얼 화면", TABS.map(function (p) { return p[0] === "issues" ? [p[0], p[1] + (n ? " " + n : ""), "tab-issues"] : p; }), route);
    if (tabs) box.replaceChild(next, tabs); else box.appendChild(next);
    tabs = next;
    // 탭 줄이 좁아 옆으로 밀리는 꼴(휴대폰)에서는 지금 탭이 보이게 맞춘다
    var cur = next.querySelector('[aria-current="page"]');
    if (cur && next.scrollWidth > next.clientWidth) { var cr = cur.getBoundingClientRect(), sr = next.getBoundingClientRect(); if (cr.left < sr.left || cr.right > sr.right) next.scrollLeft += cr.right - sr.right + 12; }
  }
  function go() {
    var h = window.HanetteRoute.tab("manual");
    route = TABS.some(function (p) { return p[0] === h; }) ? h : "tasks"; selected = null;
    drawTabs();
    render();
  }
  window.addEventListener("hashchange", function () { if (window.HanetteRoute.page() === "manual") go(); });
  go(); box.appendChild(root); reload();
  // 적던 것: 아직 서버에 보내지 않은 고침 · 보내는 중. 창 닫기 묻기는 셸이 이 busy 로 한다.
  function unsaved() { return dirty || syncing; }
  return { busy: unsaved, show: function () { if (loaded && !unsaved()) reload(); } };
});
