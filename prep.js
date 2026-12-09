// 하네뜨 오피스 · 발송 준비표 (주문 취합 화면의 셋째 탭. 따로 된 페이지가 아니다 · orders.js 가 탭 안에 붙인다)
// 서버에 저장된 한 발송일의 주문을 제품 낱개 수량·소비기한·박스 수로 모아 보여 주고, 그림으로 복사한다.
// 제품 이름·일수는 서버에서 받는다(이 파일에 두지 않는다). 고객 정보는 읽지 않는다.
window.HanettePrep = function (app, API) {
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
  // 박스 한 묶음에 든 장수(기존 수량 취합 시트의 묶음변환 나눗셈 그대로)
  var BUNDLE = { "2kg": 28, "5kg-1": 24, "5kg-2": 12, "10kg": 10, "20kg": 5 };
  var DAYS = ["일", "월", "화", "수", "목", "금", "토"];
  var MEMO = "* 이번 주 제품 외 제품은 대표님 주문 건입니다.\n* 제품 준비는 대표님께 문의";
  function fail(e) { return e && e.message ? e.message : String(e); }
  function addDays(date, n) { var d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dayName(date) { return DAYS[new Date(date + "T00:00:00Z").getUTCDay()]; }
  // 이 브라우저에만 남기는 것: 스티커 표시(제품별) · 발송일별로 고친 소비기한·사은품 수·메모. 고객 정보는 없다.
  function recall(key, fallback) { try { var v = JSON.parse(localStorage.getItem(key)); return v && typeof v === "object" ? v : fallback; } catch (e) { return fallback; } }
  function keep(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 저장 못 해도 화면은 그대로 쓴다 */ } }

  var batches = null, cur = null, data = null, note = "", bad = false, busy = false;
  var sortBy = "product", hideZero = false;
  var sticker = recall("hanette-prep-sticker", {}), extra = null;

  function loadExtra() {
    extra = recall("hanette-prep-" + cur.ship_date, {});
    extra.exp = extra.exp || {}; extra.gifts = extra.gifts || [["[작은]", 0], ["[마음]", 0]];
    if (typeof extra.memo !== "string") extra.memo = MEMO;
  }
  // 잠깐 떴다 사라지는 안내(화면 아래). 캡처 결과처럼 그때만 알면 되는 것에 쓴다.
  var toastTimer = null;
  function toast(text, isBad) {
    var old = document.getElementById("toast"); if (old) old.remove();
    document.body.appendChild(el("div", { id: "toast", class: "toast" + (isBad ? " bad" : ""), role: "status", text: text }));
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { var t = document.getElementById("toast"); if (t) t.remove(); }, isBad ? 8000 : 4500);
  }
  function saveExtra() { keep("hanette-prep-" + cur.ship_date, extra); }

  // 화면과 그림이 같이 쓰는 표의 내용
  function model() {
    var rows = data.products.map(function (p) {
      var qty = data.counts[p.name] || 0;
      var auto = p.shelf_days == null ? "" : addDays(cur.ship_date, p.shelf_days);
      var exp = p.name in extra.exp ? extra.exp[p.name] : auto;
      return { name: p.name, qty: qty, exp: exp, auto: auto, sticker: !!sticker[p.name], listed: p.shelf_days != null };
    }).filter(function (r) { return hideZero ? r.qty > 0 : (r.qty > 0 || r.listed); });
    if (sortBy === "expiry") {
      var isDate = function (v) { return /^\d{4}-\d{2}-\d{2}$/.test(v); };
      rows = rows.map(function (r, i) { return [r, i]; }).sort(function (a, b) {
        // 「완」(날짜가 이미 찍힌 제품)은 스탬프를 맞출 때 볼 필요가 없으니 맨 아래로
        var x = a[0].sticker ? "9999-99" : isDate(a[0].exp) ? a[0].exp : "9999", y = b[0].sticker ? "9999-99" : isDate(b[0].exp) ? b[0].exp : "9999";
        return x < y ? -1 : x > y ? 1 : a[1] - b[1];
      }).map(function (p) { return p[0]; });
    }
    var boxes = data.boxes.map(function (b) {
      var n = data.boxCount[b] || 0;
      return { box: b, qty: n, bundle: BUNDLE[b] ? (Math.round(n / BUNDLE[b] * 10) / 10).toFixed(1) : "" };
    });
    // 스탬프로 찍을 날짜: 오늘 나가는 제품 가운데 「완」이 아닌 것을 소비기한별로 묶는다
    var byDate = {}, done = [];
    rows.forEach(function (r) { if (r.qty <= 0) return; if (r.sticker) { done.push(r.name); return; } var k = r.exp || "날짜 없음"; (byDate[k] = byDate[k] || []).push(r.name); });
    var stamps = Object.keys(byDate).sort().map(function (k) { return [k, byDate[k]]; });
    var foot = stamps.map(function (p) { return "스탬프 " + p[0] + (/^\d{4}-\d{2}-\d{2}$/.test(p[0]) ? " (" + dayName(p[0]) + ")" : "") + " : " + p[1].join(", "); });
    if (done.length) foot.push("완(날짜 이미 찍힘, 스탬프에서 뺌) : " + done.join(", "));
    Object.keys(data.boxCount).forEach(function (b) { if (data.boxes.indexOf(b) < 0) boxes.push({ box: b || "(박스 없음)", qty: data.boxCount[b], bundle: "" }); });
    return {
      title: cur.ship_date + " (" + dayName(cur.ship_date) + ") 발송 준비표",
      sub: "주문 " + data.orders + "건" + (sortBy === "expiry" ? " · 소비기한 빠른 순" : ""),
      rows: rows, boxes: boxes, boxTotal: boxes.reduce(function (n, b) { return n + b.qty; }, 0),
      gifts: giftRows().filter(function (g) { return g[0]; }).map(function (g) { return [g[0], g[1] + g[2]]; }), stamps: stamps, done: done, foot: foot, memo: extra.memo.split("\n").filter(function (l) { return l.trim(); })
    };
  }

  // 사은품 줄: [이름, 서버에서 센 수(네이버 주문은 저장할 때 정해진다), 손으로 더한 수]
  function giftRows() {
    var auto = data.giftCount || {}, rows = extra.gifts.map(function (g) { return [g[0], auto[g[0]] || 0, g[1]]; });
    Object.keys(auto).forEach(function (k) { if (!extra.gifts.some(function (g) { return g[0] === k; })) rows.push([k, auto[k], 0]); });
    return rows;
  }

  /* ---------- 그림 만들기 ---------- */
  function paint(m) {
    var S = 2, PAD = 24, RH = 34, HH = 36, W1 = [150, 70, 130, 70], W2 = [120, 70, 90], GAP = 28;
    var leftW = W1.reduce(function (a, b) { return a + b; }, 0), rightW = W2.reduce(function (a, b) { return a + b; }, 0);
    var top = PAD + 64, leftH = HH + m.rows.length * RH;
    var rightH = (m.gifts.length ? HH + m.gifts.length * RH + 20 : 0) + HH + (m.boxes.length + 1) * RH;
    var feet = m.foot.concat(m.memo), memoH = feet.length ? 16 + feet.length * 22 : 0;
    var W = PAD * 2 + leftW + GAP + rightW, H = top + Math.max(leftH, rightH) + memoH + PAD;
    var c = document.createElement("canvas"); c.width = W * S; c.height = H * S;
    var g = c.getContext("2d"); g.scale(S, S);
    var FONT = '"Gmarket Sans", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    function font(px, bold) { g.font = (bold ? "700 " : "500 ") + px + "px " + FONT; }
    function text(t, x, y, w, align, color) {
      g.fillStyle = color || "#1b2926"; g.textBaseline = "middle"; g.textAlign = align || "center";
      g.fillText(String(t), align === "left" ? x + 10 : align === "right" ? x + w - 12 : x + w / 2, y, w - 12);
    }
    function grid(x, y, widths, heads, lines) {
      var w = widths.reduce(function (a, b) { return a + b; }, 0), cx = x;
      g.fillStyle = "#1f4d43"; g.fillRect(x, y, w, HH); font(14, true);
      heads.forEach(function (h, i) { text(h, cx, y + HH / 2 + 1, widths[i], "center", "#ffffff"); cx += widths[i]; });
      lines.forEach(function (ln, r) {
        var ry = y + HH + r * RH; cx = x;
        g.fillStyle = ln.fill || "#ffffff"; g.fillRect(x, ry, w, RH);
        ln.cells.forEach(function (cell, i) { font(cell.size || 15, cell.bold); text(cell.t, cx, ry + RH / 2 + 1, widths[i], cell.align, cell.color); cx += widths[i]; });
      });
      g.strokeStyle = "#b9c4c0"; g.lineWidth = 1;
      for (var r = 0; r <= lines.length + 1; r++) { var ly = Math.round(y + (r === 0 ? 0 : HH + (r - 1) * RH)) + 0.5; g.beginPath(); g.moveTo(x, ly); g.lineTo(x + w, ly); g.stroke(); }
      cx = x; [0].concat(widths).forEach(function (wd) { cx += wd; g.beginPath(); g.moveTo(Math.round(cx) + 0.5, y); g.lineTo(Math.round(cx) + 0.5, y + HH + lines.length * RH); g.stroke(); });
      return y + HH + lines.length * RH;
    }
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, H);
    font(22, true); text(m.title, PAD - 10, PAD + 16, W, "left");
    font(13, false); text(m.sub, PAD - 10, PAD + 44, W, "left", "#5d6b67");
    grid(PAD, top, W1, ["제품", "수량", "소비기한", "완"], m.rows.map(function (r) {
      var on = r.qty > 0, ink = on ? "#1b2926" : "#a3aeaa";
      return { fill: on ? "#fff6d8" : "#ffffff", cells: [
        { t: r.name, bold: on, align: "left", color: ink }, { t: r.qty, bold: on, size: 17, align: "right", color: ink },
        { t: r.exp || "-", bold: on, color: ink }, { t: r.sticker ? "완" : "", color: ink }] };
    }));
    var rx = PAD + leftW + GAP, ry = top;
    if (m.gifts.length) ry = grid(rx, ry, [W2[0] + W2[2], W2[1]], ["사은품", "수량"], m.gifts.map(function (gf) {
      return { cells: [{ t: gf[0] }, { t: gf[1], bold: true, size: 17, align: "right" }] };
    })) + 20;
    grid(rx, ry, W2, ["박스", "수량", "묶음변환"], m.boxes.map(function (b) {
      var on = b.qty > 0, ink = on ? "#1b2926" : "#a3aeaa";
      return { cells: [{ t: b.box, bold: on, color: ink }, { t: b.qty, bold: on, size: 17, align: "right", color: ink }, { t: b.bundle, color: ink }] };
    }).concat([{ fill: "#dcebe6", cells: [{ t: "총수량", bold: true }, { t: m.boxTotal, bold: true, size: 17, align: "right" }, { t: "" }] }]));
    font(13, false);
    feet.forEach(function (l, i) { font(13, i < m.foot.length); text(l, PAD - 10, top + Math.max(leftH, rightH) + 28 + i * 22, W, "left", i < m.foot.length ? "#1b2926" : "#5d6b67"); });
    return c;
  }
  function capture(mode) {
    var m = model(), run = function () {
      var c = paint(m);
      c.toBlob(function (blob) {
        if (!blob) { toast("그림을 만들지 못했습니다.", true); return; }
        function save() {
          var url = URL.createObjectURL(blob), a = el("a", { href: url, download: "발송준비표-" + cur.ship_date + ".png" });
          document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
        }
        if (mode === "file") { save(); toast("그림 파일로 내려받았습니다.", false); return; }
        if (!navigator.clipboard || !window.ClipboardItem) { save(); toast("이 브라우저는 그림 복사를 지원하지 않아 파일로 내려받았습니다.", false); return; }
        navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]).then(function () {
          toast("그림을 복사했습니다. 카톡이나 메신저 창에 붙여 넣으세요(Ctrl+V / ⌘V).", false);
        }, function (e) { save(); toast("복사하지 못해 파일로 내려받았습니다: " + fail(e), true); });
      }, "image/png");
    };
    // 글꼴이 다 실린 뒤에 그린다
    if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('500 15px "Gmarket Sans"'), document.fonts.load('700 15px "Gmarket Sans"')]).then(run, run); else run();
  }

  /* ---------- 화면 ---------- */
  function open(b) {
    cur = b; data = null; busy = true; note = ""; loadExtra(); render();
    API.load(b.id).then(function (d) { data = d; busy = false; render(); }, function (e) { busy = false; note = "불러오지 못했습니다: " + fail(e); bad = true; render(); });
  }
  function render() {
    app.textContent = "";
    if (!batches) { app.appendChild(el("section", { class: "panel" }, [el("p", { class: bad ? "warn" : "hint", role: "status", text: note || "불러오는 중입니다." })])); return; }
    if (!batches.length) {
      app.appendChild(el("section", { class: "panel" }, [el("h2", { text: "서버에 저장된 주문이 아직 없습니다" }),
        el("p", { class: "hint", text: "「전처리」 탭에서 주문을 올리고 「저장」을 누르면, 그 발송일의 준비표가 여기에 나옵니다." })]));
      return;
    }
    var pick = el("select", { id: "prep-date", "aria-label": "발송일" });
    batches.forEach(function (b) { var o = el("option", { value: String(b.id), text: b.ship_date + " (" + dayName(b.ship_date) + ")" }); if (cur && b.id === cur.id) o.selected = true; pick.appendChild(o); });
    pick.addEventListener("change", function () { open(batches.filter(function (b) { return String(b.id) === pick.value; })[0]); });
    function sortBtn(key, label) {
      return el("button", { type: "button", class: sortBy === key ? "primary" : "", "aria-pressed": sortBy === key ? "true" : "false", text: label,
        onclick: function () { sortBy = key; render(); } });
    }
    var zero = el("input", { type: "checkbox", id: "prep-zero" }); zero.checked = hideZero;
    zero.addEventListener("change", function () { hideZero = zero.checked; render(); });
    var kids = [el("section", { class: "panel" }, [
      el("div", { class: "row tabbar" }, [el("label", { for: "prep-date", text: "발송일" }), pick,
        el("button", { type: "button", disabled: busy, text: "새로 고침", onclick: function () { open(cur); } })]),
      el("div", { class: "row" }, [sortBtn("product", "제품 순"), sortBtn("expiry", "소비기한 빠른 순"),
        el("label", { class: "row", for: "prep-zero" }, [zero, el("span", { text: "수량 0은 숨기기" })])]),
      el("div", { class: "row" }, [
        el("button", { type: "button", id: "prep-copy", class: "primary", disabled: !data, text: "캡처(그림 복사)", onclick: function () { capture("copy"); } }),
        el("button", { type: "button", id: "prep-file", disabled: !data, text: "그림 파일로 받기", onclick: function () { capture("file"); } })]),
      note ? el("p", { class: bad ? "warn" : "hint", role: "status", text: note }) : null
    ])];
    if (!data) { if (busy) kids.push(el("section", { class: "panel" }, [el("p", { class: "hint", role: "status", text: "불러오는 중입니다." })])); kids.forEach(function (k) { app.appendChild(k); }); return; }
    var m = model();
    var t = el("table", { class: "prep" }, [el("thead", {}, [el("tr", {}, ["제품", "수량", "소비기한", "완"].map(function (h) { return el("th", { text: h, title: h === "완" ? "소비기한이 이미 찍혀 준비된 제품" : null }); }))])]);
    var tb = el("tbody"); t.appendChild(tb);
    m.rows.forEach(function (r) {
      var exp = el("input", { type: "text", value: r.exp, "aria-label": r.name + " 소비기한", placeholder: r.auto || "-", size: "11" });
      exp.addEventListener("change", function () {
        var v = exp.value.trim();
        if (v === r.auto) delete extra.exp[r.name]; else extra.exp[r.name] = v;
        saveExtra(); render();
      });
      var st = el("input", { type: "checkbox", "aria-label": r.name + " 완(소비기한이 이미 찍힌 제품)" }); st.checked = r.sticker;
      st.addEventListener("change", function () { if (st.checked) sticker[r.name] = 1; else delete sticker[r.name]; keep("hanette-prep-sticker", sticker); render(); });
      tb.appendChild(el("tr", { class: r.qty > 0 ? "on" : "off" }, [el("td", { text: r.name }), el("td", { class: "num", text: String(r.qty) }),
        el("td", {}, [exp, r.name in extra.exp ? el("button", { type: "button", class: "quiet", text: "되돌리기", title: "자동 계산한 날짜로", onclick: function () { delete extra.exp[r.name]; saveExtra(); render(); } }) : null]),
        el("td", {}, [st, el("span", { text: r.sticker ? " 완" : "" })])]));
    });
    var gt = el("table", { class: "prep" }, [el("thead", {}, [el("tr", {}, ["사은품", "자동", "더하기", "합"].map(function (h) { return el("th", { text: h }); }))])]), gb = el("tbody"); gt.appendChild(gb);
    giftRows().forEach(function (row) {
      var mine = extra.gifts.filter(function (g) { return g[0] === row[0]; })[0];
      var q = el("input", { type: "number", min: "0", value: String(row[2]), "aria-label": row[0] + " 손으로 더할 수", style: "width:64px" });
      q.addEventListener("change", function () {
        var v = Math.max(0, parseInt(q.value, 10) || 0);
        if (mine) mine[1] = v; else extra.gifts.push([row[0], v]);
        saveExtra(); render();
      });
      gb.appendChild(el("tr", { class: row[1] + row[2] > 0 ? "on" : "off" }, [el("td", { text: row[0] }), el("td", { class: "num", text: String(row[1]) }), el("td", {}, [q]), el("td", { class: "num", text: String(row[1] + row[2]) })]));
    });
    var bt = el("table", { class: "prep" }, [el("thead", {}, [el("tr", {}, ["박스", "수량", "묶음변환"].map(function (h) { return el("th", { text: h }); }))])]), bb = el("tbody"); bt.appendChild(bb);
    m.boxes.forEach(function (b) { bb.appendChild(el("tr", { class: b.qty > 0 ? "on" : "off" }, [el("td", { text: b.box }), el("td", { class: "num", text: String(b.qty) }), el("td", { class: "num", text: b.bundle })])); });
    bb.appendChild(el("tr", { class: "tot" }, [el("td", { text: "총수량" }), el("td", { class: "num", text: String(m.boxTotal) }), el("td")]));
    var memo = el("textarea", { rows: "3", "aria-label": "아래에 적을 글" }); memo.value = extra.memo;
    memo.addEventListener("change", function () { extra.memo = memo.value; saveExtra(); });
    var stampBox = el("div", { class: "inner", id: "prep-stamp" }, [el("h2", { text: "스탬프로 찍을 날짜" })].concat(
      m.stamps.length ? m.stamps.map(function (p) { return el("p", {}, [el("b", { text: p[0] + (/^\d{4}-\d{2}-\d{2}$/.test(p[0]) ? " (" + dayName(p[0]) + ")" : "") }), el("span", { text: " : " + p[1].join(", ") })]); }) : [el("p", { class: "hint", text: "오늘 날짜를 찍을 제품이 없습니다." })],
      [m.done.length ? el("p", { class: "hint", text: "완(날짜 이미 찍힘, 스탬프에서 뺌) : " + m.done.join(", ") }) : null,
       el("p", { class: "hint", text: "「완」은 소비기한이 이미 찍혀 준비된 제품입니다. 한 번 체크해 두면 날이 바뀌어도 그대로 남습니다. 체크한 제품은 위 날짜 묶음에서 빠집니다." })]));
    kids.push(el("section", { class: "panel" }, [
      el("h2", { text: m.title }), el("p", { class: "hint", text: m.sub + " · 수량과 박스 수는 서버에 저장된 주문에서 셉니다. 소비기한은 발송일에 제품별 일수를 더한 날짜이고, 칸에서 고칠 수 있습니다." }),
      el("div", { class: "prep-cols" }, [el("div", { class: "scroll" }, [t]),
        el("div", { class: "prep-side" }, [stampBox, gt, el("p", { class: "hint", text: "네이버 주문의 사은품은 자동으로 셉니다. 아이디어스·전화 주문 몫은 「더하기」에 넣어 주세요." }), bt,
          el("div", { class: "field" }, [el("label", { text: "아래에 적을 글" }), memo])])])
    ]));
    kids.forEach(function (k) { app.appendChild(k); });
  }
  window.__prep = function () { return data ? model() : null; };
  window.__prepCanvas = function () { return paint(model()); };

  // 주문 취합의 「발송 준비표」 탭이 열릴 때마다 부른다. want = 열 발송일(없으면 보던 날, 그것도 없으면 가장 최근 발송일).
  function start(want) {
    want = want || (cur && cur.ship_date);
    if (!batches) render();
    API.batches().then(function (b) {
      batches = b;
      if (b.length) open(b.filter(function (x) { return x.ship_date === want; })[0] || b[0]); else render();
    }, function (e) { note = "불러오지 못했습니다: " + fail(e); bad = true; batches = null; render(); });
  }
  return { open: start };
};
