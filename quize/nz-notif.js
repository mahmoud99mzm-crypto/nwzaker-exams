/* nz-notif.js — إشعارات نزاكر: الجرس + شريط الإعلانات + منطق الإشعارات المشترك.
 *
 * الفكرة: مفيش نسخة تانية من البيانات. الإشعارات بتتحسب من الجداول اللي موجودة
 * أصلاً (exams / videos / exam_results / student_timetable / nz_announcements)،
 * وجدول nz_notifications بيحفظ حاجة واحدة بس: إن الطالب قرا الإشعار.
 * عشان كده مفيش cron ولا دالة على السيرفر ولا خدمة خارجية — أي امتحان أو فيديو
 * جديد بينزل في الجدول بيظهر كإشعار أول ما الطالب يفتح الموقع.
 *
 * بيتحمّل في كل الصفحات من extras.js، وبيستخدم supabase.js + helpers.js اللي قبلّه.
 */
(function () {
  "use strict";
  if (window.nzNotif) return;

  var NOTIF_TABLE = "nz_notifications";
  var ANN_TABLE = "nz_announcements";
  var WINDOW_DAYS = 14;     // الإشعارات الأقدم من كده مش بتظهر (عشان القايمة تفضل مفيدة)
  var MAX_ITEMS = 25;
  var DAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  var MISSING = /42P01|PGRST205|does not exist|schema cache|could not find the table/i;
  var DISMISS_KEY = "nz-ann-dismissed";
  var COUNT_KEY = "nz-bell-count";

  function sb() { return window.supabaseClient || null; }
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) {
    if (window.esc) return window.esc(s);
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function errText(e) { return String((e && e.message) || "") + " " + String((e && e.code) || ""); }

  // ===== تواريخ بتوقيت القاهرة =====
  function cairoYmd(d) {
    var date = d || new Date();
    try { return date.toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" }); }
    catch (e) { return date.toISOString().slice(0, 10); }
  }
  function ymdParts(ymd) { var p = String(ymd).split("-"); return [+p[0], +p[1] - 1, +p[2]]; }
  function addDays(ymd, n) {
    var p = ymdParts(ymd), d = new Date(Date.UTC(p[0], p[1], p[2]));
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function weekdayOf(ymd) { var p = ymdParts(ymd); return new Date(Date.UTC(p[0], p[1], p[2])).getUTCDay(); }
  function dayDate(ymd) {
    try {
      var p = ymdParts(ymd);
      return new Date(Date.UTC(p[0], p[1], p[2], 12)).toLocaleDateString("ar-EG", { timeZone: "UTC", day: "numeric", month: "long" });
    } catch (e) { return ""; }
  }

  // ===== وقت نسبي بالعربي =====
  function mins(n) { return n <= 1 ? "دقيقة" : n === 2 ? "دقيقتين" : n <= 10 ? n + " دقايق" : n + " دقيقة"; }
  function hours(n) { return n <= 1 ? "ساعة" : n === 2 ? "ساعتين" : n <= 10 ? n + " ساعات" : n + " ساعة"; }
  function days(n) { return n === 2 ? "يومين" : n <= 10 ? n + " أيام" : n + " يوم"; }
  function whenDate(iso) {
    try { return new Date(iso).toLocaleDateString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "long" }); }
    catch (e) { return ""; }
  }
  function rel(iso) {
    var t = Date.parse(iso || "");
    if (!t) return "";
    var s = Math.round((Date.now() - t) / 1000);
    if (s < 0) s = 0;
    if (s < 90) return "دلوقتي";
    var m = Math.round(s / 60);
    if (m < 60) return "قبل " + mins(m);
    var h = Math.round(m / 60);
    if (h < 24) return "قبل " + hours(h);
    var d = Math.round(h / 24);
    if (d === 1) return "امبارح";
    if (d < 7) return "قبل " + days(d);
    return whenDate(iso);
  }

  // ===== أيقونات =====
  var PATHS = {
    exam: '<path d="M9 3h6l1 2h3v16H5V5h3z"/><path d="M9 12l2 2 4-4"/>',
    video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9l5 3-5 3z"/>',
    timetable: '<rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 3v3M16 3v3M3 9.5h18"/><path d="M8 13h.01M12 13h.01M16 13h.01"/>',
    result: '<path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3"/><path d="M7 5H4v2a3 3 0 0 0 3 3"/>',
    announcement: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M16 8a5 5 0 0 1 0 8"/>'
  };
  function iconSvg(kind, size) {
    var d = PATHS[kind] || PATHS.announcement;
    return '<svg width="' + (size || 20) + '" height="' + (size || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";
  }

  // ===== الستايل (بيتحقن مرة واحدة) =====
  var CSS =
    ".nz-bell{position:relative;display:flex;align-items:center;justify-content:center;flex:none;width:38px;height:38px;margin-inline-start:6px;border-radius:999px;background:rgba(255,255,255,.14);color:#fff;text-decoration:none;transition:.15s}" +
    ".nz-bell:hover{background:rgba(255,255,255,.28);transform:none}" +
    ".nz-bell:active{transform:scale(.96)}" +
    ".nz-bell-badge{position:absolute;top:-3px;inset-inline-start:-3px;min-width:19px;height:19px;padding:0 5px;border-radius:999px;background:#fbbf24;color:#3b2400;font-family:inherit;font-size:.72rem;font-weight:800;line-height:1;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.28)}" +
    ".nz-bell-badge[hidden]{display:none}" +
    ".nz-ann{display:flex;align-items:flex-start;gap:10px;margin:0 0 18px;padding:12px 14px;border:1px solid #fde68a;border-inline-start:5px solid #f59e0b;border-radius:16px;background:linear-gradient(135deg,#fffbeb,#fef3c7);color:#4a3208;box-shadow:0 6px 18px rgba(180,83,9,.10);animation:nzAnnIn .35s ease both}" +
    ".nz-ann-ic{flex:none;width:32px;height:32px;border-radius:10px;display:grid;place-items:center;background:#f59e0b;color:#fff}" +
    ".nz-ann-tx{flex:1;min-width:0;font-weight:700;font-size:.95rem;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}" +
    ".nz-ann-x{flex:none;width:28px;height:28px;border:0;border-radius:9px;background:rgba(120,53,15,.10);color:#78350f;font-family:inherit;font-size:1.1rem;line-height:1;cursor:pointer;display:grid;place-items:center}" +
    ".nz-ann-x:hover{background:rgba(120,53,15,.2)}" +
    "@keyframes nzAnnIn{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}" +
    "@media(max-width:420px){.nz-bell{width:34px;height:34px}.nz-ann{padding:11px 12px;gap:8px}.nz-ann-tx{font-size:.9rem}}" +
    "@media(prefers-reduced-motion:reduce){.nz-ann{animation:none}.nz-bell{transition:none}}" +
    "html.nz-dark .nz-ann{background:linear-gradient(135deg,#2a2007,#3b2c08);border-color:#5b4408;border-inline-start-color:#f59e0b;color:#fde68a;box-shadow:none}" +
    "html.nz-dark .nz-ann-x{background:rgba(253,230,138,.14);color:#fde68a}" +
    "html.nz-dark .nz-ann-ic{background:#b45309}" +
    ".nzn-list{display:grid;gap:10px;margin:6px 0 0}" +
    ".nzn-item{position:relative;display:flex;align-items:flex-start;gap:12px;padding:14px;border:1px solid var(--line,#e1ebe8);border-radius:16px;background:var(--card,#fff);color:var(--ink,#14302b);text-decoration:none;box-shadow:0 3px 12px rgba(18,60,53,.06);transition:.15s}" +
    ".nzn-item:hover{border-color:var(--brand2,#14b8a6);transform:translateY(-1px);box-shadow:0 8px 20px rgba(18,60,53,.12)}" +
    ".nzn-item:active{transform:scale(.995)}" +
    ".nzn-item.unread{background:linear-gradient(135deg,#f0fdfa,#fff);border-color:#99f6e4;border-inline-start:4px solid var(--brand2,#14b8a6)}" +
    ".nzn-ic{flex:none;width:42px;height:42px;border-radius:13px;display:grid;place-items:center;color:#fff;background:linear-gradient(135deg,#0f766e,#14b8a6)}" +
    ".nzn-ic.video{background:linear-gradient(135deg,#1d4ed8,#3b82f6)}" +
    ".nzn-ic.timetable{background:linear-gradient(135deg,#b45309,#f59e0b)}" +
    ".nzn-ic.result{background:linear-gradient(135deg,#6d28d9,#8b5cf6)}" +
    ".nzn-ic.announcement{background:linear-gradient(135deg,#b45309,#fbbf24)}" +
    ".nzn-tx{flex:1;min-width:0}" +
    ".nzn-head{margin:0;font-weight:800;font-size:1rem;line-height:1.5;overflow-wrap:anywhere}" +
    ".nzn-sub{margin:3px 0 0;color:var(--muted,#5f7a74);font-size:.9rem;line-height:1.55;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}" +
    ".nzn-when{margin:6px 0 0;font-size:.78rem;font-weight:700;color:var(--brand,#0f766e)}" +
    ".nzn-item.read .nzn-when{color:var(--muted,#5f7a74)}" +
    ".nzn-empty{border:1.5px dashed var(--line,#e1ebe8);border-radius:16px;padding:26px 16px;text-align:center;color:var(--muted,#5f7a74);background:var(--card,#fff)}" +
    ".nzn-pill{display:inline-block;background:linear-gradient(135deg,#0f766e,#14b8a6);color:#fff;border-radius:999px;padding:3px 14px;font-size:.85rem;font-weight:800;white-space:nowrap;box-shadow:0 4px 12px rgba(15,118,110,.22)}" +
    ".nzn-pill.muted{background:#d9f3ef;color:#0b5f58;box-shadow:none}" +
    "html.nz-dark .nzn-pill.muted{background:#0f3b37;color:#5eead4}" +
    ".nzn-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:0 0 14px}" +
    ".nzn-hit{outline:3px solid #14b8a6;outline-offset:4px;border-radius:18px}" +
    "@media(max-width:420px){.nzn-item{padding:12px;gap:10px}.nzn-ic{width:38px;height:38px;border-radius:11px}.nzn-head{font-size:.96rem}.nzn-sub{font-size:.86rem}}" +
    "html.nz-dark .nzn-item{background:var(--card);border-color:var(--line)}" +
    "html.nz-dark .nzn-item.unread{background:#0f2a28;border-color:#1f5a54;border-inline-start-color:#14b8a6}" +
    "html.nz-dark .nzn-empty{background:var(--card);border-color:var(--line)}";

  function style() {
    if (document.getElementById("nz-notif-css")) return;
    var st = document.createElement("style");
    st.id = "nz-notif-css";
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  // ===== جمع الإشعارات من الجداول =====
  async function session() {
    var c = sb();
    if (!c) return null;
    try {
      var s = await c.auth.getSession();
      return (s && s.data && s.data.session && s.data.session.user) || null;
    } catch (e) { return null; }
  }

  var annCache = null;
  async function announcements() {
    if (annCache) return annCache;
    annCache = [];
    var c = sb();
    if (!c) return annCache;
    try {
      var r = await c.from(ANN_TABLE).select("id,body,grade,starts_at,ends_at,updated_at").eq("active", true).order("starts_at", { ascending: false }).limit(20);
      if (r.error) return annCache;
      var now = Date.now();
      annCache = (r.data || []).filter(function (a) {
        var s = a.starts_at ? Date.parse(a.starts_at) : 0;
        var e = a.ends_at ? Date.parse(a.ends_at) : 0;
        return (!s || s <= now) && (!e || e > now);
      });
    } catch (e) {}
    return annCache;
  }

  async function collect(uid, grade) {
    var c = sb(), items = [];
    var since = new Date(Date.now() - WINDOW_DAYS * 864e5).toISOString();
    var res = await Promise.all([
      c.from("exams").select("id,title,grade,duration_minutes,created_at").gte("created_at", since).order("created_at", { ascending: false }).limit(40),
      c.from("videos").select("id,title,grade,youtube_url,created_at").gte("created_at", since).order("created_at", { ascending: false }).limit(40),
      c.from("exam_results").select("exam_title,score,total,created_at").eq("user_id", uid).gte("created_at", since).order("created_at", { ascending: false }).limit(40),
      c.from("student_timetable").select("weekday,periods").eq("user_id", uid)
    ]);

    ((res[0] && res[0].data) || []).forEach(function (e) {
      if (grade && e.grade && e.grade !== "all" && e.grade !== grade) return;
      if (!grade && e.grade && e.grade !== "all") return;
      items.push({
        key: "exam:" + e.id, kind: "exam",
        head: e.title || "امتحان جديد",
        sub: "امتحان جديد نزل لصفك" + (e.duration_minutes ? " · " + e.duration_minutes + " دقيقة" : "") + " — ابدأه في أي وقت.",
        link: "questions.html?exam_id=" + encodeURIComponent(e.id),
        at: e.created_at
      });
    });

    ((res[1] && res[1].data) || []).forEach(function (v) {
      if (grade && v.grade && v.grade !== "all" && v.grade !== grade) return;
      if (!grade && v.grade && v.grade !== "all") return;
      var yt = window.youtubeId ? window.youtubeId(v.youtube_url) : null;
      items.push({
        key: "video:" + v.id, kind: "video",
        head: v.title || "فيديو جديد",
        sub: "فيديو شرح جديد نزل لصفك.",
        link: yt ? "videos.html?video=" + yt : "videos.html",
        at: v.created_at
      });
    });

    ((res[2] && res[2].data) || []).forEach(function (x) {
      var total = +x.total || 0, score = +x.score || 0;
      var pct = total ? Math.round(100 * score / total) : 0;
      var word = pct >= 85 ? "تحفة! 🎉" : pct >= 70 ? "شغل حلو 👏" : pct >= 50 ? "كمل كده، إنت أقرب." : "متزعلش، ذاكر وحاول تاني.";
      items.push({
        key: "result:" + (x.exam_title || "") + "|" + x.created_at, kind: "result",
        head: "نتيجة: " + (x.exam_title || "امتحان"),
        sub: "جبت " + score + " من " + total + (total ? " (" + pct + "%)" : "") + " — " + word,
        link: "profile.html",
        at: x.created_at
      });
    });

    try {
      var tomorrow = addDays(cairoYmd(), 1), wd = weekdayOf(tomorrow);
      var rows = (res[3] && res[3].data) || [];
      var row = rows.filter(function (r) { return Number(r.weekday) === wd; })[0];
      var periods = row && Array.isArray(row.periods) ? row.periods.filter(Boolean) : [];
      if (periods.length) {
        items.push({
          key: "tt:" + tomorrow, kind: "timetable",
          head: "بكرة عندك: " + periods.slice(0, 6).join("، ") + (periods.length > 6 ? " وكمان " + (periods.length - 6) : ""),
          sub: DAY_NAMES[wd] + " " + dayDate(tomorrow) + " — من جدولك.",
          link: "timetable.html",
          at: new Date().toISOString()
        });
      }
    } catch (e) {}

    var anns = await announcements();
    anns.forEach(function (a) {
      items.push({
        key: "ann:" + a.id, kind: "announcement",
        head: "إعلان من المنصة",
        sub: a.body || "",
        link: "index.html",
        at: a.starts_at || a.updated_at
      });
    });

    items.sort(function (a, b) { return (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0); });
    return items.slice(0, MAX_ITEMS);
  }

  // ===== تحميل الحالة الكاملة =====
  async function load() {
    var c = sb();
    if (!c) return { ok: false, reason: "config", items: [], unread: 0 };
    var user = await session();
    if (!user) return { ok: false, reason: "auth", items: [], unread: 0 };
    var grade = null;
    try { var me = window.myGrade ? await window.myGrade() : null; grade = me && me.grade ? me.grade : null; } catch (e) {}

    var items = await collect(user.id, grade);
    var read = {}, missing = false;
    if (items.length) {
      try {
        var rr = await c.from(NOTIF_TABLE).select("notif_key").eq("user_id", user.id)
          .not("read_at", "is", null).limit(500);
        if (rr.error) { if (MISSING.test(errText(rr.error))) missing = true; }
        else (rr.data || []).forEach(function (x) { read[x.notif_key] = 1; });
      } catch (e) { if (MISSING.test(errText(e))) missing = true; }
    }
    items.forEach(function (it) { it.read = !!read[it.key]; });
    var unread = items.filter(function (i) { return !i.read; }).length;
    return { ok: !missing, reason: missing ? "missing" : "", items: items, unread: unread, uid: user.id, grade: grade };
  }

  // ===== تعليم كمقروء =====
  async function markRead(list) {
    var c = sb();
    var arr = Array.isArray(list) ? list : (list ? [list] : []);
    if (!c || !arr.length) return false;
    var user = await session();
    if (!user) return false;
    var now = new Date().toISOString();
    var rows = arr.map(function (it) {
      return {
        user_id: user.id, notif_key: it.key, kind: it.kind || "other",
        title: it.head || "", body: it.sub || "", link: it.link || "",
        notif_at: it.at || now, read_at: now
      };
    });
    try {
      var r = await c.from(NOTIF_TABLE).upsert(rows, { onConflict: "user_id,notif_key" });
      if (r.error) { console.warn("nz-notif: تعليم القراءة فشل — " + (r.error.message || "")); return false; }
    } catch (e) { console.warn("nz-notif: تعليم القراءة فشل", e); return false; }
    arr.forEach(function (it) { it.read = true; });
    return true;
  }

  // ===== الجرس =====
  function ensureBell() {
    var header = $(".site-header");
    if (!header) return null;
    var a = $(".nz-bell", header);
    if (a) return a;
    a = document.createElement("a");
    a.className = "nz-bell";
    a.href = "notifications.html";
    a.title = "الإشعارات";
    a.setAttribute("aria-label", "الإشعارات");
    a.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg><span class="nz-bell-badge" hidden></span>';
    header.appendChild(a);
    return a;
  }
  function setBadge(n) {
    var a = ensureBell();
    if (!a) return;
    var b = $(".nz-bell-badge", a);
    n = Math.max(0, n | 0);
    if (n > 0) { b.hidden = false; b.textContent = n > 9 ? "9+" : String(n); }
    else { b.hidden = true; b.textContent = ""; }
    try { localStorage.setItem(COUNT_KEY, String(n)); } catch (e) {}
  }
  function hideBell() { var a = ensureBell(); if (a) a.style.display = "none"; }

  // ===== شريط الإعلانات =====
  function dismissed() {
    try { return JSON.parse(localStorage.getItem(DISMISS_KEY) || "[]") || []; } catch (e) { return []; }
  }
  function dismiss(key) {
    try {
      var d = dismissed(); d.push(key);
      localStorage.setItem(DISMISS_KEY, JSON.stringify(d.slice(-60)));
    } catch (e) {}
  }
  function annKey(a) { return String(a.id) + ":" + String(a.updated_at || a.starts_at || ""); }
  function bannerHost() { return $("main.page-shell") || $("main") || $(".quiz-wrap") || $(".page-shell"); }

  async function renderBanner() {
    try {
      var list = await announcements();
      if (!list.length) return;
      var off = dismissed();
      var next = list.filter(function (a) { return off.indexOf(annKey(a)) < 0; })[0];
      var host = bannerHost();
      if (!next || !host) return;
      if (document.querySelector(".nz-ann")) return;

      var el = document.createElement("div");
      el.className = "nz-ann";
      el.setAttribute("role", "status");
      el.innerHTML = '<span class="nz-ann-ic">' + iconSvg("announcement", 18) + '</span>' +
        '<div class="nz-ann-tx">' + esc(next.body) + '</div>' +
        '<button type="button" class="nz-ann-x" aria-label="إغلاق الإعلان" title="إغلاق">&times;</button>';
      $(".nz-ann-x", el).addEventListener("click", function () {
        dismiss(annKey(next));
        el.remove();
        renderBanner();
      });
      host.insertBefore(el, host.firstChild);
    } catch (e) { console.warn("nz-notif: شريط الإعلان فشل", e); }
  }

  // ===== لينك الفيديو: videos.html?video=XXXXXXXXXXX =====
  function videoDeepLink() {
    if (!/videos\.html$/.test(location.pathname)) return;
    var m = String(location.search || "").match(/[?&]video=([\w-]{11})/);
    if (!m) return;
    var id = m[1], tries = 0;
    var t = setInterval(function () {
      var img = document.querySelector('img[src*="/vi/' + id + '/"]');
      if (img) {
        clearInterval(t);
        var card = img.closest(".video-card") || img.closest("article");
        if (!card) return;
        try { card.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) { card.scrollIntoView(); }
        card.classList.add("nzn-hit");
        var play = card.querySelector(".play");
        if (play) setTimeout(function () { play.click(); }, 450);
      } else if (++tries > 50) { clearInterval(t); }
    }, 200);
  }

  // ===== التشغيل =====
  function boot() {
    style();
    ensureBell();
    videoDeepLink();
    renderBanner();
    if (document.body && document.body.getAttribute("data-nz-page") === "notifications") return;
    var cached = 0;
    try { cached = parseInt(localStorage.getItem(COUNT_KEY) || "0", 10) || 0; } catch (e) {}
    if (cached) setBadge(cached);
    load().then(function (res) {
      if (res.reason === "auth" || res.reason === "config") { hideBell(); return; }
      setBadge(res.unread);
    }).catch(function () {});
  }

  window.nzNotif = {
    load: load, markRead: markRead, announcements: announcements,
    setBadge: setBadge, rel: rel, iconSvg: iconSvg, esc: esc,
    itemHtml: function (it, asLink) {
      var tag = asLink === false ? "div" : "a";
      return "<" + tag + ' class="nzn-item ' + (it.read ? "read" : "unread") + '"' +
        (tag === "a" ? ' href="' + esc(it.link || "#") + '"' : "") + ' data-key="' + esc(it.key) + '">' +
        '<span class="nzn-ic ' + esc(it.kind) + '">' + iconSvg(it.kind, 20) + "</span>" +
        '<span class="nzn-tx"><p class="nzn-head">' + esc(it.head) + "</p>" +
        (it.sub ? '<p class="nzn-sub">' + esc(it.sub) + "</p>" : "") +
        '<p class="nzn-when">' + esc(rel(it.at)) + "</p></span></" + tag + ">";
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
