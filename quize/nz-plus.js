/* nzaker plus — الميزات الجديدة بس، في ملف واحد مستقل.
   مبيغيّرش أي حاجة في الموقع القديم: بيقرأ الصفحة ويزوّد عليها.
   - زرار مشاركة النتيجة على واتساب
   - متابعة التقدم + أضعف مادة بعد كل امتحان
   - السلسلة اليومية + العنوان + لينكات لوحة المتصدرين وصفحة صاحب الموقع
   بيتحمّل بعد extras.js، ومحتاج supabase.js وhelpers.js قبله. */
(function () {
  if (window.__nzPlusReady) return;
  window.__nzPlusReady = true;

  // ===== إعدادات: غيّرها من هنا بس =====
  var SITE_URL = "https://nwzaker-exams.vercel.app/quize/";   // اللينك اللي بيتشارك
  var DAY_TZ = "Africa/Cairo";                                // اليوم بيتغير الساعة 12 بالليل بتوقيت القاهرة
  var TITLES = [                                              // العنوان حسب أطول سلسلة
    [7, "مذاكر منتظم", "🥉"],
    [14, "مثابر", "🥈"],
    [30, "بطل مذاكرتي", "🥇"],
    [60, "أسطورة مذاكرتي", "👑"]
  ];
  var BOARD_SIZE = 5;                                         // عدد الطلاب في اللوحة
  // =====================================

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }

  function cairoDate() {
    try { return new Date().toLocaleDateString("en-CA", { timeZone: DAY_TZ }); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function shiftDay(iso, n) {
    var d = new Date(iso + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }

  // ===== أسماء المواد من عنوان الامتحان =====
  var SUBJECTS = [
    ["رياضيات", ["رياضيات", "حساب", "جبر", "هندسة", "math"]],
    ["دراسات اجتماعية", ["دراسات", "اجتماع", "تاريخ", "جغرافيا"]],
    ["علوم", ["علوم", "science"]],
    ["لغة عربية", ["عربي", "عربية", "نحو", "قراءة", "إملاء", "تعبير", "قواعد"]],
    ["لغة إنجليزية", ["انجليزي", "إنجليزي", "english"]]
  ];
  var TOPICS = ["نحو", "قواعد", "إملاء", "قراءة", "تعبير", "جبر", "هندسة", "حساب", "علوم", "تاريخ", "جغرافيا"];
  function subjectOf(title) {
    var t = String(title || "").toLowerCase();
    for (var i = 0; i < SUBJECTS.length; i++) {
      for (var j = 0; j < SUBJECTS[i][1].length; j++) if (t.indexOf(SUBJECTS[i][1][j]) > -1) return SUBJECTS[i][0];
    }
    return "امتحانات أخرى";
  }
  function topicOf(title) {
    var t = String(title || "");
    for (var i = 0; i < TOPICS.length; i++) if (t.indexOf(TOPICS[i]) > -1) return TOPICS[i];
    return null;
  }

  // ===== السلسلة والعنوان =====
  function daysAr(n) {
    n = Number(n) || 0;
    if (n === 1) return "يوم واحد";
    if (n === 2) return "يومين";
    if (n >= 3 && n <= 10) return n + " أيام";
    return n + " يوم";
  }
  window.nzPlusDays = daysAr;

  function titleFor(days) {
    var out = null;
    for (var i = 0; i < TITLES.length; i++) if (days >= TITLES[i][0]) out = TITLES[i];
    return out ? { min: out[0], label: out[1], icon: out[2] } : null;
  }
  function nextTitle(days) {
    for (var i = 0; i < TITLES.length; i++) if (days < TITLES[i][0]) return { min: TITLES[i][0], label: TITLES[i][1], icon: TITLES[i][2] };
    return null;
  }
  window.nzPlusTitles = { list: TITLES, for: titleFor, next: nextTitle };

  function sb() { return window.supabaseClient || null; }
  async function currentUser() {
    var c = sb(); if (!c) return null;
    try { var s = await c.auth.getSession(); return (s && s.data && s.data.session && s.data.session.user) || null; }
    catch (e) { return null; }
  }
  async function myName(user) {
    try {
      var r = await sb().from("students").select("name, grade").eq("user_id", user.id).maybeSingle();
      if (r && r.data && r.data.name) return { name: r.data.name, grade: r.data.grade };
    } catch (e) {}
    var m = (user.user_metadata || {});
    return { name: m.full_name || m.name || "طالب", grade: m.grade || null };
  }

  // يوم نشاط: بيسجّل اليوم في السلسلة مرة واحدة، ويرجّع السلسلة والعنوان
  var touched = {};
  async function touchDay() {
    var user = await currentUser(); if (!user) return null;
    var today = cairoDate();
    if (touched[today]) return touched[today];
    var c = sb();
    var me = await myName(user);
    var row = null;
    try {
      var r = await c.from("nz_streaks").select("*").eq("user_id", user.id).maybeSingle();
      row = r && r.data ? r.data : null;
    } catch (e) { /* الجدول لسه مش موجود */ }

    var cur = row ? Number(row.current_streak) || 0 : 0;
    var best = row ? Number(row.best_streak) || 0 : 0;
    var total = row ? Number(row.total_days) || 0 : 0;
    var last = row ? row.last_day : null;
    var changed = true;

    if (last === today) changed = false;
    else {
      if (last === shiftDay(today, -1)) cur = cur + 1;
      else cur = 1;
      total = total + 1;
      if (cur > best) best = cur;
    }
    var payload = {
      user_id: user.id,
      display_name: String(me.name || "طالب").slice(0, 40),
      grade: me.grade || null,
      current_streak: cur,
      best_streak: best,
      total_days: total,
      last_day: changed ? today : last,
      updated_at: new Date().toISOString()
    };
    try { await c.from("nz_streaks").upsert(payload, { onConflict: "user_id" }); } catch (e) { /* مش مشكلة */ }
    var out = { current: cur, best: best, total: total, title: titleFor(best), next: nextTitle(best) };
    touched[today] = out;
    return out;
  }

  // ===== زرار المشاركة =====
  function shareText(kind, a, b, c) {
    if (kind === "exam") {
      return "حليت امتحان «" + a + "» على مذاكرتي وجبت " + b + " من " + c + " ✅\nجرّب انت كمان 👇";
    }
    return "جاوبت سؤال النهاردة على مذاكرتي" + (a ? " و" + a + " يوم ورا بعض 🔥" : "") + "\nجرّب انت كمان 👇";
  }
  function shareUrl(kind, a, b, c) {
    return "https://wa.me/?text=" + encodeURIComponent(shareText(kind, a, b, c) + "\n" + SITE_URL);
  }
  function shareButton(kind, a, b, c, small) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "nzplus-share" + (small ? " nzplus-sm" : "");
    btn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.2-1.8-.9-2.1-1-.3-.1-.5-.2-.7.1-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.2-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.6c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.5 0-.2-.7-1.7-.9-2.3-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.2.2 2.1 3.2 5.1 4.4.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.8-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.2-.3-.2-.6-.4z"/><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.6 0-3.1-.4-4.4-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2z"/></svg><span>شارك نتيجتك على واتساب</span>';
    btn.addEventListener("click", function () {
      var url = shareUrl(kind, a, b, c);
      try {
        if (navigator.share) {
          navigator.share({ title: "مذاكرتي", text: shareText(kind, a, b, c), url: SITE_URL }).catch(function () { window.open(url, "_blank", "noopener"); });
          return;
        }
      } catch (e) {}
      window.open(url, "_blank", "noopener");
    });
    return btn;
  }

  // ===== بعد الامتحان: التقدم + أضعف مادة + المشاركة =====
  var examCardDone = false;
  function examFinished() {
    var res = $("#resultBox");
    if (!res || examCardDone) return;
    if (String(res.className || "").indexOf("result-score") < 0) return;
    var m = String(res.textContent || "").match(/(\d+)\s*من\s*(\d+)/);
    if (!m) return;
    var score = +m[1], total = +m[2];
    if (!total) return;
    examCardDone = true;
    var titleEl = $("#examTitle");
    var examTitle = titleEl ? String(titleEl.textContent || "").trim() : "امتحان";
    buildExamCard(examTitle, score, total);
  }

  async function buildExamCard(examTitle, score, total) {
    var host = $(".quiz-box") || $(".quiz-wrap") || document.body;
    if (!host) return;
    if ($("#nzplus-exam-card")) return;
    var pct = Math.round(score / total * 100);
    var card = document.createElement("section");
    card.id = "nzplus-exam-card";
    card.className = "nzplus-card";
    card.innerHTML =
      '<h3>📊 تقدمك</h3>' +
      '<div class="nzplus-big">' + score + ' من ' + total + ' صح</div>' +
      '<p class="nzplus-sub">' + pct + '% في «' + esc(examTitle) + '»</p>' +
      '<div class="nzplus-meter"><i style="width:' + pct + '%"></i></div>' +
      '<p class="nzplus-sub" id="nzplus-vs">بنجهّز مقارنتك بامتحاناتك القديمة...</p>' +
      '<div id="nzplus-weak"></div>';
    host.appendChild(card);
    card.appendChild(shareButton("exam", examTitle, score, total));

    var user = await currentUser();
    if (!user) { var vs0 = $("#nzplus-vs"); if (vs0) vs0.textContent = "سجّل دخولك عشان نحفظ تقدمك."; return; }

    var rows = [];
    try {
      var r = await sb().from("exam_results").select("exam_title, score, total, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(200);
      if (r && r.data) rows = r.data;
    } catch (e) {}
    var all = rows.filter(function (x) { return +x.total > 0; });

    // المتوسط القديم: بنستثني النتيجة اللي لسه اتسجلت دلوقتي (نفس الامتحان ونفس الدرجة)
    var now = Date.now();
    var prev = all.filter(function (x) {
      var t = Date.parse(x.created_at || "") || 0;
      var isThis = String(x.exam_title || "") === examTitle && +x.score === score && +x.total === total && (now - t) < 300000;
      return !isThis;
    });
    var vs = $("#nzplus-vs");
    if (vs) {
      if (prev.length) {
        var pv = Math.round(prev.reduce(function (n, x) { return n + (+x.score / +x.total) * 100; }, 0) / prev.length);
        var diff = pct - pv;
        vs.textContent = diff > 0
          ? "أعلى من متوسطك (" + pv + "%) بـ " + diff + " نقطة 👏"
          : diff < 0
            ? "أقل من متوسطك (" + pv + "%) بـ " + Math.abs(diff) + " نقطة، متقلقش، كمّل."
            : "زي متوسطك بالظبط (" + pv + "%).";
      } else {
        vs.textContent = "ده أول امتحان ليك على الموقع. خلّيها بداية قوية 💪";
      }
    }

    // أضعف مادة من تاريخك
    var agg = {};
    all.forEach(function (x) {
      var k = subjectOf(x.exam_title);
      agg[k] = agg[k] || { sum: 0, n: 0 };
      agg[k].sum += (+x.score / +x.total) * 100;
      agg[k].n++;
    });
    var weak = null;
    Object.keys(agg).forEach(function (k) {
      var a = agg[k], p = a.sum / a.n;
      if (!weak || p < weak.pct) weak = { name: k, pct: Math.round(p), n: a.n };
    });
    var box = $("#nzplus-weak");
    if (!box) return;
    if (!weak || weak.n < 1) return;
    var topic = topicOf(examTitle);
    var here = subjectOf(examTitle);
    var worstHere = pct < 50;
    var line;
    if (weak.name === here || worstHere) {
      var what = topic ? "«" + topic + "»" : "«" + here + "»";
      line = '<div class="nzplus-weak"><span class="nzplus-ico">🎯</span><span>أنت أضعف في ' + esc(what) +
        ' (متوسطك ' + (weak.name === here ? weak.pct : pct) + '%) — ذاكرها من صفحة المذاكرة.' +
        ' <a href="study.html">ذاكر دلوقتي</a></span></div>';
    } else {
      line = '<div class="nzplus-weak"><span class="nzplus-ico">🎯</span><span>أضعف مادة عندك دلوقتي: ' + esc(weak.name) +
        ' (متوسط ' + weak.pct + '% في ' + weak.n + ' امتحان) — ذاكرها شوية.' +
        ' <a href="study.html">ذاكر دلوقتي</a></span></div>';
    }
    if (pct >= 85) {
      line = '<div class="nzplus-good"><span class="nzplus-ico">🌟</span><span>مستواك ممتاز في «' + esc(here) + '». خد امتحان تاني وشوف هتوصل لكام.</span></div>' + line;
    }
    box.innerHTML = line;

    // السلسلة: الامتحان ده كمان بيحسب يوم نشاط
    var st = await touchDay();
    if (st) {
      var t = document.createElement("p");
      t.className = "nzplus-sub";
      t.style.marginTop = "12px";
      t.innerHTML = "🔥 سلسلتك: " + (window.nzPlusDays ? window.nzPlusDays(st.current) : st.current + " يوم") + (st.title ? " · شهادتك: " + esc(st.title.icon + " " + st.title.label) : "") +
        ' · <a href="leaderboard.html">شوف المتصدرين</a>';
      card.appendChild(t);
    }
  }

  // ===== تلوين الإجابة الصح في سؤال اليوم =====
  // في الوضع الداكن styles.css فيها قاعدة `html.nz-dark .daily-opts button`
  // أقوى من `.daily-opts button.right`، فبتغطي على الأخضر والأحمر.
  // الحل: بنحط الألوان inline عشان متعتمدش على أي stylesheet، وبنكتب الإجابة نصًا كمان.
  function markDailyAnswer(res, ok) {
    var box = $(".daily-opts");
    if (!box) return;
    var right = null, wrong = null;
    $$("button", box).forEach(function (b) {
      if (b.classList.contains("right")) right = b;
      if (b.classList.contains("wrong")) wrong = b;
    });
    function paint(el, bg, bd, fg) {
      if (!el) return;
      el.style.setProperty("background", bg, "important");
      el.style.setProperty("border-color", bd, "important");
      el.style.setProperty("color", fg, "important");
      el.style.setProperty("font-weight", "800", "important");
    }
    paint(right, "#bbf7d0", "#22c55e", "#14532d");
    paint(wrong, "#fecaca", "#dc2626", "#7f1d1d");
    if (right && !$(".nzplus-tick", right)) {
      var tick = document.createElement("span");
      tick.className = "nzplus-tick";
      tick.textContent = " ✔";
      tick.style.setProperty("color", "#15803d", "important");
      tick.style.setProperty("font-weight", "900", "important");
      right.appendChild(tick);
    }
    if (!ok && right && !$(".nzplus-answer", res)) {
      var letters = { a: "أ", b: "ب", c: "ج", d: "د" };
      var letter = letters[String(right.dataset.k || "").toLowerCase()] || "";
      var txt = String(right.textContent || "").replace("✔", "").trim();
      var line = document.createElement("div");
      line.className = "nzplus-answer";
      line.innerHTML = "الإجابة الصح: <b>" + esc((letter ? letter + ") " : "") + txt) + "</b>";
      var msg = $(".daily-msg", res);
      if (msg && msg.parentNode === res) res.insertBefore(line, msg.nextSibling);
      else res.insertBefore(line, res.firstChild);
    }
  }

  // ===== بعد سؤال اليوم: مشاركة + شهادة =====
  function dailyFinished() {
    var res = $(".daily-res");
    if (!res || res.dataset.nzplusDone) return;
    if (!$(".daily-msg", res)) return;
    res.dataset.nzplusDone = "1";
    var ok = !!$(".daily-msg.ok", res);
    var streakTxt = "";
    var sm = $(".daily-streak", res);
    if (sm) {
      var n = String(sm.textContent || "").match(/(\d+)/);
      if (n) streakTxt = n[1] + " يوم";
    }
    markDailyAnswer(res, ok);
    if (!$(".nzplus-share", res)) res.appendChild(shareButton("daily", streakTxt, null, null, true));
    touchDay().then(function (st) {
      if (!st || !st.title || $(".nzplus-dtitle", res)) return;
      var d = document.createElement("div");
      d.className = "nzplus-dtitle";
      d.style.marginTop = "10px";
      d.innerHTML = '<span class="nzplus-title">' + esc(st.title.icon + " " + st.title.label) + "</span>";
      res.appendChild(d);
    });
  }

  // ===== لينكات جديدة في الهيدر =====
  function navLinks() {
    var nav = $(".site-header nav");
    if (!nav || nav.dataset.nzplus) return;
    nav.dataset.nzplus = "1";
    function has(href) { return !!nav.querySelector('a[href="' + href + '"]'); }
    if (!has("leaderboard.html")) {
      var board = document.createElement("a");
      board.className = "button button-small button-outline";
      board.href = "leaderboard.html";
      board.textContent = "المتصدرين";
      nav.appendChild(board);
    }
    if (!has("about.html")) {
      var about = document.createElement("a");
      about.className = "button button-small button-outline";
      about.href = "about.html";
      about.textContent = "عن الموقع";
      nav.appendChild(about);
    }
  }

  function init() {
    navLinks();
    var res = $("#resultBox");
    if (res) {
      new MutationObserver(examFinished).observe(res, { childList: true, characterData: true, subtree: true, attributes: true });
      examFinished();
    }
    new MutationObserver(dailyFinished).observe(document.body, { childList: true, subtree: true });
    // ملاحظة: اليوم مبيتحسبش بمجرد فتح الموقع. لازم الطالب يحل سؤال اليوم أو يخلّص امتحان.
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.nzPlus = { share: shareButton, touchDay: touchDay, titleFor: titleFor, nextTitle: nextTitle, subjectOf: subjectOf, cairoDate: cairoDate };
})();
