// 하네뜨 백오피스 · 사용자와 권한 (관리자만)
// 위: 승인 대기(가입했지만 역할이 없는 계정) → 직원 · 관리자로 승인. 그 아래 로그인 계정마다 이름과 역할(관리자 · 직원 · 승인 대기). 맨 아래: 화면마다 직원에게 열지 말지.
// 가입은 로그인 화면의 「회원가입」(0026 · Supabase 가입 허용). 화면 글자는 모두 textContent 로 넣는다.
window.HanetteUI.screen("admin", "admin", function (box, ctx) {
  "use strict";
  var db = ctx.db, opts = ctx;
  var UI = window.HanetteUI, el = UI.el, fail = UI.fail;
  var ROLE = { owner: "관리자", staff: "직원", director: "직원(디렉터)", none: "승인 대기" };
  var v2 = true;   // list_accounts2(0026)가 있으면 가입 때 적은 이름 · 가입한 때도 받는다. 없으면 list_accounts(0007)
  var accounts = null, rules = null, note = "", bad = false, err = "", missing = false, busy = false;
  function say(text, isBad) { note = text; bad = !!isBad; }
  var fresh = UI.latest();
  function load() {
    var mine = fresh();
    var old = function () { return db.rpc("list_accounts"); };
    var acc = !v2 ? old() : db.rpc("list_accounts2").then(UI.ok).then(function (d) { return { data: d }; }, function (e) {
      if (UI.notReady(e)) { v2 = false; return old(); }   // 0026 전 서버: 옛 함수로
      return { error: e };
    });
    return Promise.all([acc, db.from("access_rules").select("key, label, staff, sort").order("sort")]).then(function (r) {
      if (!mine()) return;
      if (r[0].error || r[1].error) {
        var e = r[0].error || r[1].error;
        if (UI.notReady(e)) missing = true; else err = fail(e);
        return;
      }
      accounts = r[0].data.map(function (a) { var nm = a.name || a.signup_name || ""; return { user_id: a.user_id, email: a.email, last: a.last_sign_in_at, joined: a.created_at || null, signup: a.signup_name || "", name: nm, name0: nm, role: a.role || "none", was: a.role || "none" }; });
      rules = r[1].data; err = "";
    });
  }
  function saveAccount(a) {
    var name = a.name.trim();
    if (a.role !== "none" && !name) { say("이름을 넣어 주세요.", true); render(); return; }
    busy = true; render();
    var q = a.role === "none" ? db.from("members").delete().eq("user_id", a.user_id)
      : a.was === "none" ? db.from("members").insert({ user_id: a.user_id, name: name, role: a.role })
      : db.from("members").update({ name: name, role: a.role }).eq("user_id", a.user_id);
    q.then(function (r) {
      busy = false;
      if (r.error) { say("바꾸지 못했습니다: " + (/owner/i.test(r.error.message) ? "관리자는 언제나 한 명 이상 있어야 합니다." : r.error.message), true); a.role = a.was; render(); return; }
      var first = a.was === "none" && a.role !== "none";
      a.was = a.role; a.name = a.name0 = a.role === "none" ? "" : name;
      say(first ? (name + "(" + a.email + ") 님을 " + ROLE[a.role] + "(으)로 승인했습니다. 그분이 「다시 확인」을 누르거나 새로 고치면 들어갑니다.") : (a.email + " → " + ROLE[a.role] + " 으로 저장했습니다.")); render();
    });
  }
  function approve(a, role) { if (busy) return; a.role = role; if (!a.name.trim()) a.name = a.signup || ""; saveAccount(a); }
  function pendingView() {
    var list = accounts.filter(function (a) { return a.was === "none"; });
    if (!list.length) return null;
    return el("div", { class: "inner", id: "pending-box" }, [el("h2", { id: "pending-count", text: "승인 대기 " + list.length + "명" }),
      el("p", { class: "hint", text: "회원가입으로 신청한 계정입니다. 누구인지 확인한 뒤 승인하세요. 이름은 가입 때 적은 것이 들어가 있고, 아래 「사용자」 표에서 고칠 수 있습니다. 승인하지 않으면 로그인해도 아무 화면도 열리지 않습니다." }),
      el("div", { class: "tablewrap" }, [el("table", { class: "holds admin list nocard", id: "pending-table" }, [
        el("thead", {}, [el("tr", {}, ["가입 때 적은 이름", "이메일", "가입한 날", ""].map(function (h) { return el("th", { text: h }); }))]),
        el("tbody", {}, list.map(function (a) { var i = accounts.indexOf(a); return el("tr", { id: "pend-" + i }, [
          el("td", { text: a.signup || "(이름 없음)" }), el("td", { text: a.email }), el("td", { class: "hint", text: a.joined ? String(a.joined).slice(0, 10) : "" }),
          el("td", { class: "acts" }, [el("button", { type: "button", class: "primary", id: "ok-staff-" + i, disabled: busy, text: "직원으로 승인", onclick: function () { approve(a, "staff"); } }),
            UI.confirmButton("관리자로 승인", "한 번 더 누르면 관리자", function () { approve(a, "owner"); }, { id: "ok-owner-" + i, disabled: busy })])]); }))])])]);
  }
  function accountsView() {
    var tb = el("tbody");
    accounts.forEach(function (a, i) {
      var me = a.user_id === opts.userId;
      var name = el("input", { type: "text", id: "acc-name-" + i, "aria-label": a.email + " 이름", placeholder: "이름" }); name.value = a.name;
      name.addEventListener("input", function () { a.name = name.value; });
      var role = el("select", { id: "acc-role-" + i, "aria-label": a.email + " 역할", disabled: me });
      ["owner", "staff", "none"].concat(a.role === "director" ? ["director"] : []).forEach(function (k) { var o = el("option", { value: k, text: ROLE[k] }); if (a.role === k) o.selected = true; role.appendChild(o); });
      role.addEventListener("change", function () { a.role = role.value; });
      tb.appendChild(el("tr", { class: a.was === "none" ? "off" : "" }, [
        el("td", { text: a.email + (me ? " (나)" : "") }), el("td", {}, [name]), el("td", {}, [role]),
        el("td", { class: "hint", text: a.last ? String(a.last).slice(0, 10) : "로그인한 적 없음" }),
        el("td", {}, [el("button", { type: "button", id: "acc-save-" + i, disabled: busy, text: "저장", onclick: function () { saveAccount(a); } })])]));
    });
    return el("div", { class: "inner" }, [el("h2", { text: "사용자" }),
      el("p", { class: "hint", text: "관리자는 모든 화면을 씁니다. 직원은 아래에서 켜 둔 화면만 씁니다. 「승인 대기」로 바꾸면 로그인은 되어도 아무 화면도 열리지 않습니다. 내 역할은 여기서 바꿀 수 없습니다(잠기는 일을 막으려고)." }),
      el("div", { class: "tablewrap" }, [el("table", { class: "holds admin list", id: "acc-table" }, [el("thead", {}, [el("tr", {}, ["로그인 이메일", "이름", "역할", "마지막 비밀번호 로그인", ""].map(function (h) { return el("th", { text: h }); }))]), tb])]),
      el("p", { class: "hint", text: "새 계정은 로그인 화면의 「회원가입」으로 신청합니다. 신청하면 맨 위 「승인 대기」에 나타납니다." })]);
  }
  function rulesView() {
    var tb = el("tbody");
    rules.forEach(function (r) {
      var sw = el("input", { type: "checkbox", id: "rule-" + r.key, class: "switch", role: "switch", "aria-label": r.label + " 직원에게 열기" }); sw.checked = r.staff;
      sw.addEventListener("change", function () {
        var v = sw.checked; sw.disabled = true;
        db.from("access_rules").update({ staff: v }).eq("key", r.key).then(function (x) {
          sw.disabled = false;
          if (x.error) { sw.checked = r.staff; say("바꾸지 못했습니다: " + x.error.message, true); render(); return; }
          r.staff = v; if (ctx.ruleChanged) ctx.ruleChanged(r.key, v); say("「" + r.label + "」 을(를) 직원에게 " + (v ? "열었습니다." : "닫았습니다.")); render();
        });
      });
      var on = el("input", { type: "checkbox", class: "switch", disabled: true, "aria-label": r.label + " 관리자" }); on.checked = true;
      tb.appendChild(el("tr", {}, [el("td", { text: r.label }), el("td", {}, [on]), el("td", {}, [sw])]));
    });
    return el("div", { class: "inner" }, [el("h2", { text: "화면별 권한" }),
      el("p", { class: "hint", text: "켜면 직원 계정에도 그 화면이 보입니다. 바꾼 것은 직원 쪽에서 새로 고친 뒤부터 적용됩니다." }),
      el("div", { class: "tablewrap" }, [el("table", { class: "holds admin list", id: "rule-table" }, [el("thead", {}, [el("tr", {}, ["화면", "관리자", "직원"].map(function (h) { return el("th", { text: h }); }))]), tb])]),
      el("p", { class: "hint", text: "「택배 취합」과 재고 관리 전체는 서버에서도 막습니다(꺼져 있으면 직원 계정으로는 자료 자체를 읽지 못합니다). 업무 매뉴얼, 그리고 재고 관리 안의 화면 나눔(날짜별 · 임박 · 추이)은 화면에서 가리는 것입니다." })]);
  }
  function render() {
    var keep = document.activeElement && document.activeElement.id;
    box.textContent = "";
    if (missing) { box.appendChild(UI.notReadyPanel("사용자와 권한이")); return; }
    if (!accounts) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: err ? "warn" : "hint", role: "status", text: err ? "불러오지 못했습니다: " + err : "불러오는 중입니다." })])); return; }
    box.appendChild(el("div", { class: "stack" }, [
      UI.note("admin-note", note, bad),
      pendingView(), accountsView(), rulesView()].filter(Boolean)));
    var f = keep && document.getElementById(keep); if (f) f.focus();
  }
  render();
  load().then(render, function (e) { err = fail(e); render(); });
  // 적던 것: 이름 · 역할을 바꿔 놓고 아직 저장하지 않은 계정 줄
  function dirty() { return busy || !!(accounts || []).some(function (a) { return a.role !== a.was || a.name !== a.name0; }); }
  return { busy: dirty, show: function () { if (!dirty()) load().then(render, function (e) { err = fail(e); render(); }); } };
});
