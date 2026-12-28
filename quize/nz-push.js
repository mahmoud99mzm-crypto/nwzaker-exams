/* ===== nz-push.js — إشعارات push حقيقية (بصوت/اهتزاز على الموبايل) =====
   بيستخدم: sw.js (الـservice worker) + جدول nz_push_subs + دالة push-send.
   المفتاح الخاص مش هنا — المفتاح العام بس في nz-push-config.js. */
(function () {
  var CFG = window.NZ_PUSH || {};
  var CONFIG_KEY = String(CFG.vapidPublicKey || "").trim(); // اختياري — الأساس إننا بنجيب المفتاح من الدالة
  var serverKeyCache = "";
  var SW_URL = "sw.js";
  var listeners = [];

  function supported() {
    return ("serviceWorker" in navigator) && ("PushManager" in window) && ("Notification" in window);
  }
  function isIOS() {
    var ua = navigator.userAgent || "";
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  }
  function standalone() {
    try {
      if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true;
      if (navigator.standalone === true) return true;
    } catch (e) {}
    return false;
  }
  function installedNow() {
    try { if (window.nzInstall && window.nzInstall.installed) return !!window.nzInstall.installed(); } catch (e) {}
    try {
      if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true;
      if (navigator.standalone === true) return true;
    } catch (e) {}
    return false;
  }
  function permission() {
    try { return ("Notification" in window) ? Notification.permission : "unsupported"; }
    catch (e) { return "unsupported"; }
  }
  // مفتاح VAPID بييجي base64url، والمتصفح عايز Uint8Array
  function toBytes(base64) {
    var pad = "=".repeat((4 - (base64.length % 4)) % 4);
    var b64 = (base64 + pad).replace(/-/g, "+").replace(/_/g, "/");
    var raw = atob(b64), arr = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
    return arr;
  }
  function sb() { return window.supabaseClient || null; }
  function projectUrl() {
    var base = String(CFG.supabaseUrl || "").trim();
    if (base) return base.replace(/\/+$/, "");
    var c = sb();
    if (!c) return "";
    var u = c.supabaseUrl || c.restUrl || "";
    return String(u).replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "");
  }
  async function session() {
    var c = sb();
    if (!c || !c.auth) return null;
    try {
      var r = await c.auth.getSession();
      return (r && r.data && r.data.session) || null;
    } catch (e) { return null; }
  }
  async function ready() {
    var reg = await navigator.serviceWorker.register(SW_URL, { scope: "./" });
    try { await navigator.serviceWorker.ready; } catch (e) {}
    return reg;
  }
  async function current() {
    if (!supported()) return null;
    try {
      var reg = await navigator.serviceWorker.getRegistration();
      if (!reg || !reg.pushManager) return null;
      var sub = await reg.pushManager.getSubscription();
      if (sub) return sub;
      // بعد التسجيل الأول الـregistration بيتغيّر لحظة، فبنسأل الـready كمان
      var readyReg = await navigator.serviceWorker.ready;
      sub = await readyReg.pushManager.getSubscription();
      if (sub) return sub;
      await new Promise(function (r) { setTimeout(r, 300); });
      return await readyReg.pushManager.getSubscription();
    } catch (e) { return null; }
  }

  async function save(sub) {
    var c = sb();
    var s = await session();
    if (!c || !s || !s.user) throw new Error("لازم تسجل دخولك الأول عشان تشغّل الإشعارات.");
    var j = (sub && sub.toJSON) ? sub.toJSON() : { endpoint: sub && sub.endpoint, keys: sub && sub.keys };
    var keys = j.keys || {};
    var row = {
      user_id: s.user.id,
      endpoint: sub.endpoint,
      keys: { p256dh: keys.p256dh || "", auth: keys.auth || "" },
      ua: String(navigator.userAgent || "").slice(0, 180)
    };
    var r = await c.from("nz_push_subs").upsert(row, { onConflict: "endpoint" });
    if (r && r.error) throw new Error("تعذر حفظ الاشتراك: " + r.error.message);
    return true;
  }

  async function enable() {
    if (!supported()) throw new Error("المتصفح ده مش بيدعم الإشعارات.");
    var vapidKey = await serverKey();
    var perm = permission();
    if (perm === "denied") throw new Error("الإشعارات مقفولة من إعدادات المتصفح. اسمح بيها وبعدها جرّب تاني.");
    if (perm === "default") {
      perm = await Notification.requestPermission();
    }
    if (perm !== "granted") throw new Error("من غير إذن الإشعارات مينفعش نبعتلك حاجة.");
    var reg = await ready();
    var sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: toBytes(vapidKey)
      });
    }
    await save(sub);
    notify();
    return sub;
  }

  async function disable() {
    var sub = await current();
    var c = sb();
    if (sub && c) {
      try { await c.from("nz_push_subs").delete().eq("endpoint", sub.endpoint); } catch (e) {}
    }
    if (sub) { try { await sub.unsubscribe(); } catch (e) {} }
    notify();
    return true;
  }

  async function state() {
    var configured = !!CONFIG_KEY;
    if (!configured) {
      try { await serverKey(); configured = true; } catch (e) { configured = false; }
    }
    var out = {
      supported: supported(),
      configured: configured,
      ios: isIOS(),
      standalone: standalone(),
      permission: permission(),
      subscribed: false,
      signedIn: !!(await session())
    };
    if (out.supported && out.permission === "granted") {
      var sub = await current();
      out.subscribed = !!sub;
      out.endpoint = sub ? sub.endpoint : "";
    }
    return out;
  }

  async function callFunction(body) {
    var base = projectUrl();
    if (!base) throw new Error("رابط المشروع مش معروف، ظبط supabaseUrl في nz-push-config.js.");
    var s = await session();
    if (!s || !s.access_token) throw new Error("لازم تسجل دخولك الأول.");
    var url = String(CFG.functionUrl || "").trim() || (base + "/functions/v1/push-send");
    var key = (sb() && sb().supabaseKey) || "";
    var res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + s.access_token, "apikey": key },
      body: JSON.stringify(body || {})
    });
    var data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error((data && (data.error || data.message)) || ("السيرفر رفض الطلب (" + res.status + ")"));
    return data || {};
  }

  // المفتاح العام بييجي من الدالة (mode: pubkey) — مفيش أي مفتاح في ملفات الموقع.
  async function serverKey() {
    if (CONFIG_KEY) return CONFIG_KEY;
    if (serverKeyCache) return serverKeyCache;
    var out = await callFunction({ mode: "pubkey" });
    var key = out && out.publicKey ? String(out.publicKey) : "";
    if (!key) throw new Error("السيرفر مارجّعش مفتاح الإشعارات. اتأكد إن دالة push-send منشورة صح.");
    serverKeyCache = key;
    return key;
  }

  // إشعار تجريبي للطالب نفسه — بيروح من السيرفر عشان نختبر الدورة كاملة
  async function sendTest() {
    return callFunction({ mode: "me" });
  }

  function notify() { listeners.forEach(function (f) { try { f(); } catch (e) {} }); }
  function onChange(fn) { if (typeof fn === "function") listeners.push(fn); }

  // لو المتصفح جدّد الاشتراك، بنحفظه تاني
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", function (e) {
      if (e && e.data && e.data.type === "nz-push-resubscribe") {
        enable().catch(function () {});
      }
    });
  }

  window.nzPush = {
    supported: supported, isIOS: isIOS, standalone: standalone,
    permission: permission, state: state,
    enable: enable, disable: disable, sendTest: sendTest, serverKey: serverKey,
    current: current, onChange: onChange
  };

  /* ===== ربط الكارت اللي في «حسابي» ===== */
  function esc(s) { return String(s == null ? "" : s); }
  async function bindUI() {
    var card = document.getElementById("pushCard");
    if (!card || !window.nzPush) return;
    var stateEl = document.getElementById("pushState");
    var msgEl = document.getElementById("pushMsg");
    var onBtn = document.getElementById("pushOn");
    var offBtn = document.getElementById("pushOff");
    var testBtn = document.getElementById("pushTest");
    var helpEl = document.getElementById("pushHelp");
    var busy = false;

    function setMsg(text, kind) {
      if (!msgEl) return;
      msgEl.textContent = text || "";
      msgEl.className = "notice" + (kind ? " " + kind : "");
      msgEl.style.display = text ? "" : "none";
    }
    function help(html) {
      if (!helpEl) return;
      helpEl.innerHTML = html || "";
      helpEl.classList.toggle("hidden", !html);
    }

    async function paint() {
      var st = await state();
      card.setAttribute("data-state", st.subscribed ? "on" : (st.permission === "denied" ? "blocked" : "off"));
      var line = "", helpHtml = "";
      if (!st.supported) {
        line = "المتصفح ده مش بيدعم الإشعارات. جرّب Chrome على أندرويد، أو Safari على الآيفون بعد ما تضيف الموقع للشاشة.";
      } else if (st.ios && !st.standalone) {
        line = "على الآيفون الإشعارات بتشتغل بعد ما تثبّت التطبيق على الشاشة الرئيسية.";
        helpHtml = 'الخطوات في كارت <b>«ثبّت التطبيق»</b> اللي فوق. بعد التثبيت، افتح نزاكر من الأيقونة وارجع هنا وشغّل الإشعارات.';
      } else if (!st.signedIn) {
        line = "سجّل دخولك الأول عشان نربط الإشعارات بحسابك.";
      } else if (st.permission === "denied") {
        line = "الإشعارات مقفولة من إعدادات المتصفح.";
        helpHtml = 'افتح إعدادات الموقع من المتصفح (أيقونة القفل جنب العنوان) → <b>الإشعارات</b> → <b>اسمح</b>، وبعدها ارجع للصفحة دي واعمل تحديث.';
      } else if (st.subscribed) {
        line = "الإشعارات شغالة على الجهاز ده.";
      } else {
        line = "الإشعارات مقفولة. شغّلها عشان يوصلك تنبيه أول ما ينزل حاجة جديدة.";
      }
      if (!st.configured && st.supported && st.signedIn && !st.subscribed) {
        // للمطوّر: التفاصيل في الكونسول. للطالب: سطر بسيط.
        line = "الإشعارات لسه مش جاهزة. جرّب تاني بعد شوية، أو كلّم المطوّر.";
        try { console.warn("nz-push: مفتاح الإشعارات مش راجع من السيرفر — اتأكد إن دالة push-send منشورة، وجداول nz_push_keys و nz_push_subs متعملة (الخطوات في INSTALL.md)."); } catch (e) {}
      }
      // التطبيق متثبت: على الآيفون الإشعارات بقت متاحة بعد التثبيت
      if (st.configured && installedNow() && !st.subscribed && st.supported && st.signedIn && st.permission !== "denied") {
        line = st.ios
          ? "التطبيق متثبت — الإشعارات بقت متاحة على الآيفون. شغّلها دلوقتي."
          : "التطبيق متثبت — شغّل الإشعارات عشان توصلك التنبيهات.";
      }
      if (stateEl) stateEl.textContent = line;
      help(helpHtml);

      var canOn = st.supported && st.signedIn && !st.subscribed && st.permission !== "denied" && !(st.ios && !st.standalone);
      if (onBtn) onBtn.classList.toggle("hidden", !canOn);
      if (offBtn) offBtn.classList.toggle("hidden", !st.subscribed);
      if (testBtn) testBtn.classList.toggle("hidden", !st.subscribed);
    }

    async function run(btn, fn, okText) {
      if (busy) return;
      busy = true;
      var old = btn ? btn.textContent : "";
      if (btn) { btn.disabled = true; btn.textContent = "لحظة..."; }
      var out = null, problem = null;
      try {
        out = await fn();
      } catch (e) {
        problem = (e && e.message) || "حصلت مشكلة. جرّب تاني.";
      }
      busy = false;
      if (btn) { btn.disabled = false; btn.textContent = old; }
      await paint();
      if (problem) setMsg(problem, "error");
      else setMsg(typeof okText === "function" ? okText(out) : okText, "");
    }

    if (onBtn) onBtn.addEventListener("click", function () {
      run(onBtn, function () { return window.nzPush.enable(); }, "تم. الإشعارات شغالة على الجهاز ده، وهتلاقي زرار تجربة تحت.");
    });
    if (offBtn) offBtn.addEventListener("click", function () {
      run(offBtn, function () { return window.nzPush.disable(); }, "اتقفلت. مش هيوصلك إشعارات لحد ما تشغلها تاني.");
    });
    if (testBtn) testBtn.addEventListener("click", function () {
      run(testBtn, function () { return window.nzPush.sendTest(); }, function (out) {
        if (out && out.sent > 0) return "اتبعت. المفروض تشوف إشعار على الشاشة دلوقتي — لو مش ظاهر، شوف إعدادات الإشعارات في المتصفح.";
        return "السيرفر مبعتش حاجة: مفيش اشتراك محفوظ للجهاز ده. دوس «اقفلها» وبعدها «شغّل الإشعارات» تاني.";
      });
    });

    window.nzPush.onChange(function () { paint(); });
    window.addEventListener("nz-install-change", function () { paint(); });
    await paint();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { bindUI(); });
  } else {
    bindUI();
  }
})();
