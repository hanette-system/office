// 하네뜨 백오피스 · 로그인과 화면 전환
(function () {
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
  var app = document.getElementById("app"), who = document.getElementById("who");
  var cfg = window.HANETTE_CONFIG || {};
  function show(nodes) { app.textContent = ""; nodes.forEach(function (n) { app.appendChild(n); }); }

  if (!cfg.url || !cfg.publishableKey) {
    show([el("section", { class: "panel center" }, [
      el("h2", { text: "접속 정보가 아직 없습니다" }),
      el("p", { class: "hint", text: "config.js 에 프로젝트 주소와 공개용 열쇠를 넣어야 합니다." })
    ])]);
    return;
  }
  if (/service_role|sb_secret_/.test(cfg.publishableKey)) {
    show([el("section", { class: "panel center" }, [el("p", { class: "warn", text: "config.js 에 비밀 열쇠가 들어 있습니다. 공개용 열쇠로 바꾸고, 이 비밀 열쇠는 Supabase 에서 새로 발급해 주세요." })])]);
    return;
  }
  var db = window.supabase.createClient(cfg.url, cfg.publishableKey);

  function loginView(message) {
    who.textContent = "";
    var email = el("input", { type: "email", id: "email", autocomplete: "username", required: true });
    var pass = el("input", { type: "password", id: "pass", autocomplete: "current-password", required: true });
    var note = el("p", { class: "warn", role: "alert", text: message || "" });
    var btn = el("button", { type: "submit", class: "primary", text: "로그인" });
    var form = el("form", { class: "panel center", onsubmit: function (e) {
      e.preventDefault(); btn.disabled = true; note.textContent = "";
      db.auth.signInWithPassword({ email: email.value.trim(), password: pass.value }).then(function (r) {
        btn.disabled = false;
        if (r.error) { note.textContent = "로그인하지 못했습니다. 이메일과 비밀번호를 확인해 주세요."; pass.value = ""; }
      });
    } }, [
      el("h2", { text: "로그인" }),
      el("div", { class: "field" }, [el("label", { for: "email", text: "이메일" }), email]),
      el("div", { class: "field" }, [el("label", { for: "pass", text: "비밀번호" }), pass]),
      note, el("div", { class: "row" }, [btn]),
      el("p", { class: "hint", text: "계정은 관리자가 만들어 드립니다. 직접 가입할 수 없습니다." })
    ]);
    show([form]);
  }

  var nav = document.getElementById("nav");
  // 화면은 셋: 처음(두 버튼) · orders/ (주문 취합) · manual/ (업무 매뉴얼). 어느 화면인지는 body 의 data-page 가 알려 준다.
  var PAGE = document.body.getAttribute("data-page") || "home";
  var HOME = document.body.getAttribute("data-home") || "./";
  var TABS = [["tasks", "테스크 정의"], ["products", "제품별 순서"], ["board", "배치판"]];
  var manual = null, orders = null, member = null, userId = null;
  function tab() { var h = location.hash.slice(1); return TABS.some(function (p) { return p[0] === h; }) ? h : "tasks"; }

  function drawNav() {
    nav.textContent = ""; nav.hidden = !member || PAGE === "home";
    if (nav.hidden) return;
    nav.appendChild(el("a", { href: HOME, text: "처음으로" }));
    if (PAGE !== "manual") return;
    var cur = tab();
    TABS.forEach(function (p) {
      nav.appendChild(el("a", { href: "#" + p[0], text: p[1], "aria-current": cur === p[0] ? "page" : null }));
    });
  }
  function homeView() {
    show([el("div", { class: "doors" }, [
      el("a", { class: "door", href: "orders/" }, [
        el("span", { class: "door-no", text: "1" }), el("span", { class: "door-name", text: "주문 취합" }),
        el("span", { class: "hint", text: "주문을 택배 양식 하나로 모으고, 송장번호를 다시 나눠 줍니다." })]),
      el("a", { class: "door", href: "manual/" }, [
        el("span", { class: "door-no", text: "2" }), el("span", { class: "door-name", text: "업무 매뉴얼" }),
        el("span", { class: "hint", text: "테스크, 제품별 순서, 누가 언제 하는지 놓는 배치판." })])
    ]), mfaPanel()]);
  }
  // 제품 자료는 로그인한 구성원만 서버에서 받는다(사이트 파일에 두지 않는다).
  // 꼴: items[{label, kg, parts}] · names{부르는 이름 → 판매 단위} · aliases{naver, idus}{상품명 → 판매 단위} · boxes[[박스, 최대무게, 부피, 크기, 택배사]]
  function loadProductData() {
    return Promise.all([
      db.from("items").select("id, label, weight_kg").eq("active", true).order("id"),
      db.from("products").select("id, name"),
      db.from("item_components").select("item_id, product_id, qty"),
      db.from("channel_aliases").select("channel, source_text, item_id"),
      db.from("box_rules").select("box, max_weight_kg, volume, size_label, carrier").order("max_weight_kg")
    ]).then(function (r) {
      var bad = r.filter(function (x) { return x.error; })[0];
      if (bad) throw new Error(bad.error.message);
      var pname = {}, label = {}, parts = {};
      r[1].data.forEach(function (p) { pname[p.id] = p.name; });
      r[0].data.forEach(function (i) { label[i.id] = i.label; });
      r[2].data.forEach(function (c) { if (pname[c.product_id]) { (parts[c.item_id] = parts[c.item_id] || {})[pname[c.product_id]] = c.qty; } });
      var data = { items: [], names: {}, aliases: { naver: {}, idus: {} }, boxes: [] };
      r[0].data.forEach(function (i) {
        data.items.push({ label: i.label, kg: parseFloat(i.weight_kg), parts: parts[i.id] || null });
        [i.label, i.label.replace(/ /g, ""), i.label.replace(/-/g, "")].forEach(function (n) { if (n && !data.names[n]) data.names[n] = i.label; });
      });
      r[3].data.forEach(function (a) {
        var to = label[a.item_id]; if (!to) return;
        if (a.channel === "naver" || a.channel === "idus") data.aliases[a.channel][a.source_text.split(/\s+/).filter(Boolean).join(" ")] = to;
        else if (!data.names[a.source_text]) data.names[a.source_text] = to;
      });
      r[4].data.forEach(function (b) { data.boxes.push([b.box, parseFloat(b.max_weight_kg), b.volume, b.size_label, b.carrier === "post" ? "우체국" : "CJ"]); });
      return data;
    });
  }
  // 주문을 서버에 남기고 읽는 길. 쓰기는 서버 함수 둘(save_orders · save_tracking)로만 한다: 한 묶음이 통째로 들어가거나 통째로 안 들어간다.
  function ordersApi() {
    function ok(r) {
      if (r.error) {
        // 서버 함수가 아직 없을 때(관리자가 SQL 을 넣기 전)의 안내
        if (r.error.code === "PGRST202" || /Could not find the function/i.test(r.error.message || "")) throw new Error("서버에 저장 기능이 아직 준비되지 않았습니다. 관리자가 준비를 마친 뒤에 쓸 수 있습니다.");
        throw new Error(r.error.message);
      }
      return r.data;
    }
    return {
      save: function (shipDate, rows) { return db.rpc("save_orders", { p_ship_date: shipDate, p_orders: rows }).then(ok); },
      saveTracking: function (rows) { return db.rpc("save_tracking", { p_rows: rows }).then(ok); },
      pending: function () {
        return db.from("orders").select("channel, channel_order_no, recipient_name, phone").is("tracking_no", null).order("id").limit(2000).then(ok)
          .then(function (d) { return d.map(function (r) { return { channel: r.channel, order_no: r.channel_order_no, name: r.recipient_name, phone: r.phone || "" }; }); });
      },
      batches: function () {
        return db.from("batches").select("id, ship_date").order("ship_date", { ascending: false }).limit(60).then(ok).then(function (bs) {
          if (!bs.length) return [];
          return db.from("orders").select("batch_id, tracking_no").in("batch_id", bs.map(function (b) { return b.id; })).limit(10000).then(ok).then(function (os) {
            return bs.map(function (b) {
              var mine = os.filter(function (o) { return o.batch_id === b.id; });
              return { id: b.id, ship_date: b.ship_date, orders: mine.length, tracked: mine.filter(function (o) { return o.tracking_no; }).length };
            });
          });
        });
      },
      orders: function (batchId) {
        return db.from("orders").select("channel, channel_order_no, recipient_name, label_text, box, carrier, tracking_no").eq("batch_id", batchId).order("id").limit(2000).then(ok)
          .then(function (d) { return d.map(function (r) { return { channel: r.channel, order_no: r.channel_order_no, name: r.recipient_name, label: r.label_text, box: r.box, carrier: r.carrier, tracking_no: r.tracking_no }; }); });
      }
    };
  }
  function draw() {
    if (!member) return;
    drawNav();
    if (PAGE === "home") { if (!document.querySelector(".doors")) homeView(); return; }
    if (PAGE === "orders") {
      // 붙여 넣은 내용은 이 화면 안에서만 계산한다. 서버로 보내거나 저장하지 않는다.
      if (!orders) {
        var box = el("div", { class: "orders" }, [el("p", { class: "hint", role: "status", text: "제품 목록을 불러오는 중입니다." })]);
        orders = el("div", { style: "display:flex;flex-direction:column;gap:16px" }, [
          el("div", { class: "notice" }, [el("span", { text: "붙여 넣은 주문은 이 화면 안에서만 계산됩니다. 「서버에 저장」을 눌러야 서버에 남고, 누르지 않으면 창을 닫을 때 사라집니다." })]),
          box
        ]);
        loadProductData().then(function (data) {
          box.textContent = "";
          if (!data.items.length) {
            box.appendChild(el("section", { class: "panel" }, [
              el("h2", { text: "제품 목록이 아직 서버에 없습니다" }),
              el("p", { class: "hint", text: "제품과 무게, 사이트별 상품명을 서버에 한 번 넣어야 이 화면을 쓸 수 있습니다. 관리자에게 알려 주세요." })]));
            return;
          }
          window.HanetteOrders(box, data, ordersApi());
        }, function (e) {
          box.textContent = "";
          box.appendChild(el("p", { class: "warn", role: "alert", text: "제품 목록을 불러오지 못했습니다: " + (e && e.message ? e.message : e) }));
        });
      }
      if (!orders.isConnected) show([orders]);
      return;
    }
    if (!manual) { manual = window.HanetteManual(db, { isOwner: member.role === "owner" }); manual.load(); }
    manual.setRoute(tab());
    if (!manual.node.isConnected) show([manual.node]);
  }
  window.addEventListener("hashchange", draw);

  /* ---------- 2단계 인증(인증 앱의 6자리 숫자) ---------- */
  var stage = "";     // "" | "code"(숫자 기다리는 중) | "in"
  var hasMfa = false; // 이 계정에 2단계 인증이 켜져 있는가
  function codeInput() {
    return el("input", { type: "text", id: "code", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "6", pattern: "[0-9]{6}", required: true, placeholder: "6자리 숫자" });
  }
  // 숫자를 서버에 보내 확인한다. 맞으면 이 로그인은 「2단계까지 마친 로그인」이 된다.
  function verifyCode(factorId, code) {
    return db.auth.mfa.challenge({ factorId: factorId }).then(function (c) {
      if (c.error) return c;
      return db.auth.mfa.verify({ factorId: factorId, challengeId: c.data.id, code: code });
    });
  }
  function codeView(session, factorId) {
    stage = "code";
    var input = codeInput();
    var note = el("p", { class: "warn", role: "alert", text: "" });
    var btn = el("button", { type: "submit", class: "primary", text: "확인" });
    var probe = el("p", { class: "hint", text: "" });
    show([el("form", { class: "panel center", onsubmit: function (e) {
      e.preventDefault(); btn.disabled = true; note.textContent = "";
      verifyCode(factorId, input.value.trim()).then(function (r) {
        btn.disabled = false;
        if (r.error) { note.textContent = "숫자가 맞지 않습니다. 인증 앱에 지금 보이는 숫자를 넣어 주세요."; input.value = ""; input.focus(); return; }
        hasMfa = true; enter(session);
      });
    } }, [
      el("h2", { text: "2단계 인증" }),
      el("p", { class: "hint", text: "인증 앱에 보이는 6자리 숫자를 넣어 주세요." }),
      el("div", { class: "field" }, [el("label", { for: "code", text: "인증 숫자" }), input]),
      note, el("div", { class: "row" }, [btn]), probe
    ])]);
    input.focus();
    // 잠금 확인(감사 12-07): 숫자를 넣기 전에는 새 인증기를 덧붙일 수 없어야 한다. 덧붙여지면 비밀번호만으로 2단계를 넘을 수 있다는 뜻이다.
    db.auth.mfa.enroll({ factorType: "totp", friendlyName: "잠금 확인 " + Date.now() }).then(function (r) {
      if (r.error) { probe.textContent = "잠금 확인: 숫자 없이는 새 인증기를 등록할 수 없습니다(정상)."; return; }
      db.auth.mfa.unenroll({ factorId: r.data.id });
      probe.className = "warn"; probe.textContent = "잠금 확인 실패: 숫자 없이 새 인증기가 등록되었습니다. 관리자에게 이 글을 그대로 알려 주세요.";
    });
  }
  // 처음 화면 아래의 설정 칸: 켜져 있으면 알려 주고, 꺼져 있으면 켜는 순서를 보여 준다
  function mfaPanel() {
    var box = el("section", { class: "panel", style: "max-width:760px;margin:0 auto;width:100%" });
    var ownerRole = !!member && member.role === "owner";
    function off() {
      box.textContent = "";
      box.appendChild(el("h2", { text: "2단계 인증" }));
      box.appendChild(el("p", { class: "hint", text: "꺼져 있습니다. 켜면 로그인할 때 비밀번호에 더해 인증 앱의 숫자를 넣습니다. 비밀번호가 새어 나가도 그것만으로는 들어오지 못합니다."
        + (ownerRole ? " 관리자 계정은 꼭 켜 주세요." : "") }));
      var note = el("p", { class: "warn", role: "alert", text: "" });
      box.appendChild(el("div", { class: "row" }, [el("button", { type: "button", class: "primary", text: "켜기", onclick: function () { start(note); } })]));
      box.appendChild(note);
    }
    function start(note) {
      // 하다 만 등록이 남아 있으면 지우고 새로 시작한다
      db.auth.mfa.listFactors().then(function (l) {
        var stale = l.error ? [] : (l.data.all || []).filter(function (f) { return f.status !== "verified"; });
        return Promise.all(stale.map(function (f) { return db.auth.mfa.unenroll({ factorId: f.id }); }));
      }).then(function () {
        return db.auth.mfa.enroll({ factorType: "totp", friendlyName: "하네뜨 오피스 " + new Date().toISOString().slice(0, 10) });
      }).then(function (r) {
        if (r.error) { note.textContent = "시작하지 못했습니다: " + r.error.message; return; }
        var input = codeInput();
        var msg = el("p", { class: "warn", role: "alert", text: "" });
        var btn = el("button", { type: "submit", class: "primary", text: "확인하고 켜기" });
        box.textContent = "";
        box.appendChild(el("h2", { text: "2단계 인증 켜기" }));
        box.appendChild(el("p", { class: "hint", text: "1. 휴대폰의 인증 앱(Google Authenticator, Microsoft Authenticator 등)에서 아래 그림을 찍습니다. 2. 앱에 뜬 6자리 숫자를 넣고 확인을 누릅니다." }));
        box.appendChild(el("img", { src: r.data.totp.qr_code, alt: "인증 앱으로 찍는 그림", width: "200", height: "200", style: "background:#fff;padding:8px;border-radius:8px;align-self:flex-start" }));
        box.appendChild(el("p", { class: "hint", text: "그림을 찍을 수 없으면 앱에 이 글자를 직접 넣습니다: " + r.data.totp.secret }));
        box.appendChild(el("form", { class: "row", onsubmit: function (e) {
          e.preventDefault(); btn.disabled = true; msg.textContent = "";
          verifyCode(r.data.id, input.value.trim()).then(function (v) {
            btn.disabled = false;
            if (v.error) { msg.textContent = "숫자가 맞지 않습니다. 앱에 지금 보이는 숫자를 넣어 주세요."; input.value = ""; return; }
            hasMfa = true; on();
          });
        } }, [input, btn, el("button", { type: "button", text: "그만두기", onclick: function () { db.auth.mfa.unenroll({ factorId: r.data.id }).then(off); } })]));
        box.appendChild(msg);
      });
    }
    function on() {
      box.textContent = "";
      box.appendChild(el("h2", { text: "2단계 인증" }));
      box.appendChild(el("p", { class: "hint", text: "켜져 있습니다. 로그인할 때마다 인증 앱의 숫자를 넣습니다. 휴대폰을 바꾸거나 잃어버리면 관리자에게 알려 주세요." }));
    }
    if (hasMfa) on(); else off();
    return box;
  }

  function signedIn(session) {
    if (userId === session.user.id && (member || stage === "code")) return; // 토큰 갱신 때마다 화면을 다시 그리지 않는다
    userId = session.user.id; member = null; manual = null; orders = null; stage = ""; hasMfa = false;
    who.textContent = "";
    who.appendChild(el("span", { class: "hint", text: session.user.email }));
    who.appendChild(el("button", { type: "button", text: "로그아웃", onclick: function () { db.auth.signOut(); } }));
    show([el("section", { class: "panel" }, [el("p", { class: "hint", role: "status", text: "확인하는 중입니다." })])]);
    // 2단계 인증을 켠 계정인데 아직 숫자를 넣지 않았으면 숫자부터 받는다
    db.auth.mfa.getAuthenticatorAssuranceLevel().then(function (lv) {
      if (lv.error || !lv.data) { enter(session); return; }
      hasMfa = lv.data.nextLevel === "aal2";
      if (!hasMfa || lv.data.currentLevel === "aal2") { enter(session); return; }
      db.auth.mfa.listFactors().then(function (l) {
        var f = l.error ? null : (l.data.totp || [])[0];
        if (f) codeView(session, f.id); else enter(session);
      });
    });
  }
  function enter(session) {
    stage = "in";
    var status = el("p", { class: "hint", role: "status", text: "확인하는 중입니다." });
    show([el("section", { class: "panel" }, [status])]);
    // 구성원인지 먼저 본다. 구성원이 아니면 표마다 잠금 때문에 0줄만 보인다.
    db.from("members").select("name, role").eq("user_id", session.user.id).maybeSingle().then(function (r) {
      if (r.error) { status.textContent = "서버에 닿지 못했습니다: " + r.error.message; return; }
      if (!r.data) {
        // 2단계를 켜지 않은 계정은 서버가 아무 표도 보여 주지 않는다(구성원인지도 알 수 없다). 여기서 켤 수 있게 한다.
        if (!hasMfa) {
          member = { name: "", role: "member" };
          show([el("section", { class: "panel", style: "max-width:760px;margin:0 auto;width:100%" }, [
            el("h2", { text: "2단계 인증을 켜야 쓸 수 있습니다" }),
            el("p", { class: "hint", text: "이 사이트는 2단계 인증을 켠 계정만 쓸 수 있습니다. 아래에서 켠 뒤 로그아웃하고 다시 로그인해 주세요. 켠 뒤에도 이 화면이 보이면 구성원으로 등록되지 않은 것이니 관리자에게 알려 주세요." })
          ]), mfaPanel()]);
          member = null; return;
        }
        status.textContent = "로그인은 되었지만 구성원으로 등록되어 있지 않습니다. 관리자에게 등록을 부탁해 주세요."; return;
      }
      member = r.data; draw();
    });
  }
  function signedOut() { userId = null; member = null; manual = null; orders = null; stage = ""; hasMfa = false; drawNav(); loginView(); }

  db.auth.onAuthStateChange(function (event, session) {
    // 콜백 안에서 바로 다른 요청을 보내면 멈출 수 있어 한 박자 늦춘다
    setTimeout(function () { if (session) signedIn(session); else signedOut(); }, 0);
  });
})();
