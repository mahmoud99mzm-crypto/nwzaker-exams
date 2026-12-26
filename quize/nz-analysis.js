/* nz-analysis.js — «تحليلي»: تحليل الأخطاء + خطة مذاكرة مخصصة.
 *
 * بيشتغل من حاجتين موجودين أصلاً:
 *   1) exam_results في Supabase (كل محاولات الطالب: الدرجة والامتحان).
 *   2) آخر محاولة محفوظة على الجهاز لكل امتحان (nz_attempt_*) — منها بنعرف
 *      السؤال الغلط بعينه والإجابة الصح، لأن التصحيح بيتم على السيرفر.
 *
 * مفيش جداول جديدة ومفيش أي تعديل على الداتابيز. الزرار بيضيف نفسه في الهيدر
 * على كل الصفحات، والصفحة نفسها analysis.html.
 */
(function () {
  "use strict";
  if (window.nzAnalysis) return;
  window.nzAnalysis = true;

  var PAGE = "analysis.html";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function norm(t) {
    return String(t == null ? "" : t).normalize("NFKC")
      .replace(/[\u064B-\u0652\u0640]/g, "")
      .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
      .replace(/\s+/g, " ").trim().toLowerCase();
  }
  var SUBJ = [
    ["رياضيات", ["رياضيات", "حساب", "جبر", "هندسة", "math", "معادلات", "كسور", "تفاضل", "تكامل", "مثلثات"]],
    ["دراسات اجتماعية", ["دراسات", "اجتماع", "تاريخ", "جغرافيا"]],
    ["علوم", ["علوم", "science", "أحياء", "فيزياء", "كيمياء", "ذر", "خلية", "طاقة"]],
    ["لغة عربية", ["عربي", "عربية", "نحو", "قراءة", "إملاء", "نصوص", "أدب", "بلاغة"]],
    ["لغة إنجليزية", ["انجليزي", "إنجليزي", "english", "grammar"]],
    ["فرنساوي", ["فرنساوي", "francais", "français"]],
    ["دين", ["دين", "تربية دينية", "قرآن"]]
  ];
  function subjectOf(t) {
    var s = String(t || "").toLowerCase();
    for (var i = 0; i < SUBJ.length; i++) for (var j = 0; j < SUBJ[i][1].length; j++) if (s.indexOf(SUBJ[i][1][j]) > -1) return SUBJ[i][0];
    return "مواد تانية";
  }
  function pct(a, b) { return b ? Math.round((a / b) * 100) : 0; }
  function sb() { return window.supabaseClient || null; }

  // ===== ١) الزرار في الهيدر =====
  var CHART = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/></svg>';

  function addNav() {
    try {
      if (/questions\.html|login\.html|admin\.html/.test(location.pathname)) return;
      var cur = (location.pathname.split("/").pop() || "index.html");
      if (cur === "analysis.html") return;

      // ١) شريط التنقّل اللي تحت (الموبايل)
      var bottom = document.querySelector(".nz-bottom");
      if (bottom && !bottom.querySelector(".nza-bnav")) {
        var a2 = document.createElement("a");
        a2.className = "nza-bnav";
        a2.href = PAGE;
        a2.innerHTML = CHART + "<span>تحليلي</span>";
        var last = bottom.querySelector('a[href="profile.html"]');
        if (last) bottom.insertBefore(a2, last); else bottom.appendChild(a2);
      }

      // ٢) هيدر الديسكتوب
      var nav = document.querySelector("header.site-header nav.form-actions");
      if (nav && !nav.querySelector(".nza-nav")) {
        var a = document.createElement("a");
        a.className = "button button-small button-outline nza-nav";
        a.href = PAGE;
        a.textContent = "تحليلي";
        nav.appendChild(a);
      }

      // ٣) الرئيسية: زرار واضح جنب إحصائيات الهيرو
      var stats = document.querySelector(".hero-stats");
      if (stats && !document.querySelector(".nza-herobtn")) {
        var wrap = document.createElement("div");
        wrap.className = "nza-herobtn";
        wrap.innerHTML = '<a href="' + PAGE + '">' + CHART + '<span>تحليلي: اعرف أخطاءك وخطة مذاكرتك</span></a>';
        stats.parentNode.insertBefore(wrap, stats.nextSibling);
      }
    } catch (e) {}
  }

  // ===== ٢) جمع المحاولات المحفوظة على الجهاز =====
  function localAttempts() {
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf("nz_attempt_") !== 0) continue;
        var a = null;
        try { a = JSON.parse(localStorage.getItem(k)); } catch (e) { continue; }
        if (!a || !a.questions || !a.questions.length) continue;
        out.push({
          examId: k.slice("nz_attempt_".length),
          title: a.title || "",
          score: +a.score || 0,
          total: +a.total || a.questions.length,
          ts: +a.ts || 0,
          questions: a.questions,
          answers: (a.grade && a.grade.answers) || {}
        });
      }
    } catch (e) {}
    return out.sort(function (x, y) { return y.ts - x.ts; });
  }

  // ===== ٣) الحساب =====
  function build(local, serverRows, examMap) {
    var byExam = {};
    // المحاولات من السيرفر (كل الأجهزة)
    (serverRows || []).forEach(function (r) {
      var id = String(r.exam_id || "");
      if (!id) return;
      var e = examMap[id] || {};
      var title = r.exam_title || e.title || "امتحان";
      var k = id;
      if (!byExam[k]) byExam[k] = { examId: id, title: title, subject: subjectOf(title), grade: e.grade || "", best: 0, total: 0, tries: 0, ts: 0 };
      var b = byExam[k];
      b.tries++;
      var p = pct(+r.score || 0, +r.total || 0);
      if (p > b.best) { b.best = p; b.total = +r.total || 0; }
      var t = Date.parse(r.created_at || "") || 0;
      if (t > b.ts) b.ts = t;
    });
    // المحاولات المحلية: بتضيف اللي مش على السيرفر + السؤال الغلط
    var missed = {};
    local.forEach(function (a) {
      var id = String(a.examId);
      var e = examMap[id] || {};
      var title = a.title || e.title || "امتحان";
      var subj = subjectOf(title);
      var p = pct(a.score, a.total);
      if (!byExam[id]) byExam[id] = { examId: id, title: title, subject: subj, grade: e.grade || "", best: 0, total: a.total, tries: 0, ts: a.ts };
      var b = byExam[id];
      if (p > b.best) b.best = p;
      if (!b.tries) b.tries = 1;
      // الأسئلة الغلط
      (a.questions || []).forEach(function (q, i) {
        var info = (a.answers && a.answers[q.id]) || null;
        var ok = info ? !!info.ok : null;
        if (ok !== false) return;
        var key = norm(q.question_text).slice(0, 120);
        if (!key) return;
        if (!missed[key]) missed[key] = { text: q.question_text, subject: subj, count: 0, examId: id, examTitle: title, correct: info.correct || "", why: info.explanation || q.explanation || "" };
        missed[key].count++;
        if (!missed[key].why && (info.explanation || q.explanation)) missed[key].why = info.explanation || q.explanation;
      });
    });

    var exams = Object.keys(byExam).map(function (k) { return byExam[k]; });
    // متوسط لكل مادة (بمتوسط نسب أفضل محاولة لكل امتحان)
    var subj = {};
    exams.forEach(function (e) {
      if (!subj[e.subject]) subj[e.subject] = { name: e.subject, sum: 0, n: 0, exams: 0 };
      subj[e.subject].sum += e.best;
      subj[e.subject].n++;
      subj[e.subject].exams++;
    });
    var subjects = Object.keys(subj).map(function (k) {
      var s = subj[k];
      return { name: s.name, avg: Math.round(s.sum / (s.n || 1)), exams: s.exams };
    }).sort(function (a, b) { return a.avg - b.avg; });

    var totalPts = exams.reduce(function (n, e) { return n + e.best; }, 0);
    return {
      exams: exams.sort(function (a, b) { return b.ts - a.ts; }),
      subjects: subjects,
      missed: Object.keys(missed).map(function (k) { return missed[k]; }).sort(function (a, b) { return b.count - a.count; }),
      avg: exams.length ? Math.round(totalPts / exams.length) : 0,
      solved: exams.length
    };
  }

  // ===== ٤) الخطة =====
  function plan(data, videos, examsAll, examMap) {
    var steps = [];
    var weak = data.subjects.filter(function (s) { return s.avg < 80; }).slice(0, 3);
    var grade = "";
    data.exams.some(function (e) { if (e.grade) { grade = e.grade; return true; } return false; });
    function vidFor(name) {
      var pool = (videos || []).filter(function (v) {
        if (grade && v.grade && v.grade !== grade && v.grade !== "all") return false;
        return subjectOf(v.title) === name;
      });
      if (!pool.length) pool = (videos || []).filter(function (v) { return subjectOf(v.title) === name; });
      return pool[0] || null;
    }
    function examFor(name, skipId) {
      var pool = (examsAll || []).filter(function (e) {
        if (String(e.id) === String(skipId)) return false;
        if (grade && e.grade && e.grade !== grade) return false;
        return subjectOf(e.title) === name;
      });
      var unsolved = pool.filter(function (e) { return !data.exams.some(function (x) { return String(x.examId) === String(e.id); }); });
      return (unsolved[0] || pool[0] || null);
    }
    weak.forEach(function (s) {
      var v = vidFor(s.name);
      if (v) steps.push({ kind: "video", subject: s.name, label: "اتفرج على: " + v.title, href: "videos.html?q=" + encodeURIComponent(v.title), why: s.name + " " + s.avg + "% — أضعف حاجة عندك" });
      var ex = examFor(s.name);
      if (ex) steps.push({ kind: "exam", subject: s.name, label: "حل امتحان: " + ex.title, href: "questions.html?exam_id=" + encodeURIComponent(ex.id), why: "جرّب نفس المادة تاني بعد الفيديو" });
    });
    if (!steps.length) {
      (examsAll || []).slice(0, 3).forEach(function (e) {
        steps.push({ kind: "exam", subject: subjectOf(e.title), label: "ابدأ بـ: " + e.title, href: "questions.html?exam_id=" + encodeURIComponent(e.id), why: "لسه مفيش تحليل كفاية" });
      });
    }
    return steps.slice(0, 6);
  }

  // ===== ٥) الرسم =====
  var CSS = [
    ".nza-wrap{display:flex;flex-direction:column;gap:18px;max-width:980px;margin:0 auto}",
    ".nza-herobtn{margin:-6px 0 16px}",
    ".nza-herobtn a{display:flex;align-items:center;gap:10px;justify-content:center;padding:13px 16px;border-radius:16px;background:linear-gradient(135deg,#f59e0b,#fbbf24);color:#3b2400;font-weight:800;text-decoration:none;box-shadow:0 8px 22px rgba(245,158,11,.28)}",
    ".nza-herobtn a:active{transform:scale(.99)}",
    ".nza-empty .button{margin-top:14px}",
    ".nza-hero{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;background:linear-gradient(135deg,#0f766e,#14b8a6);color:#fff;border-radius:var(--r,18px);padding:18px;box-shadow:var(--shadow,0 6px 20px rgba(18,60,53,.1))}",
    ".nza-stat b{display:block;font-size:1.35rem;line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".nza-stat span{font-size:.82rem;opacity:.92}",
    ".nza-card{background:var(--card,#fff);border:1px solid var(--line,#e1ebe8);border-radius:var(--r,18px);padding:16px 18px;box-shadow:var(--shadow,0 6px 20px rgba(18,60,53,.1))}",
    ".nza-card h2{margin:0 0 12px;font-size:1.1rem;color:var(--ink,#14302b)}",
    ".nza-card h2 small{font-weight:600;font-size:.78rem;color:var(--muted,#5f7a74)}",
    ".nza-row{display:grid;grid-template-columns:minmax(110px,190px) minmax(80px,1fr) 48px;align-items:center;gap:10px;margin:9px 0;max-width:640px}",
    ".nza-row span{font-weight:700;font-size:.92rem}",
    ".nza-bar{height:9px;border-radius:999px;background:#e8f1ef;overflow:hidden}",
    ".nza-bar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#14b8a6,#0f766e)}",
    ".nza-row.low .nza-bar i{background:linear-gradient(90deg,#f59e0b,#dc2626)}",
    ".nza-row b{font-size:.86rem;text-align:left;color:var(--muted,#5f7a74)}",
    ".nza-miss{border-right:4px solid #dc2626;background:#fff7f7;border-radius:12px;padding:11px 13px;margin:0 0 10px}",
    ".nza-miss p{margin:0 0 5px;font-weight:700;font-size:.94rem;line-height:1.6;color:var(--ink,#14302b)}",
    ".nza-miss small{display:block;color:var(--muted,#5f7a74);font-size:.78rem}",
    ".nza-miss .why{margin-top:6px;color:#0f766e;font-size:.85rem;font-weight:600}",
    ".nza-miss .times{display:inline-block;background:#dc2626;color:#fff;border-radius:999px;padding:1px 9px;font-size:.72rem;font-weight:800;margin-inline-start:6px}",
    ".nza-step{display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid var(--line,#e1ebe8);border-radius:14px;margin-bottom:10px;text-decoration:none;color:inherit}",
    ".nza-step:hover{border-color:var(--brand2,#14b8a6);background:#f3fbf9}",
    ".nza-ic{width:36px;height:36px;border-radius:11px;display:flex;align-items:center;justify-content:center;background:#d9f3ef;color:#0f766e;flex:none}",
    ".nza-step .tx{flex:1;min-width:0}",
    ".nza-step .tx b{display:block;font-size:.94rem;line-height:1.5}",
    ".nza-step .tx small{color:var(--muted,#5f7a74);font-size:.78rem}",
    ".nza-empty{text-align:center;padding:26px 12px;color:var(--muted,#5f7a74)}",
    ".nza-empty a{display:inline-block;margin-top:12px}",
    "html.nz-dark .nza-card{background:#0f2321;border-color:#24413d}",
    "html.nz-dark .nza-miss{background:#2a1414;border-right-color:#f87171}",
    "html.nz-dark .nza-miss p{color:#f1f5f4}",
    "html.nz-dark .nza-step:hover{background:#122e2a}",
    "html.nz-dark .nza-bar{background:#1d3a36}",
    "@media(max-width:480px){.nza-row{grid-template-columns:1fr 80px 40px;max-width:none}}"
  ].join("");
  function style() {
    if ($("#nza-css")) return;
    var st = document.createElement("style"); st.id = "nza-css"; st.textContent = CSS;
    document.head.appendChild(st);
  }

  function icon(kind) {
    if (kind === "video") return '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="M10 9l5 3-5 3z" fill="currentColor" stroke="none"/></svg>';
    return '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>';
  }

  function render(root, data, steps, note) {
    style();
    var html = '<div class="nza-wrap">';
    html += '<div class="nza-hero">' +
      '<div class="nza-stat"><b>' + data.solved + '</b><span>امتحان حلتها</span></div>' +
      '<div class="nza-stat"><b>' + data.avg + '%</b><span>متوسط صح</span></div>' +
      '<div class="nza-stat"><b>' + (data.subjects[0] ? esc(data.subjects[0].name) : "—") + '</b><span>أضعف مادة</span></div>' +
      '</div>';

    if (!data.solved) {
      html += '<div class="nza-card nza-empty"><b>لسه مفيش حاجة أحللها.</b><br>حل امتحان واحد وأنا أوريك: أضعف مادة عندك، والأسئلة اللي بتغلط فيها، وخطة مذاكرة على مقاسك.' +
        '<br><a class="button button-small" href="index.html">يلا نحل امتحان</a></div></div>';
      root.innerHTML = html;
      return;
    }

    html += '<section class="nza-card"><h2>المواد من الأضعف للأقوى</h2>';
    data.subjects.forEach(function (s) {
      html += '<div class="nza-row' + (s.avg < 60 ? " low" : "") + '">' +
        '<span>' + esc(s.name) + '</span>' +
        '<div class="nza-bar"><i style="width:' + Math.max(4, s.avg) + '%"></i></div>' +
        '<b>' + s.avg + '%</b></div>';
    });
    html += '</section>';

    if (data.missed.length) {
      html += '<section class="nza-card"><h2>أسئلة بتغلط فيها <small>(' + data.missed.length + ')</small></h2>';
      data.missed.slice(0, 8).forEach(function (m) {
        html += '<div class="nza-miss"><p>' + esc(m.text) +
          (m.count > 1 ? '<span class="times">×' + m.count + '</span>' : '') + '</p>' +
          '<small>' + esc(m.subject) + ' · ' + esc(m.examTitle) + '</small>' +
          (m.why ? '<div class="why">' + esc(m.why) + '</div>' : '') +
          '<small style="margin-top:6px"><a href="questions.html?exam_id=' + encodeURIComponent(m.examId) + '&review=1">راجع الامتحان ده</a></small></div>';
      });
      html += '</section>';
    }

    html += '<section class="nza-card"><h2>خطة مذاكرتك دلوقتي</h2>';
    if (!steps.length) html += '<p class="nza-empty">مفيش حاجة ناقصة، كل حاجة تمام.</p>';
    steps.forEach(function (s) {
      html += '<a class="nza-step" href="' + s.href + '"><span class="nza-ic">' + icon(s.kind) + '</span>' +
        '<span class="tx"><b>' + esc(s.label) + '</b><small>' + esc(s.why) + '</small></span></a>';
    });
    html += '</section>';

    if (note) html += '<p class="nza-empty" style="font-size:.8rem">' + esc(note) + '</p>';
    html += '</div>';
    root.innerHTML = html;
  }

  // ===== ٦) التشغيل =====
  function boot() {
    style();
    addNav();
    var root = $("#nzAn");
    if (!root) return;
    var local = localAttempts();
    var client = sb();
    var examMap = {}, videos = [], examsAll = [], serverRows = [];

    function paint(note) {
      var data = build(local, serverRows, examMap);
      var steps = plan(data, videos, examsAll, examMap);
      render(root, data, steps, note);
    }

    if (!client) { paint(local.length ? "" : ""); return; }

    (async function () {
      try {
        var r = await client.from("exams").select("id,title,grade").limit(500);
        examsAll = (r && r.data) || [];
        examsAll.forEach(function (e) { examMap[String(e.id)] = e; });
      } catch (e) {}
      try {
        var r2 = await client.from("videos").select("id,title,grade").limit(500);
        videos = (r2 && r2.data) || [];
      } catch (e) {}
      var note = "";
      try {
        var sess = await client.auth.getSession();
        var uid = sess && sess.data && sess.data.session && sess.data.session.user && sess.data.session.user.id;
        if (uid) {
          var r3 = await client.from("exam_results").select("exam_id,exam_title,score,total,created_at").eq("user_id", uid).limit(500);
          serverRows = (r3 && r3.data) || [];
        } else {
          note = "التحليل مبني على الامتحانات اللي حلتها على الجهاز ده. سجّل دخولك عشان يتحسب كل حاجة من كل أجهزتك.";
        }
      } catch (e) {}
      paint(note);
    })();
  }

  window.nzAnalysis = { build: build, localAttempts: localAttempts, subjectOf: subjectOf };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
