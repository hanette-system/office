// 하네뜨 백오피스 · 주간 계획 (SQL 0025 · 관리자만)
// 회원님 글(12-20): 거래처마다 그 주에 필요한 물량을 적고, 정기 · 비정기를 나눠 생산에 반영한다. 생산은 둘을 합쳐 제품별 총 리터로 본다.
// 정기 = 적은 주부터 매주 같은 물량(고치거나 빼면 그 주부터 바뀌고 지난 주는 그대로). 비정기 = 그 주 하나.
// 1개당 리터: 이 화면에서 적은 값 → 없으면 제품 등록의 용량(ml · L) → 그것도 없으면 「리터 모름」. 글자는 모두 textContent 로 넣는다.
window.HanetteUI.screen("plan", "plan", function (box, ctx) {
  "use strict";
  var db = ctx.db, UI = window.HanetteUI, el = UI.el, ok = UI.ok, fail = UI.fail;
  var KST = 9 * 3600000, DAY = 86400000;
  function z(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(t) { var d = new Date(t); return d.getUTCFullYear() + "-" + z(d.getUTCMonth() + 1) + "-" + z(d.getUTCDate()); }
  function ms(d) { return Date.parse(d + "T00:00:00Z"); }
  function monday(t) { var d = new Date(t + KST); d = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); return ymd(d - ((new Date(d).getUTCDay() + 6) % 7) * DAY); }
  function addW(w, n) { return ymd(ms(w) + n * 7 * DAY); }
  function md(w) { return w.slice(5).replace("-", "."); }
  function num(v) { var s = String(v == null ? "" : v).replace(/[,\s]/g, ""); if (s === "") return null; var n = Number(s); return isFinite(n) && n > 0 ? n : NaN; }
  function fmt(n) { return (Math.round(n * 100) / 100).toLocaleString("ko-KR"); }

  var week = monday(Date.now());
  var data = null, note = "", bad = false, err = "", missing = false, busy = false, edit = null, adds = {}, pname = "";
  function say(t, b) { note = t; bad = !!b; }
  var fresh = UI.latest();
  function load() {
    var mine = fresh();
    return Promise.all([
      db.from("plan_partners").select("id, name, sort, active").order("sort").order("id").then(ok),
      db.from("plan_lines").select("id, partner_id, product_id, kind, week, until_week, qty, note").order("id").then(ok),
      db.from("plan_liters").select("product_id, liters").then(ok),
      db.from("products").select("id, name, short_name, active, sort_order").order("sort_order").order("id").then(ok),
      db.from("product_details").select("product_id, volume").then(ok).then(null, function () { return []; })
    ]).then(function (r) {
      if (!mine()) return;
      var lit = {}, vol = {};
      r[2].forEach(function (x) { lit[x.product_id] = Number(x.liters); });
      r[4].forEach(function (d) { var m = /^\s*(\d+(?:\.\d+)?)\s*(ml|l)\s*$/i.exec(d.volume || ""); if (m) vol[d.product_id] = Number(m[1]) / (m[2].toLowerCase() === "ml" ? 1000 : 1); });
      data = { partners: r[0], lines: r[1], lit: lit, vol: vol, products: r[3] };
      err = ""; missing = false;
    }, function (e) { if (!mine()) return; if (UI.notReady(e)) missing = true; else err = fail(e); });
  }
  function run(q, done) {
    busy = true; render();
    q.then(function () { return load(); }).then(function () { busy = false; edit = null; if (done) say(done); render(); },
      function (e) { busy = false; say("하지 못했습니다: " + UI.why(e), true); load().then(render); });
  }
  function prod(id) { return data.products.filter(function (p) { return p.id === id; })[0] || { name: "(지운 제품)" }; }
  function label(p) { return p.short_name ? p.short_name : p.name; }
  function perL(pid) { return data.lit[pid] != null ? data.lit[pid] : data.vol[pid] != null ? data.vol[pid] : null; }
  function inWeek(l) { return l.kind === "extra" ? l.week === week : l.week <= week && (!l.until_week || l.until_week >= week); }
  function lines() { return data.lines.filter(inWeek); }

  // 정기를 고치거나 빼면 이 주부터: 시작 주가 이 주면 그 줄을 바로 고치고, 아니면 지난 주까지로 끊고 이 주부터 새 줄을 둔다
  function setQty(l, qty) {
    if (l.kind === "extra" || l.week === week) return db.from("plan_lines").update({ qty: qty }).eq("id", l.id).then(ok);
    var row = { partner_id: l.partner_id, product_id: l.product_id, kind: "regular", week: week, until_week: l.until_week, qty: qty, note: l.note || "" };   // 끊기 전에 옛 줄의 끝 주를 잡아 둔다
    return db.from("plan_lines").update({ until_week: addW(week, -1) }).eq("id", l.id).then(ok).then(function () {
      return db.from("plan_lines").insert(row).then(ok);
    });
  }
  function drop(l) {
    if (l.kind === "extra" || l.week === week) return db.from("plan_lines").delete().eq("id", l.id).then(ok);
    return db.from("plan_lines").update({ until_week: addW(week, -1) }).eq("id", l.id).then(ok);
  }

  function weekBar() {
    return el("div", { class: "row" }, [
      el("button", { type: "button", id: "plan-prev", disabled: busy, text: "◀ 지난 주", onclick: function () { week = addW(week, -1); edit = null; render(); } }),
      el("b", { id: "plan-week", text: week + " (월) ~ " + md(ymd(ms(week) + 6 * DAY)) + " (일)" }),
      el("button", { type: "button", id: "plan-next", disabled: busy, text: "다음 주 ▶", onclick: function () { week = addW(week, 1); edit = null; render(); } }),
      week === monday(Date.now()) ? null : el("button", { type: "button", class: "quiet", id: "plan-this", text: "이번 주로", onclick: function () { week = monday(Date.now()); edit = null; render(); } })]);
  }
  function lineRow(l) {
    var p = prod(l.product_id), pl = perL(l.product_id), q = Number(l.qty), mine = edit && edit.id === l.id;
    var qtyCell = mine
      ? el("td", null, [el("input", { id: "plan-eq-" + l.id, type: "text", inputmode: "decimal", style: "width:6em", value: edit.qty, "aria-label": label(p) + " 수량", oninput: function (e) { edit.qty = e.target.value; } })])
      : el("td", { class: "num", text: fmt(q) + "개" });
    return el("tr", { id: "plan-line-" + l.id }, [
      el("td", { text: label(p) }),
      el("td", { text: l.kind === "regular" ? "정기" : "비정기" }),
      qtyCell,
      el("td", { class: "num", text: pl == null ? "리터 모름" : fmt(q * pl) + " L" }),
      el("td", null, mine ? [
        el("button", { type: "button", id: "plan-es-" + l.id, class: "primary", disabled: busy, text: l.kind === "regular" && l.week !== week ? "이 주부터 바꾸기" : "저장", onclick: function () {
          var v = num(edit.qty); if (!v) { say("수량은 0보다 큰 숫자로 넣어 주세요.", true); render(); return; }
          run(setQty(l, v), label(p) + " 수량을 " + fmt(v) + "개로 바꿨습니다." + (l.kind === "regular" ? " 정기라서 이 주부터 매주 이 수량입니다." : ""));
        } }),
        el("button", { type: "button", id: "plan-ec-" + l.id, text: "그만두기", onclick: function () { edit = null; render(); } })] : [
        el("button", { type: "button", class: "quiet", id: "plan-e-" + l.id, disabled: busy, text: "고치기", onclick: function () { edit = { id: l.id, qty: String(q) }; render(); } }),
        UI.confirmButton(l.kind === "regular" ? "이 주부터 빼기" : "빼기", "한 번 더 누르면 뺍니다", function () { run(drop(l), label(p) + " 을(를) 뺐습니다." + (l.kind === "regular" && l.week !== week ? " 지난 주까지는 그대로 남습니다." : "")); }, { id: "plan-d-" + l.id, disabled: busy })])]);
  }
  function addRow(pt) {
    var a = adds[pt.id] = adds[pt.id] || { prod: "", kind: "regular", qty: "" };
    var sel = el("select", { id: "plan-ap-" + pt.id, "aria-label": pt.name + " 제품" }, [el("option", { value: "", text: "제품 고르기" })].concat(data.products.filter(function (p) { return p.active; }).map(function (p) { return el("option", { value: String(p.id), text: label(p) }); }),
      data.products.some(function (p) { return !p.active; }) ? [el("optgroup", { label: "판매 안 함 (골라도 됩니다)", class: "off" }, data.products.filter(function (p) { return !p.active; }).map(function (p) { return el("option", { value: String(p.id), class: "off", text: label(p) + " · 판매 안 함" }); }))] : []));
    sel.value = a.prod; sel.addEventListener("change", function () { a.prod = sel.value; });
    var kind = el("select", { id: "plan-ak-" + pt.id, "aria-label": pt.name + " 구분" }, [el("option", { value: "regular", text: "정기(매주)" }), el("option", { value: "extra", text: "비정기(이 주만)" })]);
    kind.value = a.kind; kind.addEventListener("change", function () { a.kind = kind.value; });
    var qty = el("input", { id: "plan-aq-" + pt.id, type: "text", inputmode: "decimal", placeholder: "개", style: "width:6em", value: a.qty, "aria-label": pt.name + " 수량" });
    qty.addEventListener("input", function () { a.qty = qty.value; });
    return el("div", { class: "row" }, [sel, kind, qty, el("button", { type: "button", id: "plan-a-" + pt.id, disabled: busy, text: "더하기", onclick: function () {
      var v = num(a.qty);
      if (!a.prod) { say("제품을 골라 주세요.", true); render(); return; }
      if (!v) { say("수량은 0보다 큰 숫자로 넣어 주세요.", true); render(); return; }
      var pid = Number(a.prod), k = a.kind;
      adds[pt.id] = { prod: "", kind: k, qty: "" };
      run(db.from("plan_lines").insert({ partner_id: pt.id, product_id: pid, kind: k, week: week, qty: v }).then(ok),
        pt.name + " 에 " + label(prod(pid)) + " " + fmt(v) + "개를 더했습니다(" + (k === "regular" ? "정기 · 이 주부터 매주" : "비정기 · 이 주만") + ").");
    } })]);
  }
  function partnersView() {
    var ls = lines(), kids = [];
    data.partners.filter(function (pt) { return pt.active; }).forEach(function (pt) {
      var mine = ls.filter(function (l) { return l.partner_id === pt.id; });
      kids.push(el("div", { class: "inner", id: "plan-pt-" + pt.id }, [
        el("div", { class: "row between" }, [el("h3", { text: pt.name }),
          UI.confirmButton("거래처 숨기기", "한 번 더 누르면 숨깁니다", function () { run(db.from("plan_partners").update({ active: false }).eq("id", pt.id).then(ok), pt.name + " 을(를) 숨겼습니다. 적은 물량은 생산 합계에서도 빠집니다."); }, { id: "plan-hide-" + pt.id, disabled: busy })]),
        mine.length ? el("div", { class: "scroll" }, [el("table", { class: "list plan-lines" }, [
          el("thead", null, [el("tr", null, ["제품", "구분", "수량", "리터", ""].map(function (h) { return el("th", { text: h }); }))]),
          el("tbody", null, mine.map(lineRow))])]) : el("p", { class: "hint", text: "이 주에 적은 물량이 없습니다." }),
        addRow(pt)]));
    });
    var nm = el("input", { id: "plan-pn", type: "text", maxlength: "60", placeholder: "예: 카페 하나", value: pname });
    nm.addEventListener("input", function () { pname = nm.value; });
    kids.push(el("div", { class: "row" }, [UI.field("새 거래처 이름", nm), el("button", { type: "button", id: "plan-pa", disabled: busy, text: "거래처 더하기", onclick: function () {
      var n = pname.trim(); if (!n) { say("거래처 이름을 넣어 주세요.", true); render(); return; }
      var old = data.partners.filter(function (pt) { return pt.name === n; })[0];
      pname = "";
      run(old ? db.from("plan_partners").update({ active: true }).eq("id", old.id).then(ok) : db.from("plan_partners").insert({ name: n, sort: data.partners.length * 10 + 10 }).then(ok), "거래처 「" + n + "」 을(를) 더했습니다.");
    } })]));
    return kids;
  }
  function totalView() {
    var act = {}; data.partners.forEach(function (pt) { act[pt.id] = pt.active; });
    var sum = {}, order = [];
    lines().filter(function (l) { return act[l.partner_id]; }).forEach(function (l) {
      var s = sum[l.product_id]; if (!s) { s = sum[l.product_id] = { reg: 0, ext: 0 }; order.push(l.product_id); }
      if (l.kind === "regular") s.reg += Number(l.qty); else s.ext += Number(l.qty);
    });
    if (!order.length) return [el("p", { class: "hint", text: "이 주에 적은 물량이 없습니다. 위에서 거래처마다 물량을 적으면 제품별로 합쳐 여기에 나옵니다." })];
    var pos = {}; data.products.forEach(function (p, i) { pos[p.id] = i; });
    order.sort(function (a, b) { return (pos[a] == null ? 1e9 : pos[a]) - (pos[b] == null ? 1e9 : pos[b]); });
    var T = { reg: 0, ext: 0 }, unknown = 0;
    var rows = order.map(function (pid) {
      var s = sum[pid], pl = perL(pid), p = prod(pid), all = s.reg + s.ext;
      if (pl == null) unknown++; else { T.reg += s.reg * pl; T.ext += s.ext * pl; }
      var inp = el("input", { id: "plan-l-" + pid, type: "text", inputmode: "decimal", style: "width:5em", value: data.lit[pid] != null ? String(data.lit[pid]) : "", placeholder: data.vol[pid] != null ? String(data.vol[pid]) : "모름", "aria-label": label(p) + " 1개당 리터", disabled: busy });
      inp.addEventListener("change", function () {
        var v = num(inp.value);
        if (v === null) { run(db.from("plan_liters").delete().eq("product_id", pid).then(ok), label(p) + " 의 1개당 리터를 비웠습니다" + (data.vol[pid] != null ? "(제품 등록의 용량 " + data.vol[pid] + " L 로 셉니다)." : ".")); return; }
        if (!v || v > 100) { say("1개당 리터는 0보다 크고 100 이하인 숫자로 넣어 주세요.", true); render(); return; }
        run((data.lit[pid] != null ? db.from("plan_liters").update({ liters: v }).eq("product_id", pid) : db.from("plan_liters").insert({ product_id: pid, liters: v })).then(ok), label(p) + " 1개당 " + v + " L 로 셉니다.");
      });
      return el("tr", { id: "plan-sum-" + pid }, [
        el("td", { text: label(p) }), el("td", { class: "num", text: s.reg ? fmt(s.reg) : "" }), el("td", { class: "num", text: s.ext ? fmt(s.ext) : "" }),
        el("td", { class: "num", text: fmt(all) }), el("td", null, [inp]),
        el("td", { class: "num", id: "plan-sl-" + pid, text: pl == null ? "리터 모름" : fmt(all * pl) + " L" })]);
    });
    return [
      el("div", { class: "scroll" }, [el("table", { class: "list plan-sum", id: "plan-sum" }, [
        el("thead", null, [el("tr", null, ["제품", "정기(개)", "비정기(개)", "합계(개)", "1개당 L", "생산 리터"].map(function (h) { return el("th", { text: h }); }))]),
        el("tbody", null, rows),
        el("tfoot", null, [el("tr", null, [el("th", { text: "총 리터" }), el("td", { class: "num", id: "plan-tl-reg", text: fmt(T.reg) + " L" }), el("td", { class: "num", id: "plan-tl-ext", text: fmt(T.ext) + " L" }), el("td"), el("td"), el("td", { class: "num", id: "plan-tl", text: fmt(T.reg + T.ext) + " L" })])])])]),
      el("p", { id: "plan-total-line" }, [el("b", { text: "이 주 생산 총 " + fmt(T.reg + T.ext) + " L" }), el("span", { text: " (정기 " + fmt(T.reg) + " L · 비정기 " + fmt(T.ext) + " L)" })]),
      unknown ? el("p", { class: "warn", id: "plan-unknown", text: "리터를 모르는 제품이 " + unknown + "개 있어 총 리터에서 빠졌습니다. 「1개당 L」 칸에 넣거나 제품 등록의 용량을 ml · L 로 적어 주세요." }) : null,
      el("p", { class: "hint", text: "정기(개) · 비정기(개) 줄의 총 리터는 각각의 리터 합입니다. 생산은 오른쪽 「생산 리터」(정기 + 비정기)로 잡습니다." })];
  }
  function render() {
    var keep = document.activeElement && document.activeElement.id;
    box.textContent = "";
    if (missing) { box.appendChild(UI.notReadyPanel("주간 계획이")); return; }
    if (!ctx.isOwner) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: "hint", text: "관리자만 보는 화면입니다." })])); return; }
    if (err) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: "warn", text: "불러오지 못했습니다: " + err })])); return; }
    if (!data) { box.appendChild(el("p", { class: "hint", role: "status", text: "불러오는 중입니다." })); return; }
    var nt = UI.note("plan-note", note, bad); if (nt) box.appendChild(nt);
    box.appendChild(UI.section("주간 계획", weekBar(), [el("p", { class: "hint", text: "정기는 적은 주부터 매주 같은 물량으로 이어집니다. 비정기는 그 주에만 들어갑니다." })], "plan-head"));
    box.appendChild(UI.section("거래처별 물량", null, partnersView(), "plan-partners"));
    box.appendChild(UI.section("생산 합계 (정기 + 비정기)", null, totalView(), "plan-total"));
    var f = keep && document.getElementById(keep); if (f) f.focus();
  }
  render(); load().then(render);
  function dirty() { return busy || !!edit || !!pname || Object.keys(adds).some(function (k) { return adds[k].qty; }); }
  return { busy: dirty, show: function () { if (!dirty()) load().then(render); } };
});
