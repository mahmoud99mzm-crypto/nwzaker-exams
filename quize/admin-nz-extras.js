/* admin-nz-extras — إضافتين للوحة المشرف، ملف مستقل:
   1) عدد الطلاب ظاهر فوق على طول، من نفس بيانات تاب الطلاب.
   2) زر «تصفير كلمة السر» جنب زر الحذف في تاب الطلاب.

   الملف ده إضافة بس: مبيغيّرش الدخول ولا الحذف ولا الدرجات ولا أي تاب موجود.
   محتاج: admin.html + supabase.js + دالة hyper-api منشورة، وجواها action جديد reset_password.
   لو الدالة لسه مفيهاش reset_password، الزر هيظهر رسالة خطأ واضحة ومش هيعمل حاجة. */
(function () {
  "use strict";
  if (window.__nzAdminExtrasReady) return;
  window.__nzAdminExtrasReady = true;

  var POLL_MS = 400, POLL_TRIES = 50, COUNT_EVERY_MS = 120000;
  var PIN_MIN = 6, PIN_MAX = 12;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function mk(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  // نفس قواعد الرقم السري بتاعة صفحة دخول الطالب (أرقام إنجليزي بس، 6 لـ 12)
  function normPin(v) {
    return String(v == null ? "" : v)
      .replace(/[\u0660-\u0669]/g, function (d) { return String("٠١٢٣٤٥٦٧٨٩".indexOf(d)); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)); })
      .replace(/\s+/g, "");
  }
  function pinProblem(pin) {
    var p = normPin(pin);
    if (!p) return "اكتب الرقم السري الجديد.";
    if (!/^[0-9]+$/.test(p)) return "الرقم السري أرقام إنجليزي بس (0-9).";
    if (p.length < PIN_MIN) return "الرقم السري لازم " + PIN_MIN + " أرقام على الأقل.";
    if (p.length > PIN_MAX) return "الرقم السري " + PIN_MAX + " رقم بالكتير.";
    return "";
  }

  var CSS =
    "#nzStuCount{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:#fff;border:1px solid #e1ebe8;border-radius:14px;padding:10px 14px;margin:0 0 12px;font-weight:700;color:#14302b;box-shadow:0 2px 10px rgba(18,60,53,.06)}" +
    "#nzStuCount .nz-stu-ico{font-size:1.15rem;line-height:1}" +
    "#nzStuCount .nz-stu-lbl{font-size:.95rem}" +
    "#nzStuCount .nz-stu-num{font-size:1.3rem;font-weight:800;color:#0f766e;font-variant-numeric:tabular-nums;min-width:1.2em;text-align:center}" +
    "#nzStuCount .nz-stu-num.bad{color:#dc2626;font-size:1rem}" +
    "#nzStuCount .nz-stu-btn{margin-inline-start:auto;border:2px solid #0f766e;background:transparent;color:#0f766e;border-radius:999px;padding:4px 14px;font:inherit;font-size:.85rem;font-weight:800;cursor:pointer}" +
    "#nzStuCount .nz-stu-btn:disabled{opacity:.55;cursor:wait}" +
    ".nz-pw-card button:focus-visible{outline:2px solid #0f766e;outline-offset:2px}" +
    ".nz-pw-ov{position:fixed;inset:0;z-index:9999;background:rgba(18,60,53,.55);display:flex;align-items:center;justify-content:center;padding:16px;animation:nzPwFade .16s ease}" +
    ".nz-pw-card{width:100%;max-width:420px;max-height:calc(100vh - 32px);overflow:auto;background:#fff;border-radius:20px;padding:20px;border:1px solid #e1ebe8;box-shadow:0 24px 60px rgba(0,0,0,.35);direction:rtl;text-align:right;font-family:Cairo,Tahoma,Arial,sans-serif;color:#14302b;line-height:1.6}" +
    ".nz-pw-card h3{margin:0 0 4px;font-size:1.15rem;color:#123c35}" +
    ".nz-pw-sub{margin:0 0 12px;color:#5f7a74;font-size:.88rem;word-break:break-word}" +
    ".nz-pw-warn{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:12px;padding:8px 12px;font-size:.84rem;font-weight:700;margin:0 0 12px}" +
    ".nz-pw-lbl{display:block;font-weight:700;font-size:.92rem;margin-bottom:4px}" +
    ".nz-pw-row{display:flex;gap:8px;align-items:stretch}" +
    ".nz-pw-row input{flex:1;min-width:0;padding:11px 12px;border:1.5px solid #e1ebe8;border-radius:10px;font:inherit;font-size:1.15rem;font-weight:700;letter-spacing:.16em;text-align:center;background:#fff;color:#14302b}" +
    ".nz-pw-row input:focus{outline:none;border-color:#14b8a6;box-shadow:0 0 0 3px rgba(20,184,166,.2)}" +
    ".nz-pw-gen{white-space:nowrap;border:2px solid #0f766e;background:transparent;color:#0f766e;border-radius:10px;padding:0 14px;font:inherit;font-weight:800;cursor:pointer}" +
    ".nz-pw-hint{margin:6px 0 0;color:#5f7a74;font-size:.8rem}" +
    ".nz-pw-err{min-height:1.3em;margin:8px 0 0;color:#dc2626;font-size:.88rem;font-weight:700}" +
    ".nz-pw-actions{display:flex;gap:8px;margin-top:12px}" +
    ".nz-pw-actions button{flex:1;border:0;border-radius:12px;padding:11px 14px;font:inherit;font-weight:800;cursor:pointer}" +
    ".nz-pw-ok{background:linear-gradient(135deg,#dc2626,#f43f5e);color:#fff}" +
    ".nz-pw-ok:disabled{opacity:.6;cursor:wait}" +
    ".nz-pw-cancel{background:transparent;color:#0f766e;border:2px solid #0f766e!important}" +
    ".nz-pw-done{background:#f0fdf4;border:1px solid #86efac;color:#14532d;border-radius:14px;padding:12px;text-align:center;font-weight:700;font-size:.92rem}" +
    ".nz-pw-pin{display:block;font-size:1.55rem;font-weight:800;letter-spacing:.22em;margin:8px 0;color:#15803d;font-variant-numeric:tabular-nums;direction:ltr}" +
    ".nz-pw-close{width:100%;margin-top:12px;border:0;border-radius:12px;padding:11px 14px;font:inherit;font-weight:800;cursor:pointer;background:#0f766e;color:#fff}" +
    "@keyframes nzPwFade{from{opacity:0}to{opacity:1}}";

  function injectCss() {
    if (document.getElementById("nzExtrasCss")) return;
    var st = document.createElement("style");
    st.id = "nzExtrasCss";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  /* ==================== 1) عدد الطلاب ==================== */
  var counting = false;

  function paintCount(n) {
    var bar = document.getElementById("nzStuCount");
    if (!bar) return;
    var num = bar.querySelector(".nz-stu-num");
    if (!num) return;
    num.classList.remove("bad");
    num.textContent = n;
    bar.setAttribute("title", "عدد الطلاب: " + n);
  }

  function paintCountError(msg) {
    var bar = document.getElementById("nzStuCount");
    if (!bar) return;
    var num = bar.querySelector(".nz-stu-num");
    if (!num) return;
    num.classList.add("bad");
    num.textContent = "—";
    bar.setAttribute("title", msg || "تعذر تحميل العدد");
  }

  // العدد من نفس نداء تاب الطلاب (action: "list") — مفيش مصدر تاني للبيانات.
  async function refreshCount(force) {
    if (counting) return;
    var bar = document.getElementById("nzStuCount");
    if (!bar) return;

    // لو تاب الطلاب حمّل قايمة فيها طلاب، خد العدد منها على طول من غير نداء تاني
    if (!force) {
      var cached = null;
      try { if (typeof students !== "undefined" && students && students.length > 0) cached = students.length; } catch (e) { cached = null; }
      if (cached != null) { paintCount(cached); return; }
    }
    if (typeof window.callFn !== "function") { paintCountError("دالة callFn مش موجودة في الصفحة"); return; }

    counting = true;
    var btn = bar.querySelector(".nz-stu-btn");
    if (btn) btn.disabled = true;
    try {
      var d = await window.callFn({ action: "list" });
      var n = (d && d.users && d.users.length) || 0;
      paintCount(n);
    } catch (e) {
      paintCountError("تعذر تحميل عدد الطلاب: " + ((e && e.message) || e));
    } finally {
      counting = false;
      if (btn) btn.disabled = false;
    }
  }

  function buildCount() {
    var adminBox = $("#adminBox");
    var tabs = $("#adminBox .tabs") || $(".tabs");
    if (!adminBox || !tabs) return false;
    if (document.getElementById("nzStuCount")) return true;

    injectCss();
    var bar = mk("div", "");
    bar.id = "nzStuCount";
    bar.setAttribute("role", "status");
    bar.setAttribute("aria-live", "polite");

    bar.appendChild(mk("span", "nz-stu-ico", "👥"));
    bar.appendChild(mk("span", "nz-stu-lbl", "عدد الطلاب"));
    var num = mk("span", "nz-stu-num", "…");
    bar.appendChild(num);

    var btn = mk("button", "nz-stu-btn", "تحديث");
    btn.type = "button";
    btn.title = "تحديث عدد الطلاب";
    btn.addEventListener("click", function () { refreshCount(true); });
    bar.appendChild(btn);

    tabs.insertAdjacentElement("afterend", bar);
    return true;
  }

  // العدد مبيتطلبش غير لما المشرف يدخل فعلاً (قبل كده الصندوق مخفي)
  function watchAdmin() {
    var adminBox = document.getElementById("adminBox");
    if (!adminBox || adminBox.__nzAdminWatched) return;
    adminBox.__nzAdminWatched = true;
    var wasHidden = adminBox.classList.contains("hidden");
    try {
      new MutationObserver(function () {
        var hidden = adminBox.classList.contains("hidden");
        if (wasHidden && !hidden) refreshCount(false);
        wasHidden = hidden;
      }).observe(adminBox, { attributes: true, attributeFilter: ["class"] });
    } catch (e) {}
    if (!wasHidden) refreshCount(false);
  }

  function watchRows() {
    var tbody = document.getElementById("studentRows");
    if (!tbody || tbody.__nzWatched) return;
    tbody.__nzWatched = true;
    var t = null;
    try {
      new MutationObserver(function () {
        clearTimeout(t);
        t = setTimeout(function () { refreshCount(false); }, 250);
      }).observe(tbody, { childList: true });
    } catch (e) {}
  }

  /* ==================== 2) تصفير كلمة السر ==================== */
  var box = null, lastFocus = null;

  function onEsc(e) { if (e.key === "Escape" && box) closeDialog(); }

  function closeDialog() {
    if (!box) return;
    document.removeEventListener("keydown", onEsc);
    box.remove();
    box = null;
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
    lastFocus = null;
  }

  function genPin() {
    var n = "";
    for (var i = 0; i < PIN_MIN; i++) n += Math.floor(Math.random() * 10);
    return n;
  }

  function openReset(s) {
    if (box) return;
    if (!s || !s.id) return;
    injectCss();
    lastFocus = document.activeElement;

    box = mk("div", "nz-pw-ov");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", "تصفير كلمة السر");

    var card = mk("div", "nz-pw-card");
    card.appendChild(mk("h3", "", "🔑 تصفير كلمة السر"));

    var who = s.name ? s.name : (s.email || "الطالب");
    var sub = mk("p", "nz-pw-sub", who + (s.email ? " · " + s.email : ""));
    card.appendChild(sub);
    card.appendChild(mk("p", "nz-pw-warn", "الرقم السري القديم هيبقى مش شغال بعد التصفير. الرقم الجديد ده هو اللي الطالب هيدخل بيه."));

    var lbl = mk("label", "nz-pw-lbl", "الرقم السري الجديد");
    lbl.setAttribute("for", "nzPwInput");
    card.appendChild(lbl);

    var row = mk("div", "nz-pw-row");
    var input = document.createElement("input");
    input.id = "nzPwInput";
    input.type = "text";
    input.inputMode = "numeric";
    input.autocomplete = "off";
    input.maxLength = PIN_MAX;
    input.dir = "ltr";
    input.placeholder = "••••••";
    row.appendChild(input);

    var gen = mk("button", "nz-pw-gen", "توليد");
    gen.type = "button";
    gen.addEventListener("click", function () {
      input.value = genPin();
      err.textContent = "";
      input.focus();
    });
    row.appendChild(gen);
    card.appendChild(row);

    card.appendChild(mk("p", "nz-pw-hint", "أرقام إنجليزي بس، من " + PIN_MIN + " لـ " + PIN_MAX + " رقم — نفس شروط دخول الطالب."));

    var err = mk("p", "nz-pw-err");
    err.setAttribute("role", "alert");
    card.appendChild(err);

    var actions = mk("div", "nz-pw-actions");
    var ok = mk("button", "nz-pw-ok", "تصفير كلمة السر");
    ok.type = "button";
    var cancel = mk("button", "nz-pw-cancel", "إلغاء");
    cancel.type = "button";
    actions.appendChild(ok);
    actions.appendChild(cancel);
    card.appendChild(actions);

    box.appendChild(card);
    document.body.appendChild(box);

    cancel.addEventListener("click", closeDialog);
    box.addEventListener("click", function (e) { if (e.target === box) closeDialog(); });
    document.addEventListener("keydown", onEsc);
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); ok.click(); } });
    input.addEventListener("input", function () { err.textContent = ""; });

    ok.addEventListener("click", async function () {
      if (ok.disabled) return;
      var pin = normPin(input.value);
      var bad = pinProblem(pin);
      if (bad) { err.textContent = bad; input.focus(); return; }
      if (typeof window.callFn !== "function") { err.textContent = "الصفحة لسه محمّلة. اعمل تحديث وجرب تاني."; return; }

      ok.disabled = true;
      cancel.disabled = true;
      var old = ok.textContent;
      ok.textContent = "بيتصفر...";
      err.textContent = "";
      try {
        await window.callFn({ action: "reset_password", user_id: s.id, password: pin });
        showDone(card, pin, who);
      } catch (e) {
        err.textContent = "تعذر تصفير كلمة السر: " + ((e && e.message) || e);
        ok.disabled = false;
        cancel.disabled = false;
        ok.textContent = old;
        input.focus();
      }
    });

    input.focus();
  }

  function showDone(card, pin, who) {
    card.innerHTML = "";
    card.appendChild(mk("h3", "", "✅ تم تصفير كلمة السر"));
    var note = mk("div", "nz-pw-done");
    note.appendChild(document.createTextNode("الرقم الجديد لـ " + who + ":"));
    note.appendChild(mk("span", "nz-pw-pin", pin));
    note.appendChild(document.createTextNode("ادي الطالب الرقم ده، وهيدخل بيه على طول."));
    card.appendChild(note);
    var close = mk("button", "nz-pw-close", "إغلاق");
    close.type = "button";
    close.addEventListener("click", closeDialog);
    card.appendChild(close);
    close.focus();
  }

  /* ==================== تشغيل ==================== */
  function boot() {
    if (buildCount()) { watchAdmin(); watchRows(); return true; }
    var tries = 0;
    var t = setInterval(function () {
      if (buildCount()) { watchAdmin(); watchRows(); clearInterval(t); return; }
      if (++tries > POLL_TRIES) clearInterval(t);
    }, POLL_MS);
    return false;
  }

  window.nzResetPassword = openReset;
  window.nzStudentCount = { refresh: function () { return refreshCount(true); } };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  setInterval(function () {
    if (document.visibilityState !== "visible") return;
    var adminBox = document.getElementById("adminBox");
    if (!adminBox || adminBox.classList.contains("hidden")) return;
    refreshCount(true);
  }, COUNT_EVERY_MS);
})();
