// 하네뜨 백오피스 · 개선사항 게시판 (기본은 관리자만)
// 단계(SQL 0022): 체크 칸을 길게 누르거나 그 옆의 상태 글을 누르면 미해결 · 진행중 · 보류를 아이콘으로 고른다. 짧게 누르면 앞과 같이 해결 완료.
// 글(제목 · 내용) → 댓글로 검토 → 해결 완료 표시. 글 제목을 누르면 내용과 댓글이 펼쳐진다. 화면 글자는 모두 textContent 로 넣는다.
window.HanetteUI.screen("board", "board", function (box, ctx) {
  "use strict";
  var db = ctx.db, opts = ctx;
  var UI = window.HanetteUI, el = UI.el, ok = UI.ok, fail = UI.fail;
  var posts = null, comments = {}, filter = "open", openId = null, editId = null, draft = { title: "", body: "" }, edit = { title: "", body: "" }, cdraft = {};
  var note = "", bad = false, err = "", missing = false, busy = false;
  var has22 = true, pickId = null;   // has22 = 서버에 단계 칸이 있는가 · pickId = 단계 고르개가 열린 글
  var STAGES = [["", "○", "미해결"], ["doing", "▶", "진행중"], ["hold", "Ⅱ", "보류"]];
  function stageOf(p) { return p.done ? null : STAGES.filter(function (x) { return x[0] === (p.stage || ""); })[0] || STAGES[0]; }
  function say(text, isBad) { note = text; bad = !!isBad; }
  function when(s) { if (!s) return ""; var d = new Date(s); if (isNaN(d)) return ""; function z(n) { return (n < 10 ? "0" : "") + n; } return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + " " + z(d.getHours()) + ":" + z(d.getMinutes()); }
  var fresh = UI.latest();
  function load() {
    var mine = fresh();
    return Promise.all([
      db.from("board_posts").select("id, title, body, done, done_at, author, created_at, stage").order("id", { ascending: false }).then(ok).then(function (r) { has22 = true; return r; }, function (e) {
        if (!/stage/.test(fail(e))) throw e;   // 단계 칸이 아직 없는 서버(SQL 0022 앞): 단계 없이 읽는다
        has22 = false; return db.from("board_posts").select("id, title, body, done, done_at, author, created_at").order("id", { ascending: false }).then(ok);
      }),
      db.from("board_comments").select("id, post_id, body, author, created_at").order("id").then(ok)
    ]).then(function (r) {
      if (!mine()) return;
      posts = r[0]; comments = {};
      r[1].forEach(function (c) { (comments[c.post_id] = comments[c.post_id] || []).push(c); });
      err = ""; missing = false;
    }, function (e) { if (!mine()) return; if (UI.notReady(e)) missing = true; else err = fail(e); });
  }
  // 77장(감사 12-16 · 71장 거짓 성공): 고치기는 바뀐 줄을 돌려받아 본다. 정책이 막으면 오류 없이 0 줄이 오므로, 0 줄이면 바뀌지 않았다고 알린다.
  var NOROW = "이 계정으로는 남의 글을 바꿀 수 없습니다. 글을 쓴 사람이나 관리자가 바꿔 주세요.";
  function run(q, done, mustHit) {
    busy = true; render();
    (mustHit ? q.select("id") : q).then(ok).then(function (d) { if (mustHit && !(d && d.length)) throw new Error(NOROW); return load(); }).then(function () { busy = false; done(); render(); },
      function (e) { busy = false; say("하지 못했습니다: " + (UI.rls(e) ? "이 계정으로는 할 수 없습니다." : fail(e)), true); render(); });
  }
  // 제목 칸은 없다. 메모의 첫 줄(60자까지)을 목록에 보이는 제목으로 쓴다.
  function titleOf(b) { var f = String(b || "").trim().split("\n")[0].trim(); return f.length > 60 ? f.slice(0, 60) + "…" : (f || "메모"); }
  function addPost() {
    var b = draft.body.trim(), t = titleOf(b);
    if (!b) { say("메모를 적어 주세요.", true); render(); return; }
    run(db.from("board_posts").insert({ title: t, body: b, done: false, author: opts.name || "" }), function () { draft = { title: "", body: "" }; filter = filter === "done" ? "open" : filter; say("글을 올렸습니다."); });
  }
  function setStage(p, st) {
    pickId = null;
    if ((p.stage || "") === st[0]) { render(); return; }
    run(db.from("board_posts").update({ stage: st[0] }).eq("id", p.id), function () { say("「" + p.title + "」 을(를) " + st[2] + "(으)로 표시했습니다."); }, true);
  }
  function setDone(p, v) {
    pickId = null;
    run(db.from("board_posts").update(has22 && v ? { done: v, done_at: new Date().toISOString(), stage: "" } : { done: v, done_at: v ? new Date().toISOString() : null }).eq("id", p.id), function () { say("「" + p.title + "」 을(를) " + (v ? "해결 완료로 표시했습니다." : "다시 미해결로 돌렸습니다.")); }, true);
  }
  function saveEdit(p) {
    var b = edit.body.trim(), t = titleOf(b);
    if (!b) { say("메모를 적어 주세요.", true); render(); return; }
    run(db.from("board_posts").update({ title: t, body: b }).eq("id", p.id), function () { editId = null; say("글을 고쳤습니다."); }, true);
  }
  function addComment(p) {
    var b = (cdraft[p.id] || "").trim();
    if (!b) { say("댓글 내용을 넣어 주세요.", true); render(); return; }
    run(db.from("board_comments").insert({ post_id: p.id, body: b, author: opts.name || "" }), function () { cdraft[p.id] = ""; note = ""; });
  }
  function bind(node, obj, key) { node.value = obj[key] || ""; node.addEventListener("input", function () { obj[key] = node.value; }); return node; }

  function postView(p) {
    var cs = comments[p.id] || [], isOpen = openId === p.id;
    var chk = el("input", { type: "checkbox", id: "post-done-" + p.id, "aria-label": p.title + " 해결 완료", disabled: busy }); chk.checked = p.done;
    chk.addEventListener("change", function () { setDone(p, chk.checked); });
    var st = stageOf(p), canPick = has22 && !p.done && !busy;
    // 길게 누르기(0.5초): 단계 고르개를 연다. 그 누름은 체크로 치지 않는다.
    var timer = null, held = false;
    function stop() { clearTimeout(timer); timer = null; }
    if (canPick) {
      chk.addEventListener("pointerdown", function () { held = false; stop(); timer = setTimeout(function () { held = true; pickId = p.id; render(); }, 500); });
      ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { chk.addEventListener(ev, stop); });
      chk.addEventListener("click", function (e) { if (held) { held = false; e.preventDefault(); } });
      chk.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    }
    var stateText = p.done ? "해결 완료" : st[2];
    var stateNode = canPick
      ? el("button", { type: "button", class: "state stage-" + (st[0] || "none"), id: "post-stage-" + p.id, "aria-haspopup": "true", "aria-expanded": pickId === p.id ? "true" : "false", title: "단계 고르기 (체크 칸을 길게 눌러도 됩니다)",
          onclick: function () { pickId = pickId === p.id ? null : p.id; render(); } }, [el("span", { class: "sticon", "aria-hidden": "true", text: st[1] }), el("span", { text: stateText })])
      : el("span", { class: p.done ? "state done" : "state stage-" + ((st && st[0]) || "none") }, [!p.done && has22 ? el("span", { class: "sticon", "aria-hidden": "true", text: st[1] }) : null, el("span", { text: stateText })]);
    var pick = canPick && pickId === p.id ? el("div", { class: "stpick", id: "stpick-" + p.id, role: "group", "aria-label": "단계 고르기" }, STAGES.map(function (x) {
      return el("button", { type: "button", id: "stage-" + p.id + "-" + (x[0] || "none"), class: "stage-" + (x[0] || "none") + (x[0] === st[0] ? " on" : ""), "aria-pressed": x[0] === st[0] ? "true" : "false", title: x[2], onclick: function () { setStage(p, x); } },
        [el("span", { class: "sticon", "aria-hidden": "true", text: x[1] }), el("span", { text: x[2] })]);
    })) : null;
    var head = el("div", { class: "bhead" }, [
      el("div", { class: "stwrap" }, [el("label", { class: "check" }, [chk]), stateNode, pick]),
      el("button", { type: "button", class: "btitle", id: "post-open-" + p.id, "aria-expanded": isOpen ? "true" : "false", text: p.title, onclick: function () { openId = isOpen ? null : p.id; editId = null; render(); } }),
      el("span", { class: "hint", text: (cs.length ? "댓글 " + cs.length + " · " : "") + (p.author ? p.author + " · " : "") + when(p.created_at) })]);
    if (!isOpen) return el("div", { class: "post" + (p.done ? " isdone" : ""), id: "post-" + p.id }, [head]);
    var body;
    if (editId === p.id) {
      body = el("div", { class: "bbody" }, [
        UI.field("메모", bind(el("textarea", { id: "pe-body", rows: "5", maxlength: "10000" }), edit, "body")),
        el("div", { class: "row" }, [el("button", { type: "button", class: "primary", id: "pe-save", disabled: busy, text: "고친 내용 저장", onclick: function () { saveEdit(p); } }),
          el("button", { type: "button", text: "그만두기", onclick: function () { editId = null; render(); } })])]);
    } else {
      body = el("div", { class: "bbody" }, [
        p.body ? el("p", { class: "btext", text: p.body }) : el("p", { class: "hint", text: "(내용 없음)" }),
        p.done && p.done_at ? el("p", { class: "hint", text: "해결 완료: " + when(p.done_at) }) : null,
        el("div", { class: "row" }, [
          el("button", { type: "button", id: "post-edit-" + p.id, text: "글 고치기", onclick: function () { editId = p.id; edit = { title: p.title, body: p.body || p.title }; render(); } }),
          opts.isOwner ? UI.confirmButton("글 지우기", "정말 지우기 (댓글도 함께)", function () { run(db.from("board_posts").delete().eq("id", p.id), function () { openId = null; say("글을 지웠습니다."); }); }, { id: "post-del-" + p.id, disabled: busy, cls: "quiet own" }) : null])]);
    }
    var list = el("div", { class: "cmts", id: "cmts-" + p.id }, cs.map(function (c) {
      return el("div", { class: "cmt" }, [el("p", { class: "btext", text: c.body }), el("span", { class: "hint", text: (c.author ? c.author + " · " : "") + when(c.created_at) })]);
    }));
    var ta = bind(el("textarea", { id: "cmt-new-" + p.id, rows: "2", maxlength: "5000", placeholder: "댓글 쓰기", "aria-label": "댓글 쓰기" }), cdraft, p.id);
    return el("div", { class: "post open" + (p.done ? " isdone" : ""), id: "post-" + p.id }, [head, body,
      el("h3", { text: "댓글 " + cs.length }), cs.length ? list : el("p", { class: "hint", text: "아직 댓글이 없습니다." }),
      el("div", { class: "cmtadd" }, [ta, el("button", { type: "button", class: "primary", id: "cmt-add-" + p.id, disabled: busy, text: "댓글 달기", onclick: function () { addComment(p); } })])]);
  }
  function render() {
    var keep = document.activeElement && document.activeElement.id;
    box.textContent = "";
    if (missing) { box.appendChild(UI.notReadyPanel("개선사항 게시판이")); return; }
    if (!posts) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: err ? "warn" : "hint", role: "status", text: err ? "불러오지 못했습니다: " + err : "불러오는 중입니다." })])); return; }
    var nOpen = posts.filter(function (p) { return !p.done; }).length, nDone = posts.length - nOpen;
    function nStage(k) { return posts.filter(function (p) { return !p.done && (p.stage || "") === k; }).length; }
    if (!has22 && (filter === "doing" || filter === "hold")) filter = "open";
    var shown = posts.filter(function (p) { return filter === "all" || (filter === "doing" || filter === "hold" ? !p.done && p.stage === filter : (filter === "done") === !!p.done); });
    var segs = [["open", "미해결 " + nOpen]].concat(has22 ? [["doing", "▶ 진행중 " + nStage("doing")], ["hold", "Ⅱ 보류 " + nStage("hold")]] : []).concat([["done", "해결 완료 " + nDone], ["all", "전체 " + posts.length]]);
    var seg = el("div", { class: "seg", role: "group", "aria-label": "보기" }, segs.map(function (f) {
      return el("button", { type: "button", id: "bfilter-" + f[0], class: filter === f[0] ? "on" : "", "aria-pressed": filter === f[0] ? "true" : "false", text: f[1], onclick: function () { filter = f[0]; render(); } });
    }));
    box.appendChild(el("section", { class: "panel" }, [
      el("h2", { text: "새 메모" }),
      UI.field("고쳤으면 하는 점 (어디서, 어떤 점이, 어떻게 되면 좋은지)", bind(el("textarea", { id: "post-body", rows: "4", maxlength: "10000" }), draft, "body")),
      el("div", { class: "row" }, [el("button", { type: "button", class: "primary", id: "post-add", disabled: busy, text: "메모 올리기", onclick: addPost })])]));
    box.appendChild(el("section", { class: "panel" }, [
      el("div", { class: "row between" }, [el("h2", { text: "글 목록" }), seg]),
      UI.note("board-note", note, bad),
      shown.length ? el("div", { class: "posts", id: "posts" }, shown.map(postView))
        : el("p", { class: "hint", id: "posts-empty", text: filter === "open" ? "미해결 글이 없습니다." : filter === "doing" ? "진행중인 글이 없습니다." : filter === "hold" ? "보류한 글이 없습니다." : filter === "done" ? "해결 완료한 글이 없습니다." : "아직 글이 없습니다." })]));
    var f = keep && document.getElementById(keep); if (f) f.focus();
  }
  render();
  load().then(render);
  // 적던 것: 새 글 · 고치는 글 · 적던 댓글
  function dirty() { return busy || !!editId || !!(draft.title.trim() || draft.body.trim()) || Object.keys(cdraft).some(function (k) { return !!String(cdraft[k] || "").trim(); }); }
  return { busy: dirty, show: function () { if (!dirty()) load().then(render); } };
});
