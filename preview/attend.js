// 하네뜨 백오피스 · 직원 출퇴근 (SQL 0021)
// 「오늘」: 이름 줄마다 출근 · 퇴근 단추(두 번 눌러야 찍힌다 · 시각은 서버가 찍는다). 「기록」: 달마다 사람별 합계와 줄(관리자만 · 고치기 · 더하기 · 지우기).
// 사람 = 재고 설정의 「작성자」 이름(공용 계정 하나로 여러 사람이 쓴다). 날짜 · 시각은 기기 시간대와 상관없이 한국 시각으로 보인다. 글자는 모두 textContent.
window.HanetteUI.screen("attend", "attend", function (box, ctx) {
  "use strict";
  var db = ctx.db, UI = window.HanetteUI, el = UI.el, ok = UI.ok, fail = UI.fail;
  var KST = 9 * 3600000;
  function z(n) { return (n < 10 ? "0" : "") + n; }
  function kst(iso) { var d = new Date(new Date(iso).getTime() + KST); return { d: d.getUTCFullYear() + "-" + z(d.getUTCMonth() + 1) + "-" + z(d.getUTCDate()), t: z(d.getUTCHours()) + ":" + z(d.getUTCMinutes()) }; }
  function today() { return kst(new Date().toISOString()).d; }
  function iso(date, time) { return new Date(date + "T" + time + ":00+09:00").toISOString(); }
  function span(a, b) { var m = Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000)); return m; }
  function hm(m) { return Math.floor(m / 60) + "시간 " + z(m % 60) + "분"; }
  var DOW = ["일", "월", "화", "수", "목", "금", "토"];
  function dayLabel(d) { return d + " (" + DOW[new Date(d + "T00:00:00Z").getUTCDay()] + ")"; }

  var rows = null, people = null, logs = null, month = today().slice(0, 7);
  var note = "", bad = false, err = "", missing = false, busy = false, editId = null, edit = null, add = null;
  function say(text, isBad) { note = text; bad = !!isBad; }
  function tab() { var t = window.HanetteRoute.tab("attend"); return t === "log" && ctx.isOwner ? "log" : "today"; }
  var fresh = UI.latest();
  function load() {
    var mine = fresh(), t = tab(), q;
    if (t === "today") q = db.rpc("attend_today").then(ok).then(function (r) { if (mine()) rows = r || []; });
    else {
      var from = month + "-01", y = +month.slice(0, 4), m = +month.slice(5, 7), to = (m === 12 ? (y + 1) + "-01" : y + "-" + z(m + 1)) + "-01";
      q = Promise.all([
        db.from("inv_people").select("id, name, active").order("name").then(ok),
        db.from("attend_log").select("id, person_id, work_date, in_at, out_at, note, edited").gte("work_date", from).lt("work_date", to).order("work_date").order("in_at").then(ok)
      ]).then(function (r) { if (mine()) { people = r[0]; logs = r[1]; } });
    }
    return q.then(function () { if (mine()) { err = ""; missing = false; } }, function (e) { if (!mine()) return; if (UI.notReady(e)) missing = true; else err = fail(e); });
  }
  function run(q, done) {
    busy = true; render();
    q.then(ok).then(function (v) { return load().then(function () { return v; }); }).then(function (v) { busy = false; done(v); render(); },
      function (e) { busy = false; say("하지 못했습니다: " + UI.why(e), true); load().then(render); });
  }
  // 82장(회원님 12-17 「출근 맞으면 한 번 더는 어색해. '~ 님' 출근이 확인되었습니다. 오늘도 파이팅! 라고 모달같은게 뜨게」):
  //   한 번 누르면 찍고, 찍힌 뒤 확인 창을 띄운다. 잘못 누른 이름은 창에 이름이 크게 나오니 바로 보이고, 관리자가 「기록」에서 고친다.
  var cheer = null;   // { name, kind, t } — 찍힌 뒤 띄우는 창
  function punch(p, kind) {
    run(db.rpc("attend_punch", { p_person: p.person_id, p_kind: kind }), function (at) {
      var t = at ? kst(at).t : "";
      // 83장(회원님 「모달은 떴다가 거의 바로 없어지는 것 · 이름과 출근 체크가 잘 되었다는 더블체크 및 환영」): 알림 줄은 두지 않고 창만, 1.8초 뒤 저절로 닫힌다.
      say("");
      var mine = cheer = { name: p.name, kind: kind, t: t };
      setTimeout(function () { if (cheer === mine) { cheer = null; render(); } }, 1800);
    });
  }
  function cheerView() {
    if (!cheer) return null;
    function close() { cheer = null; render(); }
    var ok = el("button", { type: "button", id: "attend-ok", class: "primary", text: "확인", onclick: close });
    var back = el("div", { class: "modal-back cheer-back", id: "attend-cheer", onclick: function (e) { if (e.target === e.currentTarget) close(); }, onkeydown: function (e) { if (e.key === "Escape") close(); } }, [
      el("div", { class: "modal cheer", role: "dialog", "aria-modal": "true", "aria-labelledby": "cheer-title" }, [
        el("h2", { id: "cheer-title", text: "\u2018" + cheer.name + " 님\u2019 " + (cheer.kind === "in" ? "출근" : "퇴근") + "이 확인되었습니다." }),
        el("p", { class: "cheer-msg", text: cheer.kind === "in" ? "오늘도 파이팅!" : "오늘도 수고 많으셨습니다!" }),
        cheer.t ? el("p", { class: "hint", text: (cheer.kind === "in" ? "출근 " : "퇴근 ") + cheer.t }) : null,
        el("div", { class: "row" }, [ok])])]);
    return back;
  }

  function todayView() {
    if (!rows) return [el("p", { class: err ? "warn" : "hint", role: "status", text: err ? "불러오지 못했습니다: " + err : "불러오는 중입니다." })];
    if (!rows.length) return [el("p", { class: "hint", id: "attend-empty", text: "이름이 아직 없습니다. 재고 관리의 설정에서 「작성자」 이름을 넣으면 여기에 나옵니다." })];
    var nIn = rows.filter(function (r) { return r.in_at && !r.out_at; }).length;
    var body = rows.map(function (r) {
      var on = !!r.in_at && !r.out_at, done = !!r.in_at && !!r.out_at;
      var state = on ? "출근 " + kst(r.in_at).t + (kst(r.in_at).d !== today() ? " (어제)" : "") : done ? "출근 " + kst(r.in_at).t + " · 퇴근 " + kst(r.out_at).t + " · " + hm(span(r.in_at, r.out_at)) : "아직 출근 전";
      var btn = on
        ? el("button", { type: "button", id: "out-" + r.person_id, disabled: busy, text: "퇴근", onclick: function () { punch(r, "out"); } })
        : el("button", { type: "button", id: "in-" + r.person_id, disabled: busy, class: done ? "quiet" : "primary", text: done ? "다시 출근" : "출근", onclick: function () { punch(r, "in"); } });
      return el("tr", { id: "who-" + r.person_id, class: on ? "on" : null }, [
        el("td", { class: "who", text: r.name }),
        el("td", { class: "state", id: "state-" + r.person_id, text: state }),
        el("td", { class: "act" }, [btn])]);
    });
    return [
      el("p", { class: "hint", id: "attend-sum", text: dayLabel(today()) + " · 지금 출근 중 " + nIn + "명 / " + rows.length + "명. 자기 이름 줄의 단추를 누르면 남습니다. 시각은 서버가 찍습니다." }),
      UI.note("attend-note", note, bad),
      el("div", { class: "scroll" }, [el("table", { class: "list attend-today", id: "attend-today" }, [
        el("thead", null, [el("tr", null, [el("th", { text: "이름" }), el("th", { text: "오늘" }), el("th", { text: "" })])]),
        el("tbody", null, body)])])];
  }

  function bind(node, obj, key) { node.value = obj[key] || ""; node.addEventListener("input", function () { obj[key] = node.value; }); node.addEventListener("change", function () { obj[key] = node.value; }); return node; }
  // 고치기 · 더하기 줄에서 읽은 값 → 서버에 보낼 값. 틀리면 글을 던진다.
  function shape(f) {
    if (!f.date || !f.tin) throw new Error("날짜와 출근 시각을 넣어 주세요.");
    var a = iso(f.date, f.tin), b = f.tout ? iso(f.date, f.tout) : null;
    if (b && b < a) b = new Date(new Date(b).getTime() + 86400000).toISOString();   // 퇴근이 출근보다 이르면 다음 날로 읽는다(자정을 넘긴 근무)
    return { work_date: f.date, in_at: a, out_at: b, note: (f.note || "").trim().slice(0, 200), edited: true };
  }
  function saveEdit(l) {
    var v; try { v = shape(edit); } catch (e) { say(fail(e), true); render(); return; }
    run(db.from("attend_log").update(v).eq("id", l.id), function () { editId = null; edit = null; say("고쳤습니다."); });
  }
  function saveAdd() {
    var v; try { if (!add.person) throw new Error("이름을 골라 주세요."); v = shape(add); } catch (e) { say(fail(e), true); render(); return; }
    v.person_id = +add.person;
    run(db.from("attend_log").insert(v), function () { add = null; say("줄을 더했습니다."); });
  }
  function form(f, pre) {
    return [
      UI.field("날짜", bind(el("input", { type: "date", id: pre + "-date" }), f, "date")),
      UI.field("출근", bind(el("input", { type: "time", id: pre + "-in" }), f, "tin")),
      UI.field("퇴근 (비우면 출근 중)", bind(el("input", { type: "time", id: pre + "-out" }), f, "tout")),
      UI.field("메모", bind(el("input", { type: "text", id: pre + "-note", maxlength: "200" }), f, "note"), "grow")];
  }
  function logView() {
    if (!logs || !people) return [el("p", { class: err ? "warn" : "hint", role: "status", text: err ? "불러오지 못했습니다: " + err : "불러오는 중입니다." })];
    var name = {}; people.forEach(function (p) { name[p.id] = p.name; });
    var sum = {}, open = 0;
    logs.forEach(function (l) {
      var s = sum[l.person_id] = sum[l.person_id] || { days: {}, min: 0, open: 0 };
      s.days[l.work_date] = 1;
      if (l.out_at) s.min += span(l.in_at, l.out_at); else if (l.work_date !== today()) { s.open++; open++; }
    });
    var mo = el("input", { type: "month", id: "attend-month", value: month, "aria-label": "달" });
    mo.addEventListener("change", function () { if (/^\d{4}-\d{2}$/.test(mo.value)) { month = mo.value; editId = null; logs = null; render(); load().then(render); } });
    var ids = Object.keys(sum).sort(function (a, b) { return String(name[a] || "").localeCompare(String(name[b] || ""), "ko"); });
    var sumTable = ids.length ? el("div", { class: "scroll" }, [el("table", { class: "list attend-sum", id: "attend-total" }, [
      el("thead", null, [el("tr", null, [el("th", { text: "이름" }), el("th", { text: "나온 날" }), el("th", { text: "일한 시간" }), el("th", { text: "퇴근 안 찍음" })])]),
      el("tbody", null, ids.map(function (id) {
        var s = sum[id];
        return el("tr", { id: "total-" + id }, [el("td", { text: name[id] || "(지워진 이름)" }), el("td", { class: "num", text: Object.keys(s.days).length + "일" }), el("td", { class: "num", text: hm(s.min) }), el("td", { class: s.open ? "num warn-ink" : "num", text: s.open ? s.open + "건" : "" })]);
      }))])]) : el("p", { class: "hint", id: "attend-none", text: "이 달에는 기록이 없습니다." });
    var lines = logs.slice().reverse().map(function (l) {
      if (editId === l.id) {
        return el("tr", { id: "log-" + l.id, class: "editing" }, [el("td", { colspan: "6" }, [
          el("div", { class: "row" }, [el("strong", { text: name[l.person_id] || "" })].concat(form(edit, "le")).concat([
            el("button", { type: "button", class: "primary", id: "le-save", disabled: busy, text: "저장", onclick: function () { saveEdit(l); } }),
            el("button", { type: "button", id: "le-cancel", text: "그만두기", onclick: function () { editId = null; edit = null; render(); } })]))])]);
      }
      var late = !l.out_at && l.work_date !== today();
      return el("tr", { id: "log-" + l.id }, [
        el("td", { text: dayLabel(l.work_date) }), el("td", { text: name[l.person_id] || "(지워진 이름)" }),
        el("td", { class: "num", text: kst(l.in_at).t }),
        el("td", { class: late ? "num warn-ink" : "num", text: l.out_at ? kst(l.out_at).t + (kst(l.out_at).d !== l.work_date ? " (다음 날)" : "") : late ? "안 찍음" : "출근 중" }),
        el("td", { class: "num", text: l.out_at ? hm(span(l.in_at, l.out_at)) : "" }),
        el("td", { class: "act" }, [
          el("span", { class: "hint", text: (l.edited ? "손으로 고침 " : "") + (l.note || "") }),
          el("button", { type: "button", class: "quiet", id: "log-edit-" + l.id, disabled: busy, text: "고치기", onclick: function () { editId = l.id; add = null; edit = { date: l.work_date, tin: kst(l.in_at).t, tout: l.out_at ? kst(l.out_at).t : "", note: l.note || "" }; render(); } }),
          UI.confirmButton("지우기", "정말 지우기", function () { run(db.from("attend_log").delete().eq("id", l.id), function () { say("줄을 지웠습니다."); }); }, { id: "log-del-" + l.id, disabled: busy, cls: "quiet own" })])]);
    });
    var sel = null;
    if (add) {
      sel = el("select", { id: "la-person" }, [el("option", { value: "", text: "이름 고르기" })].concat(people.filter(function (p) { return p.active; }).map(function (p) { return el("option", { value: String(p.id), text: p.name }); })));
      bind(sel, add, "person");
    }
    return [
      el("div", { class: "row between" }, [UI.field("달", mo), el("p", { class: open ? "warn" : "hint", id: "attend-open", text: open ? "퇴근을 안 찍은 줄이 " + open + "건 있습니다. 「고치기」로 퇴근 시각을 넣어 주세요." : "시각은 모두 한국 시각입니다." })]),
      UI.note("attend-note", note, bad),
      el("h3", { text: "사람별 합계" }), sumTable,
      el("div", { class: "row between" }, [el("h3", { text: "줄 " + logs.length }),
        add ? null : el("button", { type: "button", id: "log-add", disabled: busy, text: "빠진 줄 더하기", onclick: function () { add = { person: "", date: today(), tin: "", tout: "", note: "" }; editId = null; render(); } })]),
      add ? el("div", { class: "row", id: "log-add-form" }, [UI.field("이름", sel)].concat(form(add, "la")).concat([
        el("button", { type: "button", class: "primary", id: "la-save", disabled: busy, text: "더하기", onclick: saveAdd }),
        el("button", { type: "button", id: "la-cancel", text: "그만두기", onclick: function () { add = null; render(); } })])) : null,
      logs.length ? el("div", { class: "scroll" }, [el("table", { class: "list attend-log", id: "attend-log" }, [
        el("thead", null, [el("tr", null, [el("th", { text: "날짜" }), el("th", { text: "이름" }), el("th", { text: "출근" }), el("th", { text: "퇴근" }), el("th", { text: "일한 시간" }), el("th", { text: "" })])]),
        el("tbody", null, lines)])]) : null];
  }
  var shown = "";
  function render() {
    var keep = document.activeElement && document.activeElement.id;
    box.textContent = "";
    if (missing) { box.appendChild(UI.notReadyPanel("직원 출퇴근이")); return; }
    var t = tab();
    if (ctx.isOwner) box.appendChild(UI.tabs("attend", "출퇴근 보기", [["today", "오늘", "attend-tab-today"], ["log", "기록", "attend-tab-log", true]], t));
    box.appendChild(UI.section(t === "today" ? "오늘 출퇴근" : "출퇴근 기록", null, t === "today" ? todayView() : logView(), "attend-" + t + "-box"));
    var cv = t === "today" ? cheerView() : null; if (cv) { box.appendChild(cv); return; }
    var f = keep && document.getElementById(keep); if (f) f.focus();
  }
  function reload() { var t = tab(); if (t !== shown) { shown = t; note = ""; editId = null; add = null; } render(); load().then(render); }
  window.addEventListener("hashchange", function () { if (window.HanetteRoute.page() === "attend" && tab() !== shown) reload(); });
  reload();
  function dirty() { return busy || !!editId || !!add || !!cheer; }
  return { busy: dirty, show: function () { if (!dirty()) reload(); } };
});
