// tools/build_product_seed.py 가 prototypes/paste-order/src.html 에서 만든다. 직접 고치지 않는다.
// 시험 깃발은 이 파일이 읽힐 때 한 번만 본다. 나중에 켜도 시험 고리는 걸리지 않는다. 사이트 코드에는 이 깃발을 켜는 줄이 없다.
(function () {
var TEST = window.__hanetteTest === true;
window.HanetteOrders = function (app, DATA, API) {
  "use strict";
  var UI = window.HanetteUI, el = UI.el, fail = UI.fail;
  var SAMPLE = "받는분: 시험-홍길동\n010-0000-0000\n(00000) 경기도 시험시 시험구 시험로 12, 101동 202호\n우유1000 2개, 플대 1, 그릭 2병\n스트링 3\n문 앞에 놓아 주세요";
  var SAMPLE_NAVER = ["상품주문번호\t주문번호\t수취인명\t상품명\t옵션정보\t수량\t상품별 총 주문금액\t배송지\t수취인연락처1\t배송메세지\t우편번호\t구매자명\t1년 주문건수",
    "900000001\t800000001\t시험-가나\t하네뜨목장 1000ml 아침에 목장에서 바로짠 무항생제 우유\t\t2\t20000\t서울특별시 시험구 시험로 1\t010-0000-0000\t\t00000\t시험-가나\t1",
    "900000002\t800000001\t시험-가나\t하네뜨목장 아낌없이 듬뿍담은 과일요거트 330ml 딸기 블루베리 망고 치아씨드 수제요플레\t과일종류: 수제 딸기 요거트\t1\t9000\t서울특별시 시험구 시험로 1\t010-0000-0000\t\t00000\t시험-가나\t1",
    "900000003\t800000002\t시험-다라\t하네뜨목장 짜지않은 스트링 치즈 110g, 손으로 만드는 우유치즈, 아이들 안심간식\t\t3\t31000\t부산광역시 시험구 시험길 2\t010-0000-0000\t=부재 시 문 앞\t00000\t시험-다라\t5",
    "900000004\t800000003\t시험-마바\t지어낸 새 상품 이름\t\t1\t5000\t대전광역시 시험구 시험로 3\t010-0000-0000\t\t00000\t시험-마바\t40"].join("\n");

  var itemByLabel = {}, nameKeys = [];
  var teach = { rules: [], aliases: [], has: false };   // 102장: 가르친 것(아래 teachLoad · 글 읽기 parse 가 쓴다)
  // 제품 자료에서 찾기 표를 짓는다(처음 한 번 · 돌아올 때 자료를 다시 읽은 뒤)
  function index() {
    itemByLabel = {};
    DATA.items.forEach(function (i) { itemByLabel[i.label] = i; });
    nameKeys = Object.keys(DATA.names).sort(function (a, b) { return b.length - a.length; });
  }
  index();
  var REGION = /(특별시|광역시|특별자치|경기|강원|충북|충남|충청|전북|전남|전라|경북|경남|경상|제주|서울|부산|대구|인천|광주|대전|울산|세종)/;
  var CH = { naver: "네이버", idus: "아이디어스", coupang: "쿠팡", phone: "건별주문" }, PREFIX = { naver: "N", idus: "I", coupang: "C", phone: "P" };
  // 서버에 저장할 수 있는 곳(쿠팡은 SQL 0019 뒤부터).
  var SAVE_CH = { naver: 1, idus: 1, coupang: 1, phone: 1 };
  // 곳마다 주문 파일의 칸 이름
  var FIELD = {
    naver: { name: ["수취인명"], phone: ["수취인연락처1"], memo: ["배송메세지"], product: ["상품명"], option: ["옵션정보"], qty: ["수량"], buyer: ["구매자명"] },
    idus: { name: ["받는분"], phone: ["전화번호"], addr: ["주소"], memo: ["요청사항"], product: ["작품명"], option: ["옵션"], qty: ["수량"], buyer: ["주문자"] },
    coupang: { name: ["수취인이름"], phone: ["수취인전화번호"], addr: ["수취인 주소"], memo: ["배송메세지"], product: ["등록상품명"], option: ["등록옵션명"], qty: ["구매수(수량)"], buyer: ["구매자"] }
  };
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function norm(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }

  /* ---------- 한 건짜리 글 읽기 (전화·카톡) ---------- */
  function parse(text) {
    var out = { name: "", phone: "", zip: "", addr: "", memo: "", lines: [], left: [] };
    // 102장: 가르친 「무시」 말은 지우고 읽는다 · 「메모」 말이 든 줄(아는 품목이 없는 줄)은 배송 메모로 본다
    teachWords("ignore").forEach(function (w) { text = text.split(w).join(" "); });
    var memoWords = teachWords("memo");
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
      if (memoWords.some(function (w) { return rest.indexOf(w) >= 0; }) && !nameKeys.some(function (k) { return rest.indexOf(k) >= 0; })) { out.memo = (out.memo ? out.memo + " " : "") + norm(rest); return; }
      var found = false;
      nameKeys.forEach(function (key) {
        // 118장: 제품 이름 뒤의 크기(330ml · 90g · 1.8kg)를 개수로 읽지 않는다(「딸기 330ml 2개」 가 330개로 들어가던 것). 이름에 없는 크기면 남은 글로 보여 확인하게 한다.
        var unit = "(?:kg|g|ml|l|그램|그람|킬로|리터)(?![a-z가-힣])";
        var re = new RegExp(esc(key) + "\\s*(?:\\(?(\\d+(?:\\.\\d+)?\\s*" + unit + ")\\)?)?\\s*(?:[x×*]\\s*)?(?:(\\d{1,3})(?!\\d|\\s*" + unit + "))?\\s*(?:개|병|통|팩|봉|세트)?", "gi");
        rest = rest.replace(re, function (all, size, qty) {
          found = true;
          if (size && (key + DATA.names[key]).replace(/\s/g, "").toLowerCase().indexOf(size.replace(/\s/g, "").toLowerCase()) < 0) out.left.push(key + " " + size + " (크기 확인)");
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
      if (h.indexOf("운송장번호") >= 0 && (h.indexOf("받는분명") >= 0 || h.indexOf("받는분성함") >= 0)) { ch = "cjout"; break; }   // 받는분성함 = 우리 접수 파일에 운송장번호 칸을 더해 채운 것
      if (h.indexOf("등기번호") >= 0 && h.indexOf("수취인명") >= 0) { ch = "postout"; break; }
      if (h.indexOf("운송장") >= 0 && h.indexOf("주문번호") >= 0 && h.indexOf("받는분") >= 0) { ch = "idusform"; break; }
      if (h.indexOf("상품주문번호") >= 0 && h.indexOf("수취인명") >= 0) { ch = "naver"; break; }
      if (h.indexOf("작품명") >= 0 && h.indexOf("받는분") >= 0) { ch = "idus"; break; }
      if (h.indexOf("묶음배송번호") >= 0 && h.indexOf("수취인이름") >= 0) { ch = "coupang"; break; }
    }
    if (!ch) return null;
    var col = {}; h.forEach(function (name, idx) { if (name && !(name in col)) col[name] = idx; });
    return { channel: ch, col: col, head: rows[i], rows: rows.slice(i + 1) };
  }
  // 쿠팡은 서버 변환표가 아직 없다. 화면에서 이어 준 쿠팡 상품 이름은 이 기기에 기억해 둔다(상품 이름뿐 · 고객 정보 아님).
  var ALIAS_KEY = "hanette.orders.alias.coupang";
  function loadAlias() { var out = {}; try { var m = JSON.parse(localStorage.getItem(ALIAS_KEY) || "{}"); Object.keys(m).forEach(function (k) { if (k.indexOf("coupang|") === 0 && typeof m[k] === "string") out[k] = m[k]; }); } catch (e) {} return out; }
  function keepAlias() { try { var m = {}; Object.keys(extraAlias).forEach(function (k) { if (k.indexOf("coupang|") === 0) m[k] = extraAlias[k]; }); localStorage.setItem(ALIAS_KEY, JSON.stringify(m)); } catch (e) {} }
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
  //   84장(회원님 12-17): 위 네이버 기준(30건 · 19,500/17,500/14,500 · 30,000/24,000)을 버리고 아래 아이디어스 기준을 쓴다. 주문건수는 그대로 파일의 1년 주문건수.
  function naverGift(o) {
    o.grade = null; o.gift = null;
    if (o.count == null) return;                       // 주문건수 칸이 없는 표: 등급을 정하지 못한다
    o.cross = otherOf(o); var c = o.count + o.cross;   // 90장: 통합 등급 — 다른 곳의 같은 사람 주문 수를 더한다
    var g = IDUS_GRADES[c < 2 ? 0 : c < 10 ? 1 : 2];   // 84장(회원님 12-17 「아이디어스 기준으로 모두 맞춰」): 등급 · 사은품 금액을 아이디어스 것으로
    o.grade = g[0]; o.gradeText = g[1];
    if (o.amount == null) return;                      // 금액 칸이 없는 표: 사은품을 정하지 못한다
    o.gift = o.amount < g[2] ? "" : o.amount < g[3] ? "[작은]" : "[마음]";
  }
  // 아이디어스 등급 · 사은품: 기존 취합 시트(1차변환 X~AA열)의 수식 그대로.
  //   등급 = 주문 수 2 미만 [N] · 10 미만 [재구매하뜨님] · 그 이상 [단골하뜨님]. 주문 수 = 서버의 지난 주문 수 + 이번 주문 1(두 번째 주문부터 재구매).
  //   사은품 = 주문 금액((결제금액 + 배송비)의 주문별 합)이 17,000 미만이면 없음 · 등급별 둘째 금액 미만이면 [작은] · 그 이상 [마음].
  var IDUS_GRADES = [["new", "[N]", 17000, 40000], ["repeat", "[재구매하뜨님]", 17000, 35000], ["regular", "[단골하뜨님]", 17000, 27000]];
  // 84장: 쿠팡도 같은 기준. 지난 주문 수는 「곳|주문자」 → 수(쿠팡은 옮긴 명단이 없어 이 사이트에 저장된 쿠팡 주문만 센다).
  //   곳마다 따로 세는 것은 통합 등급(회원님 12-17 · 같은 이름 거르기 정할 때까지 홀드) 전의 임시.
  var idusN = null, idusWhy = "", idusAsked = "";      // idusN: 「곳|주문자」 → 지난 주문 수(서버에서 읽음). null = 아직 모름
  var COUNTED = { idus: 1, coupang: 1 };
  // 90장(회원님 12-17 「통합 등급 · 주문자 이름인데 중복을 거를 방법」): 자기 곳의 수(위)에 다른 곳에 저장된 「같은 사람」 주문 수를 더한다.
  //   같은 사람 = 주문자 이름이 같고 + 전화 뒤 8자리가 같음. 이름만 같고 전화가 다르면 동명이인으로 보고 더하지 않는다(적게 세는 쪽 · 서버 buyer_other_counts).
  //   전화는 주문 파일의 받는 분 전화다(주문자 전화 칸이 없는 곳이 있어서 · 선물로 다른 분께 보내면 그 주문은 같은 사람으로 잡히지 않는다).
  var otherN = null, otherWhy = "";                    // otherN: 「이름|전화8|곳」 → 수. null = 아직 모름(0 으로 센다)
  function otherOf(o) {
    var ph = digits(o.phone).slice(-8), t = 0, bn = String(o.buyer || "").trim();   // 서버는 이름 앞뒤 빈칸을 떼고 돌려준다(0023 btrim)
    if (!otherN || !bn || ph.length < 8) return 0;
    ["naver", "idus", "coupang"].forEach(function (c) { if (c !== o.channel) t += otherN[bn + "|" + ph + "|" + c] || 0; });
    return t;
  }
  function idusGift(o) {
    o.grade = null; o.gift = null;
    var k = o.channel + "|" + o.buyer;
    if (!idusN || !o.buyer || !(k in idusN)) return;
    o.cross = otherOf(o);
    var n = idusN[k] + 1 + o.cross, g = IDUS_GRADES[n < 2 ? 0 : n < 10 ? 1 : 2];
    o.count = n; o.grade = g[0]; o.gradeText = g[1];
    if (o.amount == null) return;
    o.gift = o.amount < g[2] ? "" : o.amount < g[3] ? "[작은]" : "[마음]";
  }
  function readTable(tb) {
    var col = tb.col, ch = tb.channel, byNo = {}, order = [], skipped = 0;
    function get(r, names) { for (var i = 0; i < names.length; i++) if (names[i] in col) { var v = norm(r[col[names[i]]]); if (v) return v; } return ""; }
    var F = FIELD[ch];
    // 네이버 등급 · 사은품을 정하는 칸. 이름이 조금 달라도(「최종 상품별 총 주문금액」처럼) 찾는다. 정확한 이름이 먼저다.
    // 정확한 이름이 없고 비슷한 이름이 꼭 하나일 때만 그 칸을 쓴다. 둘 이상이면 고르지 않는다(엉뚱한 칸으로 등급을 매기지 않게 · 감사 12-15) — 알림이 후보를 보여 준다.
    function findCol(exact, re) { if (exact in col) return exact; var ks = Object.keys(col).filter(function (k) { return re.test(k); }); return ks.length === 1 ? ks[0] : null; }
    var cCount = ch === "naver" ? findCol("1년 주문건수", /주문\s*건수/) : null, cAmt = ch === "naver" ? findCol("상품별 총 주문금액", /총\s*주문\s*금액/) : null;
    // 아이디어스 옵션 칸의 「발송일정확인 : …」 안내 글은 제품이 아니다(기존 시트 1차변환 N열이 지우던 것). 「|」로 나뉜 조각 가운데 그것만 뺀다.
    function cleanOpt(v) { return ch !== "idus" ? v : norm(v.split("|").filter(function (x) { return !/^\s*발송일정확인/.test(x); }).join(" ")); }
    tb.rows.forEach(function (r) {
      var no = get(r, ["주문번호"]); if (!no) { skipped++; return; }
      var o = byNo[no];
      if (!o) {
        var memo = get(r, F.memo);
        o = byNo[no] = { channel: ch, orderNo: no, lines: [], left: [],
          name: get(r, F.name),
          zip: get(r, ["우편번호", "(우편번호)"]),
          addr: ch === "naver" ? (get(r, ["배송지", "기본+상세 배송지"]) || norm(get(r, ["기본배송지"]) + " " + get(r, ["상세배송지"]))) : get(r, F.addr),
          phone: get(r, F.phone),
          memo: memo === "-" ? "" : memo,              // 아이디어스는 빈 요청사항을 「-」로 준다
          buyer: get(r, F.buyer),
          src: ch === "naver" || ch === "coupang" ? { head: tb.head, rows: [] } : null };   // 90장: 원래 줄(후처리가 원래 파일 없이 발송 파일을 만들 때)
        if (ch === "naver") { o.count = cCount ? num(get(r, [cCount])) : null; o.amount = cAmt ? 0 : null; }
        else if (ch === "idus") o.amount = "결제금액" in col ? 0 : null;      // 기존 시트: 주문 금액 = (결제금액 + 배송비)의 주문별 합
        else if (ch === "coupang") o.amount = "결제액" in col ? 0 : null;     // 84장: 쿠팡 = (결제액 + 배송비)의 주문별 합(아이디어스와 같은 셈 · 추정)
        order.push(o);
      }
      if (o.src) o.src.rows.push(r);
      var product = get(r, F.product), option = cleanOpt(get(r, F.option));
      var qty = parseInt(get(r, F.qty), 10); if (!(qty > 0)) qty = 1;
      if (o.amount != null) o.amount += ch === "naver" ? num(get(r, [cAmt])) : num(get(r, [ch === "coupang" ? "결제액" : "결제금액"])) + num(get(r, ["배송비"]));
      // 옵션에 이름이 있으면 옵션이 먼저다(과일 요거트처럼 옵션이 실제 제품인 경우).
      // 쿠팡은 옵션이 「1개 1000ml」처럼 제품마다 겹치므로 상품명 + 옵션을 한 이름으로 본다.
      if (ch === "coupang") o.lines.push({ label: findItem(ch, [norm(product + " " + option), product]), src: norm(product + " " + option), qty: qty });
      else o.lines.push({ label: findItem(ch, [option, product]), src: option || product, qty: qty });
    });
    order.forEach(function (o) { o.lines = mergeLines(o.lines); if (ch === "naver") naverGift(o); else if (COUNTED[ch]) idusGift(o); });
    return { orders: order, skipped: skipped };
  }

  /* ---------- 무게 · 박스 ---------- */
  function calc(order) {
    // 80장: 상품이 아닌 송장(기타 · 회원님 12-17 「상품이 아닌 기타 송장도 있을 수 있겠다」) — 품목 없이 내용 글과 박스를 손으로 고른다.
    // 89장(회원님 12-17 「텍스트로 기입하는 방식도 · 커스터마이징 된 개념」): 직접 적는 품목은 목록 제품과 함께 쓸 수 있다. 무게를 셀 수 없으니 박스는 손으로.
    if (order.etc) {
      var ek = 0, eu = [];
      order.lines.forEach(function (l) { var it = l.label ? itemByLabel[l.label] : null; if (!it) eu.push(l.label || l.src); else if (it.kg != null) ek += it.kg * l.qty; });
      return { kg: Math.round(ek * 100) / 100, unknown: eu, box: DATA.boxes.filter(function (b) { return b[0] === order.etc.box; })[0] || null };
    }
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
    if (o.etc) { if (!o.etc.text) p.push("직접 적는 품목 없음"); if (!calc(o).box) p.push("박스 없음"); o.lines.forEach(function (l) { if (!l.label) p.push("모르는 상품"); }); return p; }
    if (!o.lines.length) p.push("품목 없음");
    o.lines.forEach(function (l) {
      if (!l.label) p.push("모르는 상품");
      else if (itemByLabel[l.label].kg == null) p.push("무게 없는 제품: " + l.label);
    });
    return p;
  }
  // 택배 품목명에 붙는 고정 문구(어디서 주문했는지 + 냉장 보관). 네이버는 기존 시트 값 그대로, 나머지는 회원님이 정한 곳 이름을 같은 틀에 넣음.
  var MENTS = { naver: "[냉장보관해주세요♥_하네뜨스토어♥]", idus: "[냉장보관해주세요♥_하네뜨idus♥]", coupang: "[냉장보관해주세요♥_하네뜨쿠팡♥]", phone: "[냉장보관해주세요♥_하네뜨♥]" };   // 회원님 12-15: 아이디어스 = 하네뜨idus · 쿠팡 = 하네뜨쿠팡 · 일반(건별)주문 = 하네뜨♥
  // 택배 품목명. 네이버 · 아이디어스는 기존 시트(주문최종 I열)의 꼴: 등급 + 제품*수량개 / … + 사은품(없으면 /) + 고정 문구 + 박스(kg 뺌).
  // 등급 · 사은품을 모르면(칸이 없는 표 · 아이디어스는 지난 주문 기록이 아직 없음) 그 둘만 빼고 문구와 박스는 싣는다(회원님 12-15).
  function itemText(order, c) {
    if (order.etc && !order.lines.length) return order.etc.text;
    var ment = MENTS[order.channel];
    if (!ment) return order.lines.map(function (l) { return (l.label || "?") + " " + l.qty; }).join(" / ");
    c = c || order.c || calc(order);
    var known = order.grade && order.gift != null;
    return (known ? order.gradeText + " " : "") + order.lines.map(function (l) { return (l.label || "?") + "*" + l.qty + "개"; }).concat(order.etc ? [order.etc.text] : []).join(" / ") + " " + (known ? (order.gift || "/") + " " : "") + ment + (c.box ? c.box[0].replace("kg", "") : "");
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
  function xlsx(rows, sheet) {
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
      ["xl/workbook.xml", X + '<workbook xmlns="' + M + 'spreadsheetml/2006/main" xmlns:r="' + M + 'officeDocument/2006/relationships"><sheets><sheet name="' + xesc(sheet || "Sheet1") + '" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ["xl/_rels/workbook.xml.rels", X + '<Relationships xmlns="' + M + 'package/2006/relationships"><Relationship Id="rId1" Type="' + M + 'officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + M + 'officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>'],
      ["xl/worksheets/sheet1.xml", X + '<worksheet xmlns="' + M + 'spreadsheetml/2006/main"><sheetData>' + body + "</sheetData></worksheet>"],
      ["xl/sharedStrings.xml", X + '<sst xmlns="' + M + 'spreadsheetml/2006/main" count="' + strs.length + '" uniqueCount="' + strs.length + '">' + strs.map(function (v) { return '<si><t xml:space="preserve">' + xesc(v) + "</t></si>"; }).join("") + "</sst>"]
    ]);
  }
  function download(name, rows, sheet) {
    var url = URL.createObjectURL(xlsx(rows, sheet)), a = el("a", { href: url, download: name });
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
  function today(shift) { return new Date(Date.now() + shift * 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  var cur = parse(""), curRaw = "", tables = [], singles = [], extraAlias = loadAlias(), seq = 0;
  var trackings = [], idusForms = [], shipDate = today(0);
  // 91장(회원님 12-18 「오늘 올린 파일만 기대했는데 이전에 올린 파일도 같이 취합」): 화면은 다른 화면에 다녀와도 올린 것을 붙잡아 둔다(일부러).
  //   그래서 탭을 연 채 날이 바뀌면 ① 전에 올린 주문 · 송장이 그대로 남고 ② 발송일도 그날에 머문다. 아래 둘로 막는다.
  //   contentDay = 지금 담긴 것을 처음 담은 날. 다른 날 담긴 것이 남아 있으면 새로 올리기 전에 「비우고 새로 담기 / 함께 담기」를 묻는다.
  //   shipAuto = 발송일을 손으로 고르지 않았음 — 그러면 날이 바뀔 때 발송일도 오늘로 따라간다.
  var contentDay = "", shipAuto = true;
  function hasContent() { return !!(tables.length || singles.length || trackings.length || idusForms.length); }
  function stale() { return hasContent() && contentDay && contentDay !== today(0); }
  function guard(fn, act) { if (stale()) { modal = { kind: "stale", go: fn, act: !!act }; render(); return true; } return false; }   // act = 저장 · 받기(비우면 이어 하지 않는다)
  function clearAll() {
    tables = []; singles = []; idusN = null; idusAsked = ""; idusWhy = ""; otherN = null; otherWhy = ""; extraAlias = loadAlias(); trackings = []; idusForms = []; taken = {}; edits = {}; renames = {}; bulkNew();
    contentDay = ""; day = null; near = null; srcDay = null; notes = [];
  }
  // 왼쪽 줄: 주문이 들어오는 곳. 쿠팡·반복주문은 자리만 있다.
  var ROWS = [["all", "전체"], ["naver", "네이버"], ["idus", "아이디어스"], ["coupang", "쿠팡"], ["repeat", "반복주문"], ["phone", "건별주문"]];
  var sel = "all", modal = null, notes = [], queue = [], expect = null, pick = null, pickExpect = null, dupSeen = 0, taken = {}, edits = {}, renames = {};
  // 111장(회원님 12-23 「송장만 올렸어 · 왜 그것만 올리면 안되지? 되게해야해」): 발송일이 달라도 앞뒤 14일의 저장된 주문에서 찾는다 { from, to, rows, err }
  var near = null, nearBusy = false;
  var srcDay = null, srcBusy = false;   // 90장: 그 발송일에 서버에 남긴 원래 주문 줄 { date, list, err }
  var rec = null, recBusy = "";   // 121장: 고른 발송일에 저장된 주문 { date, rows, err }
  var day = null, dayBusy = false, found = null, findBusy = false, findNote = "", findBad = false, findQ = "", findDay = "", findFrom = today(-14), findTo = today(7);
  var CARRIER = { cj: "CJ대한통운", post: "우체국택배" };
  // 119장(회원님 12-24): 아이디어스 발송 양식의 택배사 칸은 이름이 아니라 고유 코드를 받는다. CJ대한통운 = D01. 우체국 코드는 아직 모른다(전처럼 이름).
  var IDUS_CARRIER = { cj: "D01", post: CARRIER.post };
  // 카톡·전화 주문의 우리 번호: 담은 때(연월일-시분초) + 차례. 날이 달라도, 창을 새로 열어도 겹치지 않는다.
  function stamp() { var d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString(); return d.slice(2, 10).replace(/-/g, "") + "-" + d.slice(11, 19).replace(/:/g, ""); }
  var fileBusy = false, savedDate = "", busy = false, saveSkip = 0;
  function digits(v) { return String(v || "").replace(/\D/g, ""); }

  /* ---------- 후처리: 송장번호를 주문에 맞춘다 ---------- */
  // 116장(회원님 12-23 「네이버 · 아이디어스 · 쿠팡을 제외하고는 후처리가 필요없는 단계로 · 그 외 리스트는 예외처리 · 키워드가 적혀있으니」): 송장마다 어느 곳의 것인지 가른다.
  //   ① 고객주문번호 앞 글자(N · I · C · P) ② 품목명 끝에 우리가 적는 문구(MENTS: 하네뜨스토어 · 하네뜨idus · 하네뜨coupang/쿠팡). 품목명이 있는데 문구가 없으면 그 외(etc). 품목명도 번호도 없으면 모름("") = 전처럼 모두와 맞춰 본다.
  function placeOf(key, item) {
    var k = /^([NICP])-/.exec(key || ""); if (k) return { N: "naver", I: "idus", C: "coupang", P: "etc" }[k[1]];
    if (!item) return "";
    return /하네뜨\s*스토어/.test(item) ? "naver" : /하네뜨\s*idus|하네뜨\s*아이디어스/i.test(item) ? "idus" : /하네뜨\s*coupang|하네뜨\s*쿠팡/i.test(item) ? "coupang" : "etc";
  }
  function placeFits(t, ch) { return !t.at || (t.at === "etc" ? ch === "phone" : t.at === ch); }
  function readCarrier(tb) {
    var col = tb.col, cj = tb.channel === "cjout", added = 0, dup = 0, empty = 0;
    function cell(r, name) { return name in col ? norm(r[col[name]]) : ""; }
    tb.rows.forEach(function (r) {
      var no = digits(cell(r, cj ? "운송장번호" : "등기번호")); if (!no) { empty++; return; }
      if (trackings.some(function (t) { return t.no === no; })) { dup++; return; }
      var item = cell(r, "상품명") || cell(r, "품목명"), ky = cell(r, cj ? "고객주문번호" : "주문번호");
      trackings.push({ carrier: cj ? "cj" : "post", no: no, key: ky, item: item, at: placeOf(ky, item),
        name: cj ? cell(r, "받는분명") || cell(r, "받는분성함") : cell(r, "수취인명"), phone: digits(cell(r, "받는분전화번호")), day: cj ? cell(r, "접수일자").slice(0, 10) : "", mask: cell(r, "받는분전화번호").replace(/[^\d*]/g, "") });
      added++;
    });
    return (cj ? "CJ" : "우체국") + " 결과 표를 읽었습니다. 송장번호 " + added + "개를 담았습니다." + (dup ? " 이미 담긴 " + dup + "개는 건너뛰었습니다." : "") + (empty ? " 송장번호가 빈 줄 " + empty + "줄은 건너뛰었습니다." : "");
  }
  // 주문 하나에 맞는 송장을 찾는다. ① 고객주문번호 ② 없으면 이름(과 전화)이 양쪽에서 하나뿐일 때만
  function findTracking(key, name, phone, nameCount, ch) {
    var byKey = trackings.filter(function (t) { return t.key && t.key === key; });
    if (byKey.length === 1) return { t: byKey[0], how: "번호" };
    if (byKey.length > 1) return { t: null, how: "같은 주문번호에 송장 여러 개" };
    // 85장: CJ 결과 파일은 전화 일부가 별표로 가려져 온다(실제 12-15 파일 = 뒤 4자리 「010-1234-****」). 가린 자리만 빼고 나머지 숫자를 맞춰 본다 — 이름이 겹쳐도 가를 수 있게.
    var p = digits(phone);
    function maskOf(t) { return t.mask || t.phone || ""; }
    function seen(t) { var m = maskOf(t); return p.length >= 9 && m.length === p.length && m.replace(/\*/g, "").length >= 6; }   // 번호로 맞춰 볼 수 있음
    function phoneOk(t) {
      var m = maskOf(t);
      if (!seen(t)) return true;   // 한쪽 번호가 없거나 꼴이 달라 맞춰 볼 수 없으면 이름만(전과 같음)
      for (var i = 0; i < m.length; i++) if (m[i] !== "*" && m[i] !== p[i]) return false;
      return true;
    }
    function strong(t) { return seen(t); }
    var cand = trackings.filter(function (t) { return !/^[NIPC]-/.test(t.key) && t.name && t.name === name && placeFits(t, ch) && phoneOk(t); });
    if (!cand.length) return { t: null, how: "송장 없음" };
    if (cand.length > 1 || (nameCount > 1 && !strong(cand[0]))) return { t: null, how: "이름이 겹쳐 정하지 못함" };
    return { t: cand[0], how: "이름" };
  }
  // 120장(PR 3 보완): 주문 하나에 맞는 송장. 받을 파일 · 서버에 저장 · 화면의 목록이 모두 이 하나를 쓴다.
  //   고객주문번호와 곳 문구가 빠진 송장(at = etc)은 이름과 전화가 함께 맞으면 쿠팡에도 이어 준다(PR 3).
  //   다만 같은 분의 다른 주문이 아직 송장을 기다리면 어느 것의 송장인지 알 수 없으므로 아무 데도 넣지 않는다(twin).
  //   pool = 견줄 주문들(올린 것 + 서버에 저장된 앞뒤 14일). null = 아직 못 읽음 → 넣지 않는다.
  function maskFits(t, phone) {
    var m = t.mask || t.phone || "", p = digits(phone);
    return p.length >= 9 && m.length === p.length && m.replace(/\*/g, "").length >= 6 && m.split("").every(function (c, i) { return c === "*" || c === p[i]; });
  }
  function matchPool(rows) {
    return allOrders().map(function (o) { return { channel: o.channel, order_no: o.orderNo, name: o.name, phone: o.phone }; }).concat(rows || []);
  }
  function matchOrder(o, nameCount, pool) {
    var f = findTracking(PREFIX[o.channel] + "-" + o.order_no, o.name, o.phone, nameCount, o.channel), nm = norm(o.name), t = null;
    if (o.channel === "coupang" && !f.t && f.how === "송장 없음") {
      var xs = trackings.filter(function (x) { return !x.key && x.at === "etc" && nm && x.name === nm && maskFits(x, o.phone); });
      if (!xs.length) return f;
      if (xs.length > 1) return { t: null, how: "이름이 겹쳐 정하지 못함" };
      t = xs[0];
    } else if (o.channel === "phone" && f.t && f.how === "이름" && f.t.at === "etc") t = f.t;
    else return f;
    if (!pool) return { t: null, how: "저장된 주문을 아직 확인하지 못함" };
    var rivals = pool.filter(function (r) {
      if (r.channel === o.channel && (r.order_no === o.order_no || o.channel === "phone")) return false;   // 건별주문끼리는 전부터의 이름 규칙(findTracking)이 가른다
      if (o.channel === "phone" && r.channel !== "coupang") return false;
      return norm(r.name) === nm && (maskFits(t, r.phone) || digits(r.phone).length < 9);
    });
    // 서버에 이미 그 송장이 남은 주문이 있으면 그 주문의 것이다. 자기 송장이 따로 있는 주문은 견주지 않는다(올린 사본도 함께 뺀다).
    if (rivals.some(function (r) { return digits(r.tracking_no) === t.no; })) return { t: null, how: "송장 없음" };
    var done = {}; rivals.forEach(function (r) { if (r.tracking_no) done[r.channel + "|" + r.order_no] = 1; });
    if (rivals.some(function (r) { return !done[r.channel + "|" + r.order_no]; })) return { t: null, how: "같은 분의 다른 주문이 있어 정하지 못함", twin: t.no };
    return { t: t, how: "이름" };
  }
  function fillTable(tb, kind, pool) {
    var head = tb.head.slice(), col = {}, names = {}, st = { byKey: 0, byName: 0, none: 0, clash: 0, orders: 0, named: [], twins: [] }, seen = {};
    Object.keys(tb.col).forEach(function (k) { col[k] = tb.col[k]; });
    // 채울 칸이 표에 없으면 끝에 더한다
    (kind === "naver" ? ["배송방법", "택배사", "송장번호", "발송일"] : kind === "coupang" ? ["택배사", "운송장번호"] : ["운송장"]).forEach(function (k) { if (!(k in col)) { col[k] = head.length; head.push(k); } });
    var cNo = col["주문번호"], cName = col[kind === "naver" ? "수취인명" : kind === "coupang" ? "수취인이름" : "받는분"], cPhone = col[kind === "naver" ? "수취인연락처1" : kind === "coupang" ? "수취인전화번호" : "받는분전화번호"];
    tb.rows.forEach(function (r) { var k = norm(r[cNo]); if (k && !seen[k]) { seen[k] = 1; var n = norm(r[cName]); names[n] = (names[n] || 0) + 1; } });
    seen = {};
    var out = tb.rows.map(function (r) {
      r = r.slice(); while (r.length < head.length) r.push("");
      var no = norm(r[cNo]); if (!no) return r;
      var f = matchOrder({ channel: kind, order_no: no, name: norm(r[cName]), phone: cPhone != null ? r[cPhone] : "" }, names[norm(r[cName])], pool);
      if (!seen[no]) { seen[no] = 1; st.orders++; if (!f.t) { if (f.how === "송장 없음") st.none++; else { st.clash++; if (f.twin) st.twins.push([no, norm(r[cName]), f.twin]); } } else if (f.how === "번호") st.byKey++; else { st.byName++; st.named.push([no, norm(r[cName]), f.t.no]); } }
      if (!f.t) return r;
      if (kind === "naver") {
        r[col["배송방법"]] = "택배,등기,소포";
        r[col["택배사"]] = CARRIER[f.t.carrier];
        r[col["송장번호"]] = f.t.no;
        r[col["발송일"]] = shipDate;
      } else if (kind === "coupang") {
        // 쿠팡 파일은 택배사 칸에 판매자 기본 택배사가 이미 적혀 온다(「CJ 대한통운」). 그 택배사로 나가면 그대로 두고, 다를 때만 고쳐 적는다.
        if (f.t.carrier === "post") r[col["택배사"]] = "우체국"; else if (!/CJ/i.test(r[col["택배사"]])) r[col["택배사"]] = "CJ 대한통운";
        r[col["운송장번호"]] = f.t.no;
      } else {
        var cd = Object.keys(col).filter(function (k) { return k.indexOf("발송일") === 0; })[0], cm = Object.keys(col).filter(function (k) { return k.indexOf("배송방법") === 0; })[0], cc = Object.keys(col).filter(function (k) { return k.indexOf("택배사") === 0; })[0];
        if (cd) r[col[cd]] = shipDate;
        if (cm) r[col[cm]] = "택배";
        if (cc) r[col[cc]] = IDUS_CARRIER[f.t.carrier];
        r[col["운송장"]] = f.t.no;
      }
      return r;
    });
    return { st: st, rows: [head].concat(out).map(function (r) { return r.map(plain); }) };
  }

  // 올라와 있는 아이디어스 주문의 주문자 이름으로 서버에 지난 주문 수를 묻는다. 같은 물음은 다시 하지 않는다.
  function askIdus() {
    if (!API || !API.buyerCounts) return;
    var by = { idus: {}, coupang: {} }, nos = { idus: [], coupang: [] }, pairs = {}, allNos = [];
    tables.forEach(function (tb) { readTable(tb).orders.forEach(function (o) {
      allNos.push(o.orderNo);
      var ph = digits(o.phone).slice(-8), bn = String(o.buyer || "").trim(); if (bn && ph.length === 8) pairs[bn + "|" + ph] = [bn, ph];
      if (COUNTED[tb.channel]) { if (o.buyer) by[tb.channel][o.buyer] = 1; nos[tb.channel].push(o.orderNo); }
    }); });
    var chs = Object.keys(by).filter(function (c) { return Object.keys(by[c]).length; }), pk = Object.keys(pairs).sort();
    var sig = chs.map(function (c) { return c + ":" + Object.keys(by[c]).sort().join("\n") + "|" + nos[c].sort().join("\n"); }).join("#") + "#P:" + pk.join("\n");
    if ((!chs.length && !pk.length) || sig === idusAsked) return;
    idusAsked = sig;
    var pOther = pk.length && API.otherCounts ? API.otherCounts(pk.map(function (k) { return pairs[k]; }), allNos).then(function (rows) {
      var m = {}; (rows || []).forEach(function (r) { m[r.buyer + "|" + r.phone + "|" + r.channel] = r.n; }); otherWhy = ""; return m;
    }, function (e) { otherWhy = fail(e); return {}; }) : Promise.resolve({});
    var pOwn = Promise.all(chs.map(function (c) { return API.buyerCounts(c, Object.keys(by[c]).sort(), nos[c]); }));
    pOther.then(function (m) { if (sig === idusAsked) { otherN = m; render(); } });
    pOwn.then(function (all) {
      if (sig !== idusAsked || !chs.length) return;
      var m = {};
      chs.forEach(function (c, i) { Object.keys(by[c]).forEach(function (n) { m[c + "|" + n] = 0; }); (all[i] || []).forEach(function (r) { m[c + "|" + r.buyer] = r.n; }); });
      idusN = m; idusWhy = ""; render();
    }, function (e) { if (sig !== idusAsked) return; idusN = null; idusWhy = fail(e); render(); });
  }
  function allOrders() {
    var out = [];
    tables.forEach(function (tb) { out = out.concat(readTable(tb).orders); });
    // 미리보기에서 고친 내용(edits)과 「둘 다 저장」으로 새로 받은 번호(renames)를 입힌다. 올린 표 자체는 건드리지 않는다.
    out.forEach(function (o) {
      var k = key(o), e = edits[k];
      if (e) { o.name = e.name; o.phone = e.phone; o.zip = e.zip; o.addr = e.addr; o.memo = e.memo; o.lines = e.lines.map(function (l) { return { src: l.src, label: l.label, qty: l.qty }; }); o.edited = true; }
      if (renames[k]) { o.rawNo = o.orderNo; o.orderNo = renames[k]; }
    });
    return out.concat(singles);
  }
  function rawKey(o) { return o.channel + "|" + (o.rawNo || o.orderNo); }
  function openPre(o) {
    modal = { kind: "preedit", key: rawKey(o), single: singles.indexOf(o) >= 0 ? o : null,
      o: { channel: o.channel, orderNo: o.orderNo, name: o.name || "", phone: o.phone || "", zip: o.zip || "", addr: o.addr || "", memo: o.memo || "", lines: o.lines.map(function (l) { return { src: l.src, label: l.label, qty: l.qty }; }) } };
    render();
  }
  function say(text, bad) { notes.push({ text: text, bad: !!bad }); }
  var pastQ = "", pastRows = null, pastBusy = false, pastNote = "", pastBad = false;
  function pastFind() {
    var q = pastQ.trim(); if (!q) { pastNote = "이름이나 전화를 적어 주세요."; pastBad = true; render(); return; }
    pastBusy = true; pastNote = "찾는 중입니다."; pastBad = false; render();
    API.recent(q).then(function (rows) { pastBusy = false; pastRows = rows; pastNote = rows.length ? "고르면 아래 칸이 채워집니다(가장 최근 주문 기준 · " + rows.length + "명)." : "저장된 주문에서 찾지 못했습니다."; render(); },
      function (e) { pastBusy = false; pastRows = null; pastNote = "찾지 못했습니다: " + fail(e); pastBad = true; render(); });
  }
  // 104장(회원님 12-22 「반복구매는 고객정보를 입력할 수 있고 그 사람을 누르면 그 설정이 송장입력을 위한 양식에 들어와야해 · 주문자 주소, 전 주문 기록 리스트 중 선택」):
  //   반복주문 고객(repeat_customers · 0030)을 고르면 건별주문 입력 창이 받는 분 · 전화 · 주소 · 메모 · 늘 사는 품목으로 채워지고,
  //   그 분의 지난 주문 목록(이전 주문 불러오기)을 바로 띄워 하나를 고르면 품목이 그 주문대로 바뀐다. 담기 · 저장은 건별주문 그대로.
  var rep = { rows: null, has: true, busy: false, err: "" }, curRep = null;
  // 검색칸은 유지하고 결과만 바꿔 한글 조합과 커서 위치를 보존한다.
  function repResults(m) {
    var rq = norm(m.q).normalize("NFC").toLowerCase(), rd = rq.replace(/\D/g, "");
    var rl = (rep.rows || []).filter(function (c) {
      return !rq || String(c.name || "").normalize("NFC").toLowerCase().indexOf(rq) >= 0 || String(c.addr || "").normalize("NFC").toLowerCase().indexOf(rq) >= 0 || (rd.length >= 3 && String(c.phone || "").replace(/\D/g, "").indexOf(rd) >= 0);
    });
    return el("div", { id: "rep-results" }, [
      !rep.has ? el("p", { class: "warn", id: "rep-no30", text: "서버에 반복주문 고객 표가 아직 없습니다. 관리자가 서버 준비를 마친 뒤에 쓸 수 있습니다." }) : null,
      rep.err ? el("p", { class: "warn", text: "불러오지 못했습니다: " + rep.err }) : null,
      rep.busy && !rep.rows ? el("p", { class: "hint", role: "status", text: "불러오는 중입니다." }) :
      rep.has && !rl.length ? el("p", { class: "hint", id: "rep-none", text: (rep.rows || []).length ? "찾는 고객이 없습니다." : "아직 등록한 고객이 없습니다. 「새 고객」으로 넣거나, 건별주문 입력 창에서 「반복 고객으로 저장」을 눌러 주세요." }) :
      rep.has ? el("ul", { class: "past-list", id: "rep-list" }, rl.map(function (c) {
        var tail = c.phone ? " · ···" + String(c.phone).replace(/\D/g, "").slice(-4) : "", items = (c.lines || []).map(function (l) { return l.label + " " + l.qty; }).join(", ");
        return el("li", { class: "row" }, [el("button", { type: "button", class: "quiet", id: "rep-pick-" + c.id, text: c.name + tail + " · " + c.addr + (items ? " · " + items : ""), onclick: function () { repPick(c); } }),
          el("button", { type: "button", class: "quiet", id: "rep-edit-" + c.id, text: "고치기", onclick: function () { modal = repForm(c, m); render(); } })]); })) : null
    ].filter(Boolean));
  }
  function repRefresh() {
    var root = document.getElementById("rep-results");
    if (!modal || modal.kind !== "rep" || !root) return false;
    root.replaceWith(repResults(modal));
    var controls = document.getElementById("rep-controls"), add = document.getElementById("rep-import");
    if (controls) controls.style.display = rep.has ? "" : "none";
    if (add) add.disabled = !rep.has || rep.busy || !rep.rows || !!rep.err;
    return true;
  }
  function repSearch(m) {
    var input = el("input", { type: "search", id: "rep-q", placeholder: "이름 · 전화 · 주소로 찾기", "aria-label": "반복주문 고객 찾기", value: m.q || "" });
    var composing = false;
    input.addEventListener("compositionstart", function () { composing = true; });
    input.addEventListener("compositionend", function () { composing = false; m.q = input.value; repRefresh(); });
    input.addEventListener("input", function (e) { m.q = input.value; if (!composing && !e.isComposing) repRefresh(); });
    return input;
  }
  function repLoad(after, quiet) {   // quiet: 받는 분 칸에서 부를 때는 다시 그리지 않는다(치던 칸 · 목록이 그대로)
    rep.busy = true; rep.err = "";
    API.repList().then(function (rows) { rep.busy = false; rep.has = rows !== null; rep.rows = rows || []; if (after) after(); if (!quiet && !repRefresh()) render(); },
      function (e) { rep.busy = false; rep.rows = []; rep.err = fail(e); if (!quiet && !repRefresh()) render(); });
  }
  function repLinesText(lines) { return (lines || []).map(function (l) { return l.label + " " + l.qty; }).join("\n"); }
  // 품목 글: 한 줄에 「제품 이름 수량」(수량을 빼면 1). 제품 이름은 가르치기와 같은 찾기(findLabel).
  function repLinesParse(text) {
    var out = [], errs = [];
    String(text || "").split(/\r?\n/).forEach(function (ln) {
      var t = norm(ln); if (!t) return;
      var m = t.match(/^(.*?)\s*[x×*]?\s*(\d{1,3})\s*(?:개|병|통|팩|봉|세트)?$/), name = m && m[1] ? m[1] : t, qty = m && m[1] ? parseInt(m[2], 10) : 1;
      var f = findLabel(name); if (f.err) { errs.push(f.err); return; }
      if (!(qty > 0)) { errs.push("「" + t + "」 수량을 1 이상으로 적어 주세요."); return; }
      var same = out.filter(function (x) { return x.label === f.label; })[0];
      if (same) same.qty += qty; else out.push({ label: f.label, qty: qty });
    });
    if (out.length > 30) errs.push("늘 사는 품목은 30가지까지입니다(지금 " + out.length + "가지).");   // 서버 check 와 같은 상한(감사 104 관찰)
    return { lines: out, errs: errs };
  }
  function repPick(c) {
    var n = cur.n;
    cur = parse(""); cur.n = n;
    cur.name = c.name; cur.phone = c.phone || ""; cur.zip = c.zip || ""; cur.addr = c.addr; cur.memo = c.memo || "";
    var gone = 0;
    cur.lines = (c.lines || []).filter(function (l) { if (itemByLabel[l.label]) return true; gone++; return false; }).map(function (l) { return { src: l.label, label: l.label, qty: l.qty }; });
    curRaw = ""; curParsed = null; curRep = c.id;
    var dg = String(c.phone || "").replace(/\D/g, "");
    pastQ = dg.length >= 4 ? dg.slice(-4) : c.name; pastRows = null;
    modal = { kind: "phone" };
    pastNote = c.name + " 님 정보를 채웠습니다." + (gone ? " 지금 없는 제품 " + gone + "가지는 뺐습니다." : "") + " 아래 지난 주문을 고르면 품목이 그 주문대로 바뀝니다.";
    pastBad = !!gone; render();
    if (API.recent) API.recent(pastQ).then(function (rows) { pastRows = rows; if (!rows.length) pastNote += " (저장된 지난 주문은 없습니다.)"; render(); }, function () {});
  }
  // 104장 덧(회원님 12-22 「이름만 치면 아래에 뜨는 방식」): 받는 분 칸에 두 글자 이상 치면 바로 아래에 맞는 반복 고객과 지난 주문의 받는 분이 뜬다.
  //   반복 고객은 이미 읽어 둔 목록에서(처음 한 번 서버에서 읽음) 바로 거르고, 지난 주문은 잠깐 멈춘 뒤 서버에서 찾는다(이전 주문 불러오기와 같은 길).
  //   줄을 누르면 반복 고객 = 고객 고르기와 같게 · 지난 주문 = 이전 주문 불러오기와 같게 채운다. 칸을 다시 그리지 않고 목록만 바꾼다(초점이 남는다).
  var sugSeq = 0;
  function nameField(started) {
    var box = field("name", "받는 분", true, started), input = box.querySelector("input"), sug = el("ul", { class: "past-list name-sug", id: "name-sug", hidden: true });
    input.setAttribute("autocomplete", "off");
    function draw(q, reps, pasts) {
      sug.textContent = "";
      var items = reps.map(function (c) {
        var tail = c.phone ? " · ···" + String(c.phone).replace(/\D/g, "").slice(-4) : "";
        return el("li", {}, [el("button", { type: "button", class: "quiet", id: "name-sug-r" + c.id, text: "반복 고객 · " + c.name + tail + " · " + c.addr, onclick: function () { repPick(c); } })]);
      }).concat((pasts || []).filter(function (p) { return !reps.some(function (c) { return c.name === p.name && c.addr === p.addr; }); }).slice(0, 8).map(function (p, i) {
        var tail = p.phone ? " · ···" + String(p.phone).replace(/\D/g, "").slice(-4) : "";
        return el("li", {}, [el("button", { type: "button", class: "quiet", id: "name-sug-p" + i, text: "지난 주문 · " + p.name + tail + " · " + p.addr, onclick: function () { pastPick(p); } })]);
      }));
      items.forEach(function (x) { sug.appendChild(x); });
      sug.hidden = !items.length || norm(input.value) !== q;
    }
    function look() {
      var q = norm(input.value), my = ++sugSeq;
      if (q.length < 2) { sug.hidden = true; return; }
      var lq = q.toLowerCase(), reps = (rep.rows || []).filter(function (c) { return c.name.toLowerCase().indexOf(lq) >= 0; }).slice(0, 8);
      draw(q, reps, null);
      setTimeout(function () {
        if (my !== sugSeq || !API.recent) return;
        API.recent(q).then(function (rows) { if (my === sugSeq) draw(q, (rep.rows || []).filter(function (c) { return c.name.toLowerCase().indexOf(lq) >= 0; }).slice(0, 8), rows); }, function () {});
      }, 300);
    }
    if (API && API.recent) {
      input.addEventListener("input", function () { if (API.repList && rep.rows === null && !rep.busy) repLoad(look, true); look(); });
      input.addEventListener("keydown", function (e) { if (e.key === "Escape" && !sug.hidden) { e.stopPropagation(); sug.hidden = true; } });
    }
    return el("div", { class: "name-wrap" }, [box, sug]);
  }
  function repForm(base, back) {
    base = base || {};
    return { kind: "repedit", id: base.id || null, back: back, f: { name: base.name || "", phone: base.phone || "", zip: base.zip || "", addr: base.addr || "", memo: base.memo || "", lines: repLinesText(base.lines) } };
  }
  function pastPick(p) {
    pastBusy = true; render();
    API.one(p.channel, p.orderNo).then(function (o) {
      pastBusy = false;
      var n = cur.n;
      cur = parse(""); cur.n = n;
      cur.name = o.name; cur.phone = o.phone; cur.zip = o.zip; cur.addr = o.addr; cur.memo = o.memo;
      cur.lines = o.lines.filter(function (l) { return l.label; }).map(function (l) { return { src: l.label, label: l.label, qty: l.qty }; });
      // 90장(감사 88·89 덧): 지난 건별주문의 직접 적은 품목 글도 되살린다. 저장된 품목명 글(label)에서 제품 줄 뒤의 나머지가 그 글이다.
      var et = o.channel === "phone" ? etcFrom(o.label || "", cur.lines.length) : "";
      if (et) cur.etc = { text: et, box: o.box || "" };
      curRaw = ""; curParsed = null;
      pastRows = null; pastNote = o.name + " 님의 지난 주문을 불러왔습니다. 바뀐 것만 고쳐서 담아 주세요."; pastBad = false; render();
    }, function (e) { pastBusy = false; pastNote = "불러오지 못했습니다: " + fail(e); pastBad = true; render(); });
  }
  function etcFrom(label, nLines) {
    if (!label) return "";
    if (!nLines) return label;                       // 품목 없이 직접 적은 글만인 주문: 품목명 글 = 그 글
    var i = label.lastIndexOf(" " + MENTS.phone); if (i < 0) return "";
    return label.slice(0, i).split(" / ").slice(nLines).join(" / ").trim();
  }
  // 90장(회원님 12-17 「너의 결과와 수정된 버전을 비교분석해서 학습할 수 있는 구조」): 「글 읽기」로 읽어 낸 것과 담을 때의 것을 한 쌍으로 서버에 남긴다.
  //   칸마다 무엇이 고쳐졌는지(changed)도 함께. 보기 · 내려받기 · 지우기는 관리자만(서버 정책 · 90일 지나면 스스로 지워짐).
  var curParsed = null, curParsedRaw = "", isOwner = !!(API && API.isOwner);
  var PLOG_FIELDS = [["name", "받는 분"], ["phone", "전화"], ["zip", "우편번호"], ["addr", "주소"], ["memo", "배송 메모"], ["lines", "품목"], ["etc", "직접 적는 품목"], ["left", "읽지 못한 글이 남음"]];
  function plogLoad() {
    var m = modal; m.busy = true; m.err = "";
    API.parseLogs().then(function (rows) { m.busy = false; m.rows = rows || []; render(); }, function (e) { m.busy = false; m.rows = []; m.err = fail(e); render(); });
  }
  // 102장(회원님 12-21 「학습 일지를 관리자는 볼수 있게 · 학습을 위한 텍스트를 남기는 공간 · 실시간으로 학습」):
  //   가르치기 칸에 쓴 줄을 꼴로 나눈다. 「A = B」 부르는 이름(channel_aliases · phone) · 「무시: 말」 · 「메모: 말」 = 규칙(parse_teach) · 그 밖의 줄 = 자유 메모(note).
  //   규칙은 저장하는 즉시 이 기기의 글 읽기에 쓰이고, 다른 기기는 건별주문 창을 열 때 서버에서 다시 읽는다. 자유 메모는 사이트가 읽지 않는다(Claude 가 읽고 규칙을 고친다).
  function teachWords(kind) { return teach.rules.filter(function (r) { return r.kind === kind; }).map(function (r) { return r.body; }).filter(Boolean); }
  function teachLoad(after) {
    if (!API || !API.teachList) return;
    API.teachList().then(function (t) {
      teach.has = !!t.rules; teach.rules = t.rules || []; teach.aliases = t.aliases || [];
      teach.aliases.forEach(function (a) { if (a.label && itemByLabel[a.label] && DATA.names[a.src] !== a.label) { DATA.names[a.src] = a.label; index(); } });
      if (after) after(); else if (modal && (modal.kind === "teach" || modal.kind === "phone")) render();
    }, function () {});
  }
  function findLabel(b) {
    b = norm(b); if (!b) return { err: "제품 이름이 비어 있습니다." };
    if (itemByLabel[b]) return { label: b };
    if (DATA.names[b]) return { label: DATA.names[b] };
    var z = b.replace(/\s+/g, ""), hit = DATA.items.filter(function (i) { return !i.off && i.label.replace(/\s+/g, "").indexOf(z) >= 0; });
    if (hit.length === 1) return { label: hit[0].label };
    return { err: hit.length ? "「" + b + "」에 맞는 제품이 " + hit.length + "가지입니다. 제품 이름을 더 길게 적어 주세요." : "「" + b + "」 제품을 찾지 못했습니다." };
  }
  // 한 줄을 꼴로 나눈다 → { kind: alias|ignore|memo|note, src, label, body } 또는 { err }
  function teachLine(line) {
    var t = norm(line), m;
    if (!t) return null;
    m = t.match(/^(무시|메모)\s*[:：]\s*(.+)$/);
    if (m) { var w = m[2].trim(); if (w.length > 40) return { err: "「" + m[1] + "」 말은 40자까지입니다." };
      // 102장 덧(회원님 12-21): 무시 말은 글 전체에서 지우므로 짧으면 위험하다 — 2자 미만은 거절 · 2~3자는 저장하되 경고
      if (m[1] === "무시" && w.length < 2) return { err: "「무시」 말은 2자 이상이어야 합니다(「" + w + "」)." };
      return { kind: m[1] === "무시" ? "ignore" : "memo", body: w, warn: m[1] === "무시" && w.length <= 3 }; }
    m = t.match(/^(.+?)\s*(?:=|→|->)\s*(.+)$/);
    if (m) {
      var a = norm(m[1]), f = findLabel(m[2]);
      if (f.err) return { err: f.err };
      if (a.length > 40) return { err: "부르는 이름은 40자까지입니다." };
      if (itemByLabel[a]) return { err: "「" + a + "」은(는) 이미 제품 이름입니다." };
      if (DATA.names[a] === f.label) return { err: "「" + a + " = " + f.label + "」은(는) 이미 가르친 것입니다." };
      return { kind: "alias", src: a, label: f.label };
    }
    if (t.length > 500) return { err: "메모 한 줄은 500자까지입니다." };
    return { kind: "note", body: t };
  }
  // 가르치기: 줄마다 저장한다. 된 줄은 칸에서 빼고, 안 된 줄은 까닭과 함께 칸에 남긴다.
  function teachSave(m) {
    var lines = String(m.text || "").split(/\r?\n/), left = [], errs = [], warns = [], jobs = [], done = { alias: 0, ignore: 0, memo: 0, note: 0 };
    lines.forEach(function (ln) {
      var x = teachLine(ln); if (!x) return;
      if (x.err) { left.push(ln); errs.push(x.err); return; }
      if (x.kind !== "alias" && !teach.has) { left.push(ln); errs.push("서버에 가르치기 표가 아직 없어 「" + norm(ln) + "」은(는) 남기지 못했습니다(부르는 이름만 됩니다)."); return; }
      jobs.push(function () {
        var p = x.kind === "alias" ? API.addAlias("phone", x.src, x.label).then(function () { DATA.names[x.src] = x.label; index(); }) : API.teachAdd(x.kind, x.body);
        return p.then(function () { done[x.kind]++; if (x.warn) warns.push(x.body); }, function (e) { left.push(ln); errs.push(norm(ln) + ": " + fail(e)); });
      });
    });
    if (!jobs.length && !errs.length) { m.msg = "가르칠 글을 적어 주세요."; m.bad = true; render(); return; }
    m.busy = true; render();
    jobs.reduce(function (p, j) { return p.then(j); }, Promise.resolve()).then(function () {
      var got = [done.alias ? "부르는 이름 " + done.alias + "개" : "", done.ignore ? "무시 말 " + done.ignore + "개" : "", done.memo ? "메모 말 " + done.memo + "개" : "", done.note ? "메모 " + done.note + "줄" : ""].filter(Boolean);
      m.text = left.join("\n"); m.bad = !!(errs.length || warns.length);
      m.msg = (got.length ? got.join(" · ") + "을(를) 가르쳤습니다." + (done.alias + done.ignore + done.memo ? " 지금부터 글 읽기에 바로 쓰입니다." : "") + (done.note ? " 메모는 Claude 가 읽고 반영합니다." : "") : "") + (warns.length ? " 주의: 「" + warns.join("」, 「") + "」은(는) 짧은 말이라 이름·주소 안의 같은 글자도 지워집니다. 잘못 지워지면 아래 목록에서 지워 주세요." : "") + (errs.length ? " 남긴 줄: " + errs.join(" / ") : "");
      teachLoad(function () { m.busy = false; render(); });
    });
  }
  function snap(o) {
    return { name: o.name || "", phone: o.phone || "", zip: o.zip || "", addr: o.addr || "", memo: o.memo || "",
      lines: (o.lines || []).map(function (l) { return [l.label || "", l.qty]; }), etc: o.etc ? o.etc.text || "" : "", left: (o.left || []).slice() };
  }
  function logParse(fin) {
    if (!API || !API.logParse || !curParsed || !curParsedRaw.trim()) return;
    var a = curParsed, ch = [];
    ["name", "phone", "zip", "addr", "memo", "etc"].forEach(function (k) { if (norm(a[k]) !== norm(fin[k])) ch.push(k); });
    if (JSON.stringify(a.lines.slice().sort()) !== JSON.stringify(fin.lines.slice().sort())) ch.push("lines");
    if (a.left.length) ch.push("left");
    API.logParse({ raw: curParsedRaw.slice(0, 4000), parsed: a, final: fin, changed: ch }).then(null, function () { /* 기록은 덧일 — 실패해도 담기는 그대로 */ });
  }
  function info(title, text) { modal = { kind: "info", title: title, text: text }; }
  function tab() { var h = window.HanetteRoute.tab("orders"); return h === "post" || ((h === "find" || h === "prep" || h === "grade") && API) || (h === "items" && hasItems()) || (h === "cust" && API && API.custOrders) ? h : "pre"; }
  // 105장(회원님 12-22 고객 통합 리스트 = 작마클 양식 기준 · «결과도 일단 넣자»): 저장된 주문을 작마클 결과 양식 18칸으로 보인다(한 주문 = 한 줄).
  //   주문에서 채우는 칸: 거래일 · 고객명(주문자 · 없으면 받는 분) · 내역 · 금액 · 수량 · 구매장소 · 전화번호 · 비고(사은품) · 메모(배송 메모) · 등급.
  //   고객마다 적어 두는 칸(cust_profiles · 0032): per · 종료일 · M 가입 · 패키지 · 최초 유입경로 · 소개자 · 고객 비고 · 이메일. 고객 = 이름 + 전화 숫자.
  //   내려받기: 결과 18칸 · 입력 14칸 엑셀(이 기기로만).
  var CUST_RES = [["date", "거래일"], ["per", "per"], ["end_date", "종료일"], ["name", "고객명"], ["items", "내역"], ["amount", "금액"], ["qty", "수량"], ["place", "구매장소"], ["phone", "전화번호"], ["note", "비고"], ["memo", "메모"], ["m_join", "M 가입"], ["package", "패키지"], ["first_source", "최초 유입경로"], ["referrer", "소개자"], ["cust_note", "고객 비고"], ["grade", "등급"], ["email", "이메일"]];
  var CUST_IN = ["date", "name", "items", "amount", "qty", "place", "phone", "note", "memo", "m_join", "first_source", "referrer", "cust_note", "grade"];
  var CUST_PROF = [["per", "per", 40], ["end_date", "종료일", 20], ["m_join", "M 가입", 40], ["package", "패키지", 80], ["first_source", "최초 유입경로", 80], ["referrer", "소개자", 40], ["cust_note", "고객 비고", 300], ["email", "이메일", 120]];
  var cu = { from: "", to: "", q: "", ch: "", rows: null, prof: {}, has: true, busy: false, err: "" };
  function custKey(name, phone) { return norm(name) + "|" + String(phone || "").replace(/\D/g, "").slice(0, 15); }
  function custLoad() {
    if (!cu.from) { cu.to = today(0); cu.from = cu.to.slice(0, 8) + "01"; }
    cu.busy = true; cu.err = ""; render();
    Promise.all([API.custOrders(cu.from, cu.to), API.custProfiles()]).then(function (r) {
      cu.busy = false; cu.rows = r[0]; cu.has = r[1] !== null; cu.prof = {};
      (r[1] || []).forEach(function (p) { cu.prof[norm(p.name) + "|" + p.phone_key] = p; });
      render();
    }, function (e) { cu.busy = false; cu.err = fail(e); render(); });
  }
  function custLine(o) {
    var p = cu.prof[custKey(o.name, o.phone)] || {}, qty = 0;
    o.lines.forEach(function (l) { qty += l.qty || 0; });
    var v = { date: o.date, name: o.name, items: o.lines.map(function (l) { return l.label + " " + l.qty; }).join(", "), amount: o.amount == null ? "" : String(o.amount), qty: qty ? String(qty) : "",
      place: CH[o.channel] || o.channel, phone: o.phone, note: o.gift ? "사은품 " + o.gift : "", memo: o.memo, grade: o.grade };
    CUST_PROF.forEach(function (f) { v[f[0]] = p[f[0]] || ""; });
    return v;
  }
  function custShown() {
    var q = norm(cu.q).toLowerCase(), d = q.replace(/\D/g, "");
    return (cu.rows || []).filter(function (o) { return (!cu.ch || o.channel === cu.ch) && (!q || o.name.toLowerCase().indexOf(q) >= 0 || (d.length >= 3 && String(o.phone).replace(/\D/g, "").indexOf(d) >= 0)); });
  }
  function custView() {
    if (cu.rows === null && !cu.busy && !cu.err) { setTimeout(custLoad, 0); }
    var fi = el("input", { type: "date", id: "cust-from", value: cu.from, "aria-label": "시작일" }), ti = el("input", { type: "date", id: "cust-to", value: cu.to, "aria-label": "끝날" });
    fi.addEventListener("change", function () { cu.from = fi.value; }); ti.addEventListener("change", function () { cu.to = ti.value; });
    var qi = el("input", { type: "search", id: "cust-q", placeholder: "고객명 · 전화로 거르기", "aria-label": "고객 거르기", value: cu.q });
    qi.addEventListener("input", function () { cu.q = qi.value; var at = qi.selectionStart; render(); var x = document.getElementById("cust-q"); if (x) { x.focus(); try { x.setSelectionRange(at, at); } catch (e) {} } });
    var cs = el("select", { id: "cust-ch", "aria-label": "구매장소", onchange: function () { cu.ch = cs.value; render(); } }, [el("option", { value: "", text: "모든 곳" })].concat(Object.keys(CH).map(function (k) { return el("option", { value: k, text: CH[k] }); })));
    cs.value = cu.ch;
    var shown = custShown(), people = {};
    shown.forEach(function (o) { people[custKey(o.name, o.phone)] = 1; });
    function down(cols, label) {
      var hdr = cols.map(function (k) { return CUST_RES.filter(function (c) { return c[0] === k; })[0][1]; });
      var rows = [hdr].concat(shown.map(function (o) { var v = custLine(o); return cols.map(function (k) { return plain(v[k]); }); }));
      download("고객리스트-" + label + "-" + cu.from + "~" + cu.to + ".xlsx", rows, label);
    }
    var all = CUST_RES.map(function (c) { return c[0]; });
    return el("div", {}, [
      el("div", { class: "row" }, [el("span", { text: "기간" }), fi, el("span", { text: "~" }), ti, el("button", { type: "button", id: "cust-go", class: "primary", disabled: cu.busy, text: "불러오기", onclick: custLoad }), cs, qi]),
      el("p", { class: "hint", text: "저장된 주문을 작마클 결과 양식(18칸)으로 보입니다. 한 주문이 한 줄입니다. 고객명을 누르면 per · 종료일 · M 가입 · 패키지 · 최초 유입경로 · 소개자 · 고객 비고 · 이메일을 적어 둘 수 있습니다(같은 고객의 모든 줄에 들어갑니다). 전화번호는 받는 분 전화입니다." }),
      !cu.has ? el("p", { class: "warn", id: "cust-no32", text: "서버에 고객 속성 표가 아직 없습니다. 주문에서 오는 칸만 보입니다." }) : null,
      cu.err ? el("p", { class: "warn", text: "불러오지 못했습니다: " + cu.err }) : null,
      cu.busy ? el("p", { class: "hint", role: "status", text: "불러오는 중입니다." }) : null,
      cu.rows ? el("p", { id: "cust-sum", text: "주문 " + shown.length + "건 · 고객 " + Object.keys(people).length + "명" + (shown.length < cu.rows.length ? " (전체 " + cu.rows.length + "건 가운데)" : "") }) : null,
      cu.rows && cu.rows.cut ? el("p", { id: "cust-cut", "class": "warn", text: "기간이 길어 최근 주문 " + cu.rows.length + "건만 불러왔습니다(발송일 400번 · 주문 3000건 상한). 기간을 줄이면 빠짐없이 봅니다." }) : null,
      cu.rows ? el("div", { class: "row" }, [
        el("button", { type: "button", id: "cust-down18", disabled: !shown.length, text: "결과 양식(18칸) 받기", onclick: function () { down(all, "결과"); } }),
        el("button", { type: "button", id: "cust-down14", disabled: !shown.length, text: "입력 양식(14칸) 받기", onclick: function () { down(CUST_IN, "입력"); } }),
        el("span", { class: "hint", text: "받은 파일에는 고객 정보가 들어 있습니다." })]) : null,
      cu.rows && shown.length ? el("div", { class: "tablewrap" }, [el("table", { class: "holds cust", id: "cust-table" }, [
        el("thead", {}, [el("tr", {}, CUST_RES.map(function (c) { return el("th", { text: c[1] }); }))]),
        el("tbody", {}, shown.slice(0, 500).map(function (o, i) {
          var v = custLine(o);
          return el("tr", {}, CUST_RES.map(function (c) {
            if (c[0] === "name") return el("td", {}, [el("button", { type: "button", class: "quiet", id: "cust-n-" + i, disabled: !cu.has, text: v.name || "(이름 없음)", onclick: function () { modal = { kind: "custedit", key: { name: norm(o.name), phone: String(o.phone || "").replace(/\D/g, "").slice(0, 15) }, f: (function () { var p = cu.prof[custKey(o.name, o.phone)] || {}, f = {}; CUST_PROF.forEach(function (x) { f[x[0]] = p[x[0]] || ""; }); return f; })() }; render(); } })]);
            return el("td", { class: c[0] === "amount" || c[0] === "qty" ? "num" : "", text: v[c[0]] });
          }));
        }))])]) : null,
      shown.length > 500 ? el("p", { class: "hint", text: "화면에는 앞 500건만 보입니다. 받는 파일에는 " + shown.length + "건이 모두 들어갑니다." }) : null,
      cu.rows && !shown.length ? el("p", { class: "hint", id: "cust-none", text: "이 기간에 저장된 주문이 없습니다." }) : null]);
  }
  // 103장(회원님 12-21 「관련 기능은 제품 리스트만 있지? 그것만 탭중 하나로 넣어줘」): 제품 등록 화면을 이 탭 안에 한 번 올리고, 다른 탭에 다녀와도 그대로 둔다(적던 것이 남는다).
  var prodBox = null, prodInst = null;
  function hasItems() { return !!(API && API.ctx && UI.screens && UI.screens.products); }
  function itemsView() {
    if (!prodBox) { prodBox = el("div", { class: "products", id: "orders-items" }); prodInst = UI.screens.products.mount(prodBox, API.ctx) || {}; }
    else if (prodInst.show) prodInst.show();
    return prodBox;
  }
  // 임시 탭(회원님 12-16 · 한 번 쓰고 뗄 것): 아이디어스 「고객등급」 파일을 넣는 곳을 주문 올리는 곳과 따로 둔다. 파일을 고르면 「지난 주문 수 넣기」 창이 그 내용으로 열린다 — 서버로는 그 창의 「서버에 넣기」를 눌러야 간다.
  var gradeNote = "", gradeBad = false;
  // 76장(회원님 12-16 「아이디어스 고객 등급 확인하기라는 탭을 만들어서 눈으로 볼 수 있고, 검색도 할 수 있게」): 보기 · 찾기. 읽기만 한다.
  //   주문 수 = 옮긴 명단의 수 + 기준일 뒤 이 사이트에 저장된 아이디어스 주문 수(buyer_grade_counts · 주문 취합의 등급과 같은 셈).
  //   등급은 「다음 주문 때」 것: 주문 수 + 1 로 IDUS_GRADES 를 고른다(주문 취합이 새 주문에 매기는 것과 같다).
  var gq = "", gRes = null, gBusy = false, gStat = null, gOpen = false, GMAX = 100;   // gOpen: 「명단 넣기」 접힘 상태(다시 그려도 그대로)
  function gradeOf(n) { n = n + 1; return IDUS_GRADES[n < 2 ? 0 : n < 10 ? 1 : 2][1]; }
  function gradeFind(q, page) {
    gq = norm(q || ""); page = page || 0; gBusy = true; render();
    var got;
    API.gradeFind(gq, page, GMAX).then(function (r) {
      got = r;
      var names = r[0].rows.map(function (x) { return x.buyer; }).concat(r[1]);
      return names.length ? API.buyerCounts("idus", names, []) : [];
    }).then(function (rows) {
      rows = rows.slice().sort(function (a, b) { return b.n - a.n || (a.buyer < b.buyer ? -1 : a.buyer > b.buyer ? 1 : 0); });
      gBusy = false; gRes = { q: gq, page: page, count: got[0].count, extra: got[1].length, rows: rows }; render();
    }, function (e) { gBusy = false; gRes = { q: gq, page: page, count: 0, extra: 0, rows: [], err: fail(e) }; render(); });
  }
  // 쪽 단추: 처음 · 지금 쪽 앞뒤 둘 · 끝. 사이는 「…」. 자리는 늘 같은 줄(쪽이 하나면 단추만 꺼짐).
  function gradePager(r) {
    var last = Math.max(0, Math.ceil(r.count / GMAX) - 1), cur = r.page, kids = [], prev = -1;
    function go(p) { return function () { if (!gBusy) gradeFind(r.q, p); }; }
    kids.push(el("button", { type: "button", id: "grade-pg-prev", disabled: gBusy || cur <= 0, text: "◀ 이전", onclick: go(cur - 1) }));
    for (var p = 0; p <= last; p++) {
      if (p !== 0 && p !== last && Math.abs(p - cur) > 2) continue;
      if (prev >= 0 && p - prev > 1) kids.push(el("span", { class: "gap", "aria-hidden": "true", text: "…" }));
      kids.push(el("button", { type: "button", id: "grade-pg-" + (p + 1), class: p === cur ? "primary" : null, "aria-current": p === cur ? "page" : null, disabled: gBusy, text: String(p + 1), onclick: go(p) }));
      prev = p;
    }
    kids.push(el("button", { type: "button", id: "grade-pg-next", disabled: gBusy || cur >= last, text: "다음 ▶", onclick: go(cur + 1) }));
    return el("nav", { class: "row pager", id: "grade-pager", "aria-label": "고객등급 쪽" }, kids);
  }
  function gradeLook() {
    if (!gStat && !gBusy) {
      gStat = { wait: true };
      API.gradeStats().then(function (r) { gStat = { n: r[0], asOf: r[1][0] ? r[1][0].as_of : "" }; render(); }, function (e) { gStat = { err: fail(e) }; render(); });
      gradeFind("");
    }
    var qi = el("input", { type: "search", id: "grade-q", value: gq, placeholder: "이름 일부", "aria-label": "주문자 이름으로 찾기", autocomplete: "off" });
    var head = gStat && gStat.err ? el("p", { class: "warn", id: "grade-stat", text: "명단을 읽지 못했습니다: " + gStat.err })
      : el("p", { class: "hint", id: "grade-stat", text: !gStat || gStat.wait ? "명단을 읽는 중입니다." : gStat.n ? "옮긴 명단 " + gStat.n.toLocaleString() + "명 · 기준일 " + gStat.asOf + ". 주문 수는 이 명단의 수에, 기준일 뒤로 이 사이트에 저장된 아이디어스 주문을 더한 것입니다." : "옮긴 명단이 아직 없습니다. 아래 「명단 넣기」로 넣어 주세요." });
    var kids = [el("h2", { text: "아이디어스 고객등급" }), head,
      el("form", { class: "row tabbar", id: "grade-form", onsubmit: function (e) { e.preventDefault(); if (!gBusy) gradeFind(qi.value); } }, [qi,
        el("button", { type: "submit", class: "primary", id: "grade-go", disabled: gBusy, text: "찾기" }),
        el("button", { type: "button", id: "grade-all", disabled: gBusy, text: "주문 많은 순", onclick: function () { qi.value = ""; gradeFind(""); } })])];
    var box = el("div", { class: "tablewrap", id: "grade-out" });
    if (gBusy) box.appendChild(el("p", { class: "hint", role: "status", text: "찾는 중입니다." }));
    else if (gRes && gRes.err) box.appendChild(el("p", { class: "warn", role: "status", text: "찾지 못했습니다: " + gRes.err }));
    else if (gRes) {
      var rows = gRes.rows, shown = rows, from = gRes.page * GMAX, upto = Math.min(from + GMAX, gRes.count);
      box.appendChild(el("p", { class: "hint", id: "grade-sum", role: "status", text: (gRes.q ? "「" + gRes.q + "」 " : "주문 많은 순 · ") +
        (gRes.count ? (from + 1) + "–" + upto + "번째 / " + gRes.count.toLocaleString() + "명" : gRes.extra ? "" : "맞는 이름이 없습니다.") +
        (gRes.extra ? " · 명단 밖(기준일 뒤 처음 주문) " + gRes.extra + "명은 1쪽에 함께 보입니다." : "") }));      if (shown.length) box.appendChild(el("table", { class: "sheet", id: "grade-table" }, [
        el("colgroup", {}, [el("col", { class: "c-name" }), el("col", { class: "c-n" }), el("col", { class: "c-g" })]),
        el("thead", {}, [el("tr", {}, [el("th", { text: "주문자" }), el("th", { class: "num", text: "주문 수" }), el("th", { text: "다음 주문 등급" })])]),
        el("tbody", {}, shown.map(function (x) { return el("tr", {}, [el("td", { text: x.buyer }), el("td", { class: "num", text: String(x.n) }), el("td", { text: gradeOf(x.n) })]); }))]));
      if (gRes.count > GMAX) box.appendChild(gradePager(gRes));
    }
    kids.push(box);
    kids.push(el("details", { id: "grade-load", open: gOpen, ontoggle: function (e) { gOpen = e.currentTarget.open; } }, [el("summary", { text: "명단 넣기 (관리자 · 한 번만)" }), gradeView()]));
    return el("div", { id: "grade-look" }, kids);
  }
  function gradeView() {
    var gf = el("input", { type: "file", id: "grade-file", accept: ".csv,.tsv,.txt", "aria-label": "고객등급 CSV 파일 고르기" });
    gf.addEventListener("change", function () {
      var f = gf.files && gf.files[0]; if (!f) return;
      gradeNote = "파일을 읽는 중입니다."; gradeBad = false; render();
      f.slice(0, 4).arrayBuffer().then(function (h) {
        var b = new Uint8Array(h);
        if ((b[0] === 0x50 && b[1] === 0x4b) || (b[0] === 0xd0 && b[1] === 0xcf)) throw new Error("엑셀 파일은 여기서 받지 않습니다. 시트에서 「고객등급」 탭을 연 채로 파일 → 다운로드 → CSV 로 받은 파일을 골라 주세요.");
        return fileToText(f, null);
      }).then(function (t) {
        var n = t.split(/\r?\n/).filter(function (ln) { return norm(ln); }).length;
        gradeNote = "「" + f.name + "」에서 " + n + "줄을 읽었습니다."; gradeBad = false;
        modal = { kind: "counts", text: t, asOf: today(0), bad: false, note: "파일에서 " + n + "줄을 읽어 아래 칸에 채웠습니다(머리줄 포함). 날짜를 고르고 「서버에 넣기」를 눌러 주세요." };
        render();
      }, function (e) { gradeNote = /^엑셀 파일은/.test(fail(e)) ? fail(e) : "파일을 읽지 못했습니다: " + fail(e); gradeBad = true; render(); });
    });
    return el("div", { id: "grade-box" }, [
      el("p", { class: "hint", text: "옛 취합 시트(아이디어스)의 「고객등급」 탭을 서버로 옮기는 곳입니다. 주문 파일은 여기가 아니라 「전처리」 탭에 올립니다. 옮긴 뒤로는 받기 때 저장되는 주문을 서버가 더해 세므로 다시 넣을 일이 없습니다. 다시 넣으면 같은 이름은 새 수로 덮습니다." }),
      el("ol", { class: "steps" }, [
        el("li", { text: "시트에서 「고객등급」 탭을 연 채로 파일 → 다운로드 → 쉼표로 구분된 값(.csv) 으로 받습니다." }),
        el("li", { text: "아래에서 그 파일을 고릅니다. 창이 열리면 날짜(시트의 마지막 주문 날)를 고르고 「서버에 넣기」를 누릅니다. 관리자만 넣을 수 있습니다." })]),
      el("div", { class: "row tabbar" }, [el("label", { for: "grade-file", text: "고객등급 CSV 파일" }), gf,
        el("button", { type: "button", id: "grade-paste", text: "붙여넣기로 넣기", onclick: function () { modal = { kind: "counts", text: "", asOf: today(0), note: "", bad: false }; render(); } })]),
      UI.note("grade-note", gradeNote, gradeBad)]);
  }
  // 발송 준비표: 이 화면의 셋째 탭. 그리는 일은 prep.js 가 하고, 여기서는 탭 안에 붙였다 떼기만 한다(한 번 만든 것을 그대로 쓴다).
  var prepBox = null, prepCtl = null, prepWant = null, prepFresh = false;
  function prepView() {
    if (!prepBox) { prepBox = el("div", { class: "prepbox" }); prepCtl = window.HanettePrep(prepBox, API.prep); prepCtl.open(prepWant); prepWant = null; prepFresh = true; }
    return prepBox;
  }
  function goPrep(d) { return function (e) { e.preventDefault(); prepWant = d; if (tab() === "prep") { prepCtl.open(d); prepWant = null; } else location.hash = window.HanetteRoute.href("orders", "prep"); }; }
  function key(o) { return o.channel + "|" + o.orderNo; }
  function pool(ch, list) { return ch === "all" ? list : list.filter(function (o) { return o.channel === ch; }); }
  function fileName(base, ch) { return base + (ch === "all" ? "" : "-" + CH[ch]) + "-" + shipDate + ".xlsx"; }
  function dateOk() { return /^\d{4}-\d{2}-\d{2}$/.test(shipDate); }

  // 읽은 표를 알맞은 곳에 담는다. 주문 표 · 택배사 결과 표 · 아이디어스 발송 양식을 머리줄로 가린다.
  function readText(text) {
    var tb = detectTable(text);
    // 아이디어스 「고객등급」 표(구매자명 · 주문수 · 칸 둘 ~ 셋)를 주문 올리는 곳에 올린 때: 주문 표가 아니므로 「지난 주문 수 넣기」 창을 그 글로 열어 준다(회원님 12-16 — 올릴 곳을 못 찾음). 보내기는 그 창의 「서버에 넣기」를 눌러야 한다.
    if (!tb) {
      var head = (text.split(/\r?\n/).filter(function (ln) { return norm(ln); })[0] || "").split("\t").map(norm);
      if (head.length >= 2 && head.length <= 3 && head[0] === "구매자명" && /주문\s*수/.test(head[head.length - 1])) {
        var nLines = text.split(/\r?\n/).filter(function (ln) { return norm(ln); }).length;
        modal = { kind: "counts", text: text, asOf: today(0), bad: false, note: "아이디어스 「고객등급」 표로 보여 이 창을 열었습니다(" + nLines + "줄 · 머리줄 포함). 날짜를 고르고 「서버에 넣기」를 눌러 주세요." };
        say("주문 표가 아니라 아이디어스 고객등급 표입니다. 「지난 주문 수 넣기」 창을 열었습니다.");
        return;
      }
    }
    // 115장(회원님 12-23 「운송장 올리는게 잘 안되 · 받은 파일로 올린거야」): 전처리에서 받은 접수 파일을 그대로 올린 때 — 무엇이 빠졌고 다음에 무엇을 하는지 말한다
    if (!tb && parseTSV(text).slice(0, 6).some(function (r) { var h = r.map(norm); return h.indexOf("받는분성함") >= 0 && h.indexOf("박스수량") + h.indexOf("부피") > -2; })) {
      var isPost = /(^|\t)부피(\t|$)/m.test(text), co = isPost ? "우체국" : "CJ";
      say("이 파일은 " + co + "에 접수할 때 쓰는 파일이라 " + (isPost ? "등기번호" : "운송장번호") + "가 아직 없습니다. 먼저 이 파일을 " + co + " 사이트에 올려 접수한 뒤, " + co + "에서 받은 " + (isPost ? "등기번호" : "운송장번호") + "가 들어 있는 파일을 여기에 올려 주세요.", true); return;
    }
    if (!tb) { say("어느 곳의 표인지 알아보지 못했습니다. 첫 줄(머리줄)까지 들어 있는지 확인해 주세요.", true); return; }
    if (tb.channel === "cjout" || tb.channel === "postout") { say(readCarrier(tb)); return; }
    if (tb.channel === "idusform") { idusForms = [tb]; say("아이디어스 발송 양식을 읽었습니다. " + tb.rows.length + "줄입니다."); return; }
    var r = readTable(tb), have = {};
    allOrders().forEach(function (o) { have[rawKey(o)] = 1; });
    var dup = r.orders.filter(function (o) { return have[key(o)]; }).length;
    if (dup) tb.rows = tb.rows.filter(function (row) { return !have[tb.channel + "|" + norm(row[tb.col["주문번호"]])]; });
    if (r.orders.length - dup) tables.push(tb);
    dupSeen += dup;
    say(CH[tb.channel] + " 주문 " + (r.orders.length - dup) + "건을 담았습니다." + (dup ? " 이미 담긴 주문 " + dup + "건은 건너뛰었습니다." : "") + (r.skipped ? " 주문번호가 없는 줄 " + r.skipped + "줄은 건너뛰었습니다." : "") +
      (expect && CH[expect] && expect !== tb.channel ? " " + CH[tb.channel] + " 파일이어서 " + CH[tb.channel] + " 줄에 담았습니다." : ""));
    if (expect && expect !== "all" && expect !== "post") sel = tb.channel;
    askIdus();
  }
  // 파일 여러 개를 차례로 읽는다. 잠긴 파일은 비밀번호를 묻는 창을 띄운다.
  function pickFiles(files, exp) {
    if (fileBusy || !files || !files.length) return;
    var fs = Array.prototype.slice.call(files);
    if (guard(function () { pickFiles(fs, exp); })) return;
    notes = []; dupSeen = 0; expect = exp || null; queue = Array.prototype.slice.call(files); nextFile();
  }
  function nextFile() {
    var f = queue.shift();
    if (f) { openFile(f, null); return; }
    fileBusy = false; expect = null;
    if (dupSeen) info("이미 올린 주문이 있습니다", "방금 올린 파일의 주문 가운데 " + dupSeen + "건은 이미 담겨 있어서 건너뛰었습니다. 같은 주문이 두 번 들어가지 않습니다.");
    dupSeen = 0; render();
  }
  function openFile(file, password) {
    fileBusy = true;
    if (modal && modal.kind === "pw") { modal.busy = true; modal.bad = false; modal.note = "잠긴 파일을 푸는 중입니다. 몇 초 걸립니다."; }
    render();
    fileToText(file, password).then(function (text) {
      modal = null; say("「" + file.name + "」 파일을 읽었습니다."); readText(text); nextFile();
    }, function (e) {
      if (e && (e.needPassword || e.password)) { fileBusy = false; modal = { kind: "pw", file: file, bad: !!e.password, note: e.password ? fail(e) : "" }; render(); return; }
      modal = null; say("「" + file.name + "」: " + fail(e), true); nextFile();
    });
  }
  function closeModal() {
    if (!modal || modal.busy) return;
    var m = modal; modal = null;
    if (m.kind === "pw") { say("「" + m.file.name + "」 파일은 건너뛰었습니다.", true); nextFile(); return; }
    render();
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && modal) closeModal(); });

  // 칸을 고친 직후 곧바로 단추를 누르면, 칸의 change 가 화면을 다시 그려 그 누름이 사라진다. 누르는 동안에는 다시 그리기를 손 뗀 뒤로 미룬다.
  var pressing = false, later = false;
  document.addEventListener("pointerdown", function () { pressing = true; }, true);
  function released() { pressing = false; if (later) { later = false; setTimeout(render, 0); } }
  document.addEventListener("pointerup", released, true);
  document.addEventListener("pointercancel", released, true);
  function soon() { if (pressing) later = true; else setTimeout(render, 0); }
  function field(key, label, need, started, obj) {
    obj = obj || cur;
    var input = el("input", { type: "text", id: "f-" + key });
    input.value = obj[key] || "";
    input.addEventListener("input", function () { obj[key] = input.value; });
    var box = UI.field(label, input, need && !obj[key] && started ? "miss" : "");
    // 칸을 고쳤다고 화면을 다시 그리지 않는다(다음 칸으로 넘어가던 초점이 사라진다). 빈 칸 표시만 그 자리에서 바꾼다.
    input.addEventListener("change", function () { obj[key] = input.value = input.value.trim(); box.className = "field" + (need && !obj[key] ? " miss" : ""); });
    return box;
  }
  function linesEditor(obj) {
    var lines = el("div", { class: "lines" });
    obj.lines.forEach(function (l, idx) {
      var qty = el("input", { type: "number", min: "1", step: "1", "aria-label": (l.label || "품목") + " 수량" });
      qty.value = l.qty;
      qty.addEventListener("change", function () { var v = parseInt(qty.value, 10); l.qty = v > 0 ? v : 1; soon(); });
      lines.appendChild(el("div", { class: "line" }, [itemSelect(l.label, "품목 " + (idx + 1), function (v) { l.label = v; render(); }, !l.label), qty,
        el("button", { type: "button", class: "quiet", text: "×", title: "이 품목 빼기", "aria-label": (l.label || "품목") + " 빼기", onclick: function () { obj.lines.splice(idx, 1); render(); } })]));
    });
    if (!obj.lines.length) lines.appendChild(el("p", { class: "hint", text: "아직 품목이 없습니다." }));
    return lines;
  }
  function itemSelect(current, label, onpick, withBlank) {
    var sel = el("select", { "aria-label": label });
    if (withBlank) sel.appendChild(el("option", { value: "", text: "고르기" }));
    var off = null;   // 판매 안 함은 맨 아래 묶음에 흐리게(고를 수는 있다 · 95장)
    DATA.items.forEach(function (i) {
      var o = el("option", { value: i.label, class: i.off ? "off" : null, text: i.label + (i.off ? " · 판매 안 함" : "") + (i.kg == null ? " (무게 없음)" : "") }); if (i.label === current) o.selected = true;
      if (i.off) { if (!off) sel.appendChild(off = el("optgroup", { label: "판매 안 함 (골라도 됩니다)", class: "off" })); off.appendChild(o); } else sel.appendChild(o);
    });
    sel.addEventListener("change", function () { onpick(sel.value); });
    return sel;
  }
  function dateInput(id) {
    var d = el("input", { type: "date", id: id, "aria-label": "발송일" });
    d.value = dateOk() ? shipDate : "";
    d.addEventListener("change", function () { if (d.value) { shipDate = d.value; shipAuto = false; render(); } });
    return el("div", { class: "row tabbar" }, [el("label", { for: id, text: "발송일" }), d]);
  }
  function chanRow(id, name, count, btns, off) {
    return el("div", { class: "chan" + (sel === id ? " on" : "") + (off ? " off" : "") }, [
      el("button", { type: "button", class: "chan-name", id: "row-" + id, "aria-pressed": sel === id ? "true" : "false", onclick: function () { sel = id; render(); } }, [el("span", { text: name }), count ? el("span", { class: "chan-n", text: count }) : null]),
      el("div", { class: "chan-btns" }, btns)
    ]);
  }
  function upButton(id, text, exp, primary) {
    return el("button", { type: "button", id: id, class: primary ? "primary" : "", disabled: fileBusy, text: text, onclick: function () { pickExpect = exp; pick.click(); } });
  }
  function sheet(rows, max, onrow, isEdited) {
    max = max || 300;
    var t = el("table", { class: "sheet nocard" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "" })].concat(rows[0].map(function (h) { return el("th", { text: h }); })))])]), tb = el("tbody");
    rows.slice(1, 1 + max).forEach(function (r, i) {
      var first = onrow ? el("td", { class: "rn" }, [el("button", { type: "button", class: "quiet rowedit", text: String(i + 1), title: "이 줄 고치기", "aria-label": (i + 1) + "번째 줄 고치기", onclick: function (e) { e.stopPropagation(); onrow(i); } })]) : el("td", { class: "rn", text: String(i + 1) });
      tb.appendChild(el("tr", { class: (onrow ? "pick" : "") + (isEdited && isEdited(i) ? " edited" : ""), onclick: onrow ? function () { onrow(i); } : null }, [first].concat(r.map(function (v) { return el("td", { text: v }); }))));
    });
    t.appendChild(tb);
    return el("div", {}, [el("div", { class: "sheetwrap" }, [t]), rows.length - 1 > max ? el("p", { class: "hint", text: "미리보기는 " + max + "줄까지만 보여 줍니다. 받는 파일에는 " + (rows.length - 1) + "줄이 모두 들어갑니다." }) : null]);
  }
  function notesView() {
    if (!notes.length) { UI.toastAttrs("orders-notes", ""); return null; }
    var bad = notes.some(function (n) { return n.bad; }), t = UI.toastAttrs("orders-notes", notes.map(function (n) { return n.text; }).join("\n"), bad);   // 83장: 토스트
    return el("div", { class: "notes" + t.cls + (bad ? " bad" : ""), role: "status", style: t.style }, notes.map(function (n) { return el("p", { class: n.bad ? "warn" : "hint", text: n.text }); }));
  }
  function pairs(obj) { return Object.keys(obj).map(function (k) { return k + " " + obj[k]; }).join(" · ") || "-"; }

  /* ---------- 전처리 ---------- */
  function gather() {
    var g = { orders: allOrders(), good: [], hold: [], unknown: {} };
    g.orders.forEach(function (o) {
      o.c = calc(o); o.p = problems(o);
      (o.p.length ? g.hold : g.good).push(o);
      o.lines.forEach(function (l) { if (!l.label) { var k = o.channel + "|" + l.src; g.unknown[k] = (g.unknown[k] || 0) + 1; } });
    });
    return g;
  }
  var CJ_HEAD = ["받는분성함", "받는분우편번호", "받는분주소(전체, 분할)", "받는분전화번호", "박스타입(국)", "품목코드", "품목명", "박스수량", "기본운임", "운임구분", "배송메세지1", "고객주문번호"];
  var POST_HEAD = ["받는분성함", "받는분우편번호", "받는분주소(전체, 분할)", "받는분전화번호", "박스타입", "부피", "품목명", "고객주문번호"];
  function isCJ(o) { return o.c.box[4] === "CJ"; }
  // 네이버만(회원님 12-10): 배송메세지1 = 「파손주의」 하나로. 고객이 적은 메세지는 주소 뒤에 붙인다. 서버에 저장하는 주소·메모는 그대로 둔다.
  // 80장(회원님 12-17 「A는 모두 파손주의가 맞아. 고객 요청사항은 네이버와 동일한 구조」): 12-10 에 네이버만 하던 것을 모든 곳으로.
  //   배송메세지1 = 「파손주의」 하나 · 고객이 적은 메세지는 주소 뒤에 붙인다. 서버에 저장하는 주소 · 메모는 그대로 둔다.
  function cjAddrMemo(ch, addr, memo) { memo = String(memo == null ? "" : memo).trim(); return [addr + (memo ? " " + memo : ""), "파손주의"]; }
  // 네이버만(회원님 12-15): 접수 파일에 고객주문번호를 싣지 않는다. 네이버 주문뿐인 파일이면 그 칸을 통째로 뺀다. 송장은 받는 분 이름으로 맞춘다.
  // 81장(회원님 12-17 「네이버도 넣자」): 12-15 에 네이버만 빼던 것을 되돌린다 — 모든 곳이 고객주문번호를 싣는다(송장을 번호로 맞춘다).
  function custNo(ch, no) { return (PREFIX[ch] || "") + "-" + no; }
  function dropCust(rows) { var k = rows[0].length - 1; return rows.slice(1).some(function (r) { return r[k] !== ""; }) ? rows : rows.map(function (r) { return r.slice(0, k); }); }
  function cjRows(list) { return [CJ_HEAD].concat(list.filter(isCJ).map(function (o) { var am = cjAddrMemo(o.channel, o.addr, o.memo); return [o.name, o.zip, am[0], o.phone, o.c.box[3], "", itemText(o), 1, "", "", am[1], custNo(o.channel, o.orderNo)].map(plain); })); }
  function postRows(list) { return [POST_HEAD].concat(list.filter(function (o) { return !isCJ(o); }).map(function (o) { return [o.name, o.zip, o.addr, o.phone, o.c.box[0], o.c.box[2], itemText(o), custNo(o.channel, o.orderNo)].map(plain); })); }
  function sortByBoxVolume(list) { return list.slice().sort(function (a, b) { return Number(b.c.box[2]) - Number(a.c.box[2]); }); }
  function give(ch, list) {
    var sorted = sortByBoxVolume(list), cj = cjRows(sorted), post = postRows(sorted);
    if (cj.length > 1) download(fileName("CJ접수", ch), dropCust(cj));
    if (post.length > 1) download(fileName("우체국접수", ch), dropCust(post));
    list.forEach(function (o) { taken[key(o)] = 1; });
    notes = []; say((ch === "all" ? "전체" : CH[ch]) + " " + list.length + "건을 택배 접수 파일로 받았습니다." + (post.length > 1 ? " 우체국으로 가는 " + (post.length - 1) + "건은 따로 받았습니다." : ""));
    autoSave(ch);
  }
  // 75장(회원님 12-16 「저장을 꼭 눌러야 할까? 빼먹을 위험이 커 보여」): 「받기」를 누르면 그 줄의 주문을 서버에도 저장한다.
  // 받은 파일 = 택배사에 접수할 주문이므로 이때가 남길 때다. 올리기만 한 파일은 저장하지 않는다(잘못 올린 파일이 서버에 남지 않게).
  // 저장에 실패해도 받은 파일은 그대로다. 「저장」 단추는 다시 하기용으로 남긴다.
  var autoNote = "";
  function autoSave(ch) {
    if (!API || busy) return;
    var g = gather();
    if (!pool(ch, g.good).some(function (o) { return SAVE_CH[o.channel]; })) return;
    doSave(ch, g.good, pool(ch, g.hold).length, notes.map(function (n) { return n.text; }).join(" "));
  }
  function askDownload(ch, good) {
    var list = pool(ch, good), fresh = list.filter(function (o) { return !taken[key(o)]; });
    if (!list.length) return;
    if (!dateOk()) { notes = []; say("발송일을 골라 주세요.", true); render(); return; }
    // 75장(회원님 12-16): 받기 전에 다시 확인하는 창을 띄우고, 확인하면 받으면서 서버에 저장한다.
    var nSave = list.filter(function (o) { return SAVE_CH[o.channel]; }).length, who = ch === "all" ? "전체" : CH[ch];
    if (fresh.length !== list.length) modal = { kind: "dupdl", ch: ch, list: list, fresh: fresh };
    else if (!API || !nSave) give(ch, list);
    else modal = { kind: "confirm", title: "받기 전에 확인해 주세요", lines: [["곳", who], ["주문", list.length + "건"], ["발송일", shipDate]],
      text: "「확인 완료」를 누르면 택배 접수 파일을 받고, 이 주문 " + nSave + "건을 서버에 최종 저장합니다. 건수와 발송일이 맞는지 봐 주세요.", go: function () { give(ch, list); } };
    render();
  }
  function saveRow(o, no) {
    return { channel: o.channel, order_no: no || o.orderNo, name: o.name, phone: o.phone || "", zip: o.zip || "", address: o.addr, memo: o.memo || "",
      kg: o.c.kg, box: o.c.box[0], carrier: isCJ(o) ? "cj" : "post", label: itemText(o),
      // 「둘 다 저장」으로 번호를 새로 받은 사본에는 금액·사은품을 두 번 적지 않는다(발송 준비표의 사은품 수가 겹치지 않게)
      buyer: o.buyer || "", amount: no || o.amount == null ? null : o.amount, grade: o.grade || "", gift: no ? "" : o.gift || "",
      lines: o.lines.map(function (l) { return { src: l.src || l.label, label: l.label, qty: l.qty }; }) };
  }
  function linesText(lines) { return lines.map(function (l) { return l.label + " × " + l.qty; }).sort().join(", "); }
  // 서버에 저장된 것(s)과 지금 것(o)이 어디가 다른지. [칸, 저장된 것, 지금 것]
  function diffs(o, s) {
    var d = [];
    function cmp(label, a, b, f) { a = norm(a || ""); b = norm(b || ""); if ((f ? f(a) : a) !== (f ? f(b) : b)) d.push([label, a, b]); }
    cmp("받는 분", s.name, o.name); cmp("전화", s.phone, o.phone, digits); cmp("우편번호", s.zip, o.zip); cmp("주소", s.addr, o.addr); cmp("배송 메모", s.memo, o.memo);
    cmp("품목", linesText(s.lines), linesText(o.lines));
    return d;
  }
  function saveFail(e) { var a = autoNote; autoNote = ""; busy = false; notes = []; if (a) say(a); say((a ? "서버에는 저장하지 못했습니다: " : "저장하지 못했습니다: ") + fail(e) + (a ? " 받은 파일은 그대로 쓰셔도 됩니다. 「저장」을 눌러 다시 해 주세요." : ""), true); render(); }
  function doSave(ch, good, holdN, auto) {
    autoNote = auto || "";
    var all = pool(ch, good), list = all.filter(function (o) { return SAVE_CH[o.channel]; }), skipN = all.length - list.length;
    if (!list.length) return;
    if (!dateOk()) { notes = []; say("발송일을 골라 주세요.", true); render(); return; }
    saveSkip = skipN;
    busy = true; notes = []; say("저장된 주문과 견주는 중입니다."); render();
    API.many(list.map(function (o) { return { channel: o.channel, orderNo: o.orderNo }; })).then(function (have) {
      var by = {}, fresh = [], same = 0, diff = [];
      have.forEach(function (x) { by[key(x)] = x; });
      list.forEach(function (o) {
        var x = by[key(o)]; if (!x) { fresh.push(o); return; }
        var d = diffs(o, x); if (d.length) diff.push({ o: o, s: x, d: d, pick: "new" }); else same++;
      });
      if (!diff.length) { commitSave(list.length, fresh, [], same, holdN); return; }
      busy = false; notes = []; if (autoNote) say(autoNote); modal = { kind: "dupsave", total: list.length, fresh: fresh, same: same, diff: diff, holdN: holdN }; render();
    }, saveFail);
  }
  // 새 주문은 한 묶음으로 저장, 「지금 것으로」는 하나씩 고치기, 「둘 다」는 번호 뒤에 -2, -3 을 붙여 새 주문으로 저장
  function commitSave(total, fresh, diff, same, holdN) {
    var rep = diff.filter(function (x) { return x.pick === "new"; }), both = diff.filter(function (x) { return x.pick === "both"; }), kept = diff.length - rep.length - both.length;
    var rows = fresh.map(function (o) { return saveRow(o); }), repN = 0, newNo = [], p = Promise.resolve();
    busy = true; if (modal && modal.kind === "dupsave") modal = null; notes = []; say("저장하는 중입니다."); render();
    rep.forEach(function (x) {
      p = p.then(function () {
        return API.edit(x.o.channel, x.o.orderNo, { name: x.o.name, phone: x.o.phone || "", zip: x.o.zip || "", address: x.o.addr, memo: x.o.memo || "", kg: x.o.c.kg, box: x.o.c.box[0], carrier: isCJ(x.o) ? "cj" : "post", label: itemText(x.o),
          lines: x.o.lines.map(function (l) { return { src: l.src || l.label, label: l.label, qty: l.qty }; }) }, x.s.seen);
      }).then(function () { repN++; });
    });
    both.forEach(function (x) {
      p = p.then(function () { return API.copies(x.o.channel, x.o.orderNo); }).then(function (nos) {
        var n = 2; while (nos.indexOf(x.o.orderNo + "-" + n) >= 0) n++;
        newNo.push([x.o, x.o.orderNo + "-" + n]); rows.push(saveRow(x.o, x.o.orderNo + "-" + n));
      });
    });
    p.then(function () { return rows.length ? API.save(shipDate, rows) : { "new": 0, dup: 0 }; }).then(function (r) {
      // 「둘 다」로 저장한 주문은 이 화면에서도 새 번호를 쓴다(받는 파일의 고객주문번호가 서버와 같아야 송장번호가 제 주문에 붙는다)
      newNo.forEach(function (x) { if (singles.indexOf(x[0]) >= 0) x[0].orderNo = x[1]; else renames[rawKey(x[0])] = x[1]; });
      var auto = autoNote; autoNote = "";
      sendSrc(fresh.concat(rep.map(function (x) { return x.o; })));
      busy = false; savedDate = shipDate; day = null; near = null; srcDay = null; found = null; rec = null; notes = [];
      if (auto) say(auto);
      say(shipDate + " 묶음에 새로 " + r["new"] + "건을 저장했습니다." + (repN ? " 저장되어 있던 " + repN + "건은 지금 내용으로 바꿨습니다." : "") + (both.length ? " " + both.length + "건은 새 번호로 따로 저장했습니다(둘 다 남김)." : "") +
        (same + kept + r.dup ? " 이미 저장되어 있던 " + (same + kept + r.dup) + "건은 그대로 두었습니다." : "") + (holdN ? " 확인이 필요한 " + holdN + "건은 저장하지 않았습니다." : "") + (saveSkip ? " 쿠팡 " + saveSkip + "건은 아직 서버에 저장하지 못해 빼 두었습니다(받기 · 송장 채우기는 됩니다)." : ""));
      if (same + r.dup && !diff.length && !auto) info("이미 저장된 주문이 있습니다", "보낸 " + total + "건 가운데 " + (same + r.dup) + "건은 서버에 같은 내용으로 이미 있어서 그대로 두었습니다. 새로 저장한 것은 " + r["new"] + "건입니다. 같은 주문이 두 번 저장되지는 않습니다.");
      if (both.some(function (x) { return x.o.channel !== "naver"; })) say("새 번호로 저장한 주문이 있습니다. 택배 접수 파일을 이미 받았다면 「받기」로 다시 받아 주세요(고객주문번호가 바뀌었습니다).");
      render();
    }, function (e) { var a = autoNote; autoNote = ""; busy = false; notes = []; if (a) say(a); say("저장하다가 멈췄습니다: " + fail(e) + (repN ? " 그 전에 " + repN + "건은 지금 내용으로 바꿨습니다." : "") + " 「저장」을 다시 누르면 남은 것부터 이어서 합니다.", true); render(); });
  }
  // 90장: 저장한 네이버 · 쿠팡 주문의 원래 줄을 서버에 붙인다(후처리가 원래 파일 없이 발송 파일을 만들게). 실패해도 저장은 그대로 · 알림만.
  function sendSrc(list) {
    if (!API || !API.saveSrc) return;
    var one = {};   // 한 묶음에 같은 주문이 두 번이면 서버가 그 묶음을 통째로 거절한다(0023 판정 덧 ⑴) — 곳 + 번호로 하나만(뒤의 것)
    list.forEach(function (o) { if (o.src && o.src.rows.length && !o.rawNo) one[o.channel + "\n" + o.orderNo] = { channel: o.channel, order_no: o.orderNo, head: o.src.head, rows: o.src.rows }; });
    var rows = Object.keys(one).map(function (k) { return one[k]; });
    if (!rows.length) return;
    API.saveSrc(rows).then(null, function (e) { if (/아직 준비되지 않았/.test(fail(e))) return; say("원래 주문 줄을 서버에 남기지 못했습니다(후처리 때 원래 파일을 함께 올려 주세요): " + fail(e), true); render(); });
  }
  function preView() {
    if (sel === "etc") sel = "phone";   // 후처리의 「그 외」에서 돌아온 때
    recLoad();
    var g = gather(), good = g.good, hold = g.hold;
    function count(ch) { var a = pool(ch, good).length, h = pool(ch, hold).length, n = g.orders.length ? 0 : recOf(ch).length; return a + h ? (a + h) + "건" + (h ? " · 확인 " + h : "") : n ? "저장됨 " + n : ""; }
    function getBtn(ch) { return el("button", { type: "button", id: "get-" + ch, disabled: !pool(ch, good).length, text: "받기", title: "택배 접수 엑셀 받기", onclick: function () { if (guard(function () { askDownload(ch, gather().good); }, true)) return; askDownload(ch, good); } }); }
    function savable(ch) { return pool(ch, good).filter(function (o) { return SAVE_CH[o.channel]; }); }
    function saveBtn(ch) { return API ? el("button", { type: "button", id: "save-" + ch, disabled: busy || !savable(ch).length, text: "저장", title: "서버에 저장", onclick: function () { if (guard(function () { var g2 = gather(); doSave(ch, g2.good, pool(ch, g2.hold).length); }, true)) return; doSave(ch, good, pool(ch, hold).length); } }) : null; }
    var side = el("div", { class: "side" }, [
      el("div", { class: "chans" }, [
        chanRow("all", "전체", count("all"), [upButton("up-all", "여러 파일 올리기", "all", true), getBtn("all"), saveBtn("all")]),
        chanRow("naver", "네이버", count("naver"), [upButton("up-naver", "올리기", "naver"), getBtn("naver"), saveBtn("naver")]),
        chanRow("idus", "아이디어스", count("idus"), [upButton("up-idus", "올리기", "idus"), getBtn("idus"), saveBtn("idus")]),
        chanRow("coupang", "쿠팡", count("coupang"), [upButton("up-coupang", "올리기", "coupang"), getBtn("coupang"), saveBtn("coupang")]),
        API && API.repList ? chanRow("repeat", "반복주문", "", [el("button", { type: "button", id: "in-repeat", text: "고객 고르기", onclick: function () { modal = { kind: "rep", q: "" }; repLoad(); render(); } })])
          : chanRow("repeat", "반복주문", "", [el("span", { class: "hint", text: "미정" })], true),
        chanRow("phone", "건별주문", count("phone"), [el("button", { type: "button", id: "in-phone", text: "입력하기", onclick: function () { teachLoad(); if (!guard(function () { modal = { kind: "phone" }; render(); })) { modal = { kind: "phone" }; render(); } } }), getBtn("phone"), saveBtn("phone")])
      ]),
      fileBusy && !modal ? el("p", { class: "hint", role: "status", text: "파일을 읽는 중입니다." }) : null,
      notesView(),
      API && savedDate ? el("div", { class: "row" }, [el("a", { class: "button primary", id: "to-prep", href: window.HanetteRoute.href("orders", "prep"), text: savedDate + " 발송 준비표 보기", onclick: goPrep(savedDate) })]) : null,
      el("p", { class: "hint", text: "파일은 이 줄들 위로 끌어다 놓아도 됩니다. 「받기」는 확인 창을 거쳐 택배사에 올릴 엑셀을 받으면서 서버에도 저장합니다. 「저장」은 받지 않고 저장만 합니다." }),
      el("div", { class: "row" }, [
        el("button", { type: "button", id: "open-paste", text: "파일 대신 붙여넣기", onclick: function () { modal = { kind: "paste", text: "" }; render(); } }),
        g.orders.length ? el("button", { type: "button", text: "모두 비우기", onclick: function () { clearAll(); say("모두 비웠습니다."); render(); } }) : null
      ])
    ]);
    // 탭마다 맨 윗줄은 「발송일」 줄이다(자리가 탭마다 같아야 한다). 그 아래 일하는 칸, 맨 아래 안내.
    return el("div", { class: "find" }, [
      dateInput("ship-date"), pastDay(),
      el("div", { class: "work" }, [side, el("div", { class: "preview" }, prePreview(g).concat(sel === "repeat" ? [] : [recBox(sel, pool(sel, g.orders).length > 0)]))]),
      API ? el("div", { class: "notice" }, [el("span", { text: "올린 주문은 이 화면 안에서만 계산됩니다. 「받기」나 「저장」을 누르면 서버에 남고, 둘 다 누르지 않으면 창을 닫을 때 사라집니다." })]) : null]);
  }
  function prePreview(g) {
    var name = ROWS.filter(function (r) { return r[0] === sel; })[0][1];
    if (sel === "repeat") return [el("h2", { text: "반복주문" }), el("p", { class: "hint", text: "반복주문은 아직 정해지지 않았습니다. 자리만 만들어 두었습니다." })];
    var good = pool(sel, g.good), hold = pool(sel, g.hold), kids = [];
    kids.push(el("div", { class: "row", style: "justify-content:space-between" }, [el("h2", { text: name + " · 받을 파일 미리보기" }), el("span", { class: "hint", text: fileName("CJ접수", sel) })]));
    if (!good.length && !hold.length) {
      kids.push(el("p", { class: "hint", text: sel === "phone" ? "담은 건별주문이 없습니다. 왼쪽 「입력하기」로 전화·카톡 주문을 한 건씩 넣습니다." : "담은 주문이 없습니다. 왼쪽 「올리기」로 주문 파일을 올리면 택배사에 올릴 엑셀 내용이 여기에 보입니다." }));
      return kids;
    }
    var cjN = good.filter(isCJ).length;
    kids.push(el("div", { class: "stats" }, [
      el("span", { text: "주문 " + (good.length + hold.length) + "건" }),
      el("span", { text: "택배 양식으로 넘어감 " + good.length + "건 (CJ " + cjN + " · 우체국 " + (good.length - cjN) + ")" }),
      hold.length ? el("span", { class: "bad", text: "확인 필요 " + hold.length + "건" }) : null
    ]));
    var keys = Object.keys(g.unknown).filter(function (k) { return sel === "all" || k.split("|")[0] === sel; });
    if (keys.length) {
      var mapList = el("div", {});
      keys.forEach(function (k) {
        var ch = k.split("|")[0], src = k.slice(ch.length + 1);
        mapList.appendChild(el("div", { class: "maprow" }, [
          el("span", { text: CH[ch] + " " + g.unknown[k] + "줄" }), el("span", { text: src }),
          itemSelect("", src + " 의 제품", function (v) { if (v) { extraAlias[k] = v; keepAlias(); if (ch === "coupang" && API && API.addAlias) API.addAlias(ch, src, v).then(null, function (e) { say("이어 준 이름을 서버에 남기지 못했습니다(이 기기에는 기억해 둡니다): " + fail(e), true); render(); }); notes = []; say("이름 하나를 이어 주었습니다. 같은 이름은 모두 다시 계산했습니다."); render(); } }, true)
        ]));
      });
      kids.push(el("div", { class: "inner" }, [
        el("h2", { class: "bad", text: "모르는 상품 이름 " + keys.length + "가지" }),
        el("p", { class: "hint", text: "변환표에 없는 이름입니다. 무게 0으로 넘기지 않고 여기서 멈춰 세웁니다. 오른쪽에서 제품을 골라 이어 주면 그 주문이 택배 양식으로 넘어갑니다." }),
        mapList
      ]));
    }
    if (hold.length) {
      var ht = el("table", { class: "holds" }, [el("thead", {}, [el("tr", {}, ["곳", "주문번호", "받는 분", "확인할 것", ""].map(function (h) { return el("th", { text: h }); }))])]), hb = el("tbody");
      hold.forEach(function (o) { hb.appendChild(el("tr", { class: "hold" }, [el("td", { text: CH[o.channel] }), el("td", { text: PREFIX[o.channel] + "-" + o.orderNo }), el("td", { text: o.name }), el("td", { class: "wide bad", text: o.p.join(", ") }),
        el("td", {}, [el("button", { type: "button", class: "holdfix", text: "고치기", onclick: function () { openPre(o); } })])])); });
      ht.appendChild(hb);
      kids.push(el("div", { class: "inner" }, [el("h2", { text: "확인이 필요한 주문 " + hold.length + "건 (받는 파일과 저장에서 빠집니다)" }), el("div", { class: "tablewrap" }, [ht])]));
    }
    var mine = pool(sel, singles);
    if (mine.length) kids.push(el("div", { class: "chips" }, mine.map(function (o) {
      return el("span", { class: "chip" }, [el("span", { text: o.name + " (P-" + o.orderNo + ")" + (o.lines.length || o.etc ? " · " + o.lines.map(function (l) { return (l.label || l.src) + " " + l.qty; }).concat(o.etc ? [o.etc.text] : []).join(", ") : "") }),
        el("button", { type: "button", class: "quiet", text: "고치기", "aria-label": o.name + " 주문 고치기", onclick: function () { openPre(o); } }),
        el("button", { type: "button", class: "quiet", text: "복사", "aria-label": o.name + " 주문 복사(택배 하나 더)", onclick: function () {
          seq++;
          var c = { channel: "phone", orderNo: stamp() + "-" + seq, name: o.name, zip: o.zip, addr: o.addr, phone: o.phone, memo: o.memo, lines: o.lines.map(function (l) { return { src: l.src, label: l.label, qty: l.qty }; }), etc: o.etc ? { text: o.etc.text, box: o.etc.box } : null, left: [] };
          singles.splice(singles.indexOf(o) + 1, 0, c); notes = []; say("같은 내용으로 택배 1건을 더 만들었습니다(P-" + c.orderNo + "). 상품이 다르면 「고치기」로 바꿔 주세요."); render();
        } }),
        el("button", { type: "button", class: "quiet", text: "빼기", "aria-label": o.name + " 주문 빼기", onclick: function () { singles.splice(singles.indexOf(o), 1); render(); } })]);
    })));
    if (good.length) {
      var cj = dropCust(cjRows(good)), post = dropCust(postRows(good)), cjList = good.filter(isCJ), postList = good.filter(function (o) { return !isCJ(o); }), edN = good.filter(function (o) { return o.edited; }).length;
      kids.push(el("p", { class: "hint", id: "pre-edit-hint", text: "줄을 누르면 그 주문을 고칠 수 있습니다. 고친 내용은 받는 파일과 저장에 그대로 들어갑니다." + (edN ? " 지금 고친 주문 " + edN + "건(색으로 표시)." : "") }));
      var idusList = good.filter(function (o) { return COUNTED[o.channel]; }), idusNo = idusList.filter(function (o) { return o.gift == null; }).length;
      if (idusList.length && API && API.buyerCounts) kids.push(el("div", { class: "row", id: "idus-grade" }, [
        el("span", { class: idusNo ? "warn" : "hint", id: "idus-grade-note", text: !idusNo ? "아이디어스 · 쿠팡 등급 · 사은품을 정했습니다(넣어 둔 지난 주문 수 + 이번 주문 · 쿠팡은 이 사이트에 저장된 주문만 셉니다)." :
          idusWhy ? "아이디어스 · 쿠팡 " + idusNo + "건은 등급 · 사은품을 정하지 못했습니다: " + idusWhy : !idusN ? "아이디어스 · 쿠팡 지난 주문 수를 서버에서 읽는 중입니다." : "아이디어스 · 쿠팡 " + idusNo + "건은 주문자 이름이나 금액 칸이 없어 등급 · 사은품을 정하지 못했습니다." }),
        // 80장(회원님 12-17 「저 버튼을 눌러야 하나?」): 다 정했을 때는 단추를 보이지 않는다. 못 정했을 때만 넣기 길로 둔다.
        !idusNo ? null : el("button", { type: "button", id: "idus-load", text: "지난 주문 수 넣기", title: "기존 시트 「고객등급」 탭의 이름 · 주문 수를 서버로 옮깁니다(관리자)", onclick: function () { modal = { kind: "counts", text: "", asOf: today(0), note: "", bad: false }; render(); } })]));
      // 90장: 통합 등급 안내 — 다른 곳 주문을 더한 건수 · 읽지 못했으면 그 까닭(곳마다 따로 센 것으로 남는다)
      var crossN = good.filter(function (o) { return o.cross > 0; }).length;
      if (API && API.otherCounts && good.some(function (o) { return o.grade; })) kids.push(el("p", { class: otherWhy ? "warn" : "hint", id: "cross-grade-note",
        text: otherWhy ? "다른 곳 주문 수를 읽지 못해 곳마다 따로 셌습니다: " + otherWhy : "등급은 통합 등급입니다 — 다른 곳(네이버 · 아이디어스 · 쿠팡)에 저장된 같은 사람(주문자 이름 + 전화 뒤 8자리) 주문도 셉니다." + (crossN ? " 그렇게 더한 주문 " + crossN + "건." : "") }));
      var warnAt = kids.length;   // 등급을 못 정했다는 알림은 표 위에 둔다(표가 길면 아래 글을 못 본다 · 회원님 12-15 사진)
      if (cj.length > 1) kids.push(sheet(cj, null, function (i) { openPre(cjList[i]); }, function (i) { return cjList[i].edited; }));
      if (post.length > 1) kids.push(el("h2", { text: "우체국으로 가는 " + (post.length - 1) + "건 (" + fileName("우체국접수", sel) + ")" }), sheet(post, null, function (i) { openPre(postList[i]); }, function (i) { return postList[i].edited; }));
      var counts = {}, boxCount = {}, giftCount = {}, naverUnknown = 0;
      good.forEach(function (o) {
        o.lines.forEach(function (l) { var parts = itemByLabel[l.label].parts || {}; Object.keys(parts).forEach(function (p) { counts[p] = (counts[p] || 0) + parts[p] * l.qty; }); });
        boxCount[o.c.box[0]] = (boxCount[o.c.box[0]] || 0) + 1;
        if (o.channel === "naver" && o.gift == null) naverUnknown++; else if (o.gift) giftCount[o.gift] = (giftCount[o.gift] || 0) + 1;
      });
      kids.push(el("p", { class: "hint", text: "낱개 수량 합계(묶음은 풀어서 셈, 확인 필요 주문은 빠짐): " + pairs(counts) }),
        el("p", { class: "hint", text: "박스 수: " + pairs(boxCount) + " · 사은품: " + pairs(giftCount) }));
      if (naverUnknown) {
        // 어느 칸이 없는지와, 올린 파일에 실제로 있는 칸 이름을 보여 준다(칸 이름뿐 · 고객 정보 아님) — 이름이 달라서 못 찾은 것인지 가릴 수 있게.
        var nvT = tables.filter(function (t) { return t.channel === "naver"; }), miss = [], heads = {};
        var amb = [];
        [["1년 주문건수", /주문\s*건수/], ["상품별 총 주문금액", /총\s*주문\s*금액/]].forEach(function (w) {
          nvT.forEach(function (t) {
            var ks = Object.keys(t.col); ks.forEach(function (k) { heads[k] = 1; });
            if (w[0] in t.col) return;
            var c = ks.filter(function (k) { return w[1].test(k); });
            if (!c.length) { if (miss.indexOf(w[0]) < 0) miss.push(w[0]); }
            else if (c.length > 1) { var a = "「" + w[0] + "」 후보 " + c.length + "개(" + c.join(" · ") + ")"; if (amb.indexOf(a) < 0) amb.push(a); }
          });
        });
        kids.splice(warnAt, 0, el("p", { class: "warn", id: "naver-nograde", text: "네이버 주문 " + naverUnknown + "건은 등급(단골하뜨님 등)·사은품을 정하지 못했습니다." +
            (miss.length ? " 올린 파일에 「" + miss.join("」 · 「") + "」 칸이 없습니다." : "") +
            (amb.length ? " 이름이 비슷한 칸이 여럿이라 고르지 않았습니다: " + amb.join(" / ") + "." : "") +
            (!miss.length && !amb.length ? " 등급을 정하는 칸이 비어 있습니다." : "") + " 네이버 발주/발송관리의 엑셀 받기 항목에 그 칸이 들어 있는지 확인해 주세요." }),
          el("details", { id: "naver-heads" }, [el("summary", { text: "올린 네이버 파일의 칸 이름 " + Object.keys(heads).length + "개 보기" }), el("p", { class: "hint", text: Object.keys(heads).join(" · ") })]));
      }
    }
    return kids;
  }

  /* ---------- 후처리 ---------- */
  function statLine(st) {
    var line = el("div", { class: "stats" }, [
      el("span", { text: "주문 " + st.orders + "건 중 번호로 맞춤 " + st.byKey + " · 이름으로 맞춤 " + st.byName }),
      st.none ? el("span", { class: "bad", text: "송장 없음 " + st.none + "건" }) : null,
      st.clash > st.twins.length ? el("span", { class: "bad", text: "못 정함 " + (st.clash - st.twins.length) + "건" }) : null
    ]);
    if (st.twins.length) line = el("div", { class: "inner" }, [line, el("p", { class: "warn", id: "twin-note", text: "같은 분의 다른 주문이 있어 송장을 넣지 않은 주문이 " + st.twins.length + "건 있습니다. 어느 주문의 송장인지 확인한 뒤 받은 파일에 직접 적어 주세요: " + st.twins.map(function (x) { return "주문번호 " + x[0] + " · " + x[1] + " · 송장 " + x[2]; }).join(" / ") })]);
    if (!st.named.length) return line;
    // 이름으로 맞춘 줄은 눈으로 확인할 수 있게 따로 보여 준다(감사 12-09)
    var t = el("table", { class: "named" }, [el("thead", {}, [el("tr", {}, ["주문번호", "받는 분", "송장번호"].map(function (h) { return el("th", { text: h }); }))])]), tb = el("tbody");
    st.named.forEach(function (n) { tb.appendChild(el("tr", {}, n.map(function (v) { return el("td", { text: v }); }))); });
    t.appendChild(tb);
    return el("div", { class: "inner" }, [line, el("p", { class: "hint", text: "이름으로 맞춘 주문입니다. 받는 분과 송장번호가 맞는지 한 번 확인해 주세요." }), el("div", { class: "scroll" }, [t])]);
  }
  // 123장(회원님 12-29 사진 「duplicate key … orders_carrier_tracking_no_key」): 송장 하나는 주문 하나에만. 저장과 목록이 같이 쓴다.
  //   한 송장에 같은 분의 주문이 둘 이상 맞으면 ① 고객주문번호로 맞은 것 ② 고른 발송일의 것 ③ 송장 접수일의 것 하나로 정하고, 그래도 여럿이면 넣지 않는다.
  //   rows = 저장된 주문(앞뒤 14일 · 송장 있는 것도 함께). 이미 저장된 송장은 다시 쓰지 않는다.
  function assign(rows) {
    var pool = matchPool(rows), names = {}, used = {}, by = {}, open = rows.filter(function (r) { return !r.tracking_no; });
    rows.forEach(function (r) { var no = digits(r.tracking_no); if (no) used[no] = 1; });
    open.forEach(function (r) { names[r.name] = (names[r.name] || 0) + 1; });
    var res = open.map(function (r) {
      var f = matchOrder(r, names[r.name], pool), x = { r: r, t: f.t, how: f.how, twin: f.twin };
      if (x.t && used[x.t.no]) { x.t = null; x.how = "송장 없음"; }
      if (x.t) (by[x.t.no] = by[x.t.no] || []).push(x);
      return x;
    });
    Object.keys(by).forEach(function (no) {
      var xs = by[no], t = xs[0].t, win = null; used[no] = 1;
      if (xs.length === 1) return;
      [function (x) { return x.how === "번호"; }, function (x) { return x.r.ship_date === shipDate; }, function (x) { return x.r.ship_date === t.day; }].forEach(function (ok) { var h = xs.filter(ok); if (!win && h.length === 1) win = h[0]; });
      xs.forEach(function (x) { if (x !== win) { x.t = null; x.how = win ? "송장 없음" : "같은 분의 주문이 여럿이라 정하지 못함"; } });
    });
    return { rows: res, used: used };
  }
  function saveTrackings(pre) {
    pre = typeof pre === "string" ? pre : "";
    busy = true; notes = []; if (pre) say(pre); say("맞추는 중입니다."); render();
    if (!dateOk()) { busy = false; notes = []; if (pre) say(pre); say("발송일을 먼저 골라 주세요. 송장번호는 아직 서버에 남기지 않았습니다.", true); render(); return; }
    var win = nearWindow();
    Promise.all([API.pending(), API.range(win[0], win[1])]).then(function (got) {
      var g = assign(got[1]), out = [], miss = 0, inWin = {};
      got[1].forEach(function (r) { inWin[r.channel + "|" + r.order_no] = 1; });
      g.rows.forEach(function (x) { if (x.t) out.push({ channel: x.r.channel, order_no: x.r.order_no, carrier: x.t.carrier, tracking_no: x.t.no }); else miss++; });
      // 앞뒤 14일 밖의 오래된 주문에는 고객주문번호가 똑같을 때만 넣는다(이름으로는 넣지 않는다)
      got[0].forEach(function (r) {
        if (inWin[r.channel + "|" + r.order_no]) return;
        var k = PREFIX[r.channel] + "-" + r.order_no, ts = trackings.filter(function (t) { return t.key === k; });
        if (ts.length === 1 && !g.used[ts[0].no]) { g.used[ts[0].no] = 1; out.push({ channel: r.channel, order_no: r.order_no, carrier: ts[0].carrier, tracking_no: ts[0].no }); } else miss++;
      });
      if (!out.length) return { updated: 0, miss: miss };
      return API.saveTracking(out).then(function (res) { return { updated: res.updated, miss: miss }; });
    }).then(function (res) {
      busy = false; day = null; near = null; found = null; rec = null; notes = []; if (pre) say(pre);
      say("주문 " + res.updated + "건에 송장번호를 남겼습니다." + (res.miss ? " 맞는 송장번호를 찾지 못한 주문이 " + res.miss + "건 남아 있습니다." : " 송장번호가 없는 주문은 이제 없습니다."));
      render();
    }, function (e) { busy = false; notes = []; if (pre) say(pre); say((pre ? "송장번호는 서버에 남기지 못했습니다: " : "남기지 못했습니다: ") + fail(e) + (pre ? " 받은 파일은 그대로 쓰셔도 됩니다. 「서버에 저장하기」를 눌러 다시 해 주세요." : ""), true); render(); });
  }
  function nearWindow() {
    function shift(d, n) { return new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10); }
    var ds = trackings.map(function (t) { return t.day; }).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || "") && !isNaN(Date.parse(d)); }).concat([shipDate]).sort();
    return [shift(ds[0], -14), shift(ds[ds.length - 1], 14)];
  }
  // 올린 송장 하나하나가 저장된 어느 주문의 것인지. 이미 같은 송장번호가 남은 주문이 먼저이고, 그 송장은 다른 주문에 다시 붙이지 않는다. 읽기만 한다.
  function nearMatch(rows) {
    var of = {}, clash = {}, twin = {};
    function put(no, r, how) { (of[no] = of[no] || []).push({ r: r, how: how }); }
    rows.forEach(function (r) { var no = digits(r.tracking_no); if (no && trackings.some(function (t) { return t.no === no; })) put(no, r, "이미 저장됨"); });
    assign(rows).rows.forEach(function (x) {
      if (x.twin) twin[x.twin] = 1;
      else if (x.t) put(x.t.no, x.r, "새로 맞음");
      else if (x.how !== "송장 없음") clash[x.r.channel + "|" + x.r.name] = clash["|" + x.r.name] = 1;
    });
    // 그 외(at = etc)는 후처리가 필요 없으므로 세지 않는다. 건별주문에 맞은 「모름」도 그 외로 본다.
    var out = { list: [], etc: [], by: {}, dates: [], hit: 0, saved: 0, n: 0, twin: 0 };
    trackings.forEach(function (t) {
      var xs = of[t.no];
      if (twin[t.no] && !xs) { out.n++; out.twin++; out.list.push({ t: t, r: null, ch: "coupang", how: "같은 분의 다른 주문이 있어 못 정함" }); return; }
      if ((t.at === "etc" && !(xs && xs.some(function (x) { return x.r.channel === "coupang"; }))) || (!t.at && xs && xs.every(function (x) { return x.r.channel === "phone"; }))) { out.etc.push({ t: t, r: xs ? xs[0].r : null, how: xs ? "저장된 건별주문" : "그 외" }); return; }
      out.n++;
      if (!xs) { out.list.push({ t: t, r: null, how: clash[t.at + "|" + t.name] ? "이름이 겹쳐 못 정함" : "저장된 주문에 없음" }); return; }
      out.hit++; if (xs[0].how === "이미 저장됨") out.saved++;
      xs.forEach(function (x) { out.list.push({ t: t, r: x.r, how: x.how }); out.by[x.r.channel] = (out.by[x.r.channel] || 0) + 1; if (out.dates.indexOf(x.r.ship_date) < 0) out.dates.push(x.r.ship_date); });
    });
    return out;
  }
  // 올린 송장 목록(모두): 어느 주문의 것인지 · 못 맞춘 것은 이름과 송장번호라도 보인다
  function nearBox(nm, ch) {
    var etc = ch === "etc", xs = etc ? nm.etc : nm.list.filter(function (x) { return !ch || (x.r ? x.r.channel : x.ch || x.t.at) === ch; });
    var head = etc ? ["받는 분", "품목", "송장번호"] : ["상태", "곳", "발송일", "받는 분", "주문번호", "송장번호"];
    var rows = xs.map(function (x) { return (etc ? [x.t.name, x.t.item || "", x.t.no] : [x.how, CH[x.r ? x.r.channel : x.ch || x.t.at] || "", x.r ? x.r.ship_date : "", x.r ? x.r.name : x.t.name, x.r ? x.r.order_no : "", x.t.no]).map(plain); });
    var tb = el("tbody"), t = el("table", { class: "found", id: "near-table" }, [el("thead", {}, [el("tr", {}, head.map(function (h) { return el("th", { text: h }); }))]), tb]);
    rows.forEach(function (r) { tb.appendChild(el("tr", {}, r.map(function (v, i) { return el("td", { class: (!etc && i === 0 && /없음|못/.test(v) ? "bad" : "") + (etc && i === 1 ? "wide" : ""), text: v }); }))); });
    return el("div", { class: "inner", id: "near-box" }, [
      el("div", { class: "row" }, [el("button", { type: "button", id: "near-down", text: "이 송장 목록 받기", onclick: function () { download(fileName("송장목록", "all"), [head].concat(rows), "송장목록"); } }), el("span", { class: "hint", text: "받은 파일에는 고객 정보가 들어 있습니다." })]),
      el("div", { class: "tablewrap" }, [t])]);
  }
  function postView() {
    if (sel === "phone" || sel === "repeat") sel = "etc";   // 전처리에서 고른 줄이 후처리에 없으면 그 외로
    var nt = trackings.length, fn = null, fi = null;
    var nm = null, dates = [shipDate], pool = API ? null : matchPool([]);
    if (API && nt && dateOk()) {
      var win = nearWindow();
      if ((!near || near.from !== win[0] || near.to !== win[1]) && !nearBusy) {
        nearBusy = true;
        API.range(win[0], win[1]).then(function (rows) { nearBusy = false; near = { from: win[0], to: win[1], rows: rows }; render(); }, function (e) { nearBusy = false; near = { from: win[0], to: win[1], rows: [], err: fail(e) }; render(); });
      }
      if (near && near.from === win[0] && near.to === win[1]) {
        nm = nearMatch(near.rows); if (!near.err) pool = matchPool(near.rows);
        if (nm.dates.length) dates = nm.dates.concat(nm.dates.indexOf(shipDate) < 0 ? [shipDate] : []).sort();
        day = { date: shipDate, err: near.err, rows: near.rows.filter(function (r) { return dates.indexOf(r.ship_date) >= 0; }) };
      } else day = null;
      dayBusy = nearBusy;
    }
    // 90장(회원님 12-17 「후처리는 아직 파일이 안되는데」): 원래 주문 파일을 올리지 않았으면 저장 때 서버에 남긴 원래 줄로 만든다. 111장: 송장이 맞은 주문의 발송일마다.
    var srcKey = dates.join(" ");
    if (API && API.srcDay && nm && (!srcDay || srcDay.date !== srcKey) && !srcBusy) {
      srcBusy = true;
      Promise.all(dates.map(function (d) { return API.srcDay(d); })).then(function (ls) { srcBusy = false; srcDay = { date: srcKey, list: [].concat.apply([], ls) }; render(); }, function (e) { srcBusy = false; srcDay = { date: srcKey, list: [], err: fail(e) }; render(); });
    }
    var fromSrv = {};
    function srvTable(ch) {
      if (!srcDay || srcDay.date !== srcKey) return null;
      var xs = srcDay.list.filter(function (x) { return x.channel === ch && x.head && x.rows; }); if (!xs.length) return null;
      var by = {}, top = null;
      xs.forEach(function (x) { var k = x.head.join("\t"); by[k] = (by[k] || 0) + 1; if (!top || by[k] > by[top]) top = k; });
      var head = xs.filter(function (x) { return x.head.join("\t") === top; })[0].head, col = {}, rows = [];
      head.map(norm).forEach(function (name, idx) { if (name && !(name in col)) col[name] = idx; });
      xs.forEach(function (x) { if (x.head.join("\t") === top) rows = rows.concat(x.rows); });
      fromSrv[ch] = { n: xs.filter(function (x) { return x.head.join("\t") === top; }).length, odd: xs.length - by[top] };
      return { channel: ch, head: head, col: col, rows: rows };
    }
    var naverTables = tables.filter(function (t) { return t.channel === "naver"; });
    if (nt && !naverTables.length) { var sn = srvTable("naver"); if (sn) fn = fillTable(sn, "naver", pool); }
    if (nt && naverTables.length) {
      var merged = { head: naverTables[0].head, col: naverTables[0].col, rows: [] };
      naverTables.forEach(function (t) { if (t.head.join("\t") === merged.head.join("\t")) merged.rows = merged.rows.concat(t.rows); });
      fn = fillTable(merged, "naver", pool);
    }
    if (nt && idusForms.length) fi = fillTable(idusForms[0], "idus", pool);
    var cpTables = tables.filter(function (t) { return t.channel === "coupang"; }), fc = null;
    if (nt && !cpTables.length) { var sc = srvTable("coupang"); if (sc) fc = fillTable(sc, "coupang", pool); }
    if (nt && cpTables.length) {
      var cm = { head: cpTables[0].head, col: cpTables[0].col, rows: [] };
      cpTables.forEach(function (t) { if (t.head.join("\t") === cm.head.join("\t")) cm.rows = cm.rows.concat(t.rows); });
      fc = fillTable(cm, "coupang", pool);
    }
    function atN(ch) { return trackings.filter(function (t) { return t.at === ch; }).length; }
    var etcN = nm ? nm.etc.length : atN("etc"), known = trackings.some(function (t) { return t.at; });
    function cnt(x, ch) { return !x && nm && nm.by[ch] ? "송장 " + nm.by[ch] : x ? "송장 " + (x.st.byKey + x.st.byName) + "/" + x.st.orders : ""; }
    function outBtn(id, x, base, ch) { return el("button", { type: "button", id: id, disabled: !x || x.rows.length < 2, text: "내려받기", onclick: function () {
      // 75장: 내려받기 전에 다시 확인하고, 확인하면 받으면서 송장번호를 서버에도 남긴다(저장해 둔 주문 가운데 아직 송장번호가 없는 것에).
      function go() { download(fileName(base, "all"), x.rows, ch === "coupang" ? "Delivery" : "발송처리"); var t = CH[ch] + " " + (x.rows.length - 1) + "줄을 받았습니다."; if (API && nt && !busy) saveTrackings(t); else { notes = []; say(t); } }
      if (!API || !nt) { go(); render(); return; }
      modal = { kind: "confirm", title: "내려받기 전에 확인해 주세요", lines: [["곳", CH[ch]], ["줄", (x.rows.length - 1) + "줄"], ["발송일", shipDate], ["올린 송장", nt + "개"]],
        text: "「확인 완료」를 누르면 이 파일을 받고, 올린 송장번호를 서버에 저장된 주문에 최종으로 남깁니다. 줄 수와 발송일이 맞는지 봐 주세요.", go: go };
      render(); } }); }
    var side = el("div", { class: "side" }, [
      el("div", { class: "chans" }, [
        chanRow("all", "전체", nt ? "송장 " + nt + "개" : "", [upButton("up-post", "송장입력된 파일 올리기", "post", true), API ? el("button", { type: "button", id: "save-track", disabled: busy || !nt, text: "서버에 저장하기", title: "송장번호를 서버에 남기기", onclick: saveTrackings }) : null]),
        chanRow("naver", "네이버", cnt(fn, "naver"), [outBtn("out-naver", fn, "네이버발송", "naver")]),
        chanRow("idus", "아이디어스", cnt(fi, "idus"), [outBtn("out-idus", fi, "아이디어스발송", "idus")]),
        chanRow("coupang", "쿠팡", cnt(fc, "coupang"), [outBtn("out-coupang", fc, "쿠팡발송", "coupang")]),
        chanRow("etc", "그 외", nt ? etcN + "개" : "", [el("span", { class: "hint", text: "후처리 필요 없음" })], true)
      ]),
      fileBusy && !modal ? el("p", { class: "hint", role: "status", text: "파일을 읽는 중입니다." }) : null,
      notesView(),
      el("p", { class: "hint", text: "순서: ① 발송일 확인 ② 전체 줄의 「송장입력된 파일 올리기」로 CJ 에서 받은 결과 파일 올리기 ③ 곳마다 「내려받기」로 받은 파일을 그 사이트에 올리기(확인 창을 거치면 송장번호가 서버에도 남습니다). 「서버에 저장하기」는 받지 않고 남기기만 할 때 씁니다." }),
      el("div", { class: "row" }, [el("button", { type: "button", id: "open-paste", text: "파일 대신 붙여넣기", onclick: function () { modal = { kind: "paste", text: "" }; render(); } })])
    ]);
    var kids = [], name = sel === "etc" ? "그 외" : ROWS.filter(function (r) { return r[0] === sel; })[0][1];
    function need(text) { kids.push(el("p", { class: "hint", text: text })); }
    if (sel === "etc") {
      kids.push(el("h2", { text: "그 외 · 후처리 필요 없음" }));
      if (!nt) need("CJ 에서 받은, 송장번호가 들어 있는 결과 파일을 왼쪽 전체 줄의 「송장입력된 파일 올리기」로 올려 주세요.");
      else { need("네이버 · 아이디어스 · 쿠팡이 아닌 송장입니다. 사이트에 올릴 일이 없어 맞추지 않습니다. 고객에게 알려 줄 때 보세요."); if (nm && nm.etc.length) kids.push(nearBox(nm, "etc")); else if (nm) need("이 파일에는 그 외 송장이 없습니다."); }
    } else if (sel === "repeat") { kids.push(el("h2", { text: name }), el("p", { class: "hint", text: "아직 준비되지 않았습니다. 자리만 만들어 두었습니다." })); }
    else if (sel === "all") {
      kids.push(el("h2", { text: "전체 · 송장번호 맞춤 현황" }));
      if (!nt) need("CJ 에서 받은, 송장번호가 들어 있는 결과 파일을 왼쪽 전체 줄의 「송장입력된 파일 올리기」로 올려 주세요.");
      else {
        var days = {}; trackings.forEach(function (t) { if (/^\d{4}-\d{2}-\d{2}$/.test(t.day || "")) days[t.day] = (days[t.day] || 0) + 1; });
        var dk = Object.keys(days).sort(function (a, b) { return days[b] - days[a]; });
        if (dk.length && dk[0] !== shipDate) kids.push(el("div", { class: "row", id: "day-mismatch" }, [
          el("span", { class: "warn", text: "올린 송장 파일의 접수일은 " + dk[0] + " 인데 발송일이 " + shipDate + " 입니다. 네이버 발송 파일에는 이 발송일이 적힙니다." }),
          el("button", { type: "button", id: "use-cj-day", text: "발송일을 " + dk[0] + " 로", onclick: function () { shipDate = dk[0]; shipAuto = false; day = null; render(); } })]));
        if (near && near.err) kids.push(el("p", { class: "warn", text: "저장된 주문을 읽지 못했습니다: " + near.err }));
        else if (nm && (nm.hit || nm.twin || !(fn || fi || fc))) {
          var off = nm.dates.filter(function (d) { return d !== shipDate; });
          kids.push(el("p", { id: "near-sum", class: nm.hit ? "" : "warn", text: "네이버 · 아이디어스 · 쿠팡 송장 " + nm.n + "개 가운데 " + nm.hit + "개가 저장된 주문에 맞았습니다" + (nm.hit ? " (이미 저장됨 " + nm.saved + " · 새로 맞음 " + (nm.hit - nm.saved) + ")." : ". " + near.from + " ~ " + near.to + " 에 저장된 주문에서 찾았습니다.") + (nm.hit && nm.hit < nm.n ? " 나머지 " + (nm.n - nm.hit) + "개는 아래 목록에 까닭을 적었습니다." : "") + (off.length ? " 주문의 발송일은 " + nm.dates.join(", ") + " 입니다." : "") + (nm.etc.length ? " 그 외 " + nm.etc.length + "개는 후처리가 필요 없습니다." : "") }));
        } else if (nearBusy) need("저장된 주문에서 찾는 중입니다.");
        var t = el("table", { class: "holds" }, [el("thead", {}, [el("tr", {}, ["곳", "주문", "번호로 맞춤", "이름으로 맞춤", "송장 없음", "못 정함"].map(function (h) { return el("th", { text: h }); }))])]), tb = el("tbody");
        // 87장(회원님 12-17 사진 「이렇게 뜨는데 잘못된 거 같아」): 쿠팡 줄도 보이고, 파일이 없으면 무엇을 올려야 하는지 적는다.
        [["네이버", fn, "naver"], ["아이디어스", fi, "idus"], ["쿠팡", fc, "coupang"]].forEach(function (p) {
          var s = p[1] && p[1].st;
          tb.appendChild(el("tr", {}, [el("td", { text: p[0] })].concat(s ? [s.orders, s.byKey, s.byName, s.none, s.clash].map(function (v, i) { return el("td", { class: i > 2 && v ? "bad" : "", text: String(v) }); }) : [el("td", { class: "wide", colspan: "5", text: known && !atN(p[2]) && !(nm && nm.by[p[2]]) ? "이 송장 파일에 " + p[0] + " 것은 없습니다" : nm && nm.by[p[2]] ? "저장된 주문 " + nm.by[p[2]] + "건에 맞음 — " + (p[2] !== "idus" && srcBusy ? "발송 파일을 만들 원래 주문 줄을 불러오는 중" : "사이트에 올릴 발송 파일은 " + (p[2] === "idus" ? "발송 양식" : "원래 주문 파일") + "을 함께 올려야 만듭니다") : p[0] === "아이디어스" ? "아이디어스 발송 양식 파일이 필요합니다 — 「송장입력된 파일 올리기」로 함께 올려 주세요" : srcBusy ? "서버에 남긴 원래 주문 줄을 불러오는 중" : "서버에 남긴 원래 주문 줄이 없습니다 — 전처리 때 올린 " + p[0] + " 파일을 「송장입력된 파일 올리기」로 함께 올려 주세요" })])));
        });
        t.appendChild(tb);
        var srvNote = Object.keys(fromSrv).map(function (c) { return CH[c] + " " + fromSrv[c].n + "건" + (fromSrv[c].odd ? "(머리줄이 다른 " + fromSrv[c].odd + "건 뺌)" : ""); });
        if (srvNote.length) kids.push(el("p", { class: "hint", id: "src-note", text: "원래 파일 대신 서버에 남긴 원래 주문 줄로 만들었습니다: " + srvNote.join(" · ") + ". 저장할 때 원래 줄이 함께 남은 주문만 들어 있습니다(90장 전에 저장한 주문은 원래 파일을 올려 주세요)." }));
        if (nm && (nm.hit || nm.twin || !(fn || fi || fc))) kids.push(el("h3", { text: "네이버 · 아이디어스 · 쿠팡 송장" }), nearBox(nm, ""));
        if (srcDay && srcDay.err) kids.push(el("p", { class: "warn", text: "서버에 남긴 원래 주문 줄을 읽지 못했습니다: " + srcDay.err }));
        kids.push(el("div", { class: "inner" }, [el("div", { class: "tablewrap" }, [t])]),
          el("p", { class: "hint", text: "택배사 결과 파일의 고객주문번호로 주문을 찾습니다. 그 칸이 비어 있으면 받는 분 이름으로 찾되, 같은 이름이 둘 이상이면 넣지 않고 세어만 둡니다." }));
        if (API) kids.push(el("p", { class: "hint", text: "왼쪽 전체 줄의 「서버에 저장하기」를 누르면, 서버에 저장해 둔 주문 가운데 아직 송장번호가 없는 것에 같은 방법으로 송장번호를 남깁니다." }));
      }
    } else {
      var x = sel === "naver" ? fn : sel === "idus" ? fi : fc;
      kids.push(el("div", { class: "row", style: "justify-content:space-between" }, [el("h2", { text: name + " · 받을 파일 미리보기" }), el("span", { class: "hint", text: fileName(sel === "naver" ? "네이버발송" : sel === "idus" ? "아이디어스발송" : sel === "coupang" ? "쿠팡발송" : "건별주문송장", "all") })]));
      if (!nt) need("먼저 CJ 결과 파일을 왼쪽 전체 줄의 「송장입력된 파일 올리기」로 올려 주세요.");
      else if (!x && (sel === "naver" || sel === "coupang") && srcBusy) need("서버에 남긴 원래 주문 줄을 불러오는 중입니다.");
      else if (!x && sel === "naver") need("서버에 남긴 원래 주문 줄이 없고, 네이버 주문 파일도 올라와 있지 않습니다. 전처리 때 올린 그 파일을 왼쪽 전체 줄의 「송장입력된 파일 올리기」로 함께 올려 주세요. 송장번호를 채운 파일을 여기서 받을 수 있습니다.");
      else if (!x && sel === "idus") need("아이디어스 발송 양식(id, 주문번호, 운송장 칸이 있는 파일)을 왼쪽 전체 줄의 「송장입력된 파일 올리기」로 함께 올려 주세요.");
      else if (!x && sel === "coupang") need("서버에 남긴 원래 주문 줄이 없고, 쿠팡 주문 파일도 올라와 있지 않습니다. 전처리 때 올린 그 파일(DeliveryList)을 왼쪽 전체 줄의 「송장입력된 파일 올리기」로 함께 올려 주세요. 운송장번호를 채운 파일을 여기서 받을 수 있습니다.");
      else {
        kids.push(statLine(x.st));
        if (x.rows.length > 1) kids.push(sheet(x.rows));
        else need("줄이 없습니다.");
      }
      if (!x && nm && nm.by[sel]) kids.push(el("h3", { text: "저장된 주문에 맞은 송장" }), nearBox(nm, sel));
    }
    if (!nt) { recLoad(); kids.push(recBox(sel, false)); }
    return el("div", { class: "find" }, [dateInput("ship-date"), el("div", { class: "work" }, [side, el("div", { class: "preview" }, kids)])]);
  }

  /* ---------- 저장된 주문: 서버에 남은 것을 찾아본다(읽기만) ---------- */
  var GRADE_TEXT = {}; IDUS_GRADES.forEach(function (g) { GRADE_TEXT[g[0]] = g[1]; });
  // 저장된 주문 표(「저장된 주문」 탭 · 전처리와 후처리의 그날 기록이 같이 쓴다). dated: 발송일 칸을 보인다(없으면 송장번호를 앞에 둔다). note: 불러오기 실패를 알릴 곳
  function savedTable(rows, dated, note) {
    var tb = el("tbody");
    rows.forEach(function (r) {
      var no = el("td", { class: r.tracking_no ? "" : "bad", text: r.tracking_no ? (r.carrier === "post" ? "우체국 " : "CJ ") + r.tracking_no : "아직 없음" });
      tb.appendChild(el("tr", {}, [
        dated ? el("td", { text: r.ship_date }) : null, el("td", { text: CH[r.channel] || r.channel }), dated ? el("td", { text: r.order_no }) : null, el("td", { text: r.name + (r.buyer && r.buyer !== r.name ? " (주문 " + r.buyer + ")" : "") }), dated ? null : no, el("td", { text: r.phone || "" }),
        el("td", { class: "wide", text: r.label || "" }), el("td", { text: r.box || "" }), el("td", { text: GRADE_TEXT[r.grade] || "" }), el("td", { text: r.gift || "" }),
        dated ? no : null,
        el("td", { class: "wide", text: r.address || "" }), dated ? null : el("td", { text: r.order_no }),
        el("td", {}, [el("button", { type: "button", text: "고치기", "aria-label": r.name + " 주문 고치기", onclick: function () {
          API.one(r.channel, r.order_no).then(function (o) {
            o.gradeText = GRADE_TEXT[o.grade] || ""; o.gift = o.gift || (o.amount != null ? "" : null);   // 서버는 「사은품 없음」을 빈 칸으로 둔다
            note(""); modal = { kind: "edit", o: o }; render();
          }, function (e) { note("불러오지 못했습니다: " + fail(e)); render(); });
        } })])
      ]));
    });
    return el("table", { class: "found" }, [el("thead", {}, [el("tr", {}, (dated ? ["발송일", "곳", "주문번호", "받는 분", "전화", "품목", "박스", "등급", "사은품", "송장번호", "주소", ""] : ["곳", "받는 분", "송장번호", "전화", "품목", "박스", "등급", "사은품", "주소", "주문번호", ""]).map(function (h) { return el("th", { text: h }); }))]), tb]);
  }
  // 121장(회원님 12-29 「그 날짜를 고르면 그때 기록이 뜨는거지. 입력이 비어있는게 아니고」): 고른 발송일에 서버에 저장된 주문. 읽기만 한다.
  function recLoad() {
    if (!API || !dateOk() || (rec && rec.date === shipDate) || recBusy === shipDate) return;
    var d = recBusy = shipDate;
    function end(x) { if (recBusy !== d) return; recBusy = ""; rec = x; render(); }   // 읽는 사이 날짜가 바뀌었으면 버린다
    API.range(d, d).then(function (rows) { end({ date: d, rows: rows }); }, function (e) { end({ date: d, rows: [], err: fail(e) }); });
  }
  function recOf(ch) { return rec && rec.date === shipDate && !rec.err ? pool(ch === "etc" ? "phone" : ch, rec.rows) : []; }
  // fold: 화면에 담은 주문이 있으면 접어 둔다
  function recBox(ch, fold) {
    if (!API || !dateOk()) return null;
    if (!rec || rec.date !== shipDate) return fold ? null : el("p", { class: "hint", id: "rec-wait", role: "status", text: shipDate + " 에 저장된 주문을 불러오는 중입니다." });
    if (rec.err) return el("p", { class: "warn", id: "rec-err", text: shipDate + " 에 저장된 주문을 불러오지 못했습니다: " + rec.err });
    var rows = recOf(ch), t = rows.filter(function (r) { return r.tracking_no; }).length, head = shipDate + " 에 저장된 주문 " + rows.length + "건" + (rows.length ? " · 송장번호 있음 " + t + " · 아직 없음 " + (rows.length - t) : "");
    if (!rows.length) return fold ? null : el("p", { class: "hint", id: "rec-none", text: shipDate + " 에 저장된 " + (ch === "all" ? "" : (CH[ch === "etc" ? "phone" : ch] || "") + " ") + "주문이 없습니다." });
    var body = [el("div", { class: "tablewrap" }, [savedTable(rows.slice(0, 300), false, function (text) { notes = []; if (text) say(text, true); })]), rows.length > 300 ? el("p", { class: "hint", text: "300건까지만 보여 줍니다. 나머지는 「저장된 주문」 탭에서 찾아 주세요." }) : null];
    return fold ? el("details", { id: "rec-box" }, [el("summary", { text: head })].concat(body)) : el("div", { class: "inner", id: "rec-box" }, [el("h2", { id: "rec-head", text: head })].concat(body));
  }
  // 지난 날의 기록을 보다가 새 주문을 그 날짜로 저장하지 않게 알린다
  function pastDay() {
    if (!API || !dateOk() || shipDate >= today(0)) return null;
    return el("div", { class: "row", id: "past-day" }, [el("span", { class: "warn", text: "지난 날짜(" + shipDate + ")를 보고 있습니다. 지금 새로 올려 저장하면 이 날짜로 저장됩니다." }),
      el("button", { type: "button", id: "to-today", text: "오늘로", onclick: function () { shipDate = today(0); shipAuto = true; render(); } })]);
  }
  function findView() {
    if (!found && !findBusy) {
      findBusy = true;
      API.range(findFrom, findTo).then(function (rows) { findBusy = false; found = rows; render(); }, function (e) { findBusy = false; found = []; findNote = "불러오지 못했습니다: " + fail(e); findBad = true; render(); });
    }
    function dateBox(id, label, get, set) {
      var d = el("input", { type: "date", id: id, "aria-label": label }); d.value = get();
      d.addEventListener("change", function () { if (d.value) { set(d.value); found = null; findDay = ""; render(); } });
      return d;
    }
    var q = el("input", { type: "text", id: "find-q", class: "grow", placeholder: "이름, 전화 뒷자리, 주문번호, 송장번호, 품목", "aria-label": "찾을 말" });
    q.value = findQ;
    var out = el("div", { class: "inner" });
    function paint() {
      out.textContent = "";
      if (!found) { out.appendChild(el("p", { class: "hint", role: "status", text: "불러오는 중입니다." })); return; }
      var word = norm(findQ).toLowerCase(), num = digits(findQ);
      var rows = found.filter(function (r) {
        if (findDay && r.ship_date !== findDay) return false;
        if (!word) return true;
        if ([r.name, r.buyer, r.order_no, r.tracking_no, r.label, r.address].join(" ").toLowerCase().indexOf(word) >= 0) return true;
        return num.length >= 4 && (digits(r.phone).indexOf(num) >= 0 || digits(r.tracking_no).indexOf(num) >= 0);
      });
      out.appendChild(el("h2", { id: "find-count", text: (findDay ? findDay + " · " : "") + "주문 " + rows.length + "건" + (word ? " (찾은 것)" : "") }));
      if (!rows.length) { out.appendChild(el("p", { class: "hint", text: found.length ? "맞는 주문이 없습니다." : "이 기간에 저장된 주문이 없습니다." })); return; }
      var t = savedTable(rows.slice(0, 300), true, function (text) { findNote = text; findBad = !!text; });
      out.appendChild(el("div", { class: "tablewrap" }, [t]));
      if (rows.length > 300) out.appendChild(el("p", { class: "hint", text: "300건까지만 보여 줍니다. 찾을 말을 넣어 좁혀 주세요." }));
    }
    q.addEventListener("input", function () { findQ = q.value; paint(); });
    var days = null;
    if (found && found.length) {
      var by = {}, order = [];
      found.forEach(function (r) { if (!by[r.ship_date]) { by[r.ship_date] = { n: 0, t: 0 }; order.push(r.ship_date); } by[r.ship_date].n++; if (r.tracking_no) by[r.ship_date].t++; });
      order.sort().reverse();
      var dt = el("table", { class: "holds" }, [el("thead", {}, [el("tr", {}, ["발송일", "주문", "송장번호 붙음", "남은 것", ""].map(function (h) { return el("th", { text: h }); }))])]), db = el("tbody");
      order.forEach(function (d) {
        var left = by[d].n - by[d].t;
        db.appendChild(el("tr", { class: findDay === d ? "hold" : "" }, [el("td", { text: d }), el("td", { text: by[d].n + "건" }), el("td", { text: by[d].t + "건" }), el("td", { class: left ? "bad" : "", text: left ? left + "건" : "없음" }),
          el("td", {}, [el("button", { type: "button", text: findDay === d ? "모든 날 보기" : "이 날만 보기", onclick: function () { findDay = findDay === d ? "" : d; render(); } }), el("a", { class: "button", href: "#prep", text: "발송 준비표", style: "margin:0 6px", onclick: goPrep(d) }),
            el("button", { type: "button", text: "CJ 엑셀 받기", title: "아직 송장번호가 없는 CJ 주문을 접수 엑셀로 받기", onclick: function () {
              var list = found.filter(function (r) { return r.ship_date === d && r.carrier === "cj" && !r.tracking_no; }).reverse();
              findBad = !list.length;
              if (list.length) download("CJ접수-" + d + ".xlsx", dropCust([CJ_HEAD].concat(list.map(function (r) {
                var bx = DATA.boxes.filter(function (b) { return b[0] === r.box; })[0];
                var am = cjAddrMemo(r.channel, r.address, r.memo); return [r.name, r.zip, am[0], r.phone, bx ? bx[3] : "", "", r.label, 1, "", "", am[1], custNo(r.channel, r.order_no)].map(plain);
              }))));
              findNote = list.length ? d + " 발송일의 CJ 주문 가운데 아직 송장번호가 없는 " + list.length + "건을 받았습니다." : d + " 발송일에는 송장번호가 없는 CJ 주문이 없습니다.";
              render();
            } })])]));
      });
      dt.appendChild(db);
      days = el("div", { class: "inner" }, [el("h2", { text: "발송일별" }), el("div", { class: "tablewrap" }, [dt])]);
    }
    paint();
    return el("div", { class: "find" }, [
      el("div", { class: "row tabbar" }, [el("label", { for: "find-from", text: "발송일" }), dateBox("find-from", "기간 시작", function () { return findFrom; }, function (v) { findFrom = v; }), el("span", { text: "~" }), dateBox("find-to", "기간 끝", function () { return findTo; }, function (v) { findTo = v; }),
        q, el("button", { type: "button", id: "find-reload", disabled: findBusy, text: "새로 고침", onclick: function () { found = null; findNote = ""; render(); } })]),
      UI.note("find-note", findNote, findBad),
      el("p", { class: "hint", text: "서버에 저장해 둔 주문입니다. 어제 주문이 잘 들어갔는지, 송장번호가 무엇인지 여기서 찾고, 틀린 곳은 「고치기」로 바로잡습니다. 「CJ 엑셀 받기」는 고친 내용으로 접수 파일을 다시 받습니다." }),
      days, out
    ]);
  }

  /* ---------- 안내창 ---------- */
  /* ---------- 122장: 건별주문 여러 건 한 번에(회원님 12-29 「채팅 텍스트박스를 여러개 해서 하나하나 · 엑셀처럼 양식을 넣는 방식도 · 미리보기에 양식이 있으면 복붙」) ----------
     두 방식 모두 같은 표(bulk.rows)에 모인다. 표의 칸은 바로 고칠 수 있고, 확인할 것이 없는 줄만 담긴다. 담은 뒤의 받기 · 저장은 하나씩 넣을 때와 같다. */
  var BULK_COLS = [["name", "받는 분", "7em", /^(받는\s*분|받는분(명|성함)?|이름|성함|수령인|수취인(명|이름)?|고객명)$/], ["phone", "전화", "9em", /^(전화|전화번호|연락처|휴대폰|핸드폰|받는\s*분\s*전화(번호)?|수취인\s*(전화|연락처)\S*)$/], ["zip", "우편번호", "5.5em", /우편\s*번호/], ["addr", "주소", "17em", /주소|배송지/], ["memo", "배송 메모", "8em", /메모|메세지|메시지|요청/], ["items", "품목", "14em", /^(품목|품목명|제품|제품명|상품|상품명|주문\s*내용|주문)$/]];
  var BULK_MAX = 100, bulk = null;
  function bulkRow(from) { return Object.assign({ name: "", phone: "", zip: "", addr: "", memo: "", items: "", left: [], chat: null }, from || {}); }
  function bulkNew() { bulk = { chats: [1, 2, 3].map(function () { return { raw: "", read: "" }; }), rows: [], sheet: [1, 2, 3, 4, 5].map(function () { return bulkRow(); }) }; }
  bulkNew();
  function bulkEmpty(x) { return !BULK_COLS.some(function (c) { return norm(x[c[0]]); }) && !x.left.length; }
  function bulkHas() { return bulk.chats.some(function (c) { return c.raw.trim(); }) || bulk.rows.length > 0 || bulk.sheet.some(function (x) { return !bulkEmpty(x); }); }
  // 엑셀은 전화 · 우편번호 맨 앞의 0 을 지운다 → 되살린다
  function bulkPhone(v) {
    var d = digits(v); if (/^1[016789]\d{7,8}$/.test(d)) d = "0" + d;
    return d.length === 11 ? d.slice(0, 3) + "-" + d.slice(3, 7) + "-" + d.slice(7) : d.length === 10 && d.slice(0, 2) !== "02" ? d.slice(0, 3) + "-" + d.slice(3, 6) + "-" + d.slice(6) : norm(v);
  }
  function bulkZip(v) { v = norm(v); return /^\d{4}$/.test(v) ? "0" + v : v; }
  // 품목 칸: 「딸기 2, 망고 1」 처럼 쉼표나 줄바꿈으로 나눈다. 수량을 빼면 1. 제품 이름이 숫자로 끝나면(그래놀라150) 그 숫자는 이름이다.
  function bulkItems(text) {
    var out = [], errs = [];
    function one(t) {
      if (!findLabel(t).err) return { lines: [{ label: findLabel(t).label, qty: 1 }], errs: [] };
      return repLinesParse(t);
    }
    String(text || "").split(/\r?\n/).forEach(function (ln) {
      ln = norm(ln); if (!ln) return;
      var whole = one(ln), ps = whole.errs.length && /[,，]/.test(ln) ? ln.split(/[,，]/).map(norm).filter(Boolean).map(one) : [whole];
      ps.forEach(function (x) { errs = errs.concat(x.errs); out = out.concat(x.lines); });
    });
    return { lines: mergeLines(out.map(function (l) { return { label: l.label, src: l.label, qty: l.qty }; })), errs: errs };
  }
  function bulkCheck(x) {
    var it = bulkItems(x.items), o = { channel: "phone", name: norm(x.name), phone: bulkPhone(x.phone), zip: bulkZip(x.zip), addr: norm(x.addr), memo: norm(x.memo), lines: it.lines, left: [], etc: null };
    var p = problems(o).filter(function (t) { return !(t === "품목 없음" && it.errs.length); }).concat(it.errs), d = digits(o.phone);
    if (o.phone && (d.length < 9 || d.length > 12 || d[0] !== "0")) p.push("전화번호 확인");
    if (o.zip && !/^\d{5}$/.test(o.zip)) p.push("우편번호 확인");
    var c = calc(o); if (o.lines.length && !c.unknown.length && !c.box) p.push("맞는 박스 없음(" + c.kg.toFixed(2) + " kg)");
    if (x.left.length) p.push("못 읽은 글: " + x.left.join(" / "));
    return { o: o, p: p, c: c };
  }
  function bulkRead() {   // 읽은 뒤 바뀌지 않은 채팅은 다시 읽지 않는다(표에서 고친 것이 지워지지 않게)
    bulk.chats.forEach(function (c) {
      if (c.raw === c.read) return;
      var old = bulk.rows.filter(function (x) { return x.chat === c; })[0], x = parse(c.raw);
      c.read = c.raw;
      if (!c.raw.trim()) { bulk.rows = bulk.rows.filter(function (y) { return y !== old; }); return; }
      var nw = bulkRow({ name: x.name, phone: x.phone, zip: x.zip, addr: x.addr, memo: x.memo, items: x.lines.map(function (l) { return l.label + " " + l.qty; }).join(", "), left: x.left, chat: c });
      if (old) bulk.rows[bulk.rows.indexOf(old)] = nw; else bulk.rows.push(nw);
    });
    bulk.rows.sort(function (a, b) { return bulk.chats.indexOf(a.chat) - bulk.chats.indexOf(b.chat); });
  }
  // 엑셀에서 복사한 것을 고른 칸부터 채운다. 첫 줄이 머리줄이면(받는 분 · 주소 …) 칸 순서가 달라도 이름으로 찾고, 「수량」 칸이 따로 있으면 품목 뒤에 붙인다.
  function bulkPaste(text, ri, ci) {
    var tb = parseTSV(text), map = {}, qty = -1, note = ""; if (!tb.length) return "";
    tb[0].forEach(function (h, i) { h = norm(h); if (/^(수량|개수)$/.test(h)) qty = i; else BULK_COLS.forEach(function (c) { if (!(c[0] in map) && c[3].test(h) && Object.keys(map).every(function (k) { return map[k] !== i; })) map[c[0]] = i; }); });
    var headed = "name" in map && "addr" in map;
    if (headed) { tb = tb.slice(1); ci = 0; } else { map = {}; tb[0].forEach(function (_, i) { if (BULK_COLS[ci + i]) map[BULK_COLS[ci + i][0]] = i; }); tb.forEach(function (row) { if (row.length > BULK_COLS.length - ci && row.slice(BULK_COLS.length - ci).some(norm)) note = "표보다 칸이 많아 오른쪽에 남은 칸은 넣지 않았습니다. 머리줄까지 함께 복사하면 이름으로 찾아 넣습니다."; }); }
    if (ri + tb.length > BULK_MAX) { note = "한 번에 " + BULK_MAX + "줄까지입니다. 넘는 " + (ri + tb.length - BULK_MAX) + "줄은 넣지 않았습니다."; tb = tb.slice(0, BULK_MAX - ri); }
    tb.forEach(function (row, i) {
      while (bulk.sheet.length <= ri + i) bulk.sheet.push(bulkRow());
      var x = bulk.sheet[ri + i];
      Object.keys(map).forEach(function (k) {
        var v = String(row[map[k]] == null ? "" : row[map[k]]);
        v = k === "items" ? v.split(/\r?\n/).map(norm).filter(Boolean).join(", ") : norm(v);
        if (k === "items" && headed && qty >= 0 && v && /^\d+$/.test(norm(row[qty]))) v += " " + norm(row[qty]);
        x[k] = k === "phone" ? bulkPhone(v) : k === "zip" ? bulkZip(v) : v;
      });
    });
    return note || tb.length + "줄을 넣었습니다.";
  }
  function bulkTable(list, chat, after) {
    var tb = el("tbody"), cells = [];
    list.forEach(function (x, ri) {
      var st = el("td", { class: "bst" }), tr = el("tr", {}, [el("td", { class: "rn", text: String(chat ? bulk.chats.indexOf(x.chat) + 1 : ri + 1) }), st]);
      BULK_COLS.forEach(function (c, ci) {
        var inp = el("input", { type: "text", id: "bk-" + ri + "-" + c[0], style: "width:" + c[2], "aria-label": (ri + 1) + "번째 " + c[1] }); inp.value = x[c[0]];
        inp.addEventListener("input", function () { x[c[0]] = inp.value; paint(); });
        inp.addEventListener("paste", function (e) {
          var t = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
          if (chat || !/[\t\n\r]/.test(t.replace(/[\r\n]+$/, ""))) return;   // 한 칸짜리는 보통 붙여넣기
          e.preventDefault(); modal.note = bulkPaste(t, ri, ci); render();
        });
        tr.appendChild(el("td", {}, [inp]));
      });
      tr.appendChild(el("td", {}, [el("button", { type: "button", class: "quiet", "aria-label": (ri + 1) + "번째 줄 빼기", text: "빼기", onclick: function () { list.splice(ri, 1); if (x.chat) { x.chat.raw = x.chat.read = ""; } render(); } })]));
      cells.push([x, st, tr]); tb.appendChild(tr);
    });
    function paint() {
      var seen = {}, ok = 0, bad = 0;
      cells.forEach(function (k) {
        var x = k[0], st = k[1]; st.textContent = ""; k[2].className = "";
        if (bulkEmpty(x)) return;
        var r = bulkCheck(x), sig = [r.o.name, digits(r.o.phone), r.o.addr, JSON.stringify(r.o.lines)].join("|");
        if (r.p.length) { bad++; k[2].className = "hold"; st.appendChild(el("span", { class: "bad", text: r.p.join(", ") }));
          if (x.left.length) st.appendChild(el("button", { type: "button", class: "quiet", text: "남은 글 지우기", onclick: function () { x.left = []; paint(); } })); }
        else { ok++; st.appendChild(el("span", { class: seen[sig] ? "warn" : "", text: (seen[sig] ? "위와 같은 내용 · " : "") + r.c.box[0] + " · " + r.c.kg.toFixed(2) + " kg" })); }
        seen[sig] = 1;
      });
      after(ok, bad);
    }
    var t = el("table", { class: "sheet", id: "bulk-table" }, [el("thead", {}, [el("tr", {}, ["", "확인"].concat(BULK_COLS.map(function (c) { return c[1]; }), [""]).map(function (h) { return el("th", { text: h }); }))]), tb]);
    return { box: el("div", { class: "tablewrap" }, [t]), paint: paint };
  }
  function bulkAdd(list) {
    var n = 0, left = list.filter(function (x) {
      if (bulkEmpty(x)) return false;
      var r = bulkCheck(x); if (r.p.length) return true;
      seq++; n++; singles.push(Object.assign(r.o, { orderNo: stamp() + "-" + seq }));
      if (x.chat) x.chat.done = true;
      return false;
    });
    return { n: n, left: left };
  }
  function bulkModes(now) {
    return el("div", { class: "seg", role: "group", "aria-label": "입력 방식" }, [["phone", "하나씩"], ["chats", "채팅 여러 개"], ["sheet", "엑셀처럼 붙여넣기"]].map(function (k) {
      return el("button", { type: "button", id: "mode-" + k[0], class: now === k[0] ? "on" : "", "aria-pressed": now === k[0] ? "true" : "false", text: k[1], onclick: function () { if (now !== k[0]) { modal = { kind: k[0] }; render(); } } });
    }));
  }
  function bulkView(m, close) {
    var chat = m.kind === "chats", list = chat ? bulk.rows : bulk.sheet, kids = [el("h2", { id: "modal-title", text: "건별주문 입력 (전화·카톡)" }), bulkModes(m.kind)];
    var add = el("button", { type: "button", id: "bulk-add", class: "primary", onclick: function () {
      if (chat) bulkRead();
      var r = bulkAdd(chat ? bulk.rows : bulk.sheet);
      if (chat) { bulk.rows = r.left; bulk.chats = bulk.chats.filter(function (c) { return !c.done && c.raw.trim(); }); while (bulk.chats.length < 3) bulk.chats.push({ raw: "", read: "" }); }
      else { bulk.sheet = r.left.slice(); while (bulk.sheet.length < 5) bulk.sheet.push(bulkRow()); }
      if (!r.n) { m.note = "담을 수 있는 줄이 없습니다. 「확인」 칸을 봐 주세요."; render(); return; }
      sel = "phone"; notes = []; say("건별주문 " + r.n + "건을 담았습니다. 「받기」나 「저장」을 눌러야 서버에 남습니다.");
      if (r.left.length) m.note = r.n + "건을 담았습니다. 확인이 필요한 " + r.left.length + "건은 여기 남겨 두었습니다."; else modal = null;
      render();
    } });
    var sum = el("span", { class: "hint", id: "bulk-sum" });
    var t = bulkTable(list, chat, function (ok, bad) { add.textContent = ok + "건 담기"; add.disabled = !ok; sum.textContent = "담을 수 있음 " + ok + "건" + (bad ? " · 확인 필요 " + bad + "건" : ""); });
    if (chat) {
      kids.push(el("p", { class: "hint", text: "칸 하나에 한 분의 주문 글을 넣고 「모두 읽기」를 누르세요. 아래 표에서 틀린 곳을 바로 고칠 수 있습니다." }),
        el("div", { class: "chats" }, bulk.chats.map(function (c, i) {
          var tx = el("textarea", { id: "chat-" + i, rows: "4", "aria-label": "채팅 " + (i + 1), placeholder: "채팅 " + (i + 1) }); tx.value = c.raw;
          tx.addEventListener("input", function () { c.raw = tx.value; });
          return tx;
        })),
        el("div", { class: "row" }, [
          el("button", { type: "button", id: "chats-read", class: list.length ? "" : "primary", text: "모두 읽기", onclick: function () { bulkRead(); m.note = bulk.rows.length ? "" : "읽을 글이 없습니다. 칸에 주문 글을 넣어 주세요."; render(); } }),
          el("button", { type: "button", id: "chats-more", disabled: bulk.chats.length >= BULK_MAX, text: "칸 더하기", onclick: function () { bulk.chats.push({ raw: "", read: "" }); render(); var f = document.getElementById("chat-" + (bulk.chats.length - 1)); if (f) f.focus(); } })]));
    } else {
      kids.push(el("p", { class: "hint", text: "엑셀에서 줄들을 복사한 뒤, 아래 표의 첫 칸을 누르고 붙여 넣으세요(Ctrl+V). 머리줄까지 복사하면 칸 순서가 달라도 됩니다. 품목은 「딸기 2, 망고 1」처럼 적습니다." }),
        el("div", { class: "row" }, [
          el("button", { type: "button", id: "sheet-form", text: "빈 양식 엑셀 받기", onclick: function () { download("건별주문양식.xlsx", [BULK_COLS.map(function (c) { return c[1]; })], "건별주문"); } }),
          el("button", { type: "button", id: "sheet-more", disabled: bulk.sheet.length >= BULK_MAX, text: "줄 5개 더하기", onclick: function () { for (var i = 0; i < 5 && bulk.sheet.length < BULK_MAX; i++) bulk.sheet.push(bulkRow()); render(); } }),
          el("button", { type: "button", id: "sheet-clear", class: "quiet", text: "표 비우기", onclick: function () { bulk.sheet = [1, 2, 3, 4, 5].map(function () { return bulkRow(); }); m.note = ""; render(); } })]));
    }
    if (m.note) kids.push(el("p", { class: /^\d+줄을 넣었습니다|^\d+건을 담았습니다\.$/.test(m.note) ? "hint" : "warn", id: "bulk-note", role: "status", text: m.note }));
    if (list.length) { kids.push(t.box); }
    t.paint();
    kids.push(el("div", { class: "row" }, [list.length ? add : null, close(), list.length ? sum : null]));
    return kids;
  }
  function modalView() {
    var m = modal, kids = [], wide = false;
    function close(text) { return el("button", { type: "button", id: "modal-close", disabled: !!m.busy, text: text || "닫기", onclick: closeModal }); }
    if (m.kind === "confirm") kids = [el("h2", { id: "modal-title", text: m.title }),
      el("ul", { id: "cf-lines" }, m.lines.map(function (l) { return el("li", {}, [el("span", { text: l[0] + " : " }), el("strong", { text: l[1] })]); })),
      el("p", { id: "cf-text", text: m.text }),
      el("div", { class: "row" }, [el("button", { type: "button", id: "cf-ok", class: "primary", text: "확인 완료", onclick: function () { var go = m.go; modal = null; go(); render(); } }), close("취소")])];
    else if (m.kind === "info") kids = [el("h2", { id: "modal-title", text: m.title }), el("p", { text: m.text }), el("div", { class: "row" }, [el("button", { type: "button", id: "modal-ok", class: "primary", text: "확인", onclick: closeModal })])];
    else if (m.kind === "pw") {
      var pw = el("input", { type: "password", id: "file-pw", autocomplete: "off", placeholder: "파일 비밀번호", "aria-label": "파일 비밀번호", disabled: !!m.busy });
      kids = [el("h2", { id: "modal-title", text: "잠긴 파일입니다" }),
        el("p", { text: "「" + m.file.name + "」 파일은 비밀번호로 잠겨 있습니다. 내려받을 때 정한 비밀번호를 넣어 주세요." }),
        el("form", { class: "row", onsubmit: function (e) { e.preventDefault(); if (!m.busy) openFile(m.file, pw.value); } }, [pw, el("button", { type: "submit", class: "primary", disabled: !!m.busy, text: "열기" }), close("이 파일 건너뛰기")]),
        m.note ? el("p", { class: m.bad ? "warn" : "hint", role: "status", text: m.note }) : null,
        el("p", { class: "hint", text: "파일은 이 브라우저 안에서만 풀고, 비밀번호는 어디에도 남기지 않습니다." })];
    } else if (m.kind === "dupdl") {
      var old = m.list.length - m.fresh.length;
      kids = [el("h2", { id: "modal-title", text: "이미 받은 주문이 들어 있습니다" }),
        el("p", { text: "받으려는 " + m.list.length + "건 가운데 " + old + "건은 조금 전에 받은 파일에 이미 들어 있습니다. 두 파일을 모두 택배사에 올리면 같은 주문이 두 번 접수됩니다." }),
        API ? el("p", { class: "hint", text: "받으면 그 주문을 " + shipDate + " 발송일로 서버에도 저장합니다(이미 저장된 주문은 그대로 둡니다)." }) : null,
        el("div", { class: "row" }, [
          m.fresh.length ? el("button", { type: "button", id: "dl-fresh", class: "primary", text: "새 주문 " + m.fresh.length + "건만 받기", onclick: function () { modal = null; give(m.ch, m.fresh); render(); } }) : null,
          el("button", { type: "button", id: "dl-all", class: m.fresh.length ? "" : "primary", text: "모두 다시 받기 (" + m.list.length + "건)", onclick: function () { modal = null; give(m.ch, m.list); render(); } }),
          close("취소")])];
    } else if (m.kind === "counts") {
      // 기존 시트 「고객등급」 탭의 두 칸(이름 · 주문 수)을 붙여넣어 서버로 옮긴다. 이름은 고객 정보다 — 이 창 → 하네뜨 서버로만 간다.
      var ct = el("textarea", { id: "counts-raw", rows: "10", "aria-label": "이름과 주문 수", placeholder: "시트 「고객등급」 탭에서 이름 칸과 주문 수 칸을 함께 복사해 붙여 넣으세요 (한 줄에 이름, 탭, 수)" });
      ct.value = m.text; ct.addEventListener("input", function () { m.text = ct.value; });
      var cd = el("input", { type: "date", id: "counts-asof", "aria-label": "이 수가 어느 날까지의 주문을 센 것인지" }); cd.value = m.asOf; cd.addEventListener("change", function () { m.asOf = cd.value; });
      // 파일로 넣기(회원님 12-16): 시트의 「고객등급」 탭을 CSV 로 내려받은 파일을 고르면 이 브라우저가 읽어 위 칸에 채운다(복사 · 붙여넣기 대신). 파일은 이 창 밖으로 나가지 않는다.
      var cf = el("input", { type: "file", id: "counts-file", accept: ".csv,.tsv,.txt", "aria-label": "고객등급 파일 고르기" });
      cf.addEventListener("change", function () {
        var f = cf.files && cf.files[0]; if (!f) return;
        m.busy = true; m.note = "파일을 읽는 중입니다."; m.bad = false; render();
        // 엑셀 파일(xlsx · xls)은 받지 않는다(감사 12-16): 시트를 xlsx 로 내려받으면 모든 탭이 들어 있고 읽개는 첫 탭을 읽는다 — 다른 탭(주문 목록)이 이름 · 수로 서버에 덮어써질 수 있다. CSV 는 보고 있는 탭 하나만 나온다.
        f.slice(0, 4).arrayBuffer().then(function (h) {
          var b = new Uint8Array(h);
          if ((b[0] === 0x50 && b[1] === 0x4b) || (b[0] === 0xd0 && b[1] === 0xcf)) throw new Error("엑셀 파일은 여기서 받지 않습니다. 시트에서 「고객등급」 탭을 연 채로 파일 → 다운로드 → CSV 로 받은 파일을 골라 주세요.");
          return fileToText(f, null);
        }).then(function (t) {
          var n = t.split(/\r?\n/).filter(function (ln) { return norm(ln); }).length; cf.value = "";
          m.busy = false; m.text = t; m.note = "파일에서 " + n + "줄을 읽어 위 칸에 채웠습니다. 날짜를 고르고 「서버에 넣기」를 눌러 주세요."; m.bad = false; render();
        }, function (e) { m.busy = false; m.note = e && e.needPassword ? "잠긴 파일은 여기서 읽지 못합니다. 잠그지 않은 파일로 올려 주세요." : /^엑셀 파일은/.test(fail(e)) ? fail(e) : "파일을 읽지 못했습니다: " + fail(e); m.bad = true; render(); });
      });
      function loadGo() {
        var rows = [], skip = 0;
        ct.value.split(/\r?\n/).forEach(function (ln) {
          if (!norm(ln)) return;
          var c = ln.split("\t"), name = norm(c[0]), n = norm(c[c.length - 1]).replace(/,/g, "");
          if (c.length < 2 || !name || /^(총계|총합계|합계|Grand Total)$/i.test(name) || !/^[0-9]{1,6}$/.test(n) || !(parseInt(n, 10) > 0) || name.length > 80) { skip++; return; }
          rows.push([name, parseInt(n, 10)]);
        });
        if (!/^\d{4}-\d{2}-\d{2}$/.test(m.asOf)) { m.note = "날짜를 골라 주세요."; m.bad = true; render(); return; }
        if (!rows.length) { m.note = "읽을 줄이 없습니다. 한 줄에 이름과 수가 탭으로 나뉘어 있어야 합니다."; m.bad = true; render(); return; }
        var done = 0, i = 0; m.busy = true; m.note = "넣는 중입니다 (" + rows.length + "줄)."; m.bad = false; render();
        (function next() {
          if (i >= rows.length) { m.busy = false; m.text = ""; gStat = null; gRes = null; m.note = rows.length + "줄을 보냈고 서버가 " + done + "명을 넣었습니다(같은 이름은 더해서 한 명으로)." + (skip ? " 이름이나 수가 아닌 " + skip + "줄은 건너뛰었습니다." : ""); idusAsked = ""; askIdus(); render(); return; }
          var part = rows.slice(i, i + 3000); i += 3000;
          API.loadCounts("idus", m.asOf, part).then(function (n) { done += n || 0; next(); }, function (e) { m.busy = false; m.note = "넣다가 멈췄습니다: " + fail(e) + (done ? " 그 전에 " + done + "명은 들어갔습니다. 같은 글을 다시 넣어도 됩니다(덮어씁니다)." : ""); m.bad = true; render(); });
        })();
      }
      kids = [el("h2", { id: "modal-title", text: "아이디어스 지난 주문 수 넣기" }),
        el("p", { class: "hint", text: "기존 취합 시트(아이디어스)의 「고객등급」 탭에서 이름 칸과 주문 수 칸을 함께 복사해 붙여 넣습니다. 같은 이름을 다시 넣으면 새 수로 덮어씁니다. 관리자만 넣을 수 있습니다." }),
        el("div", { class: "row tabbar" }, [el("label", { for: "counts-file", text: "파일로 넣기 (그 탭을 CSV 로 내려받은 파일)" }), cf]),
        ct,
        el("div", { class: "row tabbar" }, [el("label", { for: "counts-asof", text: "이 수는 이 날까지의 주문" }), cd]),
        el("p", { class: "hint", text: "이 날 뒤로 이 사이트에 저장되는 아이디어스 주문은 서버가 스스로 더해 셉니다." }),
        m.note ? el("p", { class: m.bad ? "warn" : "hint", id: "counts-note", role: "status", text: m.note }) : null,
        el("div", { class: "row" }, [el("button", { type: "button", id: "counts-go", class: "primary", disabled: !!m.busy, text: "서버에 넣기", onclick: loadGo }), close()])];
      wide = true;
    } else if (m.kind === "paste") {
      var ta = el("textarea", { id: "raw", rows: "10", "aria-label": "복사한 표", placeholder: "엑셀에서 머리줄까지 복사해 여기에 붙여 넣으세요" });
      ta.value = m.text; ta.addEventListener("input", function () { m.text = ta.value; });
      function go(text) { if (guard(function () { go(text); })) return; modal = null; notes = []; dupSeen = 0; expect = null; readText(text); if (dupSeen) info("이미 올린 주문이 있습니다", "붙여 넣은 주문 가운데 " + dupSeen + "건은 이미 담겨 있어서 건너뛰었습니다."); dupSeen = 0; render(); }
      kids = [el("h2", { id: "modal-title", text: "파일 대신 붙여넣기" }),
        el("p", { class: "hint", text: "파일이 열리지 않을 때(옛 엑셀 .xls 등) 씁니다. 엑셀에서 표를 머리줄까지 복사해 붙여 넣으면 파일을 올린 것과 똑같이 읽습니다." }),
        ta,
        el("div", { class: "row" }, [el("button", { type: "button", id: "paste-read", class: "primary", text: "읽기", onclick: function () { go(ta.value); } }),
          el("button", { type: "button", text: "지어낸 네이버 표 넣기", onclick: function () { go(SAMPLE_NAVER); } }), close()])];
      wide = true;
    } else if (m.kind === "chats" || m.kind === "sheet") {
      kids = bulkView(m, close); wide = "xwide";
    } else if (m.kind === "phone") {
      var c = calc(cur), started = !!(cur.name || cur.phone || cur.addr || cur.lines.length || cur.left.length);
      var tx = el("textarea", { id: "raw", rows: "5", "aria-label": "카톡·전화 주문 글", placeholder: "카톡으로 받은 주문 글을 붙여 넣고 「글 읽기」를 누르면 아래 칸이 채워집니다. 직접 적어도 됩니다." });
      tx.value = curRaw; tx.addEventListener("input", function () { curRaw = tx.value; });
      var lines = linesEditor(cur);
      var missing = [];
      if (!cur.name) missing.push("받는 분");
      if (!cur.phone) missing.push("전화");
      if (!cur.addr) missing.push("주소");
      if (cur.etc) { if (!cur.etc.text) missing.push("직접 적는 품목"); if (!c.box) missing.push("박스"); }
      else if (!cur.lines.length) missing.push("품목");
      var etcBox = el("input", { type: "checkbox", id: "phone-etc", checked: !!cur.etc, onchange: function (e) { cur.etc = e.currentTarget.checked ? { text: "", box: "" } : null; render(); } });
      var etcPart = null;
      if (cur.etc) {
        var et = el("input", { type: "text", id: "f-etc", placeholder: "예: 맞춤 케이크(이니셜 각인) · 오븐기 AS 부품 · 서류", "aria-label": "직접 적는 품목" }); et.value = cur.etc.text;
        et.addEventListener("input", function () { cur.etc.text = et.value; });
        var eb = el("select", { id: "f-etc-box", "aria-label": "박스", onchange: function () { cur.etc.box = eb.value; render(); } },
          [el("option", { value: "", text: "박스 고르기" })].concat(DATA.boxes.map(function (b) { return el("option", { value: b[0], text: b[0] + " · " + b[4] }); })));
        eb.value = cur.etc.box;
        etcPart = el("div", {}, [UI.field("직접 적는 품목 (품목명 칸에 들어갑니다 · 목록 제품은 아래 품목에 함께)", et, started && !cur.etc.text ? "miss" : ""), UI.field("박스", eb, started && !cur.etc.box ? "miss" : "")]);
      }
      // 88장: 이전 주문 불러오기 — 이름이나 전화로 찾아 고르면 받는 분 · 전화 · 주소 · 메모 · 품목이 채워진다(고쳐서 담으면 된다).
      var past = null;
      if (API && API.recent) {
        var pq = el("input", { type: "search", id: "past-q", placeholder: "이름 또는 전화 뒤 4자리 이상", "aria-label": "이전 주문 찾기" }); pq.value = pastQ;
        pq.addEventListener("input", function () { pastQ = pq.value; });
        pq.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); pastFind(); } });
        past = el("div", { class: "past", id: "past" }, [
          el("div", { class: "row" }, [el("span", { text: "이전 주문 불러오기" }), pq, el("button", { type: "button", id: "past-go", disabled: pastBusy, text: "찾기", onclick: pastFind })]),
          pastNote ? el("p", { class: pastBad ? "warn" : "hint", id: "past-note", text: pastNote }) : null,
          pastRows && pastRows.length ? el("ul", { class: "past-list", id: "past-list" }, pastRows.map(function (p, i) {
            var tail = p.phone ? " · ···" + String(p.phone).replace(/\D/g, "").slice(-4) : "";
            return el("li", {}, [el("button", { type: "button", class: "quiet", id: "past-" + i, disabled: pastBusy, text: p.name + tail + " · " + p.addr, onclick: function () { pastPick(p); } })]);
          })) : null]);
      }
      kids = [el("h2", { id: "modal-title", text: "건별주문 입력 (전화·카톡)" }), bulkModes("phone"),
        past,
        tx,
        el("div", { class: "row" }, [el("button", { type: "button", id: "phone-read", text: "글 읽기", onclick: function () { cur = parse(tx.value); curRaw = tx.value; curParsed = snap(cur); curParsedRaw = tx.value; render(); } }),
          el("button", { type: "button", text: "지어낸 카톡 글 넣기", onclick: function () { curRaw = SAMPLE; cur = parse(SAMPLE); render(); } })]),
        nameField(started), field("phone", "전화", true, started), field("zip", "우편번호", false), field("addr", "주소", true, started), field("memo", "배송 메모", false),
        el("label", { class: "row", for: "phone-etc" }, [etcBox, el("span", { text: " 직접 적는 품목 (맞춤 제품 · 기타 · AS 부품 · 서류 등)" })]),
        etcPart,
        el("h2", { text: cur.etc ? "품목 (목록 제품 · 없으면 비워 둠)" : "품목" }), lines,
        el("div", { class: "row" }, [el("button", { type: "button", text: "품목 추가", onclick: function () { cur.lines.push({ label: DATA.items[0].label, qty: 1 }); render(); } })]),
        cur.left.length ? el("div", {}, [
          el("p", { class: "warn", text: "읽지 못하고 남은 글입니다. 위 칸에 옮겨 적었으면 「남은 글 지우기」를 누르세요." }),
          el("div", { class: "left", text: cur.left.join("\n") }),
          el("div", { class: "row", style: "margin-top:6px" }, [el("button", { type: "button", text: "남은 글 지우기", onclick: function () { cur.left = []; render(); } })])
        ]) : null,
        c.unknown.length ? el("p", { class: "warn", text: "무게를 모르는 품목이 있어 박스를 정하지 못했습니다: " + c.unknown.join(", ") }) : null,
        missing.length ? el("p", { class: "warn", text: "비어 있는 칸: " + missing.join(", ") }) : null,
        el("div", { class: "sum" }, [
          el("span", {}, [el("span", { text: "총무게 " }), el("b", { text: c.kg.toFixed(2) + " kg" })]),
          el("span", {}, [el("span", { text: "박스 " }), el("b", { text: c.box ? c.box[0] : "-" })]),
          el("span", {}, [el("span", { text: "택배 " }), el("b", { text: c.box ? c.box[4] : "-" })])
        ]),
        // 86장(회원님 12-17 「받는 사람은 같은데 여러 송장으로 가는 경우 · 복붙 기능 · 상품이 바뀌는 경우도」): 같은 내용을 택배 n개로 담는다.
        //   담은 뒤 목록의 「복사」로 한 건씩 더 만들고, 「고치기」로 그 건의 상품만 바꿀 수 있다. 건마다 주문번호가 따로라 송장도 따로 붙는다.
        el("div", { class: "row" }, [
          el("label", { class: "inline", for: "phone-n" }, [el("span", { text: "같은 내용 택배 " })]),
          (function () { var n = el("input", { id: "phone-n", type: "number", min: "1", max: "50", step: "1", inputmode: "numeric", value: String(cur.n || 1), style: "width:5em", "aria-label": "같은 내용으로 보낼 택배 수", oninput: function () { cur.n = Math.max(1, Math.min(50, parseInt(n.value, 10) || 1)); } }); return n; })(),
          el("span", { class: "hint", text: "개" })]),
        el("div", { class: "row" }, [el("button", { type: "button", id: "phone-add", class: "primary", text: "담기", onclick: function () {
          var c2 = calc(cur);
          if (!cur.name || !cur.phone || !cur.addr || (cur.etc ? !cur.etc.text || !c2.box : !cur.lines.length) || c2.unknown.length || cur.left.length) { render(); return; }
          var n = Math.max(1, Math.min(50, cur.n || 1));
          for (var i = 0; i < n; i++) { seq++; singles.push({ channel: "phone", orderNo: stamp() + "-" + seq, name: cur.name, zip: cur.zip, addr: cur.addr, phone: cur.phone, memo: cur.memo, lines: cur.lines.map(function (l) { return { src: l.src, label: l.label, qty: l.qty }; }), etc: cur.etc ? { text: cur.etc.text.trim(), box: cur.etc.box } : null, left: [] }); }
          logParse(snap(cur)); curParsed = null; curParsedRaw = "";
          cur = parse(""); curRaw = ""; curRep = null; modal = null; sel = "phone"; notes = []; say("건별주문 " + n + "건을 담았습니다." + (n > 1 ? " 받는 분은 같고 택배는 " + n + "개로 따로 나갑니다. 상품이 다른 건은 목록의 「고치기」로 바꿔 주세요." : "")); render();
        } }), close(),
          API && API.repSave && rep.has ? el("button", { type: "button", class: "quiet", id: "rep-from-cur", text: curRep ? "반복 고객 정보 고치기" : "반복 고객으로 저장", title: "지금 칸의 받는 분 · 주소 · 품목을 반복주문 고객으로 남깁니다", onclick: function () {
            var b = { id: curRep, name: cur.name, phone: cur.phone, zip: cur.zip, addr: cur.addr, memo: cur.memo, lines: cur.lines.filter(function (l) { return l.label; }).map(function (l) { return { label: l.label, qty: l.qty }; }) };
            modal = repForm(b, modal); render(); } }) : null,
          isOwner && API && API.teachList ? el("button", { type: "button", class: "quiet", id: "teach-open", text: "학습 일지", title: "글 읽기 학습 일지 · 가르치기(관리자)", onclick: function () { modal = { kind: "teach", back: modal, text: "" }; plogLoad(); teachLoad(); render(); } }) : null,
          isOwner && API && API.parseLogs ? el("button", { type: "button", class: "quiet", id: "plog-open", text: "고친 기록", title: "글 읽기 결과를 고친 기록(관리자)", onclick: function () { modal = { kind: "plog", back: modal }; plogLoad(); render(); } }) : null])];
      wide = true;
    }
    else if (m.kind === "stale") {
      var nO = allOrders().length, nT = trackings.length;
      kids = [el("h2", { id: "modal-title", text: "전에 올린 것이 남아 있습니다" }),
        el("p", { id: "stale-text", text: contentDay + " 에 담은 " + [nO ? "주문 " + nO + "건" : "", nT ? "송장 " + nT + "개" : "", idusForms.length ? "아이디어스 발송 양식" : ""].filter(Boolean).join(" · ") + "이(가) 아직 이 화면에 담겨 있습니다. 오늘 것만 취합하려면 비우고 새로 담아 주세요." }),
        el("p", { class: "hint", text: "서버에 저장한 주문은 비워도 그대로 남습니다. 비우는 것은 이 화면에 올려 둔 파일 · 담은 건별주문뿐입니다." }),
        el("div", { class: "row" }, [
          el("button", { type: "button", id: "stale-clear", class: "primary", text: "비우고 새로 담기", onclick: function () { var go2 = m.go; clearAll(); modal = null; shipDate = today(0); shipAuto = true; say("전에 담은 것을 비웠습니다. 발송일은 오늘(" + shipDate + ")입니다." + (m.act ? " 오늘 주문 파일을 올려 주세요." : "")); if (!m.act) go2(); render(); } }),
          el("button", { type: "button", id: "stale-keep", text: m.act ? "이대로 이어 하기(발송일 " + shipDate + ")" : "함께 담기", onclick: function () { var go2 = m.go; contentDay = today(0); modal = null; go2(); render(); } })])];
    }
    else if (m.kind === "plog") {
      var rs = m.rows || [], cnt = {}, clean = 0;
      rs.forEach(function (r) { (r.changed || []).forEach(function (k) { cnt[k] = (cnt[k] || 0) + 1; }); if (!(r.changed || []).length) clean++; });
      var back = function () { modal = m.back; render(); };
      kids = [el("h2", { id: "modal-title", text: "글 읽기 고친 기록 (관리자)" }),
        el("p", { class: "hint", text: "건별주문을 「글 읽기」로 채운 뒤 담을 때, 읽어 낸 것과 담은 것을 견준 기록입니다. 칸마다 몇 번 고쳤는지 보입니다. 90일이 지난 기록은 스스로 지워집니다." }),
        m.busy ? el("p", { class: "hint", role: "status", text: "불러오는 중입니다." }) : m.err ? el("p", { class: "warn", text: "불러오지 못했습니다: " + m.err }) :
          el("div", { class: "tablewrap" }, [el("table", { class: "holds", id: "plog-table" }, [
            el("thead", {}, [el("tr", {}, [el("th", { text: "칸" }), el("th", { text: "고친 수" })])]),
            el("tbody", {}, [el("tr", {}, [el("td", { text: "기록 (최근)" }), el("td", { id: "plog-total", text: rs.length + "건" })]),
              el("tr", {}, [el("td", { text: "고치지 않고 담음" }), el("td", { text: clean + "건" })])].concat(PLOG_FIELDS.map(function (f) {
                return el("tr", {}, [el("td", { text: f[1] }), el("td", { class: cnt[f[0]] ? "bad" : "", text: (cnt[f[0]] || 0) + "건" })]); })))])]),
        el("p", { class: "hint", text: "「내려받기」로 받은 파일을 Claude 에게 주면, 고친 곳을 보고 글 읽기 규칙을 고칩니다. 파일에는 고객 정보가 들어 있습니다." }),
        m.sure ? el("p", { class: "warn", text: "기록 " + rs.length + "건을 모두 지웁니다. 한 번 더 누르면 지워집니다." }) : null,
        el("div", { class: "row" }, [
          el("button", { type: "button", id: "plog-down", disabled: m.busy || !rs.length, text: "내려받기", onclick: function () {
            var url = URL.createObjectURL(new Blob([JSON.stringify(rs, null, 1)], { type: "application/json" })), a = el("a", { href: url, download: "글읽기-고친기록-" + today(0) + ".json" });
            document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 10000); } }),
          el("button", { type: "button", id: "plog-clear", class: m.sure ? "danger" : "", disabled: m.busy || !rs.length, text: m.sure ? "정말 모두 지우기" : "모두 지우기", onclick: function () {
            if (!m.sure) { m.sure = true; render(); return; }
            m.busy = true; m.sure = false; render();
            API.parseLogClear().then(function () { plogLoad(); }, function (e) { m.busy = false; m.err = fail(e); render(); }); } }),
          el("button", { type: "button", id: "plog-back", class: "primary", text: "돌아가기", onclick: back })])];
    }
    else if (m.kind === "custedit") {
      var key = m.key, cp = cu.prof[key.name + "|" + key.phone];
      kids = [el("h2", { id: "modal-title", text: "고객 속성 · " + key.name + (key.phone ? " · ···" + key.phone.slice(-4) : "") }),
        el("p", { class: "hint", text: "이 고객(이름 + 전화)의 모든 줄에 들어갑니다." })].concat(CUST_PROF.map(function (x) {
          var inp = el(x[0] === "cust_note" ? "textarea" : "input", { id: "cust-f-" + x[0], maxlength: String(x[2]), rows: x[0] === "cust_note" ? "3" : null, type: x[0] === "cust_note" ? null : "text" });
          inp.value = m.f[x[0]]; inp.addEventListener("input", function () { m.f[x[0]] = inp.value; });
          return UI.field(x[1], inp, "");
        })).concat([
        m.msg ? el("p", { id: "cust-msg", class: "warn", role: "status", text: m.msg }) : null,
        el("div", { class: "row" }, [el("button", { type: "button", id: "cust-save", class: "primary", disabled: m.busy, text: "저장", onclick: function () {
          var rec = {}; CUST_PROF.forEach(function (x) { rec[x[0]] = norm(m.f[x[0]]).slice(0, x[2]); });
          m.busy = true; m.msg = ""; render();
          API.custSave(cp ? cp.id : null, key, rec).then(function (rows) {
            m.busy = false; var s = rows && rows[0];
            if (!s) { m.msg = "저장되지 않았습니다(이 계정으로는 할 수 없습니다)."; render(); return; }
            cu.prof[norm(s.name) + "|" + s.phone_key] = s; modal = null; render(); UI.toast(key.name + " 님 속성을 저장했습니다.");
          }, function (e) { m.busy = false; m.msg = "저장하지 못했습니다: " + fail(e); render(); }); } }), close("돌아가기")])]);
    }
    else if (m.kind === "rep") {
      var controls = el("div", { class: "row", id: "rep-controls" }, [repSearch(m), el("button", { type: "button", id: "rep-import", disabled: rep.busy || !rep.rows || !!rep.err, text: "명단 일괄 넣기", onclick: function () { modal = { kind: "repimport", back: m, raw: "", cols: { name: 0, phone: 3, addr: 2, items: 4, memo: -1 } }; render(); } }), el("button", { type: "button", id: "rep-new", class: "primary", text: "새 고객", onclick: function () { modal = repForm(null, m); render(); } })]);
      if (!rep.has) controls.style.display = "none";
      kids = [el("h2", { id: "modal-title", text: "반복주문 고객" }),
        el("p", { class: "hint", text: "고객을 누르면 건별주문 입력 창이 그 분의 받는 분 · 전화 · 주소 · 메모 · 늘 사는 품목으로 채워지고, 지난 주문 목록이 함께 뜹니다." }),
        controls, repResults(m), el("div", { class: "row" }, [close()])];
      wide = true;
    }
    else if (m.kind === "repimport") {
      var backImport = function () { modal = m.back; repLoad(); render(); };
      function colKey(c) { return norm(c.name).toLowerCase() + "|" + (digits(c.phone) || norm(c.addr)); }
      function previewImport() {
        var mapped = Object.keys(m.cols).map(function (k) { return Number(m.cols[k]); }).filter(function (v) { return v >= 0; });
        if (m.cols.name < 0 || m.cols.addr < 0 || mapped.some(function (v, i) { return mapped.indexOf(v) !== i; })) { m.msg = "이름과 주소 열을 고르고 같은 열을 두 번 쓰지 마세요."; render(); return; }
        var rows = parseTSV(m.raw).filter(function (r) { return r.some(function (v) { return norm(v); }); });
        if (!rows.length || rows.length > 300) { m.msg = "한 번에 1~300줄을 붙여 주세요."; render(); return; }
        var seen = {}, out = [];
        (rep.rows || []).forEach(function (c) { seen[colKey(c)] = true; });
        rows.forEach(function (r, i) {
          function val(k) { var j = Number(m.cols[k]); return j < 0 ? "" : norm(r[j]); }
          var c = { name: val("name"), phone: val("phone"), addr: val("addr"), zip: "", memo: val("memo"), lines: [] };
          var itemCol = Number(m.cols.items), itemText = itemCol < 0 ? "" : String(r[itemCol] || "").trim();
          var p = repLinesParse(itemText), why = "";
          if (!c.name || !c.addr) why = "이름과 주소가 필요합니다.";
          else if (c.name.length > 40 || c.phone.length > 20 || c.addr.length > 200 || c.memo.length > 200) why = "입력 칸의 글자 수를 넘었습니다.";
          else if (p.errs.length) why = "품목을 확인해 주세요. " + p.errs.join(" / ");
          else if (seen[colKey(c)]) why = "이미 있는 고객 또는 중복 줄입니다.";
          else { c.lines = p.lines; seen[colKey(c)] = true; }
          out.push({ line: i + 1, rec: c, why: why, status: why ? "제외" : "대기" });
        });
        m.rows = out; m.msg = ""; render();
      }
      function saveImport() {
        if (m.busy) return;
        m.busy = true; m.msg = ""; render();
        var chain = Promise.resolve();
        m.rows.forEach(function (r) {
          if (r.status !== "대기") return;
          chain = chain.then(function () { return API.repSave(null, r.rec).then(function (xs) {
            r.status = xs && xs[0] ? "저장됨" : "저장 확인 필요";
          }, function () { r.status = "저장 확인 필요"; }); });
        });
        chain.then(function () { m.busy = false; m.msg = "저장 " + m.rows.filter(function (r) { return r.status === "저장됨"; }).length + "건 · 저장 확인 필요 " + m.rows.filter(function (r) { return r.status === "저장 확인 필요"; }).length + "건"; repLoad(null, true); render(); });
      }
      if (!m.rows) {
        var area = el("textarea", { id: "rep-import-text", rows: "7", placeholder: "머리글을 빼고 시트의 고객 줄을 복사해 붙여 주세요." });
        area.value = m.raw || ""; area.addEventListener("input", function () { m.raw = area.value; });
        function mapping(k, label) {
          var s = el("select", { id: "rep-import-" + k });
          s.appendChild(el("option", { value: "-1", text: "사용 안 함" }));
          for (var i = 0; i < 12; i++) s.appendChild(el("option", { value: String(i), text: String.fromCharCode(65 + i) + "열" }));
          s.value = String(m.cols[k]); s.addEventListener("change", function () { m.cols[k] = Number(s.value); });
          return UI.field(label, s, "");
        }
        kids = [el("h2", { id: "modal-title", text: "반복 고객 일괄 넣기" }),
          el("p", { class: "hint", text: "시트에서 머리글을 빼고 고객 줄을 복사하세요. 탭마다 열 위치를 맞춘 뒤 미리보기를 눌러 주세요." }),
          UI.field("붙여넣기", area, ""), mapping("name", "받는 분"), mapping("phone", "전화"), mapping("addr", "주소"), mapping("items", "늘 사는 품목"), mapping("memo", "배송 메모"),
          m.msg ? el("p", { class: "warn", text: m.msg }) : null,
          el("div", { class: "row" }, [el("button", { type: "button", class: "primary", text: "미리보기", onclick: previewImport }), el("button", { type: "button", text: "돌아가기", onclick: backImport })])];
      } else {
        var body = el("tbody");
        m.rows.forEach(function (r) { body.appendChild(el("tr", {}, [r.line, r.rec.name, r.rec.phone, r.rec.addr, repLinesText(r.rec.lines), r.why || r.status].map(function (v) { return el("td", { text: String(v) }); }))); });
        var table = el("table", {}, [el("thead", {}, [el("tr", {}, ["줄", "받는 분", "전화", "주소", "품목", "상태"].map(function (v) { return el("th", { text: v }); }))]), body]);
        var ready = m.rows.filter(function (r) { return r.status === "대기"; }).length;
        kids = [el("h2", { id: "modal-title", text: "반복 고객 넣기 확인" }),
          el("p", { class: "hint", text: "저장 가능한 " + ready + "건만 넣습니다. 중복과 입력 오류 줄은 건너뜁니다. 저장 전 이름과 열 선택을 확인해 주세요." }),
          el("div", { class: "tablewrap" }, [table]), m.msg ? el("p", { role: "status", text: m.msg }) : null,
          el("div", { class: "row" }, [el("button", { type: "button", class: "primary", disabled: m.busy || !ready, text: "확인한 고객 저장", onclick: saveImport }),
            el("button", { type: "button", disabled: m.busy || m.rows.some(function (r) { return r.status === "저장됨" || r.status === "저장 확인 필요"; }), text: "입력으로 돌아가기", onclick: function () { m.rows = null; m.msg = ""; render(); } }),
            el("button", { type: "button", disabled: m.busy, text: "닫기", onclick: backImport })])];
      }
      wide = true;
    }
    else if (m.kind === "repedit") {
      var rf = m.f, rin = function (k, label, need, ph) {
        var x = el("input", { type: "text", id: "rep-f-" + k, value: rf[k], placeholder: ph || "" }); x.addEventListener("input", function () { rf[k] = x.value; });
        return UI.field(label, x, need && m.tried && !norm(rf[k]) ? "miss" : "");
      };
      var rla = el("textarea", { id: "rep-f-lines", rows: "4", "aria-label": "늘 사는 품목", placeholder: "한 줄에 「제품 이름 수량」 · 예: 딸기 2" }); rla.value = rf.lines;
      rla.addEventListener("input", function () { rf.lines = rla.value; });
      var repBack = function () { modal = m.back; if (modal && modal.kind === "rep") repLoad(); render(); };
      kids = [el("h2", { id: "modal-title", text: m.id ? "반복주문 고객 고치기" : "반복주문 고객 넣기" }),
        rin("name", "받는 분", true), rin("phone", "전화", false, "010-0000-0000"), rin("zip", "우편번호", false), rin("addr", "주소", true), rin("memo", "배송 메모", false),
        UI.field("늘 사는 품목 (한 줄에 「제품 이름 수량」)", rla, ""),
        m.msg ? el("p", { id: "rep-msg", class: m.bad ? "warn" : "hint", role: "status", text: m.msg }) : null,
        m.sure ? el("p", { class: "warn", text: rf.name + " 님을 반복주문 고객에서 지웁니다. 저장한 주문은 그대로 남습니다. 한 번 더 누르면 지워집니다." }) : null,
        el("div", { class: "row" }, [
          el("button", { type: "button", id: "rep-save", class: "primary", disabled: m.busy, text: "저장", onclick: function () {
            m.tried = true; var pl = repLinesParse(rf.lines);
            if (!norm(rf.name) || !norm(rf.addr)) { m.msg = "받는 분과 주소를 적어 주세요."; m.bad = true; render(); return; }
            if (pl.errs.length) { m.msg = "품목: " + pl.errs.join(" / "); m.bad = true; render(); return; }
            var rec = { name: norm(rf.name).slice(0, 40), phone: norm(rf.phone).slice(0, 20), zip: norm(rf.zip).slice(0, 10), addr: norm(rf.addr).slice(0, 200), memo: norm(rf.memo).slice(0, 200), lines: pl.lines };
            m.busy = true; m.msg = ""; render();
            API.repSave(m.id, rec).then(function (rows) {
              m.busy = false; var saved = rows && rows[0];
              if (!saved) { m.msg = "저장되지 않았습니다(이 계정으로는 할 수 없습니다)."; m.bad = true; render(); return; }
              if (m.back && m.back.kind === "phone") { curRep = saved.id; modal = m.back; pastNote = saved.name + " 님을 반복주문 고객으로 저장했습니다."; pastBad = false; }
              else { modal = m.back; repLoad(); }
              render();
            }, function (e) { m.busy = false; m.msg = "저장하지 못했습니다: " + fail(e); m.bad = true; render(); }); } }),
          m.id && isOwner ? el("button", { type: "button", id: "rep-del", class: m.sure ? "danger" : "", disabled: m.busy, text: m.sure ? "정말 지우기" : "지우기", onclick: function () {
            if (!m.sure) { m.sure = true; render(); return; }
            m.busy = true; m.sure = false; render();
            API.repDel(m.id).then(function () { if (curRep === m.id) curRep = null; m.busy = false; modal = m.back && m.back.kind === "rep" ? m.back : { kind: "rep", q: "" }; repLoad(); },
              function (e) { m.busy = false; m.msg = "지우지 못했습니다: " + fail(e); m.bad = true; render(); }); } }) : null,
          el("button", { type: "button", id: "rep-back", disabled: m.busy, text: "돌아가기", onclick: repBack })])];
    }
    else if (m.kind === "teach") {
      // 102장: 학습 일지(관리자) — 고친 기록 요약 · 가르치기 칸 · 지금 쓰는 가르침(기록에 몇 번 나왔는지)
      var lr = m.rows || [], fc = {}, ok0 = 0;
      lr.forEach(function (r) { (r.changed || []).forEach(function (k) { fc[k] = (fc[k] || 0) + 1; }); if (!(r.changed || []).length) ok0++; });
      var top = PLOG_FIELDS.filter(function (f) { return fc[f[0]]; }).sort(function (a, b) { return fc[b[0]] - fc[a[0]]; }).slice(0, 3).map(function (f) { return f[1] + " " + fc[f[0]] + "건"; });
      var seen = function (w) { return lr.filter(function (r) { return String(r.raw || "").indexOf(w) >= 0; }).length; };
      var KIND = { alias: "부르는 이름", ignore: "무시할 말", memo: "메모로 볼 말" };
      var rulesNow = teach.rules.filter(function (r) { return r.kind !== "note"; }).map(function (r) { return { k: r.kind, id: r.id, text: r.body, w: r.body }; })
        .concat(teach.aliases.slice().reverse().map(function (a) { return { k: "alias", id: a.id, text: a.src + " → " + (a.label || "(없는 제품)"), w: a.src }; }));   // 무시 · 메모 말이 위, 부르는 이름은 새것부터
      var notesNow = teach.rules.filter(function (r) { return r.kind === "note"; });
      var delBtn = function (x) {
        var key = x.k + "-" + x.id, sure = m.sure === key;
        return el("button", { type: "button", class: sure ? "danger" : "quiet", id: "teach-del-" + key, disabled: m.busy, text: sure ? "정말 지우기" : "지우기", onclick: function () {
          if (!sure) { m.sure = key; render(); return; }
          m.sure = ""; m.busy = true; render();
          (x.k === "alias" ? API.aliasDel(x.id).then(function () { if (DATA.names[x.w] && !itemByLabel[x.w]) { delete DATA.names[x.w]; index(); } }) : API.teachDel(x.id)).then(function () {
            m.msg = "가르침 하나를 지웠습니다."; m.bad = false; teachLoad(function () { m.busy = false; render(); });
          }, function (e) { m.busy = false; m.msg = "지우지 못했습니다: " + fail(e); m.bad = true; render(); }); } });
      };
      var tt = el("textarea", { id: "teach-text", rows: "5", "aria-label": "가르칠 글", placeholder: "딸잼 = 딸기잼\n무시: 감사합니다\n메모: 경비실\n그 밖의 줄은 메모로 남깁니다" }); tt.value = m.text || "";
      tt.addEventListener("input", function () { m.text = tt.value; });
      kids = [el("h2", { id: "modal-title", text: "글 읽기 학습 일지 (관리자)" }),
        el("p", { id: "teach-sum", class: "hint", text: m.busy && !m.rows ? "기록을 불러오는 중입니다." : m.err ? "고친 기록을 불러오지 못했습니다: " + m.err :
          "글 읽기 기록 " + lr.length + "건 · 고치지 않고 담음 " + ok0 + "건" + (top.length ? " · 많이 고친 칸: " + top.join(", ") : "") + " · 가르침 " + rulesNow.length + "개 · 메모 " + notesNow.length + "줄" }),
        el("h3", { text: "가르치기" }),
        el("p", { class: "hint", text: "한 줄에 하나씩 적어 주세요. 「딸잼 = 딸기잼」은 부르는 이름, 「무시: 말」은 지우고 읽을 말, 「메모: 말」은 배송 메모로 볼 말입니다. 이 셋은 저장하는 즉시 모든 기기의 글 읽기에 쓰입니다. 그 밖의 줄은 메모로 남고, Claude 가 읽고 글 읽기 규칙을 고칩니다." }),
        el("p", { class: "hint", text: "받는 분 이름 · 전화 · 주소는 적지 마세요." }),
        tt,
        !teach.has ? el("p", { class: "warn", id: "teach-no28", text: "서버에 가르치기 표가 아직 없습니다. 지금은 부르는 이름만 가르칠 수 있습니다." }) : null,
        m.msg ? el("p", { id: "teach-msg", class: m.bad ? "warn" : "hint", role: "status", text: m.msg }) : null,
        el("div", { class: "row" }, [el("button", { type: "button", id: "teach-save", class: "primary", disabled: m.busy, text: "가르치기", onclick: function () { teachSave(m); } })]),
        el("h3", { text: "지금 쓰는 가르침" }),
        rulesNow.length ? el("div", { class: "tablewrap" }, [el("table", { class: "holds", id: "teach-table" }, [
          el("thead", {}, [el("tr", {}, [el("th", { text: "종류" }), el("th", { text: "내용" }), el("th", { text: "기록에 나온 수" }), el("th", { text: "" })])]),
          el("tbody", {}, rulesNow.map(function (x) { return el("tr", { id: "teach-row-" + x.k + "-" + x.id }, [el("td", { text: KIND[x.k] }), el("td", { text: x.text }), el("td", { text: seen(x.w) + "건" }), el("td", {}, [delBtn(x)])]); }))])])
          : el("p", { class: "hint", id: "teach-none", text: "아직 가르친 것이 없습니다." }),
        notesNow.length ? el("h3", { text: "남긴 메모" }) : null,
        notesNow.length ? el("ul", { class: "teach-notes", id: "teach-notes" }, notesNow.map(function (r) {
          return el("li", { id: "teach-row-note-" + r.id }, [el("span", { class: "hint", text: String(r.made_at || "").slice(0, 10) + " " }), el("span", { text: r.body + " " }), delBtn({ k: "note", id: r.id, w: r.body })]); })) : null,
        el("div", { class: "row" }, [
          API.parseLogs ? el("button", { type: "button", id: "teach-plog", text: "고친 기록 자세히", onclick: function () { modal = { kind: "plog", back: m }; plogLoad(); render(); } }) : null,
          el("button", { type: "button", id: "teach-back", text: "돌아가기", onclick: function () { modal = m.back; render(); } })])];
      wide = true;
    }
    else if (m.kind === "preedit") {
      var po = m.o, pc = calc(po), pmiss = [];
      if (!po.name) pmiss.push("받는 분");
      if (!po.addr) pmiss.push("주소");
      if (!po.lines.length) pmiss.push("품목");
      kids = [el("h2", { id: "modal-title", text: "주문 고치기 (저장 전)" }),
        el("p", { class: "hint", text: CH[po.channel] + " · " + PREFIX[po.channel] + "-" + po.orderNo + " · 여기서 고친 내용이 미리보기, 받는 파일, 저장에 들어갑니다. 올린 파일은 바뀌지 않습니다." }),
        el("p", { class: "hint", text: "택배 접수 파일에서는 배송 메모가 주소 뒤에 붙고, 배송메세지1 칸은 「파손주의」로 나갑니다(모든 곳 · 80장)." }),
        field("name", "받는 분", true, true, po), field("phone", "전화", true, true, po), field("zip", "우편번호", false, true, po), field("addr", "주소", true, true, po), field("memo", "배송 메모", false, true, po),
        el("h2", { text: "품목" }), linesEditor(po),
        el("div", { class: "row" }, [el("button", { type: "button", text: "품목 추가", onclick: function () { po.lines.push({ label: DATA.items[0].label, qty: 1 }); render(); } })]),
        pc.unknown.length ? el("p", { class: "warn", text: "제품을 고르지 않았거나 무게를 모르는 품목이 있습니다: " + pc.unknown.join(", ") }) : null,
        pmiss.length ? el("p", { class: "warn", text: "비어 있는 칸: " + pmiss.join(", ") }) : null,
        el("div", { class: "sum" }, [
          el("span", {}, [el("span", { text: "총무게 " }), el("b", { text: pc.kg.toFixed(2) + " kg" })]),
          el("span", {}, [el("span", { text: "박스 " }), el("b", { text: pc.box ? pc.box[0] : "-" })])
        ]),
        el("div", { class: "row" }, [
          el("button", { type: "button", id: "pre-apply", class: "primary", text: "고친 내용 반영", onclick: function () {
            if (!po.name || !po.addr || !po.lines.length) { render(); return; }
            var v = { name: po.name, phone: po.phone, zip: po.zip, addr: po.addr, memo: po.memo, lines: po.lines.map(function (l) { return { src: l.src, label: l.label, qty: l.qty }; }) };
            if (m.single) Object.assign(m.single, v); else edits[m.key] = v;
            modal = null; notes = []; say("주문 1건을 고쳤습니다. 미리보기와 받는 파일, 저장에 고친 내용이 들어갑니다."); render();
          } }),
          !m.single && edits[m.key] ? el("button", { type: "button", id: "pre-undo", text: "올린 파일 내용으로 되돌리기", onclick: function () { delete edits[m.key]; modal = null; notes = []; say("주문 1건을 올린 파일 내용으로 되돌렸습니다."); render(); } }) : null,
          close("그만두기")])];
      wide = true;
    }
    else if (m.kind === "dupsave") {
      var LABEL = { "new": "지금 것으로 바꾸기", both: "둘 다 저장", keep: "저장된 것 그대로 두기" };
      function setAll(v) { return function () { m.diff.forEach(function (x) { x.pick = v; }); render(); }; }
      kids = [el("h2", { id: "modal-title", text: "이미 저장된 주문과 내용이 다릅니다" }),
        el("p", { id: "dup-sum", text: "보낸 " + m.total + "건 가운데 새 주문 " + m.fresh.length + "건, 저장된 것과 내용이 같은 주문 " + m.same + "건, 주문번호는 같은데 내용이 다른 주문 " + m.diff.length + "건입니다. 다른 주문을 어떻게 할지 골라 주세요." }),
        el("p", { class: "hint", text: "「지금 것으로 바꾸기」는 저장된 주문을 지금 내용으로 고칩니다. 「둘 다 저장」은 저장된 것은 두고 지금 것을 새 번호(-2)로 하나 더 저장합니다. 「그대로 두기」는 그 주문만 건너뜁니다." }),
        el("div", { class: "row" }, [el("span", { class: "hint", text: "한꺼번에:" }),
          el("button", { type: "button", id: "dup-all-new", text: "모두 지금 것으로", onclick: setAll("new") }),
          el("button", { type: "button", id: "dup-all-both", text: "모두 둘 다 저장", onclick: setAll("both") }),
          el("button", { type: "button", id: "dup-all-keep", text: "모두 그대로 두기", onclick: setAll("keep") })])];
      m.diff.forEach(function (x, i) {
        var pk = el("select", { id: "dup-pick-" + i, "aria-label": PREFIX[x.o.channel] + "-" + x.o.orderNo + " 처리" });
        Object.keys(LABEL).forEach(function (v) { var op = el("option", { value: v, text: LABEL[v] }); if (x.pick === v) op.selected = true; pk.appendChild(op); });
        pk.addEventListener("change", function () { x.pick = pk.value; });
        var ct = el("table", { class: "holds cmp" }, [el("thead", {}, [el("tr", {}, ["다른 칸", "저장된 것" + (x.s.ship_date ? " (발송일 " + x.s.ship_date + ")" : ""), "지금 것"].map(function (h) { return el("th", { text: h }); }))])]), cb = el("tbody");
        x.d.forEach(function (r) { cb.appendChild(el("tr", {}, [el("td", { text: r[0] }), el("td", { class: "wide", text: r[1] || "(비어 있음)" }), el("td", { class: "wide bad", text: r[2] || "(비어 있음)" })])); });
        ct.appendChild(cb);
        kids.push(el("div", { class: "inner dupcard" }, [
          el("div", { class: "row", style: "justify-content:space-between" }, [el("b", { text: CH[x.o.channel] + " · " + PREFIX[x.o.channel] + "-" + x.o.orderNo + " · " + x.o.name }), pk]),
          x.s.tracking_no ? el("p", { class: "warn", text: "저장된 주문에는 이미 송장번호가 붙어 있습니다. 바꾸어도 택배사에 접수된 내용은 그대로입니다." }) : null,
          el("div", { class: "tablewrap" }, [ct])]));
      });
      kids.push(el("div", { class: "row" }, [
        el("button", { type: "button", id: "dup-go", class: "primary", text: "고른 대로 저장", onclick: function () { commitSave(m.total, m.fresh, m.diff, m.same, m.holdN); } }),
        el("button", { type: "button", id: "dup-cancel", text: "취소 (아무것도 저장하지 않음)", onclick: function () { modal = null; notes = []; say("저장하지 않았습니다."); render(); } })]));
      wide = true;
    }
    else if (m.kind === "edit") {
      var o = m.o, ec = calc(o), miss = [];
      if (!o.name) miss.push("받는 분");
      if (!o.addr) miss.push("주소");
      if (!o.lines.length) miss.push("품목");
      function done(text) { modal = null; found = null; day = null; near = null; rec = null; findNote = text; findBad = false; if (tab() !== "find") { findNote = ""; notes = []; say(text); } render(); }
      function oops(e) { m.busy = false; m.note = fail(e); render(); }
      kids = [el("h2", { id: "modal-title", text: "저장된 주문 고치기" }),
        el("p", { class: "hint", text: CH[o.channel] + " · " + PREFIX[o.channel] + "-" + o.orderNo + " · 금액·등급·사은품·송장번호는 바뀌지 않습니다." }),
        o.tracking_no ? el("p", { class: "warn", text: "이미 송장번호가 붙은 주문입니다. 여기서 고쳐도 택배사에 접수된 내용은 바뀌지 않습니다." })
          : el("p", { class: "hint", text: "택배사에 접수 파일을 이미 올렸다면, 고친 뒤 「CJ 엑셀 받기」로 다시 받아 택배사 쪽도 바로잡아 주세요." }),
        field("name", "받는 분", true, true, o), field("phone", "전화", false, true, o), field("zip", "우편번호", false, true, o), field("addr", "주소", true, true, o), field("memo", "배송 메모", false, true, o),
        el("h2", { text: "품목" }), linesEditor(o),
        el("div", { class: "row" }, [el("button", { type: "button", text: "품목 추가", onclick: function () { o.lines.push({ label: DATA.items[0].label, qty: 1 }); render(); } })]),
        ec.unknown.length ? el("p", { class: "warn", text: "제품을 고르지 않았거나 무게를 모르는 품목이 있습니다: " + ec.unknown.join(", ") }) : null,
        miss.length ? el("p", { class: "warn", text: "비어 있는 칸: " + miss.join(", ") }) : null,
        el("div", { class: "sum" }, [
          el("span", {}, [el("span", { text: "총무게 " }), el("b", { text: ec.kg.toFixed(2) + " kg" })]),
          el("span", {}, [el("span", { text: "박스 " }), el("b", { text: ec.box ? ec.box[0] : "-" })])
        ]),
        m.note ? el("p", { class: "warn", role: "status", text: m.note }) : null,
        el("div", { class: "row" }, [
          el("button", { type: "button", id: "edit-save", class: "primary", disabled: !!m.busy, text: "고친 내용 저장", onclick: function () {
            ec = calc(o);
            if (!o.name || !o.addr || !o.lines.length || !ec.box) { render(); return; }
            m.busy = true; m.note = ""; render();
            API.edit(o.channel, o.orderNo, { name: o.name, phone: o.phone || "", zip: o.zip || "", address: o.addr, memo: o.memo || "", kg: ec.kg, box: ec.box[0], carrier: ec.box[4] === "CJ" ? "cj" : "post", label: itemText(o, ec),
              lines: o.lines.map(function (l) { return { src: l.src || l.label, label: l.label, qty: l.qty }; }) }, o.seen).then(function () { done("주문 1건을 고쳤습니다."); }, oops);
          } }),
          UI.confirmButton("이 주문 지우기", "정말 지우기", function () {
            m.busy = true; m.note = ""; render();
            API.remove(o.channel, o.orderNo).then(function () { done("주문 1건을 지웠습니다."); }, oops);
          }, { id: "edit-del", cls: "", disabled: !!m.busy }),
          close()])];
      wide = true;
    }
    return el("div", { class: "modal-back", onclick: function (e) { if (e.target === e.currentTarget && (m.kind === "info" || m.kind === "dupdl" || m.kind === "confirm")) closeModal(); } }, [
      el("div", { class: "modal" + (wide === "xwide" ? " xwide" : wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-labelledby": "modal-title" }, kids)]);
  }

  function render() {
    if (!hasContent()) contentDay = ""; else if (!contentDay) contentDay = today(0);
    if (shipAuto && shipDate !== today(0)) { shipDate = today(0); day = null; near = null; srcDay = null; }   // 91장: 발송일을 손으로 고르지 않았으면 날이 바뀔 때 오늘로
    var keepFocus = document.activeElement && document.activeElement.id, t = tab();
    app.textContent = "";
    pick = el("input", { type: "file", id: "file", multiple: true, hidden: true, accept: ".xlsx,.xls,.csv,.txt", "aria-label": "올릴 파일" });
    pick.addEventListener("change", function () { pickFiles(pick.files, pickExpect); });
    var body = t === "post" ? postView() : t === "find" ? findView() : t === "prep" ? prepView() : t === "grade" ? gradeLook() : t === "items" ? itemsView() : t === "cust" ? custView() : preView();
    app.appendChild(el("div", { class: "tabwrap" }, [
      UI.tabs("orders", "택배 취합 화면", [["pre", "전처리"], ["post", "후처리"], API ? ["prep", "발송 준비표"] : null, API ? ["find", "저장된 주문"] : null, API ? ["grade", "아이디어스 고객등급", "tab-grade"] : null, API && API.custOrders ? ["cust", "고객 리스트", "tab-cust"] : null, hasItems() ? ["items", "제품 리스트", "tab-items"] : null], t),
      el("section", { class: "panel tabbody", ondragover: function (e) { if (t === "pre" || t === "post") e.preventDefault(); }, ondrop: function (e) { if (t !== "pre" && t !== "post") return; e.preventDefault(); if (e.dataTransfer) pickFiles(e.dataTransfer.files, t === "post" ? "post" : "all"); } }, [body, pick])
    ]));
    if (modal) app.appendChild(modalView());
    var f = keepFocus && document.getElementById(keepFocus);
    if (f && (!modal || f.closest(".modal"))) f.focus();
    else if (modal) { f = app.querySelector(".modal input:not([disabled]), .modal textarea, .modal button.primary"); if (f) f.focus(); }
  }
  window.addEventListener("hashchange", function () {
    if (window.HanetteRoute.page() !== "orders") return;   // 다른 화면에 가 있는 동안에는 그대로 둔다(올린 파일 · 알림이 남는다)
    notes = []; rec = null; render();
    if (tab() === "prep" && prepCtl && (prepWant || !prepFresh)) prepCtl.open(prepWant);   // 탭에 들어올 때마다 서버에서 새로 읽는다
    prepWant = null; prepFresh = false;
  });
  // 시험 고리: 시험 틀에서만 건다(파일 머리의 TEST). 실제 사이트에는 이 값이 없어 아무것도 바깥에 내놓지 않는다.
  if (TEST) { window.__parse = parse; window.__calc = calc; window.__state = function () { return allOrders().map(function (o) { return { ch: o.channel, no: o.orderNo, name: o.name, lines: o.lines, p: problems(o), c: calc(o) }; }); }; }
  render();
  // 적던 것: 올린 파일 · 붙여 넣은 글 · 건별주문 · 송장 파일 · 열린 창 · 저장하는 중
  function dirty() { return busy || fileBusy || !!modal || tables.length > 0 || singles.length > 0 || trackings.length > 0 || idusForms.length > 0 || !!curRaw.trim() || bulkHas() || Object.keys(edits).length > 0 || !!(prodInst && prodInst.busy && prodInst.busy()); }
  // refresh(새 제품 자료): 적던 것이 없을 때만 셸 쪽(orders-api.js)이 부른다. 같은 DATA 를 채워 넣고 찾기 표를 다시 짓는다.
  teachLoad();
  return { busy: dirty, refresh: function (d) { DATA.items = d.items; DATA.names = d.names; DATA.aliases = d.aliases; DATA.boxes = d.boxes; index(); render(); } };
};
})();
