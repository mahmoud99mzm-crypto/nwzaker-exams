/* ===== nz-install.js — تثبيت التطبيق (PWA) =====
   أندرويد/كروم: beforeinstallprompt + prompt() بضغطة.
   آيفون/سفاري: مفيش حدث تثبيت، فبنعرض خطوتين (مشاركة → إضافة للشاشة الرئيسية).
   لو التطبيق متثبت أصلاً (standalone) أو المتصفح مش بيدعم: الزرار بيختفي. */
(function () {
  var deferred = null, installedFlag = false, listeners = [];

  try { installedFlag = localStorage.getItem("nz_app_installed") === "1"; } catch (e) {}

  function standalone() {
    try {
      if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true;
      if (window.matchMedia && window.matchMedia("(display-mode: fullscreen)").matches) return true;
      if (navigator.standalone === true) return true;
    } catch (e) {}
    return false;
  }
  function isIOS() {
    var ua = navigator.userAgent || "";
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  }
  function installed() { return installedFlag || standalone(); }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    // لو الحدث وصل يبقى التطبيق مش متثبت على المتصفح ده
    installedFlag = false;
    try { localStorage.removeItem("nz_app_installed"); } catch (err) {}
    notify();
  });
  window.addEventListener("appinstalled", function () {
    deferred = null;
    installedFlag = true;
    try { localStorage.setItem("nz_app_installed", "1"); } catch (e) {}
    notify();
  });

  function state() {
    var inst = installed();
    return {
      installed: inst,
      standalone: standalone(),
      ios: isIOS(),
      canPrompt: !!deferred,
      // الزرار بيظهر بس لو فيه طريقة تثبيت حقيقية
      available: !inst && (!!deferred || isIOS())
    };
  }

  async function promptInstall() {
    if (installed()) throw new Error("التطبيق متثبت خلاص.");
    if (!deferred) throw new Error("المتصفح ده مش بيسمح بالتثبيت من الزرار. لو على الآيفون، ضيف الموقع للشاشة الرئيسية من زر المشاركة.");
    var e = deferred;
    deferred = null;
    var choice = "dismissed";
    try {
      e.prompt();
      var r = await e.userChoice;
      choice = (r && r.outcome) || choice;
    } catch (err) {}
    if (choice === "accepted") {
      installedFlag = true;
      try { localStorage.setItem("nz_app_installed", "1"); } catch (err2) {}
    }
    notify();
    return { outcome: choice };
  }

  function onChange(fn) { if (typeof fn === "function") listeners.push(fn); }
  function notify() {
    listeners.forEach(function (f) { try { f(); } catch (e) {} });
    try { window.dispatchEvent(new Event("nz-install-change")); } catch (e) {}
  }

  window.nzInstall = {
    state: state, prompt: promptInstall,
    installed: installed, standalone: standalone, isIOS: isIOS,
    onChange: onChange
  };

  var IOS_STEPS = '<b>خطوتين بس:</b><ol>' +
    '<li>افتح الموقع في <b>Safari</b>، ودوس زر المشاركة <b>↥</b> تحت.</li>' +
    '<li>اختار <b>«إضافة إلى الشاشة الرئيسية»</b>، وبعدها افتح مذاكرتي من الأيقونة اللي على الشاشة.</li></ol>';

  function bindUI() {
    var card = document.getElementById("installCard");
    var mini = document.getElementById("nzInstallMini");
    if (!card && !mini) return;

    var stateEl = document.getElementById("installState");
    var btn = document.getElementById("installBtn");
    var helpEl = document.getElementById("installHelp");
    var msgEl = document.getElementById("installMsg");
    var busy = false;

    function show(el, on) {
      if (!el) return;
      el.classList.toggle("hidden", !on);
      if (on) el.removeAttribute("hidden"); else el.setAttribute("hidden", "");
    }
    function setMsg(text, kind) {
      if (!msgEl) return;
      msgEl.textContent = text || "";
      msgEl.className = "notice" + (kind ? " " + kind : "");
      msgEl.style.display = text ? "" : "none";
    }

    function paint() {
      var st = state();
      // متثبت خلاص → الكارت والزرار بيختفوا تمامًا
      show(card, !st.installed && (st.canPrompt || st.ios));
      show(mini, !st.installed && st.canPrompt);

      if (card && !st.installed) {
        if (st.canPrompt) {
          if (stateEl) stateEl.textContent = "ثبّت مذاكرتي على شاشتك: يفتح أسرع، وبيشتغل من غير متصفح.";
          if (helpEl) { helpEl.innerHTML = ""; helpEl.classList.add("hidden"); helpEl.setAttribute("hidden", ""); }
          show(btn, true);
        } else if (st.ios) {
          if (stateEl) stateEl.textContent = "على الآيفون التثبيت بيتم من Safari في خطوتين.";
          if (helpEl) { helpEl.innerHTML = IOS_STEPS; helpEl.classList.remove("hidden"); helpEl.removeAttribute("hidden"); }
          show(btn, false); // مفيش زرار ميت — الخطوات بس
        }
      }
    }

    if (btn) btn.addEventListener("click", async function () {
      if (busy) return;
      busy = true;
      var old = btn.textContent;
      btn.disabled = true;
      btn.textContent = "لحظة...";
      try {
        var out = await promptInstall();
        if (out && out.outcome === "accepted") {
          setMsg("تمام — التطبيق اتحفظ على شاشتك. افتحه من الأيقونة، ومتنساش تشغّل الإشعارات.", "");
        } else {
          setMsg("مفيش مشكلة، تقدر تثبته في أي وقت من هنا.", "");
        }
      } catch (e) {
        setMsg((e && e.message) || "تعذر التثبيت. جرّب من قايمة المتصفح: «تثبيت التطبيق».", "error");
      } finally {
        busy = false;
        btn.disabled = false;
        btn.textContent = old;
        paint();
      }
    });

    if (mini) mini.addEventListener("click", async function () {
      if (busy) return;
      busy = true;
      var old = mini.textContent;
      try {
        await promptInstall();
      } catch (e) {
        // على الرئيسية مفيش مكان لرسالة طويلة — بنحوّله لصفحة حسابي
        location.href = "profile.html#installCard";
      } finally {
        busy = false;
        mini.textContent = old;
        paint();
      }
    });

    onChange(paint);
    paint();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindUI);
  } else {
    bindUI();
  }
})();
