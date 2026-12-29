/* nwzaker extras: تفاعل أسلس (رد فعل فوري، انتقال ناعم بين الصفحات، هيكل عظمي وقت التحميل، سكرول ناعم) + آلة حاسبة + وضع داكن اختياري + تنقل سفلي + إحصائيات وتقسيم المواد + حلقة النتيجة + شريط تقدم + مؤقت أحمر + كونفيتي + دوال مشتركة للمذاكرة والألعاب.
   ملف إضافي بس، مبيغيّرش منطق الدخول ولا الصفوف ولا الامتحانات. */
(function () {
  // ===== إعدادات (غيّرها هنا من غير SQL) =====
  var CALC_ENABLED = true;                 // false = تقفل الآلة الحاسبة في كل الموقع
  var CALC_IN_EXAMS = true;                // false = تقفلها في صفحة الامتحان
  var NO_CALC_TITLE_WORDS = [];            // كلمات في عنوان الامتحان تقفل الحاسبة فيه، مثال: ["إملاء","قراءة"]
  // =========================================
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var isExamPage = /questions\.html|login\.html/.test(location.pathname);
  // ===================== تفاعل أسلس (إضافات) =====================
  // كل حاجة هنا زيادة على اللي فوق: مفيش أي تغيير في منطق الدخول ولا الصفوف ولا الامتحانات.
  var RM = false;
  try { RM = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}

  var POLISH_CSS = [
    // لمس فوري: مفيش تأخير 300ms ومفيش وميض أزرق على الموبايل
    "html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}",
    "@media (prefers-reduced-motion: reduce){html{scroll-behavior:auto}}",
    "body{-webkit-tap-highlight-color:transparent}",
    "button,a,.button,.nz-bottom a,.nz-tabs button,.option-button,.quick a,.game-pick button,.mem,.nz-theme{touch-action:manipulation}",
    // رد فعل فوري عند الدوس على أي زرار أو لينك
    "button:not(:disabled):active,.button:active,.nz-bottom a:active,.nz-tabs button:active,.option-button:active,.quick a:active,.game-pick button:active,.mem:active,.nz-theme:active,.nz-calc-btn:active,.speed-opts button:active,.daily-opts button:active{transform:scale(.965)}",
    "button:disabled{cursor:default}",
    // إطار واضح لما تمشي بالكيبورد
    ":focus-visible{outline:3px solid #14b8a6;outline-offset:2px}",
    // ستارة الخروج عند التنقل بين الصفحات
    ".nz-curtain{position:fixed;inset:0;z-index:2147483000;pointer-events:none;opacity:0;background:#f3f7f6;transition:opacity .16s ease}",
    "html.nz-dark .nz-curtain{background:#0b1513}",
    ".nz-curtain.nz-on{opacity:1}",
    // هيكل عظمي بدل ما الصفحة تبقى فاضية وتنط
    ".nz-skelbox{display:grid;gap:10px;margin:4px 0 16px;max-width:820px}",
    ".nz-skel{height:58px;border-radius:16px;background-color:#e7f0ee;background-image:linear-gradient(90deg,rgba(255,255,255,0) 0%,rgba(255,255,255,.7) 50%,rgba(255,255,255,0) 100%);background-size:220% 100%;background-repeat:no-repeat;animation:nz-shine 1.25s ease-in-out infinite}",
    ".nz-skel.nz-skel-t{height:22px;width:46%}",
    ".nz-skel.nz-skel-s{height:40px;width:70%}",
    "html.nz-dark .nz-skel{background-color:#16292c;background-image:linear-gradient(90deg,rgba(255,255,255,0) 0%,rgba(255,255,255,.07) 50%,rgba(255,255,255,0) 100%)}",
    "@keyframes nz-shine{0%{background-position:120% 0}100%{background-position:-20% 0}}",
    // زرار تثبيت التطبيق
    ".nz-install{position:fixed;z-index:9995;left:50%;transform:translateX(-50%);bottom:18px;display:flex;align-items:center;gap:8px;border:0;border-radius:999px;padding:11px 20px;font:700 14px Cairo,Tahoma,Arial,sans-serif;color:#fff;background:linear-gradient(135deg,#0f766e,#14b8a6);box-shadow:0 10px 26px rgba(15,118,110,.42);cursor:pointer;animation:nz-pop .3s ease both}",
    ".nz-install:active{transform:translateX(-50%) scale(.96)}",
    "@media(max-width:700px){body.nz-hasbottom .nz-install{bottom:74px}}",
    "@keyframes nz-pop{from{opacity:0;transform:translateX(-50%) translateY(10px)}to{opacity:1;transform:translateX(-50%)}}",
    // ظل الهيدر يبان لما تنزل بالصفحة
    ".site-header{transition:box-shadow .2s ease}",
    ".site-header.nz-scrolled{box-shadow:0 8px 24px rgba(0,0,0,.3)}",
    // مساحة محفوظة عشان المحتوى ما ينطش وهو بيحمّل
    "main.page-shell{min-height:58vh}"
  ].join("");

  // الستارة بتتحط بس لو الملف اشتغل قبل أول رسمة للصفحة (مش deferred)، عشان مايبقاش فيه وميض
  var FRESH = document.readyState === "loading";
  var VEIL_CSS = "body::before{content:\"\";position:fixed;inset:0;z-index:2147483000;pointer-events:none;background:#f3f7f6;animation:nz-veil .26s ease forwards}"
    + "html.nz-dark body::before{background:#0b1513}"
    + "@keyframes nz-veil{from{opacity:1}to{opacity:0;visibility:hidden}}"
    + "@media (prefers-reduced-motion: reduce){body::before{content:none}}";

  function nzStyle(css) {
    var s = document.createElement("style"); s.id = "nz-polish"; s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }

  // ---- ستارة الانتقال بين الصفحات ----
  var leaving = false, curtainEl = null;
  function curtain() {
    if (curtainEl && document.body && document.body.contains(curtainEl)) return curtainEl;
    curtainEl = document.createElement("div"); curtainEl.className = "nz-curtain"; curtainEl.setAttribute("aria-hidden", "true");
    (document.body || document.documentElement).appendChild(curtainEl); return curtainEl;
  }
  function fadeOutTo(href) {
    leaving = true;
    var c = curtain();
    requestAnimationFrame(function () {
      c.classList.add("nz-on");
      setTimeout(function () { location.href = href; }, 170);
    });
    setTimeout(function () { location.href = href; }, 700); // أمان لو الأنيميشن ما اشتغلش
  }
  function internalHref(a) {
    var href = a.getAttribute("href"); if (!href) return null;
    if (href.charAt(0) === "#") return null;
    if (/^(mailto:|tel:|javascript:|blob:|data:)/i.test(href)) return null;
    if (a.target && a.target !== "_self") return null;
    if (a.hasAttribute("download")) return null;
    var u; try { u = new URL(a.href, location.href); } catch (e) { return null; }
    if (u.origin !== location.origin) return null;
    var p = u.pathname;
    if (!/\.html?$/i.test(p) && p.charAt(p.length - 1) !== "/") return null;
    if (u.pathname === location.pathname && u.search === location.search) return null;
    return u.href;
  }
  function bindFade() {
    document.addEventListener("click", function (e) {
      if (leaving || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var t = e.target, a = (t && t.closest) ? t.closest("a[href]") : null;
      if (!a) return;
      var to = internalHref(a); if (!to) return;
      if (RM) return;                       // احترام تقليل الحركة: نروح على طول
      e.preventDefault();
      fadeOutTo(to);
    });
    window.addEventListener("pageshow", function (ev) {
      if (!ev.persisted) return;
      leaving = false;
      if (curtainEl && curtainEl.parentNode) { curtainEl.parentNode.removeChild(curtainEl); curtainEl = null; }
    });
  }

  // ---- هيكل عظمي مكان "جاري التحميل..." ----
  var LOADING = /جاري\s+(ال)?تحميل/;
  function skeletonFor(n) {
    if (!n || !n.parentNode || n.getAttribute("data-nz-skel")) return;
    if (!LOADING.test((n.textContent || "").trim())) return;
    n.setAttribute("data-nz-skel", "1");
    var box = document.createElement("div"); box.className = "nz-skelbox"; box.setAttribute("aria-hidden", "true");
    box.innerHTML = '<div class="nz-skel nz-skel-t"></div><div class="nz-skel"></div><div class="nz-skel"></div><div class="nz-skel nz-skel-s"></div>';
    n.parentNode.insertBefore(box, n.nextSibling);
    var done = false;
    function clear() { if (done) return; done = true; if (box.parentNode) box.parentNode.removeChild(box); mo.disconnect(); }
    var mo = new MutationObserver(function () { if (!LOADING.test((n.textContent || "").trim())) clear(); });
    mo.observe(n, { childList: true, characterData: true, subtree: true });
    setTimeout(clear, 15000);              // عمر أقصى: مايفضلش معلق للأبد
  }
  function watchLoading() {
    var list = [].slice.call(document.querySelectorAll(".notice, #statusMessage"));
    list.forEach(skeletonFor);
  }

  // ---- ظل الهيدر عند النزول ----
  function bindHeaderShadow() {
    var hd = $(".site-header"); if (!hd) return;
    var busy = false;
    function sync() { hd.classList.toggle("nz-scrolled", (window.pageYOffset || 0) > 6); busy = false; }
    window.addEventListener("scroll", function () { if (busy) return; busy = true; requestAnimationFrame(sync); }, { passive: true });
    sync();
  }


  // ---- تثبيت الموقع كتطبيق على الموبايل (PWA) ----
  function pwaHead() {
    try {
      var head = document.head || document.documentElement;
      function add(tag, attrs) {
        var el = document.createElement(tag);
        for (var k in attrs) { if (Object.prototype.hasOwnProperty.call(attrs, k)) el.setAttribute(k, attrs[k]); }
        head.appendChild(el);
      }
      if (!$('link[rel="manifest"]')) add("link", { rel: "manifest", href: "manifest.json" });
      if (!$('link[rel="apple-touch-icon"]')) add("link", { rel: "apple-touch-icon", href: "apple-touch-icon.png" });
      if (!$('meta[name="apple-mobile-web-app-capable"]')) {
        add("meta", { name: "apple-mobile-web-app-capable", content: "yes" });
        add("meta", { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" });
        add("meta", { name: "apple-mobile-web-app-title", content: "مذاكرتي" });
        add("meta", { name: "mobile-web-app-capable", content: "yes" });
      }
    } catch (e) {}
  }
  function pwaWorker() {
    try {
      if (location.protocol !== "https:" || !("serviceWorker" in navigator)) return;
      navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(function () {});
    } catch (e) {}
  }
  function pwaInstalled() {
    try {
      if (window.matchMedia && matchMedia("(display-mode: standalone)").matches) return true;
      if (navigator.standalone) return true;
    } catch (e) {}
    return false;
  }
  var installBtn = null, installEv = null;
  function hideInstall() {
    if (installBtn && installBtn.parentNode) installBtn.parentNode.removeChild(installBtn);
    installBtn = null;
  }
  function showInstall() {
    try {
      if (installBtn || pwaInstalled() || isExamPage || !document.body) return;
      var b = document.createElement("button");
      b.type = "button"; b.className = "nz-install";
      b.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 11l5 5 5-5"/><path d="M4 20h16"/></svg><span>ثبّت التطبيق</span>';
      b.addEventListener("click", function () {
        try {
          var ev = installEv; installEv = null;
          if (!ev) { hideInstall(); return; }
          ev.prompt();
          var choice = ev.userChoice;
          if (choice && choice.then) choice.then(hideInstall, hideInstall); else hideInstall();
        } catch (e) { hideInstall(); }
      });
      document.body.appendChild(b); installBtn = b;
    } catch (e) {}
  }
  function pwaInstall() {
    try {
      if (pwaInstalled()) return;
      window.addEventListener("beforeinstallprompt", function (e) {
        try { e.preventDefault(); } catch (x) {}
        installEv = e; showInstall();
      });
      window.addEventListener("appinstalled", function () { installEv = null; hideInstall(); });
    } catch (e) {}
  }


  // ---- اسم الموقع في عنوان التاب ----
  function fixTitle() {
    try {
      var t = document.title || "";
      if (t.indexOf("nwzaker-exam") < 0) return;
      document.title = t.replace(/nwzaker-exam(?!s)/g, "nwzaker-exams");
    } catch (e) {}
  }

  function polishInit() {
    bindFade(); watchLoading(); bindHeaderShadow();
    pwaHead(); pwaWorker(); pwaInstall(); fixTitle();
    try { window.addEventListener("load", fixTitle); } catch (e) {}
    // iOS مايشغّلش :active غير لما يكون فيه مستمع لمس
    document.addEventListener("touchstart", function () {}, { passive: true });
    // أي "جاري التحميل" يظهر بعد كده (تغيير امتحان مثلًا): نراقبه أول 12 ثانية بس
    var again = 0;
    try {
      var mo = new MutationObserver(function () {
        clearTimeout(again);
        again = setTimeout(function () { watchLoading(); }, 120);
      });
      mo.observe(document.body, { childList: true, subtree: true });
      setTimeout(function () { mo.disconnect(); }, 12000);
    } catch (e) {}
  }
  // الستارة والستايل لازم يتحطوا قبل أول رسمة للصفحة، عشان كده بنشغّلهم على طول
  nzStyle(POLISH_CSS);
  if (FRESH && !RM) nzStyle(VEIL_CSS);
  if (document.body) polishInit(); else document.addEventListener("DOMContentLoaded", polishInit);
  // =================== نهاية تفاعل أسلس ===================
  // ---- وضع داكن (اختياري، الافتراضي فاتح) ----
  var root = document.documentElement, MOON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>', SUN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  function setTheme(d) { root.classList.toggle("nz-dark", d); try { localStorage.setItem("nz-theme", d ? "dark" : "light"); } catch (e) {} var b = $(".nz-theme"); if (b) b.innerHTML = d ? SUN : MOON; }
  try { if (localStorage.getItem("nz-theme") === "dark") root.classList.add("nz-dark"); } catch (e) {}
  function addThemeBtn() {
    var host = $(".site-header") || $(".quiz-top .form-actions") || $(".quiz-top");
    var b = document.createElement("button"); b.type = "button"; b.className = "nz-theme"; b.setAttribute("aria-label", "الوضع الداكن");
    b.innerHTML = root.classList.contains("nz-dark") ? SUN : MOON;
    b.addEventListener("click", function () { setTheme(!root.classList.contains("nz-dark")); });
    if (host) host.appendChild(b); else { b.className += " nz-theme-fixed"; document.body.appendChild(b); }
  }
  // ---- تنقل سفلي للموبايل ----
  function addBottomNav() {
    if (isExamPage) return;
    var items = [["index.html", "الرئيسية", '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'], ["study.html", "مذاكرة", '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5"/>'], ["games.html", "ألعاب", '<rect x="3" y="8" width="18" height="10" rx="5"/><path d="M8 11v4M6 13h4M16 12h.01M18 14h.01"/>'], ["videos.html", "فيديوهات", '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9l5 3-5 3z"/>'], ["leaderboard.html", "المتصدرين", '<path d="M7 4h10v4a5 5 0 0 1-10 0z"/><path d="M7 5H4v2a3 3 0 0 0 3 3"/><path d="M17 5h3v2a3 3 0 0 1-3 3"/><path d="M12 13v4"/><path d="M8.5 21h7"/><path d="M10 21v-4h4v4"/>'], ["profile.html", "حسابي", '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>']];
    var cur = (location.pathname.split("/").pop() || "index.html"); if (cur === "") cur = "index.html";
    var n = document.createElement("nav"); n.className = "nz-bottom";
    n.innerHTML = items.map(function (i) { return '<a href="' + i[0] + '"' + (i[0] === cur ? ' class="on"' : "") + '><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + i[2] + "</svg><span>" + i[1] + "</span></a>"; }).join("");
    document.body.appendChild(n); document.body.classList.add("nz-hasbottom");
    document.querySelectorAll(".site-header nav a").forEach(function (a) { if ((a.getAttribute("href") || "") === cur) a.classList.add("nz-here"); });
  }
  // ---- الرئيسية: إحصائيات + تقسيم الامتحانات حسب المادة ----
  var SUBJECTS = [["رياضيات", ["رياضيات", "حساب", "جبر", "هندسة"]], ["دراسات اجتماعية", ["دراسات", "اجتماع", "تاريخ", "جغرافيا"]], ["علوم", ["علوم"]], ["لغة عربية", ["عربي", "عربية", "نحو", "قراءة", "إملاء"]], ["لغة إنجليزية", ["انجليزي", "إنجليزي", "english"]]];
  function subjectOf(t) { t = (t || "").toLowerCase(); for (var i = 0; i < SUBJECTS.length; i++) for (var j = 0; j < SUBJECTS[i][1].length; j++) if (t.indexOf(SUBJECTS[i][1][j]) > -1) return SUBJECTS[i][0]; return "امتحانات أخرى"; }
  function homeEnhance() {
    var list = $("#examList"); if (!list) return;
    var hero = $(".hero");
    var stats = document.createElement("div"); stats.className = "hero-stats";
    stats.innerHTML = '<div><b id="nzS1">-</b><span>امتحان متاح</span></div><div><b id="nzS2">-</b><span>امتحان حليته</span></div><div><b id="nzS3">-</b><span>متوسط درجاتي</span></div>';
    if (hero) hero.appendChild(stats);
    var grouped = false;
    function group() {
      var cards = [].slice.call(list.querySelectorAll(":scope > .exam-card")); if (!cards.length || grouped) return; grouped = true;
      $("#nzS1").textContent = cards.length;
      var map = {}; cards.forEach(function (c) { var k = subjectOf((c.querySelector("h3") || {}).textContent); (map[k] = map[k] || []).push(c); });
      var keys = Object.keys(map); list.classList.add("grouped");
      keys.forEach(function (k) { var sec = document.createElement("section"); sec.className = "subject-sec"; sec.innerHTML = '<h3 class="subject-h"><span>' + k + '</span><em>' + map[k].length + " امتحان</em></h3>"; var g = document.createElement("div"); g.className = "exam-grid"; map[k].forEach(function (c) { g.appendChild(c); }); sec.appendChild(g); list.appendChild(sec); });
    }
    new MutationObserver(group).observe(list, { childList: true }); group();
    (async function () { try { var sb = window.supabaseClient; if (!sb) return; var s = await sb.auth.getSession(); var u = s.data && s.data.session && s.data.session.user; if (!u) return;
      var r = await sb.from("exam_results").select("exam_id,score,total").eq("user_id", u.id); if (r.error || !r.data) return;
      var seen = {}; r.data.forEach(function (x) { seen[String(x.exam_id)] = 1; });
      $("#nzS2").textContent = Object.keys(seen).length; var tot = 0, sc = 0; r.data.forEach(function (x) { tot += +x.total || 0; sc += +x.score || 0; }); $("#nzS3").textContent = tot ? Math.round(sc / tot * 100) + "%" : "-"; } catch (e) {} })();
  }
  // ---- سؤال اليوم (للصف، نفس السؤال لكل طلاب الصف في اليوم) ----
  function cairoDate() { try { return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" }); } catch (e) { return new Date().toISOString().slice(0, 10); } }
  function hash(str) { var h = 5381; for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0; return h; }
  function dailyQuestion() {
    if (!/(^|\/)(index\.html)?$/.test(location.pathname)) return;
    (async function () {
      try {
        var sb = window.supabaseClient; if (!sb) return;
        var s = await sb.auth.getSession(); var u = s.data && s.data.session && s.data.session.user; if (!u) return;
        var today = cairoDate(), key = "daily:" + u.id, st = window.nzData.load(key, {});
        if (st.date === today && st.done) { addDailyPill(null, st); return; }
        var me = window.myGrade ? await window.myGrade() : null, grade = (me && me.grade) || null;
        // مفيش صف معروف؟ منعرضش سؤال اليوم خالص بدل ما نعرض سؤال صف تاني
        if (!grade) return;
        // سؤال اليوم من السيرفر، ومحدد بصف الطالب نفسه
        var r = await sb.rpc("nz_daily_question_v2", { p_grade: grade, p_day: today });
        var q = (!r.error && r.data && r.data.id) ? r.data : null;
        if (!q) {
          // لو الدالة الجديدة لسه مش متعملة: نجيب من امتحانات صفه هو بس
          var ex = await sb.from("exams").select("id").in("grade", [grade, "all"]);
          var ids = (ex && !ex.error && Array.isArray(ex.data)) ? ex.data.map(function (e) { return e.id; }) : [];
          if (!ids.length) return;
          var old = await sb.from("questions").select("question_text, option_a, option_b, option_c, option_d, correct_option, explanation, exam_id").in("exam_id", ids);
          if (old.error || !old.data) return;
          var pool = old.data.filter(function (x) { return x.question_text && ["a", "b", "c", "d"].indexOf(String(x.correct_option).toLowerCase()) > -1 && window.nzData.optionTexts(x).length >= 2; });
          if (!pool.length) return;
          pool.sort(function (a, b) { return a.question_text < b.question_text ? -1 : a.question_text > b.question_text ? 1 : 0; });
          q = pool[hash(today + "|" + grade) % pool.length];
        }
        if (!q || window.nzData.optionTexts(q).length < 2) return;
        var skipped = false; try { skipped = sessionStorage.getItem("nz:dskip") === today; } catch (e) {}
        if (skipped) addDailyPill(q, st); else openDaily(q, st, key, today);
      } catch (e) { /* مفيش مشكلة لو فشل، الموقع يكمل عادي */ }
    })();
  }
  function addDailyPill(q, st) {
    var host = $(".hero-stats") ? $(".hero") : null; if (!host || $(".daily-pill")) return;
    var b = document.createElement("button"); b.type = "button"; b.className = "daily-pill";
    b.innerHTML = q ? "🎯 سؤال اليوم: جاوب" : "✅ جاوبت سؤال اليوم" + (st && st.streak > 1 ? " · " + st.streak + " أيام متتالية" : "");
    if (q) b.addEventListener("click", function () { var key = "daily:" + st.uid; openDaily(q, window.nzData.load(key, {}), key, cairoDate()); }); else b.disabled = true;
    host.appendChild(b);
  }
  function openDaily(q, st, key, today) {
    if ($(".daily-ov")) return; var D = window.nzData, right = String(q.correct_option || "").toLowerCase(), letters = ["a", "b", "c", "d"];
    var ov = document.createElement("div"); ov.className = "daily-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
    var card = document.createElement("div"); card.className = "daily-card";
    card.innerHTML = '<div class="daily-top"><span class="daily-badge">🎯 سؤال اليوم</span><button type="button" class="daily-skip" aria-label="تخطي">تخطي ×</button></div><h2 class="daily-q"></h2><div class="daily-opts"></div><div class="daily-res"></div>';
    $(".daily-q", card).innerHTML = (window.nzBidi || window.esc)(q.question_text);
    var box = $(".daily-opts", card), res = $(".daily-res", card), locked = false;
    function close() { ov.remove(); document.body.style.overflow = ""; }
    function skip() { try { sessionStorage.setItem("nz:dskip", today); } catch (e) {} close(); addDailyPill(q, { uid: key.split(":")[1] }); }
    letters.forEach(function (k) { var t = q["option_" + k]; if (!t) return; var b = document.createElement("button"); b.type = "button"; b.innerHTML = (window.nzBidi || window.esc)(t); b.dataset.k = k;
      b.addEventListener("click", function () {
        if (locked) return;
        locked = true;
        // بنسأل السيرفر: الإجابة الصحيحة مش في المتصفح
        var check = (window.supabaseClient && q.id)
          ? window.supabaseClient.rpc("nz_check_answer", { p_question_id: q.id, p_choice: k })
          : Promise.resolve({ data: { ok: k === right, correct_option: right, explanation: q.explanation || "" } });
        check.then(function (r) {
          var info = (r && r.data) || {};
          var ok = typeof info.ok === "boolean" ? info.ok : (k === right);
          var correct = String(info.correct_option || right || "").toLowerCase();
          var why = String(info.explanation || q.explanation || "").trim();
          b.classList.add(ok ? "right" : "wrong");
          if (!ok) [].forEach.call(box.children, function (x) { if (x.dataset.k === correct) x.classList.add("right"); });
          var prev = new Date(today + "T00:00:00Z"); prev.setUTCDate(prev.getUTCDate() - 1); var y = prev.toISOString().slice(0, 10);
          var streak = (st.date === y ? (st.streak || 0) : 0) + 1; D.save(key, { date: today, done: true, ok: ok, streak: streak, uid: key.split(":")[1] });
          res.innerHTML = '<div class="daily-msg ' + (ok ? "ok" : "no") + '">' + (ok ? "إجابتك صح! 🎉" : "إجابتك غلط، الصح متعلم عليه بالأخضر") + '</div>' + (!ok && why ? '<div class="review-why"><strong>ليه؟ </strong><span class="daily-why"></span></div>' : '') + '<div class="daily-streak">' + streak + ' يوم متتالي 🔥 رجّع بكرة لسؤال جديد</div><button type="button" class="button daily-done">تمام</button>';
          $(".daily-skip", card).style.display = "none"; var dw = $(".daily-why", card); if (dw) dw.textContent = why;
          $(".daily-done", card).addEventListener("click", function () { close(); var p = $(".daily-pill"); if (p) p.remove(); addDailyPill(null, { streak: streak }); });
          if (ok) confetti();
        }).catch(function () { locked = false; });
      }); box.appendChild(b); });
    $(".daily-skip", card).addEventListener("click", skip);
    ov.addEventListener("click", function (e) { if (e.target === ov && !locked) skip(); });
    document.addEventListener("keydown", function esc(e) { if (e.key === "Escape" && document.body.contains(ov) && !locked) { skip(); document.removeEventListener("keydown", esc); } });
    ov.appendChild(card); document.body.appendChild(ov); document.body.style.overflow = "hidden";
  }
  // ---- حلقة النتيجة ----
  function ringFor(res) {
    var m = res.textContent.match(/(\d+)\D+(\d+)/); if (!m || res.className.indexOf("result-score") < 0 || +m[2] <= 0) return;
    var old = $(".nz-ring"); if (old) old.remove(); var pct = Math.round(+m[1] / +m[2] * 100), C = 2 * Math.PI * 52;
    var w = document.createElement("div"); w.className = "nz-ring";
    w.innerHTML = '<svg viewBox="0 0 120 120" width="150" height="150"><circle cx="60" cy="60" r="52" fill="none" stroke="#d3efe9" stroke-width="12"/><circle class="nz-ring-fg" cx="60" cy="60" r="52" fill="none" stroke="' + (pct >= 70 ? "#14b8a6" : pct >= 50 ? "#f59e0b" : "#ef4444") + '" stroke-width="12" stroke-linecap="round" stroke-dasharray="' + C + '" stroke-dashoffset="' + (C * (1 - pct / 100)) + '" style="--c:' + C + '" transform="rotate(-90 60 60)"/></svg><div class="nz-ring-t"><b>' + pct + '%</b><span>' + (pct >= 85 ? "ممتاز 🌟" : pct >= 70 ? "شاطر" : pct >= 50 ? "كويس" : "حاول تاني") + "</span></div>";
    res.parentNode.insertBefore(w, res);
    var ctl = $(".quiz-controls"); if (ctl) ctl.classList.add("nz-done"); var hd = $(".exam-panel-head"); if (hd) hd.classList.add("nz-gone"); var br = $(".nz-bar"); if (br) br.classList.add("nz-gone");
  }
  // ---- بيانات مشتركة ----
  window.nzData = {
    shuffle: function (a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; },
    requireLogin: async function (msgEl) {
      var sb = window.supabaseClient;
      if (!sb) { msgEl.textContent = "راجع إعدادات Supabase في supabase.js."; msgEl.className = "notice error"; return null; }
      var s = await sb.auth.getSession();
      if (!s.data || !s.data.session) { msgEl.innerHTML = 'سجّل دخولك بالاسم والصف الأول. <a href="login.html">دخول الطالب</a>'; return null; }
      return s.data.session.user;
    },
    exams: async function () { var r = await window.supabaseClient.from("exams").select("id, title").order("created_at", { ascending: false }); if (r.error) throw r.error; return r.data || []; },
    questions: async function (examId) {
      // الإجابات بقت بتيجي من دالة على السيرفر (للمسجلين بس) مش من الجدول مباشرة
      var numId = Number(examId);
      var r = await window.supabaseClient.rpc("nz_exam_answers", { p_exam_id: isFinite(numId) ? numId : examId });
      if (!r.error && Array.isArray(r.data)) {
        return r.data.filter(function (q) { return q.question_text && ["a", "b", "c", "d"].indexOf(String(q.correct_option).toLowerCase()) > -1; });
      }
      var old = await window.supabaseClient.from("questions").select("question_text, option_a, option_b, option_c, option_d, correct_option").eq("exam_id", examId).order("created_at", { ascending: true });
      if (old.error) throw old.error; return (old.data || []).filter(function (q) { return q.question_text && ["a", "b", "c", "d"].indexOf(String(q.correct_option).toLowerCase()) > -1; });
    },
    answerText: function (q) { return q["option_" + String(q.correct_option).toLowerCase()] || ""; },
    optionTexts: function (q) { return ["a", "b", "c", "d"].map(function (k) { return q["option_" + k]; }).filter(Boolean); },
    save: function (k, v) { try { localStorage.setItem("nz:" + k, JSON.stringify(v)); } catch (e) {} },
    load: function (k, d) { try { var v = localStorage.getItem("nz:" + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  };
  // ---- شريط التقدم + المؤقت + كونفيتي (صفحة الامتحان) ----
  function examEnhance() {
    var prog = $("#progress"), timer = $("#timer"), res = $("#resultBox"), head = $(".exam-panel-head");
    if (head && prog) {
      var bar = document.createElement("div"); bar.className = "nz-bar"; bar.innerHTML = "<i></i>"; head.parentNode.insertBefore(bar, head.nextSibling);
      var fill = bar.firstChild;
      new MutationObserver(function () { var m = prog.textContent.match(/(\d+)\D+(\d+)/); if (m) fill.style.width = Math.round(m[1] / m[2] * 100) + "%"; else if (!prog.textContent) fill.style.width = "100%"; }).observe(prog, { childList: true, characterData: true, subtree: true });
    }
    if (timer) new MutationObserver(function () { var m = timer.textContent.match(/(\d+):(\d+)/); timer.classList.toggle("nz-low", !!m && (+m[1] * 60 + +m[2]) <= 60); }).observe(timer, { childList: true, characterData: true, subtree: true });
    if (res) new MutationObserver(function () { ringFor(res); var m = res.textContent.match(/(\d+)\D+(\d+)/); if (res.className.indexOf("result-score") > -1 && m && +m[2] > 0 && +m[1] / +m[2] >= 0.7) confetti(); }).observe(res, { childList: true, characterData: true, subtree: true, attributes: true });
  }
  var confettiDone = false;
  function confetti() {
    if (confettiDone || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return; confettiDone = true;
    var c = document.createElement("canvas"); c.className = "nz-confetti"; document.body.appendChild(c);
    var x = c.getContext("2d"), W = c.width = innerWidth, H = c.height = innerHeight, cols = ["#14b8a6", "#fbbf24", "#6366f1", "#f43f5e", "#22c55e"];
    var p = []; for (var i = 0; i < 140; i++) p.push({ x: Math.random() * W, y: -20 - Math.random() * H * .5, r: 4 + Math.random() * 6, c: cols[i % 5], vy: 2 + Math.random() * 4, vx: -2 + Math.random() * 4, a: Math.random() * 6 });
    var t0 = Date.now();
    (function f() { x.clearRect(0, 0, W, H); p.forEach(function (q) { q.x += q.vx; q.y += q.vy; q.a += .15; x.fillStyle = q.c; x.save(); x.translate(q.x, q.y); x.rotate(q.a); x.fillRect(-q.r / 2, -q.r / 2, q.r, q.r * 1.6); x.restore(); });
      if (Date.now() - t0 < 3800) requestAnimationFrame(f); else { c.remove(); setTimeout(function () { confettiDone = false; }, 500); } })();
  }
  // ---- آلة حاسبة ----
  function calcAllowed() {
    if (!CALC_ENABLED) return false;
    if (isExamPage && !CALC_IN_EXAMS) return false;
    var t = ($("#examTitle") || {}).textContent || "";
    return !NO_CALC_TITLE_WORDS.some(function (w) { return w && t.indexOf(w) > -1; });
  }
  function evalExpr(src, deg) {
    var s = src.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/π/g, "(" + Math.PI + ")").replace(/√/g, "sqrt").replace(/٪|%/g, "%");
    var i = 0;
    function peek() { return s[i]; }
    function num() { var m = s.slice(i).match(/^\d*\.?\d+(e[+-]?\d+)?/i); if (!m) throw 0; i += m[0].length; return parseFloat(m[0]); }
    function fact(n) { if (n < 0 || n !== Math.floor(n) || n > 170) throw 0; var r = 1; for (var k = 2; k <= n; k++) r *= k; return r; }
    function prim() {
      var v, ch = peek();
      if (ch === "(") { i++; v = add(); if (peek() !== ")") throw 0; i++; }
      else if (ch === "-") { i++; return -pw(); }
      else if (ch === "+") { i++; return pw(); }
      else if (/[a-z]/.test(ch || "")) { var m = s.slice(i).match(/^[a-z]+/)[0]; i += m.length;
        if (m === "e") v = Math.E; else { if (peek() !== "(") throw 0; i++; var a = add(); if (peek() !== ")") throw 0; i++;
          var r = deg ? a * Math.PI / 180 : a;
          var f = { sin: Math.sin(r), cos: Math.cos(r), tan: Math.tan(r), log: Math.log10(a), ln: Math.log(a), sqrt: Math.sqrt(a) }[m]; if (f === undefined) throw 0; v = f; } }
      else v = num();
      while (peek() === "!") { i++; v = fact(v); }
      while (peek() === "%") { i++; v = v / 100; }
      return v;
    }
    function pw() { var b = prim(); if (peek() === "^") { i++; var e = pw(); return Math.pow(b, e); } return b; }
    function mul() { var v = pw(); for (;;) { var c = peek(); if (c === "*") { i++; v *= pw(); } else if (c === "/") { i++; v /= pw(); } else if (s.slice(i, i + 3) === "mod") { i += 3; v = v % pw(); } else if (c === "(" || /[a-z]/.test(c || "")) { v *= pw(); } else return v; } }
    function add() { var v = mul(); for (;;) { var c = peek(); if (c === "+") { i++; v += mul(); } else if (c === "-") { i++; v -= mul(); } else return v; } }
    var out = add(); if (i < s.length) throw 0; if (!isFinite(out)) throw 0; return out;
  }
  function addCalc() {
    var btn = document.createElement("button"); btn.type = "button"; btn.className = "nz-calc-btn"; btn.setAttribute("aria-label", "آلة حاسبة");
    btn.innerHTML = '<span class="nz-calc-c"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2.5" width="14" height="19" rx="2.5"/><rect x="8" y="5.5" width="8" height="3.5" rx="1"/><path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 17h.01M12 17h.01M15.5 17h.01"/></svg></span><span class="nz-calc-l">حاسبة</span>';
    var p = document.createElement("div"); p.className = "nz-calc"; p.setAttribute("role", "dialog"); p.dir = "ltr";
    var basic = [["C", "c"], ["⌫", "b"], ["%", "%"], ["÷", "o"], ["7"], ["8"], ["9"], ["×", "o"], ["4"], ["5"], ["6"], ["−", "o"], ["1"], ["2"], ["3"], ["+", "o"], ["0"], ["."], ["(", "p"], [")", "p"], ["باقي القسمة", "f", "mod"]];
    var sci = [["sin(", "f"], ["cos(", "f"], ["tan(", "f"], ["log(", "f"], ["ln(", "f"], ["√(", "f"], ["^", "f"], ["!", "f"], ["π", "f"], ["e", "f"]];
    p.innerHTML = '<div class="nz-calc-top"><button type="button" class="nz-mode">علمية</button><button type="button" class="nz-deg">DEG</button><button type="button" class="nz-calc-x" aria-label="إغلاق">×</button></div><div class="nz-hist"></div><input class="nz-disp" inputmode="none" readonly value=""><div class="nz-sci"></div><div class="nz-keys"></div><div class="nz-eq"><button type="button" class="nz-equals">=</button></div>';
    document.body.appendChild(btn); document.body.appendChild(p);
    var disp = $(".nz-disp", p), hist = $(".nz-hist", p), deg = true, expr = "", justEq = false;
    function show() { disp.value = expr || "0"; }
    function press(v) {
      if (justEq && /[\d.(πe]|^(sin|cos|tan|log|ln|√)/.test(v)) expr = ""; justEq = false;
      expr += v; show();
    }
    function mk(host, list) { list.forEach(function (k) { var b = document.createElement("button"); b.type = "button"; b.textContent = k[0]; b.className = "k-" + (k[1] || "n"); b.addEventListener("click", function () {
      if (k[1] === "c") { expr = ""; hist.textContent = ""; show(); } else if (k[1] === "b") { expr = expr.slice(0, -1); show(); } else press(k[2] !== undefined ? k[2] : k[0]); }); host.appendChild(b); }); }
    mk($(".nz-keys", p), basic); mk($(".nz-sci", p), sci);
    $(".nz-equals", p).addEventListener("click", function () { if (!expr) return; try { var r = evalExpr(expr, deg); r = Math.round(r * 1e10) / 1e10; var mp = expr.split("mod"); if (mp.length === 2) { var q = Math.floor(evalExpr(mp[0], deg) / evalExpr(mp[1], deg)); hist.textContent = "خارج القسمة " + q + " · الباقي " + r; } else { hist.textContent = expr + " ="; } expr = String(r); justEq = true; show(); } catch (e) { hist.textContent = expr; disp.value = "خطأ"; expr = ""; } });
    $(".nz-mode", p).addEventListener("click", function () { p.classList.toggle("sci"); this.textContent = p.classList.contains("sci") ? "عادية" : "علمية"; });
    $(".nz-deg", p).addEventListener("click", function () { deg = !deg; this.textContent = deg ? "DEG" : "RAD"; });
    $(".nz-calc-x", p).addEventListener("click", function () { p.classList.remove("open"); });
    btn.addEventListener("click", function () { p.classList.toggle("open"); });
    show();
    // يختفي لو العنوان فيه كلمة ممنوعة (امتحان بدون حاسبة)
    function sync() { var ok = calcAllowed(); btn.style.display = ok ? "" : "none"; if (!ok) p.classList.remove("open"); }
    var et = $("#examTitle"); if (et) new MutationObserver(sync).observe(et, { childList: true, characterData: true, subtree: true });
    sync();
  }
  function init() { addThemeBtn(); addBottomNav(); homeEnhance(); dailyQuestion(); if (isExamPage) examEnhance(); if (CALC_ENABLED) addCalc(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();

/* ---- جرس الإشعارات وشريط الإعلانات ----
   ملف مستقل: nz-notif.js. بيتحمّل هنا عشان يظهر في كل الصفحات اللي فيها extras.js
   من غير ما نلمس أي صفحة. لو الملف مش مرفوع، الصفحة بتكمل عادي. */
(function () {
  try {
    if (window.__nzNotifLoader) return;
    window.__nzNotifLoader = true;
    var s = document.createElement("script");
    s.src = "nz-notif.js";
    s.defer = true;
    s.onerror = function () { console.warn("nz-notif.js مش موجود جنب الصفحة"); };
    (document.head || document.documentElement).appendChild(s);
  } catch (e) {}
})();

/* ---- «تحليلي»: تحليل الأخطاء وخطة المذاكرة ----
   ملف مستقل: nz-analysis.js. بيتحمّل هنا عشان الزرار يظهر في كل الصفحات. */
(function () {
  try {
    if (window.__nzAnalysisLoader) return;
    window.__nzAnalysisLoader = true;
    var s = document.createElement("script");
    s.src = "nz-analysis.js";
    s.defer = true;
    s.onerror = function () { console.warn("nz-analysis.js مش موجود جنب الصفحة"); };
    (document.head || document.documentElement).appendChild(s);
  } catch (e) {}
})();

/* إخفاء الآلة الحاسبة أثناء الامتحان فقط */
(function () {
  try {
    var st = document.createElement('style');
    st.textContent = 'body.nz-in-exam .nz-calc-btn,body.nz-in-exam .nz-calc{display:none!important}';
    document.head.appendChild(st);
    function sync() {
      var q = document.getElementById('quizContent');
      var on = !!(q && !q.classList.contains('hidden'));
      document.body.classList.toggle('nz-in-exam', on);
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', sync);
    } else { sync(); }
    var q = document.getElementById('quizContent');
    if (q && window.MutationObserver) {
      new MutationObserver(sync).observe(q, { attributes: true, attributeFilter: ['class'] });
    }
    window.addEventListener('hashchange', sync);
  } catch (e) {}
})();


/* ===== بحث شامل في المنصة: زرار صغير في الهيدر + خانة بحث بتدوّر على أي حاجة =====
   بيشتغل لوحده على أي صفحة فيها هيدر. مبيغيّرش أي منطق تاني في الموقع. */
(function () {
  if (window.__nzsSearch) return; window.__nzsSearch = 1;
  var p = location.pathname;
  if (/questions\.html|login\.html|admin\.html|result\.html|review\.html/.test(p)) return;
  var nav = document.querySelector("header.site-header nav.form-actions") || document.querySelector("header.site-header nav");
  var hdr = document.querySelector("header.site-header");
  if (!hdr && !nav) return;

  var CSS = [
    ".nzs-btn{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;padding:0;border-radius:999px;border:1.5px solid var(--line,#e1ebe8);background:#fff;color:var(--brand,#0f766e);cursor:pointer;flex:0 0 auto;transition:border-color .15s,background .15s}",
    ".nzs-btn:hover{border-color:var(--brand2,#14b8a6);background:#f0fdfa}",
    ".nzs-ov{position:fixed;inset:0;z-index:2147482000;background:rgba(6,24,22,.55);display:none;align-items:flex-start;justify-content:center;padding:60px 12px 20px}",
    ".nzs-ov.on{display:flex}",
    ".nzs-sheet{width:100%;max-width:560px;background:var(--card,#fff);border-radius:20px;box-shadow:0 24px 60px rgba(6,40,36,.28);overflow:hidden;animation:nzsIn .16s ease both}",
    "@keyframes nzsIn{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}",
    ".nzs-top{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--line,#e1ebe8)}",
    ".nzs-top .nzs-ico{flex:0 0 auto;color:var(--brand,#0f766e);display:inline-flex}",
    ".nzs-in{flex:1;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-size:1rem;color:var(--ink,#14302b);padding:6px 0}",
    ".nzs-x{border:0;background:#eef5f3;color:#5f7a74;width:30px;height:30px;border-radius:999px;font-size:18px;line-height:1;cursor:pointer;flex:0 0 auto}",
    ".nzs-res{max-height:min(60vh,440px);overflow:auto;padding:4px 0 8px}",
    ".nzs-sec{display:flex;align-items:center;justify-content:space-between;padding:10px 16px 5px;font-size:.78rem;font-weight:800;color:var(--muted,#5f7a74)}",
    ".nzs-sec em{font-style:normal;font-weight:700;background:#e6f4f1;color:#0f766e;border-radius:999px;padding:1px 8px}",
    ".nzs-r{display:flex;flex-direction:column;gap:2px;padding:9px 16px;text-decoration:none;color:inherit;border-right:3px solid transparent}",
    ".nzs-r:hover,.nzs-r.on{background:#f0faf8;border-right-color:var(--brand2,#14b8a6)}",
    ".nzs-t{font-weight:700;font-size:.97rem;color:var(--ink,#14302b);line-height:1.5}",
    ".nzs-m{font-size:.78rem;color:var(--muted,#5f7a74)}",
    ".nzs-empty{padding:26px 16px;text-align:center;color:var(--muted,#5f7a74);font-size:.95rem}",
    ".nzs-foot{padding:8px 16px 12px;font-size:.75rem;color:var(--muted,#5f7a74);border-top:1px solid var(--line,#e1ebe8)}",
    ".nz-search,.vid-search{display:none!important}",
    "html.nz-dark .nzs-btn{background:#12211f;border-color:#24413d;color:#5eead4}",
    "html.nz-dark .nzs-sheet{background:#0f2321}",
    "html.nz-dark .nzs-t{color:#e6f4f1}",
    "html.nz-dark .nzs-r:hover,html.nz-dark .nzs-r.on{background:#122e2a}",
    "html.nz-dark .nzs-sec em{background:#123a35;color:#5eead4}",
    "html.nz-dark .nzs-x{background:#17302c;color:#9dbcb6}",
    "@media (max-width:640px){.nzs-btn{width:32px;height:32px;border-color:rgba(255,255,255,.28);background:rgba(255,255,255,.14);color:#fff}}"
  ].join("");
  var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);

  var ICON = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.7-3.7"></path></svg>';

  var btn = document.createElement("button");
  btn.type = "button"; btn.className = "nzs-btn"; btn.setAttribute("aria-label", "بحث");
  btn.innerHTML = ICON;
  (hdr || nav).appendChild(btn);

  var ov = document.createElement("div");
  ov.className = "nzs-ov";
  ov.innerHTML = '<div class="nzs-sheet" role="dialog" aria-modal="true" aria-label="بحث">' +
    '<div class="nzs-top"><span class="nzs-ico">' + ICON + '</span>' +
    '<input class="nzs-in" type="search" autocomplete="off" placeholder="دوّر على أي حاجة: امتحان، فيديو، صفحة…">' +
    '<button class="nzs-x" type="button" aria-label="إغلاق">×</button></div>' +
    '<div class="nzs-res"></div></div>';
  document.body.appendChild(ov);
  var input = ov.querySelector(".nzs-in"), res = ov.querySelector(".nzs-res");

  function norm(t) {
    return String(t == null ? "" : t).normalize("NFKC")
      .replace(/[\u064B-\u0652\u0640]/g, "")
      .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
      .replace(/\s+/g, " ").trim().toLowerCase();
  }
  var SUBJ = [["رياضيات", ["رياضيات", "حساب", "جبر", "هندسة", "math"]],
              ["دراسات اجتماعية", ["دراسات", "اجتماع", "تاريخ", "جغرافيا"]],
              ["علوم", ["علوم", "science"]],
              ["لغة عربية", ["عربي", "عربية", "نحو", "قراءة", "إملاء"]],
              ["لغة إنجليزية", ["انجليزي", "إنجليزي", "english"]],
              ["فرنساوي", ["فرنساوي", "francais"]],
              ["دين", ["دين", "تربية دينية"]]];
  function subjectOf(t) {
    t = String(t || "").toLowerCase();
    for (var i = 0; i < SUBJ.length; i++) for (var j = 0; j < SUBJ[i][1].length; j++) if (t.indexOf(SUBJ[i][1][j]) > -1) return SUBJ[i][0];
    return "";
  }
  function gl(k) { try { return window.gradeLabel ? window.gradeLabel(k) : (k || ""); } catch (e) { return k || ""; } }

  var PAGES = [
    ["الامتحانات", "index.html", "امتحانات امتحان الرئيسية home exams"],
    ["الفيديوهات", "videos.html", "فيديو فيديوهات شرح videos"],
    ["مذاكرة", "study.html", "مذاكرة بطاقات ملخص مراجعة study"],
    ["ألعاب", "games.html", "العاب ألعاب لعب games"],
    ["جدولي", "timetable.html", "جدول جدولي الحصص timetable"],
    ["حسابي", "profile.html", "حسابي ملفي درجاتي نتايجي profile"],
    ["تسجيل الدخول", "login.html", "دخول تسجيل login"]
  ];

  var data = null, loading = null;
  function load() {
    if (loading) return loading;
    var sb = window.supabaseClient;
    data = { exams: [], videos: [] };
    if (!sb) { loading = Promise.resolve(data); return loading; }
    loading = (async function () {
      try { var r = await sb.from("exams").select("id,title,grade").limit(500); data.exams = (r && r.data) || []; } catch (e) {}
      try { var r2 = await sb.from("videos").select("id,title,grade").limit(500); data.videos = (r2 && r2.data) || []; } catch (e) {}
      return data;
    })();
    return loading;
  }

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; }); }

  function paint(q) {
    var nq = norm(q), html = "", total = 0;
    function sec(name, rows) {
      if (!rows.length) return;
      total += rows.length;
      html += '<div class="nzs-sec"><span>' + name + '</span><em>' + rows.length + '</em></div>';
      rows.forEach(function (r) {
        html += '<a class="nzs-r" href="' + r[1] + '"><span class="nzs-t">' + esc(r[0]) + '</span>' +
                (r[2] ? '<span class="nzs-m">' + esc(r[2]) + '</span>' : '') + '</a>';
      });
    }
    if (!nq) {
      sec("الصفحات", PAGES.map(function (x) { return [x[0], x[1], ""]; }));
      res.innerHTML = html + '<div class="nzs-foot">اكتب اسم امتحان أو فيديو أو مادة أو صفحة.</div>';
      return;
    }
    var pages = PAGES.filter(function (x) { return norm(x[0] + " " + x[2]).indexOf(nq) > -1; })
                     .map(function (x) { return [x[0], x[1], "صفحة"]; }).slice(0, 4);
    var ex = [], vd = [];
    (data.exams || []).forEach(function (e) {
      var g = gl(e.grade), s = subjectOf(e.title);
      if (norm([e.title, g, s].join(" ")).indexOf(nq) > -1) {
        ex.push([e.title || "امتحان", "questions.html?exam_id=" + encodeURIComponent(e.id), [g, s].filter(Boolean).join(" · ")]);
      }
    });
    (data.videos || []).forEach(function (v) {
      var g = gl(v.grade), s = subjectOf(v.title);
      if (norm([v.title, g, s].join(" ")).indexOf(nq) > -1) {
        vd.push([v.title || "فيديو", "videos.html?q=" + encodeURIComponent(v.title || ""), [g, s].filter(Boolean).join(" · ")]);
      }
    });
    sec("صفحات", pages);
    sec("امتحانات", ex.slice(0, 8));
    sec("فيديوهات", vd.slice(0, 6));
    if (!total) { res.innerHTML = '<div class="nzs-empty">مفيش حاجة بالاسم ده.</div>'; return; }
    res.innerHTML = html + '<div class="nzs-foot">' + total + ' نتيجة</div>';
  }

  var tmr = null;
  input.addEventListener("input", function () {
    clearTimeout(tmr);
    tmr = setTimeout(function () { load().then(function () { paint(input.value); }); }, 90);
  });
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { var a = res.querySelector(".nzs-r"); if (a) { e.preventDefault(); a.click(); } }
  });

  function open() { ov.classList.add("on"); paint(input.value); load().then(function () { if (input.value) paint(input.value); }); setTimeout(function () { try { input.focus(); } catch (e) {} }, 60); }
  function close() { ov.classList.remove("on"); }
  btn.addEventListener("click", open);
  ov.querySelector(".nzs-x").addEventListener("click", close);
  ov.addEventListener("click", function (e) { if (e.target === ov) close(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
  document.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && e.key === "k") { e.preventDefault(); open(); } });

  // فيديو جاي من نتيجة بحث: يفلتر صفحة الفيديوهات ويروح على الكارت
  var qp = null;
  try { qp = new URLSearchParams(location.search).get("q"); } catch (e) {}
  if (qp && document.querySelectorAll(".video-card").length >= 0 && /videos\.html/.test(p)) {
    var tries = 0;
    var iv = setInterval(function () {
      var cards = document.querySelectorAll(".video-card");
      if (!cards.length) { if (++tries > 40) clearInterval(iv); return; }
      clearInterval(iv);
      var vi = document.getElementById("nzVidSearch");
      if (vi) { vi.value = qp; vi.dispatchEvent(new Event("input", { bubbles: true })); }
      var first = document.querySelector('.video-card:not([style*="display: none"])') || cards[0];
      if (first) { try { first.scrollIntoView({ block: "center" }); } catch (e) { first.scrollIntoView(); } }
    }, 250);
  }
})();
