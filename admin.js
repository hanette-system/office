// 하네뜨 백오피스 · 사용자와 권한 (관리자만)
// 위: 로그인 계정마다 이름과 역할(관리자 · 직원 · 등록 안 됨). 아래: 화면마다 직원에게 열지 말지.
// 계정을 새로 만드는 일은 Supabase 화면에서 한다(이 사이트는 가입을 받지 않는다). 화면 글자는 모두 textContent 로 넣는다.
window.HanetteAdmin = function (box, db, opts) {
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
  var ROLE = { owner: "관리자", staff: "직원", director: "직원(디렉터)", none: "등록 안 됨" };
  var accounts = null, rules = null, note = "", bad = false, err = "", missing = false, busy = false;
  function fail(e) { return e && e.message ? e.message : String(e); }
  function say(text, isBad) { note = text; bad = !!isBad; }
  function load() {
    return Promise.all([db.rpc("list_accounts"), db.from("access_rules").select("key, label, staff, sort").order("sort")]).then(function (r) {
      if (r[0].error || r[1].error) {
        var m = (r[0].error || r[1].error).message || "";
        if (/Could not find|does not exist|schema cache/i.test(m)) missing = true; else err = m;
        return;
      }
      accounts = r[0].data.map(function (a) { return { user_id: a.user_id, email: a.email, last: a.last_sign_in_at, name: a.name || "", role: a.role || "none", was: a.role || "none" }; });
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
      a.was = a.role; a.name = a.role === "none" ? "" : name;
      say(a.email + " → " + ROLE[a.role] + " 으로 저장했습니다."); render();
    });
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
      el("p", { class: "hint", text: "관리자는 모든 화면을 씁니다. 직원은 아래에서 켜 둔 화면만 씁니다. 「등록 안 됨」으로 바꾸면 로그인은 되어도 아무 화면도 열리지 않습니다. 내 역할은 여기서 바꿀 수 없습니다(잠기는 일을 막으려고)." }),
      el("div", { class: "tablewrap" }, [el("table", { class: "holds admin", id: "acc-table" }, [el("thead", {}, [el("tr", {}, ["로그인 이메일", "이름", "역할", "마지막 비밀번호 로그인", ""].map(function (h) { return el("th", { text: h }); }))]), tb])]),
      el("p", { class: "hint", text: "새 로그인 계정은 Supabase 화면(Authentication → Users → Add user)에서 만듭니다. 만든 뒤 여기를 새로 고치면 「등록 안 됨」으로 나타나니, 이름과 역할을 정해 저장합니다." })]);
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
          r.staff = v; say("「" + r.label + "」 을(를) 직원에게 " + (v ? "열었습니다." : "닫았습니다.")); render();
        });
      });
      var on = el("input", { type: "checkbox", class: "switch", disabled: true, "aria-label": r.label + " 관리자" }); on.checked = true;
      tb.appendChild(el("tr", {}, [el("td", { text: r.label }), el("td", {}, [on]), el("td", {}, [sw])]));
    });
    return el("div", { class: "inner" }, [el("h2", { text: "화면별 권한" }),
      el("p", { class: "hint", text: "켜면 직원 계정에도 그 화면이 보입니다. 바꾼 것은 직원 쪽에서 새로 고친 뒤부터 적용됩니다." }),
      el("div", { class: "tablewrap" }, [el("table", { class: "holds admin", id: "rule-table" }, [el("thead", {}, [el("tr", {}, ["화면", "관리자", "직원"].map(function (h) { return el("th", { text: h }); }))]), tb])]),
      el("p", { class: "hint", text: "「주문 취합」과 재고 관리 전체는 서버에서도 막습니다(꺼져 있으면 직원 계정으로는 자료 자체를 읽지 못합니다). 업무 매뉴얼, 그리고 재고 관리 안의 화면 나눔(날짜별 · 임박 · 추이)은 화면에서 가리는 것입니다." })]);
  }
  function render() {
    var keep = document.activeElement && document.activeElement.id;
    box.textContent = "";
    if (missing) { box.appendChild(el("section", { class: "panel" }, [el("h2", { text: "사용자와 권한이 아직 서버에 준비되지 않았습니다" }), el("p", { class: "hint", text: "서버 준비(SQL)를 마친 뒤에 쓸 수 있습니다." })])); return; }
    if (!accounts) { box.appendChild(el("section", { class: "panel" }, [el("p", { class: err ? "warn" : "hint", role: "status", text: err ? "불러오지 못했습니다: " + err : "불러오는 중입니다." })])); return; }
    box.appendChild(el("section", { class: "panel" }, [
      note ? el("p", { class: bad ? "warn" : "notice", role: "status", id: "admin-note", text: note }) : null,
      accountsView(), rulesView()]));
    var f = keep && document.getElementById(keep); if (f) f.focus();
  }
  render();
  load().then(render, function (e) { err = fail(e); render(); });
};
