// 하네뜨 백오피스 · 내 메모(개인 메모장) — 머리 줄의 「개선메모」 왼쪽 단추. 계정마다 자기 글만 서버(my_notes)에 둔다(0015).
// 글은 브라우저 저장소에 두지 않는다(적던 글은 이 화면의 기억에만 · 새로 고치면 서버에서 다시 읽는다).
window.HanetteNotes = (function () {
  "use strict";
  var UI = window.HanetteUI, el = UI.el;
  var db = null, node = null;
  var st = { open: false, list: null, draft: "", busy: false, editId: null, editText: "", notReady: false, bad: "" };

  function when(iso) {
    var d = new Date(iso); if (isNaN(d)) return "";
    function two(n) { return (n < 10 ? "0" : "") + n; }
    return (d.getMonth() + 1) + "/" + d.getDate() + " " + two(d.getHours()) + ":" + two(d.getMinutes());
  }
  // 글 칸은 내용만큼 자란다(끝은 css 의 max-height · 그 뒤는 칸 안에서 스크롤)
  function grow(ta) { ta.style.height = "auto"; ta.style.height = (ta.scrollHeight + 2) + "px"; }
  function focusOn(id) { var t = document.getElementById(id); if (t) { t.focus(); grow(t); } }

  function load() {
    return db.from("my_notes").select("id, body, created_at, updated_at").order("created_at", { ascending: false }).then(UI.ok).then(function (rows) {
      st.notReady = false; st.bad = "";
      st.list = (rows || []).slice().sort(function (a, b) { return a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.id - a.id; });
    }, function (e) {
      st.notReady = UI.notReady(e); st.bad = st.notReady ? "" : "메모를 읽지 못했습니다: " + UI.fail(e); st.list = st.list || [];
    }).then(draw);
  }
  function open() { st.open = true; draw(); focusOn("note-text"); load().then(function () { if (st.editId == null) focusOn("note-text"); }); }
  function close() { if (!st.open) return; st.open = false; st.editId = null; st.editText = ""; draw(); }   // 적던 글(draft)은 남는다

  function save() {
    var t = st.draft.trim();
    if (!t) { focusOn("note-text"); return; }
    if (st.busy) return;
    st.busy = true; draw();
    db.from("my_notes").insert({ body: t }).then(UI.ok).then(function () {
      st.busy = false; st.draft = ""; draw(); focusOn("note-text"); load();
    }, function (e) {
      st.busy = false; draw(); focusOn("note-text"); UI.toast("메모를 저장하지 못했습니다: " + UI.fail(e), true);   // 적던 글은 그대로
    });
  }
  function saveEdit(id) {
    var t = st.editText.trim();
    if (!t) { focusOn("note-edit-" + id); return; }
    if (st.busy) return;
    st.busy = true; draw();
    db.from("my_notes").update({ body: t }).eq("id", id).then(UI.ok).then(function () {
      st.busy = false; st.editId = null; st.editText = ""; load();
    }, function (e) {
      st.busy = false; draw(); focusOn("note-edit-" + id); UI.toast("메모를 고치지 못했습니다: " + UI.fail(e), true);
    });
  }
  function remove(id) {
    db.from("my_notes").delete().eq("id", id).then(UI.ok).then(function () {
      if (st.editId === id) { st.editId = null; st.editText = ""; }
      load();
    }, function (e) { UI.toast("메모를 지우지 못했습니다: " + UI.fail(e), true); });
  }

  function row(n) {
    if (st.editId === n.id) {
      var ta = el("textarea", { id: "note-edit-" + n.id, rows: "2", maxlength: "4000", "aria-label": "메모 고치기" }); ta.value = st.editText;
      ta.addEventListener("input", function () { st.editText = ta.value; grow(ta); });
      ta.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveEdit(n.id); } });
      return el("li", { class: "note editing", id: "note-" + n.id }, [ta, el("div", { class: "row noteact" }, [
        el("button", { type: "button", class: "primary", id: "note-edit-save-" + n.id, disabled: st.busy, text: "저장", onclick: function () { saveEdit(n.id); } }),
        el("button", { type: "button", id: "note-edit-cancel-" + n.id, text: "취소", onclick: function () { st.editId = null; st.editText = ""; draw(); } })])]);
    }
    return el("li", { class: "note", id: "note-" + n.id }, [
      el("div", { class: "row between notehead" }, [el("span", { class: "hint", text: when(n.created_at) + (n.updated_at && n.updated_at !== n.created_at ? " · 고침" : "") }),
        el("span", { class: "row noteact" }, [
          el("button", { type: "button", class: "quiet", id: "note-fix-" + n.id, text: "고치기", onclick: function () { st.editId = n.id; st.editText = n.body; draw(); focusOn("note-edit-" + n.id); } }),
          UI.confirmButton("지우기", "정말 지우기", function () { remove(n.id); }, { id: "note-del-" + n.id, cls: "quiet" })])]),
      el("p", { class: "notebody", text: n.body })]);
  }

  function draw() {
    var host = document.querySelector("header > .row"), who = document.getElementById("who");
    if (node) { node.remove(); node = null; }
    if (!db || !host || !who) return;
    var kids = [el("button", { type: "button", class: "memo-fab", id: "note-fab", "aria-expanded": st.open ? "true" : "false", title: "내 메모 (나만 봅니다)", "aria-label": "내 메모",
      onclick: function () { if (st.open) close(); else open(); } }, [el("span", { text: "▤" }), el("span", { class: "lbl", text: " 내 메모" })])];
    if (st.open) {
      var body;
      if (st.notReady) body = [el("p", { class: "hint", id: "note-notready", text: "내 메모가 아직 서버에 준비되지 않았습니다." })];
      else {
        var ta = el("textarea", { id: "note-text", rows: "3", maxlength: "4000", placeholder: "적어 둘 것을 적어 주세요", "aria-label": "새 메모" }); ta.value = st.draft;
        ta.addEventListener("input", function () { st.draft = ta.value; grow(ta); });
        ta.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } });
        body = [ta,
          el("div", { class: "row" }, [el("button", { type: "button", class: "primary", id: "note-save", disabled: st.busy, text: st.busy ? "저장하는 중…" : "저장", onclick: save }),
            el("span", { class: "hint", text: "나만 봅니다 · 서버에 저장됩니다." })]),
          st.bad ? el("p", { class: "warn", id: "note-bad", role: "status", text: st.bad }) : null,
          st.list === null ? el("p", { class: "hint", id: "note-loading", text: "불러오는 중…" })
            : st.list.length ? el("ul", { class: "note-list", id: "note-list" }, st.list.map(row))
            : el("p", { class: "hint", id: "note-empty", text: "아직 적은 메모가 없습니다." })];
      }
      kids.push(el("div", { class: "memo-box note-box", id: "note-box", role: "dialog", "aria-label": "내 메모" }, [
        el("div", { class: "row between" }, [el("strong", { text: "내 메모" + (st.list && st.list.length ? " " + st.list.length : "") }),
          el("button", { type: "button", class: "quiet memo-x", id: "note-close", text: "×", title: "닫기", "aria-label": "닫기", onclick: close })])].concat(body)));
    }
    node = el("div", { class: "memo mynotes", id: "mynotes" }, kids);
    // 「개선메모」의 왼쪽: 그 묶음이 있으면 그 앞, 없으면(게시판이 닫힌 사람) 이름 단추 앞
    var after = null, c = host.querySelectorAll(".memo");
    for (var i = 0; i < c.length; i++) if (c[i].id !== "mynotes") { after = c[i]; break; }
    host.insertBefore(node, after || who);
    var g = node.querySelectorAll("textarea"); for (var k = 0; k < g.length; k++) grow(g[k]);
  }
  // 바깥을 누르면 닫는다(「개선메모」를 누르는 것도 바깥이다 → 둘이 같이 열리지 않는다). 적던 글은 남는다.
  document.addEventListener("pointerdown", function (e) { if (st.open && node && !node.contains(e.target)) close(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && st.open && node && node.contains(document.activeElement)) { if (st.editId != null) { st.editId = null; st.editText = ""; draw(); } else close(); } });

  // 셸이 머리 줄을 그릴 때 부른다. show = 구성원인가(아니면 단추를 뗀다 · 계정이 바뀌면 기억을 비운다).
  function mount(client, show, userKey) {
    if (mount.key !== userKey) { st = { open: false, list: null, draft: "", busy: false, editId: null, editText: "", notReady: false, bad: "" }; mount.key = userKey; }
    db = show ? client : null;
    draw();
  }
  return { mount: mount };
})();
