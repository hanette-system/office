// 하네뜨 백오피스 · 제품 등록
// 목록: 제품마다 분류 · 규격 · 가격 · 소비기한 · 원재료 수 · 제조 과정 연결. 한 줄을 누르면 그 제품을 고친다.
// 제조 과정은 여기서 적지 않는다. 업무 매뉴얼의 「제품별 순서」에 있는 제품을 이어 두면 그 순서를 그대로 보여 준다.
// 가격과 원재료는 「제품 등록」이 열린 사람만 서버에서 읽는다. 화면 글자는 모두 textContent 로 넣는다.
window.HanetteUI.screen("products", "products", function (box, ctx) {
  "use strict";
  var db = ctx.db, opts = ctx;
  var UI = window.HanetteUI, el = UI.el, ok = UI.ok, fail = UI.fail, won = UI.won;
  var data = null, form = null, note = "", bad = false, err = "", missing = false, busy = false, showOff = false;
  var wmode = false, wv = {}, wunit = "g", wzero = false;   // 무게 한꺼번에 넣기(96장)
  function say(text, isBad) { note = text; bad = !!isBad; }
  function num(s) { s = String(s == null ? "" : s).replace(/[,\s원]/g, ""); if (s === "") return null; var v = Number(s); return isFinite(v) && v >= 0 ? v : NaN; }

  var UNITS = [["ml", "ml (밀리리터)"], ["L", "L (리터)"], ["g", "g (그램)"], ["kg", "kg (킬로그램)"]];
  function sizeOf(t) { var m = /^\s*(\d+(?:\.\d+)?)\s*(ml|l|g|kg)\s*$/i.exec(t || ""); if (!m) return null; var u = m[2].toLowerCase(); return { v: m[1], u: u === "l" ? "L" : u }; }
  var hasShort = false;
  // 순서 · 색(SQL 0016): 제품을 보이는 순서(sort_order · 작은 수가 위)와 색면 색(color). 서버에 그 칸이 없으면 이 둘만 숨는다.
  var hasOrder = false;
  var COLORS = UI.PRODUCT_COLORS;
  function bySort(a, b) { return (a.sort_order || 0) - (b.sort_order || 0) || a.id - b.id; }
  var fresh = UI.latest();
  function load() {
    var mine = fresh();
    return Promise.all([
      // 약식 이름 · 박스 단위 칸(short_name · box_qty)은 서버 준비(SQL) 뒤에만 있다
      db.from("products").select("id, name, short_name, box_qty, weight_kg, shelf_days, active, sort_order, color").order("sort_order").order("id").then(ok).then(function (d) { hasShort = true; hasOrder = true; return d; }, function () {
        hasOrder = false;
        return db.from("products").select("id, name, short_name, box_qty, weight_kg, shelf_days, active").order("id").then(function (r) { if (!r.error) { hasShort = true; return r.data; } hasShort = false; return db.from("products").select("id, name, weight_kg, shelf_days, active").order("id").then(ok); });
      }),
      db.from("product_details").select("product_id, category, volume, storage, price, price_wholesale, note, manual_product_id").then(ok),
      db.from("product_ingredients").select("id, product_id, name, amount, origin, sort").order("sort").then(ok),
      db.from("manual_products").select("id, name, sort_order").order("sort_order").then(ok),
      db.from("manual_steps").select("product_id, task_id, sort_order, note, parallel, hours").order("sort_order").then(ok),
      db.from("manual_tasks").select("id, name").then(ok),
      // 0024 뒤: 택배 물품이 제품을 따른다(items.product_id 칸이 있으면). 없으면 안내만 숨는다.
      db.from("items").select("product_id").limit(1).then(ok).then(function () { return true; }, function () { return false; }),
      // 114장: 이은 원가표(관리자만 · 0033 · 0034). 못 읽으면 원가 칸만 숨는다.
      opts.isOwner ? Promise.all([db.from("cost_links").select("product_id, sheet_id").then(ok), db.from("cost_sheets").select("id, name, price, output, lines").then(ok)]).then(null, function () { return null; }) : null
    ]).then(function (r) {
      if (!mine()) return;
      var det = {}, ing = {}, task = {};
      r[1].forEach(function (d) { det[d.product_id] = d; });
      r[2].forEach(function (g) { (ing[g.product_id] = ing[g.product_id] || []).push(g); });
      r[5].forEach(function (t) { task[t.id] = t.name; });
      data = { products: hasOrder ? r[0].slice().sort(bySort) : r[0], det: det, ing: ing, manuals: r[3], steps: r[4], task: task, linked: r[6] === true, cost: null };
      if (r[7]) { var sh = {}; r[7][1].forEach(function (s) { sh[s.id] = UI.costCalc(s); }); data.cost = {}; r[7][0].forEach(function (l) { data.cost[l.product_id] = sh[l.sheet_id]; }); }
      err = ""; missing = false;
    }, function (e) {
      if (!mine()) return;
      if (UI.notReady(e)) missing = true; else err = fail(e);
    });
  }
  function stepsOf(mid) { return data.steps.filter(function (s) { return s.product_id === mid; }); }
  function manualName(mid) { var m = data.manuals.filter(function (x) { return x.id === mid; })[0]; return m ? m.name : ""; }

  // 제품별 원가 탭: 제품 원가 화면을 이 제품 것만 보이게 그대로 붙인다(셈 · 저장이 한 벌)
  var costBox = null, costInst = null, dropCost = false;
  function costDirty() { return !!(costInst && costInst.busy()); }
  function costView() {
    if (!costBox) { costBox = el("div", { class: "cost", id: "pf-cost" }); costInst = UI.screens.cost.mount(costBox, Object.assign({}, ctx, { product: { id: form.id, name: form.name } })); }
    return costBox;
  }
  function closeForm() {
    if (costDirty() && !dropCost) { dropCost = true; say("「제품별 원가」에 저장하지 않은 숫자가 있습니다. 버리려면 「목록으로」를 한 번 더 눌러 주세요.", true); render(); return; }
    form = null; note = ""; render(); load().then(render);
  }
  function open(p) {
    costBox = costInst = null; dropCost = false;
    var d = p ? data.det[p.id] : null, mid = d ? d.manual_product_id : null;
    if (mid == null) { // 이름이 같은 매뉴얼 제품이 있으면 미리 골라 둔다(저장해야 이어진다)
      var same = p && data.manuals.filter(function (m) { return m.name === p.name; })[0];
      if (same && !d) mid = same.id;
    }
    // 용량 · 무게는 숫자와 단위로 넣는다. 서버에는 "500ml" 같은 글자 한 칸(규격)으로 남긴다.
    var sz = sizeOf(d ? d.volume : ""), w = p && Number(p.weight_kg) > 0 ? Number(p.weight_kg) : null;
    if (!sz && !(d && d.volume) && w) sz = { v: String(w), u: "kg" };
    form = {
      id: p ? p.id : null, tab: "attr", hasDetail: !!d, oldKg: p && p.weight_kg != null ? Number(p.weight_kg) : 0, oldVolume: d ? d.volume || "" : "",
      size: sz ? sz.v : "", unit: sz ? sz.u : "ml",
      name: p ? p.name : "", short: p && p.short_name ? p.short_name : "", box: p && p.box_qty != null ? String(p.box_qty) : "", shelf: p && p.shelf_days != null ? String(p.shelf_days) : "", active: p ? p.active !== false : true,
      category: d ? d.category : "", storage: d ? d.storage : "",
      price: d && d.price != null ? String(d.price) : "", whole: d && d.price_wholesale != null ? String(d.price_wholesale) : "",
      note: d ? d.note : "", manual: mid, color: p && p.color ? p.color : "",
      ings: (p && data.ing[p.id] || []).map(function (g) { return { name: g.name, amount: g.amount, origin: g.origin }; })
    };
    note = ""; render();
  }

  function save() {
    var f = form, name = f.name.trim(), size = num(f.size), shelf = num(f.shelf), boxq = hasShort ? num(f.box) : null, price = num(f.price), whole = num(f.whole);
    if (costDirty()) { say("「제품별 원가」 탭에 저장하지 않은 숫자가 있습니다. 그 탭에서 먼저 저장해 주세요.", true); render(); return; }
    if (!name) { say("제품 이름을 넣어 주세요.", true); render(); return; }
    if (isNaN(size) || size === 0) { say("용량 · 무게는 0보다 큰 숫자로 넣어 주세요. 모르면 비워 두셔도 됩니다.", true); render(); return; }
    // 택배 계산용 무게 칸(kg): 단위가 g · kg 일 때만 맞춰 넣고, 그 밖에는 전 값을 그대로 둔다
    var kg = size == null ? f.oldKg : f.unit === "kg" ? size : f.unit === "g" ? Math.round(size / 10) / 100 : f.oldKg;
    var volume = size == null ? (sizeOf(f.oldVolume) ? "" : f.oldVolume) : String(size) + f.unit;
    if (isNaN(shelf) || isNaN(price) || isNaN(whole) || (shelf != null && shelf % 1) || (price != null && price % 1) || (whole != null && whole % 1)) { say("소비기한 일수와 가격은 숫자(소수점 없이)로 넣어 주세요.", true); render(); return; }
    var ings = f.ings.map(function (g) { return { name: g.name.trim(), amount: g.amount.trim(), origin: g.origin.trim() }; }).filter(function (g) { return g.name || g.amount || g.origin; });
    if (ings.some(function (g) { return !g.name; })) { say("원재료 이름이 빈 줄이 있습니다. 이름을 넣거나 그 줄을 지워 주세요.", true); render(); return; }
    if (isNaN(boxq) || (boxq != null && (boxq % 1 || boxq < 1 || boxq > 9999))) { say("1박스에 몇 개인지는 1 이상의 숫자(소수점 없이)로 넣어 주세요. 박스로 세지 않으면 비워 둡니다.", true); render(); return; }
    busy = true; render();
    var base = { name: name, weight_kg: kg, shelf_days: shelf, active: f.active };
    if (hasShort) { base.short_name = f.short.trim(); base.box_qty = boxq; }
    if (hasOrder) {
      base.color = f.color || "";
      // 새 제품은 맨 아래에 선다
      if (!f.id) base.sort_order = data.products.reduce(function (m, p) { return Math.max(m, p.sort_order || 0); }, 0) + 10;
    }
    var det = { category: f.category.trim(), volume: volume, storage: f.storage.trim(), price: price, price_wholesale: whole, note: f.note.trim(), manual_product_id: f.manual };
    var first = f.id ? db.from("products").update(base).eq("id", f.id).then(ok).then(function () { return f.id; })
      : db.from("products").insert(base).select("id").single().then(ok).then(function (r) { return r.id; });
    first.then(function (pid) {
      f.id = pid;
      var q = f.hasDetail ? db.from("product_details").update(det).eq("product_id", pid) : db.from("product_details").insert(Object.assign({ product_id: pid }, det));
      return q.then(ok).then(function () {
        f.hasDetail = true;
        return db.from("product_ingredients").delete().eq("product_id", pid).then(ok);
      }).then(function () {
        if (!ings.length) return null;
        return db.from("product_ingredients").insert(ings.map(function (g, i) { return { product_id: pid, name: g.name, amount: g.amount, origin: g.origin, sort: i + 1 }; })).then(ok);
      });
    }).then(function () { return load(); }).then(function () {
      busy = false; form = null; say("「" + name + "」 을(를) 저장했습니다." + (data && data.linked ? " 택배 취합의 택배 물품도 약식 명칭(없으면 이름) · 무게로 바뀌었습니다." : "")); render();
    }, function (e) {
      busy = false; var m = fail(e);
      say("저장하지 못했습니다: " + (/duplicate|unique/i.test(m) ? "같은 이름의 제품이 이미 있습니다." : /row-level security/i.test(m) ? "이 계정은 제품을 고칠 수 없습니다." : m) + " 적은 내용은 그대로 있으니 고친 뒤 다시 저장해 주세요.", true); render();
    });
  }

  // 순서 옮기기: 보이는 목록에서 바로 위 · 아래 제품과 자리를 바꾼다. 번호는 전체를 10 간격으로 다시 매기고, 번호가 바뀐 제품만 서버에 고친다.
  function move(p, dir, rows) {
    var other = rows[rows.indexOf(p) + dir]; if (other) place(p, other, dir > 0, dir);
  }
  // 끌어 옮기기(96장)와 ▲ ▼ 가 함께 쓴다: p 를 target 바로 앞(after=false) · 뒤(after=true)에 둔다
  function place(p, target, after, dir) {
    if (busy || p === target) return;
    var all = data.products.slice(); all.splice(all.indexOf(p), 1);
    all.splice(all.indexOf(target) + (after ? 1 : 0), 0, p);
    var changed = []; all.forEach(function (x, k) { var n = (k + 1) * 10; if (x.sort_order !== n) changed.push([x, n]); });
    if (!changed.length) return;
    busy = true; say("순서를 저장하는 중입니다."); render();
    Promise.all(changed.map(function (c) { return db.from("products").update({ sort_order: c[1] }).eq("id", c[0].id).then(ok); })).then(function () {
      changed.forEach(function (c) { c[0].sort_order = c[1]; }); data.products = all;
      busy = false; say("「" + p.name + "」 의 순서를 옮겼습니다. 재고 세기와 날짜별 보기도 이 순서로 섭니다."); moved = dir ? p.id + (dir < 0 ? "-up" : "-down") : null; render();
    }, function (e) {
      var m = fail(e); busy = false;
      say("순서를 옮기지 못했습니다: " + (/row-level security/i.test(m) ? "이 계정은 제품을 고칠 수 없습니다." : m), true);
      load().then(render);
    });
  }
  var moved = null;
  function colorField() {
    var box = el("div", { class: "pcolors", role: "radiogroup", "aria-label": "색면 색", id: "pf-color" });
    function draw() {
      box.replaceChildren.apply(box, [["", "없음"]].concat(COLORS).map(function (c) {
        var on = (form.color || "") === c[0];
        return el("button", { type: "button", class: "pcolor" + (on ? " on" : "") + (c[0] ? "" : " none"), role: "radio", "aria-checked": on ? "true" : "false", id: "pf-color-" + (c[0] ? c[0].slice(1) : "none"),
          title: c[1], "aria-label": c[1], style: UI.face(c[0]), text: c[0] ? "" : "없음", onclick: function () { form.color = c[0]; draw(); } });
      }));
    }
    draw();
    return UI.field("색면 색 (재고 표에서 이 제품 칸의 바탕)", box, "wide", "pf-color");
  }
  function sizeField() {
    var input = el("input", { id: "pf-size", type: "text", inputmode: "decimal", placeholder: "예: 500 (비워도 됨)" }); input.value = form.size;
    input.addEventListener("input", function () { form.size = input.value; });
    var sel = el("select", { id: "pf-unit", "aria-label": "단위" }, UNITS.map(function (u) { return el("option", { value: u[0], text: u[1] }); })); sel.value = form.unit;
    sel.addEventListener("change", function () { form.unit = sel.value; });
    var old = form.oldVolume && !sizeOf(form.oldVolume) ? el("span", { class: "hint", text: "전에 적은 규격: " + form.oldVolume }) : null;
    // 0024 뒤: 제품 이름 · 택배 무게가 주문 취합의 택배 물품(품목명 · 박스 계산)에 그대로 쓰인다
    var ship = data && data.linked ? el("span", { class: "hint", id: "pf-ship", text: "택배 무게 " + (form.oldKg > 0 ? form.oldKg.toFixed(2) + " kg" : "없음(택배 취합이 멈춰 세웁니다)") + " · g · kg 로 넣으면 바뀝니다. 약식 명칭(비었으면 제품 이름)이 택배 품목명으로, 이 무게가 박스 계산에 그대로 쓰입니다." }) : null;
    return UI.field("용량 · 무게 (숫자와 단위)", [el("div", { class: "sizerow" }, [input, sel]), old, ship], "", "pf-size");
  }
  function field(id, label, key, o) {
    o = o || {};
    var input = el(o.area ? "textarea" : "input", { id: id, type: o.area ? null : "text", inputmode: o.mode || null, placeholder: o.ph || null, rows: o.area ? 3 : null });
    input.value = form[key];
    input.addEventListener("input", function () { form[key] = input.value; });
    return UI.field(label, input, o.wide ? "wide" : "");
  }
  function ingsView() {
    var tb = el("tbody");
    form.ings.forEach(function (g, i) {
      function cell(k, ph, cls) {
        var inp = el("input", { type: "text", id: "ing-" + k + "-" + i, placeholder: ph, "aria-label": "원재료 " + (i + 1) + " " + ph }); inp.value = g[k];
        inp.addEventListener("input", function () { g[k] = inp.value; });
        return el("td", { class: cls || "" }, [inp]);
      }
      tb.appendChild(el("tr", {}, [el("td", { class: "hint", text: String(i + 1) }), cell("name", "원재료 이름", "grow"), cell("amount", "들어가는 양"), cell("origin", "원산지 · 비고"),
        el("td", {}, [el("button", { type: "button", class: "quiet", id: "ing-del-" + i, "aria-label": "원재료 " + (i + 1) + " 지우기", text: "지우기", onclick: function () { form.ings.splice(i, 1); render(); } })])]));
    });
    return el("div", { class: "inner" }, [el("h2", { text: "원재료" }),
      form.ings.length ? el("div", { class: "tablewrap" }, [el("table", { class: "ings" }, [tb])]) : el("p", { class: "hint", text: "아직 적은 원재료가 없습니다." }),
      el("div", { class: "row" }, [el("button", { type: "button", id: "ing-add", text: "원재료 줄 더하기", onclick: function () { form.ings.push({ name: "", amount: "", origin: "" }); render(); var n = document.getElementById("ing-name-" + (form.ings.length - 1)); if (n) n.focus(); } })])]);
  }
  function processView() {
    var sel = el("select", { id: "pf-manual", "aria-label": "이어 둘 매뉴얼 제품" }, [el("option", { value: "", text: "이어 두지 않음" })]);
    data.manuals.forEach(function (m) { var o = el("option", { value: String(m.id), text: m.name }); if (form.manual === m.id) o.selected = true; sel.appendChild(o); });
    sel.addEventListener("change", function () { form.manual = sel.value ? Number(sel.value) : null; render(); });
    var steps = form.manual ? stepsOf(form.manual) : [], list = null;
    if (form.manual && steps.length) {
      list = el("ol", { class: "steps", id: "pf-steps" }, steps.map(function (s) {
        var extra = [s.parallel ? "앞 단계와 같이" : "", Number(s.hours) ? Number(s.hours) + "시간" : "", s.note || ""].filter(Boolean).join(" · ");
        return el("li", {}, [el("span", { text: data.task[s.task_id] || "(지워진 테스크)" }), extra ? el("span", { class: "hint", text: "  " + extra }) : null]);
      }));
    }
    return el("div", { class: "inner" }, [el("h2", { text: "제조 과정" }),
      el("p", { class: "hint", text: "제조 과정은 업무 매뉴얼의 「제품별 순서」에 적습니다. 여기서는 어느 것과 같은 제품인지 이어 두기만 하면, 매뉴얼에서 고친 순서가 그대로 보입니다." }),
      el("div", { class: "row" }, [sel, el("a", { class: "button", id: "pf-to-manual", href: window.HanetteRoute.href("manual", "products"), text: "매뉴얼에서 순서 고치기" })]),
      !data.manuals.length ? el("p", { class: "hint", text: "매뉴얼에 아직 제품이 없습니다. 매뉴얼의 「제품별 순서」에서 제품을 먼저 만들어 주세요." })
        : form.manual && !steps.length ? el("p", { class: "hint", text: "「" + manualName(form.manual) + "」 에는 아직 적어 둔 순서가 없습니다." }) : list]);
  }
  function formView() {
    var act = el("input", { type: "checkbox", id: "pf-active" }); act.checked = form.active;
    act.addEventListener("change", function () { form.active = act.checked; });
    return el("section", { class: "panel" }, [
      el("div", { class: "row between" }, [el("h2", { text: form.id ? "제품 고치기 · " + form.name : "새 제품" }), el("button", { type: "button", id: "pf-close", text: "목록으로", onclick: closeForm })]),
      UI.note("prod-note", note, bad),
      form.id && opts.isOwner ? el("div", { class: "seg", role: "tablist", "aria-label": "제품 고치기" }, [["attr", "제품 속성"], ["cost", "제품별 원가"]].map(function (t) {
        return el("button", { type: "button", role: "tab", id: "pf-tab-" + t[0], "aria-selected": form.tab === t[0] ? "true" : "false", class: form.tab === t[0] ? "on" : "", text: t[1], onclick: function () { form.tab = t[0]; note = ""; render(); } });
      })) : null].concat(form.tab === "cost" ? [costView()] : [
      el("div", { class: "inner" }, [el("h2", { text: "기본" }), el("div", { class: "pform" }, [
        field("pf-name", "제품 이름 (정식 명칭)", "name"), hasShort ? field("pf-short", "약식 명칭 (짧은 이름)", "short", { ph: "표에서 고를 때 보입니다" }) : null, field("pf-cat", "분류", "category", { ph: "예: 우유 · 요거트 · 치즈" }), sizeField(), field("pf-shelf", "소비기한 (만든 날부터 며칠)", "shelf", { mode: "numeric" }), hasShort ? field("pf-box", "1박스에 몇 개 (박스 단위)", "box", { mode: "numeric", ph: "예: 2 · 박스로 세지 않으면 비움" }) : null, field("pf-storage", "보관 방법", "storage", { ph: "예: 냉장 0~10℃" }), hasOrder ? colorField() : null]),
        el("label", { class: "check" }, [act, el("span", { text: "지금 만드는 제품 (끄면 재고 세기의 제품 고르기에서 빠집니다)" })])]),
      el("div", { class: "inner" }, [el("h2", { text: "가격" }), el("div", { class: "pform" }, [
        field("pf-price", "판매가 (원)", "price", { mode: "numeric" }), field("pf-whole", "납품가 (원)", "whole", { mode: "numeric" })])]),
      ingsView(), opts.canPage && !opts.canPage("manual") ? null : processView(),   // 103장: 매뉴얼이 숨은 사람(v2)에게는 제조 과정 칸을 숨긴다
      el("div", { class: "inner" }, [el("h2", { text: "메모" }), field("pf-note", "그 밖에 적어 둘 것", "note", { area: true, wide: true })]),
      el("div", { class: "row savebar" }, [el("button", { type: "button", class: "primary big", id: "pf-save", disabled: busy, text: busy ? "저장하는 중…" : "저장", onclick: save }),
        el("span", { class: "hint", text: "「저장」을 눌러야 서버에 남습니다." })])]));
  }
  // 끌어 옮기기: 손잡이를 누른 채 위아래로 끌어 놓는다(마우스 · 터치 · 펜 모두 pointer 로)
  function grip(p, rows) {
    var g = el("span", { class: "grip" + (busy ? " off" : ""), id: "prod-grip-" + p.id, title: "끌어서 순서 옮기기", "aria-hidden": "true", text: "⠿",
      onclick: function (e) { e.stopPropagation(); } });
    var drag = null;
    function clear() { if (drag && drag.at) drag.at.classList.remove("drop-before", "drop-after"); }
    g.addEventListener("pointerdown", function (e) {
      if (busy || e.button > 0) return; e.preventDefault(); e.stopPropagation();
      var tr = g.closest("tr"); drag = { tr: tr, at: null, after: false };
      tr.classList.add("dragging"); try { g.setPointerCapture(e.pointerId); } catch (x) { /* 없으면 그대로 */ }
    });
    g.addEventListener("pointermove", function (e) {
      if (!drag) return; e.preventDefault();
      var trs = [].slice.call(drag.tr.parentNode.children), hit = null, after = false;
      trs.forEach(function (t) { var b = t.getBoundingClientRect(); if (e.clientY >= b.top && e.clientY < b.bottom) { hit = t; after = e.clientY > b.top + b.height / 2; } });
      if (!hit) { var f = trs[0].getBoundingClientRect(), l = trs[trs.length - 1].getBoundingClientRect(); if (e.clientY < f.top) hit = trs[0]; else if (e.clientY >= l.bottom) { hit = trs[trs.length - 1]; after = true; } }
      clear(); drag.at = hit && hit !== drag.tr ? hit : null; drag.after = after;
      if (drag.at) drag.at.classList.add(after ? "drop-after" : "drop-before");
    });
    function end(e, go) {
      if (!drag) return; clear(); drag.tr.classList.remove("dragging");
      var at = drag.at, after = drag.after; drag = null;
      if (!go || !at) return;
      var target = rows[[].indexOf.call(at.parentNode.children, at)];
      if (target) place(p, target, after, 0);
    }
    g.addEventListener("pointerup", function (e) { end(e, true); });
    g.addEventListener("pointercancel", function (e) { end(e, false); });
    return g;
  }

  // 무게 한꺼번에 넣기: 제품마다 새 무게만 적고 한 번에 저장한다. 빈 칸 = 그대로. 「150」 은 고른 단위, 「150g」 · 「0.15kg」 처럼 단위를 붙여도 된다.
  function wparse(t) {
    t = String(t || "").replace(/[,\s]/g, ""); if (!t) return null;
    var m = /^(\d+(?:\.\d+)?)(g|kg)?$/i.exec(t); if (!m) return NaN;
    var v = Number(m[1]), kg = (m[2] || wunit).toLowerCase() === "g" ? v / 1000 : v;
    kg = Math.round(kg * 100) / 100; return kg > 0 && kg < 10000 ? kg : NaN;
  }
  function kgText(v) { v = Number(v); return v > 0 ? (v < 1 ? Math.round(v * 1000) + " g" : v + " kg") : "없음"; }
  function wchanged() { return data.products.filter(function (p) { var k = wparse(wv[p.id]); return k != null && !(k !== k) && k !== Number(p.weight_kg); }); }
  function wsave() {
    if (busy) return;
    var badRows = data.products.filter(function (p) { var k = wparse(wv[p.id]); return k !== k; });
    if (badRows.length) { say("무게를 읽지 못한 칸이 " + badRows.length + "개 있습니다(" + badRows.map(function (p) { return p.name; }).join(", ") + "). 150 · 150g · 0.15kg 처럼 0.01kg(10g) 이상으로 넣어 주세요.", true); render(); return; }
    var ch = wchanged(); if (!ch.length) { say("바뀐 무게가 없습니다.", true); render(); return; }
    busy = true; say("무게 " + ch.length + "가지를 저장하는 중입니다."); render();
    Promise.all(ch.map(function (p) { return db.from("products").update({ weight_kg: wparse(wv[p.id]) }).eq("id", p.id).then(ok); })).then(function () {
      busy = false; wv = {}; return load();
    }).then(function () {
      say("무게 " + ch.length + "가지를 저장했습니다." + (data.linked ? " 택배 취합의 택배 물품 무게도 따라 바뀌었습니다." : "")); render();
    }, function (e) {
      var m = fail(e); busy = false;
      say("무게를 저장하지 못했습니다: " + (/row-level security/i.test(m) ? "이 계정은 제품을 고칠 수 없습니다." : m) + " 넣은 값은 칸에 그대로 있습니다.", true);
      load().then(render);
    });
  }
  // 목록으로: 저장 안 한 무게가 있으면 한 번 더 눌러야 나간다(3초)
  function closeBtn() {
    var armed = false, t = null, b = el("button", { type: "button", id: "pw-close", text: "목록으로" });
    b.addEventListener("click", function () {
      if (wchanged().length && !armed) { armed = true; b.textContent = "저장 안 한 무게 버리고 나가기"; b.classList.add("armed"); t = setTimeout(function () { armed = false; b.textContent = "목록으로"; b.classList.remove("armed"); }, 3000); return; }
      clearTimeout(t); wmode = false; wv = {}; note = ""; render();
    });
    return b;
  }
  function weightView() {
    var rows = data.products.filter(function (p) { return (showOff || p.active !== false) && (!wzero || !(Number(p.weight_kg) > 0)); });
    var zero = data.products.filter(function (p) { return (showOff || p.active !== false) && !(Number(p.weight_kg) > 0); }).length;
    var unit = el("select", { id: "pw-unit", "aria-label": "숫자만 넣었을 때 단위" }, [["g", "g (그램)"], ["kg", "kg (킬로그램)"]].map(function (u) { return el("option", { value: u[0], text: u[1] }); }));
    unit.value = wunit; unit.addEventListener("change", function () { wunit = unit.value; render(); });
    var zc = el("input", { type: "checkbox", id: "pw-zero" }); zc.checked = wzero; zc.addEventListener("change", function () { wzero = zc.checked; render(); });
    var cnt = el("span", { class: "hint", id: "pw-count" });
    function recount() { var n = wchanged().length; cnt.textContent = n ? "바뀐 무게 " + n + "가지" : "아직 바뀐 무게가 없습니다"; }
    var tb = el("tbody");
    rows.forEach(function (p, i) {
      var d = data.det[p.id] || {}, sz = sizeOf(d.volume);
      var inp = el("input", { type: "text", inputmode: "decimal", id: "pw-" + p.id, class: "pw-in", "aria-label": p.name + " 새 무게", placeholder: Number(p.weight_kg) > 0 ? "" : "무게 넣기", value: wv[p.id] || "", autocomplete: "off" });
      var out = el("span", { class: "hint pw-out", id: "pw-out-" + p.id });
      function show() { var k = wparse(inp.value); out.textContent = k == null ? "" : k !== k ? "읽지 못함" : "= " + kgText(k); out.className = "pw-out " + (k !== k ? "warn" : "hint"); }
      inp.addEventListener("input", function () { wv[p.id] = inp.value; show(); recount(); });
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowUp") { var n = document.getElementById("pw-" + (rows[i + (e.key === "ArrowUp" ? -1 : 1)] || {}).id); if (n) { e.preventDefault(); n.focus(); n.select(); } } });
      show();
      tb.appendChild(el("tr", { class: p.active === false ? "off" : "", id: "pw-row-" + p.id }, [
        el("td", { text: p.name + (p.active === false ? " (안 만듦)" : "") }), hasShort ? el("td", { class: "sname", text: p.short_name || "" }) : null,
        el("td", { text: d.volume || "" }), el("td", { class: "num" + (Number(p.weight_kg) > 0 ? "" : " warn"), id: "pw-now-" + p.id, text: kgText(p.weight_kg) }),
        el("td", {}, [el("div", { class: "row pw-cell" }, [inp, out])])].filter(Boolean)));
      if (sz && (sz.u === "g" || sz.u === "kg")) inp.title = "규격 " + d.volume + " — 제품을 열어 저장하면 규격 무게로 다시 맞춰집니다";
    });
    recount();
    return el("section", { class: "panel" }, [
      el("div", { class: "row between" }, [el("h2", { text: "무게 한꺼번에 넣기" }), closeBtn()]),
      UI.note("prod-note", note, bad),
      el("p", { class: "hint", text: "새 무게만 적고 맨 아래 「저장」을 누르세요. 빈 칸은 그대로 둡니다. Enter · ↓ 로 다음 칸으로 갑니다. 이 무게가 택배 박스 계산에 그대로 쓰입니다." }),
      el("div", { class: "row" }, [el("label", { class: "row pw-unit" }, [el("span", { text: "숫자만 넣으면" }), unit]),
        zero ? el("label", { class: "check" }, [zc, el("span", { text: "무게 없는 제품만 보기 (" + zero + ")" })]) : null]),
      rows.length ? el("div", { class: "tablewrap" }, [el("table", { class: "list nocard pwlist", id: "pw-list" }, [
        el("thead", {}, [el("tr", {}, [["제품"], hasShort ? ["약식 명칭"] : null, ["규격"], ["지금 무게", 1], ["새 무게"]].filter(Boolean).map(function (h) { return el("th", { class: h[1] ? "num" : "", text: h[0] }); }))]), tb])])
        : el("p", { class: "hint", text: "보일 제품이 없습니다." }),
      el("div", { class: "row savebar" }, [el("button", { type: "button", class: "primary big", id: "pw-save", disabled: busy, text: busy ? "저장하는 중…" : "저장", onclick: wsave }), cnt])]);
  }

  function listView() {
    var rows = data.products.filter(function (p) { return showOff || p.active !== false; }), off = data.products.length - data.products.filter(function (p) { return p.active !== false; }).length;
    var tb = el("tbody");
    rows.forEach(function (p) {
      var d = data.det[p.id] || {}, n = (data.ing[p.id] || []).length;
      var k = rows.indexOf(p);
      function mv(dir, label, arrow) {
        return el("button", { type: "button", class: "quiet mv", id: "prod-" + (dir < 0 ? "up" : "down") + "-" + p.id, disabled: busy || !rows[k + dir], title: label, "aria-label": p.name + " " + label, text: arrow,
          onclick: function (e) { e.stopPropagation(); move(p, dir, rows); }, onkeydown: function (e) { e.stopPropagation(); } });
      }
      var tr = el("tr", { class: "pick" + (p.active === false ? " off" : ""), id: "prod-row-" + p.id, tabindex: "0", onclick: function () { open(p); }, onkeydown: function (e) { if (e.key === "Enter") open(p); } }, [
        hasOrder ? el("td", { class: "pmove" }, [grip(p, rows), mv(-1, "위로", "▲"), mv(1, "아래로", "▼")]) : null,
        el("td", { class: "pname" + (hasOrder && p.color ? " pface" : ""), style: hasOrder ? UI.face(p.color) : null }, [el("span", { text: p.name + (p.active === false ? " (안 만듦)" : "") })]), hasShort ? el("td", { class: "sname", text: p.short_name || "" }) : null, el("td", { text: d.category || "" }), el("td", { text: d.volume || "" }),
        el("td", { class: "num", text: won(d.price) }), el("td", { class: "num", text: won(d.price_wholesale) }),
        data.cost ? el("td", { class: "num" + (data.cost[p.id] ? "" : " bad"), id: "prod-cost-" + p.id, text: data.cost[p.id] ? won(Math.round(data.cost[p.id].unit)) + (data.cost[p.id].margin == null ? "" : " · " + data.cost[p.id].margin.toFixed(1) + "%") : "원가 없음" }) : null,
        el("td", { class: "num", text: p.shelf_days != null ? p.shelf_days + "일" : "" }), hasShort ? el("td", { class: "num", text: p.box_qty ? p.box_qty + "개" : "" }) : null,
        el("td", { class: "num", text: n ? n + "가지" : "" }), el("td", { text: d.manual_product_id ? manualName(d.manual_product_id) || "이어짐" : "" })]);
      tb.appendChild(tr);
    });
    var chk = el("input", { type: "checkbox", id: "prod-off" }); chk.checked = showOff;
    chk.addEventListener("change", function () { showOff = chk.checked; render(); });
    return el("section", { class: "panel" }, [
      el("div", { class: "row between" }, [el("h2", { id: "prod-count", text: "제품 " + rows.length + "가지" }),
        el("div", { class: "row" }, [off ? el("label", { class: "check" }, [chk, el("span", { text: "안 만드는 제품도 보기 (" + off + ")" })]) : null,
          rows.length ? el("button", { type: "button", id: "prod-wmode", text: "무게 한꺼번에 넣기", onclick: function () { wmode = true; wv = {}; note = ""; render(); } }) : null,
          el("button", { type: "button", class: "primary", id: "prod-new", text: "새 제품", onclick: function () { open(null); } })])]),
      UI.note("prod-note", note, bad),
      el("p", { class: "hint", text: "제품 한 줄을 누르면 속성, 가격, 원재료를 고치고 제조 과정을 볼 수 있습니다." + (hasOrder ? " 「순서」의 ⠿ 를 끌거나 ▲ ▼ 로 줄을 옮기면 재고 세기와 날짜별 보기도 그 순서로 섭니다." : "") }),
      rows.length ? el("div", { class: "tablewrap" }, [el("table", { class: "plist list nocard", id: "prod-list" }, [
        el("thead", {}, [el("tr", {}, [hasOrder ? ["순서"] : null, ["제품"], hasShort ? ["약식 명칭"] : null, ["분류"], ["규격"], ["판매가", 1], ["납품가", 1], data.cost ? ["개당 원가 · 마진율", 1] : null, ["소비기한", 1], hasShort ? ["1박스", 1] : null, ["원재료", 1], ["제조 과정"]].filter(Boolean).map(function (h) { return el("th", { class: h[1] ? "num" : "", text: h[0] }); }))]), tb])])
        : el("p", { class: "hint", text: "아직 제품이 없습니다. 「새 제품」으로 넣어 주세요." }),
      el("p", { class: "hint", text: "여기의 제품은 재고 세기와 발송 준비표가 쓰는 제품 목록입니다. 택배 취합의 판매 단위(묶음)와 사이트별 상품명 연결은 따로 관리됩니다." })]);
  }
  function render() {
    var keep = document.activeElement && document.activeElement.id;
    box.textContent = "";
    if (missing) { box.appendChild(UI.notReadyPanel("제품 등록이")); return; }
    if (!data) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: err ? "warn" : "hint", role: "status", text: err ? "불러오지 못했습니다: " + err : "불러오는 중입니다." })])); return; }
    box.appendChild(form ? formView() : wmode ? weightView() : listView());
    var f = (moved && document.getElementById("prod-" + (/-up$/.test(moved) ? "up-" : "down-") + moved.replace(/-(up|down)$/, ""))) || (keep && document.getElementById(keep)); moved = null;
    if (f && f.disabled) f = f.parentNode.querySelector("button:not([disabled])");
    if (f) f.focus();
  }
  render();
  load().then(render);
  // 적던 것: 열어 둔 제품 폼
  function dirty() { return busy || !!form || (wmode && wchanged().length > 0); }
  return { busy: dirty, show: function () { if (!dirty()) load().then(render); } };
});
