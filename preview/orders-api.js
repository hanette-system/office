// 하네뜨 백오피스 · 주문 취합 화면의 서버 길(제품 자료 읽기 · 주문 저장/읽기 · 발송 준비표 읽기)과 화면 등록
// 계산과 화면은 orders.js · prep.js 에 있다. 여기는 서버와 오가는 길만 둔다.
window.HanetteUI.screen("orders", "orders", function (box, ctx) {
  "use strict";
  var UI = window.HanetteUI, el = UI.el, fail = UI.fail, db = ctx.db;
  // 제품 자료는 로그인한 구성원만 서버에서 받는다(사이트 파일에 두지 않는다).
  // 꼴: items[{label, kg, parts}] · names{부르는 이름 → 판매 단위} · aliases{naver, idus}{상품명 → 판매 단위} · boxes[[박스, 최대무게, 부피, 크기, 택배사]]
  function loadProductData() {
    return Promise.all([
      db.from("items").select("id, label, weight_kg, active").order("id"),   // 95장(회원님 12-20 「판매 안 함은 흐리게 처리하고 원하면 할수 있게」): 판매 안 함도 읽어 흐리게 · 고를 수 있게
      db.from("products").select("id, name"),
      db.from("item_components").select("item_id, product_id, qty"),
      db.from("channel_aliases").select("channel, source_text, item_id"),
      db.from("box_rules").select("box, max_weight_kg, volume, size_label, carrier").order("max_weight_kg")
    ]).then(function (r) {
      UI.okAll(r);
      var pname = {}, label = {}, parts = {};
      r[1].data.forEach(function (p) { pname[p.id] = p.name; });
      r[0].data.forEach(function (i) { label[i.id] = i.label; });
      r[2].data.forEach(function (c) { if (pname[c.product_id]) { (parts[c.item_id] = parts[c.item_id] || {})[pname[c.product_id]] = c.qty; } });
      var data = { items: [], names: {}, aliases: { naver: {}, idus: {}, coupang: {} }, boxes: [] };
      var its = r[0].data.filter(function (i) { return i.active !== false; }).concat(r[0].data.filter(function (i) { return i.active === false; }));   // 판매 중이 앞(기본 고르기 · 부르는 이름이 먼저 잡힘)
      its.forEach(function (i) {
        var w = parseFloat(i.weight_kg); data.items.push({ label: i.label, kg: w > 0 ? w : null, parts: parts[i.id] || null, off: i.active === false });   // 무게 0 = 모름(0024 · 제품에 무게가 없으면) → 「무게 없는 제품」으로 멈춰 세운다
        [i.label, i.label.replace(/ /g, ""), i.label.replace(/-/g, "")].forEach(function (n) { if (n && !data.names[n]) data.names[n] = i.label; });
      });
      r[3].data.forEach(function (a) {
        var to = label[a.item_id]; if (!to) return;
        if (a.channel === "naver" || a.channel === "idus" || a.channel === "coupang") data.aliases[a.channel][a.source_text.split(/\s+/).filter(Boolean).join(" ")] = to;
        else if (!data.names[a.source_text]) data.names[a.source_text] = to;
      });
      r[4].data.forEach(function (b) { data.boxes.push([b.box, parseFloat(b.max_weight_kg), b.volume, b.size_label, b.carrier === "post" ? "우체국" : "CJ"]); });
      return data;
    });
  }
  // 주문을 서버에 남기고 읽는 길. 쓰기는 서버 함수 둘(save_orders · save_tracking)로만 한다: 한 묶음이 통째로 들어가거나 통째로 안 들어간다.
  // 서버에 그 표가 아직 없는가(SQL 적용 전): 102장 가르치기 · 104장 반복주문 고객이 쓴다
  function noTable(r) { var e = r.error; return !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message || "")); }
  function ordersApi() {
    function ok(r) {
      if (r.error) {
        // 서버 함수가 아직 없을 때(관리자가 SQL 을 넣기 전)의 안내
        if (r.error.code === "PGRST202" || /Could not find the function/i.test(r.error.message || "")) throw new Error("서버에 이 기능이 아직 준비되지 않았습니다. 관리자가 준비를 마친 뒤에 쓸 수 있습니다.");
        throw new Error(r.error.message);
      }
      return r.data;
    }
    return {
      save: function (shipDate, rows) { return db.rpc("save_orders", { p_ship_date: shipDate, p_orders: rows }).then(ok); },
      // 화면에서 이어 준 상품 이름을 서버 변환표에 남긴다(쿠팡 · 0019 뒤). 이미 있는 이름이면 넣지 않는다.
      addAlias: function (channel, text, label) {
        return Promise.all([
          db.from("items").select("id").eq("label", label),
          db.from("channel_aliases").select("source_text").eq("channel", channel).eq("source_text", text)
        ]).then(function (r) {
          var rows = ok(r[0]); if (!rows || !rows.length) throw new Error("그 제품이 서버에 없습니다.");
          if ((ok(r[1]) || []).length) return true;
          return db.from("channel_aliases").insert({ channel: channel, source_text: text, item_id: rows[0].id }).then(function (x) { ok(x); return true; });
        });
      },
      // 주문자별 지난 주문 수(0020). 서버에 함수가 없으면 ok 가 「아직 준비되지 않았습니다」로 던진다.
      buyerCounts: function (channel, buyers, skipNos) { return db.rpc("buyer_grade_counts", { p_channel: channel, p_buyers: buyers, p_skip_nos: skipNos }).then(ok); },
      loadCounts: function (channel, asOf, rows) { return db.rpc("buyer_counts_load", { p_channel: channel, p_as_of: asOf, p_rows: rows }).then(ok); },
      // 76장: 아이디어스 고객등급 보기 · 찾기. 옮긴 명단(buyer_counts)에서 이름으로 찾고, 옮긴 뒤 처음 온 주문자는 저장된 주문에서 찾는다.
      // 합계 · 등급은 buyer_grade_counts(옮긴 수 + 기준일 뒤 저장된 주문 수)로 셈한다. 읽기만 한다.
      // 78장: 쪽 넘기기. 쪽마다 100명(명단의 많은 순). 찾을 때 1쪽에는 명단 밖 새 주문자(기준일 뒤 처음 주문)도 더한다.
      gradeFind: function (q, page, size) {
        var pat = "%" + q.replace(/[\\%_]/g, "\\$&") + "%", from = page * size;
        var a = db.from("buyer_counts").select("buyer, n, as_of", { count: "exact" }).eq("channel", "idus");
        if (q) a = a.ilike("buyer", pat);
        a = a.order("n", { ascending: false }).order("buyer").range(from, from + size - 1).then(function (r) { ok(r); return { rows: r.data || [], count: r.count || 0 }; });
        var b = q && !page ? db.from("orders").select("buyer_name").eq("channel", "idus").ilike("buyer_name", pat).limit(300).then(ok).then(function (os) {
          var seen = {}, names = [];
          os.forEach(function (o) { var v = String(o.buyer_name || "").trim(); if (v && !seen[v]) { seen[v] = 1; names.push(v); } });
          if (!names.length) return [];
          return db.from("buyer_counts").select("buyer").eq("channel", "idus").in("buyer", names).then(ok).then(function (have) {
            var h = {}; have.forEach(function (x) { h[x.buyer] = 1; }); return names.filter(function (v) { return !h[v]; });
          });
        }) : Promise.resolve([]);
        return Promise.all([a, b]);
      },
      gradeStats: function () {
        function cnt() { return db.from("buyer_counts").select("buyer", { count: "exact", head: true }).eq("channel", "idus").then(function (r) { ok(r); return r.count || 0; }); }   // ok() 가 오류면 던진다
        return Promise.all([cnt(),
          db.from("buyer_counts").select("as_of").eq("channel", "idus").order("as_of", { ascending: false }).limit(1).then(ok)]);
      },
      saveTracking: function (rows) { return db.rpc("save_tracking", { p_rows: rows }).then(ok); },
      pending: function () {
        return db.from("orders").select("channel, channel_order_no, recipient_name, phone").is("tracking_no", null).order("id").limit(2000).then(ok)
          .then(function (d) { return d.map(function (r) { return { channel: r.channel, order_no: r.channel_order_no, name: r.recipient_name, phone: r.phone || "" }; }); });
      },
      // 88장(회원님 12-17 「단골을 고르면 그 정보를 불러와 쉽게 입력 · 이전 주문 기록 불러오기」): 저장된 주문에서 받는 분 이름이나 전화(숫자 4자리 이상)로 찾는다.
      //   같은 사람(이름 · 전화 · 주소가 같은 것)은 가장 최근 하나만. 읽기만 한다. 고르면 one() 으로 품목 줄까지 읽는다.
      recent: function (q) {
        q = String(q || "").trim(); var d = q.replace(/\D/g, "");
        var r = db.from("orders").select("id, channel, channel_order_no, recipient_name, phone, address");
        r = d.length >= 4 && d.length === q.replace(/[\s-]/g, "").length ? r.like("phone", "%" + d + "%") : r.ilike("recipient_name", "%" + q.replace(/[\\%_]/g, "\\$&") + "%");
        return r.order("id", { ascending: false }).limit(60).then(ok).then(function (rows) {
          var seen = {}, out = [];
          rows.forEach(function (o) { var key = o.recipient_name + "|" + (o.phone || "") + "|" + o.address; if (!seen[key] && out.length < 15) { seen[key] = 1; out.push({ channel: o.channel, orderNo: o.channel_order_no, name: o.recipient_name, phone: o.phone || "", addr: o.address }); } });
          return out;
        });
      },
      // 저장한 주문 하나를 고치려고 읽는다(품목 줄까지)
      one: function (channel, orderNo) {
        return db.from("orders").select("id, channel, channel_order_no, recipient_name, phone, zip, address, message, order_amount, grade, gift, tracking_no, label_text, box, updated_at")
          .eq("channel", channel).eq("channel_order_no", orderNo).limit(1).then(ok).then(function (d) {
            if (!d.length) throw new Error("그 주문을 찾지 못했습니다. 새로 고친 뒤 다시 해 주세요.");
            var o = d[0];
            return Promise.all([db.from("order_lines").select("source_product, item_id, qty").eq("order_id", o.id).order("id").then(ok), db.from("items").select("id, label").then(ok)]).then(function (r) {
              var label = {}; r[1].forEach(function (i) { label[i.id] = i.label; });
              return { channel: o.channel, orderNo: o.channel_order_no, name: o.recipient_name, phone: o.phone || "", zip: o.zip || "", addr: o.address, memo: o.message || "",
                amount: o.order_amount, grade: o.grade || "", gift: o.gift, tracking_no: o.tracking_no, seen: o.updated_at || null, label: o.label_text || "", box: o.box || "",
                lines: r[0].map(function (l) { return { src: l.source_product, label: label[l.item_id] || "", qty: l.qty }; }) };
            });
          });
      },
      // 90장(0023 · 회원님 12-17 「대기중인것 모두 진행하자」) ─────────────
      // 통합 등급: 다른 곳에 저장된 같은 사람(주문자 이름 + 전화 뒤 8자리) 주문 수. pairs = [[이름, 전화], …]
      otherCounts: function (pairs, skipNos) { return db.rpc("buyer_other_counts", { p_rows: pairs, p_skip_nos: skipNos }).then(ok); },
      // 저장한 주문의 원래 파일 줄(머리줄 + 그 주문의 줄). 후처리가 원래 파일 없이 발송 파일을 만들 때 쓴다. 200 주문씩 나눠 보낸다.
      saveSrc: function (rows) {
        var parts = []; for (var i = 0; i < rows.length; i += 200) parts.push(rows.slice(i, i + 200));
        return parts.reduce(function (p, c) { return p.then(function (n) { return db.rpc("save_order_src", { p_rows: c }).then(ok).then(function (m) { return n + (m || 0); }); }); }, Promise.resolve(0));
      },
      // 그 발송일에 저장된 네이버 · 쿠팡 주문의 원래 줄. [{channel, orderNo, head, rows}]
      srcDay: function (date) {
        return db.from("batches").select("id").eq("ship_date", date).limit(50).then(ok).then(function (bs) {
          if (!bs.length) return [];
          return db.from("orders").select("id, channel, channel_order_no").in("batch_id", bs.map(function (b) { return b.id; })).in("channel", ["naver", "coupang"]).limit(3000).then(ok).then(function (os) {
            if (!os.length) return [];
            var byId = {}, chunks = [];
            os.forEach(function (o) { byId[o.id] = o; });
            for (var i = 0; i < os.length; i += 200) chunks.push(os.slice(i, i + 200).map(function (o) { return o.id; }));
            // 0023 을 넣기 전(표가 없음)에는 빈 것으로 본다 — 원래 파일을 올리라는 안내가 그대로 나온다
            function soft(r) { try { return ok(r); } catch (e) { if (/Could not find the table|does not exist/i.test(e.message || "")) return []; throw e; } }
            return Promise.all(chunks.map(function (c) { return db.from("order_src").select("order_id, head, rows").in("order_id", c).then(soft); })).then(function (parts) {
              var out = [];
              parts.forEach(function (d) { d.forEach(function (x) { var o = byId[x.order_id]; if (o) out.push({ channel: o.channel, orderNo: o.channel_order_no, head: x.head, rows: x.rows }); }); });
              return out;
            });
          });
        });
      },
      // 건별 입력 고친 기록(학습 재료). 남기기 = 주문 취합을 쓰는 사람 · 보기 · 지우기 = 관리자만(서버 정책).
      logParse: function (rec) { return db.from("parse_log").insert(rec).then(ok); },
      parseLogs: function () { return db.from("parse_log").select("id, made_at, raw, parsed, final, changed").order("id", { ascending: false }).limit(500).then(ok); },
      parseLogClear: function () { return db.from("parse_log").delete().gte("id", 1).then(ok); },
      // 102장(회원님 12-21 「학습을 위한 텍스트를 남기는 공간 · 실시간으로 학습」): 가르친 것 읽기 · 넣기 · 지우기.
      //   무시 · 메모 말과 자유 메모 = parse_teach(0028 · 읽기 = 주문 취합을 쓰는 사람 · 넣기 / 지우기 = 관리자). 표가 아직 없으면 rules = null.
      //   부르는 이름 = channel_aliases(channel = 'phone') · 제품 이름은 items 에서 붙인다.
      teachList: function () {
        return Promise.all([
          db.from("parse_teach").select("id, kind, body, made_at").order("id"),
          db.from("channel_aliases").select("id, source_text, item_id").eq("channel", "phone").order("id"),
          db.from("items").select("id, label")
        ]).then(function (r) {
          var none = noTable(r[0]);
          var label = {}; ok(r[2]).forEach(function (i) { label[i.id] = i.label; });
          return { rules: none ? null : ok(r[0]), aliases: ok(r[1]).map(function (a) { return { id: a.id, src: a.source_text, label: label[a.item_id] || "" }; }) };
        });
      },
      // 104장(회원님 12-22 「반복구매는 고객정보를 입력할 수 있고 그 사람을 누르면 그 설정이 송장입력을 위한 양식에 들어와야해」): 반복주문 고객(0030).
      //   읽기 · 넣기 · 고치기 = 주문 취합을 쓰는 사람 · 지우기 = 관리자(서버 정책). 표가 아직 없으면 repList 가 null.
      repList: function () {
        return db.from("repeat_customers").select("id, name, phone, zip, addr, memo, lines, updated_at").order("name").then(function (r) {
          if (noTable(r)) return null;
          return ok(r);
        });
      },
      repSave: function (id, rec) {
        var q = id ? db.from("repeat_customers").update(Object.assign({}, rec, { updated_at: new Date().toISOString() })).eq("id", id) : db.from("repeat_customers").insert(rec);
        return q.select("id, name, phone, zip, addr, memo, lines, updated_at").then(ok);
      },
      // 105장(회원님 12-22 고객 통합 리스트 = 작마클 양식 · «결과도 일단 넣자»): 기간의 저장된 주문을 한 주문 = 한 줄로 읽는다(품목 · 금액 포함).
      custOrders: function (from, to) {
        return db.from("batches").select("id, ship_date").gte("ship_date", from).lte("ship_date", to).order("ship_date", { ascending: false }).limit(400).then(ok).then(function (bs) {
          if (!bs.length) return [];
          var dateOf = {}; bs.forEach(function (b) { dateOf[b.id] = b.ship_date; });
          return db.from("orders").select("id, batch_id, channel, channel_order_no, buyer_name, recipient_name, phone, message, order_amount, grade, gift")
            .in("batch_id", bs.map(function (b) { return b.id; })).order("id", { ascending: false }).limit(3000).then(ok).then(function (os) {
              var ids = os.map(function (o) { return o.id; }), parts = [];
              for (var i = 0; i < ids.length; i += 200) parts.push(ids.slice(i, i + 200));
              return Promise.all([db.from("items").select("id, label").then(ok)].concat(parts.map(function (c) { return db.from("order_lines").select("order_id, source_product, item_id, qty").in("order_id", c).order("id").limit(10000).then(ok); }))).then(function (r) {
                var label = {}, lines = {}; r[0].forEach(function (x) { label[x.id] = x.label; });
                [].concat.apply([], r.slice(1)).forEach(function (l) { (lines[l.order_id] = lines[l.order_id] || []).push({ label: label[l.item_id] || l.source_product || "", qty: l.qty }); });
                var out = os.map(function (o) { return { date: dateOf[o.batch_id], channel: o.channel, orderNo: o.channel_order_no, name: o.buyer_name || o.recipient_name || "", phone: o.phone || "",
                  memo: o.message || "", amount: o.order_amount, grade: o.grade || "", gift: o.gift || "", lines: lines[o.id] || [] }; });
                out.cut = bs.length >= 400 || os.length >= 3000; return out;
              });
            });
        });
      },
      // 고객 속성 8칸(0032). 표가 없으면 null.
      custProfiles: function () {
        return db.from("cust_profiles").select("id, name, phone_key, per, end_date, m_join, package, first_source, referrer, cust_note, email").limit(20000).then(function (r) { return noTable(r) ? null : ok(r); });
      },
      custSave: function (id, key, rec) {
        var q = id ? db.from("cust_profiles").update(Object.assign({}, rec, { updated_at: new Date().toISOString() })).eq("id", id) : db.from("cust_profiles").insert(Object.assign({ name: key.name, phone_key: key.phone }, rec));
        return q.select("id, name, phone_key, per, end_date, m_join, package, first_source, referrer, cust_note, email").then(ok);
      },
      repDel: function (id) { return db.from("repeat_customers").delete().eq("id", id).then(ok); },
      teachAdd: function (kind, body) { return db.from("parse_teach").insert({ kind: kind, body: body }).select("id, kind, body, made_at").then(ok); },
      teachDel: function (id) { return db.from("parse_teach").delete().eq("id", id).then(ok); },
      aliasDel: function (id) { return db.from("channel_aliases").delete().eq("id", id).eq("channel", "phone").then(ok); },
      // 저장하려는 주문 가운데 서버에 이미 있는 것을 품목 줄까지 읽는다(저장 전에 견주어 보려고). keys = [{channel, orderNo}]
      many: function (keys) {
        var want = {}, nos = [], chunks = [];
        keys.forEach(function (k) { if (!want["|" + k.orderNo]) { want["|" + k.orderNo] = 1; nos.push(k.orderNo); } want[k.channel + "|" + k.orderNo] = 1; });
        for (var i = 0; i < nos.length; i += 100) chunks.push(nos.slice(i, i + 100));
        return Promise.all(chunks.map(function (c) {
          return db.from("orders").select("id, batch_id, channel, channel_order_no, recipient_name, phone, zip, address, message, tracking_no, updated_at").in("channel_order_no", c).then(ok);
        })).then(function (parts) {
          var rows = [], ids = [], idChunks = [], bids = [];
          parts.forEach(function (d) { d.forEach(function (o) { if (want[o.channel + "|" + o.channel_order_no]) { rows.push(o); ids.push(o.id); if (bids.indexOf(o.batch_id) < 0) bids.push(o.batch_id); } }); });
          if (!rows.length) return [];
          for (var j = 0; j < ids.length; j += 100) idChunks.push(ids.slice(j, j + 100));
          return Promise.all([
            Promise.all(idChunks.map(function (c) { return db.from("order_lines").select("order_id, source_product, item_id, qty").in("order_id", c).order("id").then(ok); })),
            db.from("items").select("id, label").then(ok),
            db.from("batches").select("id, ship_date").in("id", bids).then(ok)
          ]).then(function (r) {
            var label = {}, dateOf = {}, lines = {};
            r[1].forEach(function (i) { label[i.id] = i.label; });
            r[2].forEach(function (b) { dateOf[b.id] = b.ship_date; });
            r[0].forEach(function (d) { d.forEach(function (l) { (lines[l.order_id] = lines[l.order_id] || []).push({ src: l.source_product, label: label[l.item_id] || "", qty: l.qty }); }); });
            return rows.map(function (o) {
              return { channel: o.channel, orderNo: o.channel_order_no, name: o.recipient_name, phone: o.phone || "", zip: o.zip || "", addr: o.address, memo: o.message || "",
                tracking_no: o.tracking_no, seen: o.updated_at || null, ship_date: dateOf[o.batch_id] || "", lines: lines[o.id] || [] };
            });
          });
        });
      },
      // 「둘 다 저장」 때 쓸 번호를 고르려고, 같은 주문번호 뒤에 -2, -3 … 이 붙어 이미 저장된 번호들을 읽는다
      copies: function (channel, orderNo) {
        return db.from("orders").select("channel_order_no").eq("channel", channel).like("channel_order_no", orderNo + "-%").limit(200).then(ok)
          .then(function (d) { return d.map(function (r) { return r.channel_order_no; }); });
      },
      edit: function (channel, orderNo, order, seen) { return db.rpc("edit_order", { p_channel: channel, p_order_no: orderNo, p_order: order, p_seen: seen }).then(ok); },
      remove: function (channel, orderNo) { return db.rpc("delete_order", { p_channel: channel, p_order_no: orderNo }).then(ok); },
      // 발송일 기간 안의 저장된 주문(저장된 주문 탭 · 건별주문 송장 목록). 서버는 한 번에 1000줄까지만 주므로 나눠 읽는다.
      range: function (from, to) {
        return db.from("batches").select("id, ship_date").gte("ship_date", from).lte("ship_date", to).order("ship_date", { ascending: false }).limit(200).then(ok).then(function (bs) {
          if (!bs.length) return [];
          var dateOf = {}, all = [];
          bs.forEach(function (b) { dateOf[b.id] = b.ship_date; });
          function page(n) {
            return db.from("orders").select("batch_id, channel, channel_order_no, recipient_name, buyer_name, phone, zip, address, message, label_text, box, carrier, grade, gift, tracking_no")
              .in("batch_id", bs.map(function (b) { return b.id; })).order("id", { ascending: false }).range(n * 1000, n * 1000 + 999).then(ok).then(function (d) {
                all = all.concat(d);
                return d.length === 1000 && n < 9 ? page(n + 1) : all;
              });
          }
          return page(0).then(function (d) {
            return d.map(function (r) { return { ship_date: dateOf[r.batch_id], channel: r.channel, order_no: r.channel_order_no, name: r.recipient_name, buyer: r.buyer_name || "", phone: r.phone || "", zip: r.zip || "", address: r.address || "", memo: r.message || "",
              label: r.label_text, box: r.box, carrier: r.carrier, grade: r.grade || "", gift: r.gift || "", tracking_no: r.tracking_no }; });
          });
        });
      }
    };
  }
  // 발송 준비표가 읽는 길: 제품 낱개 수와 박스 수만 센다. 받는 분 이름·연락처·주소는 읽지 않는다.
  function prepApi() {
    var ok = UI.ok;
    function chunks(ids, fn) { // 주문 번호를 200개씩 나눠 묻는다(주소 길이 한도)
      var parts = []; for (var i = 0; i < ids.length; i += 200) parts.push(ids.slice(i, i + 200));
      return Promise.all(parts.map(fn)).then(function (rs) { return [].concat.apply([], rs); });
    }
    return {
      batches: function () { return db.from("batches").select("id, ship_date").order("ship_date", { ascending: false }).limit(60).then(ok); },
      load: function (batchId) {
        return Promise.all([
          db.from("products").select("id, name, shelf_days, active").order("id").then(ok),
          db.from("item_components").select("item_id, product_id, qty").then(ok),
          db.from("box_rules").select("box").order("max_weight_kg").then(ok),
          db.from("orders").select("id, box, gift").eq("batch_id", batchId).limit(5000).then(ok)
        ]).then(function (r) {
          return chunks(r[3].map(function (o) { return o.id; }), function (ids) { return db.from("order_lines").select("item_id, qty").in("order_id", ids).limit(10000).then(ok); }).then(function (lines) {
            var pname = {}, counts = {}, boxCount = {}, giftCount = {};
            r[3].forEach(function (o) { if (o.gift) giftCount[o.gift] = (giftCount[o.gift] || 0) + 1; });
            r[0].forEach(function (p) { pname[p.id] = p.name; });
            lines.forEach(function (l) { r[1].forEach(function (c) { if (c.item_id === l.item_id && pname[c.product_id]) counts[pname[c.product_id]] = (counts[pname[c.product_id]] || 0) + c.qty * l.qty; }); });
            r[3].forEach(function (o) { boxCount[o.box || ""] = (boxCount[o.box || ""] || 0) + 1; });
            // 판매 안 함 제품은 이 발송일에 든 것만 준비표에 선다(95장)
            return { products: r[0].filter(function (p) { return p.active !== false || counts[p.name]; }).map(function (p) { return { name: p.name, shelf_days: p.shelf_days }; }), counts: counts, boxes: r[2].map(function (b) { return b.box; }), boxCount: boxCount, giftCount: giftCount, orders: r[3].length };
          });
        });
      }
    };
  }
  var inner = null, fresh = UI.latest();
  // 붙여 넣은 내용은 이 화면 안에서만 계산한다. 서버로 보내거나 저장하지 않는다(저장 단추를 누를 때만 서버 함수로 간다).
  box.appendChild(el("p", { class: "hint", role: "status", text: "제품 목록을 불러오는 중입니다." }));
  loadProductData().then(function (data) {
    box.textContent = "";
    if (!data.items.length) {
      box.appendChild(el("section", { class: "panel" }, [
        el("h2", { text: "제품 목록이 아직 서버에 없습니다" }),
        el("p", { class: "hint", text: "제품과 무게, 사이트별 상품명을 서버에 한 번 넣어야 이 화면을 쓸 수 있습니다. 관리자에게 알려 주세요." })]));
      return;
    }
    var api = ordersApi(); api.prep = prepApi(); api.isOwner = !!(ctx && ctx.isOwner); api.ctx = ctx;   // 103장: 「제품 리스트」 탭이 제품 등록 화면을 같은 ctx 로 올린다   // 90장: 「고친 기록」 단추는 관리자에게만(서버도 관리자만 읽게 막음)   // 발송 준비표는 주문 취합의 탭이다
    inner = window.HanetteOrders(box, data, api);
  }, function (e) {
    box.textContent = "";
    box.appendChild(el("p", { class: "warn", role: "alert", text: "제품 목록을 불러오지 못했습니다: " + fail(e) }));
  });
  function dirty() { return !!inner && inner.busy(); }
  // 돌아올 때: 올린 주문 · 적던 글이 없으면 제품 자료를 다시 읽어 넣는다(제품 등록에서 고친 것이 보이게). 실패하면 전 자료를 그대로 쓴다.
  return { busy: dirty, show: function () {
    if (!inner || dirty()) return;
    var mine = fresh();
    loadProductData().then(function (d) { if (mine() && !dirty() && d.items.length) inner.refresh(d); }, function () {});
  } };
});
