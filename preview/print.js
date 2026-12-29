// 하네뜨 백오피스 · 매뉴얼 인쇄 (docs/SHELL-DESIGN.md 18장)
// 사진과 글을 1~8컷으로 적어 A4 세로 한 장으로 인쇄한다. 장은 서버 표(print_sheets)에, 사진은 Storage 의 비공개 통(print)에 둔다.
// 주소: #print = 목록 · #print/new = 새 장 · #print/<번호> = 장 고치기. 화면 글자는 모두 textContent 로 넣는다.
window.HanetteUI.screen("print", "print", function (box, ctx) {
  "use strict";
  var db = ctx.db;
  var UI = window.HanetteUI, el = UI.el, ok = UI.ok, fail = UI.fail;
  var BUCKET = "print", MAX = 8, TEXT_MAX = 300, FILE_MAX = 1000000;
  var NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;   // 통 안의 사진 이름(화면이 지은 꼴만 받는다)
  var list = null, prods = [], err = "", missing = false, busy = false, note = "", bad = false;
  // 열어 둔 장: { key: "new" | "<번호>", id, title, product_id, cuts: [{ photo(통 안의 이름), url(data: 주소), blob(아직 안 올린 사진), text }], saved(저장된 꼴), paths(저장된 사진 이름들) }
  var cur = null, loading = "", photoUrl = {};
  var paper = null, paperHome = null, watch = null;
  function say(text, isBad) { note = text; bad = !!isBad; }
  function day(s) { if (!s) return ""; var d = new Date(s); if (isNaN(d)) return ""; function z(n) { return (n < 10 ? "0" : "") + n; } return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()); }
  var sticky = false;   // 알림을 띄운 채 주소를 바꿀 때: 바로 다음 주소 바뀜에서는 알림을 지우지 않는다
  function go(tab) { var to = tab ? window.HanetteRoute.href("print", tab) : "#print"; if (location.hash !== to) { sticky = true; location.hash = to; } }
  function snap(c) { return JSON.stringify([c.title.trim(), c.product_id, c.cuts.map(function (x) { return [x.photo, x.blob ? 1 : 0, x.text]; })]); }
  function dirty() { return busy || (!!cur && snap(cur) !== cur.saved); }
  function prodName(id) { var p = prods.filter(function (x) { return x.id === id; })[0]; return p ? p.name : ""; }

  var fresh = UI.latest();
  function loadList() {
    var mine = fresh();
    return Promise.all([
      db.from("print_sheets").select("id, title, product_id, cuts, updated_at, updated_by").order("updated_at", { ascending: false }).then(ok),
      db.from("products").select("id, name").order("name").then(ok).catch(function () { return []; })   // 제품을 못 읽어도 장은 쓴다(제품 잇기만 빠진다)
    ]).then(function (r) {
      if (!mine()) return;
      list = r[0]; prods = r[1] || []; err = ""; missing = false;
    }, function (e) { if (!mine()) return; if (UI.notReady(e)) missing = true; else err = fail(e); });
  }

  // 사진: 받은 것을 data: 주소로 바꿔 쓴다(CSP 의 img-src 는 'self' 와 data: 뿐이다)
  function toUrl(blob) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(String(fr.result)); };
      fr.onerror = function () { rej(new Error("사진을 읽지 못했습니다.")); };
      fr.readAsDataURL(new Blob([blob], { type: "image/jpeg" }));
    });
  }
  function readPhoto(name) {
    if (photoUrl[name]) return Promise.resolve(photoUrl[name]);
    return db.storage.from(BUCKET).download(name).then(ok).then(toUrl).then(function (u) { photoUrl[name] = u; return u; });
  }
  function toBlob(url) {
    var bin = atob(url.slice(url.indexOf(",") + 1)), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: "image/jpeg" });
  }
  // 고른 사진을 긴 변 1600px 까지 줄여 JPEG 로 다시 그린다(크면 더 줄인다). 다시 그리는 동안 사진 속 덧정보(찍은 곳 등)는 떨어진다.
  function shrink(file) {
    return new Promise(function (res, rej) {
      if (!/^image\//.test(file.type || "")) { rej(new Error("사진 파일이 아닙니다.")); return; }
      var fr = new FileReader();
      fr.onerror = function () { rej(new Error("파일을 읽지 못했습니다.")); };
      fr.onload = function () {
        var im = new Image();
        im.onerror = function () { rej(new Error("이 사진은 열 수 없습니다. 다른 형식(JPG · PNG)으로 저장해 주세요.")); };
        im.onload = function () {
          var tries = [[1600, 0.82], [1600, 0.7], [1280, 0.7], [1024, 0.6]], out = null;
          for (var i = 0; i < tries.length; i++) {
            var k = Math.min(1, tries[i][0] / Math.max(im.naturalWidth, im.naturalHeight, 1));
            var c = document.createElement("canvas");
            c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
            var g = c.getContext("2d");
            g.fillStyle = UI.token("panel"); g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
            var url = c.toDataURL("image/jpeg", tries[i][1]);
            out = { url: url, blob: toBlob(url) };
            if (out.blob.size <= FILE_MAX) break;
          }
          if (out.blob.size > FILE_MAX) rej(new Error("사진이 너무 큽니다.")); else res(out);
        };
        im.src = String(fr.result);
      };
      fr.readAsDataURL(file);
    });
  }
  function newName() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID() + ".jpg";
    var b = crypto.getRandomValues(new Uint8Array(16)), h = Array.prototype.map.call(b, function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20) + ".jpg";
  }

  function blank() {
    var c = { key: "new", id: null, title: "", product_id: null, cuts: [{ photo: "", url: "", blob: null, text: "" }], paths: [] };
    c.saved = snap(c); return c;
  }
  function openSheet(key) {
    if (key === "new") { cur = blank(); return; }
    var id = Number(key);
    if (!(id > 0) || String(id) !== key) { say("그 장을 찾지 못했습니다.", true); go(""); return; }
    loading = key;
    db.from("print_sheets").select("id, title, product_id, cuts").eq("id", id).maybeSingle().then(ok).then(function (row) {
      if (loading !== key) return;
      loading = "";
      if (!row) { say("그 장을 찾지 못했습니다(지워졌을 수 있습니다).", true); go(""); render(); return; }
      var cuts = (Array.isArray(row.cuts) ? row.cuts : []).slice(0, MAX).map(function (x) {
        var p = x && typeof x.photo === "string" && NAME.test(x.photo) ? x.photo : "";
        return { photo: p, url: "", blob: null, text: String((x && x.text) || "").slice(0, TEXT_MAX) };
      });
      cur = { key: key, id: row.id, title: String(row.title || ""), product_id: row.product_id == null ? null : row.product_id, cuts: cuts, paths: cuts.map(function (x) { return x.photo; }).filter(Boolean) };
      cur.saved = snap(cur);
      var mineCur = cur;
      render();
      return Promise.all(cuts.map(function (x) {
        return x.photo ? readPhoto(x.photo).then(function (u) { x.url = u; }, function () { x.lost = true; }) : null;
      })).then(function () { if (cur === mineCur && box.isConnected) render(); });
    }).catch(function (e) {
      if (loading === key) loading = "";
      if (UI.notReady(e)) missing = true; else say("장을 불러오지 못했습니다: " + UI.why(e), true);
      if (!missing) go(""); render();
    });
  }

  function addPhoto(cut, file) {
    if (!file) return;
    busy = true; say("사진을 줄이는 중입니다."); render();
    shrink(file).then(function (o) {
      cut.blob = o.blob; cut.url = o.url; cut.photo = ""; cut.lost = false; busy = false; say(""); render();
    }, function (e) { busy = false; say("사진을 넣지 못했습니다: " + fail(e), true); render(); });
  }
  function save() {
    if (!cur || busy) return;
    var title = cur.title.trim();
    if (!title) { say("제목을 적어 주세요.", true); render(); return; }
    var keep = cur.cuts.filter(function (x) { return x.photo || x.blob || x.text.trim(); });
    if (!keep.length) { say("사진이나 글이 있는 컷을 하나 넣어 주세요.", true); render(); return; }
    cur.cuts = keep;
    var me = cur; busy = true; say("저장하는 중입니다."); render();
    // 사진 먼저 올리고(이름은 새로 짓는다) 그다음에 장을 적는다. 도중에 끊기면 장은 옛 모습 그대로다.
    var up = Promise.resolve();
    me.cuts.forEach(function (x) {
      if (!x.blob) return;
      up = up.then(function () {
        var name = newName();
        return db.storage.from(BUCKET).upload(name, x.blob, { contentType: "image/jpeg", upsert: false }).then(ok).then(function () { photoUrl[name] = x.url; x.photo = name; x.blob = null; });
      });
    });
    up.then(function () {
      var row = { title: title, product_id: me.product_id, cuts: me.cuts.map(function (x) { return { photo: x.photo, text: x.text.trim() }; }) };
      return me.id == null
        ? db.from("print_sheets").insert(row).select("id").single().then(ok)
        : db.from("print_sheets").update(row).eq("id", me.id).select("id").then(ok).then(function (rows) { if (!rows || !rows.length) throw new Error("이 계정으로는 할 수 없거나 장이 지워졌습니다."); return rows[0]; });
    }).then(function (r) {
      var now = me.cuts.map(function (x) { return x.photo; }).filter(Boolean);
      var gone = me.paths.filter(function (p) { return now.indexOf(p) < 0; });
      me.paths = now; me.title = title; me.cuts.forEach(function (x) { x.text = x.text.trim(); });
      var wasNew = me.id == null; me.id = r.id; me.key = String(r.id); me.saved = snap(me);
      if (gone.length) db.storage.from(BUCKET).remove(gone).then(function () {}, function () {});   // 안 쓰게 된 사진 지우기(못 지워도 장은 멀쩡하다)
      return loadList().then(function () {
        busy = false; say("저장했습니다.");
        if (wasNew && cur === me && window.HanetteRoute.tab("print") === "new") { sticky = true; location.replace(window.HanetteRoute.href("print", me.key)); } else render();
      });
    }).catch(function (e) { busy = false; say("저장하지 못했습니다: " + UI.why(e), true); render(); });
  }
  function removeSheet() {
    if (!cur || cur.id == null || busy) return;
    var me = cur; busy = true; render();
    db.from("print_sheets").delete().eq("id", me.id).select("id").then(ok).then(function (rows) {
      if (!rows || !rows.length) throw new Error("이 계정으로는 지울 수 없습니다(만든 사람이나 관리자만 지웁니다).");
      if (me.paths.length) db.storage.from(BUCKET).remove(me.paths).then(function () {}, function () {});
      cur = null;
      return loadList().then(function () { busy = false; say("「" + me.title + "」 장을 지웠습니다."); go(""); render(); });
    }).catch(function (e) { busy = false; say("지우지 못했습니다: " + UI.why(e), true); render(); });
  }

  // 종이 한 장(A4 세로). 컷 수에 따라 칸이 정해진다: 1~3 = 한 열 · 4~8 = 두 열(홀수면 마지막 컷이 두 칸).
  // 칸 안: 사진 위 · 글 아래. 3컷과 두 칸짜리 마지막 컷은 칸이 납작해서 사진 왼쪽 · 글 오른쪽.
  function buildPaper(c) {
    var cuts = c.cuts.filter(function (x) { return x.url || x.text.trim() || x.photo; }), n = cuts.length;
    var cols = n >= 4 ? 2 : 1, rows = cols === 2 ? Math.ceil(n / 2) : Math.max(n, 1);
    var grid = el("div", { class: "paper-grid cols" + cols + " rows" + rows }, cuts.map(function (x, i) {
      var span = cols === 2 && n % 2 === 1 && i === n - 1;
      var side = (cols === 1 && n === 3) || span;   // 옆으로 놓기(사진 왼쪽 · 글 오른쪽)는 칸이 납작할 때만
      var img = x.url ? el("img", { src: x.url, alt: "" }) : null;
      var cut = el("div", { class: "cut" + (side ? " side" : "") + (span ? " span" : "") }, [
        el("span", { class: "cut-no", text: String(i + 1) }),
        img ? el("div", { class: "cut-photo" }, [img]) : null,
        x.text.trim() ? el("p", { class: "cut-text", text: x.text.trim() }) : null]);
      if (img && x.text.trim()) { if (img.complete && img.naturalWidth) setTimeout(function () { best(cut, img); }, 0); else img.addEventListener("load", function () { best(cut, img); }); }
      return cut;
    }));
    return el("div", { class: "paper n" + n, id: "paper" }, [
      el("h1", { class: "paper-title", text: c.title.trim() || "제목" }),
      n ? grid : el("p", { class: "paper-empty", text: "사진이나 글을 넣으면 여기에 보입니다." })]);
  }
  // 사진이 가장 크게 보이는 놓기를 고른다: 위아래(사진 위 · 글 아래)와 옆으로(사진 왼쪽 · 글 오른쪽)를 사진의 가로세로 비로 견준다.
  // 세로 사진은 옆으로 놓을 때, 가로 사진은 위아래로 놓을 때 대개 더 크다. 옆으로 놓을 때 사진 칸 너비도 사진 비에 맞춘다(35~70%).
  function best(cut, img) {
    var ph = cut.querySelector(".cut-photo"), tx = cut.querySelector(".cut-text"); if (!ph || !tx || !img.naturalWidth) return;
    var cs = getComputedStyle(cut), W = cut.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), H = cut.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (W <= 0 || H <= 0) return;
    var a = img.naturalWidth / img.naturalHeight, gap = parseFloat(cs.rowGap) || 0;
    function shown(bw, bh) { if (bw <= 0 || bh <= 0) return 0; var w = Math.min(bw, bh * a); return w * (w / a); }
    cut.classList.remove("side"); ph.style.flexBasis = "";
    var stacked = shown(W, H - tx.offsetHeight - gap);
    var frac = Math.min(0.7, Math.max(0.35, (H * a) / W)), side = shown(W * frac, H);
    if (side > stacked * 1.05) { cut.classList.add("side"); ph.style.flexBasis = Math.round(frac * 100) + "%"; }
  }
  function fit() {
    if (!paper || !paperHome || paper.parentNode !== paperHome) return;
    var w = paperHome.clientWidth, full = paper.offsetWidth;
    if (w > 0 && full > 0) paper.style.transform = "scale(" + (w / full) + ")";
  }
  function drawPaper() {
    if (!paperHome || !cur) return;
    paper = buildPaper(cur);
    paperHome.textContent = ""; paperHome.appendChild(paper); fit();
  }
  // 인쇄: 종이를 문서 맨 바깥(#paper-out)으로 잠깐 옮기고, 인쇄가 끝나면 제자리에 돌려놓는다. 인쇄할 때는 그것만 보인다(css 의 html.paper-on).
  function beforePrint() {
    if (!box.isConnected || !cur || !paper || paper.parentNode !== paperHome) return;
    var out = el("div", { id: "paper-out" });
    paper.style.transform = ""; out.appendChild(paper); document.body.appendChild(out);
    document.documentElement.classList.add("paper-on");
  }
  function afterPrint() {
    var out = document.getElementById("paper-out");
    document.documentElement.classList.remove("paper-on");
    if (!out) return;
    if (paper && paper.parentNode === out && paperHome && paperHome.isConnected) { paperHome.appendChild(paper); fit(); }
    out.remove();
  }
  window.addEventListener("beforeprint", beforePrint);
  window.addEventListener("afterprint", afterPrint);
  function print() {
    if (!cur) return;
    if (!cur.cuts.some(function (x) { return x.url || x.text.trim(); })) { say("인쇄할 내용이 없습니다. 사진이나 글을 넣어 주세요.", true); render(); return; }
    window.print();
  }

  function listView() {
    var held = cur && dirty() ? el("div", { class: "notice row between", id: "print-held" }, [
      el("span", { text: "저장하지 않은 장이 있습니다: 「" + (cur.title.trim() || "제목 없음") + "」" }),
      el("span", { class: "row" }, [
        el("a", { class: "button primary", id: "print-resume", href: window.HanetteRoute.href("print", cur.key), text: "이어서 쓰기" }),
        UI.confirmButton("버리기", "정말 버리기", function () { cur = null; say(""); render(); }, { id: "print-drop" })])]) : null;
    var table = list.length ? el("div", { class: "scroll" }, [el("table", { class: "plain list", id: "print-table" }, [
      el("thead", null, [el("tr", null, ["제목", "이은 제품", "컷", "고친 날", "고친 사람"].map(function (h) { return el("th", { text: h }); }))]),
      el("tbody", null, list.map(function (s) {
        var n = Array.isArray(s.cuts) ? s.cuts.length : 0;
        return el("tr", null, [
          el("td", { class: "grow" }, [el("a", { class: "rowlink", id: "print-open-" + s.id, href: window.HanetteRoute.href("print", s.id), text: s.title })]),
          el("td", { text: s.product_id == null ? "—" : prodName(s.product_id) || "(안 보이는 제품)" }),
          el("td", { class: "num", text: n + "컷" }),
          el("td", { text: day(s.updated_at) }),
          el("td", { text: s.updated_by || "" })]);
      }))])])
      : el("p", { class: "hint", id: "print-empty", text: "아직 만든 장이 없습니다. 「새 장 만들기」를 눌러 시작해 주세요." });
    box.appendChild(el("div", { class: "printlist" }, [
      held,
      UI.note("print-note", note, bad),
      UI.section("인쇄 장 목록", el("a", { class: "button primary", id: "print-new", href: window.HanetteRoute.href("print", "new"), text: "새 장 만들기" }), [
        el("p", { class: "hint", text: "장을 누르면 고치고 인쇄할 수 있습니다. 제품에 이어 둔 장은 뒤에 업무 매뉴얼의 그 제품에서도 열리게 됩니다." }),
        table], "print-list")]));
  }
  function holdView(want) {
    box.appendChild(UI.section("저장하지 않은 장이 있습니다", null, [
      el("p", { text: "「" + (cur.title.trim() || "제목 없음") + "」 을(를) 고치던 중입니다. 먼저 저장하거나 버려 주세요." }),
      el("div", { class: "row" }, [
        el("a", { class: "button primary", id: "print-resume", href: window.HanetteRoute.href("print", cur.key), text: "이어서 쓰기" }),
        UI.confirmButton("버리고 열기", "정말 버리고 열기", function () { cur = null; say(""); render(); }, { id: "print-drop" })])], "print-hold"));
  }
  function cutView(x, i) {
    var id = "cut-" + (i + 1);
    var file = el("input", { type: "file", accept: "image/*", id: id + "-file", class: "filein", "aria-label": (i + 1) + "번 컷 사진" });
    file.addEventListener("change", function () { addPhoto(x, file.files && file.files[0]); });
    var text = el("textarea", { id: id + "-text", rows: "3", maxlength: String(TEXT_MAX), placeholder: "이 컷에서 할 일을 짧게 적어 주세요", "aria-label": (i + 1) + "번 컷 글" });
    text.value = x.text;
    text.addEventListener("input", function () { x.text = text.value; drawPaper(); });
    function move(d) { var j = i + d; if (j < 0 || j >= cur.cuts.length) return; cur.cuts.splice(i, 1); cur.cuts.splice(j, 0, x); render(); }
    return el("div", { class: "cutrow", id: id }, [
      el("div", { class: "cutrow-no", text: String(i + 1) }),
      el("div", { class: "cutrow-photo" }, [
        x.url ? el("img", { src: x.url, alt: (i + 1) + "번 컷 사진", id: id + "-thumb" }) : el("span", { class: "hint", text: x.lost ? "사진을 불러오지 못했습니다" : x.photo ? "사진 불러오는 중" : "사진 없음" }),
        el("label", { class: "button", for: id + "-file", text: x.url || x.photo ? "사진 바꾸기" : "사진 넣기" }), file,
        x.url || x.photo ? el("button", { type: "button", class: "quiet", id: id + "-nophoto", disabled: busy, text: "사진 빼기", onclick: function () { x.photo = ""; x.url = ""; x.blob = null; x.lost = false; render(); } }) : null]),
      el("div", { class: "cutrow-text" }, [text]),
      el("div", { class: "cutrow-acts" }, [
        el("button", { type: "button", id: id + "-up", disabled: busy || i === 0, "aria-label": (i + 1) + "번 컷 위로", text: "↑", onclick: function () { move(-1); } }),
        el("button", { type: "button", id: id + "-down", disabled: busy || i === cur.cuts.length - 1, "aria-label": (i + 1) + "번 컷 아래로", text: "↓", onclick: function () { move(1); } }),
        el("button", { type: "button", class: "quiet", id: id + "-del", disabled: busy, text: "컷 지우기", onclick: function () { cur.cuts.splice(i, 1); render(); } })])]);
  }
  function editView() {
    var title = el("input", { type: "text", id: "print-title", maxlength: "100", placeholder: "예: 병 세척 순서" });
    title.value = cur.title;
    title.addEventListener("input", function () { cur.title = title.value; drawPaper(); });
    var prod = el("select", { id: "print-product" }, [el("option", { value: "", text: "이어 두지 않음" })].concat(prods.map(function (p) { return el("option", { value: String(p.id), text: p.name }); })));
    if (cur.product_id != null && !prodName(cur.product_id)) prod.appendChild(el("option", { value: String(cur.product_id), text: "(안 보이는 제품)" }));
    prod.value = cur.product_id == null ? "" : String(cur.product_id);
    prod.addEventListener("change", function () { cur.product_id = prod.value === "" ? null : Number(prod.value); });
    paperHome = el("div", { class: "paperview", id: "paperview" });
    box.appendChild(el("div", { class: "printedit" }, [
      el("div", { class: "printform" }, [
        el("div", { class: "row between printbar" }, [
          el("a", { class: "button", id: "print-back", href: "#print", text: "← 목록으로" }),
          el("span", { class: "row" }, [
            el("button", { type: "button", class: "primary", id: "print-save", disabled: busy, text: "저장", onclick: save }),
            el("button", { type: "button", id: "print-go", disabled: busy, text: "인쇄", onclick: print })])]),
        UI.note("print-note", note, bad),
        UI.section(cur.id == null ? "새 장" : "장 고치기", null, [
          UI.field("제목 (종이 맨 위에 크게 찍힙니다)", title, "wide"),
          UI.field("이을 제품 (없으면 비워 두세요)", prod)], "print-head"),
        UI.section("컷 " + cur.cuts.length + " / " + MAX, el("button", { type: "button", id: "cut-add", disabled: busy || cur.cuts.length >= MAX, text: "컷 더하기", onclick: function () { cur.cuts.push({ photo: "", url: "", blob: null, text: "" }); render(); } }), [
          el("p", { class: "hint", text: "컷 수에 맞춰 종이 배치가 저절로 정해집니다. 사진에 사람 얼굴이나 주문서 · 송장이 찍히지 않게 해 주세요." })
        ].concat(cur.cuts.map(cutView)), "print-cuts"),
        cur.id != null ? el("div", { class: "row" }, [UI.confirmButton("이 장 지우기", "정말 지우기", removeSheet, { id: "print-del", disabled: busy })]) : null]),
      el("div", { class: "printside" }, [UI.section("미리보기 (A4 세로)", null, [paperHome], "print-preview")])]));
    drawPaper();
    if (watch) watch.disconnect();
    if (window.ResizeObserver) { watch = new ResizeObserver(fit); watch.observe(paperHome); }
  }
  function render() {
    var want = window.HanetteRoute.tab("print");
    var keep = document.activeElement && document.activeElement.id;
    box.textContent = ""; paperHome = null; paper = null;
    if (missing) { box.appendChild(UI.notReadyPanel("매뉴얼 인쇄가")); return; }
    if (!list) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: err ? "warn" : "hint", role: "status", text: err ? "불러오지 못했습니다: " + err : "불러오는 중입니다." })])); return; }
    if (cur && cur.key !== want) {
      if (!dirty()) cur = null;
      else if (want !== "") { holdView(want); return; }
    }
    if (want === "") { listView(); return; }
    if (!cur) {
      if (loading !== want) openSheet(want);
      if (!cur) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: "hint", role: "status", text: "불러오는 중입니다." })])); return; }
    }
    editView();
    var f = keep && document.getElementById(keep); if (f) f.focus();
  }
  window.addEventListener("hashchange", function () { if (box.isConnected) { if (!busy && !sticky) note = ""; sticky = false; render(); } });
  render();
  loadList().then(render);
  return { busy: dirty, show: function () { if (!dirty()) loadList().then(render); else render(); } };
});
