// 하네뜨 백오피스 · 제품 등록
// 목록: 제품마다 분류 · 규격 · 가격 · 소비기한 · 원재료 수 · 제조 과정 연결. 한 줄을 누르면 그 제품을 고친다.
// 제조 과정은 여기서 적지 않는다. 업무 매뉴얼의 「제품별 순서」에 있는 제품을 이어 두면 그 순서를 그대로 보여 준다.
// 가격과 원재료는 「제품 등록」이 열린 사람만 서버에서 읽는다. 화면 글자는 모두 textContent 로 넣는다.
window.HanetteProducts = function (box, db) {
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
  var data = null, form = null, note = "", bad = false, err = "", missing = false, busy = false, showOff = false;
  function ok(r) { if (r.error) throw r.error; return r.data; }
  function fail(e) { return e && e.message ? e.message : String(e); }
  function say(text, isBad) { note = text; bad = !!isBad; }
  function won(v) { return v == null || v === "" ? "" : Number(v).toLocaleString("ko-KR") + "원"; }
  function num(s) { s = String(s == null ? "" : s).replace(/[,\s원]/g, ""); if (s === "") return null; var v = Number(s); return isFinite(v) && v >= 0 ? v : NaN; }

  var UNITS = [["ml", "ml (밀리리터)"], ["L", "L (리터)"], ["g", "g (그램)"], ["kg", "kg (킬로그램)"]];
  function sizeOf(t) { var m = /^\s*(\d+(?:\.\d+)?)\s*(ml|l|g|kg)\s*$/i.exec(t || ""); if (!m) return null; var u = m[2].toLowerCase(); return { v: m[1], u: u === "l" ? "L" : u }; }
  var hasShort = false;
  function load() {
    return Promise.all([
      // 약식 이름 · 박스 단위 칸(short_name · box_qty)은 서버 준비(SQL) 뒤에만 있다
      db.from("products").select("id, name, short_name, box_qty, weight_kg, shelf_days, active").order("id").then(function (r) { if (!r.error) { hasShort = true; return r.data; } hasShort = false; return db.from("products").select("id, name, weight_kg, shelf_days, active").order("id").then(ok); }),
      db.from("product_details").select("product_id, category, volume, storage, price, price_wholesale, note, manual_product_id").then(ok),
      db.from("product_ingredients").select("id, product_id, name, amount, origin, sort").order("sort").then(ok),
      db.from("manual_products").select("id, name, sort_order").order("sort_order").then(ok),
      db.from("manual_steps").select("product_id, task_id, sort_order, note, parallel, hours").order("sort_order").then(ok),
      db.from("manual_tasks").select("id, name").then(ok)
    ]).then(function (r) {
      var det = {}, ing = {}, task = {};
      r[1].forEach(function (d) { det[d.product_id] = d; });
      r[2].forEach(function (g) { (ing[g.product_id] = ing[g.product_id] || []).push(g); });
      r[5].forEach(function (t) { task[t.id] = t.name; });
      data = { products: r[0], det: det, ing: ing, manuals: r[3], steps: r[4], task: task };
      err = ""; missing = false;
    }, function (e) {
      var m = fail(e);
      if (/Could not find|does not exist|schema cache/i.test(m)) missing = true; else err = m;
    });
  }
  function stepsOf(mid) { return data.steps.filter(function (s) { return s.product_id === mid; }); }
  function manualName(mid) { var m = data.manuals.filter(function (x) { return x.id === mid; })[0]; return m ? m.name : ""; }

  function open(p) {
    var d = p ? data.det[p.id] : null, mid = d ? d.manual_product_id : null;
    if (mid == null) { // 이름이 같은 매뉴얼 제품이 있으면 미리 골라 둔다(저장해야 이어진다)
      var same = p && data.manuals.filter(function (m) { return m.name === p.name; })[0];
      if (same && !d) mid = same.id;
    }
    // 용량 · 무게는 숫자와 단위로 넣는다. 서버에는 "500ml" 같은 글자 한 칸(규격)으로 남긴다.
    var sz = sizeOf(d ? d.volume : ""), w = p && Number(p.weight_kg) > 0 ? Number(p.weight_kg) : null;
    if (!sz && !(d && d.volume) && w) sz = { v: String(w), u: "kg" };
    form = {
      id: p ? p.id : null, hasDetail: !!d, oldKg: p && p.weight_kg != null ? Number(p.weight_kg) : 0, oldVolume: d ? d.volume || "" : "",
      size: sz ? sz.v : "", unit: sz ? sz.u : "ml",
      name: p ? p.name : "", short: p && p.short_name ? p.short_name : "", box: p && p.box_qty != null ? String(p.box_qty) : "", shelf: p && p.shelf_days != null ? String(p.shelf_days) : "", active: p ? p.active !== false : true,
      category: d ? d.category : "", storage: d ? d.storage : "",
      price: d && d.price != null ? String(d.price) : "", whole: d && d.price_wholesale != null ? String(d.price_wholesale) : "",
      note: d ? d.note : "", manual: mid,
      ings: (p && data.ing[p.id] || []).map(function (g) { return { name: g.name, amount: g.amount, origin: g.origin }; })
    };
    note = ""; render();
  }

  function save() {
    var f = form, name = f.name.trim(), size = num(f.size), shelf = num(f.shelf), boxq = hasShort ? num(f.box) : null, price = num(f.price), whole = num(f.whole);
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
      busy = false; form = null; say("「" + name + "」 을(를) 저장했습니다."); render();
    }, function (e) {
      busy = false; var m = fail(e);
      say("저장하지 못했습니다: " + (/duplicate|unique/i.test(m) ? "같은 이름의 제품이 이미 있습니다." : /row-level security/i.test(m) ? "이 계정은 제품을 고칠 수 없습니다." : m) + " 적은 내용은 그대로 있으니 고친 뒤 다시 저장해 주세요.", true); render();
    });
  }

  function sizeField() {
    var input = el("input", { id: "pf-size", type: "text", inputmode: "decimal", placeholder: "예: 500 (비워도 됨)" }); input.value = form.size;
    input.addEventListener("input", function () { form.size = input.value; });
    var sel = el("select", { id: "pf-unit", "aria-label": "단위" }, UNITS.map(function (u) { return el("option", { value: u[0], text: u[1] }); })); sel.value = form.unit;
    sel.addEventListener("change", function () { form.unit = sel.value; });
    var old = form.oldVolume && !sizeOf(form.oldVolume) ? el("span", { class: "hint", text: "전에 적은 규격: " + form.oldVolume }) : null;
    return el("div", { class: "field" }, [el("label", { for: "pf-size", text: "용량 · 무게 (숫자와 단위)" }), el("div", { class: "sizerow" }, [input, sel]), old]);
  }
  function field(id, label, key, o) {
    o = o || {};
    var input = el(o.area ? "textarea" : "input", { id: id, type: o.area ? null : "text", inputmode: o.mode || null, placeholder: o.ph || null, rows: o.area ? 3 : null });
    input.value = form[key];
    input.addEventListener("input", function () { form[key] = input.value; });
    return el("div", { class: "field" + (o.wide ? " wide" : "") }, [el("label", { for: id, text: label }), input]);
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
      el("div", { class: "row between" }, [el("h2", { text: form.id ? "제품 고치기" : "새 제품" }), el("button", { type: "button", id: "pf-close", text: "목록으로", onclick: function () { form = null; note = ""; render(); } })]),
      note ? el("p", { class: bad ? "warn" : "notice", role: "status", id: "prod-note", text: note }) : null,
      el("div", { class: "inner" }, [el("h2", { text: "기본" }), el("div", { class: "pform" }, [
        field("pf-name", "제품 이름 (정식 명칭)", "name"), hasShort ? field("pf-short", "약식 명칭 (짧은 이름)", "short", { ph: "표에서 고를 때 보입니다" }) : null, field("pf-cat", "분류", "category", { ph: "예: 우유 · 요거트 · 치즈" }), sizeField(), field("pf-shelf", "소비기한 (만든 날부터 며칠)", "shelf", { mode: "numeric" }), hasShort ? field("pf-box", "1박스에 몇 개 (박스 단위)", "box", { mode: "numeric", ph: "예: 2 · 박스로 세지 않으면 비움" }) : null, field("pf-storage", "보관 방법", "storage", { ph: "예: 냉장 0~10℃" })]),
        el("label", { class: "check" }, [act, el("span", { text: "지금 만드는 제품 (끄면 재고 세기의 제품 고르기에서 빠집니다)" })])]),
      el("div", { class: "inner" }, [el("h2", { text: "가격" }), el("div", { class: "pform" }, [
        field("pf-price", "판매가 (원)", "price", { mode: "numeric" }), field("pf-whole", "납품가 (원)", "whole", { mode: "numeric" })])]),
      ingsView(), processView(),
      el("div", { class: "inner" }, [el("h2", { text: "메모" }), field("pf-note", "그 밖에 적어 둘 것", "note", { area: true, wide: true })]),
      el("div", { class: "row" }, [el("button", { type: "button", class: "primary big", id: "pf-save", disabled: busy, text: busy ? "저장하는 중…" : "저장", onclick: save }),
        el("span", { class: "hint", text: "「저장」을 눌러야 서버에 남습니다." })])]);
  }
  function listView() {
    var rows = data.products.filter(function (p) { return showOff || p.active !== false; }), off = data.products.length - data.products.filter(function (p) { return p.active !== false; }).length;
    var tb = el("tbody");
    rows.forEach(function (p) {
      var d = data.det[p.id] || {}, n = (data.ing[p.id] || []).length;
      var tr = el("tr", { class: "pick" + (p.active === false ? " off" : ""), id: "prod-row-" + p.id, tabindex: "0", onclick: function () { open(p); }, onkeydown: function (e) { if (e.key === "Enter") open(p); } }, [
        el("td", { class: "pname" }, [el("span", { text: p.name + (p.active === false ? " (안 만듦)" : "") }), p.short_name ? el("span", { class: "hint", text: "  " + p.short_name }) : null]), el("td", { text: d.category || "" }), el("td", { text: d.volume || "" }),
        el("td", { class: "num", text: won(d.price) }), el("td", { class: "num", text: won(d.price_wholesale) }),
        el("td", { class: "num", text: p.shelf_days != null ? p.shelf_days + "일" : "" }), hasShort ? el("td", { class: "num", text: p.box_qty ? p.box_qty + "개" : "" }) : null,
        el("td", { class: "num", text: n ? n + "가지" : "" }), el("td", { text: d.manual_product_id ? manualName(d.manual_product_id) || "이어짐" : "" })]);
      tb.appendChild(tr);
    });
    var chk = el("input", { type: "checkbox", id: "prod-off" }); chk.checked = showOff;
    chk.addEventListener("change", function () { showOff = chk.checked; render(); });
    return el("section", { class: "panel" }, [
      el("div", { class: "row between" }, [el("h2", { id: "prod-count", text: "제품 " + rows.length + "가지" }),
        el("div", { class: "row" }, [off ? el("label", { class: "check" }, [chk, el("span", { text: "안 만드는 제품도 보기 (" + off + ")" })]) : null,
          el("button", { type: "button", class: "primary", id: "prod-new", text: "새 제품", onclick: function () { open(null); } })])]),
      note ? el("p", { class: bad ? "warn" : "notice", role: "status", id: "prod-note", text: note }) : null,
      el("p", { class: "hint", text: "제품 한 줄을 누르면 속성, 가격, 원재료를 고치고 제조 과정을 볼 수 있습니다." }),
      rows.length ? el("div", { class: "tablewrap" }, [el("table", { class: "plist", id: "prod-list" }, [
        el("thead", {}, [el("tr", {}, [["제품"], ["분류"], ["규격"], ["판매가", 1], ["납품가", 1], ["소비기한", 1], hasShort ? ["1박스", 1] : null, ["원재료", 1], ["제조 과정"]].filter(Boolean).map(function (h) { return el("th", { class: h[1] ? "num" : "", text: h[0] }); }))]), tb])])
        : el("p", { class: "hint", text: "아직 제품이 없습니다. 「새 제품」으로 넣어 주세요." }),
      el("p", { class: "hint", text: "여기의 제품은 재고 세기와 발송 준비표가 쓰는 제품 목록입니다. 주문 취합의 판매 단위(묶음)와 사이트별 상품명 연결은 따로 관리됩니다." })]);
  }
  function render() {
    var keep = document.activeElement && document.activeElement.id;
    box.textContent = "";
    if (missing) { box.appendChild(el("section", { class: "panel" }, [el("h2", { text: "제품 등록이 아직 서버에 준비되지 않았습니다" }), el("p", { class: "hint", text: "서버 준비(SQL)를 마친 뒤에 쓸 수 있습니다." })])); return; }
    if (!data) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: err ? "warn" : "hint", role: "status", text: err ? "불러오지 못했습니다: " + err : "불러오는 중입니다." })])); return; }
    box.appendChild(form ? formView() : listView());
    var f = keep && document.getElementById(keep); if (f) f.focus();
  }
  render();
  load().then(render);
};
