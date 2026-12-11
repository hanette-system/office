// 하네뜨 백오피스 · 개선사항 게시판 (기본은 관리자만)
// 글(제목 · 내용) → 댓글로 검토 → 해결 완료 표시. 글 제목을 누르면 내용과 댓글이 펼쳐진다. 화면 글자는 모두 textContent 로 넣는다.
window.HanetteBoard = function (box, db, opts) {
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
  var posts = null, comments = {}, filter = "open", openId = null, editId = null, draft = { title: "", body: "" }, edit = { title: "", body: "" }, cdraft = {};
  var note = "", bad = false, err = "", missing = false, busy = false, armed = null;
  function ok(r) { if (r.error) throw r.error; return r.data; }
  function fail(e) { return e && e.message ? e.message : String(e); }
  function say(text, isBad) { note = text; bad = !!isBad; }
  function when(s) { if (!s) return ""; var d = new Date(s); if (isNaN(d)) return ""; function z(n) { return (n < 10 ? "0" : "") + n; } return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + " " + z(d.getHours()) + ":" + z(d.getMinutes()); }
  function load() {
    return Promise.all([
      db.from("board_posts").select("id, title, body, done, done_at, author, created_at").order("id", { ascending: false }).then(ok),
      db.from("board_comments").select("id, post_id, body, author, created_at").order("id").then(ok)
    ]).then(function (r) {
      posts = r[0]; comments = {};
      r[1].forEach(function (c) { (comments[c.post_id] = comments[c.post_id] || []).push(c); });
      err = ""; missing = false;
    }, function (e) { var m = fail(e); if (/Could not find|does not exist|schema cache/i.test(m)) missing = true; else err = m; });
  }
  function run(q, done) {
    busy = true; render();
    q.then(ok).then(function () { return load(); }).then(function () { busy = false; done(); render(); },
      function (e) { busy = false; say("하지 못했습니다: " + (/row-level security/i.test(fail(e)) ? "이 계정으로는 할 수 없습니다." : fail(e)), true); render(); });
  }
  function addPost() {
    var t = draft.title.trim(), b = draft.body.trim();
    if (!t) { say("제목을 넣어 주세요.", true); render(); return; }
    run(db.from("board_posts").insert({ title: t, body: b, done: false, author: opts.name || "" }), function () { draft = { title: "", body: "" }; filter = filter === "done" ? "open" : filter; say("글을 올렸습니다."); });
  }
  function setDone(p, v) {
    run(db.from("board_posts").update({ done: v, done_at: v ? new Date().toISOString() : null }).eq("id", p.id), function () { say("「" + p.title + "」 을(를) " + (v ? "해결 완료로 표시했습니다." : "다시 미해결로 돌렸습니다.")); });
  }
  function saveEdit(p) {
    var t = edit.title.trim();
    if (!t) { say("제목을 넣어 주세요.", true); render(); return; }
    run(db.from("board_posts").update({ title: t, body: edit.body.trim() }).eq("id", p.id), function () { editId = null; say("글을 고쳤습니다."); });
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
    var head = el("div", { class: "bhead" }, [
      el("label", { class: "check" }, [chk, el("span", { class: p.done ? "state done" : "state", text: p.done ? "해결 완료" : "미해결" })]),
      el("button", { type: "button", class: "btitle", id: "post-open-" + p.id, "aria-expanded": isOpen ? "true" : "false", text: p.title, onclick: function () { openId = isOpen ? null : p.id; editId = null; armed = null; render(); } }),
      el("span", { class: "hint", text: (cs.length ? "댓글 " + cs.length + " · " : "") + (p.author ? p.author + " · " : "") + when(p.created_at) })]);
    if (!isOpen) return el("div", { class: "post" + (p.done ? " isdone" : ""), id: "post-" + p.id }, [head]);
    var body;
    if (editId === p.id) {
      body = el("div", { class: "bbody" }, [
        el("div", { class: "field" }, [el("label", { for: "pe-title", text: "제목" }), bind(el("input", { type: "text", id: "pe-title", maxlength: "200" }), edit, "title")]),
        el("div", { class: "field" }, [el("label", { for: "pe-body", text: "내용" }), bind(el("textarea", { id: "pe-body", rows: "5", maxlength: "10000" }), edit, "body")]),
        el("div", { class: "row" }, [el("button", { type: "button", class: "primary", id: "pe-save", disabled: busy, text: "고친 내용 저장", onclick: function () { saveEdit(p); } }),
          el("button", { type: "button", text: "그만두기", onclick: function () { editId = null; render(); } })])]);
    } else {
      body = el("div", { class: "bbody" }, [
        p.body ? el("p", { class: "btext", text: p.body }) : el("p", { class: "hint", text: "(내용 없음)" }),
        p.done && p.done_at ? el("p", { class: "hint", text: "해결 완료: " + when(p.done_at) }) : null,
        el("div", { class: "row" }, [
          el("button", { type: "button", id: "post-edit-" + p.id, text: "글 고치기", onclick: function () { editId = p.id; edit = { title: p.title, body: p.body }; render(); } }),
          opts.isOwner ? el("button", { type: "button", id: "post-del-" + p.id, class: armed === p.id ? "armed" : "quiet", disabled: busy, text: armed === p.id ? "정말 지우기 (댓글도 함께)" : "글 지우기",
            onclick: function () { if (armed !== p.id) { armed = p.id; render(); return; } armed = null; run(db.from("board_posts").delete().eq("id", p.id), function () { openId = null; say("글을 지웠습니다."); }); } }) : null])]);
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
    if (missing) { box.appendChild(el("section", { class: "panel" }, [el("h2", { text: "개선사항 게시판이 아직 서버에 준비되지 않았습니다" }), el("p", { class: "hint", text: "서버 준비(SQL)를 마친 뒤에 쓸 수 있습니다." })])); return; }
    if (!posts) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: err ? "warn" : "hint", role: "status", text: err ? "불러오지 못했습니다: " + err : "불러오는 중입니다." })])); return; }
    var nOpen = posts.filter(function (p) { return !p.done; }).length, nDone = posts.length - nOpen;
    var shown = posts.filter(function (p) { return filter === "all" || (filter === "done") === !!p.done; });
    var seg = el("div", { class: "seg", role: "group", "aria-label": "보기" }, [["open", "미해결 " + nOpen], ["done", "해결 완료 " + nDone], ["all", "전체 " + posts.length]].map(function (f) {
      return el("button", { type: "button", id: "bfilter-" + f[0], class: filter === f[0] ? "on" : "", "aria-pressed": filter === f[0] ? "true" : "false", text: f[1], onclick: function () { filter = f[0]; render(); } });
    }));
    box.appendChild(el("section", { class: "panel" }, [
      el("h2", { text: "새 글" }),
      el("div", { class: "field" }, [el("label", { for: "post-title", text: "제목 (무엇을 고쳐야 하는지 한 줄로)" }), bind(el("input", { type: "text", id: "post-title", maxlength: "200" }), draft, "title")]),
      el("div", { class: "field" }, [el("label", { for: "post-body", text: "내용 (어디서, 어떤 점이, 어떻게 되면 좋은지)" }), bind(el("textarea", { id: "post-body", rows: "4", maxlength: "10000" }), draft, "body")]),
      el("div", { class: "row" }, [el("button", { type: "button", class: "primary", id: "post-add", disabled: busy, text: "글 올리기", onclick: addPost })])]));
    box.appendChild(el("section", { class: "panel" }, [
      el("div", { class: "row between" }, [el("h2", { text: "글 목록" }), seg]),
      note ? el("p", { class: bad ? "warn" : "notice", role: "status", id: "board-note", text: note }) : null,
      shown.length ? el("div", { class: "posts", id: "posts" }, shown.map(postView))
        : el("p", { class: "hint", id: "posts-empty", text: filter === "open" ? "미해결 글이 없습니다." : filter === "done" ? "해결 완료한 글이 없습니다." : "아직 글이 없습니다." })]));
    var f = keep && document.getElementById(keep); if (f) f.focus();
  }
  render();
  load().then(render);
};
