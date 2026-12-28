/* ===== سؤال اليوم + دحيح على الرئيسية ===== */
(function () {
  var N = window.NZ;
  var DUH_LIMIT = 12;

  var SAMPLE_TIPS = [
    'اسألني عن أي درس وأنا أشرحهولك.',
    'مسألة صعبة؟ ابعتهالي وأنا أحلها معاك خطوة بخطوة.',
    'عندك امتحان بكره؟ خليني أراجع معاك أهم حاجة فيه.'
  ];

  var MASCOT =
    '<svg viewBox="0 0 120 120" aria-hidden="true" class="duh-mascot">' +
    '<defs><linearGradient id="nzDuhG" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#0f5b51"/><stop offset="1" stop-color="#06201c"/></linearGradient></defs>' +
    '<circle cx="60" cy="60" r="57" fill="url(#nzDuhG)"/>' +
    '<circle cx="60" cy="60" r="57" fill="none" stroke="#34e0c4" stroke-width="2" opacity=".55"/>' +
    '<line x1="60" y1="30" x2="60" y2="15" stroke="#34e0c4" stroke-width="3" stroke-linecap="round"/>' +
    '<circle cx="60" cy="12" r="5.5" fill="#ffc247"/>' +
    '<rect x="24" y="30" width="72" height="58" rx="21" fill="#082924" stroke="#34e0c4" stroke-width="3"/>' +
    '<ellipse cx="46" cy="55" rx="8.5" ry="9.5" fill="#fff"/><ellipse cx="74" cy="55" rx="8.5" ry="9.5" fill="#fff"/>' +
    '<circle cx="47" cy="57" r="4.4" fill="#06201c"/><circle cx="75" cy="57" r="4.4" fill="#06201c"/>' +
    '<path d="M49 71 Q60 80 71 71" stroke="#ffc247" stroke-width="4" fill="none" stroke-linecap="round"/>' +
    '<circle cx="33" cy="66" r="4" fill="#ffc247" opacity=".35"/><circle cx="87" cy="66" r="4" fill="#ffc247" opacity=".35"/>' +
    '<path d="M31 92h58a6 6 0 0 1 0 12H31a6 6 0 0 1 0-12z" fill="#fff" opacity=".92"/>' +
    '<path d="M60 92v12" stroke="#34e0c4" stroke-width="3"/>' +
    '</svg>';

  function el(id) { return document.getElementById(id); }
  function num(n) { return String(n); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function cairoToday() {
    try { return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function cairoShift(day, n) {
    var d = new Date(day + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function msToNextCairoMidnight() {
    var now = new Date();
    var y, m, d;
    try {
      var parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
      }).formatToParts(now).reduce(function (o, p) { o[p.type] = p.value; return o; }, {});
      y = +parts.year; m = +parts.month; d = +parts.day;
      var wall = Date.UTC(y, m - 1, d, (+parts.hour) % 24, +parts.minute, +parts.second);
      var off = wall - now.getTime();                       // فارق القاهرة عن UTC
      return Math.max(0, Date.UTC(y, m - 1, d + 1, 0, 0, 0) - off - now.getTime());
    } catch (e) {
      return Math.max(0, Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now.getTime());
    }
  }
  function leftLabel(ms) {
    var m = Math.floor(ms / 60000), h = Math.floor(m / 60);
    m = m % 60;
    if (h > 0) return h + ' س ' + m + ' د';
    return m + ' دقيقة';
  }
  function store(k, v) { try { localStorage.setItem('nz:' + k, JSON.stringify(v)); } catch (e) {} }
  function read(k, d) { try { var v = localStorage.getItem('nz:' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }

  function session() {
    return new Promise(function (resolve) {
      var sb = window.supabaseClient;
      if (!sb || !sb.auth) return resolve(null);
      try {
        sb.auth.getSession().then(function (r) {
          resolve((r && r.data && r.data.session && r.data.session.user) || null);
        })['catch'](function () { resolve(null); });
      } catch (e) { resolve(null); }
    });
  }

  // ===== دحيح: الرصيد اليومي =====
  function paintDuhha(user, grade) {
    var box = el('nzDuhha');
    if (!box) return;
    var tip = SAMPLE_TIPS[0];

    if (!user) {
      box.innerHTML =
        '<div class="duh-head"><span class="duh-face">' + MASCOT + '</span>' +
        '<span class="duh-id"><b>دحيح</b><small>مساعدك في المذاكرة</small></span></div>' +
        '<p class="duh-say">أنا دحيح. اسألني في أي حاجة في المنهج وأنا أشرحهالك خطوة بخطوة.</p>' +
        '<div class="duh-locked"><span class="duh-lock">' + N.I.lock + '</span>' +
        '<span><b>دحيح للطلاب المسجلين</b><small>سجل دخولك وارجع اسأل براحتك</small></span></div>' +
        '<a class="duh-btn ghost" href="login.html">سجل دخولك تكلم دحيح</a>';
      return;
    }

    box.innerHTML =
      '<div class="duh-head"><span class="duh-face">' + MASCOT + '</span>' +
      '<span class="duh-id"><b>دحيح</b><small>' + (grade ? N.gLabel(grade) : 'مساعدك في المذاكرة') + '</small></span>' +
      '<span class="duh-quota" id="duhQuota">…</span></div>' +
      '<p class="duh-say" id="duhSay">' + tip + '</p>' +
      '<div class="duh-bal"><span class="duh-bal-l" id="duhBalL">رصيدك النهاردة ١٢ سؤال</span>' +
      '<div class="duh-meter"><i id="duhMeter" style="width:0%"></i></div></div>' +
      '<button class="duh-btn" type="button" id="duhAsk">كلّم دحيح</button>';

    var ask = el('duhAsk');
    if (ask) ask.addEventListener('click', function () {
      var b = document.getElementById('dh-btn');
      if (b) b.click();
      else if (document.getElementById('dh-wrap')) document.getElementById('dh-wrap').click();
    });

    var say = el('duhSay'), k = 1;
    setInterval(function () {
      if (!say) return;
      say.textContent = SAMPLE_TIPS[k % SAMPLE_TIPS.length];
      k++;
    }, 7000);

    var sb = window.supabaseClient;
    if (!sb || !sb.rpc) return;
    try {
      sb.rpc('nz_duhha_take', { p_limit: DUH_LIMIT, p_peek: true }).then(function (r) {
        if (!r || r.error || !r.data) return;
        var row = Array.isArray(r.data) ? r.data[0] : r.data;
        if (!row) return;
        var used = Math.max(0, Math.min(row.used || 0, row.lim || DUH_LIMIT));
        var lim = row.lim || DUH_LIMIT;
        var left = Math.max(0, lim - used);
        var q = el('duhQuota'), m = el('duhMeter'), bl = el('duhBalL'), a = el('duhAsk');
        if (q) q.textContent = left + ' / ' + lim;
        if (m) m.style.width = Math.round(used / lim * 100) + '%';
        if (bl) bl.textContent = left
          ? 'فاضل ' + left + ' سؤال من ' + lim + ' النهاردة'
          : 'خلصت أسئلة النهاردة — بكرة الصبح ' + lim + ' سؤال جديد';
        if (a && !left) {
          a.disabled = true;
          a.textContent = 'خلصت أسئلتك النهاردة';
        }
        if (q) q.classList.toggle('out', !left);
        box.classList.toggle('duh-out', !left);
      })['catch'](function () {});
    } catch (e) {}
  }

  // ===== سؤال اليوم =====
  function paintDaily(user, grade) {
    var box = el('nzDaily');
    if (!box) return;

    if (!user) {
      box.innerHTML =
        '<div class="dq-top"><span class="dq-badge">سؤال اليوم</span></div>' +
        '<h2 class="dq-q">سؤال النهاردة مستنيك</h2>' +
        '<p class="dq-lede">كل يوم سؤال من منهج صفك. سجل دخولك يفتحلك سؤال صفك انت، وتعرف إجابتك صح ولا غلط وليه.</p>' +
        '<div class="dq-lockrow"><span class="duh-lock">' + N.I.lock + '</span><span>الأسئلة للطلاب المسجلين بس</span></div>' +
        '<a class="dq-btn lock" href="login.html">سجل دخولك جاوب سؤال النهاردة</a>';
      return;
    }

    var today = cairoToday();
    var key = 'daily:' + user.id;
    var st = read(key, {}) || {};

    if (st.date === today && st.done) {
      var streak = st.streak || 1;
      box.innerHTML =
        '<div class="dq-top"><span class="dq-badge">سؤال اليوم</span>' +
        (streak > 1 ? '<span class="dq-streak">' + streak + ' أيام متتالية</span>' : '') +
        '<span class="dq-grade">' + N.gLabel(grade) + '</span></div>' +
        '<h2 class="dq-q">' + (st.ok ? 'جاوبت سؤال النهاردة صح' : 'جاوبت سؤال النهاردة') + '</h2>' +
        '<p class="dq-lede">' + (st.ok ? 'شكلها كده هتبقى سلسلة طويلة. كمّل بكره عشان متكسّرهاش.' : 'الغلط بيتعلم — راجع أخطاءك وأنا هستناك بسؤال جديد بكره.') + '</p>' +
        '<div class="dq-next"><span class="dq-next-l">السؤال الجديد بعد</span><b id="dqClock">' + leftLabel(msToNextCairoMidnight()) + '</b></div>' +
        '<a class="dq-btn ghost" href="review.html">راجع أخطاءك</a>';
      tick();
      return;
    }

    box.innerHTML =
      '<div class="dq-top"><span class="dq-badge">سؤال اليوم</span>' +
      (st.streak > 1 ? '<span class="dq-streak">' + st.streak + ' أيام متتالية</span>' : '') +
      '<span class="dq-grade">' + N.gLabel(grade) + '</span></div>' +
      '<div class="dq-load"><span></span><span></span><span></span></div>';

    var sb = window.supabaseClient;
    function fail() {
      box.innerHTML =
        '<div class="dq-top"><span class="dq-badge">سؤال اليوم</span><span class="dq-grade">' + N.gLabel(grade) + '</span></div>' +
        '<h2 class="dq-q">سؤال النهاردة لسه بيتجهّز</h2>' +
        '<p class="dq-lede">ارجع بعد شوية، أو ابدأ امتحان من تحت دلوقتي.</p>' +
        '<a class="dq-btn ghost" href="#examsTitle">شوف الامتحانات</a>';
    }
    if (!sb || !sb.rpc) return fail();

    sb.rpc('nz_daily_question_v2', { p_grade: grade, p_day: today }).then(function (r) {
      var q = (r && !r.error && r.data && r.data.id) ? r.data : null;
      if (!q) return fail();
      show(q);
    })['catch'](fail);

    function show(q) {
      var letters = ['a', 'b', 'c', 'd'];
      var AR = { a: 'أ', b: 'ب', c: 'ج', d: 'د' };
      var opts = letters.filter(function (k) { return q['option_' + k]; });
      box.innerHTML =
        '<div class="dq-top"><span class="dq-badge">سؤال اليوم</span>' +
        (st.streak > 1 ? '<span class="dq-streak">' + st.streak + ' أيام متتالية</span>' : '') +
        '<span class="dq-grade">' + N.gLabel(grade) + '</span></div>' +
        '<h2 class="dq-q">' + (window.nzBidi || N.esc)(q.question_text) + '</h2>' +
        '<div class="dq-opts">' + opts.map(function (k) {
          return '<button class="dq-opt" type="button" data-k="' + k + '"><span class="dq-t">' + N.esc(q['option_' + k]) + '</span><span class="dq-k">' + ({ a: 'أ', b: 'ب', c: 'ج', d: 'د' }[k] || k) + '</span></button>';
        }).join('') + '</div>' +
        '<div class="dq-res" id="dqRes"></div>' +
        '<p class="dq-foot">سؤال جديد كل يوم الصبح — جاوب النهاردة وكمل سلسلتك</p>';

      var locked = false;
      [].forEach.call(box.querySelectorAll('.dq-opt'), function (b) {
        b.addEventListener('click', function () {
          if (locked) return;
          locked = true;
          var pick = b.dataset.k;
          var check = sb.rpc('nz_check_answer', { p_question_id: q.id, p_choice: pick });
          check.then(function (rr) {
            var info = (rr && rr.data) || {};
            var ok = typeof info.ok === 'boolean' ? info.ok : (pick === String(q.correct_option || '').toLowerCase());
            var right = String(info.correct_option || q.correct_option || '').toLowerCase();
            var why = String(info.explanation || q.explanation || '').trim();
            b.classList.add(ok ? 'right' : 'wrong');
            if (!ok) [].forEach.call(box.querySelectorAll('.dq-opt'), function (x) {
              if (x.dataset.k === right) x.classList.add('right');
            });
            var streak = (st.date === cairoShift(today, -1) ? (st.streak || 0) : 0) + 1;
            store(key, { date: today, done: true, ok: ok, streak: streak, uid: user.id });
            var res = el('dqRes');
            if (res) res.innerHTML =
              '<div class="dq-msg ' + (ok ? 'ok' : 'no') + '">' + (ok ? 'إجابتك صح! 🎉' : 'غلط — الصح متعلم عليه بالأخضر') + '</div>' +
              (why ? '<p class="dq-why"><b>ليه؟</b> ' + N.esc(why) + '</p>' : '') +
              '<div class="dq-streakline">' + (streak > 1 ? streak + ' يوم متتالي — رجّع بكره لسؤال جديد' : 'أول يوم في سلسلتك — كمّل بكره') + '</div>';
            var foot = box.querySelector('.dq-foot');
            if (foot) foot.textContent = 'السؤال الجديد بكره الصبح';
          })['catch'](function () { locked = false; });
        });
      });
    }
  }

  function tick() {
    setInterval(function () {
      var c = el('dqClock');
      if (c) c.textContent = leftLabel(msToNextCairoMidnight());
    }, 30000);
  }


  /* ===== وش دحيح واحد في كل مكان: كارت الرئيسية + الزرار العايم + هيدر الشات ===== */
  var FACE_SVG = MASCOT.replace('<svg ', '<svg data-nz-face="1" ');
  function paintFace(box) {
    if (!box) return;
    if (box.querySelector('svg[data-nz-face]')) return;
    box.innerHTML = FACE_SVG;
  }
  function unifyFaces() {
    paintFace(el('dh-btn'));
    [].forEach.call(document.querySelectorAll('.dh-av'), paintFace);
  }
  function watchFaces() {
    unifyFaces();
    if (!window.MutationObserver) return;
    try {
      new MutationObserver(unifyFaces).observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }

  document.addEventListener('DOMContentLoaded', function () {
    watchFaces();
    session().then(function (user) {
      var grade = null;
      var p = (window.myGrade ? window.myGrade()['catch'](function () { return null; }) : Promise.resolve(null));
      p.then(function (me) {
        grade = (me && me.grade) || null;
        paintDuhha(user, grade);
        paintDaily(user, grade);
      })['catch'](function () {
        paintDuhha(user, null);
        paintDaily(user, null);
      });
    });
  });
})();
