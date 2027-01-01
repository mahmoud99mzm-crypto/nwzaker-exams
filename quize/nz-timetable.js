/* nz-timetable.js — «جدولي»: كارت «بكرة عندك» في الرئيسية + داتا الجدول من Supabase.
 *
 * ملف مستقل، بيتحمّل في index.html بعد supabase.js و helpers.js.
 * كل حاجة متغلفة بـ try/catch: لو الجدول مش موجود أو الشبكة وقعت، الرئيسية تكمل عادي.
 * كل الكلاسات بادئتها nztt- عشان ميتعارضش مع أي ستايل قديم في الموقع.
 *
 * فيه كمان window.nzTT بنفس الأسماء القديمة (loadAll / saveDay / cardHtml / weekdayOf ...)
 * عشان لو حبيت تستخدم الملف ده في timetable.html بدل النسخة اللي جوه الصفحة.
 */
(function () {
  "use strict";

  if (window.nzTT && window.nzTT.version) return; // متحمّلش مرتين

  var CFG = window.NZTT_CONFIG || {};
  var CONFIG = {
    showGuest: CFG.showGuest !== false,   // كارت للزائر اللي مش داخل (بيدعوه يسجل دخول)
    mount: CFG.mount || "before",         // "before" = فوق قسم الامتحانات | "after-dayband" = تحت سؤال اليوم
    home: CFG.home || "index.html",
    timetable: CFG.timetable || "timetable.html",
    login: CFG.login || "login.html"
  };

  var TABLE = "student_timetable";
  var DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  var MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  var SUBJECTS = ["لغة عربية", "رياضيات", "علوم", "دراسات اجتماعية", "لغة إنجليزية", "تربية دينية", "كمبيوتر", "لغة ثانية"];
  var MAX_PERIODS = 12;
  var FRIDAY = 5, SATURDAY = 6;
  var MISSING_TABLE = /42P01|PGRST205|does not exist|schema cache|could not find the table/i;

  function esc(s) {
    if (window.esc) return window.esc(s);
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function ar(n) { return String(n).replace(/[0-9]/g, function (c) { return "٠١٢٣٤٥٦٧٨٩"[+c]; }); }

  // ===== التواريخ بتوقيت القاهرة =====
  // NZTT_NOW اختياري وبستخدمه الاختبار بس عشان نثبت اليوم.
  function nowDate() { return window.NZTT_NOW ? new Date(window.NZTT_NOW) : new Date(); }

  function cairoYmd(d) {
    var date = d || nowDate();
    try { return date.toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" }); }
    catch (e) { return date.toISOString().slice(0, 10); }
  }
  function ymdParts(ymd) { var p = String(ymd).split("-"); return [+p[0], +p[1] - 1, +p[2]]; }
  function weekdayOf(ymd) {
    var p = ymdParts(ymd);
    return new Date(Date.UTC(p[0], p[1], p[2])).getUTCDay(); // 0 = الأحد ... 6 = السبت
  }
  function addDays(ymd, n) {
    var p = ymdParts(ymd), d = new Date(Date.UTC(p[0], p[1], p[2]));
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function todayYmd() { return cairoYmd(nowDate()); }
  function tomorrowYmd() { return addDays(todayYmd(), 1); }
  function dayLabel(ymd) {
    try {
      var p = ymdParts(ymd);
      return new Date(Date.UTC(p[0], p[1], p[2], 12)).toLocaleDateString("ar-EG", { timeZone: "UTC", day: "numeric", month: "long" });
    } catch (e) { return ""; }
  }
  function monthOf(ymd) { return MONTHS[ymdParts(ymd)[1]] || ""; }
  function dayNumOf(ymd) { return ymdParts(ymd)[2]; }

  // ===== Supabase =====
  async function currentUser() {
    try {
      var sb = window.supabaseClient;
      if (!sb || !sb.auth) return null;
      var s = await sb.auth.getSession();
      return (s && s.data && s.data.session && s.data.session.user) || null;
    } catch (e) { console.warn("nztt: الجلسة مش متاحة", e); return null; }
  }

  // بيرجع { ok:true, days:{0:[...], ...} } أو { ok:false, reason:"auth"|"missing"|"error" }
  async function loadAll() {
    try {
      var sb = window.supabaseClient, user = await currentUser();
      if (!sb || !user) return { ok: false, reason: "auth" };
      var r = await sb.from(TABLE).select("weekday, periods").eq("user_id", user.id);
      if (r && r.error) {
        var text = String(r.error.message || "") + " " + String(r.error.code || "");
        return { ok: false, reason: MISSING_TABLE.test(text) ? "missing" : "error", message: r.error.message || "" };
      }
      var days = {};
      (r && r.data ? r.data : []).forEach(function (row) {
        var w = Number(row.weekday);
        if (w >= 0 && w <= 6) days[w] = Array.isArray(row.periods) ? row.periods.filter(Boolean) : [];
      });
      return { ok: true, days: days, uid: user.id };
    } catch (e) {
      return { ok: false, reason: "error", message: (e && e.message) || "" };
    }
  }

  async function saveDay(weekday, periods) {
    try {
      var sb = window.supabaseClient, user = await currentUser();
      if (!sb || !user) return { ok: false, reason: "auth" };
      var w = Number(weekday);
      if (!(w >= 0 && w <= 6)) return { ok: false, message: "يوم غير معروف" };
      var list = (periods || []).filter(Boolean).slice(0, MAX_PERIODS);
      var r;
      if (!list.length) {
        // يوم فاضي = مفيش صف أصلاً، أنضف من صف فاضي
        r = await sb.from(TABLE).delete().eq("user_id", user.id).eq("weekday", w);
      } else {
        r = await sb.from(TABLE).upsert(
          { user_id: user.id, weekday: w, periods: list, updated_at: new Date().toISOString() },
          { onConflict: "user_id,weekday" }
        );
      }
      if (r && r.error) return { ok: false, message: r.error.message || "" };
      return { ok: true };
    } catch (e) {
      return { ok: false, message: (e && e.message) || "" };
    }
  }

  // ===== نص «بكرة» المشترك =====
  function emptyNote(when) {
    if (when === FRIDAY) return "بكرة الجمعة — مفيش حصص، إجازة 🎉";
    if (when === SATURDAY) return "مفيش حصص بكرة السبت. لو عندك مدرسة، ضيف جدولك.";
    return "مفيش حصص بكرة " + DAYS[when] + ". ضيف جدولك مرة واحدة، وبعدها هقولك كل يوم بكرة عندك إيه.";
  }
  function listText(list) { return list.filter(Boolean).slice(0, MAX_PERIODS).join(" · "); }

  var ICON_CAL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 3v3M16 3v3M3 9.5h18"/><path d="M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01"/></svg>';

  // ===== كارت «بكرة عندك» =====
  function cardHtml(list, when, ymd, opts) {
    var o = opts || {};
    var items = (list || []).filter(Boolean);
    var body;
    if (o.guest) {
      body = '<p class="nztt-note">سجّل دخولك عشان تشوف جدولك وأقولك بكرة عندك إيه.</p>';
    } else if (items.length) {
      body = '<ul class="nztt-list">' + items.map(function (s, i) {
        return '<li class="nztt-item"><b>' + (i + 1) + "</b>" + esc(s) + "</li>";
      }).join("") + "</ul>";
    } else {
      body = '<p class="nztt-note">' + esc(emptyNote(when)) + "</p>";
    }
    var href = o.guest ? CONFIG.login : CONFIG.timetable;
    var label = o.guest ? "دخول الطالب" : (items.length ? "عدّل جدولي" : "ضيف جدولي");
    return '<div class="nztt-head"><span class="nztt-ico">' + ICON_CAL + '</span><h2>بكرة عندك</h2>' +
      '<span class="nztt-when">' + esc(DAYS[when]) + (dayLabel(ymd) ? " · " + esc(dayLabel(ymd)) : "") + "</span></div>" + body +
      '<div class="nztt-go"><a class="button button-small nztt-btn" href="' + esc(href) + '">' + esc(label) + "</a></div>";
  }

  // ===== الستايل (بيتحقن مرة واحدة، ونفس ألوان الرئيسية) =====
  function injectCss() {
    if (document.getElementById("nztt-css")) return;
    var css = [
      "/* كارت «بكرة عندك» في الرئيسية — ألوان الرئيسية نفسها (تركواز/نعناعي) */",
      "body.nz .nztt-home{position:relative;overflow:hidden;margin:16px 0 0;padding:18px 20px 16px;background:#fff;border:1px solid var(--line,#dbe8e4);border-radius:20px;box-shadow:0 18px 34px -34px rgba(8,32,28,.95)}",
      "body.nz .nztt-home::before{content:\"\";position:absolute;inset-block-start:0;inset-inline:0;height:4px;background:linear-gradient(90deg,#34e0c4,#0f766e)}",
      "body.nz .nztt-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}",
      "body.nz .nztt-ico{width:34px;height:34px;flex:none;display:grid;place-items:center;border-radius:11px;background:linear-gradient(135deg,#0f766e,#34e0c4);color:#fff;box-shadow:0 8px 16px -12px rgba(15,118,110,.9)}",
      "body.nz .nztt-ico svg{width:18px;height:18px}",
      "body.nz .nztt-head h2{margin:0;font-size:18px;font-weight:900;letter-spacing:-.4px;color:#08201c}",
      "body.nz .nztt-when{margin-inline-start:auto;font-size:11.5px;font-weight:900;color:#0b5f58;background:#eafffb;border:1px solid #b6e6df;border-radius:99px;padding:4px 11px;white-space:nowrap}",
      "body.nz .nztt-list{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0;padding:0;list-style:none}",
      "body.nz .nztt-item{display:inline-flex;align-items:center;gap:7px;background:linear-gradient(135deg,#eafffb,#d9f3ef);color:#0b5f58;border:1px solid #b6e6df;border-radius:99px;padding:5px 12px;font-weight:800;font-size:13px}",
      "body.nz .nztt-item b{display:inline-flex;align-items:center;justify-content:center;width:19px;height:19px;flex:none;border-radius:7px;background:linear-gradient(135deg,#0f766e,#14b8a6);color:#fff;font-size:11px;font-weight:900}",
      "body.nz .nztt-note{margin:12px 0 0;padding:11px 14px;font-size:13px;line-height:1.75;color:var(--muted,#4e6b66);font-weight:700;text-align:center;background:#f6fbfa;border:1px dashed var(--line,#dbe8e4);border-radius:12px}",
      "body.nz .nztt-go{margin-top:14px;display:flex;gap:10px;flex-wrap:wrap}",
      "body.nz .nztt-btn{display:inline-flex;align-items:center;justify-content:center;padding:10px 16px;border-radius:12px;background:#06201c;color:#34e0c4;font-size:13px;font-weight:900;transition:background .16s,transform .16s}",
      "body.nz .nztt-btn:hover{background:#0a3b34}",
      "body.nz .nztt-btn:active{transform:translateY(1px)}",
      "html.nz-dark .nztt-home{background:#0f1f1c;border-color:#1d3630;box-shadow:none}",
      "html.nz-dark .nztt-head h2{color:#e8f5f1}",
      "html.nz-dark .nztt-when{background:#0f3b37;color:#5eead4;border-color:#1f5a54}",
      "html.nz-dark .nztt-item{background:#0f3b37;color:#5eead4;border-color:#1f5a54}",
      "html.nz-dark .nztt-note{background:#10201f;border-color:#1d3630;color:#8fb0a9}",
      "html.nz-dark .nztt-btn{background:#34e0c4;color:#06201c}",
      "html.nz-dark .nztt-btn:hover{background:#5eead4}",
      "@media(max-width:600px){body.nz .nztt-home{padding:16px}body.nz .nztt-when{margin-inline-start:0}body.nz .nztt-btn{width:100%}}"
    ].join("\n");
    var st = document.createElement("style");
    st.id = "nztt-css";
    st.textContent = css;
    document.head.appendChild(st);
  }

  // ===== مكان الكارت في الرئيسية =====
  // الرئيسية الجديدة (إعادة بناء ٢٨ ديسمبر): <main class="shell"> جواه .dayband و .rail-wrap و section.exams
  // اللي جواها #examSections. مفيش #examList ولا .page-shell خلاص.
  // الكارت مبيتحطش جوه #examSections لأن nz-home.js بيعيد كتابة innerHTML بتاعها، فالتحطيم بيمسحه.
  function slot() {
    var host = document.getElementById("examSections");
    var exams = (host && host.closest ? host.closest("section") : null) || document.querySelector("main.shell > .exams, main.shell .exams");
    var main = document.querySelector("main.shell") || document.querySelector("main");
    return { host: host, exams: exams, main: main };
  }

  function mountCard(card) {
    var s = slot();
    if (document.querySelector(".nztt-home")) return false; // متحطش مرتين
    if (!s.main) return false;                              // مش صفحة رئيسية
    var before = null;
    if (CONFIG.mount === "after-dayband") {
      before = document.querySelector("main.shell .dayband + *") || s.exams || null;
    } else {
      before = s.exams || null;
    }
    if (before && before.parentNode) before.parentNode.insertBefore(card, before);
    else if (s.host && s.host.parentNode) s.host.parentNode.insertBefore(card, s.host);
    else s.main.appendChild(card);
    return true;
  }

  function buildCard(html) {
    var card = document.createElement("section");
    card.className = "nztt-home";
    card.id = "nzttHome";
    card.setAttribute("aria-label", "بكرة عندك");
    card.innerHTML = html;
    return card;
  }

  // ===== سلايد «بكرة عندك إيه؟» في البانر =====
  // النسخة القديمة كانت بتحسب بكرة بتوقيت المتصفح، ولما مفيش حصص كانت بتسكت.
  function paintBannerDate(ymd, wd) {
    var slide = document.querySelector(".slide.s-today");
    if (!slide) return null;
    var figB = slide.querySelector(".date-fig b");
    var figS = slide.querySelector(".date-fig small");
    if (figB) figB.textContent = ar(dayNumOf(ymd));
    if (figS) figS.textContent = DAYS[wd] + " · " + monthOf(ymd);
    return slide;
  }

  function paintBannerText(slide, list, wd) {
    if (!slide) return;
    var lede = slide.querySelector(".lede");
    var cta = slide.querySelector(".hero-cta .btn.primary");
    var items = (list || []).filter(Boolean);
    if (lede) {
      lede.textContent = items.length
        ? "بكرة " + DAYS[wd] + ": " + listText(items)
        : emptyNote(wd);
    }
    if (cta) cta.textContent = items.length ? "عدّل جدولي" : "افتح جدولي";
  }

  // ===== التشغيل =====
  async function boot() {
    var ymd = tomorrowYmd(), wd = weekdayOf(ymd);
    var slide = paintBannerDate(ymd, wd);
    var s = slot();
    if (!s.main) return; // مش الرئيسية: مفيش كارت ومفيش سلايد نعدله

    var user = await currentUser();
    if (!user) {
      // الزائر: منعرضش دعوة تسجيل دخول لو Supabase نفسه مش محمّل (يبقى الموقع مش شغال أصلاً)
      if (CONFIG.showGuest && window.supabaseClient) mountCard(buildCard(cardHtml([], wd, ymd, { guest: true })));
      return;
    }

    var data = await loadAll();
    if (!data.ok) {
      if (data.reason === "missing") console.warn("nztt: جدول student_timetable لسه مش متعمل — شغّل timetable.sql");
      return; // أي مشكلة: منعرضش كارت مكسور، الرئيسية تكمل زي ما هي
    }
    var list = data.days[wd] || [];
    paintBannerText(slide, list, wd);
    mountCard(buildCard(cardHtml(list, wd, ymd)));
  }

  function ready(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }

  window.nzTT = {
    version: "1.1.0",
    TABLE: TABLE,
    DAYS: DAYS,
    MONTHS: MONTHS,
    SUBJECTS: SUBJECTS,
    MAX_PERIODS: MAX_PERIODS,
    esc: esc,
    todayYmd: todayYmd,
    tomorrowYmd: tomorrowYmd,
    weekdayOf: weekdayOf,
    dayLabel: dayLabel,
    currentUser: currentUser,
    loadAll: loadAll,
    saveDay: saveDay,
    cardHtml: cardHtml,
    renderHome: boot
  };

  ready(function () {
    injectCss();
    try {
      var p = boot();
      if (p && p.catch) p.catch(function (e) { console.warn("nztt: التشغيل فشل", e); });
    } catch (e) { console.warn("nztt: التشغيل فشل", e); }
  });
})();
