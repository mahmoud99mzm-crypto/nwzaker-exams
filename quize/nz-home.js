
/* ===== الرئيسية ===== */
(function () {
  var N = window.NZ, I = N.I, SUBS = N.SUBS, esc = N.esc;

  function loadExams() {
    return new Promise(function (resolve) {
      var sb = window.supabaseClient;
      if (sb && sb.from) {
        try {
          sb.from('exams').select('id,title,description,duration_minutes,grade,created_at')
            .then(function (r) { resolve(r && r.data && r.data.length ? r.data : (window.NZ_EXAMS || [])); })
            .catch(function () { resolve(window.NZ_EXAMS || []); });
          return;
        } catch (e) {}
      }
      resolve(window.NZ_EXAMS || []);
    });
  }

  function examCard(row) {
    return '<article class="ecard">' +
      '<div class="ecard-top"><span class="ecard-ico">' + I.exam + '</span><span class="ecard-time">' + esc(N.mins(row)) + '</span></div>' +
      '<h4>' + esc(row.title) + '</h4>' +
      '<p>' + esc(row.description || 'اختبر معلوماتك وابدأ الامتحان.') + '</p>' +
      '<a class="ecard-btn" href="questions.html?exam_id=' + encodeURIComponent(row.id) + '">ابدأ الامتحان ' + I.arrow + '</a>' +
      '</article>';
  }

  function subjectCard(s, items) {
    var seen = {}, n = 0, first = null, last = null, list = window.GRADES || [];
    items.forEach(function (r) { var g = N.gradeOf(r); if (g && !seen[g]) { seen[g] = 1; n++; } });
    for (var i = 0; i < list.length; i++) if (seen[list[i][0]]) { if (!first) first = list[i][1]; last = list[i][1]; }
    var range = first ? (first === last ? first : first + ' – ' + last) : 'لكل الصفوف';
    return '<article class="scard">' +
      '<a class="sc-art ' + s.tint + '" href="subject.html?s=' + s.slug + '">' +
        '<span class="sc-pattern" aria-hidden="true"></span>' +
        '<span class="sc-ico" aria-hidden="true">' + s.ico + '</span>' +
        '<span class="sc-badge">' + items.length + ' امتحان</span>' +
        '<span class="sc-name">' + esc(s.name) + '</span>' +
        '<span class="sc-grade">' + n + ' صفوف</span>' +
      '</a>' +
      '<div class="sc-body"><h3>' + esc(s.name) + '</h3><p>' + esc(range) + '</p>' +
      '<a class="sc-btn" href="subject.html?s=' + s.slug + '">ابدأ المادة ' + I.arrow + '</a></div>' +
      '</article>';
  }

  // صف الطالب (لو داخل): بنعرض في «الامتحانات المتاحة» امتحانات صفه بس.
  // الزائر أو الطالب اللي صفه مش معروف بيشوف الكتالوج كله زي الأول.
  var userGrade = null, allExams = null;

  function shownExams(exams) {
    if (!userGrade) return exams;
    return exams.filter(function (r) {
      var g = N.gradeOf(r);
      return !g || g === userGrade; // !g = امتحان «كل الصفوف»
    });
  }

  function render(all) {
    allExams = all || allExams || [];
    var exams = shownExams(allExams);
    var bySub = {};
    SUBS.forEach(function (s) { bySub[s.slug] = []; });
    exams.forEach(function (r) { bySub[N.subjectOf(r.title).slug].push(r); });
    var live = SUBS.filter(function (s) { return bySub[s.slug].length; });

    var rail = document.getElementById('scards');
    if (rail) rail.innerHTML = live.map(function (s) { return subjectCard(s, bySub[s.slug]); }).join('');
    var rc = document.getElementById('railCount');
    if (rc) rc.textContent = live.length + ' مواد';

    var secs = document.getElementById('examSections');
    if (secs) {
      secs.innerHTML = SUBS.map(function (s) {
        var items = bySub[s.slug];
        if (!items.length) return '';
        return '<section class="subject" id="s-' + s.slug + '">' +
          '<div class="sub-head"><h3>' + esc(s.name) + '</h3><em>' + items.length + ' امتحان</em></div>' +
          '<div class="grid">' + items.map(examCard).join('') + '</div></section>';
      }).join('');
    }
    var ec = document.getElementById('examCount'); if (ec) ec.textContent = exams.length + ' امتحان';
    var et = document.getElementById('examsTitle');
    if (et) et.textContent = userGrade ? 'امتحانات ' + window.gradeLabel(userGrade) : 'الامتحانات المتاحة';
    // إحصائيات المنصة من كل الداتا، مش من المفروض للطالب
    var se = document.getElementById('statExams'); if (se) se.textContent = allExams.length;
    var ss = document.getElementById('statSubjects'); if (ss) ss.textContent = live.length;
    var gAll = {}; allExams.forEach(function (r) { var g = N.gradeOf(r); if (g) gAll[g] = 1; });
    var sg = document.getElementById('statGrades'); if (sg) sg.textContent = Object.keys(gAll).length;
  }

  function sliders() {
    var track = document.getElementById('slides');
    var dots = [].slice.call(document.querySelectorAll('.dots b'));
    var i = 0, n = dots.length || 1;
    function shift(el, px, ms) {
      if (!el) return;
      el.style.transition = ms ? 'transform ' + ms + 'ms cubic-bezier(.4,0,.2,1)' : 'none';
      el.style.transform = 'translateX(' + px + 'px)';
    }
    function go(k, instant) {
      i = (k + n) % n;
      shift(track, i * track.clientWidth, instant ? 0 : 550);
      dots.forEach(function (d, j) { d.classList.toggle('on', j === i); });
    }
    var next = document.querySelector('.bnext'), prev = document.querySelector('.bprev');
    if (next) next.addEventListener('click', function () { go(i + 1); });
    if (prev) prev.addEventListener('click', function () { go(i - 1); });
    dots.forEach(function (d, j) { d.addEventListener('click', function () { go(j); }); });
    setInterval(function () { go(i + 1); }, 9000);

    var rail = document.getElementById('scards'), k = 0, rt = null;
    var rPrev = document.getElementById('railPrev'), rNext = document.getElementById('railNext');
    function cards() { return rail ? [].slice.call(rail.children) : []; }
    function cw() { var c = cards(); return c.length ? c[0].getBoundingClientRect().width + 14 : 0; }
    function vis() {
      var c = cards();
      if (!c.length || !rail) return 1;
      return Math.max(1, Math.round((rail.clientWidth + 14) / cw()));
    }
    function maxK() { return Math.max(0, cards().length - vis()); }
    function paintNav() {
      // الأسهم بتلف زي البانر، فمفيش سهم مقفول — بنخفيها بس لو كل المواد ظاهرة
      var stage = rail && rail.parentNode;
      if (stage && stage.classList) stage.classList.toggle('no-nav', maxK() === 0);
    }
    function goRail(nk) {
      var mx = maxK();
      if (mx <= 0) return;
      k = nk < 0 ? mx : (nk > mx ? 0 : nk);
      shift(rail, k * cw(), 500);
      paintNav();
    }
    function step() {
      var c = cards(); if (!c.length) return;
      k = (k >= maxK() ? 0 : k + 1);
      shift(rail, k * cw(), 700);
      paintNav();
    }
    function play() { clearInterval(rt); rt = setInterval(step, 4500); }
    if (rail) {
      rail.addEventListener('mouseenter', function () { clearInterval(rt); });
      rail.addEventListener('mouseleave', play);
      setTimeout(play, 1500);
      setTimeout(paintNav, 400);
      window.addEventListener('resize', paintNav);
    }
    if (rPrev) rPrev.addEventListener('click', function () { clearInterval(rt); goRail(k <= 0 ? maxK() : k - 1); setTimeout(play, 9000); });
    if (rNext) rNext.addEventListener('click', function () { clearInterval(rt); goRail(k + 1); setTimeout(play, 9000); });
    [track, rail].forEach(function (el) {
      if (!el) return;
      var x0 = null;
      el.addEventListener('pointerdown', function (e) { x0 = e.clientX; });
      el.addEventListener('pointerup', function (e) {
        if (x0 === null) return;
        var dx = e.clientX - x0; x0 = null;
        if (Math.abs(dx) < 40) return;
        if (el === track) { if (dx > 0) go(i - 1); else go(i + 1); }
        else { goRail(k + (dx > 0 ? -1 : 1)); }
      });
    });
  }

  function paintUser() {
    var cta = document.getElementById('nzLoginCta');
    var hello = document.getElementById('nzHello');
    function paint(user, name) {
      if (cta) {
        var sp = cta.querySelector('span');
        if (sp) sp.textContent = user ? 'حسابي' : 'تسجيل الدخول';
        cta.setAttribute('href', user ? 'profile.html' : 'login.html');
      }
      if (hello && name) hello.textContent = 'أهلاً يا ' + name;
    }
    var tries = 0;
    (function wait() {
      var sb = window.supabaseClient;
      if (!sb || !sb.auth) { if (++tries < 40) return setTimeout(wait, 100); return; }
      try {
        sb.auth.getSession().then(function (r) {
          var u = r && r.data && r.data.session && r.data.session.user;
          paint(u);
          if (u && window.myGrade) window.myGrade().then(function (me) {
            paint(u, me && me.name);
            var g = window.normGrade(me && me.grade);
            if (g && g !== userGrade) { userGrade = g; if (allExams) render(allExams); }
          }).catch(function () {});
        }).catch(function () {});
        if (sb.auth.onAuthStateChange) sb.auth.onAuthStateChange(function (_e, s) { paint(s && s.user); });
      } catch (e) {}
    })();
  }

  // عدّاد «راجع أخطاءك»: لو nz-review.js موجود بنقرا منه نفس الرقم
  function paintReview() {
    var r = window.nzReview;
    if (!r || !r.data || !r.data.load || !r.core || !r.core.count) return;
    try {
      r.data.load().then(function (out) {
        var badge = document.getElementById('stripCount');
        var stat = document.getElementById('statReview');
        var sub = document.querySelector('.st-txt small');
        if (out && out.error === 'login') {
          if (sub) sub.textContent = 'سجل دخولك عشان نجمّع أخطاءك';
          return;
        }
        if (!out || out.error) return;
        var n = r.core.count(out.rows) || 0;
        if (badge) badge.textContent = n;
        if (stat) stat.textContent = n;
        if (sub) sub.textContent = n ? 'فاضل ' + n + ' سؤال محتاج مراجعة' : 'مفيش أخطاء عندك دلوقتي';
      })['catch'](function () {});
    } catch (e) {}
  }

  function search() {
    var input = document.getElementById('nzExamSearch');
    if (!input) return;
    input.addEventListener('input', function () {
      var q = N.norm(input.value);
      [].slice.call(document.querySelectorAll('#examSections .subject')).forEach(function (sec) {
        var shown = 0;
        [].slice.call(sec.querySelectorAll('.ecard')).forEach(function (c) {
          var h = c.querySelector('h4');
          var hit = !q || N.norm(h ? h.textContent : '').indexOf(q) > -1;
          c.style.display = hit ? '' : 'none';
          if (hit) shown++;
        });
        sec.style.display = shown ? '' : 'none';
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    sliders(); paintUser(); paintReview(); search();
    loadExams().then(render).catch(function () { render(window.NZ_EXAMS || []); });
  });
})();
