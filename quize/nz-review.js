/* nzaker — «راجع أخطاءك»
   حلقة مراجعة الأخطاء: كل سؤال بيغلط فيه الطالب في امتحان بيتخزن، ويرجعله في صفحة review.html
   لحد ما يجيبه صح مرتين. الملف ده إضافة بس: مبيغيّرش التصحيح ولا الأسئلة ولا أي منطق قديم.

   اللي بيعمله:
   1) hook على ردّ nz_grade_exam: بيقرأ الإجابات اللي رجعت من السيرفر (ok/chosen) ويسجّل الغلط.
      التصحيح نفسه على السيرفر زي ما هو، إحنا بنقرأ النتيجة بس.
   2) زرار «راجع أخطاءك» على الرئيسية + زرار بعد نتيجة الامتحان.
   3) صفحة المراجعة: الأخطاء متجمعة بالتاريخ، سؤال واحد في المرة، تصحيح فوري، وعدّاد «فاضل N سؤال».

   محتاج: supabase.js و helpers.js قبله، وجدول nz_review_queue + دالة nz_review_check (ملف nz-review.sql). */
(function () {
  if (window.__nzReviewReady) return;
  window.__nzReviewReady = true;

  var TABLE = "nz_review_queue";
  var RPC = "nz_review_check";
  var TZ = "Africa/Cairo";
  var LETTERS = ["a", "b", "c", "d"];
  var NAMES = { a: "أ", b: "ب", c: "ج", d: "د" };

  function sb() { return window.supabaseClient || null; }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function nowIso() { return new Date().toISOString(); }

  // ===== التاريخ: نفس اليوم بتوقيت القاهرة زي باقي الموقع =====
  function dayKey(iso) {
    if (!iso) return "";
    try { return new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ }); }
    catch (e) { return String(iso).slice(0, 10); }
  }
  function todayKey() { return dayKey(new Date().toISOString()); }
  function shiftKey(key, n) {
    var d = new Date(key + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function dayLabel(key) {
    if (!key) return "بدون تاريخ";
    var t = todayKey();
    if (key === t) return "النهاردة";
    if (key === shiftKey(t, -1)) return "امبارح";
    try {
      return new Date(key + "T12:00:00Z").toLocaleDateString("ar-EG", {
        timeZone: "UTC", day: "numeric", month: "long", year: "numeric"
      });
    } catch (e) { return key; }
  }
  function dayShort(key) {
    if (!key) return "";
    try {
      return new Date(key + "T12:00:00Z").toLocaleDateString("ar-EG", {
        timeZone: "UTC", day: "numeric", month: "long"
      });
    } catch (e) { return key; }
  }

  // ===== منطق الحلقة (دوال صافية، هي اللي بتتختبر في الهارنس) =====
  var core = {
    // الأسئلة اللي اتجاوبت غلط في امتحان خلص
    wrongIds: function (grade) {
      var items = (grade && grade.answers) || {};
      return Object.keys(items).filter(function (id) {
        return items[id] && items[id].ok === false;
      });
    },
    // صفوف المفروض تتكتب بعد امتحان: الجديد wrong_count=1، والموجود بيتزوّد ويرجع من الأول
    planWrong: function (existing, ids, now) {
      var byId = {};
      (existing || []).forEach(function (r) { byId[r.question_id] = r; });
      return (ids || []).map(function (id) {
        var old = byId[id];
        return {
          question_id: id,
          wrong_count: (old ? Number(old.wrong_count) || 0 : 0) + 1,
          correct_since: 0,
          last_seen: now
        };
      });
    },
    // إجابة في المراجعة: صح مرة = يفضل، صح مرتين = يخرج، غلط = يرجع من الأول
    nextState: function (row, ok, now) {
      var wrong = Number(row && row.wrong_count) || 0;
      if (ok) {
        var done = (Number(row && row.correct_since) || 0) + 1;
        if (done >= 2) return { remove: true, correct_since: done, wrong_count: wrong };
        return { row: { correct_since: done, wrong_count: wrong, last_seen: now } };
      }
      return { row: { correct_since: 0, wrong_count: wrong + 1, last_seen: now } };
    },
    // تجميع بالتاريخ: الأحدث الأول
    groupByDay: function (rows) {
      var map = {}, out = [];
      (rows || []).forEach(function (r) {
        var k = dayKey(r.last_seen);
        if (!map[k]) { map[k] = { day: k, label: dayLabel(k), short: dayShort(k), rows: [] }; out.push(map[k]); }
        map[k].rows.push(r);
      });
      out.sort(function (a, b) { return a.day < b.day ? 1 : a.day > b.day ? -1 : 0; });
      return out;
    },
    // تجميع الأخطاء على حسب الامتحان: الأكتر أخطاء الأول
    byExam: function (items) {
      var map = {}, out = [];
      (items || []).forEach(function (r) {
        var k = String(r.exam_id == null ? "" : r.exam_id);
        if (!map[k]) { map[k] = { exam_id: r.exam_id, title: r.exam_title || "", grade: r.exam_grade || "", count: 0 }; out.push(map[k]); }
        map[k].count += 1;
        if (!map[k].title && r.exam_title) map[k].title = r.exam_title;
        if (!map[k].grade && r.exam_grade) map[k].grade = r.exam_grade;
      });
      out.sort(function (a, b) {
        if (b.count !== a.count) return b.count - a.count;
        try { return String(a.title).localeCompare(String(b.title), "ar"); } catch (e) { return 0; }
      });
      return out;
    },
    count: function (rows) { return (rows || []).length; }
  };

  // ===== الوصول للبيانات =====
  var data = {
    uid: async function () {
      var c = sb(); if (!c) return null;
      try {
        var s = await c.auth.getSession();
        return (s && s.data && s.data.session && s.data.session.user && s.data.session.user.id) || null;
      } catch (e) { return null; }
    },
    // كل الأخطاء + نص السؤال + اسم الامتحان
    load: async function () {
      var c = sb();
      var uid = await data.uid();
      if (!c || !uid) return { error: "login" };
      var r;
      try {
        r = await c.from(TABLE)
          .select("question_id, wrong_count, correct_since, last_seen")
          .eq("user_id", uid)
          .order("last_seen", { ascending: false });
      } catch (e) { return { error: "table" }; }
      if (r && r.error) {
        var msg = String(r.error.message || "") + " " + String(r.error.code || "");
        var missing = /does not exist|Could not find the table|42P01|PGRST205/i.test(msg);
        return { error: missing ? "table" : "load", message: r.error.message };
      }
      var rows = (r && r.data) || [];
      if (!rows.length) return { rows: [], items: [] };

      var ids = rows.map(function (x) { return x.question_id; });
      var qr = await c.from("questions")
        .select("id, exam_id, question_text, option_a, option_b, option_c, option_d")
        .in("id", ids);
      var byId = {};
      ((qr && qr.data) || []).forEach(function (q) { byId[q.id] = q; });

      var examIds = [];
      Object.keys(byId).forEach(function (id) {
        var e = byId[id].exam_id;
        if (e != null && examIds.indexOf(e) === -1) examIds.push(e);
      });
      var titles = {};
      if (examIds.length) {
        var er = await c.from("exams").select("id, title, grade").in("id", examIds);
        ((er && er.data) || []).forEach(function (e) { titles[e.id] = { title: e.title, grade: e.grade }; });
      }

      // السؤال اللي اتحذف من قاعدة البيانات بيتشال من العرض والعدّاد
      var items = rows.filter(function (r) { return !!byId[r.question_id]; }).map(function (r) {
        var q = byId[r.question_id];
        return {
          question_id: r.question_id,
          wrong_count: Number(r.wrong_count) || 0,
          correct_since: Number(r.correct_since) || 0,
          last_seen: r.last_seen,
          day: dayKey(r.last_seen),
          exam_id: q.exam_id,
          exam_title: (titles[q.exam_id] && titles[q.exam_id].title) || "",
          exam_grade: (titles[q.exam_id] && titles[q.exam_id].grade) || "",
          question_text: q.question_text,
          options: { a: q.option_a, b: q.option_b, c: q.option_c, d: q.option_d }
        };
      });
      return { rows: items, items: items };
    },
    // بعد امتحان: الغلط بيتضاف للطابور
    recordWrong: async function (ids) {
      var c = sb();
      if (!c || !ids || !ids.length) return { saved: 0 };
      var uid = await data.uid();
      if (!uid) return { saved: 0 };
      var now = nowIso();
      var old = [];
      try {
        var r = await c.from(TABLE).select("question_id, wrong_count").eq("user_id", uid).in("question_id", ids);
        old = (r && r.data) || [];
      } catch (e) { old = []; }
      var rows = core.planWrong(old, ids, now).map(function (x) {
        x.user_id = uid;
        return x;
      });
      try {
        var up = await c.from(TABLE).upsert(rows, { onConflict: "user_id,question_id" });
        if (up && up.error) { console.warn("nz review: save failed", up.error); return { saved: 0, error: up.error }; }
      } catch (e) { console.warn("nz review: save failed", e); return { saved: 0 }; }
      return { saved: rows.length };
    },
    // إجابة واحدة في المراجعة: نسأل السيرفر، وبعدين نظبط الصف
    answer: async function (item, choice) {
      var c = sb();
      if (!c) return { ok: false, error: "no-client" };
      var uid = await data.uid();
      if (!uid) return { ok: false, error: "login" };
      var res = { ok: false, correct_option: "", explanation: "" };
      try {
        var r = await c.rpc(RPC, { p_question_id: item.question_id, p_choice: choice });
        if (r && r.error) {
          var msg = String(r.error.message || "") + " " + String(r.error.code || "");
          if (/nz_login_required/i.test(msg)) return { ok: false, error: "login" };
          if (/Could not find the function|PGRST202/i.test(msg)) return { ok: false, error: "rpc" };
          return { ok: false, error: "check", message: r.error.message };
        }
        var d = (r && r.data) || {};
        res.ok = d.ok === true;
        res.correct_option = String(d.correct_option || "").toLowerCase();
        res.explanation = String(d.explanation || "");
      } catch (e) { return { ok: false, error: "check" }; }

      // بنقرا الصف من جديد بدل ما نعتمد على اللي في الشاشة، عشان العدّ ما يغلطش لو الصفحة اتفتحت في تابين
      var fresh = null;
      try {
        var rr = await c.from(TABLE)
          .select("wrong_count, correct_since")
          .eq("user_id", uid)
          .eq("question_id", item.question_id)
          .maybeSingle();
        fresh = (rr && rr.data) || null;
      } catch (e) { fresh = null; }
      var now = nowIso();
      var st = core.nextState(fresh || item, res.ok, now);
      try {
        if (st.remove) {
          await c.from(TABLE).delete().eq("user_id", uid).eq("question_id", item.question_id);
          res.removed = true;
        } else {
          await c.from(TABLE).update(st.row).eq("user_id", uid).eq("question_id", item.question_id);
          res.correct_since = st.row.correct_since;
          res.removed = false;
        }
      } catch (e) { /* الصف مش هيتظبط، بس الشاشة تكمل */ }
      return res;
    }
  };

  // ===== الـ hook: نقرأ نتيجة التصحيح من غير ما نلمس التصحيح =====
  function hookGrading() {
    var c = sb();
    if (!c || typeof c.rpc !== "function" || c.__nzReviewHooked) return;
    var orig = c.rpc.bind(c);
    c.rpc = function (name, params) {
      var call = orig(name, params);
      if (name === "nz_grade_exam" && call && typeof call.then === "function") {
        try {
          call.then(function (r) {
            try {
              if (!r || r.error || !r.data) return;
              var ids = core.wrongIds(r.data);
              if (!ids.length) return;
              data.recordWrong(ids).then(function (out) {
                window.nzReview = window.nzReview || {};
                window.nzReview.lastSaved = out && out.saved ? out.saved : 0;
                document.dispatchEvent(new CustomEvent("nzreview:saved", { detail: out }));
              });
            } catch (e) { /* مفيش مشكلة، الامتحان يكمل عادي */ }
          }, function () {});
        } catch (e) {}
      }
      return call;
    };
    c.__nzReviewHooked = true;
  }


  // أيقونات SVG بدل الإيموجي (بتتطلع واحدة على كل الأجهزة)
  var ICO = {
    lock: '<path d="M6 10V8a6 6 0 0 1 12 0v2"/><rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M12 15v2"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.2 7l2.6 1.5M17.2 15.5l2.6 1.5M4.2 17l2.6-1.5M17.2 8.5l2.6-1.5"/>',
    alert: '<path d="M12 3l9 16H3z"/><path d="M12 9v5M12 17h.01"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/>',
    star: '<path d="M12 3l2.7 5.7 6.3.9-4.6 4.4 1.1 6.2L12 17.3 6.5 20.2l1.1-6.2L3 9.6l6.3-.9z"/>'
  };
  function icon(name) {
    return '<div class="nzrev-emoji"><svg width="62" height="62" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICO[name] || "") + "</svg></div>";
  }

  // ===== زرار الرئيسية =====
  function entryCard() {
    if (!document.querySelector(".hero") || $("#nzrevEntry")) return;
    var a = document.createElement("a");
    a.id = "nzrevEntry";
    a.className = "nzrev-entry";
    a.href = "review.html";
    a.innerHTML =
      '<span class="nzrev-entry-ico">' +
      '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 8v4l3 2"/></svg></span>' +
      '<span class="nzrev-entry-txt"><b>راجع أخطاءك</b><small id="nzrevEntrySub">بنجهّز أخطاءك...</small></span>' +
      '<span class="nzrev-entry-badge" id="nzrevEntryCount" hidden>0</span>' +
      '<span class="nzrev-entry-arrow" aria-hidden="true">‹</span>';
    var hero = $(".hero");
    hero.parentNode.insertBefore(a, hero.nextSibling);

    data.load().then(function (out) {
      var sub = $("#nzrevEntrySub"), badge = $("#nzrevEntryCount");
      if (!sub || !badge) return;
      if (out.error === "login") { sub.textContent = "سجّل دخولك عشان نجمّع أخطاءك"; a.href = "login.html"; return; }
      if (out.error) { sub.textContent = "الأسئلة اللي بتغلط فيها بترجعلك هنا"; return; }
      var n = core.count(out.rows);
      if (!n) { sub.textContent = "مفيش أخطاء عندك دلوقتي"; badge.hidden = true; return; }
      sub.textContent = "فاضل " + n + " سؤال محتاج مراجعة";
      badge.textContent = n;
      badge.hidden = false;
    });
  }

  // ===== زرار بعد نتيجة الامتحان =====
  function afterExam() {
    var res = $("#resultBox");
    if (!res || $("#nzrevAfter")) return;
    if (String(res.className || "").indexOf("result-score") < 0) return;
    var host = $(".quiz-box") || $(".quiz-wrap");
    if (!host) return;
    var box = document.createElement("div");
    box.id = "nzrevAfter";
    box.className = "nzrev-after";
    box.innerHTML = '<p>الأسئلة اللي غلطت فيها اتسجلت. راجعها دلوقتي ولا بعدين — هتفضل مستنياك.</p>' +
      '<a class="button" href="review.html">راجع أخطاءك <span id="nzrevAfterCount"></span></a>';
    host.appendChild(box);
    data.load().then(function (out) {
      var s = $("#nzrevAfterCount");
      if (!s || out.error) return;
      var n = core.count(out.rows);
      s.textContent = n ? "(" + n + ")" : "";
    });
  }

  // ===== صفحة المراجعة =====
  function page() {
    var app = $("#nzrevApp");
    if (!app) return;
    var state = { items: [], all: [], groups: [], view: "home", i: 0, answered: 0, cleared: 0, firstTry: 0 };

    function shell(html) { app.innerHTML = html; }

    function renderLoading() {
      shell('<p class="nzrev-loading">بنجهّز أخطاءك...</p>');
    }

    function renderProblem(kind, message) {
      if (kind === "login") {
        shell('<section class="nzrev-empty">' + icon("lock") +
          '<h1>سجّل دخولك الأول</h1>' +
          '<p>أخطاءك بتتحفظ على حسابك، فمحتاج تدخل بالاسم والصف والرقم السري.</p>' +
          '<a class="button" href="login.html">دخول الطالب</a>' +
          '<p class="nzrev-mini"><a href="index.html">رجوع للرئيسية</a></p></section>');
        return;
      }
      if (kind === "table") {
        shell('<section class="nzrev-empty">' + icon("gear") +
          '<h1>المراجعة لسه مش متفعّلة</h1>' +
          '<p>محتاجة خطوة واحدة: شغّل ملف <b>nz-review.sql</b> في Supabase (SQL Editor → Run) مرة واحدة بس.</p>' +
          '<p class="nzrev-mini"><a href="index.html">رجوع للرئيسية</a></p></section>');
        return;
      }
      shell('<section class="nzrev-empty">' + icon("alert") +
        '<h1>تعذر تحميل أخطاءك</h1>' +
        '<p>' + esc(message || "جرّب تحدّث الصفحة.") + '</p>' +
        '<button type="button" class="button" id="nzrevRetry">جرّب تاني</button></section>');
      var b = $("#nzrevRetry");
      if (b) b.addEventListener("click", boot);
    }

    function renderEmpty() {
      shell('<section class="nzrev-empty">' +
        icon("check") +
        '<h1>مفيش أخطاء عندك دلوقتي</h1>' +
        '<p>أي سؤال تغلط فيه في امتحان هيتجمع هنا، ويرجعلك لحد ما تجيبه <b>صح مرتين</b>.</p>' +
        '<div class="nzrev-empty-actions">' +
        '<a class="button" href="index.html">ابدأ امتحان</a>' +
        '<a class="button button-outline" href="study.html">ذاكر شوية</a>' +
        '</div></section>');
    }

    function focusHtml(exams) {
      if (!exams || !exams.length) return "";
      var top = exams[0];
      var g = top.grade ? (window.gradeLabel ? window.gradeLabel(top.grade) : top.grade) : "";
      function href(x) { return "study.html" + (x.exam_id != null && x.title ? "?exam=" + encodeURIComponent(x.exam_id) : ""); }
      var main = '<div class="nzrev-focus-main">' +
        '<span class="nzrev-focus-ico"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg></span>' +
        '<div class="nzrev-focus-txt"><small>أكتر حاجة محتاج تذاكرها</small>' +
        '<b>' + esc(top.title || "امتحان محذوف") + '</b>' +
        '<span class="nzrev-focus-meta">' + top.count + (top.count === 1 ? " سؤال غلط" : " أسئلة غلط") + (g ? " · " + esc(g) : "") + '</span></div>' +
        '<a class="nzrev-focus-btn" href="' + href(top) + '">ذاكر دي</a></div>';
      var rest = exams.length > 1 ? '<ul class="nzrev-focus-list">' + exams.slice(1).map(function (x, i) {
        return '<li><span class="nzrev-focus-rank">' + (i + 2) + '</span>' +
          '<span class="nzrev-focus-name">' + esc(x.title || "امتحان محذوف") + '</span>' +
          '<span class="nzrev-focus-pill">' + x.count + ' سؤال</span>' +
          '<a class="nzrev-focus-link" href="' + href(x) + '">ذاكر دي</a></li>';
      }).join("") + '</ul>' : "";
      return '<section class="nzrev-focus" aria-label="أكتر حاجة محتاج تذاكرها">' + main + rest + '</section>';
    }

    function renderHome() {
      var total = state.items.length;
      var groups = state.groups;
      var head =
        '<section class="nzrev-hero">' +
        '<p class="nzrev-eyebrow">مراجعة الأخطاء</p>' +
        '<h1>راجع أخطاءك</h1>' +
        '<p class="nzrev-sub">السؤال بيفضل هنا لحد ما تجيبه <b>صح مرتين</b> ورا بعض.</p>' +
        '<div class="nzrev-hero-count"><b>' + total + '</b><span>سؤال فاضل للمراجعة</span></div>' +
        (total ? '<button type="button" class="nzrev-start" id="nzrevStartAll">ابدأ مراجعة الكل (' + total + ')</button>' : "") +
        '</section>';

      var list = groups.map(function (g) {
        var exams = [];
        g.rows.forEach(function (r) {
          if (r.exam_title && exams.indexOf(r.exam_title) === -1) exams.push(r.exam_title);
        });
        var examLine = exams.length ? exams.slice(0, 2).join(" · ") + (exams.length > 2 ? " · +" + (exams.length - 2) : "") : "أسئلة من امتحاناتك";
        return '<article class="nzrev-day">' +
          '<div class="nzrev-day-top">' +
          '<div class="nzrev-day-when"><b>' + esc(g.label) + '</b>' +
          (g.day === todayKey() || g.day === shiftKey(todayKey(), -1) ? '<small>' + esc(g.short) + '</small>' : '') + '</div>' +
          '<span class="nzrev-day-count">' + g.rows.length + ' سؤال</span>' +
          '</div>' +
          '<p class="nzrev-day-exams">' + esc(examLine) + '</p>' +
          '<button type="button" class="nzrev-day-btn" data-day="' + esc(g.day) + '">راجع أخطاء ' + esc(g.label) + '</button>' +
          '</article>';
      }).join("");

      shell(head + focusHtml(core.byExam(state.items)) + '<div class="nzrev-days">' + list + '</div>');
      var all = $("#nzrevStartAll");
      if (all) all.addEventListener("click", function () { start(state.items.slice()); });
      $$(".nzrev-day-btn", app).forEach(function (b) {
        b.addEventListener("click", function () {
          var day = b.getAttribute("data-day");
          start(state.items.filter(function (r) { return r.day === day; }));
        });
      });
    }

    function start(items) {
      if (!items.length) { renderHome(); return; }
      state.session = items;
      state.i = 0; state.answered = 0; state.cleared = 0; state.firstTry = 0;
      state.view = "session";
      renderQuestion();
    }

    function countLine() {
      return '<div class="nzrev-bar">' +
        '<span class="nzrev-left">فاضل <b id="nzrevLeft">' + state.items.length + '</b> سؤال</span>' +
        '<span class="nzrev-pos" id="nzrevPos">سؤال ' + Math.min(state.i + 1, state.session.length) + ' من ' + state.session.length + '</span>' +
        '</div>';
    }

    function renderQuestion() {
      var item = state.session[state.i];
      if (!item) { renderDone(); return; }
      var opts = LETTERS.map(function (k) {
        var txt = item.options[k];
        if (!txt) return "";
        return '<button type="button" class="nzrev-opt" data-k="' + k + '">' +
          '<span class="nzrev-opt-k">' + NAMES[k] + '</span>' +
          '<span class="nzrev-opt-t">' + esc(txt) + '</span></button>';
      }).join("");
      var meta = item.exam_title ? '<p class="nzrev-exam">' + esc(item.exam_title) + '</p>' : "";
      shell(
        '<section class="nzrev-session">' +
        countLine() +
        '<div class="nzrev-qcard">' +
        meta +
        '<h2 class="nzrev-q">' + esc(item.question_text) + '</h2>' +
        '<div class="nzrev-opts" id="nzrevOpts">' + opts + '</div>' +
        '<div class="nzrev-fb" id="nzrevFb" role="status" aria-live="polite"></div>' +
        '<div class="nzrev-nav"><button type="button" class="nzrev-next" id="nzrevNext" hidden>التالي</button>' +
        '<button type="button" class="nzrev-quit" id="nzrevQuit">إيقاف المراجعة</button></div>' +
        '</div></section>'
      );
      var locked = false;
      $$(".nzrev-opt", app).forEach(function (b) {
        b.addEventListener("click", async function () {
          if (locked) return;
          locked = true;
          var choice = b.getAttribute("data-k");
          $$(".nzrev-opt", app).forEach(function (x) { x.disabled = true; x.classList.add("is-locked"); });
          b.classList.add("is-chosen");
          var fb = $("#nzrevFb");
          if (fb) { fb.className = "nzrev-fb"; fb.innerHTML = '<p class="nzrev-wait">بنتأكد من إجابتك...</p>'; }
          var res = await data.answer(item, choice);
          if (res.error) {
            if (fb) {
              fb.className = "nzrev-fb is-bad";
              fb.innerHTML = '<p class="nzrev-verdict">تعذر التصحيح دلوقتي. ' +
                (res.error === "login" ? 'سجّل دخولك تاني.' : 'جرّب تاني بعد شوية.') + '</p>';
            }
            $$(".nzrev-opt", app).forEach(function (x) { x.disabled = false; x.classList.remove("is-locked"); });
            b.classList.remove("is-chosen");
            locked = false;
            return;
          }
          var correct = res.correct_option;
          $$(".nzrev-opt", app).forEach(function (x) {
            var k = x.getAttribute("data-k");
            if (k === correct) x.classList.add("is-right");
            if (k === choice && !res.ok) x.classList.add("is-wrong");
          });
          state.answered += 1;
          var line;
          if (res.ok) {
            if (res.removed) {
              state.cleared += 1;
              if (item.correct_since === 0) state.firstTry += 1;
              item.correct_since = 2;
              var idx = state.items.indexOf(item);
              if (idx > -1) state.items.splice(idx, 1);
              line = '<p class="nzrev-verdict ok">صح ✔ — خلاص، السؤال ده خرج من المراجعة.</p>';
            } else {
              item.correct_since = 1;
              line = '<p class="nzrev-verdict ok">صح ✔ — فاضل مرة كمان صح ويخرج من المراجعة.</p>';
            }
          } else {
            item.correct_since = 0;
            line = '<p class="nzrev-verdict no">غلط ✘' +
              (correct ? ' — الإجابة الصح: <b>' + NAMES[correct] + ') ' + esc(item.options[correct] || "") + '</b>' : '') + '</p>';
          }
          if (fb) {
            fb.className = "nzrev-fb " + (res.ok ? "is-ok" : "is-bad");
            fb.innerHTML = line + (res.explanation ? '<div class="nzrev-why"><b>ليه؟ </b>' + esc(res.explanation) + '</div>' : "");
          }
          var left = $("#nzrevLeft");
          if (left) left.textContent = state.items.length;
          var next = $("#nzrevNext");
          if (next) {
            next.hidden = false;
            next.textContent = state.i + 1 < state.session.length ? "السؤال اللي بعده" : "خلاص";
          }
        });
      });
      var next = $("#nzrevNext");
      if (next) next.addEventListener("click", function () {
        state.i += 1;
        if (state.i < state.session.length) renderQuestion(); else renderDone();
      });
      var quit = $("#nzrevQuit");
      if (quit) quit.addEventListener("click", function () { state.view = "home"; renderHome(); });
      window.scrollTo({ top: 0, behavior: "smooth" });
    }

    function renderDone() {
      var total = state.items.length;
      shell('<section class="nzrev-empty">' +
        icon(state.cleared ? "star" : "check") +
        '<h1>' + (state.cleared ? "شغل حلو" : "كمّل، إنت قريب") + '</h1>' +
        '<p>جاوبت ' + state.answered + ' سؤال في المراجعة دي' +
        (state.cleared ? '، و<b>' + state.cleared + '</b> سؤال خرجوا من طابور الأخطاء.' : '.') + '</p>' +
        (total ? '<p class="nzrev-mini">فاضل ' + total + ' سؤال في الطابور.</p>' : '') +
        '<div class="nzrev-empty-actions">' +
        (total ? '<button type="button" class="button" id="nzrevAgain">راجع الباقي (' + total + ')</button>' : "") +
        '<a class="button button-outline" href="index.html">الرئيسية</a>' +
        '</div></section>');
      var again = $("#nzrevAgain");
      if (again) again.addEventListener("click", function () { state.view = "home"; renderHome(); });
    }

    async function boot() {
      renderLoading();
      var out = await data.load();
      if (out.error) { renderProblem(out.error, out.message); return; }
      state.items = out.rows;
      state.groups = core.groupByDay(out.rows);
      if (!state.items.length) { renderEmpty(); return; }
      renderHome();
    }

    boot();
  }

  function init() {
    hookGrading();
    if ($("#nzrevApp")) { page(); return; }
    entryCard();
    var res = $("#resultBox");
    if (res) {
      new MutationObserver(afterExam).observe(res, { childList: true, characterData: true, subtree: true, attributes: true });
      afterExam();
    }
  }

  window.nzReview = {
    core: core,
    data: data,
    dayKey: dayKey,
    dayLabel: dayLabel,
    hookGrading: hookGrading,
    init: init
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
