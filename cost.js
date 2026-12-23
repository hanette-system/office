// 하네뜨 백오피스 · 제품 원가 (SQL 0033 · 관리자만)
// 회원님 글(12-23): 유가공 제품 원가계산 시트를 사이트로 — 제품마다 재료 · 포장 · 인건비 · 간접비를 적으면 개당 원가와 마진율이 나온다.
// 저장하는 것은 줄(수량 · 단가)과 판매가 · 생산 수량뿐이고 합계 · 마진은 늘 여기서 셈한다. 원가 숫자는 이 파일에 적지 않는다(공개 저장소). 글자는 모두 textContent 로 넣는다.
window.HanetteUI.screen("cost", "cost", function (box, ctx) {
  "use strict";
  // 114장(회원님 12-23 「제품 원가 리스트와 제품 리스트를 연결」): ctx.product = {id, name} 가 오면 제품 고치기의 「제품별 원가」 탭 안에 붙은 것 — 그 제품에 이은 원가표만 보인다.
  var only = ctx.product || null;
  var db = ctx.db, UI = window.HanetteUI, el = UI.el, ok = UI.ok, fail = UI.fail;
  var CATS = ["직접재료비", "포장재비", "직접노무비", "제조간접비"], SHORT = { "직접재료비": "재료", "포장재비": "포장", "직접노무비": "인건비", "제조간접비": "간접비" };
  var data = null, err = "", missing = false, busy = false, note = "", bad = false, cur = null, orig = "", sortBy = "sheet";
  var fresh = UI.latest();
  function say(t, b) { note = t; bad = !!b; }
  var num = UI.costNum;
  function fmt(n) { return isFinite(n) ? (Math.round(n * 10) / 10).toLocaleString("ko-KR") : "—"; }
  function won(n) { return isFinite(n) ? fmt(n) + "원" : "—"; }
  function pct(n) { return n == null || !isFinite(n) ? "—" : n.toFixed(1) + "%"; }
  var calc = UI.costCalc;
  function copy(s) { return { id: s.id, updated_at: s.updated_at, name: s.name, price: s.price == null ? "" : String(Number(s.price)), output: String(Number(s.output)), note: s.note || "", sort: s.sort,
    lines: (s.lines || []).map(function (l) { return { cat: l.cat, name: l.name, unit: l.unit || "", qty: String(l.qty), price: String(l.price), note: l.note || "" }; }) }; }
  function dirty() { return !!cur && JSON.stringify(cur) !== orig; }
  function open(s, asNew) { cur = copy(s); if (asNew) { cur.id = null; cur.updated_at = null; cur.name = s.name + " 사본"; } orig = asNew ? "" : JSON.stringify(cur); say(""); render(); if (!only) window.scrollTo(0, 0); }
  function load() {
    var mine = fresh();
    return Promise.all([db.from("cost_sheets").select("id, name, price, output, lines, note, sort, updated_at").order("sort").order("id").then(ok), db.from("cost_refs").select("id, cat, name, price, buy, vendor, note, sort").order("sort").order("id").then(ok),
      // 0034 전에는 links = null → 연결 자리만 숨는다
      db.from("cost_links").select("product_id, sheet_id").then(ok).then(null, function (e) { if (UI.notReady(e)) return null; throw e; }),
      db.from("products").select("id, name, short_name, active, sort_order").order("sort_order").order("id").then(ok),
      db.from("product_details").select("product_id, price").then(ok)]).then(function (r) {
      if (!mine()) return;
      var pr = {}; r[4].forEach(function (d) { pr[d.product_id] = d.price; });
      data = { sheets: r[0], refs: r[1], links: r[2], products: r[3], price: pr }; err = ""; missing = false;
      if (only && !dirty()) { var m = sheetOf(only.id); if (m) { cur = copy(m); orig = JSON.stringify(cur); } else cur = null; }
    }, function (e) { if (!mine()) return; if (UI.notReady(e)) missing = true; else err = fail(e); });
  }
  function sheetOf(pid) { var l = (data.links || []).filter(function (x) { return x.product_id === pid; })[0]; return l ? data.sheets.filter(function (s) { return s.id === l.sheet_id; })[0] || null : null; }
  function productsOf(sid) { var ids = (data.links || []).filter(function (x) { return x.sheet_id === sid; }).map(function (x) { return x.product_id; }); return data.products.filter(function (p) { return ids.indexOf(p.id) >= 0; }); }
  function pname(p) { return p.name + (p.active === false ? " (안 만듦)" : ""); }
  function act(q, done) {
    busy = true; render();
    q.then(function () { return load(); }).then(function () { busy = false; say(done); render(); }, function (e) { busy = false; say("하지 못했습니다: " + UI.why(e), true); load().then(render); });
  }
  function link(pid, sid) { return sheetOf(pid) ? db.from("cost_links").update({ sheet_id: sid }).eq("product_id", pid).then(ok) : db.from("cost_links").insert({ product_id: pid, sheet_id: sid }).then(ok); }
  function unlink(pid) { return db.from("cost_links").delete().eq("product_id", pid).then(ok); }
  function pickSheet(id, label) { var n = el("select", { id: id, "aria-label": label }, [el("option", { value: "", text: "원가표 고르기" })].concat(data.sheets.map(function (s) { var ps = productsOf(s.id); return el("option", { value: String(s.id), text: s.name + (ps.length ? " · " + ps.map(function (p) { return p.name; }).join(", ") : "") }); }))); return n; }
  // 새 원가표의 빈 줄: 늘 쓰는 항목 이름만 넣고 수량 · 단가는 0 으로 둔다
  function blank(name) { return { name: name, price: data && only && data.price[only.id] != null ? data.price[only.id] : null, output: 1, note: "", lines: [["직접재료비", "원유(Raw Milk)", "kg"], ["포장재비", "용기", "개"], ["포장재비", "라벨", "장"], ["직접노무비", "생산 라인 인건비", "시간"], ["제조간접비", "유틸리티(용수)", "식"], ["제조간접비", "설비 감가상각비", "식"], ["제조간접비", "기타 제조경비", "식"]].map(function (l) { return { cat: l[0], name: l[1], unit: l[2], qty: 0, price: 0, note: "" }; }) }; }
  function startNew(src, name) { cur = copy(src); cur.id = null; cur.updated_at = null; cur.name = name; orig = ""; say(""); render(); }
  function save() {
    var c = calc(cur), name = cur.name.trim(), wrong = "";
    if (!name) wrong = "원가표 이름을 적어 주세요.";
    else if (name.length > 60) wrong = "원가표 이름은 60자까지입니다.";
    else if (data.sheets.some(function (s) { return s.name === name && s.id !== cur.id; })) wrong = "같은 이름의 원가표가 이미 있습니다. 이름을 바꿔 주세요.";
    else if (!(c.out > 0)) wrong = "총 생산 수량은 0보다 큰 숫자로 적어 주세요.";
    else if (isNaN(c.price) || isNaN(c.total)) wrong = "숫자가 아닌 칸이 있습니다. 수량 · 단가 · 판매가를 봐 주세요.";
    else if (cur.lines.some(function (l) { return !l.name.trim(); })) wrong = "내역 이름이 빈 줄이 있습니다.";
    if (wrong) { say(wrong, true); render(); return; }
    var rec = { name: name, price: c.price > 0 ? c.price : null, output: c.out, note: cur.note.trim(), lines: cur.lines.map(function (l) { return { cat: l.cat, name: l.name.trim(), unit: l.unit.trim(), qty: num(l.qty), price: num(l.price), note: l.note.trim() }; }) };
    if (!cur.id) rec.sort = data.sheets.reduce(function (m, s) { return Math.max(m, s.sort || 0); }, 0) + 10;
    busy = true; render();
    var q = cur.id ? db.from("cost_sheets").update(rec).eq("id", cur.id).eq("updated_at", cur.updated_at).select("id") : db.from("cost_sheets").insert(rec).select("id");
    q.then(ok).then(function (d) {
      if (!d || !d.length) throw new Error("그 사이 다른 창에서 고쳤습니다. 목록으로 갔다가 다시 열어 주세요.");
      return (only && !cur.id && data.links ? link(only.id, d[0].id).then(null, function (e) { return load().then(function () { cur = null; throw new Error("원가표는 만들었지만 제품에 연결하지 못했습니다. 목록에서 골라 연결해 주세요. (" + UI.why(e) + ")"); }); }) : Promise.resolve()).then(function () { orig = JSON.stringify(cur); return load(); }).then(function () { busy = false; if (!only) cur = null; say(name + " 원가표를 저장했습니다."); render(); });
    }).then(null, function (e) { busy = false; say("저장하지 못했습니다: " + UI.why(e), true); render(); });
  }
  function remove() {
    var name = cur.name; busy = true; render();
    db.from("cost_sheets").delete().eq("id", cur.id).then(ok).then(load).then(function () { busy = false; cur = null; say(name + " 원가표를 지웠습니다."); render(); }, function (e) { busy = false; say("지우지 못했습니다: " + UI.why(e), true); render(); });
  }

  // 한눈에: 제품마다 개당 원가와 마진율. 원가 구성은 개당 금액으로 나눠 보인다.
  function listView() {
    var xs = data.sheets.map(function (s) { return { s: s, c: calc(copy(s)) }; });
    if (sortBy === "low") xs.sort(function (a, b) { return (a.c.margin == null ? 999 : a.c.margin) - (b.c.margin == null ? 999 : b.c.margin); });
    if (sortBy === "high") xs.sort(function (a, b) { return (b.c.margin == null ? -999 : b.c.margin) - (a.c.margin == null ? -999 : a.c.margin); });
    var sel = el("select", { id: "cost-sort", "aria-label": "순서" }, [["sheet", "시트 순서"], ["low", "마진율 낮은 것부터"], ["high", "마진율 높은 것부터"]].map(function (o) { return el("option", { value: o[0], text: o[1] }); }));
    sel.value = sortBy; sel.addEventListener("change", function () { sortBy = sel.value; render(); });
    var tb = el("tbody", null, xs.map(function (x) {
      return el("tr", { id: "cost-row-" + x.s.id }, [
        el("td", null, [el("button", { type: "button", class: "quiet", id: "cost-open-" + x.s.id, text: x.s.name, onclick: function () { open(x.s); } })]),
        data.links ? el("td", { class: productsOf(x.s.id).length ? "wide" : "wide bad", text: productsOf(x.s.id).map(pname).join(", ") || "연결 안 됨" }) : null,
        el("td", { class: "num", text: x.c.price > 0 ? won(x.c.price) : "—" }), el("td", { class: "num strong", text: won(x.c.unit) }), el("td", { class: "num", text: won(x.c.gain) }), el("td", { class: "num strong", text: pct(x.c.margin) })]
        .concat(CATS.map(function (k) { return el("td", { class: "num", text: won((x.c.by[k] || 0) / x.c.out) }); }))
        .concat([el("td", { class: "num", text: fmt(x.c.out) + "개" })]));
    }));
    var none = data.links ? data.products.filter(function (p) { return p.active !== false && !sheetOf(p.id); }) : [];
    var notes = xs.filter(function (x) { return x.s.note; });
    return el("div", null, [UI.section("제품별 원가 · 마진", [sel], [
      el("p", { class: "hint", text: "원가표 이름을 누르면 계산 내역이 열리고, 숫자를 바꿔 볼 수 있습니다. 재료 · 포장 · 인건비 · 간접비는 1개당 금액입니다. 스티로폼 박스 · 아이스팩 · 택배비는 원가에 들어 있지 않습니다." }),
      data.sheets.length ? el("div", { class: "tablewrap" }, [el("table", { class: "list", id: "cost-list" }, [el("thead", null, [el("tr", null, ["원가표", data.links ? "연결된 제품" : null, "판매가", "개당 원가", "개당 이익", "마진율"].filter(Boolean).concat(CATS.map(function (k) { return SHORT[k]; })).concat(["한 번 생산"]).map(function (h) { return el("th", { class: h !== "원가표" && h !== "연결된 제품" ? "num" : null, text: h }); }))]), tb])])
        : el("p", { class: "hint", id: "cost-empty", text: "아직 원가표가 없습니다." })]),
      none.length ? UI.section("원가표가 없는 제품 " + none.length + "가지", null, [
        el("p", { class: "hint", text: "이미 있는 원가표를 함께 쓰는 제품이면 골라서 연결하세요. 새로 만들려면 제품 등록에서 그 제품을 열고 「제품별 원가」 탭을 쓰시면 됩니다." }),
        el("div", { class: "tablewrap" }, [el("table", { class: "list", id: "cost-none" }, [el("tbody", null, none.map(function (p) {
          var sel = pickSheet("cn-s-" + p.id, p.name + " 에 연결할 원가표");
          return el("tr", { id: "cn-" + p.id }, [el("td", { text: pname(p) }), el("td", null, [sel]), el("td", null, [el("button", { type: "button", id: "cn-b-" + p.id, disabled: busy, text: "연결", onclick: function () { if (!sel.value) { say(p.name + " 에 연결할 원가표를 골라 주세요.", true); render(); return; } act(link(p.id, Number(sel.value)), p.name + " 을(를) 연결했습니다."); } })])]);
        }))])])]) : null,
      notes.length ? UI.section("확인할 것", null, [el("ul", { id: "cost-notes" }, notes.map(function (x) { return el("li", null, [el("b", { text: x.s.name + ": " }), el("span", { text: x.s.note })]); })), el("p", { class: "hint", text: "제품을 열어 숫자를 고친 뒤 메모를 지우면 여기서 사라집니다." })]) : null]);
  }
  // 재료 단가: 구매 단가 참고표 + 같은 재료인데 원가표마다 단가가 다른 것
  function refsView() {
    var by = {};
    data.sheets.forEach(function (s) { (s.lines || []).forEach(function (l) { if (!(Number(l.price) > 0) || (l.cat !== "직접재료비" && l.cat !== "포장재비" && l.cat !== "직접노무비")) return; var k = l.name + (l.unit ? " (" + l.unit + ")" : ""); by[k] = by[k] || {}; (by[k][Number(l.price)] = by[k][Number(l.price)] || []).push(s.name); }); });
    var diff = Object.keys(by).filter(function (k) { return Object.keys(by[k]).length > 1; });
    function table(id, head, rows) { return el("div", { class: "tablewrap" }, [el("table", { class: "list", id: id }, [el("thead", null, [el("tr", null, head.map(function (h) { return el("th", { text: h }); }))]), el("tbody", null, rows.map(function (r) { return el("tr", null, r.map(function (v, i) { return el("td", { class: i === r.length - 1 ? "wide" : null, text: v }); })); }))])]); }
    return el("div", null, [
      UI.section("구매 단가", null, [el("p", { class: "hint", text: "원가계산 시트에 적혀 있던 참고표입니다(보기만). 원가 계산에는 각 원가표에 적힌 단가를 씁니다." }), table("cost-refs", ["구분", "이름", "단가", "구매가", "구매처", "비고"], data.refs.map(function (r) { return [r.cat, r.name, r.price, r.buy, r.vendor, r.note]; }))]),
      UI.section("원가표마다 단가가 다른 것", null, diff.length ? [el("p", { class: "hint", text: "이름과 단위가 같은데 원가표에 적힌 단가가 다릅니다. 실제로 다른 물건이면 그대로 두셔도 됩니다." }),
        table("cost-diff", ["이름", "단가", "쓴 원가표"], [].concat.apply([], diff.map(function (k) { return Object.keys(by[k]).map(Number).sort(function (a, b) { return a - b; }).map(function (p, i) { return [i ? "" : k, won(p), by[k][p].join(", ")]; }); })))] : [el("p", { class: "hint", text: "없습니다." })])]);
  }
  function detailView() {
    var out = {}, totals = [], sum = el("div", { class: "cost-sum", id: "cost-sum" });
    function paint() {   // 글자를 칠 때 칸을 다시 그리지 않고 셈한 값만 바꾼다
      var c = calc(cur);
      sum.textContent = "";
      [["합계 제조원가", won(c.total), "total"], ["개당 원가", won(c.unit), "unit"], ["개당 이익", won(c.gain), "gain"], ["마진율", pct(c.margin), "margin"]].forEach(function (x) { sum.appendChild(el("div", null, [el("span", { class: "hint", text: x[0] }), el("b", { id: "cost-" + x[2], text: x[1] })])); });
      totals.forEach(function (t) { t.node.textContent = won(num(t.l.qty) * num(t.l.price)); });
      CATS.forEach(function (k) { if (out[k]) out[k].textContent = won(c.by[k] || 0) + (c.total > 0 ? " · " + pct((c.by[k] || 0) / c.total * 100) : ""); });
      var sv = document.getElementById("cost-save"); if (sv) sv.disabled = busy || !dirty();
    }
    function inp(o, key, id, label, w, more) { var n = el("input", Object.assign({ type: "text", id: id, value: o[key], "aria-label": label, style: w ? "width:" + w : null }, more || {})); n.addEventListener("input", function () { o[key] = n.value; paint(); }); return n; }
    var D = { inputmode: "decimal", class: "num" }, rows = [];
    CATS.forEach(function (k) {
      out[k] = el("td", { class: "num strong", colspan: "2" });
      rows.push(el("tr", { class: "cost-cat" }, [el("th", { colspan: "4", text: k }), out[k], el("td", null, [el("button", { type: "button", class: "quiet", id: "cost-add-" + CATS.indexOf(k), disabled: busy, text: "줄 더하기", onclick: function () { cur.lines.push({ cat: k, name: "", unit: "", qty: "0", price: "0", note: "" }); render(); } })])]));
      cur.lines.forEach(function (l, i) {
        if (l.cat !== k) return;
        var t = el("td", { class: "num" }); totals.push({ l: l, node: t });
        rows.push(el("tr", null, [el("td", null, [inp(l, "name", "cl-n-" + i, "내역", "12em", { maxlength: "60" })]), el("td", null, [inp(l, "unit", "cl-u-" + i, l.name + " 단위", "4em", { maxlength: "10" })]), el("td", null, [inp(l, "qty", "cl-q-" + i, l.name + " 수량", "6em", D)]), el("td", null, [inp(l, "price", "cl-p-" + i, l.name + " 단가", "7em", D)]), t,
          el("td", null, [inp(l, "note", "cl-m-" + i, l.name + " 비고", "16em", { maxlength: "200" })]), el("td", null, [el("button", { type: "button", class: "quiet", id: "cl-x-" + i, disabled: busy, text: "빼기", "aria-label": l.name + " 줄 빼기", onclick: function () { cur.lines.splice(i, 1); render(); } })])]));
      });
    });
    var memo = el("textarea", { id: "cost-note", rows: "2", maxlength: "500" }); memo.value = cur.note; memo.addEventListener("input", function () { cur.note = memo.value; paint(); });
    var mine = cur.id && data.links ? productsOf(cur.id) : [], linkBox = null;
    if (cur.id && data.links) {
      var free = data.products.filter(function (p) { return !sheetOf(p.id); }), add = el("select", { id: "cl-add", "aria-label": "연결할 제품" }, [el("option", { value: "", text: "제품 고르기" })].concat(free.map(function (p) { return el("option", { value: String(p.id), text: pname(p) }); })));
      var lock = busy || dirty();
      linkBox = el("div", { class: "row", id: "cost-linked" }, [el("span", { class: "hint", text: "연결된 제품" })].concat(mine.length ? mine.map(function (p) {
        return el("span", { class: "row" }, [el("b", { text: pname(p) }), UI.confirmButton("연결 끊기", "한 번 더 누르면 끊습니다", function () { if (dirty()) { say("숫자를 먼저 저장한 뒤에 연결을 바꿔 주세요.", true); render(); return; } act(unlink(p.id), p.name + " 연결을 끊었습니다. 원가표는 그대로 있습니다."); }, { id: "cl-un-" + p.id, disabled: lock })]);
      }) : [el("b", { text: "없음" })]).concat(only ? [] : [add, el("button", { type: "button", id: "cl-add-go", disabled: lock, text: "연결", onclick: function () { if (dirty()) { say("숫자를 먼저 저장한 뒤에 연결을 바꿔 주세요.", true); render(); return; } if (!add.value) { say("연결할 제품을 골라 주세요.", true); render(); return; } act(link(Number(add.value), cur.id), "제품을 연결했습니다."); } })]));
    }
    var warns = mine.filter(function (p) { return data.price[p.id] != null && num(orig ? JSON.parse(orig).price : cur.price) > 0 && Number(data.price[p.id]) !== num(orig ? JSON.parse(orig).price : cur.price); }).map(function (p) { return el("p", { class: "warn", id: "cost-price-diff", text: p.name + ": 제품 속성의 판매가는 " + won(Number(data.price[p.id])) + "인데 이 원가표의 판매가와 다릅니다. 마진율은 원가표의 판매가로 계산합니다." }); });
    if (only && mine.length > 1) warns.push(el("p", { class: "hint", id: "cost-shared", text: "이 원가표는 제품 " + mine.length + "가지가 함께 씁니다. 고치면 모두 바뀝니다." }));
    var view = UI.section(cur.id ? cur.name : "새 원가표", only ? null : dirty() ? UI.confirmButton("목록으로", "저장 안 한 것을 버립니다", function () { cur = null; say(""); render(); }, { id: "cost-back" }) : el("button", { type: "button", id: "cost-back", text: "목록으로", onclick: function () { if (dirty()) { say("저장하지 않은 숫자가 있습니다. 버리려면 「목록으로」를 두 번 눌러 주세요.", true); render(); return; } cur = null; say(""); render(); } }), [
      el("div", { class: "row" }, [UI.field("원가표 이름", inp(cur, "name", "cost-name", "원가표 이름", "16em", { maxlength: "60" })), UI.field("판매가(원)", inp(cur, "price", "cost-price", "판매가", "8em", D)), UI.field("총 생산 수량(개)", inp(cur, "output", "cost-output", "총 생산 수량", "8em", D))]),
      linkBox].concat(warns).concat([
      sum,
      el("p", { class: "hint", text: "숫자를 바꾸면 바로 다시 계산됩니다. 「저장」을 누르기 전에는 서버에 남지 않습니다." }),
      el("div", { class: "tablewrap" }, [el("table", { class: "list", id: "cost-lines" }, [el("thead", null, [el("tr", null, ["내역", "단위", "수량", "단가", "총액", "비고", ""].map(function (h) { return el("th", { text: h }); }))]), el("tbody", null, rows)])]),
      UI.field("확인할 것 · 메모", memo),
      el("div", { class: "row" }, [el("button", { type: "button", class: "primary", id: "cost-save", disabled: true, text: "저장", onclick: save }),
        cur.id && !only ? el("button", { type: "button", id: "cost-copy", disabled: busy, text: "복사해서 새로 만들기", onclick: function () { var s = data.sheets.filter(function (x) { return x.id === cur.id; })[0]; if (dirty()) { say("먼저 저장하거나 목록으로 돌아간 뒤에 복사해 주세요.", true); render(); return; } open(s, true); } }) : null,
        cur.id && !only ? UI.confirmButton("원가표 지우기", mine.length ? "한 번 더 누르면 지웁니다(제품 " + mine.length + "개 연결도 끊김)" : "한 번 더 누르면 지웁니다", remove, { id: "cost-del", disabled: busy }) : null,
        only && !cur.id ? el("button", { type: "button", id: "cost-cancel", disabled: busy, text: "그만두기", onclick: function () { cur = null; say(""); render(); } }) : null])]));
    setTimeout(paint, 0); paint();
    return view;
  }
  // 제품에 원가표가 아직 없을 때(제품 고치기 안)
  function noneView() {
    if (!data.links) return UI.notReadyPanel("제품과 원가표 연결이");
    var sel = pickSheet("co-pick", "원가표");
    function chosen() { var s = data.sheets.filter(function (x) { return String(x.id) === sel.value; })[0]; if (!s) { say("원가표를 먼저 골라 주세요.", true); render(); } return s; }
    function free(n) { var k = n, i = 2; while (data.sheets.some(function (s) { return s.name === k; })) k = n + " " + i++; return k.slice(0, 60); }
    return UI.section("원가표가 아직 없습니다", null, [
      el("p", { class: "hint", text: "같은 원가를 쓰는 원가표가 있으면 연결하고, 비슷한 제품이 있으면 복사해서 숫자만 바꾸세요." }),
      el("div", { class: "row" }, [sel, el("button", { type: "button", id: "co-link", disabled: busy, text: "이 원가표에 연결", onclick: function () { var s = chosen(); if (s) act(link(only.id, s.id), s.name + " 원가표에 연결했습니다."); } }),
        el("button", { type: "button", id: "co-copy", disabled: busy, text: "복사해서 새로 만들기", onclick: function () { var s = chosen(); if (s) startNew(Object.assign({}, s, { note: "" }), free(only.name)); } })]),
      el("div", { class: "row" }, [el("button", { type: "button", id: "co-new", disabled: busy, text: "빈 원가표로 만들기", onclick: function () { startNew(blank(), free(only.name)); } })])]);
  }
  function render() {
    var t = window.HanetteRoute.tab("cost") === "refs" ? "refs" : "list", kids = [];
    if (missing) kids = [UI.notReadyPanel("제품 원가는")];
    else if (err) kids = [el("section", { class: "panel" }, [el("p", { class: "warn", text: "불러오지 못했습니다: " + err }), el("button", { type: "button", text: "다시 불러오기", onclick: function () { load().then(render); } })])];
    else if (!data) kids = [el("p", { class: "hint", role: "status", text: "불러오는 중입니다." })];
    else if (only) kids = [cur ? detailView() : noneView()];
    else kids = [UI.tabs("cost", "제품 원가 화면", [["list", "제품별 원가", "tab-cost-list"], ["refs", "재료 단가", "tab-cost-refs"]], t), t === "refs" ? refsView() : cur ? detailView() : listView()];
    box.textContent = ""; kids.forEach(function (k) { box.appendChild(k); });
    var n = UI.note("cost-msg", note, bad); if (n) box.appendChild(n);
  }
  if (!only) window.addEventListener("hashchange", function () { if (box.isConnected && window.HanetteRoute.page() === "cost") render(); });
  render(); load().then(render);
  return { busy: function () { return busy || dirty(); }, show: function () { if (!dirty() && !busy) load().then(render); else render(); } };
});
