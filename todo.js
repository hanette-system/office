// 하네뜨 백오피스 · 할 일 · 달력 (docs/GENERAL-ORDERS-DESIGN.md §4 다 · 라)
// 사람이 적는 할 일(todos 표)과 주문에서 나온 일(포장 · 전달 · rpc gorder_tasks — 연락처 · 금액 없이 온다)을 한 목록으로 본다.
// 주문에서 나온 일은 여기서 못 바꾼다(주문 상태는 일반 주문 화면에서 바꾼다). 달력은 표가 없다: 그 달의 두 자료를 날마다 나눠 놓을 뿐이다.
// 날짜는 모두 현지 시각의 글자(YYYY-MM-DD)로 셈한다. 화면 글자는 모두 textContent 로 넣는다.
window.HanetteUI.screen("todo", "board todo", function (box, ctx) {
  "use strict";
  var db = ctx.db, opts = ctx;
  var UI = window.HanetteUI, el = UI.el, ok = UI.ok, fail = UI.fail;
  var todos = null, tasks = [], tasksReady = true, view = "list", hideDone = true;
  var draft = { title: "", day: "", at: "", who: "" }, editId = null, edit = { title: "", day: "", who: "" };
  var note = "", bad = false, err = "", missing = false, busy = false;
  var month = "", picked = "";   // 달력: 보고 있는 달(YYYY-MM) · 누른 날
  function say(text, isBad) { note = text; bad = !!isBad; }

  // 날짜 도우미(현지 시각)
  function z(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(d) { return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()); }
  function at(s) { var p = String(s).split("-"); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }
  function plus(s, n) { var d = at(s); d.setDate(d.getDate() + n); return ymd(d); }
  function today() { return ymd(new Date()); }
  var WD = ["일", "월", "화", "수", "목", "금", "토"];
  function nice(s) { var d = at(s); return (d.getMonth() + 1) + "/" + d.getDate() + " (" + WD[d.getDay()] + ")"; }
  function mon(s) { var d = at(s); return (d.getDay() + 6) % 7; }   // 월 = 0 … 일 = 6
  // 달력에 보이는 범위: 그 달 1일이 든 주의 월요일 ~ 말일이 든 주의 일요일
  function span(m) {
    var first = m + "-01", d = at(first); d.setMonth(d.getMonth() + 1); d.setDate(0);
    var last = ymd(d), from = plus(first, -mon(first)), to = plus(last, 6 - mon(last));
    return { from: from, to: to, first: first, last: last };
  }
  // 읽는 범위: 할 일 탭 = 지난 30일 ~ 앞 60일 · 달력 탭 = 그 달 격자(둘 다 100일 안)
  function range() {
    if (view === "cal") { var s = span(month); return [s.from, s.to]; }
    var t = today(); return [plus(t, -30), plus(t, 60)];
  }

  var fresh = UI.latest();
  function load() {
    var mine = fresh(), r = range();
    return Promise.all([
      db.from("todos").select("id, title, due_date, due_time, assignee, note, done, done_at, done_by, order_id, author, user_id, created_at").order("id", { ascending: true }).limit(2000).then(ok),
      // 주문에서 나온 일: 서버에 아직 없으면(준비 전) 빼고 할 일만 보인다
      db.rpc("gorder_tasks", { p_from: r[0], p_to: r[1] }).then(ok).then(function (rows) { return { ready: true, rows: rows || [] }; },
        function (e) { if (UI.notReady(e)) return { ready: false, rows: [] }; throw e; })])
      .then(function (x) { if (!mine()) return; todos = x[0] || []; tasks = x[1].rows; tasksReady = x[1].ready; err = ""; missing = false; },
        function (e) { if (!mine()) return; if (UI.notReady(e)) missing = true; else err = fail(e); });
  }
  function run(q, done) {
    busy = true; render();
    q.then(ok).then(function () { return load(); }).then(function () { busy = false; done(); render(); },
      function (e) { busy = false; say("하지 못했습니다: " + UI.why(e), true); load().then(render); });
  }

  // 한 목록으로: { key, kind("할 일" | "포장" | "전달"), day, at, title, sub, who, done, todo(원래 줄) }
  function all() {
    var out = (todos || []).map(function (t) {
      return { key: "t" + t.id, kind: "할 일", day: t.due_date || "", at: t.due_time || "", title: t.title, sub: t.note || "", who: t.assignee || "", done: !!t.done, todo: t };
    });
    tasks.forEach(function (k) {
      out.push({ key: "o" + k.order_id + k.kind, kind: k.kind, day: k.day || "", at: k.at || "", title: k.title || "(이름 없는 주문)", sub: k.items || "", who: "", done: k.status === "완료", status: k.status, todo: null });
    });
    out.sort(function (a, b) { return (a.day > b.day) - (a.day < b.day) || ((a.at || "99") > (b.at || "99")) - ((a.at || "99") < (b.at || "99")) || (a.key > b.key) - (a.key < b.key); });
    return out;
  }

  // 한 줄(할 일 탭과 달력의 그날 목록이 같이 쓴다). where = id 앞머리가 겹치지 않게 하는 글자
  function line(x, where) {
    var t = x.todo, id = "td-" + where + "-" + x.key;
    var tagCls = x.kind === "전달" ? "kind give" : x.kind === "포장" ? "kind pack" : "kind own";
    if (t && editId === t.id && where === "l") {
      var ti = el("input", { type: "text", id: "td-edit-title", maxlength: "200", "aria-label": "제목" }); ti.value = edit.title; ti.addEventListener("input", function () { edit.title = ti.value; });
      var di = el("input", { type: "date", id: "td-edit-day", "aria-label": "날" }); di.value = edit.day; di.addEventListener("input", function () { edit.day = di.value; });
      var wi = el("input", { type: "text", id: "td-edit-who", maxlength: "40", placeholder: "맡은 사람", "aria-label": "맡은 사람" }); wi.value = edit.who; wi.addEventListener("input", function () { edit.who = wi.value; });
      return el("div", { class: "tline editing", id: id }, [
        el("span", { class: "tcheck" }), el("span", { class: "ttime" }),
        el("div", { class: "tmain tedit" }, [ti, di, wi]),
        el("div", { class: "row tacts" }, [
          el("button", { type: "button", class: "primary", id: "td-edit-save", disabled: busy, text: "저장", onclick: function () {
            var v = edit.title.trim(); if (!v) { say("제목을 적어 주세요.", true); render(); return; }
            run(db.from("todos").update({ title: v, due_date: edit.day || null, assignee: edit.who.trim() }).eq("id", t.id).select("id"), function () { editId = null; say("고쳤습니다."); });
          } }),
          el("button", { type: "button", id: "td-edit-cancel", text: "그만두기", onclick: function () { editId = null; render(); } })])]);
    }
    var chk = null;
    if (t) {
      chk = el("input", { type: "checkbox", id: "td-done-" + where + "-" + t.id, "aria-label": x.title + " 끝냄", disabled: busy }); chk.checked = !!t.done;
      chk.addEventListener("change", function () { run(db.from("todos").update({ done: chk.checked }).eq("id", t.id).select("id"), function () { say(""); }); });
    }
    var canDel = t && (opts.isOwner || t.user_id === opts.userId);
    return el("div", { class: "tline" + (x.done ? " isdone" : ""), id: id }, [
      el("span", { class: "tcheck" }, [chk || el("span", { class: "tstate", text: x.status || "" })]),
      el("span", { class: "ttime", text: x.at || "" }),
      el("div", { class: "tmain" }, [
        el("div", { class: "ttitle" }, [el("span", { class: tagCls, text: x.kind }), el("span", { class: "tname", text: x.title })]),
        x.sub ? el("div", { class: "tsub", text: x.sub }) : null,
        t && t.done && t.done_by ? el("div", { class: "tsub", text: "끝냄 · " + t.done_by }) : null]),
      el("span", { class: "twho", text: x.who }),
      el("div", { class: "row tacts" }, t && where === "l" ? [
        el("button", { type: "button", id: "td-edit-" + t.id, disabled: busy, text: "고치기", onclick: function () { editId = t.id; edit = { title: t.title, day: t.due_date || "", who: t.assignee || "" }; render(); } }),
        canDel ? UI.confirmButton("지우기", "정말 지우기", function () { run(db.from("todos").delete().eq("id", t.id).select("id"), function () { say("「" + t.title + "」 을(를) 지웠습니다."); }); }, { id: "td-del-" + t.id, disabled: busy }) : null] : [])]);
  }

  function addRow() {
    function inp(type, id, key, ph, label, max) {
      var i = el("input", { type: type, id: id, placeholder: ph || null, maxlength: max || null, "aria-label": label }); i.value = draft[key];
      i.addEventListener("input", function () { draft[key] = i.value; }); return i;
    }
    function add() {
      var v = draft.title.trim(); if (!v) { say("할 일의 제목을 적어 주세요.", true); render(); return; }
      run(db.from("todos").insert({ title: v, due_date: draft.day || null, due_time: draft.at || "", assignee: draft.who.trim() }).select("id"), function () {
        say("「" + v + "」 을(를) 더했습니다."); draft = { title: "", day: draft.day, at: "", who: "" };
      });
    }
    var form = el("form", { class: "tadd", id: "td-add-form", onsubmit: function (e) { e.preventDefault(); if (!busy) add(); } }, [
      UI.field("할 일", inp("text", "td-title", "title", "예: 병 주문하기", "할 일", "200"), "grow"),
      UI.field("날", inp("date", "td-day", "day", null, "날")),
      UI.field("시각", inp("time", "td-time", "at", null, "시각")),
      UI.field("맡은 사람", inp("text", "td-who", "who", "비워도 됨", "맡은 사람", "40")),
      el("button", { type: "submit", class: "primary", id: "td-add", disabled: busy, text: "더하기" })]);
    return form;
  }

  function listView() {
    var t = today(), tm = plus(t, 1), wk = plus(t, 6 - mon(t));   // 이번 주 = 일요일까지
    var rows = all().filter(function (x) { return !hideDone || !x.done; });
    var groups = [["late", "지난 것", []], ["today", "오늘 · " + nice(t), []], ["tomorrow", "내일 · " + nice(tm), []], ["week", "이번 주", []], ["later", "그 뒤", []], ["none", "날 없음", []]];
    rows.forEach(function (x) {
      var g = !x.day ? 5 : x.day < t ? 0 : x.day === t ? 1 : x.day === tm ? 2 : x.day <= wk ? 3 : 4;
      if (g === 0 && x.done) return;   // 지난 것은 안 끝난 것만
      groups[g][2].push(x);
    });
    var hide = el("input", { type: "checkbox", id: "td-hide-done" }); hide.checked = hideDone;
    hide.addEventListener("change", function () { hideDone = hide.checked; render(); });
    var open = all().filter(function (x) { return !x.done; }).length;
    var kids = [
      UI.section("할 일 더하기", null, [addRow()], "td-add-box"),
      UI.note("td-note", note, bad),
      el("div", { class: "row between tbar" }, [
        el("span", { class: "hint", id: "td-count", text: "남은 일 " + open + "건" }),
        el("label", { class: "check" }, [hide, el("span", { text: "끝난 것 숨기기" })])]),
      tasksReady ? el("p", { class: "hint", id: "td-hint", text: "「포장」「전달」은 일반 주문에서 나온 일입니다. 상태는 일반 주문 화면에서 바꿉니다." })
        : el("p", { class: "hint", id: "td-noorders", text: "일반 주문이 아직 서버에 준비되지 않아, 적은 할 일만 보입니다." })];
    var any = false;
    groups.forEach(function (g) {
      if (!g[2].length) return; any = true;
      kids.push(UI.section(g[1], el("span", { class: "hint", text: g[2].length + "건" }), g[2].map(function (x) {
        return el("div", { class: "tday" }, [g[0] === "today" || g[0] === "tomorrow" || !x.day ? null : el("span", { class: "tdate", text: nice(x.day) }), line(x, "l")]);
      }), "td-group-" + g[0]));
    });
    if (!any) kids.push(el("p", { class: "hint", id: "td-empty", text: hideDone ? "남은 일이 없습니다." : "할 일이 없습니다." }));
    return kids;
  }

  function calView() {
    var s = span(month), t = today(), rows = all(), by = {};
    rows.forEach(function (x) { if (x.day) (by[x.day] = by[x.day] || []).push(x); });
    var d0 = at(s.first), head = d0.getFullYear() + "년 " + (d0.getMonth() + 1) + "월";
    function move(n) { var d = at(month + "-01"); d.setMonth(d.getMonth() + n); month = d.getFullYear() + "-" + z(d.getMonth() + 1); picked = ""; busy = true; render(); load().then(function () { busy = false; render(); }); }
    var bar = el("div", { class: "row between calbar" }, [
      el("h2", { id: "td-month", text: head }),
      el("div", { class: "row" }, [
        el("button", { type: "button", id: "td-prev", disabled: busy, text: "◀ 이전 달", onclick: function () { move(-1); } }),
        el("button", { type: "button", id: "td-now", disabled: busy, text: "오늘", onclick: function () { var m = today().slice(0, 7); picked = today(); if (m === month) { render(); return; } month = m; busy = true; render(); load().then(function () { busy = false; render(); }); } }),
        el("button", { type: "button", id: "td-next", disabled: busy, text: "다음 달 ▶", onclick: function () { move(1); } })])]);
    var grid = el("div", { class: "cal", id: "td-cal", role: "grid", "aria-label": head });
    ["월", "화", "수", "목", "금", "토", "일"].forEach(function (w) { grid.appendChild(el("div", { class: "calhead", role: "columnheader", text: w })); });
    for (var day = s.from; day <= s.to; day = plus(day, 1)) {
      (function (day) {
        var list = by[day] || [], n = { "전달": 0, "포장": 0, "할 일": 0 };
        list.forEach(function (x) { n[x.kind]++; });
        var cls = "calcell" + (day < s.first || day > s.last ? " out" : "") + (day === t ? " today" : "") + (day === picked ? " picked" : "");
        var label = nice(day) + (list.length ? " · " + list.length + "건" : "");
        var cell = el("button", { type: "button", class: cls, id: "td-day-" + day, "aria-label": label, "aria-pressed": day === picked ? "true" : "false", onclick: function () { picked = picked === day ? "" : day; render(); } }, [
          el("span", { class: "calnum", text: String(at(day).getDate()) }),
          el("span", { class: "callines" }, list.slice(0, 3).map(function (x) {
            return el("span", { class: "calline " + (x.kind === "전달" ? "give" : x.kind === "포장" ? "pack" : "own") + (x.done ? " isdone" : ""), text: (x.at ? x.at + " " : "") + x.title });
          }).concat(list.length > 3 ? [el("span", { class: "calmore", text: "+" + (list.length - 3) })] : [])),
          el("span", { class: "caldots" }, ["전달", "포장", "할 일"].map(function (k) {
            return n[k] ? el("span", { class: "caldot " + (k === "전달" ? "give" : k === "포장" ? "pack" : "own"), text: String(n[k]) }) : null;
          }))]);
        grid.appendChild(cell);
      })(day);
    }
    var legend = el("p", { class: "hint callegend" }, [
      el("span", { class: "kind give", text: "전달" }), el("span", { class: "kind pack", text: "포장" }), el("span", { class: "kind own", text: "할 일" }),
      el("span", { text: tasksReady ? "날을 누르면 그날의 목록이 아래에 보입니다." : "일반 주문이 아직 서버에 준비되지 않아, 적은 할 일만 보입니다." })]);
    var kids = [bar, UI.note("td-note", note, bad), grid, legend];
    if (picked) {
      var list = by[picked] || [];
      kids.push(UI.section(nice(picked), el("span", { class: "hint", text: list.length + "건" }),
        list.length ? list.map(function (x) { return line(x, "c"); }) : [el("p", { class: "hint", text: "이 날은 일이 없습니다." })], "td-daylist"));
    }
    return kids;
  }

  function render() {
    var was = view;
    view = window.HanetteRoute.tab("todo") === "cal" ? "cal" : "list";   // 화면 전환은 주소(#todo/cal)가 정한다
    if (!month) month = today().slice(0, 7);
    if (was !== view && todos) { was = view; note = ""; load().then(render); }   // 탭마다 읽는 범위가 다르다
    var keep = document.activeElement && document.activeElement.id;
    box.textContent = "";
    if (missing) { box.appendChild(UI.notReadyPanel("할 일 · 달력이")); return; }
    if (!todos) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: err ? "warn" : "hint", role: "status", text: err ? "불러오지 못했습니다: " + err : "불러오는 중입니다." })])); return; }
    var into = el("div", { class: "panel tabbody" }, view === "cal" ? calView() : listView());
    box.appendChild(el("div", { class: "tabwrap" }, [UI.tabs("todo", "할 일 · 달력 화면", [["list", "할 일", "tdview-list"], ["cal", "달력", "tdview-cal"]], view), into]));
    if (keep) { var k = document.getElementById(keep); if (k && k.focus) k.focus(); }
  }
  function dirty() { return !!(draft.title.trim() || editId !== null); }
  view = window.HanetteRoute.tab("todo") === "cal" ? "cal" : "list";
  month = today().slice(0, 7);
  render(); load().then(render);
  window.addEventListener("hashchange", function () { if (window.HanetteRoute.page() === "todo" && box.isConnected) render(); });
  return { busy: dirty, show: function () { if (!dirty()) { load().then(render); } } };
});
