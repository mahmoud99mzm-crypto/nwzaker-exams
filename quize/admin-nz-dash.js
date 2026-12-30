/* admin-nz-dash.js — طبقة «لوحة التحكم» فوق لوحة المشرف.
   بتضيف: كروت الأرقام، رسم بياني للنشاط، جداول ببحث وفلتر وصفحات، تبويب الأسئلة والمراجعة،
   وحالات فاضية واضحة. مفيش أي تغيير في الوظائف: نفس الحفظ/الحذف/التعديل/الشارات/تصفير الباسورد.
   بتحتاج admin.html (النسخة الجديدة) + nz-admin.css + helpers.js + supabase.js. */
(function () {
  "use strict";
  if (window.__nzAdmDash) return;
  window.__nzAdmDash = true;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = window.esc || function (s) { return String(s == null ? "" : s); };
  var fmtDate = window.fmtDate || function (d) { return d ? String(d) : "-"; };
  var gLabel = window.gradeLabel || function (g) { return g || "كل الصفوف"; };
  var gOpts = window.gradeOptions || function () { return ""; };

  var PER = { exams: 8, videos: 8, students: 10, questions: 5, review: 8 };
  var P = { exams: 1, videos: 1, students: 1, questions: 1, review: 1 };
  var C = { exams: [], qcount: {}, videos: [], questions: [] };

  function sb() { return window.supabaseClient; }
  function todayKey(d) {
    d = d || new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }
  function dayKey(iso) { var d = new Date(iso); return isNaN(d) ? "" : todayKey(d); }

  /* ---------- صفحات الجداول ---------- */
  function windowPages(page, pages) {
    var out = [], i;
    if (pages <= 7) { for (i = 1; i <= pages; i++) out.push(i); return out; }
    out.push(1);
    var from = Math.max(2, page - 1), to = Math.min(pages - 1, page + 1);
    if (from > 2) out.push(0);
    for (i = from; i <= to; i++) out.push(i);
    if (to < pages - 1) out.push(0);
    out.push(pages);
    return out;
  }
  function pager(el, total, page, per, onGo) {
    if (!el) return;
    var pages = Math.max(1, Math.ceil(total / per));
    if (total <= per) { el.innerHTML = ""; return; }
    var h = '<button type="button" data-p="' + (page - 1) + '"' + (page <= 1 ? " disabled" : "") + ' aria-label="السابق">&#8250;</button>';
    windowPages(page, pages).forEach(function (p) {
      h += p === 0 ? '<span class="adm-pager-info">…</span>'
        : '<button type="button" data-p="' + p + '" aria-current="' + (p === page) + '">' + p + '</button>';
    });
    h += '<button type="button" data-p="' + (page + 1) + '"' + (page >= pages ? " disabled" : "") + ' aria-label="التالي">&#8249;</button>';
    h += '<span class="adm-pager-info">' + total + " عنصر · صفحة " + page + " من " + pages + "</span>";
    el.innerHTML = h;
    $$("button[data-p]", el).forEach(function (b) {
      b.onclick = function () { var p = Number(b.getAttribute("data-p")); if (p >= 1 && p <= pages && p !== page) onGo(p); };
    });
  }
  function emptyRow(cols, ico, text, sub) {
    return '<tr><td colspan="' + cols + '"><div class="adm-empty"><span class="adm-empty-ico">' + ico + '</span>' + text +
      (sub ? '<span class="adm-empty-sub">' + sub + "</span>" : "") + "</div></td></tr>";
  }

  /* ---------- التبويبات ---------- */
  var LAZY = { questionsTab: function () { loadQuestions(); }, reviewTab: function () { loadReview(); }, studentsTab: function () { if (window.loadStudents) window.loadStudents(); } };
  function goTab(id) {
    $$("#adminBox .tab").forEach(function (t) { t.classList.toggle("active", t.getAttribute("data-tab") === id); });
    $$("#adminBox .tabpane").forEach(function (p) { p.classList.toggle("hidden", p.id !== id); });
    if (LAZY[id]) { try { LAZY[id](); } catch (e) {} }
  }
  function initTabs() {
    var bar = $(".adm-tabs");
    if (!bar) return;
    bar.addEventListener("click", function (e) {
      var b = e.target.closest(".tab");
      if (b && b.getAttribute("data-tab")) goTab(b.getAttribute("data-tab"));
    });
    $$(".adm-head-actions [data-goto]").forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute("data-goto");
        goTab(id);
        var open = b.getAttribute("data-open");
        if (open) { var f = document.getElementById(open); if (f) { f.classList.remove("hidden"); f.scrollIntoView({ behavior: "smooth", block: "start" }); } }
      };
    });
    // ترتيب التبويبات: امتحانات · أسئلة · فيديوهات · مراجعة · إعلانات · بيانات الموقع · طلاب
    var ORDER = ["examsTab", "questionsTab", "videosTab", "reviewTab", "nzAnnTab", "nzSiteTab", "studentsTab"];
    function reorder() {
      var btns = $$(".adm-tabs .tab");
      var changed = false;
      var sorted = btns.slice().sort(function (a, b) {
        var ia = ORDER.indexOf(a.getAttribute("data-tab")), ib = ORDER.indexOf(b.getAttribute("data-tab"));
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      });
      sorted.forEach(function (b, i) { if (btns[i] !== b) changed = true; });
      if (changed) sorted.forEach(function (b) { bar.appendChild(b); });
    }
    if (window.MutationObserver) new MutationObserver(reorder).observe(bar, { childList: true });
    window.__nzAdmReorder = reorder;
    var tries = 0;
    var iv = setInterval(function () { reorder(); if (++tries > 30) clearInterval(iv); }, 300);
    reorder();
  }

  /* ---------- الفلاتر وأزرار الإضافة ---------- */
  function initFilters() {
    [["examGradeFilter"], ["videoGradeFilter"], ["studentGradeFilter"], ["qGradeFilter"]].forEach(function (a) {
      var el = document.getElementById(a[0]);
      if (el) el.innerHTML = gOpts(true, "all");
    });
    var qf = document.getElementById("qExamFilter");
    if (qf) qf.innerHTML = '<option value="all">كل الامتحانات</option>';
  }
  function initForms() {
    var pairs = [["examFormToggle", "examForm"], ["videoFormToggle", "videoForm"]];
    pairs.forEach(function (p) {
      var btn = document.getElementById(p[0]), form = document.getElementById(p[1]);
      if (!btn || !form) return;
      btn.onclick = function () {
        var hidden = form.classList.toggle("hidden");
        btn.textContent = hidden ? (p[1] === "examForm" ? "+ إضافة امتحان" : "+ إضافة فيديو")
          : (p[1] === "examForm" ? "إغلاق النموذج" : "إغلاق النموذج");
        if (!hidden) form.scrollIntoView({ behavior: "smooth", block: "start" });
      };
    });
    var rf = document.getElementById("admRefreshBtn");
    if (rf) rf.onclick = function () { if (window.__nzAdmLoadDash) window.__nzAdmLoadDash(); var s = document.getElementById("refreshStudents"); if (s && !$("#studentsTab").classList.contains("hidden")) s.click(); };
  }

  window.__nzAdmGoTab = goTab;
  window.__nzAdmPager = pager;
  window.__nzAdmEmptyRow = emptyRow;
  window.__nzAdmC = C;
  window.__nzAdmP = P;
  window.__nzAdmPer = PER;

  document.addEventListener("DOMContentLoaded", function () { initTabs(); initFilters(); initForms(); });
  if (document.readyState !== "loading") { initTabs(); initFilters(); initForms(); }
})();

/* ===== كروت الأرقام + الرسم البياني ===== */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function sb() { return window.supabaseClient; }
  function ok(r) { return (r && r.data) ? r.data : []; }
  function setKpi(k, v, sub) {
    var card = $('.adm-kpi[data-kpi="' + k + '"]');
    if (!card) return;
    card.classList.remove("is-loading");
    var b = card.querySelector("b");
    if (b) b.textContent = (v == null || v === "") ? "-" : v;
    var sm = card.querySelector("small");
    if (sm && sub) sm.textContent = sub;
  }
  function dayKey(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function todayKey() { return dayKey(new Date()); }

  function drawChart(results) {
    var box = $("#admChart");
    if (!box) return;
    var days = [], counts = {}, i;
    for (i = 6; i >= 0; i--) {
      var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
      var k = dayKey(d);
      days.push({ key: k, d: d });
      counts[k] = 0;
    }
    (results || []).forEach(function (r) { var k = dayKey(r.created_at); if (k in counts) counts[k]++; });
    var total = days.reduce(function (n, x) { return n + counts[x.key]; }, 0);
    var max = Math.max.apply(null, days.map(function (x) { return counts[x.key]; }).concat([1]));
    if (!total) {
      box.innerHTML = '<div class="adm-empty" style="width:100%;align-self:center;border:0;background:transparent"><span class="adm-empty-ico">📊</span>مفيش محاولات في آخر ٧ أيام<span class="adm-empty-sub">أول ما طالب يسلّم امتحان، الرسم هيتحرك</span></div>';
      return;
    }
    var today = todayKey();
    box.innerHTML = days.map(function (x) {
      var n = counts[x.key], hpx = Math.max(8, Math.round(96 * n / max));
      var label;
      try { label = x.d.toLocaleDateString("ar-EG", { weekday: "short" }); } catch (e) { label = x.key.slice(5); }
      return '<div class="adm-bar' + (x.key === today ? " today" : "") + '" title="' + n + ' محاولة"><b>' + n + '</b><i style="height:' + hpx + 'px"></i><span>' + (x.key === today ? "النهاردة" : label) + "</span></div>";
    }).join("");
  }

  async function loadKpis() {
    var s = sb(); if (!s) return;
    try {
      var res = await Promise.all([
        s.from("students").select("user_id"),
        s.from("exams").select("id"),
        s.from("questions").select("id"),
        s.from("videos").select("id"),
        s.from("exam_results").select("created_at")
      ]);
      var st = ok(res[0]), ex = ok(res[1]), qs = ok(res[2]), vd = ok(res[3]), rs = ok(res[4]);
      setKpi("students", st.length || null, "إجمالي الحسابات");
      setKpi("exams", ex.length, "امتحان منشور");
      setKpi("questions", qs.length, "سؤال في البنك");
      setKpi("videos", vd.length, "فيديو شرح");
      var tk = todayKey();
      var today = rs.filter(function (r) { return dayKey(r.created_at) === tk; }).length;
      setKpi("today", today, rs.length ? ("من إجمالي " + rs.length + " محاولة") : "امتحان اتسلّم النهاردة");
      drawChart(rs);
    } catch (e) {
      ["students", "exams", "questions", "videos", "today"].forEach(function (k) { setKpi(k, null); });
      drawChart([]);
    }
  }

  window.__nzAdmLoadKpis = loadKpis;

  function bootWhenReady() {
    var box = document.getElementById("adminBox");
    if (!box) return;
    function tick() { if (!box.classList.contains("hidden")) { loadKpis(); if (window.__nzAdmLoadDash) window.__nzAdmLoadDash(); } }
    if (window.MutationObserver) new MutationObserver(tick).observe(box, { attributes: true, attributeFilter: ["class"] });
    tick();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootWhenReady); else bootWhenReady();
})();

/* ===== جدول الامتحانات + جدول الفيديوهات ===== */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = window.esc || function (s) { return String(s == null ? "" : s); };
  var fmtDate = window.fmtDate || function (d) { return d ? String(d) : "-"; };
  var gLabel = window.gradeLabel || function (g) { return g || "كل الصفوف"; };
  var gOpts = window.gradeOptions || function () { return ""; };
  var pager = window.__nzAdmPager, emptyRow = window.__nzAdmEmptyRow;
  var C = window.__nzAdmC, P = window.__nzAdmP, PER = window.__nzAdmPer;
  function sb() { return window.supabaseClient; }
  function gmsg(t, ty) { if (window.gmsg) window.gmsg(t, ty); else { var el = document.getElementById("globalMsg"); if (el) { el.textContent = t; el.className = "notice" + (ty ? " " + ty : ""); } } }

  async function loadExams2() {
    var tb = document.getElementById("list");
    if (!tb) return;
    try {
      var r = await sb().from("exams").select("*").order("created_at", { ascending: false });
      if (r.error) throw r.error;
      C.exams = r.data || [];
      var qr = await sb().from("questions").select("exam_id");
      C.qcount = {};
      ((qr && qr.data) || []).forEach(function (q) { C.qcount[q.exam_id] = (C.qcount[q.exam_id] || 0) + 1; });
      P.exams = 1;
      renderExams();
    } catch (e) {
      tb.innerHTML = emptyRow(6, "⚠️", "تعذر تحميل الامتحانات", esc(e.message || ""));
    }
  }

  function renderExams() {
    var tb = document.getElementById("list");
    if (!tb) return;
    var q = ($("#examSearch") && $("#examSearch").value || "").trim().toLowerCase();
    var g = ($("#examGradeFilter") && $("#examGradeFilter").value) || "all";
    var rows = C.exams.filter(function (e) {
      var hitQ = !q || String(e.title || "").toLowerCase().indexOf(q) >= 0 || String(e.description || "").toLowerCase().indexOf(q) >= 0;
      var hitG = g === "all" || !g || e.grade === g;
      return hitQ && hitG;
    });
    var cnt = document.getElementById("examCount");
    if (cnt) cnt.textContent = rows.length + " امتحان";
    if (!rows.length) {
      tb.innerHTML = emptyRow(6, "📝", C.exams.length ? "مفيش امتحان مطابق للبحث" : "لسه مفيش امتحانات", C.exams.length ? "جرّب كلمة تانية أو غيّر الصف" : 'اضغط «+ إضافة امتحان» فوق');
      pager(document.getElementById("examPager"), 0, 1, PER.exams, function () {});
      return;
    }
    var pages = Math.max(1, Math.ceil(rows.length / PER.exams));
    if (P.exams > pages) P.exams = pages;
    var slice = rows.slice((P.exams - 1) * PER.exams, P.exams * PER.exams);
    tb.innerHTML = slice.map(function (e) {
      var n = C.qcount[e.id] || 0;
      return '<tr data-id="' + esc(e.id) + '">' +
        '<td><span class="adm-t-name">' + esc(e.title || "بدون اسم") + "</span>" +
        (e.description ? '<span class="adm-t-sub">' + esc(e.description) + "</span>" : "") + "</td>" +
        '<td><select data-a="grade">' + gOpts(true, e.grade || "all") + "</select></td>" +
        '<td><span class="adm-pill">' + (e.duration_minutes || 0) + " دقيقة</span></td>" +
        '<td><span class="adm-pill">' + (n === 1 ? "سؤال واحد" : n === 2 ? "سؤالين" : n + " أسئلة") + "</span></td>" +
        "<td>" + esc(fmtDate(e.created_at)) + "</td>" +
        '<td><div class="adm-row-actions"><button type="button" class="button button-small button-secondary" data-a="edit">تعديل</button>' +
        '<button type="button" class="button button-small button-danger" data-a="del">حذف</button></div></td></tr>';
    }).join("");
    slice.forEach(function (e, i) {
      var tr = tb.children[i];
      tr.querySelector('[data-a="grade"]').onchange = async function (ev) {
        var r = await sb().from("exams").update({ grade: ev.target.value }).eq("id", e.id);
        r.error ? gmsg(r.error.message, "error") : gmsg("تم تغيير صف الامتحان.", "success");
      };
      tr.querySelector('[data-a="edit"]').onclick = function () {
        if (window.__nzAdmOpenExamEditor) window.__nzAdmOpenExamEditor(e);
      };
      tr.querySelector('[data-a="del"]').onclick = async function () {
        if (!confirm("متأكد تمسح الامتحان وأسئلته؟")) return;
        var qd = await sb().from("questions").delete().eq("exam_id", e.id).select("id");
        if (qd.error) { gmsg("تعذر مسح أسئلة الامتحان: " + qd.error.message + " — الامتحان زي ما هو.", "error"); return; }
        var nq = (qd.data || []).length;
        var r = await sb().from("exams").delete().eq("id", e.id);
        if (r.error) { gmsg("اتمسح " + nq + " سؤال بس الامتحان نفسه مش اتمسح: " + r.error.message, "error"); return; }
        gmsg("اتمسح الامتحان و" + nq + " سؤال.", "success");
        loadExams2();
        if (window.__nzAdmLoadQuestions) window.__nzAdmLoadQuestions();
      };
    });
    pager(document.getElementById("examPager"), rows.length, P.exams, PER.exams, function (p) { P.exams = p; renderExams(); });
  }

  async function loadVideos2() {
    var tb = document.getElementById("videoList");
    if (!tb) return;
    try {
      var r = await sb().from("videos").select("*").order("created_at", { ascending: false });
      if (r.error) throw r.error;
      C.videos = r.data || [];
      P.videos = 1;
      renderVideos();
    } catch (e) {
      tb.innerHTML = emptyRow(6, "⚠️", "تعذر تحميل الفيديوهات", esc(e.message || ""));
    }
  }

  var SUBJECTS = ["عربي", "رياضيات", "علوم", "دراسات", "إنجليزي", "دين", "كمبيوتر"];
  function subjOpts(cur) {
    var v = String(cur || "").trim(), seen = false;
    var html = '<option value="">— المادة —</option>';
    SUBJECTS.forEach(function (s) {
      if (s === v) seen = true;
      html += '<option value="' + esc(s) + '"' + (s === v ? " selected" : "") + ">" + esc(s) + "</option>";
    });
    if (v && !seen) html += '<option value="' + esc(v) + '" selected>' + esc(v) + "</option>";
    return html;
  }

  function renderVideos() {
    var tb = document.getElementById("videoList");
    if (!tb) return;
    var q = ($("#videoSearch") && $("#videoSearch").value || "").trim().toLowerCase();
    var g = ($("#videoGradeFilter") && $("#videoGradeFilter").value) || "all";
    var rows = C.videos.filter(function (v) {
      var hitQ = !q || String(v.title || "").toLowerCase().indexOf(q) >= 0;
      return hitQ && (g === "all" || !g || v.grade === g);
    });
    var cnt = document.getElementById("videoCount");
    if (cnt) cnt.textContent = rows.length + " فيديو";
    if (!rows.length) {
      tb.innerHTML = emptyRow(6, "🎬", C.videos.length ? "مفيش فيديو مطابق للبحث" : "لسه مفيش فيديوهات", C.videos.length ? "جرّب كلمة تانية" : 'اضغط «+ إضافة فيديو» فوق');
      pager(document.getElementById("videoPager"), 0, 1, PER.videos, function () {});
      return;
    }
    var pages = Math.max(1, Math.ceil(rows.length / PER.videos));
    if (P.videos > pages) P.videos = pages;
    var slice = rows.slice((P.videos - 1) * PER.videos, P.videos * PER.videos);
    tb.innerHTML = slice.map(function (v) {
      return '<tr data-id="' + esc(v.id) + '">' +
        '<td><span class="adm-t-name">' + esc(v.title || "بدون عنوان") + "</span>" +
        (v.description ? '<span class="adm-t-sub">' + esc(v.description) + "</span>" : "") + "</td>" +
        '<td><select data-a="vgrade">' + gOpts(true, v.grade || "all") + "</select></td>" +
        '<td><select data-a="vsubj">' + subjOpts(v.subject) + "</select></td>" +
        '<td><a href="' + esc(v.youtube_url || "#") + '" target="_blank" rel="noopener" dir="ltr" style="font-size:12px">فتح الرابط</a></td>' +
        "<td>" + esc(fmtDate(v.created_at)) + "</td>" +
        '<td><div class="adm-row-actions"><button type="button" class="button button-small button-danger" data-a="del">حذف</button></div></td></tr>';
    }).join("");
    slice.forEach(function (v, i) {
      var tr = tb.children[i];
      tr.querySelector('[data-a="vgrade"]').onchange = async function (ev) {
        var r = await sb().from("videos").update({ grade: ev.target.value }).eq("id", v.id);
        r.error ? gmsg(r.error.message, "error") : gmsg("تم تغيير صف الفيديو.", "success");
      };
      var ssel = tr.querySelector('[data-a="vsubj"]');
      if (ssel) ssel.onchange = async function (ev) {
        var r = await sb().from("videos").update({ subject: ev.target.value || null }).eq("id", v.id);
        if (r.error) { gmsg(/subject/i.test(r.error.message || "") ? "عمود المادة لسه مش موجود — شغّل أمر nz_admin_subject_questions.sql الأول." : r.error.message, "error"); return; }
        v.subject = ev.target.value;
        gmsg("اتغيرت مادة الفيديو.", "success");
      };
      tr.querySelector('[data-a="del"]').onclick = async function () {
        if (!confirm("حذف الفيديو؟")) return;
        var r = await sb().from("videos").delete().eq("id", v.id);
        r.error ? gmsg(r.error.message, "error") : loadVideos2();
      };
    });
    pager(document.getElementById("videoPager"), rows.length, P.videos, PER.videos, function (p) { P.videos = p; renderVideos(); });
  }

  var es = document.getElementById("examSearch"), eg = document.getElementById("examGradeFilter");
  if (es) es.addEventListener("input", function () { P.exams = 1; renderExams(); });
  if (eg) eg.addEventListener("change", function () { P.exams = 1; renderExams(); });
  var vs = document.getElementById("videoSearch"), vg = document.getElementById("videoGradeFilter");
  if (vs) vs.addEventListener("input", function () { P.videos = 1; renderVideos(); });
  if (vg) vg.addEventListener("change", function () { P.videos = 1; renderVideos(); });

  window.loadExams = loadExams2;
  window.loadVideos = loadVideos2;
  window.__nzAdmRenderExams = renderExams;
  window.__nzAdmRenderVideos = renderVideos;
  window.__nzAdmLoadDash = function () {
    loadExams2(); loadVideos2();
    if (window.__nzAdmLoadQuestions) window.__nzAdmLoadQuestions();
    if (window.__nzAdmLoadReview) window.__nzAdmLoadReview();
  };
})();

/* ===== جدول الطلاب (بحث + فلتر صف + صفحات) ===== */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = window.esc || function (s) { return String(s == null ? "" : s); };
  var fmtDate = window.fmtDate || function (d) { return d ? String(d) : "-"; };
  var gLabel = window.gradeLabel || function (g) { return g || "-"; };
  var pager = window.__nzAdmPager, emptyRow = window.__nzAdmEmptyRow;
  var P = window.__nzAdmP;

  function pctOf(x) { return x && x.total ? Math.round(100 * x.score / x.total) : 0; }
  function gmsg(t, ty) { var el = document.getElementById("globalMsg"); if (el) { el.textContent = t; el.className = "notice" + (ty ? " " + ty : ""); } }

  function renderStudents2() {
    var tb = document.getElementById("studentRows");
    if (!tb) return;
    var all = (typeof students !== "undefined" && students) || [];
    var res = (typeof resultsAll !== "undefined" && resultsAll) || [];
    var views = (typeof viewsAll !== "undefined" && viewsAll) || [];
    var badges = (typeof badgesAll !== "undefined" && badgesAll) || [];
    var q = ($("#studentSearch") && $("#studentSearch").value || "").trim().toLowerCase();
    var g = ($("#studentGradeFilter") && $("#studentGradeFilter").value) || "all";
    var rows = all.filter(function (s) {
      var hitQ = !q || gLabel(s.grade).toLowerCase().indexOf(q) >= 0 ||
        String(s.email || "").toLowerCase().indexOf(q) >= 0 || String(s.name || "").toLowerCase().indexOf(q) >= 0;
      return hitQ && (g === "all" || !g || s.grade === g);
    });
    var cnt = document.getElementById("studentCount");
    if (cnt) cnt.textContent = rows.length + " طالب";
    if (!rows.length) {
      tb.innerHTML = emptyRow(7, "👥", all.length ? "مفيش طالب مطابق للبحث" : "لسه مفيش طلاب مسجلين", all.length ? "جرّب كلمة تانية أو غيّر الصف" : "أول ما طالب يسجل حساب هيظهر هنا");
      pager(document.getElementById("studentPager"), 0, 1, 10, function () {});
      return;
    }
    var per = 10;
    var pages = Math.max(1, Math.ceil(rows.length / per));
    if (P.students > pages) P.students = pages;
    var slice = rows.slice((P.students - 1) * per, P.students * per);
    tb.innerHTML = slice.map(function (s) {
      var mine = res.filter(function (x) { return x.user_id === s.id; });
      var seen = {};
      views.filter(function (x) { return x.user_id === s.id; }).forEach(function (x) { seen[x.video_id] = 1; });
      var avg = mine.length ? Math.round(mine.reduce(function (n, x) { return n + pctOf(x); }, 0) / mine.length) + "%" : "-";
      var nb = badges.filter(function (x) { return x.user_id === s.id; }).length;
      return '<tr data-id="' + esc(s.id) + '">' +
        '<td><span class="adm-t-name">' + esc(s.name || s.email || "بدون اسم") + (nb ? ' <span class="badge">🏅 ' + nb + "</span>" : "") + "</span>" +
        (s.email ? '<span class="adm-t-sub" dir="ltr">' + esc(s.email) + "</span>" : "") + "</td>" +
        "<td>" + esc(s.grade ? gLabel(s.grade) : "-") + "</td>" +
        "<td>" + esc(fmtDate(s.last_sign_in_at)) + "</td>" +
        '<td><span class="adm-pill">' + mine.length + "</span></td>" +
        '<td><span class="adm-pill">' + avg + "</span></td>" +
        "<td>" + Object.keys(seen).length + "</td>" +
        '<td><div class="adm-row-actions">' +
        '<button type="button" class="button button-small" data-a="info">التفاصيل</button>' +
        '<button type="button" class="button button-small button-secondary" data-a="badge">شارة</button>' +
        '<button type="button" class="button button-small button-outline" data-a="pw">تصفير الباسورد</button>' +
        '<button type="button" class="button button-small button-danger" data-a="del">حذف</button>' +
        "</div></td></tr>";
    }).join("");
    slice.forEach(function (s, i) {
      var tr = tb.children[i];
      tr.querySelector('[data-a="info"]').onclick = function () { window.showStudent(s); };
      tr.querySelector('[data-a="badge"]').onclick = function () { window.showStudent(s); var f = document.getElementById("badgeLabel"); if (f) f.focus(); };
      tr.querySelector('[data-a="pw"]').onclick = function () { if (window.nzResetPassword) window.nzResetPassword(s); };
      tr.querySelector('[data-a="del"]').onclick = async function () {
        if (!confirm("حذف الطالب " + (s.name || s.email) + " نهائيًا مع كل درجاته؟")) return;
        try {
          await window.callFn({ action: "delete", user_id: s.id });
          gmsg("تم حذف الطالب.", "success");
          document.getElementById("studentDetail").classList.add("hidden");
          if (window.loadStudents) window.loadStudents();
        } catch (e) { gmsg(e.message, "error"); }
      };
    });
    pager(document.getElementById("studentPager"), rows.length, P.students, per, function (p) { P.students = p; renderStudents2(); });
  }

  window.renderStudents = renderStudents2;
  window.__nzAdmRenderStudents = renderStudents2;
  var ss = document.getElementById("studentSearch"), sg = document.getElementById("studentGradeFilter");
  if (ss) ss.addEventListener("input", function () { P.students = 1; renderStudents2(); });
  if (sg) sg.addEventListener("change", function () { P.students = 1; renderStudents2(); });
})();

/* ===== تبويب الأسئلة + تبويب المراجعة ===== */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = window.esc || function (s) { return String(s == null ? "" : s); };
  var bidi = window.nzBidi || function (raw) {
    var t = esc(raw);
    var NUM = "([\\u0660-\\u0669\\u06F0-\\u06F9\\d]+)";
    var OP = "([\\/\\\\\\u00F7\\u00D7x*+\\-\\u2212<>=])";
    var re = new RegExp(NUM + "\\s*" + OP + "\\s*" + NUM, "g");
    return t.replace(re, function (m, a, op, b) { return '<bdi dir="ltr">' + a + op + b + "</bdi>"; });
  };
  var gLabel = window.gradeLabel || function (g) { return g || "كل الصفوف"; };
  var pager = window.__nzAdmPager, emptyRow = window.__nzAdmEmptyRow;
  var C = window.__nzAdmC, P = window.__nzAdmP, PER = window.__nzAdmPer;
  function sb() { return window.supabaseClient; }
  var LETTER = { a: "أ", b: "ب", c: "ج", d: "د" };
  var loadedQ = false, loadedR = false;

  /* أعمدة questions اللي المستخدم المسجّل مسموح له يقراها.
     correct_option و explanation محجوبين، وselect("*") بيرجع 403 عشان كده. */
  var QCOLS = "id,exam_id,question_text,option_a,option_b,option_c,option_d,points,created_at";

  /* بنقرا الأسئلة من دالة الأدمن المحمية (nz_admin_questions) لو موجودة،
     وبترجع الإجابة الصح والشرح. لو مش موجودة، بنرجع لقراءة الأعمدة المسموحة بس. */
  async function qRows(examId, asc) {
    try {
      var rpc = await sb().rpc("nz_admin_questions", examId ? { p_exam_id: examId } : {});
      if (rpc && !rpc.error && Array.isArray(rpc.data)) { C.qFull = true; return rpc.data; }
    } catch (_) {}
    var q = sb().from("questions").select(QCOLS);
    if (examId) q = q.eq("exam_id", examId);
    q = asc
      ? q.order("created_at", { ascending: true }).order("id", { ascending: true })
      : q.order("id", { ascending: false });
    var r = await q;
    if (r.error) throw r.error;
    C.qFull = false;
    return r.data || [];
  }

  async function ensureExams() {
    if (C.exams && C.exams.length) return C.exams;
    var r = await sb().from("exams").select("*").order("created_at", { ascending: false });
    C.exams = (r && r.data) || [];
    return C.exams;
  }

  async function loadQuestions() {
    var box = document.getElementById("qList");
    if (!box) return;
    if (!loadedQ) box.innerHTML = '<div class="adm-empty">جاري تحميل الأسئلة…</div>';
    try {
      var ex = await ensureExams();
      C.questions = await qRows(null, false);
      loadedQ = true;
      var qf = document.getElementById("qExamFilter");
      if (qf) qf.innerHTML = '<option value="all">كل الامتحانات</option>' + ex.map(function (e) {
        return '<option value="' + esc(e.id) + '">' + esc(e.title || "امتحان") + "</option>";
      }).join("");
      P.questions = 1;
      renderQuestions();
    } catch (e) {
      box.innerHTML = '<div class="adm-empty"><span class="adm-empty-ico">⚠️</span>تعذر تحميل الأسئلة<span class="adm-empty-sub">' + esc(e.message || "") + "</span></div>";
    }
  }


  function dupNote() {
    var sec = document.getElementById("questionsTab");
    if (!sec) return;
    var el = document.getElementById("qDupNote");
    if (!el) {
      el = document.createElement("p");
      el.id = "qDupNote";
      var head = sec.querySelector(".adm-sec-head");
      if (head) head.insertAdjacentElement("afterend", el); else sec.insertBefore(el, sec.firstChild);
    }
    var map = {}, total = 0;
    (C.questions || []).forEach(function (q) {
      var k = String(q.question_text || "").trim();
      if (!k) return;
      map[k] = (map[k] || 0) + 1;
      total++;
    });
    var dups = Object.keys(map).filter(function (k) { return map[k] > 1; });
    var dupCount = dups.reduce(function (n, k) { return n + map[k]; }, 0);
    if (!total) { el.textContent = ""; el.className = "adm-dupnote"; return; }
    if (!dups.length) {
      el.className = "adm-dupnote ok";
      el.textContent = "مفيش أسئلة مكررة في البنك.";
    } else {
      el.className = "adm-dupnote warn";
      el.innerHTML = "في <b>" + dups.length + "</b> نص سؤال متكرر في أكتر من موضع (" + dupCount + " سؤال). غالبًا نفس السؤال محفوظ في أكتر من امتحان.";
    }
  }

  function qNote() {
    var sec = document.getElementById("questionsTab");
    if (!sec) return;
    var el = document.getElementById("qReadNote");
    if (!el) {
      el = document.createElement("p");
      el.id = "qReadNote";
      el.className = "adm-dupnote warn";
      var head = sec.querySelector(".adm-sec-head");
      if (head) head.insertAdjacentElement("afterend", el); else sec.insertBefore(el, sec.firstChild);
    }
    if (C.qFull) { el.textContent = ""; el.style.display = "none"; return; }
    el.style.display = "";
    el.textContent = "الأسئلة بتقرا وتظهر عادي. الإجابة الصح والشرح محجوبين عن القراءة، فمش ظاهرين — شغّل أمر nz_admin_subject_questions.sql مرة واحدة وهيرجعوا.";
  }

  function renderQuestions() {
    var box = document.getElementById("qList");
    if (!box) return;
    var q = ($("#qSearch") && $("#qSearch").value || "").trim().toLowerCase();
    var g = ($("#qGradeFilter") && $("#qGradeFilter").value) || "all";
    var exId = ($("#qExamFilter") && $("#qExamFilter").value) || "all";
    var exMap = {};
    (C.exams || []).forEach(function (e) { exMap[e.id] = e; });
    var rows = (C.questions || []).filter(function (x) {
      var exam = exMap[x.exam_id] || {};
      var hitQ = !q || String(x.question_text || "").toLowerCase().indexOf(q) >= 0;
      var hitG = g === "all" || !g || exam.grade === g;
      var hitE = exId === "all" || String(x.exam_id) === String(exId);
      return hitQ && hitG && hitE;
    });
    var cnt = document.getElementById("qCount");
    if (cnt) cnt.textContent = rows.length + " سؤال";
    dupNote();
    qNote();
    if (!rows.length) {
      box.innerHTML = '<div class="adm-empty"><span class="adm-empty-ico">❓</span>' +
        ((C.questions || []).length ? "مفيش سؤال مطابق للبحث" : "لسه مفيش أسئلة في البنك") +
        '<span class="adm-empty-sub">' + ((C.questions || []).length ? "جرّب كلمة تانية أو غيّر الفلتر" : "أضف امتحان بأسئلته من تبويب الامتحانات") + "</span></div>";
      pager(document.getElementById("qPager"), 0, 1, PER.questions, function () {});
      return;
    }
    var pages = Math.max(1, Math.ceil(rows.length / PER.questions));
    if (P.questions > pages) P.questions = pages;
    var slice = rows.slice((P.questions - 1) * PER.questions, P.questions * PER.questions);
    box.innerHTML = slice.map(function (x, i) {
      var exam = exMap[x.exam_id] || {};
      var opts = ["a", "b", "c", "d"].map(function (k) {
        var v = x["option_" + k];
        if (!v) return "";
        return '<div class="adm-q-opt' + (x.correct_option === k ? " ok" : "") + '">' + LETTER[k] + ") " + bidi(v) + "</div>";
      }).join("");
      return '<article class="adm-q"><div class="adm-q-head"><h4>' + ((P.questions - 1) * PER.questions + i + 1) + ". " + bidi(x.question_text || "") + "</h4>" +
        '<span class="adm-pill">' + esc(exam.title || "بدون امتحان") + "</span></div>" +
        '<div class="adm-q-opts">' + opts + "</div>" +
        '<div class="adm-q-head"><span class="adm-t-sub">' + (C.qFull ? "الإجابة الصح: <b>" + (LETTER[x.correct_option] || "مش محددة") + "</b>" : "الإجابة الصح: <b>مش ظاهرة</b>") + " · " + esc(gLabel(exam.grade)) + "</span>" +
        (x.explanation ? "<details><summary>ليه؟</summary><p>" + bidi(x.explanation) + "</p></details>" : "") + "</div></article>";
    }).join("");
    pager(document.getElementById("qPager"), rows.length, P.questions, PER.questions, function (p) { P.questions = p; renderQuestions(); });
  }

  async function loadReview() {
    var tb = document.getElementById("reviewList");
    if (!tb) return;
    if (!loadedR) tb.innerHTML = '<tr><td colspan="4"><div class="adm-empty">جاري التحميل…</div></td></tr>';
    try {
      var ex = await ensureExams();
      var r = await sb().from("questions").select("exam_id");
      if (r.error) throw r.error;
      var counts = {};
      (r.data || []).forEach(function (q) { counts[q.exam_id] = (counts[q.exam_id] || 0) + 1; });
      C.qcount = counts;
      C.review = ex.map(function (e) { return { id: e.id, title: e.title, grade: e.grade, n: counts[e.id] || 0 }; });
      loadedR = true;
      P.review = 1;
      renderReview();
    } catch (e) {
      tb.innerHTML = '<tr><td colspan="4"><div class="adm-empty"><span class="adm-empty-ico">⚠️</span>تعذر التحميل<span class="adm-empty-sub">' + esc(e.message || "") + "</span></div></td></tr>";
    }
  }

  function renderReview() {
    var tb = document.getElementById("reviewList");
    if (!tb) return;
    var rows = C.review || [];
    var cnt = document.getElementById("reviewCount");
    if (cnt) cnt.textContent = rows.length + " ورقة";
    if (!rows.length) {
      tb.innerHTML = emptyRow(4, "📚", "لسه مفيش أوراق مراجعة", "الورقة بتتولد لوحدها من أسئلة كل امتحان");
      pager(document.getElementById("reviewPager"), 0, 1, PER.review, function () {});
      return;
    }
    var pages = Math.max(1, Math.ceil(rows.length / PER.review));
    if (P.review > pages) P.review = pages;
    var slice = rows.slice((P.review - 1) * PER.review, P.review * PER.review);
    tb.innerHTML = slice.map(function (e) {
      return "<tr><td><span class=\"adm-t-name\">" + esc(e.title || "بدون اسم") + "</span></td>" +
        "<td>" + esc(gLabel(e.grade)) + "</td>" +
        '<td><span class="adm-pill">' + e.n + " سؤال</span></td>" +
        '<td><a class="button button-small button-outline" href="study.html">افتح المراجعة</a></td></tr>';
    }).join("");
    pager(document.getElementById("reviewPager"), rows.length, P.review, PER.review, function (p) { P.review = p; renderReview(); });
  }

  var qs = document.getElementById("qSearch"), qg = document.getElementById("qGradeFilter"), qe = document.getElementById("qExamFilter");
  if (qs) qs.addEventListener("input", function () { P.questions = 1; renderQuestions(); });
  if (qg) qg.addEventListener("change", function () { P.questions = 1; renderQuestions(); });
  if (qe) qe.addEventListener("change", function () { P.questions = 1; renderQuestions(); });

  window.__nzAdmQRows = qRows;
  window.__nzAdmLoadQuestions = loadQuestions;
  window.__nzAdmLoadReview = loadReview;
})();

/* ===== محرر الامتحان وأسئلته: نافذة واحدة فيها الامتحان + كل أسئلته ===== */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = window.esc || function (s) { return String(s == null ? "" : s); };
  var gOpts = window.gradeOptions || function () { return ""; };
  var LETTER = { a: "أ", b: "ب", c: "ج", d: "د" };
  var SEQ = 0;
  var st = { exam: null, removed: [] };
  function sb() { return window.supabaseClient; }
  function msg(t, bad) { var el = $("#eeMsg"); if (!el) return; el.textContent = t || ""; el.className = "adm-msg" + (bad ? " bad" : ""); }

  function buildModal() {
    if (document.getElementById("admExamModal")) return;
    var d = document.createElement("div");
    d.className = "adm-modal hidden";
    d.id = "admExamModal";
    d.innerHTML = '<div class="adm-modal-card" role="dialog" aria-modal="true" aria-label="تعديل الامتحان">' +
      '<div class="adm-modal-head"><h3 id="eeHead">تعديل الامتحان</h3><button type="button" class="adm-modal-x" id="eeX" aria-label="إغلاق">&#10005;</button></div>' +
      '<div class="adm-modal-body">' +
      '<div class="adm-grid2">' +
      '<label>اسم الامتحان<input id="eeTitle"></label>' +
      '<label>الصف الدراسي<select id="eeGrade"></select></label>' +
      '<label>المدة بالدقائق<input id="eeDuration" type="number" min="1"></label>' +
      '<label>وصف (اختياري)<input id="eeDesc"></label>' +
      "</div>" +
      '<div class="adm-qlist-head"><h4 id="eeQHead">الأسئلة</h4><button type="button" class="button button-small" id="eeAdd">+ إضافة سؤال</button></div>' +
      '<div id="eeQs"></div>' +
      "</div>" +
      '<div class="adm-modal-foot"><span class="adm-msg" id="eeMsg"></span>' +
      '<button type="button" class="button button-outline" id="eeCancel">إلغاء</button>' +
      '<button type="button" class="button" id="eeSave">حفظ التعديلات</button></div></div>';
    document.body.appendChild(d);
    $("#eeX").onclick = close;
    $("#eeCancel").onclick = close;
    d.addEventListener("click", function (e) { if (e.target === d) close(); });
    $("#eeAdd").onclick = function () { addBlock(); };
    $("#eeSave").onclick = function () { if (window.__nzAdmSaveExam) window.__nzAdmSaveExam(); };
    $("#eeQs").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-x]");
      if (!b) return;
      var blk = b.closest(".adm-qedit");
      if (b.getAttribute("data-x") === "del") {
        var id = blk.getAttribute("data-id");
        if (id) st.removed.push(id);
        blk.remove();
        renumber();
      }
    });
  }

  function close() { var m = document.getElementById("admExamModal"); if (m) m.classList.add("hidden"); }

  function blockHtml(q) {
    q = q || {};
    SEQ += 1;
    var uid = "eeans" + SEQ;
    var opts = ["a", "b", "c", "d"].map(function (k) {
      return '<label>' + LETTER[k] + '<input data-f="option_' + k + '" value="' + esc(q["option_" + k] || "") + '"></label>';
    }).join("");
    var ans = ["a", "b", "c", "d"].map(function (k) {
      return '<label><input type="radio" name="' + uid + '" value="' + k + '"' + (q.correct_option === k ? " checked" : "") + "> " + LETTER[k] + "</label>";
    }).join("");
    return '<div class="adm-qedit" data-id="' + esc(q.id || "") + '">' +
      '<div class="adm-qedit-head"><b>سؤال</b><span class="adm-row-actions"><button type="button" class="button button-small button-danger" data-x="del">حذف السؤال</button></span></div>' +
      '<textarea data-f="question_text" placeholder="نص السؤال">' + esc(q.question_text || "") + "</textarea>" +
      '<div class="adm-opts">' + opts + "</div>" +
      '<div class="adm-answer"><strong>الإجابة الصح:</strong>' + ans + "</div>" +
      '<input data-f="explanation" placeholder="شرح الإجابة (اختياري: ليه الإجابة الغلط غلط)" value="' + esc(q.explanation || "") + '">' +
      "</div>";
  }

  function renumber() {
    var blocks = $$("#eeQs .adm-qedit");
    blocks.forEach(function (b, i) { var t = b.querySelector(".adm-qedit-head b"); if (t) t.textContent = "سؤال " + (i + 1); });
    var head = document.getElementById("eeQHead");
    if (head) head.textContent = "الأسئلة (" + blocks.length + ")";
  }

  function addBlock() {
    var box = document.getElementById("eeQs");
    if (!box) return;
    var empty = box.querySelector(".adm-empty");
    if (empty) empty.remove();
    box.insertAdjacentHTML("beforeend", blockHtml({}));
    renumber();
    var last = box.lastElementChild;
    if (last) { var ta = last.querySelector("textarea"); if (ta) ta.focus(); last.scrollIntoView({ block: "nearest" }); }
  }

  async function open(exam) {
    buildModal();
    st.exam = exam;
    st.removed = [];
    $("#eeHead").textContent = "تعديل الامتحان — " + (exam.title || "");
    $("#eeTitle").value = exam.title || "";
    $("#eeGrade").innerHTML = gOpts(true, exam.grade || "all");
    $("#eeDuration").value = exam.duration_minutes || 7;
    $("#eeDesc").value = exam.description || "";
    $("#eeQs").innerHTML = '<div class="adm-empty">جاري تحميل الأسئلة…</div>';
    msg("");
    document.getElementById("admExamModal").classList.remove("hidden");
    try {
      var rows = window.__nzAdmQRows ? await window.__nzAdmQRows(exam.id, true) : [];
      st.full = !!(window.__nzAdmC && window.__nzAdmC.qFull);
      $("#eeQs").innerHTML = rows.map(blockHtml).join("");
      if (!st.full) $("#eeQs").insertAdjacentHTML("afterbegin", '<p class="adm-dupnote warn" style="margin:0 0 10px">الإجابة الصح محجوبة عن القراءة فمش هتظهر محددة. لو سبتها فاضية، الإجابة القديمة بتفضل زي ما هي.</p>');
      if (!rows.length) addBlock(); else renumber();
    } catch (e) {
      $("#eeQs").innerHTML = '<div class="adm-empty"><span class="adm-empty-ico">&#9888;&#65039;</span>تعذر تحميل الأسئلة<span class="adm-empty-sub">' + esc(e.message || "") + "</span></div>";
    }
  }
  window.__nzAdmExamCtx = { st: st, close: close, msg: msg, renumber: renumber, addBlock: addBlock };
  window.__nzAdmOpenExamEditor = open;
})();

/* ===== حفظ تعديلات الامتحان وأسئلته ===== */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function sb() { return window.supabaseClient; }

  async function save() {
    var c = window.__nzAdmExamCtx;
    if (!c) return;
    var exam = c.st.exam;
    if (!exam) return;
    var title = ($("#eeTitle").value || "").trim();
    var dur = Number($("#eeDuration").value);
    var grade = $("#eeGrade").value || "all";
    var desc = ($("#eeDesc").value || "").trim();
    if (!title) return c.msg("اكتب اسم الامتحان.", true);
    if (!dur || dur < 1) return c.msg("المدة لازم رقم أكبر من صفر.", true);

    var blocks = $$("#eeQs .adm-qedit");
    if (!blocks.length) return c.msg("الامتحان لازم يكون فيه سؤال واحد على الأقل.", true);

    var items = [], i, k;
    for (i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      var q = { question_text: (b.querySelector('[data-f="question_text"]').value || "").trim() };
      ["a", "b", "c", "d"].forEach(function (kk) { q["option_" + kk] = (b.querySelector('[data-f="option_' + kk + '"]').value || "").trim(); });
      var checked = b.querySelector('input[type="radio"]:checked');
      q.correct_option = checked ? checked.value : "";
      q.explanation = (b.querySelector('[data-f="explanation"]').value || "").trim();
      var filled = ["a", "b", "c", "d"].filter(function (kk) { return q["option_" + kk]; });
      var keepAns = !q.correct_option && !!b.getAttribute("data-id");
      b.classList.remove("is-bad");
      var bad = "";
      if (!q.question_text) bad = "نص السؤال فاضي.";
      else if (!q.correct_option && !keepAns) bad = "محددتش الإجابة الصح.";
      else if (filled.length < 2) bad = "لازم اختيارين على الأقل.";
      else if (q.correct_option && filled.indexOf(q.correct_option) < 0) bad = "الإجابة الصح اللي اخترتها اختيارها فاضي.";
      if (bad) {
        b.classList.add("is-bad");
        b.scrollIntoView({ block: "center" });
        return c.msg("سؤال " + (i + 1) + ": " + bad, true);
      }
      items.push({ id: b.getAttribute("data-id") || "", q: q, keepAns: keepAns });
    }

    var btn = $("#eeSave");
    btn.disabled = true;
    c.msg("جاري الحفظ…");
    var updated = 0, added = 0, deleted = 0, fails = [];
    try {
      var er = await sb().from("exams").update({ title: title, description: desc, grade: grade, duration_minutes: dur }).eq("id", exam.id);
      if (er.error) throw new Error("الامتحان: " + er.error.message);
    } catch (e) {
      btn.disabled = false;
      return c.msg(e.message, true);
    }
    for (i = 0; i < items.length; i++) {
      var p = items[i];
      var body = {
        question_text: p.q.question_text,
        option_a: p.q.option_a, option_b: p.q.option_b, option_c: p.q.option_c, option_d: p.q.option_d
      };
      if (!p.keepAns) body.correct_option = p.q.correct_option;
      if (p.q.explanation) body.explanation = p.q.explanation;
      var r;
      if (p.id) {
        r = await sb().from("questions").update(body).eq("id", p.id);
        if (r.error && /explanation/i.test(r.error.message || "")) { delete body.explanation; r = await sb().from("questions").update(body).eq("id", p.id); }
        if (r.error) fails.push("سؤال " + (i + 1) + ": " + r.error.message); else updated++;
      } else {
        body.exam_id = exam.id;
        r = await sb().from("questions").insert(body);
        if (r.error && /explanation/i.test(r.error.message || "")) { delete body.explanation; r = await sb().from("questions").insert(body); }
        if (r.error) fails.push("سؤال " + (i + 1) + ": " + r.error.message); else added++;
      }
    }
    if (c.st.removed.length) {
      var rd = await sb().from("questions").delete().in("id", c.st.removed).select("id");
      if (rd.error) fails.push("المسح: " + rd.error.message); else deleted = (rd.data || []).length;
    }
    btn.disabled = false;

    if (fails.length) {
      c.msg("اتحفظ جزء: " + updated + " تعديل · " + added + " جديد · " + deleted + " ممسوح. مشاكل: " + fails.slice(0, 2).join(" | "), true);
      if (window.__nzAdmLoadDash) window.__nzAdmLoadDash();
      if (window.__nzAdmLoadKpis) window.__nzAdmLoadKpis();
      return;
    }

    c.msg("");
    c.close();
    var g = document.getElementById("globalMsg");
    if (g) {
      g.textContent = "اتحفظ: " + updated + " تعديل · " + added + " سؤال جديد · " + deleted + " ممسوح.";
      g.className = "notice success";
    }
    if (window.__nzAdmLoadDash) window.__nzAdmLoadDash();
    if (window.__nzAdmLoadKpis) window.__nzAdmLoadKpis();
    if (window.__nzAdmLoadQuestions) window.__nzAdmLoadQuestions();
  }

  window.__nzAdmSaveExam = save;
})();

/* ===== ملخصات مستقلة (PDF) =====
   كارت «رفع ملخص» في تبويب الفيديوهات + قايمة الملخصات المرفوعة.
   بيرفع الملف على التخزين (bucket «videos» / فولدر «summaries») وبيكتب صف في جدول summaries،
   فالملخص بيظهر في تاب «ملخصات» جوه صفحة المادة (nz-subject.js) مفلتر بالمادة والصف.
   المطلوب مرة واحدة في سوبابيز: شغّل nz_summaries.sql. */
(function () {
  "use strict";
  if (window.__nzAdmSums) return;
  window.__nzAdmSums = true;

  var BUCKET = "videos";
  var FOLDER = "summaries";
  var MAX_MB = 50;
  var MAX_BYTES = MAX_MB * 1024 * 1024;
  var SUBJECTS = ["عربي", "رياضيات", "علوم", "دراسات", "إنجليزي", "دين", "كمبيوتر"];

  function $(s) { return document.querySelector(s); }
  function sb() { return window.supabaseClient || null; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function apiBase() { try { return String(SUPABASE_URL).replace(/\/+$/, ""); } catch (e) { return ""; } }
  function apiKey() { try { return String(SUPABASE_ANON_KEY); } catch (e) { return ""; } }
  function gradeText(g) { return (window.gradeLabel ? window.gradeLabel(g) : g) || "—"; }

  var CSS =
    "#nzSumUpForm small{display:block;margin-top:6px;font-size:.8rem;color:#5f7a74}" +
    "#nzSumUpForm .nz-sm-prog{display:none;align-items:center;gap:10px;margin:12px 0}" +
    "#nzSumUpForm .nz-sm-prog.on{display:flex}" +
    "#nzSumUpForm .nz-sm-bar{flex:1;height:12px;border-radius:999px;background:#e1ebe8;overflow:hidden}" +
    "#nzSumUpForm .nz-sm-bar i{display:block;height:100%;width:0;border-radius:999px;background:linear-gradient(90deg,#0f766e,#14b8a6);transition:width .18s}" +
    "#nzSumUpForm .nz-sm-prog span{font-weight:700;font-size:.9rem;color:#0f766e;min-width:44px;text-align:left}" +
    "#nzSumMsg.nz-sm-err{background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;border-radius:12px;padding:10px 14px;font-weight:700}" +
    "#nzSumMsg.nz-sm-ok{background:#f0fdf4;border:1px solid #86efac;color:#14532d;border-radius:12px;padding:10px 14px;font-weight:700}" +
    "#nzSumRows a.nz-sm-open{color:#0f766e;font-weight:800;text-decoration:none;border-bottom:2px solid #ffc247}" +
    "#nzSumRows select.nz-sm-sub{max-width:130px;padding:6px 8px;border-radius:10px;border:1px solid #dbe8e4;background:#fff;font-family:inherit;font-weight:700;color:#08201c}";

  function injectCss() {
    if ($("#nz-sums-css")) return;
    var st = document.createElement("style");
    st.id = "nz-sums-css";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function setMsg(text, kind) {
    var el = $("#nzSumMsg");
    if (!el) return;
    el.textContent = text || "";
    el.className = "notice" + (kind === "error" ? " nz-sm-err" : kind === "success" ? " nz-sm-ok" : "");
  }
  function setProgress(pct) {
    var box = $("#nzSumProg"), bar = $("#nzSumBar"), txt = $("#nzSumPct");
    if (!box) return;
    if (pct == null) { box.classList.remove("on"); bar.style.width = "0"; txt.textContent = "0%"; return; }
    box.classList.add("on");
    var p = Math.max(0, Math.min(100, Math.round(pct)));
    bar.style.width = p + "%";
    txt.textContent = p + "%";
  }
  function humanSize(b) {
    if (!b) return "—";
    if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(1) + " ميجا";
    return Math.max(1, Math.round(b / 1024)) + " كيلو";
  }
  function fmtDate(d) {
    if (!d) return "—";
    try { return new Date(d).toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" }); }
    catch (e) { return "—"; }
  }
  function cleanName(name) {
    var base = String(name || "").split(/[\\/]/).pop() || "file";
    var stem = base.replace(/\.[^.]+$/, "")
      .replace(/[^A-Za-z0-9-]+/g, "-")
      .replace(/-+/g, "-").replace(/^-|-$/g, "")
      .slice(0, 40);
    return (stem || "summary") + ".pdf";
  }
  function stamp() {
    var d = new Date();
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }
  function publicUrl(path) {
    try {
      var r = sb().storage.from(BUCKET).getPublicUrl(path);
      return (r && r.data && r.data.publicUrl) || "";
    } catch (e) { return ""; }
  }
  async function token() {
    try {
      var r = await sb().auth.getSession();
      return (r && r.data && r.data.session && r.data.session.access_token) || "";
    } catch (e) { return ""; }
  }
  function uploadWithProgress(path, file, onLoaded) {
    return new Promise(function (resolve, reject) {
      var base = apiBase();
      if (!base) return reject(new Error("إعدادات سوبابيز مش مقروءة (supabase.js)."));
      token().then(function (tk) {
        if (!tk) return reject(new Error("مفيش جلسة دخول للمشرف. سجّل خروج وادخل تاني."));
        var xhr = new XMLHttpRequest();
        xhr.open("POST", base + "/storage/v1/object/" + BUCKET + "/" + path.split("/").map(encodeURIComponent).join("/"), true);
        xhr.setRequestHeader("Authorization", "Bearer " + tk);
        xhr.setRequestHeader("apikey", apiKey());
        xhr.setRequestHeader("x-upsert", "true");
        xhr.setRequestHeader("cache-control", "max-age=31536000");
        xhr.setRequestHeader("Content-Type", "application/pdf");
        if (xhr.upload) xhr.upload.onprogress = function (e) { if (e.lengthComputable) onLoaded(e.loaded); };
        xhr.onload = function () {
          if (xhr.status >= 200 && xhr.status < 300) return resolve(true);
          var msg = "";
          try { msg = (JSON.parse(xhr.responseText) || {}).message || ""; } catch (e) { msg = xhr.responseText || ""; }
          var err = new Error(msg || ("كود " + xhr.status));
          err.status = xhr.status;
          reject(err);
        };
        xhr.onerror = function () { reject(new Error("الشبكة قطعت أثناء الرفع.")); };
        xhr.send(file);
      }).catch(reject);
    });
  }
  function explain(err) {
    var m = String((err && err.message) || err || "");
    var s = err && err.status;
    if (s === 413 || /too large|exceeded the maximum/i.test(m)) return "الملف أكبر من الحد المسموح (" + MAX_MB + " ميجا). اضغط الـ PDF أو قسّمه.";
    if (s === 403 || /row-level security|Unauthorized|new row violates|violates row-level/i.test(m)) return "الرفع مرفوض: تأكد إنك داخل بحساب مشرف وإن nz_summaries.sql اتشغّل. (" + m + ")";
    if (s === 404 || /Bucket not found/i.test(m)) return "الـ bucket اسمه videos مش موجود. شغّل videos-upload.sql في سوبابيز مرة واحدة.";
    if (/relation .*summaries.* does not exist|schema cache|column .* does not exist|Could not find the table/i.test(m)) return "جدول summaries لسه مش جاهز. شغّل nz_summaries.sql في سوبابيز مرة واحدة. (" + m + ")";
    return m || "حصل خطأ غير معروف.";
  }

  async function submit(e) {
    if (e) e.preventDefault();
    var c = sb();
    if (!c) return setMsg("إعدادات سوبابيز مش متظبطة في supabase.js.", "error");

    var title = String($("#nzSumTitle").value || "").trim();
    var grade = String($("#nzSumGrade").value || "");
    var subject = String($("#nzSumSubject").value || "").trim();
    var file = ($("#nzSumFile").files || [])[0] || null;

    if (!title) return setMsg("اكتب عنوان الملخص الأول.", "error");
    if (!grade) return setMsg("اختار الصف الدراسي.", "error");
    if (!subject) return setMsg("اختار المادة عشان الملخص يظهر في صفحتها.", "error");
    if (!file) return setMsg("اختار ملف PDF الأول.", "error");
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") return setMsg("الملف لازم يكون PDF.", "error");
    if (file.size > MAX_BYTES) return setMsg("الملف " + humanSize(file.size) + " — أكبر من " + MAX_MB + " ميجا.", "error");

    var btn = $("#nzSumSave");
    var oldLabel = btn.textContent;
    btn.disabled = true; btn.textContent = "بيرفع...";
    setMsg("");
    setProgress(0);

    var path = FOLDER + "/" + (grade || "all") + "/" + stamp() + "-" + cleanName(file.name);
    try {
      await uploadWithProgress(path, file, function (loaded) { setProgress(file.size ? (100 * loaded) / file.size : 100); });
    } catch (err) {
      setProgress(null);
      btn.disabled = false; btn.textContent = oldLabel;
      setMsg("الرفع وقف: " + explain(err), "error");
      return;
    }

    setProgress(100);
    btn.textContent = "بيحفظ البيانات...";
    var ins = await c.from("summaries").insert({
      title: title,
      grade: grade,
      subject: subject,
      file_path: path,
      file_url: publicUrl(path),
      size_bytes: file.size
    });
    if (ins.error) {
      setProgress(null);
      btn.disabled = false; btn.textContent = oldLabel;
      try { await c.storage.from(BUCKET).remove([path]); } catch (e2) {}
      setMsg("الملف اترفع بس الحفظ فشل: " + explain(ins.error), "error");
      return;
    }

    setProgress(null);
    btn.disabled = false; btn.textContent = oldLabel;
    $("#nzSumUpForm").reset();
    $("#nzSumGrade").innerHTML = '<option value="">اختار الصف</option>' + (window.gradeOptions ? window.gradeOptions(true) : "");
    $("#nzSumSubject").innerHTML = '<option value="">اختار المادة</option>' + SUBJECTS.map(function (x) { return '<option value="' + esc(x) + '">' + esc(x) + '</option>'; }).join("");
    $("#nzSumFileInfo").textContent = "مفيش ملف مختار";
    setMsg("تم رفع «" + title + "» لـ " + gradeText(grade) + " — " + subject + ".", "success");
    loadList();
  }

  async function loadList() {
    var c = sb();
    var rows = $("#nzSumRows");
    if (!c || !rows) return;
    var tk = await token();
    if (!tk) {
      rows.innerHTML = '<tr><td colspan="6" class="muted">سجّل دخولك تشوف الملخصات.</td></tr>';
      $("#nzSumCount").textContent = "0";
      return;
    }
    var res = await c.from("summaries").select("*").order("created_at", { ascending: false });
    if (res.error) {
      rows.innerHTML = '<tr><td colspan="6" class="error">تعذر تحميل الملخصات: ' + esc(res.error.message) + ' (شغّل nz_summaries.sql)</td></tr>';
      return;
    }
    var data = res.data || [];
    $("#nzSumCount").textContent = String(data.length);
    if (!data.length) {
      rows.innerHTML = '<tr><td colspan="6" class="muted">لسه مفيش ملخصات. ارفع أول واحد من الكارت اللي فوق.</td></tr>';
      return;
    }
    rows.innerHTML = data.map(function (f) {
      var url = f.file_url || publicUrl(f.file_path);
      var opts = SUBJECTS.map(function (x) {
        return '<option value="' + esc(x) + '"' + (x === f.subject ? ' selected' : '') + '>' + esc(x) + '</option>';
      }).join('');
      if (f.subject && SUBJECTS.indexOf(f.subject) < 0) {
        opts = '<option value="' + esc(f.subject) + '" selected>' + esc(f.subject) + '</option>' + opts;
      }
      return "<tr>" +
        "<td><b>" + esc(f.title) + "</b></td>" +
        "<td>" + esc(gradeText(f.grade)) + "</td>" +
        '<td><select class="nz-sm-sub" data-sub="' + esc(f.id) + '" aria-label="مادة الملخص">' + opts + '</select></td>' +
        "<td>" + esc(humanSize(f.size_bytes)) + "</td>" +
        "<td>" + esc(fmtDate(f.created_at)) + "</td>" +
        '<td><div class="form-actions">' +
        (url ? '<a class="nz-sm-open" href="' + esc(url) + '" target="_blank" rel="noopener">فتح</a>' : "") +
        '<button type="button" class="button button-small button-danger" data-del="' + esc(f.id) + '" data-path="' + esc(f.file_path || "") + '" data-title="' + esc(f.title) + '">حذف</button>' +
        "</div></td>" +
        "</tr>";
    }).join("");
  }

  // تغيير مادة ملخص من القايمة (بدل ما يتمسح ويترفع تاني)
  async function changeSubject(e) {
    var sel = e.target.closest("[data-sub]");
    if (!sel) return;
    var c = sb();
    if (!c) return;
    sel.disabled = true;
    var r = await c.from("summaries").update({ subject: sel.value }).eq("id", sel.getAttribute("data-sub"));
    sel.disabled = false;
    if (r.error) return setMsg("تعذر تعديل المادة: " + explain(r.error), "error");
    setMsg("اتغيرت المادة لـ «" + sel.value + "» — الملخص هيظهر في صفحة المادة دي.", "success");
  }

  async function remove(e) {
    var btn = e.target.closest("[data-del]");
    if (!btn) return;
    var c = sb();
    if (!c) return;
    var title = btn.getAttribute("data-title") || "الملخص";
    if (!confirm("حذف «" + title + "»؟ الملف هيتمسح من التخزين كمان.")) return;
    btn.disabled = true;
    var del = await c.from("summaries").delete().eq("id", btn.getAttribute("data-del"));
    if (del.error) {
      btn.disabled = false;
      return setMsg("تعذر الحذف: " + explain(del.error), "error");
    }
    var path = btn.getAttribute("data-path");
    if (path) { try { await c.storage.from(BUCKET).remove([path]); } catch (e2) {} }
    setMsg("تم حذف «" + title + "».", "success");
    loadList();
  }

  function wire() {
    var form = $("#nzSumUpForm");
    if (!form || form.dataset.wired) return;
    form.dataset.wired = "1";
    injectCss();
    $("#nzSumGrade").innerHTML = '<option value="">اختار الصف</option>' + (window.gradeOptions ? window.gradeOptions(true) : "");
    $("#nzSumSubject").innerHTML = '<option value="">اختار المادة</option>' + SUBJECTS.map(function (x) { return '<option value="' + esc(x) + '">' + esc(x) + '</option>'; }).join("");
    form.addEventListener("submit", submit);
    $("#nzSumFile").addEventListener("change", function () {
      var f = (this.files || [])[0];
      var info = $("#nzSumFileInfo");
      info.textContent = f ? (f.name + " — " + humanSize(f.size)) : "مفيش ملف مختار";
      info.style.color = f && f.size > MAX_BYTES ? "#b91c1c" : "";
    });
    $("#nzSumRows").addEventListener("click", remove);
    $("#nzSumRows").addEventListener("change", changeSubject);
  }

  function boot() {
    wire();
    document.querySelectorAll('.tab[data-tab="videosTab"]').forEach(function (t) {
      t.addEventListener("click", function () { setTimeout(loadList, 60); });
    });
    var tries = 0;
    var timer = setInterval(function () {
      var box = document.getElementById("adminBox");
      if (box && !box.classList.contains("hidden")) {
        clearInterval(timer);
        wire();
        loadList();
      }
      if (++tries > 40) clearInterval(timer);
    }, 400);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
  window.nzSummariesRefresh = loadList;
})();
