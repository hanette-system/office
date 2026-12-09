// tools/build_product_seed.py 가 prototypes/paste-order/src.html 에서 만든다. 직접 고치지 않는다.
window.HanetteOrders = function (app, DATA, API) {
  "use strict";
  var SAMPLE = "받는분: 시험-홍길동\n010-0000-0000\n(00000) 경기도 시험시 시험구 시험로 12, 101동 202호\n우유1000 2개, 플대 1, 그릭 2병\n스트링 3\n문 앞에 놓아 주세요";
  var SAMPLE_NAVER = ["상품주문번호\t주문번호\t수취인명\t상품명\t옵션정보\t수량\t상품별 총 주문금액\t배송지\t수취인연락처1\t배송메세지\t우편번호\t구매자명\t1년 주문건수",
    "900000001\t800000001\t시험-가나\t하네뜨목장 1000ml 아침에 목장에서 바로짠 무항생제 우유\t\t2\t20000\t서울특별시 시험구 시험로 1\t010-0000-0000\t\t00000\t시험-가나\t1",
    "900000002\t800000001\t시험-가나\t하네뜨목장 아낌없이 듬뿍담은 과일요거트 330ml 딸기 블루베리 망고 치아씨드 수제요플레\t과일종류: 수제 딸기 요거트\t1\t9000\t서울특별시 시험구 시험로 1\t010-0000-0000\t\t00000\t시험-가나\t1",
    "900000003\t800000002\t시험-다라\t하네뜨목장 짜지않은 스트링 치즈 110g, 손으로 만드는 우유치즈, 아이들 안심간식\t\t3\t31000\t부산광역시 시험구 시험길 2\t010-0000-0000\t=부재 시 문 앞\t00000\t시험-다라\t5",
    "900000004\t800000003\t시험-마바\t지어낸 새 상품 이름\t\t1\t5000\t대전광역시 시험구 시험로 3\t010-0000-0000\t\t00000\t시험-마바\t40"].join("\n");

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
  var itemByLabel = {};
  DATA.items.forEach(function (i) { itemByLabel[i.label] = i; });
  var nameKeys = Object.keys(DATA.names).sort(function (a, b) { return b.length - a.length; });
  var REGION = /(특별시|광역시|특별자치|경기|강원|충북|충남|충청|전북|전남|전라|경북|경남|경상|제주|서울|부산|대구|인천|광주|대전|울산|세종)/;
  var CH = { naver: "네이버", idus: "아이디어스", phone: "전화·카톡" }, PREFIX = { naver: "N", idus: "I", phone: "P" };
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function norm(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }

  /* ---------- 한 건짜리 글 읽기 (전화·카톡) ---------- */
  function parse(text) {
    var out = { name: "", phone: "", zip: "", addr: "", memo: "", lines: [], left: [] };
    var rows = text.split(/\r?\n/).map(function (r) { return r.trim(); }).filter(Boolean);
    rows.forEach(function (row) {
      var rest = row, used = false, m;
      m = rest.match(/0\d{1,2}[-\s.]?\d{3,4}[-\s.]?\d{4}/);
      if (m && !out.phone) {
        var d = m[0].replace(/\D/g, "");
        out.phone = d.length === 11 ? d.slice(0, 3) + "-" + d.slice(3, 7) + "-" + d.slice(7) : d.length === 10 && d.slice(0, 2) !== "02" ? d.slice(0, 3) + "-" + d.slice(3, 6) + "-" + d.slice(6) : m[0].replace(/[\s.]/g, "-");
        rest = rest.replace(m[0], " "); used = true;
      }
      if (!out.addr && REGION.test(rest) && /(로|길|동|읍|면|리)\s*\d/.test(rest)) {
        m = rest.match(/\(?\b(\d{5})\b\)?/);
        if (m) { out.zip = m[1]; rest = rest.replace(m[0], " "); }
        rest = rest.replace(/^(주소|배송지)\s*[:：]?\s*/, "");
        // 한 줄에 이름·주소·품목이 다 있을 때: 지역 이름 앞은 이름, 번지 뒤에 나오는 아는 품목부터는 품목으로 본다
        var at = rest.search(REGION), pre = rest.slice(0, at).trim();
        if (pre && !out.name && /^[가-힣a-zA-Z\-]{2,12}$/.test(pre)) { out.name = pre; rest = rest.slice(at); }
        var num = rest.match(/(로|길|동|읍|면|리)\s*\d[\d\-]*/), cut = -1;
        if (num) {
          var from = num.index + num[0].length;
          nameKeys.forEach(function (key) { var i = rest.indexOf(key, from); if (i >= 0 && (cut < 0 || i < cut)) cut = i; });
        }
        var tail = cut >= 0 ? rest.slice(cut) : "";
        out.addr = (cut >= 0 ? rest.slice(0, cut) : rest).replace(/\s+/g, " ").trim();
        if (!tail) return;
        rest = tail;
      }
      m = rest.match(/^(받는\s*분|받으시는\s*분|수령인|이름|성함)\s*[:：]?\s*(.+)$/);
      if (m && !out.name) { out.name = m[2].trim(); return; }
      m = rest.match(/^(배송\s*메모|배송\s*메세지|배송\s*메시지|요청\s*사항|요청|메모)\s*[:：]?\s*(.+)$/);
      if (m) { out.memo = (out.memo ? out.memo + " " : "") + m[2].trim(); return; }
      var found = false;
      nameKeys.forEach(function (key) {
        var re = new RegExp(esc(key) + "\\s*(?:[x×*]\\s*)?(\\d{1,3})?\\s*(?:개|병|통|팩|봉|세트)?", "g");
        rest = rest.replace(re, function (all, qty) {
          found = true;
          out.lines.push({ label: DATA.names[key], src: key, qty: qty ? parseInt(qty, 10) : 1 });
          return " ";
        });
      });
      rest = rest.replace(/[,，/·\s]+/g, " ").trim();
      if (found) { if (rest) out.left.push(rest); return; }
      if (used && !rest) return;
      if (!out.name && /^[가-힣a-zA-Z\-\s]{2,12}$/.test(rest) && !/\s.*\s/.test(rest)) { out.name = rest; return; }
      if (rest) { if (!out.memo && /(주세요|부탁|놓아|문\s*앞|경비실|연락)/.test(rest)) out.memo = rest; else out.left.push(rest); }
    });
    out.lines = mergeLines(out.lines);
    return out;
  }
  function mergeLines(lines) {
    var merged = [];
    lines.forEach(function (l) {
      var same = l.label ? merged.filter(function (x) { return x.label === l.label; })[0] : null;
      if (same) same.qty += l.qty; else merged.push({ label: l.label, src: l.src, qty: l.qty });
    });
    return merged;
  }

  /* ---------- 표 읽기 (네이버 · 아이디어스에서 복사한 표) ---------- */
  // 엑셀·시트에서 복사한 글: 칸은 탭, 줄바꿈이 든 칸은 따옴표로 싸여 있다
  function parseTSV(text) {
    var rows = [], row = [], cell = "", q = false, i = 0, c;
    for (; i < text.length; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"' && cell === "") q = true;
      else if (c === "\t") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); cell = ""; rows.push(row); row = [];
      } else cell += c;
    }
    row.push(cell); rows.push(row);
    return rows.filter(function (r) { return r.some(function (x) { return norm(x) !== ""; }); });
  }
  // 머리줄 이름으로 칸을 찾는다. 칸 순서가 바뀌어도 된다.
  function detectTable(text) {
    if (text.indexOf("\t") < 0) return null;
    var rows = parseTSV(text), h, i, ch = null;
    for (i = 0; i < Math.min(rows.length, 6); i++) {
      h = rows[i].map(norm);
      if (h.indexOf("운송장번호") >= 0 && h.indexOf("받는분명") >= 0) { ch = "cjout"; break; }
      if (h.indexOf("등기번호") >= 0 && h.indexOf("수취인명") >= 0) { ch = "postout"; break; }
      if (h.indexOf("운송장") >= 0 && h.indexOf("주문번호") >= 0 && h.indexOf("받는분") >= 0) { ch = "idusform"; break; }
      if (h.indexOf("상품주문번호") >= 0 && h.indexOf("수취인명") >= 0) { ch = "naver"; break; }
      if (h.indexOf("작품명") >= 0 && h.indexOf("받는분") >= 0) { ch = "idus"; break; }
    }
    if (!ch) return null;
    var col = {}; h.forEach(function (name, idx) { if (name && !(name in col)) col[name] = idx; });
    return { channel: ch, col: col, head: rows[i], rows: rows.slice(i + 1) };
  }
  function findItem(channel, texts) {
    for (var i = 0; i < texts.length; i++) {
      var t = norm(texts[i]); if (!t) continue;
      var hit = extraAlias[channel + "|" + t] || (DATA.aliases[channel] || {})[t];
      if (hit && itemByLabel[hit]) return hit;
    }
    return null;
  }
  function num(v) { var n = parseInt(String(v == null ? "" : v).replace(/[^0-9-]/g, ""), 10); return isNaN(n) ? 0 : n; }
  // 네이버 등급·사은품: 기존 취합 시트(1차변환 V·X열)의 수식 그대로.
  //   등급 = 1년 주문건수 2 미만 [N] · 30 미만 [재구매하뜨님] · 그 이상 [단골하뜨님]
  //   사은품 = 주문 금액(상품별 총 주문금액의 주문별 합)이 첫 금액 미만이면 없음 · 둘째 금액 미만이면 [작은] · 그 이상 [마음]
  var GRADES = [["new", "[N]", 19500, 30000], ["repeat", "[재구매하뜨님]", 17500, 30000], ["regular", "[단골하뜨님]", 14500, 24000]];
  function naverGift(o) {
    o.grade = null; o.gift = null;
    if (o.count == null) return;                       // 주문건수 칸이 없는 표: 등급을 정하지 못한다
    var g = GRADES[o.count < 2 ? 0 : o.count < 30 ? 1 : 2];
    o.grade = g[0]; o.gradeText = g[1];
    if (o.amount == null) return;                      // 금액 칸이 없는 표: 사은품을 정하지 못한다
    o.gift = o.amount < g[2] ? "" : o.amount < g[3] ? "[작은]" : "[마음]";
  }
  function readTable(tb) {
    var col = tb.col, ch = tb.channel, byNo = {}, order = [], skipped = 0;
    function get(r, names) { for (var i = 0; i < names.length; i++) if (names[i] in col) { var v = norm(r[col[names[i]]]); if (v) return v; } return ""; }
    tb.rows.forEach(function (r) {
      var no = get(r, ["주문번호"]); if (!no) { skipped++; return; }
      var o = byNo[no];
      if (!o) {
        o = byNo[no] = { channel: ch, orderNo: no, lines: [], left: [],
          name: get(r, ch === "naver" ? ["수취인명"] : ["받는분"]),
          zip: get(r, ["우편번호", "(우편번호)"]),
          addr: ch === "naver" ? (get(r, ["배송지", "기본+상세 배송지"]) || norm(get(r, ["기본배송지"]) + " " + get(r, ["상세배송지"]))) : get(r, ["주소"]),
          phone: get(r, ch === "naver" ? ["수취인연락처1"] : ["전화번호"]),
          memo: get(r, ch === "naver" ? ["배송메세지"] : ["요청사항"]) };
        if (ch === "naver") { o.buyer = get(r, ["구매자명"]); o.count = "1년 주문건수" in col ? num(get(r, ["1년 주문건수"])) : null; o.amount = "상품별 총 주문금액" in col ? 0 : null; }
        order.push(o);
      }
      var product = get(r, ch === "naver" ? ["상품명"] : ["작품명"]), option = get(r, ch === "naver" ? ["옵션정보"] : ["옵션"]);
      var qty = parseInt(get(r, ["수량"]), 10); if (!(qty > 0)) qty = 1;
      if (o.amount != null) o.amount += num(get(r, ["상품별 총 주문금액"]));
      // 옵션에 이름이 있으면 옵션이 먼저다(과일 요거트처럼 옵션이 실제 제품인 경우)
      o.lines.push({ label: findItem(ch, [option, product]), src: option || product, qty: qty });
    });
    order.forEach(function (o) { o.lines = mergeLines(o.lines); if (ch === "naver") naverGift(o); });
    return { orders: order, skipped: skipped };
  }

  /* ---------- 무게 · 박스 ---------- */
  function calc(order) {
    var kg = 0, unknown = [];
    order.lines.forEach(function (l) {
      var it = l.label ? itemByLabel[l.label] : null;
      if (!it || it.kg == null) unknown.push(l.label || l.src); else kg += it.kg * l.qty;
    });
    kg = Math.round(kg * 100) / 100;
    var box = null;
    if (order.lines.length && !unknown.length) {
      for (var i = 0; i < DATA.boxes.length; i++) if (kg <= DATA.boxes[i][1]) { box = DATA.boxes[i]; break; }
    }
    return { kg: kg, unknown: unknown, box: box };
  }
  function problems(o) {
    var c = calc(o), p = [];
    if (!o.name) p.push("받는 분 없음");
    if (!o.phone) p.push("전화 없음");
    if (!o.addr) p.push("주소 없음");
    if (!o.lines.length) p.push("품목 없음");
    o.lines.forEach(function (l) {
      if (!l.label) p.push("모르는 상품");
      else if (itemByLabel[l.label].kg == null) p.push("무게 없는 제품: " + l.label);
    });
    return p;
  }
  var MENT = "[냉장보관해주세요♥_하네뜨스토어♥]";
  // 택배 품목명. 네이버는 기존 시트(주문최종 I열)의 꼴 그대로: 등급 + 제품*수량개 / … + 사은품(없으면 /) + 고정 문구 + 박스(kg 뺌)
  function itemText(order, c) {
    if (order.channel !== "naver" || !order.grade || order.gift == null)
      return order.lines.map(function (l) { return (l.label || "?") + " " + l.qty; }).join(" / ");
    c = c || order.c || calc(order);
    return order.gradeText + " " + order.lines.map(function (l) { return (l.label || "?") + "*" + l.qty + "개"; }).join(" / ") + " " + (order.gift || "/") + " " + MENT + (c.box ? c.box[0].replace("kg", "") : "");
  }

  /* ---------- 엑셀 파일(.xlsx) 만들기: 바깥 라이브러리 없이. 모든 칸을 글자로 넣는다(전화번호 앞의 0 이 지워지지 않고, 수식으로 읽히지 않는다) ---------- */
  var CRC = (function () { var t = [], n, c, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) { // 압축하지 않고 담기만 한다
    var enc = new TextEncoder(), parts = [], dir = [], off = 0;
    function head(sig, extra, name, data, crc) {
      var b = new Uint8Array(extra + name.length), v = new DataView(b.buffer), o = extra === 30 ? 4 : 6;
      v.setUint32(0, sig, true); if (extra === 46) v.setUint16(4, 20, true);
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 4, 0, true); v.setUint16(o + 6, 0, true); v.setUint16(o + 8, 0x21, true);
      v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, name.length, true);
      b.set(name, extra); return { b: b, v: v };
    }
    files.forEach(function (f) {
      var name = enc.encode(f[0]), data = enc.encode(f[1]), crc = crc32(data);
      var h = head(0x04034b50, 30, name, data, crc), c = head(0x02014b50, 46, name, data, crc);
      c.v.setUint32(42, off, true);
      parts.push(h.b, data); dir.push(c.b); off += h.b.length + data.length;
    });
    var size = dir.reduce(function (n, d) { return n + d.length; }, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, size, true); ev.setUint32(16, off, true);
    return new Blob(parts.concat(dir, [end]), { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  function xesc(v) { return String(v == null ? "" : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function colName(i) { var s = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; }
  function xlsx(rows) {
    var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', M = "http://schemas.openxmlformats.org/", strs = [], idx = {};
    var body = rows.map(function (r, ri) {
      return '<row r="' + (ri + 1) + '">' + r.map(function (v, ci) {
        v = String(v == null ? "" : v); if (v === "") return "";
        var k = "$" + v; if (!(k in idx)) { idx[k] = strs.length; strs.push(v); }
        return '<c r="' + colName(ci) + (ri + 1) + '" t="s"><v>' + idx[k] + "</v></c>";
      }).join("") + "</row>";
    }).join("");
    return zip([
      ["[Content_Types].xml", X + '<Types xmlns="' + M + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>'],
      ["_rels/.rels", X + '<Relationships xmlns="' + M + 'package/2006/relationships"><Relationship Id="rId1" Type="' + M + 'officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ["xl/workbook.xml", X + '<workbook xmlns="' + M + 'spreadsheetml/2006/main" xmlns:r="' + M + 'officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ["xl/_rels/workbook.xml.rels", X + '<Relationships xmlns="' + M + 'package/2006/relationships"><Relationship Id="rId1" Type="' + M + 'officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + M + 'officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>'],
      ["xl/worksheets/sheet1.xml", X + '<worksheet xmlns="' + M + 'spreadsheetml/2006/main"><sheetData>' + body + "</sheetData></worksheet>"],
      ["xl/sharedStrings.xml", X + '<sst xmlns="' + M + 'spreadsheetml/2006/main" count="' + strs.length + '" uniqueCount="' + strs.length + '">' + strs.map(function (v) { return '<si><t xml:space="preserve">' + xesc(v) + "</t></si>"; }).join("") + "</sst>"]
    ]);
  }
  function download(name, rows) {
    var url = URL.createObjectURL(xlsx(rows)), a = el("a", { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }
  function plain(v) { return String(v == null ? "" : v).replace(/[\t\r\n]+/g, " "); }

  /* ---------- 파일 읽기: 엑셀(.xlsx · 비밀번호 걸린 것 포함) · CSV. 바깥 라이브러리 없이, 이 브라우저 안에서만 푼다. 비밀번호는 어디에도 남기지 않는다 ---------- */
  var subtle = window.crypto && window.crypto.subtle;
  function cat(parts) { var n = 0, o, p = 0; parts.forEach(function (x) { n += x.length; }); o = new Uint8Array(n); parts.forEach(function (x) { o.set(x, p); p += x.length; }); return o; }
  function b64(s) { var b = atob(s), o = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; }
  function le32(n) { var o = new Uint8Array(4); new DataView(o.buffer).setUint32(0, n, true); return o; }
  function view(u) { return new DataView(u.buffer, u.byteOffset, u.byteLength); }
  function fit(b, n, pad) { if (b.length >= n) return b.slice(0, n); var o = new Uint8Array(n).fill(pad); o.set(b); return o; }
  async function digest(alg, parts) { return new Uint8Array(await subtle.digest(alg, cat(parts))); }
  // AES-CBC 를 덧붙임(padding) 없이 푼다: 끝에 «덧붙임만 든 블록»을 하나 지어 붙여 넘긴다
  async function cbc(keyBytes, iv, data) {
    var key = await subtle.importKey("raw", keyBytes, "AES-CBC", false, ["encrypt", "decrypt"]);
    var pad = new Uint8Array(await subtle.encrypt({ name: "AES-CBC", iv: data.slice(data.length - 16) }, key, new Uint8Array(0)));
    return new Uint8Array(await subtle.decrypt({ name: "AES-CBC", iv: iv }, key, cat([data, pad])));
  }
  // 비밀번호 걸린 엑셀의 겉 그릇(CFB)에서 이름으로 내용물을 꺼낸다
  function cfb(u8) {
    var v = view(u8), ss = 1 << v.getUint16(30, true), mss = 1 << v.getUint16(32, true), END = 0xFFFFFFFE, i, x;
    var cutoff = v.getUint32(56, true), difat = [], fat = [], entries = {}, root = null;
    function sec(n) { return u8.subarray((n + 1) * ss, (n + 2) * ss); }
    for (i = 0; i < 109; i++) { x = v.getUint32(76 + i * 4, true); if (x < END) difat.push(x); }
    var d = v.getUint32(68, true), guard = 4096;
    while (d < END && guard--) { var sv = view(sec(d)); for (i = 0; i < ss / 4 - 1; i++) { x = sv.getUint32(i * 4, true); if (x < END) difat.push(x); } d = sv.getUint32(ss - 4, true); }
    difat.forEach(function (f) { var fv = view(sec(f)); for (var k = 0; k < ss / 4; k++) fat.push(fv.getUint32(k * 4, true)); });
    function chain(start, size) { var parts = [], s = start, g = fat.length + 1; while (s < END && g--) { parts.push(sec(s)); s = fat[s]; } var o = cat(parts); return size == null ? o : o.subarray(0, size); }
    var dir = chain(v.getUint32(48, true)), dv = view(dir), names = new TextDecoder("utf-16le");
    for (var o = 0; o + 128 <= dir.length; o += 128) {
      var nl = dv.getUint16(o + 64, true); if (nl < 2) continue;
      var e = { type: dir[o + 66], start: dv.getUint32(o + 116, true), size: dv.getUint32(o + 120, true) };
      entries[names.decode(dir.subarray(o, o + nl - 2))] = e; if (e.type === 5) root = e;
    }
    var mini = root ? chain(root.start, root.size) : new Uint8Array(0), mf = view(chain(v.getUint32(60, true)));
    return function (name) {
      var e = entries[name]; if (!e) return null;
      if (e.size >= cutoff) return chain(e.start, e.size);
      var parts = [], s = e.start, g = mf.byteLength / 4 + 1; while (s < END && g--) { parts.push(mini.subarray(s * mss, (s + 1) * mss)); s = mf.getUint32(s * 4, true); }
      return cat(parts).subarray(0, e.size);
    };
  }
  function same(a, b) { if (a.length !== b.length) return false; var d = 0; for (var i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; }
  function wrongPassword() { var e = new Error("비밀번호가 맞지 않습니다."); e.password = true; return e; }
  function utf16(s) { var o = new Uint8Array(s.length * 2); for (var i = 0; i < s.length; i++) { o[i * 2] = s.charCodeAt(i) & 255; o[i * 2 + 1] = s.charCodeAt(i) >> 8; } return o; }
  var HASH = { SHA1: "SHA-1", SHA256: "SHA-256", SHA384: "SHA-384", SHA512: "SHA-512" };
  // 요즘 방식(Agile): 비밀번호 → 여러 번 되풀이한 해시 → 열쇠. 내용은 4096 바이트씩 따로 잠겨 있다
  async function openAgile(info, pkg, password) {
    var doc = new DOMParser().parseFromString(new TextDecoder().decode(info.subarray(8)), "application/xml");
    var kd = doc.getElementsByTagNameNS("*", "keyData")[0], ek = doc.getElementsByTagNameNS("*", "encryptedKey")[0];
    if (!kd || !ek) throw new Error("이 파일의 잠금 방식을 읽지 못했습니다.");
    function a(e, n) { return e.getAttribute(n); }
    var alg = HASH[a(ek, "hashAlgorithm")], kalg = HASH[a(kd, "hashAlgorithm")];
    if (!alg || !kalg || a(ek, "cipherAlgorithm") !== "AES" || a(kd, "cipherAlgorithm") !== "AES" || a(ek, "cipherChaining") !== "ChainingModeCBC" || a(kd, "cipherChaining") !== "ChainingModeCBC") throw new Error("이 파일의 잠금 방식은 아직 풀지 못합니다. 엑셀에서 열어 복사해 붙여 넣어 주세요.");
    var salt = b64(a(ek, "saltValue")), spin = +a(ek, "spinCount"), keyLen = +a(ek, "keyBits") / 8, bs = +a(ek, "blockSize");
    if (!(spin >= 0 && spin <= 10000000)) throw new Error("이 파일의 잠금 방식을 읽지 못했습니다.");
    var h = await digest(alg, [salt, utf16(password)]), buf = new Uint8Array(4 + h.length), bv = new DataView(buf.buffer);
    for (var i = 0; i < spin; i++) { bv.setUint32(0, i, true); buf.set(h, 4); h = new Uint8Array(await subtle.digest(alg, buf)); }
    async function key(block) { return fit(await digest(alg, [h, new Uint8Array(block)]), keyLen, 0x36); }
    var iv = fit(salt, bs, 0x36);
    var vin = await cbc(await key([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79]), iv, b64(a(ek, "encryptedVerifierHashInput")));
    var vhash = await cbc(await key([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e]), iv, b64(a(ek, "encryptedVerifierHashValue")));
    var calc = await digest(alg, [vin.subarray(0, +a(ek, "saltSize"))]);
    if (!same(calc, vhash.subarray(0, calc.length))) throw wrongPassword();
    var secret = (await cbc(await key([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6]), iv, b64(a(ek, "encryptedKeyValue")))).slice(0, +a(kd, "keyBits") / 8);
    var ksalt = b64(a(kd, "saltValue")), kbs = +a(kd, "blockSize"), size = view(pkg).getUint32(0, true), out = new Uint8Array(pkg.length - 8);
    for (var off = 8, seg = 0; off + 16 <= pkg.length; off += 4096, seg++) {
      var end = Math.min(off + 4096, pkg.length); end -= (end - off) % 16;
      out.set(await cbc(secret, fit(await digest(kalg, [ksalt, le32(seg)]), kbs, 0x36), pkg.subarray(off, end)), off - 8);
    }
    return out.subarray(0, size);
  }
  // 옛 방식(Standard): SHA-1 을 5만 번 되풀이 · 블록마다 따로 잠금(ECB). 브라우저에 ECB 가 없어 CBC 로 풀고 앞 블록을 다시 걷어 낸다
  async function openStandard(info, pkg, password) {
    var v = view(info), ho = 12, vo = ho + v.getUint32(8, true), algId = v.getUint32(ho + 8, true), keyLen = v.getUint32(ho + 16, true) / 8;
    if ([0x660e, 0x660f, 0x6610].indexOf(algId) < 0 || [16, 24, 32].indexOf(keyLen) < 0) throw new Error("이 파일의 잠금 방식은 아직 풀지 못합니다. 엑셀에서 열어 복사해 붙여 넣어 주세요.");
    var salt = info.subarray(vo + 4, vo + 20), h = await digest("SHA-1", [salt, utf16(password)]), buf = new Uint8Array(24), bv = new DataView(buf.buffer);
    for (var i = 0; i < 50000; i++) { bv.setUint32(0, i, true); buf.set(h, 4); h = new Uint8Array(await subtle.digest("SHA-1", buf)); }
    h = await digest("SHA-1", [h, le32(0)]);
    async function x(fill) { var b = new Uint8Array(64).fill(fill); for (var k = 0; k < h.length; k++) b[k] ^= h[k]; return digest("SHA-1", [b]); }
    var key = cat([await x(0x36), await x(0x5c)]).slice(0, keyLen);
    async function ecb(data) { var d = await cbc(key, new Uint8Array(16), data); for (var k = 16; k < d.length; k++) d[k] ^= data[k - 16]; return d; }
    var verifier = await ecb(info.slice(vo + 20, vo + 36)), vhash = await ecb(info.slice(vo + 40, vo + 72));
    if (!same(await digest("SHA-1", [verifier]), vhash.subarray(0, 20))) throw wrongPassword();
    var size = view(pkg).getUint32(0, true), body = pkg.slice(8, 8 + Math.floor((pkg.length - 8) / 16) * 16);
    return (await ecb(body)).subarray(0, size);
  }
  // 엑셀 속(zip)에서 필요한 조각만 꺼낸다
  async function unzip(u8, want) {
    var v = view(u8), i = u8.length - 22, out = {}, dec = new TextDecoder();
    while (i >= 0 && v.getUint32(i, true) !== 0x06054b50) i--;
    if (i < 0) throw new Error("엑셀 파일로 읽지 못했습니다.");
    var n = v.getUint16(i + 10, true), p = v.getUint32(i + 16, true);
    for (var k = 0; k < n && p + 46 <= u8.length && v.getUint32(p, true) === 0x02014b50; k++) {
      var method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), off = v.getUint32(p + 42, true);
      var name = dec.decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      if (!want(name)) continue;
      var start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), body = u8.subarray(start, start + csize);
      if (method === 0) out[name] = body;
      else if (method === 8) out[name] = new Uint8Array(await new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
      else throw new Error("엑셀 파일의 압축 방식을 읽지 못했습니다.");
    }
    return out;
  }
  // 첫 시트를 줄·칸의 글자로 읽는다
  async function xlsxRows(u8) {
    var files = await unzip(u8, function (n) { return /^xl\/(sharedStrings\.xml|workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^\/]+\.xml)$/.test(n); });
    var dec = new TextDecoder(), P = new DOMParser();
    function xml(n) { return files[n] ? P.parseFromString(dec.decode(files[n]), "application/xml") : null; }
    function tags(node, name) { return Array.prototype.slice.call(node.getElementsByTagNameNS("*", name)); }
    function textOf(node) { return tags(node, "t").filter(function (t) { return t.parentNode.localName !== "rPh"; }).map(function (t) { return t.textContent; }).join(""); }
    var ss = xml("xl/sharedStrings.xml"), strs = ss ? tags(ss, "si").map(textOf) : [];
    var sheetName = null, wb = xml("xl/workbook.xml"), rels = xml("xl/_rels/workbook.xml.rels");
    if (wb && rels) {
      var first = tags(wb, "sheet")[0], rid = first && (first.getAttribute("r:id") || first.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id"));
      tags(rels, "Relationship").forEach(function (r) { if (r.getAttribute("Id") === rid) sheetName = r.getAttribute("Target").replace(/^\/?(xl\/)?/, "xl/"); });
    }
    if (!sheetName || !files[sheetName]) sheetName = Object.keys(files).filter(function (n) { return /worksheets\//.test(n); }).sort()[0];
    var sheet = xml(sheetName); if (!sheet) throw new Error("엑셀 파일에서 시트를 찾지 못했습니다.");
    return tags(sheet, "row").map(function (row) {
      var out = [], next = 0;
      tags(row, "c").forEach(function (c) {
        var ref = /^([A-Z]+)/.exec(c.getAttribute("r") || ""), col = next;
        if (ref) { col = 0; for (var i = 0; i < ref[1].length; i++) col = col * 26 + ref[1].charCodeAt(i) - 64; col--; }
        next = col + 1;
        var t = c.getAttribute("t"), vEl = tags(c, "v")[0], val = vEl ? vEl.textContent : "";
        if (t === "s") val = strs[+val] || "";
        else if (t === "inlineStr") val = textOf(c);
        else if (/^-?\d+(\.\d+)?E[+-]?\d+$/i.test(val) && isFinite(+val)) val = String(+val);   // 2.0E15 꼴로 적힌 긴 숫자
        while (out.length < col) out.push("");
        out[col] = val;
      });
      return out;
    });
  }
  function rowsToText(rows) {
    return rows.map(function (r) { return r.map(function (c) { c = String(c == null ? "" : c); return /["\t\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join("\t"); }).join("\n");
  }
  function csvRows(text) {
    var rows = [], row = [], cell = "", q = false, c;
    for (var i = 0; i < text.length; i++) {
      c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && cell === "") q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; rows.push(row); row = []; }
      else cell += c;
    }
    row.push(cell); rows.push(row); return rows;
  }
  // 파일 하나 → 붙여넣기 칸에 넣을 글. 비밀번호가 필요하면 { needPassword: true } 를 던진다
  async function fileToText(file, password) {
    var u8 = new Uint8Array(await file.arrayBuffer());
    if (u8[0] === 0x50 && u8[1] === 0x4b) return rowsToText(await xlsxRows(u8));
    if (u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0) {
      var get, info = null, pkg = null;
      try { get = cfb(u8); info = get("EncryptionInfo"); pkg = get("EncryptedPackage"); } catch (e) { info = null; }
      if (!info || !pkg) throw new Error("옛 엑셀(.xls) 파일은 읽지 못합니다. 엑셀에서 열어 복사해 붙여 넣거나, .xlsx 로 다시 저장해 주세요.");
      if (password == null) throw { needPassword: true };
      if (!subtle) throw new Error("이 브라우저에서는 잠긴 파일을 풀 수 없습니다.");
      var iv = view(info), plain = iv.getUint16(0, true) === 4 && iv.getUint16(2, true) === 4 ? await openAgile(info, pkg, password) : await openStandard(info, pkg, password);
      return rowsToText(await xlsxRows(plain));
    }
    var text; try { text = new TextDecoder("utf-8", { fatal: true }).decode(u8); } catch (e) { text = new TextDecoder("euc-kr").decode(u8); }
    text = text.replace(/^﻿/, "");
    return text.indexOf("\t") < 0 && text.indexOf(",") >= 0 ? rowsToText(csvRows(text)) : text;
  }

  /* ---------- 화면 ---------- */
  var raw = "", cur = parse(""), tables = [], singles = [], extraAlias = {}, seq = 0, lastNote = "";
  var trackings = [], idusForms = [], shipDate = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  var CARRIER = { cj: "CJ대한통운", post: "우체국택배" };
  // 카톡·전화 주문의 우리 번호: 담은 때(연월일-시분초) + 차례. 날이 달라도, 창을 새로 열어도 겹치지 않는다.
  function stamp() { var d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString(); return d.slice(2, 10).replace(/-/g, "") + "-" + d.slice(11, 19).replace(/:/g, ""); }
  var fileWait = null, fileNote = "", fileBad = false, fileBusy = false;
  var saveNote = "", saveBad = false, savedDate = "", trackNote = "", busy = false, past = null, pastOpen = null, pastNote = "";
  function fail(e) { return e && e.message ? e.message : String(e); }
  function digits(v) { return String(v || "").replace(/\D/g, ""); }

  /* ---------- 후처리: 송장번호를 주문에 맞춘다 ---------- */
  function readCarrier(tb) {
    var col = tb.col, cj = tb.channel === "cjout", added = 0, dup = 0, empty = 0;
    function cell(r, name) { return name in col ? norm(r[col[name]]) : ""; }
    tb.rows.forEach(function (r) {
      var no = digits(cell(r, cj ? "운송장번호" : "등기번호")); if (!no) { empty++; return; }
      if (trackings.some(function (t) { return t.no === no; })) { dup++; return; }
      trackings.push({ carrier: cj ? "cj" : "post", no: no, key: cell(r, cj ? "고객주문번호" : "주문번호"),
        name: cell(r, cj ? "받는분명" : "수취인명"), phone: digits(cell(r, "받는분전화번호")) });
      added++;
    });
    return (cj ? "CJ" : "우체국") + " 결과 표를 읽었습니다. 송장번호 " + added + "개를 담았습니다." + (dup ? " 이미 담긴 " + dup + "개는 건너뛰었습니다." : "") + (empty ? " 송장번호가 빈 줄 " + empty + "줄은 건너뛰었습니다." : "");
  }
  // 주문 하나에 맞는 송장을 찾는다. ① 고객주문번호 ② 없으면 이름(과 전화)이 양쪽에서 하나뿐일 때만
  function findTracking(key, name, phone, nameCount) {
    var byKey = trackings.filter(function (t) { return t.key && t.key === key; });
    if (byKey.length === 1) return { t: byKey[0], how: "번호" };
    if (byKey.length > 1) return { t: null, how: "같은 주문번호에 송장 여러 개" };
    var cand = trackings.filter(function (t) { return !/^[NIP]-/.test(t.key) && t.name && t.name === name && (t.phone.length < 10 || digits(phone).length < 10 || t.phone === digits(phone)); });   // 전화가 가려져 있거나(별표) 없으면 이름만 본다
    if (!cand.length) return { t: null, how: "송장 없음" };
    if (cand.length > 1 || nameCount > 1) return { t: null, how: "이름이 겹쳐 정하지 못함" };
    return { t: cand[0], how: "이름" };
  }
  function fillTable(tb, kind) {
    var head = tb.head.slice(), col = {}, names = {}, st = { byKey: 0, byName: 0, none: 0, clash: 0, orders: 0, named: [] }, seen = {};
    Object.keys(tb.col).forEach(function (k) { col[k] = tb.col[k]; });
    // 채울 칸이 표에 없으면 끝에 더한다
    (kind === "naver" ? ["배송방법", "택배사", "송장번호", "발송일"] : ["운송장"]).forEach(function (k) { if (!(k in col)) { col[k] = head.length; head.push(k); } });
    var cNo = col["주문번호"], cName = col[kind === "naver" ? "수취인명" : "받는분"], cPhone = col[kind === "naver" ? "수취인연락처1" : "받는분전화번호"];
    tb.rows.forEach(function (r) { var k = norm(r[cNo]); if (k && !seen[k]) { seen[k] = 1; var n = norm(r[cName]); names[n] = (names[n] || 0) + 1; } });
    seen = {};
    var out = tb.rows.map(function (r) {
      r = r.slice(); while (r.length < head.length) r.push("");
      var no = norm(r[cNo]); if (!no) return r;
      var f = findTracking(PREFIX[kind] + "-" + no, norm(r[cName]), cPhone != null ? r[cPhone] : "", names[norm(r[cName])]);
      if (!seen[no]) { seen[no] = 1; st.orders++; if (!f.t) { if (f.how === "송장 없음") st.none++; else st.clash++; } else if (f.how === "번호") st.byKey++; else { st.byName++; st.named.push([no, norm(r[cName]), f.t.no]); } }
      if (!f.t) return r;
      if (kind === "naver") {
        r[col["배송방법"]] = "택배,등기,소포";
        r[col["택배사"]] = CARRIER[f.t.carrier];
        r[col["송장번호"]] = f.t.no;
        r[col["발송일"]] = shipDate;
      } else {
        var cd = Object.keys(col).filter(function (k) { return k.indexOf("발송일") === 0; })[0], cm = Object.keys(col).filter(function (k) { return k.indexOf("배송방법") === 0; })[0], cc = Object.keys(col).filter(function (k) { return k.indexOf("택배사") === 0; })[0];
        if (cd) r[col[cd]] = shipDate;
        if (cm) r[col[cm]] = "택배";
        if (cc) r[col[cc]] = CARRIER[f.t.carrier];
        r[col["운송장"]] = f.t.no;
      }
      return r;
    });
    return { st: st, rows: [head].concat(out).map(function (r) { return r.map(plain); }) };
  }

  function allOrders() {
    var out = [];
    tables.forEach(function (tb) { out = out.concat(readTable(tb).orders); });
    return out.concat(singles);
  }
  function read() {
    var tb = detectTable(raw);
    if (tb && (tb.channel === "cjout" || tb.channel === "postout")) { lastNote = readCarrier(tb); raw = ""; cur = parse(""); render(); return; }
    if (tb && tb.channel === "idusform") { idusForms = [tb]; lastNote = "아이디어스 발송 양식을 읽었습니다. " + tb.rows.length + "줄입니다."; raw = ""; cur = parse(""); render(); return; }
    if (tb) {
      var r = readTable(tb), have = {};
      allOrders().forEach(function (o) { have[o.channel + "|" + o.orderNo] = 1; });
      var dup = r.orders.filter(function (o) { return have[o.channel + "|" + o.orderNo]; }).length;
      if (dup) tb.rows = tb.rows.filter(function (row) { return !have[tb.channel + "|" + norm(row[tb.col["주문번호"]])]; });
      tables.push(tb);
      lastNote = CH[tb.channel] + " 표를 읽었습니다. 주문 " + (r.orders.length - dup) + "건을 담았습니다." + (dup ? " 이미 담긴 주문 " + dup + "건은 건너뛰었습니다." : "") + (r.skipped ? " 주문번호가 없는 줄 " + r.skipped + "줄은 건너뛰었습니다." : "");
      raw = ""; cur = parse("");
    } else { cur = parse(raw); lastNote = ""; }
    render();
  }

  // 파일을 읽어 붙여넣기와 같은 길로 넘긴다
  function openFile(file, password) {
    if (!file) return;
    fileBusy = true; fileBad = false; fileNote = password == null ? "파일을 읽는 중입니다." : "잠긴 파일을 푸는 중입니다. 몇 초 걸립니다."; render();
    fileToText(file, password).then(function (text) {
      fileBusy = false; fileWait = null; fileNote = "「" + file.name + "」 파일을 읽었습니다."; raw = text; read();
    }, function (e) {
      fileBusy = false;
      if (e && e.needPassword) { fileWait = file; fileNote = "「" + file.name + "」 파일은 비밀번호로 잠겨 있습니다. 내려받을 때 정한 비밀번호를 넣어 주세요."; }
      else { fileBad = true; if (!(e && e.password)) fileWait = null; fileNote = fail(e); }
      render();
    });
  }
  function field(key, label, need, started) {
    var input = el("input", { type: "text", id: "f-" + key });
    input.value = cur[key] || "";
    input.addEventListener("input", function () { cur[key] = input.value; });
    input.addEventListener("change", function () { cur[key] = input.value.trim(); render(); });
    return el("div", { class: "field" + (need && !cur[key] && started ? " miss" : "") }, [el("label", { for: "f-" + key, text: label }), input]);
  }
  function itemSelect(current, label, onpick, withBlank) {
    var sel = el("select", { "aria-label": label });
    if (withBlank) sel.appendChild(el("option", { value: "", text: "고르기" }));
    DATA.items.forEach(function (i) { var o = el("option", { value: i.label, text: i.label + (i.kg == null ? " (무게 없음)" : "") }); if (i.label === current) o.selected = true; sel.appendChild(o); });
    sel.addEventListener("change", function () { onpick(sel.value); });
    return sel;
  }

  function render() {
    var keepFocus = document.activeElement && document.activeElement.id;
    app.textContent = "";
    var ta = el("textarea", { id: "raw", rows: "11", "aria-label": "주문 글 또는 표", placeholder: "여기에 붙여 넣으세요" });
    ta.value = raw;
    ta.addEventListener("input", function () { raw = ta.value; });
    var pick = el("input", { type: "file", id: "file", accept: ".xlsx,.xls,.csv,.txt", "aria-label": "주문 파일", disabled: fileBusy });
    pick.addEventListener("change", function () { openFile(pick.files[0], null); });
    var pw = el("input", { type: "password", id: "file-pw", autocomplete: "off", placeholder: "파일 비밀번호", "aria-label": "파일 비밀번호" });
    var left = el("section", { class: "panel", ondragover: function (e) { e.preventDefault(); }, ondrop: function (e) { e.preventDefault(); if (!fileBusy && e.dataTransfer && e.dataTransfer.files[0]) openFile(e.dataTransfer.files[0], null); } }, [
      el("h2", { text: "1. 파일 올리기 또는 붙여넣기" }),
      el("p", { class: "hint", text: "네이버나 아이디어스에서 내려받은 엑셀 파일을 고르거나 이 칸에 끌어다 놓습니다. 비밀번호가 걸린 파일은 비밀번호를 물어봅니다. 파일은 이 브라우저 안에서만 풀고, 비밀번호는 어디에도 남기지 않습니다." }),
      el("div", { class: "row" }, [pick]),
      fileWait ? el("form", { class: "row", onsubmit: function (e) { e.preventDefault(); if (!fileBusy) openFile(fileWait, pw.value); } }, [pw, el("button", { type: "submit", class: "primary", disabled: fileBusy, text: "열기" })]) : null,
      fileNote ? el("p", { class: fileBad ? "warn" : "hint", role: "status", text: fileNote }) : null,
      el("p", { class: "hint", text: "카톡·전화 주문 글이나 복사한 표는 아래 칸에 붙여 넣고 「읽기」를 누릅니다. 송장이 나온 뒤에는 CJ 결과 파일도 여기에 넣습니다." }),
      ta,
      el("div", { class: "row" }, [
        el("button", { type: "button", class: "primary", text: "읽기", onclick: function () { raw = ta.value; read(); } }),
        el("button", { type: "button", text: "지어낸 카톡 글 넣기", onclick: function () { raw = SAMPLE; read(); } }),
        el("button", { type: "button", text: "지어낸 네이버 표 넣기", onclick: function () { raw = SAMPLE_NAVER; read(); } })
      ]),
      lastNote ? el("p", { class: "hint", role: "status", text: lastNote }) : null
    ]);

    var c = calc(cur);
    var started = !!(cur.name || cur.phone || cur.addr || cur.lines.length || cur.left.length);
    var lines = el("div", { class: "lines" });
    cur.lines.forEach(function (l, idx) {
      var qty = el("input", { type: "number", min: "1", step: "1", "aria-label": l.label + " 수량" });
      qty.value = l.qty;
      qty.addEventListener("change", function () { var v = parseInt(qty.value, 10); l.qty = v > 0 ? v : 1; render(); });
      lines.appendChild(el("div", { class: "line" }, [itemSelect(l.label, "품목 " + (idx + 1), function (v) { l.label = v; render(); }), qty,
        el("button", { type: "button", class: "quiet", text: "×", title: "이 품목 빼기", "aria-label": l.label + " 빼기", onclick: function () { cur.lines.splice(idx, 1); render(); } })]));
    });
    if (!cur.lines.length) lines.appendChild(el("p", { class: "hint", text: "아직 읽어 낸 품목이 없습니다." }));
    var missing = [];
    if (!cur.name) missing.push("받는 분");
    if (!cur.phone) missing.push("전화");
    if (!cur.addr) missing.push("주소");
    if (!cur.lines.length) missing.push("품목");
    var ok = !missing.length && !c.unknown.length && !cur.left.length;
    var right = el("section", { class: "panel" }, [
      el("h2", { text: "2. 카톡·전화 주문 한 건 확인" }),
      field("name", "받는 분", true, started), field("phone", "전화", true, started), field("zip", "우편번호", false), field("addr", "주소", true, started), field("memo", "배송 메모", false),
      el("h2", { text: "품목" }), lines,
      el("div", { class: "row" }, [el("button", { type: "button", text: "품목 추가", onclick: function () { cur.lines.push({ label: DATA.items[0].label, qty: 1 }); render(); } })]),
      cur.left.length ? el("div", {}, [
        el("p", { class: "warn", text: "읽지 못하고 남은 글입니다. 위 칸에 옮겨 적었으면 「남은 글 지우기」를 누르세요." }),
        el("div", { class: "left", text: cur.left.join("\n") }),
        el("div", { class: "row", style: "margin-top:6px" }, [el("button", { type: "button", text: "남은 글 지우기", onclick: function () { cur.left = []; render(); } })])
      ]) : null,
      c.unknown.length ? el("p", { class: "warn", text: "무게를 모르는 품목이 있어 박스를 정하지 못했습니다: " + c.unknown.join(", ") }) : null,
      missing.length && started ? el("p", { class: "warn", text: "비어 있는 칸: " + missing.join(", ") }) : null,
      el("div", { class: "sum" }, [
        el("span", {}, [el("span", { text: "총무게 " }), el("b", { text: c.kg.toFixed(2) + " kg" })]),
        el("span", {}, [el("span", { text: "박스 " }), el("b", { text: c.box ? c.box[0] : "-" })]),
        el("span", {}, [el("span", { text: "택배 " }), el("b", { text: c.box ? c.box[4] : "-" })])
      ]),
      el("div", { class: "row" }, [el("button", { type: "button", class: "primary", text: "이번 묶음에 담기", disabled: !ok, onclick: function () {
        seq++;
        singles.push({ channel: "phone", orderNo: stamp() + "-" + seq, name: cur.name, zip: cur.zip, addr: cur.addr, phone: cur.phone, memo: cur.memo, lines: cur.lines.slice(), left: [] });
        raw = ""; cur = parse(""); lastNote = "카톡·전화 주문 1건을 담았습니다."; render();
      } })])
    ]);

    /* 모은 주문 */
    var orders = allOrders(), good = [], hold = [], unknownSrc = {};
    orders.forEach(function (o) {
      o.c = calc(o); o.p = problems(o);
      (o.p.length ? hold : good).push(o);
      o.lines.forEach(function (l) { if (!l.label) { var k = o.channel + "|" + l.src; unknownSrc[k] = (unknownSrc[k] || 0) + 1; } });
    });
    var byCh = {}; orders.forEach(function (o) { byCh[o.channel] = (byCh[o.channel] || 0) + 1; });
    var cj = good.filter(function (o) { return o.c.box[4] === "CJ"; }), post = good.filter(function (o) { return o.c.box[4] !== "CJ"; });

    var mapPanel = null, keys = Object.keys(unknownSrc);
    if (keys.length) {
      var mapList = el("div", {});
      keys.forEach(function (k) {
        var ch = k.split("|")[0], src = k.slice(ch.length + 1);
        mapList.appendChild(el("div", { class: "maprow" }, [
          el("span", { text: CH[ch] + " " + unknownSrc[k] + "줄" }), el("span", { text: src }),
          itemSelect("", src + " 의 제품", function (v) { if (v) { extraAlias[k] = v; lastNote = "이름 하나를 이어 주었습니다. 같은 이름은 모두 다시 계산했습니다."; render(); } }, true)
        ]));
      });
      mapPanel = el("section", { class: "panel" }, [
        el("h2", { class: "bad", text: "모르는 상품 이름 " + keys.length + "가지" }),
        el("p", { class: "hint", text: "변환표에 없는 이름입니다. 무게 0으로 넘기지 않고 여기서 멈춰 세웁니다. 오른쪽에서 제품을 골라 이어 주면 그 주문이 택배 양식으로 넘어갑니다." }),
        mapList
      ]);
    }

    var head = ["곳", "주문번호", "받는 분", "주소", "택배", "박스", "무게", "품목", "등급", "금액", "사은품", "확인할 것", ""];
    var table = el("table", {}, [el("thead", {}, [el("tr", {}, head.map(function (h) { return el("th", { text: h }); }))])]);
    var tbody = el("tbody");
    hold.concat(good).forEach(function (o) {
      tbody.appendChild(el("tr", { class: o.p.length ? "hold" : "" }, [
        el("td", { text: CH[o.channel] }), el("td", { text: PREFIX[o.channel] + "-" + o.orderNo }), el("td", { text: o.name }), el("td", { class: "wide", text: o.addr }),
        el("td", { text: o.c.box ? o.c.box[4] : "-" }), el("td", { text: o.c.box ? o.c.box[0] : "-" }), el("td", { text: o.c.kg.toFixed(2) }),
        el("td", { class: "wide", text: itemText(o) }),
        el("td", { text: o.channel !== "naver" ? "" : o.gradeText || "모름" }), el("td", { text: o.amount == null ? "" : o.amount.toLocaleString("ko-KR") }), el("td", { text: o.channel !== "naver" ? "" : o.gift == null ? "모름" : o.gift || "없음" }),
        el("td", { class: "wide" + (o.p.length ? " bad" : ""), text: o.p.join(", ") }),
        el("td", {}, [o.channel === "phone" ? el("button", { type: "button", class: "quiet", text: "빼기", "aria-label": o.name + " 주문 빼기", onclick: function () { singles.splice(singles.indexOf(o), 1); render(); } }) : null])
      ]));
    });
    table.appendChild(tbody);

    var counts = {};
    good.forEach(function (o) { o.lines.forEach(function (l) {
      var parts = itemByLabel[l.label].parts || {};
      Object.keys(parts).forEach(function (p) { counts[p] = (counts[p] || 0) + parts[p] * l.qty; });
    }); });
    var boxCount = {}; good.forEach(function (o) { boxCount[o.c.box[0]] = (boxCount[o.c.box[0]] || 0) + 1; });
    var giftCount = {}, naverUnknown = 0;
    good.forEach(function (o) { if (o.channel !== "naver") return; if (o.gift == null) naverUnknown++; else if (o.gift) giftCount[o.gift] = (giftCount[o.gift] || 0) + 1; });
    function pairs(obj) { return Object.keys(obj).map(function (k) { return k + " " + obj[k]; }).join(" · ") || "-"; }

    var cjHead = ["받는분성함", "받는분우편번호", "받는분주소(전체, 분할)", "받는분전화번호", "박스타입(국)", "품목코드", "품목명", "박스수량", "기본운임", "운임구분", "배송메세지1", "고객주문번호"];
    var cjRows = [cjHead].concat(cj.map(function (o) { return [o.name, o.zip, o.addr, o.phone, o.c.box[3], "", itemText(o), 1, "", "", o.memo, PREFIX[o.channel] + "-" + o.orderNo].map(plain); }));
    var postHead = ["받는분성함", "받는분우편번호", "받는분주소(전체, 분할)", "받는분전화번호", "박스타입", "부피", "품목명", "고객주문번호"];
    var postRows = [postHead].concat(post.map(function (o) { return [o.name, o.zip, o.addr, o.phone, o.c.box[0], o.c.box[2], itemText(o), PREFIX[o.channel] + "-" + o.orderNo].map(plain); }));
    function outBox(id, label, rows, n, file) {
      return el("div", { class: "row" }, [
        el("button", { type: "button", id: id, class: "primary", text: label + " 엑셀 받기 (" + n + "건)", onclick: function () { download(file + "-" + shipDate + ".xlsx", rows); } }),
        el("span", { class: "hint", text: file + "-" + shipDate + ".xlsx 파일로 내려받습니다." })]);
    }

    var bottom = el("section", { class: "panel" }, [
      el("div", { class: "row", style: "justify-content:space-between" }, [
        el("h2", { text: "3. 이번 묶음 " + orders.length + "건" }),
        orders.length ? el("button", { type: "button", text: "모두 비우기", onclick: function () { tables = []; singles = []; extraAlias = {}; trackings = []; idusForms = []; lastNote = "모두 비웠습니다."; render(); } }) : null
      ]),
      orders.length ? el("div", { class: "stats" }, [
        el("span", { text: "곳별: " + Object.keys(byCh).map(function (k) { return CH[k] + " " + byCh[k]; }).join(" · ") }),
        el("span", { text: "택배 양식으로 넘어감 " + good.length + "건 (CJ " + cj.length + " · 우체국 " + post.length + ")" }),
        hold.length ? el("span", { class: "bad", text: "확인 필요 " + hold.length + "건" }) : null
      ]) : el("p", { class: "hint", text: "담은 주문이 없습니다." }),
      orders.length ? el("div", { class: "tablewrap" }, [table]) : null,
      good.length ? el("p", { class: "hint", text: "낱개 수량 합계(묶음은 풀어서 셈, 확인 필요 주문은 빠짐): " + pairs(counts) }) : null,
      good.length ? el("p", { class: "hint", text: "박스 수: " + pairs(boxCount) }) : null,
      good.length ? el("p", { class: "hint", text: "사은품(네이버): " + pairs(giftCount) }) : null,
      naverUnknown ? el("p", { class: "warn", text: "네이버 주문 " + naverUnknown + "건은 표에 「1년 주문건수」나 「상품별 총 주문금액」 칸이 없어 등급·사은품을 정하지 못했습니다. 네이버에서 내려받은 표를 머리줄까지 통째로 붙여 넣어 주세요." }) : null,
      API && good.length ? saveRow(good, hold) : null,
      API && saveNote ? el("p", { class: saveBad ? "warn" : "hint", role: "status", text: saveNote }) : null,
      API && savedDate && !saveBad ? el("div", { class: "row" }, [el("a", { class: "button primary", id: "to-prep", href: "prep/?d=" + savedDate, text: savedDate + " 발송 준비표 보기" })]) : null
    ]);
    var outPanel = good.length ? el("section", { class: "panel" }, [
      el("h2", { text: "4. 택배 양식" }),
      el("p", { class: "hint", text: "맨 끝 칸 「고객주문번호」에 우리 주문번호를 실었습니다. 송장번호가 나오면 이 번호로 주문을 찾아 이름이 같은 사람끼리 섞이지 않습니다." }),
      cj.length ? outBox("out-cj", "CJ 양식", cjRows, cj.length, "CJ접수") : null,
      post.length ? outBox("out-post", "우체국 양식", postRows, post.length, "우체국접수") : null
    ]) : null;

    /* 서버에 남기기 */
    function saveRow(good, hold) {
      var d = el("input", { type: "date", id: "save-date", "aria-label": "발송일" });
      d.value = shipDate;
      d.addEventListener("change", function () { if (d.value) shipDate = d.value; });
      return el("div", { class: "row" }, [
        el("label", { for: "save-date", text: "발송일" }), d,
        el("button", { type: "button", class: "primary", disabled: busy, text: "서버에 저장 (" + good.length + "건)", onclick: function () {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(shipDate)) { saveNote = "발송일을 골라 주세요."; saveBad = true; render(); return; }
          busy = true; saveNote = "저장하는 중입니다."; saveBad = false; render();
          API.save(shipDate, good.map(function (o) {
            return { channel: o.channel, order_no: o.orderNo, name: o.name, phone: o.phone || "", zip: o.zip || "", address: o.addr, memo: o.memo || "",
              kg: o.c.kg, box: o.c.box[0], carrier: o.c.box[4] === "CJ" ? "cj" : "post", label: itemText(o),
              buyer: o.buyer || "", amount: o.amount == null ? null : o.amount, grade: o.grade || "", gift: o.gift || "",
              lines: o.lines.map(function (l) { return { src: l.src || l.label, label: l.label, qty: l.qty }; }) };
          })).then(function (r) {
            busy = false; saveBad = false; past = null;
            savedDate = shipDate;
            saveNote = shipDate + " 묶음에 새로 " + r["new"] + "건을 저장했습니다." + (r.dup ? " 이미 저장되어 있던 " + r.dup + "건은 건너뛰었습니다." : "") + (hold.length ? " 확인이 필요한 " + hold.length + "건은 저장하지 않았습니다." : "");
            render();
          }, function (e) { busy = false; saveBad = true; saveNote = "저장하지 못했습니다: " + fail(e); render(); });
        } })
      ]);
    }
    // 지난 묶음: 서버에 남은 것을 읽어 보여 주기만 한다
    var pastPanel = null;
    if (API) {
      var pk = [el("div", { class: "row", style: "justify-content:space-between" }, [
        el("h2", { text: "6. 서버에 남은 묶음" }),
        el("button", { type: "button", disabled: busy, text: past ? "새로 고침" : "불러오기", onclick: function () {
          pastNote = "불러오는 중입니다."; render();
          API.batches().then(function (b) { past = b; pastOpen = null; pastNote = b.length ? "" : "서버에 남은 묶음이 아직 없습니다."; render(); },
            function (e) { pastNote = "불러오지 못했습니다: " + fail(e); render(); });
        } })
      ])];
      if (pastNote) pk.push(el("p", { class: "hint", role: "status", text: pastNote }));
      if (past && past.length) {
        var pt = el("table", {}, [el("thead", {}, [el("tr", {}, ["발송일", "주문", "송장번호 붙음", "남은 것", ""].map(function (h) { return el("th", { text: h }); }))])]);
        var pb = el("tbody"); pt.appendChild(pb);
        past.forEach(function (b) {
          pb.appendChild(el("tr", {}, [
            el("td", { text: b.ship_date }), el("td", { text: b.orders + "건" }), el("td", { text: b.tracked + "건" }),
            el("td", { class: b.orders - b.tracked ? "bad" : "", text: b.orders - b.tracked ? (b.orders - b.tracked) + "건" : "없음" }),
            el("td", {}, [el("button", { type: "button", text: pastOpen && pastOpen.id === b.id ? "닫기" : "주문 보기", onclick: function () {
              if (pastOpen && pastOpen.id === b.id) { pastOpen = null; render(); return; }
              API.orders(b.id).then(function (rows) { pastOpen = { id: b.id, date: b.ship_date, rows: rows }; render(); }, function (e) { pastNote = "불러오지 못했습니다: " + fail(e); render(); });
            } })])
          ]));
        });
        pk.push(el("div", { class: "tablewrap" }, [pt]));
      }
      if (pastOpen) {
        var ot = el("table", {}, [el("thead", {}, [el("tr", {}, ["곳", "주문번호", "받는 분", "품목", "박스", "택배", "송장번호"].map(function (h) { return el("th", { text: h }); }))])]);
        var ob = el("tbody"); ot.appendChild(ob);
        pastOpen.rows.forEach(function (r) {
          ob.appendChild(el("tr", {}, [
            el("td", { text: CH[r.channel] || r.channel }), el("td", { text: r.order_no }), el("td", { text: r.name }), el("td", { class: "wide", text: r.label || "" }),
            el("td", { text: r.box || "" }), el("td", { text: r.carrier === "cj" ? "CJ" : r.carrier === "post" ? "우체국" : "" }),
            el("td", { class: r.tracking_no ? "" : "bad", text: r.tracking_no || "아직 없음" })
          ]));
        });
        pk.push(el("h2", { text: pastOpen.date + " 묶음 " + pastOpen.rows.length + "건" }), el("div", { class: "tablewrap" }, [ot]));
      }
      pastPanel = el("section", { class: "panel" }, pk);
    }

    /* 후처리 */
    var postPanel = null;
    if (trackings.length) {
      var dateIn = el("input", { type: "text", id: "ship-date", "aria-label": "발송일", style: "width:130px" });
      dateIn.value = shipDate;
      dateIn.addEventListener("change", function () { shipDate = dateIn.value.trim(); render(); });
      var kids = [
        el("h2", { text: "5. 후처리: 송장번호 " + trackings.length + "개 (CJ " + trackings.filter(function (t) { return t.carrier === "cj"; }).length + " · 우체국 " + trackings.filter(function (t) { return t.carrier === "post"; }).length + ")" }),
        el("p", { class: "hint", text: "순서: ① 네이버 주문 파일을 올린다(이미 올렸으면 그대로) ② CJ 에서 받은 결과 파일을 올린다 ③ 아래 「네이버 발송 처리 엑셀 받기」로 받은 파일을 네이버에 올린다." }),
        el("p", { class: "hint", text: "택배사 결과 표의 고객주문번호로 주문을 찾습니다. 그 칸이 비어 있으면 받는 분 이름으로 찾되, 같은 이름이 둘 이상이면 넣지 않고 세어만 둡니다." }),
        el("div", { class: "row" }, [el("label", { for: "ship-date", text: "발송일" }), dateIn])
      ];
      function statLine(st) {
        var line = el("div", { class: "stats" }, [
          el("span", { text: "주문 " + st.orders + "건 중 번호로 맞춤 " + st.byKey + " · 이름으로 맞춤 " + st.byName }),
          st.none ? el("span", { class: "bad", text: "송장 없음 " + st.none + "건" }) : null,
          st.clash ? el("span", { class: "bad", text: "이름이 겹쳐 못 정함 " + st.clash + "건" }) : null
        ]);
        if (!st.named.length) return line;
        // 이름으로 맞춘 줄은 눈으로 확인할 수 있게 따로 보여 준다(감사 12-09)
        var t = el("table", { class: "named" }, [el("thead", {}, [el("tr", {}, ["주문번호", "받는 분", "송장번호"].map(function (h) { return el("th", { text: h }); }))])]), tb = el("tbody");
        st.named.forEach(function (n) { tb.appendChild(el("tr", {}, n.map(function (v) { return el("td", { text: v }); }))); });
        t.appendChild(tb);
        return el("div", {}, [line, el("p", { class: "hint", text: "이름으로 맞춘 주문입니다. 받는 분과 송장번호가 맞는지 한 번 확인해 주세요." }), el("div", { class: "scroll" }, [t])]);
      }
      var naverTables = tables.filter(function (t) { return t.channel === "naver"; });
      if (naverTables.length) {
        var merged = { head: naverTables[0].head, col: naverTables[0].col, rows: [] };
        naverTables.forEach(function (t) { if (t.head.join("\t") === merged.head.join("\t")) merged.rows = merged.rows.concat(t.rows); });
        var fn = fillTable(merged, "naver");
        kids.push(el("h2", { text: "네이버 발송 처리용" }), statLine(fn.st), outBox("out-naver", "네이버 발송 처리", fn.rows, merged.rows.length, "네이버발송"));
      } else kids.push(el("p", { class: "hint", text: "네이버: 주문 표를 위 칸에 붙여 넣으면 송장번호를 채운 엑셀 받기 버튼이 여기에 나옵니다." }));
      if (idusForms.length) {
        var fi = fillTable(idusForms[0], "idus");
        kids.push(el("h2", { text: "아이디어스 발송 처리용" }), statLine(fi.st), outBox("out-idus", "아이디어스 발송 처리", fi.rows, idusForms[0].rows.length, "아이디어스발송"));
      } else kids.push(el("p", { class: "hint", text: "아이디어스: 발송 양식(id, 주문번호, 운송장 칸이 있는 표)을 위 칸에 붙여 넣으면 채운 엑셀 받기 버튼이 여기에 나옵니다." }));
      if (API) {
        kids.push(el("h2", { text: "서버에 남기기" }),
          el("p", { class: "hint", text: "서버에 저장해 둔 주문 가운데 아직 송장번호가 없는 것에, 위에서 읽은 송장번호를 같은 방법(번호 먼저, 없으면 하나뿐인 이름)으로 맞춰 남깁니다." }),
          el("div", { class: "row" }, [el("button", { type: "button", class: "primary", disabled: busy, text: "송장번호를 서버에 남기기", onclick: function () {
            busy = true; trackNote = "맞추는 중입니다."; render();
            API.pending().then(function (rows) {
              var names = {}, out = [], miss = 0;
              rows.forEach(function (r) { names[r.name] = (names[r.name] || 0) + 1; });
              rows.forEach(function (r) {
                var f = findTracking(PREFIX[r.channel] + "-" + r.order_no, r.name, r.phone, names[r.name]);
                if (f.t) out.push({ channel: r.channel, order_no: r.order_no, carrier: f.t.carrier, tracking_no: f.t.no }); else miss++;
              });
              if (!out.length) return { updated: 0, miss: miss };
              return API.saveTracking(out).then(function (res) { return { updated: res.updated, miss: miss }; });
            }).then(function (res) {
              busy = false; past = null; pastOpen = null;
              trackNote = "주문 " + res.updated + "건에 송장번호를 남겼습니다." + (res.miss ? " 맞는 송장번호를 찾지 못한 주문이 " + res.miss + "건 남아 있습니다." : " 송장번호가 없는 주문은 이제 없습니다.");
              render();
            }, function (e) { busy = false; trackNote = "남기지 못했습니다: " + fail(e); render(); });
          } })]));
        if (trackNote) kids.push(el("p", { class: "hint", role: "status", text: trackNote }));
      }
      postPanel = el("section", { class: "panel" }, kids);
    }

    app.appendChild(el("div", { class: "two" }, [left, right]));
    if (mapPanel) app.appendChild(mapPanel);
    app.appendChild(bottom);
    if (outPanel) app.appendChild(outPanel);
    if (postPanel) app.appendChild(postPanel);
    if (pastPanel) app.appendChild(pastPanel);
    if (keepFocus) { var f = document.getElementById(keepFocus); if (f) f.focus(); }
  }
  window.__parse = parse; window.__calc = calc;
  window.__state = function () { return allOrders().map(function (o) { return { ch: o.channel, no: o.orderNo, name: o.name, lines: o.lines, p: problems(o), c: calc(o) }; }); };
  render();
};
