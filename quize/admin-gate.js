/* nwzaker-exam: بوابة المشرف المخفية.
 *
 * الضغط 3 مرات على اسم الموقع في الهيدر (خلال 1.5 ثانية) بيفتح خانة كلمة سر المشرف.
 * مفيش كلمة سر مكتوبة جوه الملف: الدخول بيتم بنفس حساب المشرف في Supabase Auth،
 * وبعد الدخول بيتأكد إن الحساب ده موجود في جدول admins، وبعدها بيفتح admin.html.
 *
 * ده ملف مستقل: مش بيلمس تسجيل دخول الطالب ولا الدرجات ولا قاعدة البيانات.
 */
(function () {
  "use strict";
  var STORE_KEY = "nzAdminEmail";
  var brand = document.querySelector(".site-header .brand") || document.querySelector(".quiz-top .brand");
  if (!brand) return;

  var here = location.pathname;
  var isSelf = false;
  try {
    isSelf = new URL(brand.getAttribute("href") || "", location.href).pathname === here;
  } catch (e) {
    isSelf = false;
  }

  var box = null, emailRow, emailInput, passInput, errEl, submitBtn, lastFocus = null;

  function injectStyles() {
    if (document.getElementById("nzGateStyles")) return;
    var st = document.createElement("style");
    st.id = "nzGateStyles";
    st.textContent =
      ".nz-brand{touch-action:manipulation;-webkit-user-select:none;user-select:none;cursor:pointer}" +
      ".nz-ov{position:fixed;inset:0;z-index:9999;background:rgba(18,60,53,.55);display:flex;align-items:center;justify-content:center;padding:16px;animation:nzfade .18s ease}" +
      ".nz-card{width:100%;max-width:380px;background:#fff;border-radius:20px;padding:22px;box-shadow:0 24px 60px rgba(0,0,0,.35);border:1px solid #e1ebe8;font-family:Cairo,Tahoma,Arial,sans-serif;direction:rtl;color:#14302b}" +
      ".nz-card h3{margin:0 0 4px;font-size:1.2rem;color:#123c35;display:flex;align-items:center;gap:8px}" +
      ".nz-card p.nz-sub{margin:0 0 14px;color:#5f7a74;font-size:.9rem}" +
      ".nz-field{margin:10px 0}" +
      ".nz-field label{display:block;font-weight:700;margin-bottom:4px;font-size:.92rem}" +
      ".nz-field input{width:100%;padding:10px 12px;border:1.5px solid #e1ebe8;border-radius:10px;font:inherit;background:#fff}" +
      ".nz-field input:focus{outline:none;border-color:#14b8a6;box-shadow:0 0 0 3px rgba(20,184,166,.2)}" +
      ".nz-err{min-height:1.3em;margin:6px 0 0;color:#dc2626;font-size:.88rem;font-weight:700}" +
      ".nz-actions{display:flex;gap:8px;margin-top:12px}" +
      ".nz-actions button{flex:1;border:0;border-radius:12px;padding:11px 14px;font:inherit;font-weight:800;cursor:pointer}" +
      ".nz-ok{background:#0f766e;color:#fff}" +
      ".nz-ok:disabled{opacity:.55;cursor:wait}" +
      ".nz-cancel{background:transparent;color:#0f766e;border:2px solid #0f766e!important}" +
      "@keyframes nzfade{from{opacity:0}to{opacity:1}}";
    document.head.appendChild(st);
  }

  function build() {
    injectStyles();
    box = document.createElement("div");
    box.className = "nz-ov";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", "دخول المشرف");

    var card = document.createElement("div");
    card.className = "nz-card";

    var h = document.createElement("h3");
    h.textContent = "دخول المشرف";
    var sub = document.createElement("p");
    sub.className = "nz-sub";
    sub.textContent = "اكتب بيانات حساب المشرف عشان تفتح اللوحة.";
    card.append(h, sub);

    var remembered = "";
    try { remembered = localStorage.getItem(STORE_KEY) || ""; } catch (e) {}

    emailRow = document.createElement("div");
    emailRow.className = "nz-field";
    var el = document.createElement("label");
    el.textContent = "البريد الإلكتروني";
    el.setAttribute("for", "nzGateEmail");
    emailInput = document.createElement("input");
    emailInput.id = "nzGateEmail";
    emailInput.type = "email";
    emailInput.autocomplete = "username";
    emailInput.dir = "ltr";
    emailRow.append(el, emailInput);
    if (remembered) emailRow.style.display = "none";

    var passRow = document.createElement("div");
    passRow.className = "nz-field";
    var pl = document.createElement("label");
    pl.textContent = "كلمة السر";
    pl.setAttribute("for", "nzGatePass");
    passInput = document.createElement("input");
    passInput.id = "nzGatePass";
    passInput.type = "password";
    passInput.autocomplete = "current-password";
    passRow.append(pl, passInput);

    errEl = document.createElement("p");
    errEl.className = "nz-err";
    errEl.setAttribute("role", "alert");

    var actions = document.createElement("div");
    actions.className = "nz-actions";
    var cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "nz-cancel";
    cancel.textContent = "إلغاء";
    submitBtn = document.createElement("button");
    submitBtn.type = "button";
    submitBtn.className = "nz-ok";
    submitBtn.textContent = "دخول";
    actions.append(submitBtn, cancel);

    card.append(emailRow, passRow, errEl, actions);
    box.append(card);
    document.body.append(box);

    cancel.addEventListener("click", close);
    submitBtn.addEventListener("click", submit);
    passInput.addEventListener("keydown", function (e) { if (e.key === "Enter") submit(); });
    emailInput.addEventListener("keydown", function (e) { if (e.key === "Enter") passInput.focus(); });
    box.addEventListener("click", function (e) { if (e.target === box) close(); });
    document.addEventListener("keydown", onEsc);

    lastFocus = document.activeElement;
    (remembered ? passInput : emailInput).focus();
  }

  function onEsc(e) {
    if (e.key === "Escape" && box) close();
  }

  function close() {
    if (!box) return;
    document.removeEventListener("keydown", onEsc);
    box.remove();
    box = null;
    passInput = null;
    emailInput = null;
    errEl = null;
    submitBtn = null;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function fail(msg) {
    if (errEl) errEl.textContent = msg;
    if (passInput) { passInput.value = ""; passInput.focus(); }
    if (submitBtn) submitBtn.disabled = false;
  }

  async function submit() {
    if (!submitBtn || submitBtn.disabled) return;
    errEl.textContent = "";
    var remembered = "";
    try { remembered = localStorage.getItem(STORE_KEY) || ""; } catch (e) {}
    var email = remembered || (emailInput ? emailInput.value.trim() : "");
    var pass = passInput ? passInput.value : "";
    if (!email) { errEl.textContent = "اكتب بريد المشرف."; return; }
    if (!pass) { errEl.textContent = "اكتب كلمة السر."; return; }
    var sb = window.supabaseClient;
    if (!sb) { errEl.textContent = "راجع إعدادات Supabase في ملف supabase.js."; return; }

    submitBtn.disabled = true;
    submitBtn.textContent = "بيدخل...";
    try {
      var r = await sb.auth.signInWithPassword({ email: email, password: pass });
      if (r.error) { fail("بيانات الدخول غير صحيحة."); submitBtn.textContent = "دخول"; return; }
      var chk = await sb.from("admins").select("user_id").eq("user_id", r.data.session.user.id).maybeSingle();
      if (chk.error || !chk.data) {
        await sb.auth.signOut();
        fail("هذا الحساب ليس مشرفًا.");
        submitBtn.textContent = "دخول";
        return;
      }
      try { localStorage.setItem(STORE_KEY, email); } catch (e) {}
      location.href = "admin.html";
    } catch (e) {
      fail("مش قادر أدخل دلوقتي. جرّب تاني.");
      submitBtn.textContent = "دخول";
    }
  }

  function open() {
    if (box) return;
    build();
  }

  brand.classList.add("nz-brand");
  var count = 0, lastClick = 0, navTimer = null;
  brand.addEventListener("click", function (e) {
    e.preventDefault();
    var now = Date.now();
    if (now - lastClick > 1500) count = 0;
    count += 1;
    lastClick = now;
    if (navTimer) { clearTimeout(navTimer); navTimer = null; }
    if (count >= 3) {
      count = 0;
      open();
      return;
    }
    if (!isSelf) {
      navTimer = setTimeout(function () {
        navTimer = null;
        if (count < 3) location.href = brand.href;
        count = 0;
      }, 420);
    }
  });
})();
