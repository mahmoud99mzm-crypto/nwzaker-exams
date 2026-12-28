
/* ===== صفحة المادة ===== */
(function () {
  var N = window.NZ, I = N.I, esc = N.esc;
  var slug = new URLSearchParams(location.search).get('s') || 'eloom';
  var SUB = N.bySlug(slug);

  var exams = [], videos = [], sums = [], mine = [];
  var userGrade = null, hasGrade = false, activeGrade = null;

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
  function loadVideos() {
    return new Promise(function (resolve) {
      var sb = window.supabaseClient;
      if (sb && sb.from) {
        try {
          sb.from('videos').select('id,title,grade,youtube_url,created_at')
            .then(function (r) { resolve(r && r.data ? r.data : []); }).catch(function () { resolve([]); });
          return;
        } catch (e) {}
      }
      resolve([]);
    });
  }
  function loadSums() {
    return new Promise(function (resolve) {
      var sb = window.supabaseClient;
      if (sb && sb.from) {
        try {
          sb.from('summaries').select('id,title,grade,file_url')
            .then(function (r) { resolve(r && !r.error && r.data ? r.data : []); }).catch(function () { resolve([]); });
          return;
        } catch (e) {}
      }
      resolve([]);
    });
  }

  function paintPager() {
    var list = N.SUBS || [];
    if (!list.length) return;
    var at = -1;
    for (var i = 0; i < list.length; i++) if (list[i].slug === slug) at = i;
    if (at < 0) return;
    var prev = list[(at - 1 + list.length) % list.length];
    var next = list[(at + 1) % list.length];
    var a = document.getElementById('spPrev'), b = document.getElementById('spNext');
    if (a) {
      a.href = 'subject.html?s=' + encodeURIComponent(prev.slug);
      a.querySelector('b').textContent = prev.name;
      a.querySelector('.sp-ico').style.color = '';
    }
    if (b) {
      b.href = 'subject.html?s=' + encodeURIComponent(next.slug);
      b.querySelector('b').textContent = next.name;
    }
  }

  function paintHero() {
    document.getElementById('crumbName').textContent = SUB.name;
    document.getElementById('heroName').textContent = SUB.name;
    document.getElementById('heroIco').innerHTML = SUB.ico || '';
    document.getElementById('subHero').className = 'sub-hero ' + SUB.tint;
    var seen = {};
    mine.forEach(function (r) { var g = N.gradeOf(r); if (g) seen[g] = 1; });
    var badge;
    if (hasGrade && userGrade) {
      var own = mine.filter(function (r) { return N.gradeOf(r) === userGrade; }).length;
      badge = own + ' امتحان · ' + N.gLabel(userGrade);
    } else {
      badge = mine.length + ' امتحان · ' + Object.keys(seen).length + ' صفوف';
    }
    document.getElementById('heroBadge').textContent = badge;
    document.getElementById('heroDesc').textContent = 'امتحانات، فيديوهات شرح، وملخصات ' + SUB.name + ' في مكان واحد.';
    document.title = SUB.name + ' — مذاكرتي';
  }

  function paintChips() {
    var box = document.getElementById('chips');
    var present = {}, list = window.GRADES || [];
    mine.forEach(function (r) { var g = N.gradeOf(r); if (g) present[g] = 1; });
    videos.forEach(function (v) { if (N.subjectOf(v.title).slug === SUB.slug) { var g = N.gradeOf(v); if (g) present[g] = 1; } });
    var keys = list.map(function (x) { return x[0]; }).filter(function (k) { return present[k]; });
    if (!keys.length) keys = list.map(function (x) { return x[0]; });
    activeGrade = (userGrade && keys.indexOf(userGrade) > -1) ? userGrade : keys[0];
    box.innerHTML = keys.map(function (k) {
      var locked = hasGrade && userGrade && k !== userGrade;
      return '<button class="gchip' + (k === activeGrade ? ' on' : '') + '" data-g="' + k + '"' +
        (locked ? ' disabled title="محتوى صفك بس"' : '') + '>' + esc(N.gLabel(k)) +
        '<span class="glock">' + I.lock + '</span></button>';
    }).join('');
    [].slice.call(box.querySelectorAll('.gchip')).forEach(function (b) {
      if (b.disabled) return;
      b.addEventListener('click', function () {
        activeGrade = b.dataset.g;
        [].slice.call(box.querySelectorAll('.gchip')).forEach(function (x) { x.classList.toggle('on', x === b); });
        paintPanels();
      });
    });
  }

  function paintExams() {
    var grid = document.getElementById('examsGrid');
    var items = mine.filter(function (r) {
      var g = N.gradeOf(r);
      return !activeGrade || !g || g === activeGrade; // !g = امتحان «كل الصفوف» بيظهر مع أي صف
    });
    if (!items.length) {
      grid.innerHTML = '<p class="empty">مفيش امتحانات لمادة ' + esc(SUB.name) + ' في ' + esc(N.gLabel(activeGrade)) + ' لسه.</p>';
      return 0;
    }
    grid.innerHTML = items.map(function (row) {
      return '<article class="ecard">' +
        '<div class="ecard-top"><span class="ecard-ico">' + I.exam + '</span><span class="ecard-time">' + esc(N.mins(row)) + '</span></div>' +
        '<h4>' + esc(row.title) + '</h4>' +
        '<p>' + esc(row.description || 'اختبر معلوماتك وابدأ الامتحان.') + '</p>' +
        '<a class="ecard-btn" href="questions.html?exam_id=' + encodeURIComponent(row.id) + '">ابدأ الامتحان ' + I.arrow + '</a>' +
        '</article>';
    }).join('');
    return items.length;
  }

  function paintVideos() {
    var grid = document.getElementById('videosGrid');
    var items = videos.filter(function (v) {
      if (N.subjectOf(v.title).slug !== SUB.slug) return false;
      var g = N.gradeOf(v);
      return !activeGrade || g === activeGrade || !g;
    });
    if (!items.length) {
      grid.innerHTML = '<p class="empty">مفيش فيديوهات شرح لمادة ' + esc(SUB.name) + ' في ' + esc(N.gLabel(activeGrade)) + ' لسه.</p>';
      return 0;
    }
    grid.innerHTML = items.map(function (v) {
      var id = N.ytId(v.youtube_url);
      var art = id
        ? '<span class="v-art" style="background-image:url(https://img.youtube.com/vi/' + id + '/hqdefault.jpg)"><span class="v-play">' + I.play + '</span></span>'
        : '<span class="v-art"><span class="v-play">' + I.play + '</span></span>';
      return '<article class="vcard"><a class="v-link" href="' + esc(v.youtube_url || 'videos.html') + '" target="_blank" rel="noopener">' +
        art + '<div class="v-body"><h4>' + esc(v.title) + '</h4><p>' + esc(N.gLabel(N.gradeOf(v))) + '</p></div></a></article>';
    }).join('');
    return items.length;
  }

  function paintSums() {
    var box = document.getElementById('sumsList');
    var items = sums.filter(function (s) {
      var g = window.normGrade ? window.normGrade(s.grade) : s.grade;
      return !activeGrade || g === activeGrade || !g;
    });
    if (!items.length) {
      box.innerHTML = '<p class="empty">مفيش ملخصات لمادة ' + esc(SUB.name) + ' في ' + esc(N.gLabel(activeGrade)) + ' لسه.</p>';
      return 0;
    }
    box.innerHTML = items.map(function (s) {
      return '<a class="srow" href="' + esc(s.file_url || '#') + '" target="_blank" rel="noopener"><b>' + esc(s.title) + '</b><span>' + esc(N.gLabel(window.normGrade ? window.normGrade(s.grade) : s.grade)) + '</span></a>';
    }).join('');
    return items.length;
  }

  function paintPanels() {
    var nE = paintExams(), nV = paintVideos(), nS = paintSums();
    if (hasGrade) {
      document.getElementById('cExams').textContent = nE;
      document.getElementById('cVideos').textContent = nV;
      document.getElementById('cSums').textContent = nS;
    } else {
      document.getElementById('cExams').textContent = '';
      document.getElementById('cVideos').textContent = '';
      document.getElementById('cSums').textContent = '';
    }
  }

  function tabs() {
    var btns = [].slice.call(document.querySelectorAll('.tab-btn'));
    var pans = [].slice.call(document.querySelectorAll('.panel'));
    function open(b) {
      btns.forEach(function (x) { x.classList.toggle('on', x === b); });
      pans.forEach(function (p) { p.classList.toggle('on', p.id === 'p-' + b.dataset.p); });
    }
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        if (document.body.classList.contains('is-guest')) return;
        open(b);
      });
    });
    var want = new URLSearchParams(location.search).get('tab');
    if (want) {
      var hit = btns.filter(function (b) { return b.dataset.p === want; })[0];
      if (hit && !document.body.classList.contains('is-guest')) open(hit);
    }
  }

  function gate(open, session) {
    document.body.classList.toggle('is-guest', !open);
    if (!open && session) {
      var card = document.querySelector('#gate .gate-card');
      if (!card) return;
      card.querySelector('h3').textContent = 'اختار صفك عشان تشوف محتواك';
      card.querySelector('p').textContent = 'حسابك مش متسجل عليه صف دراسي. اختار صفك من صفحة حسابي، وبعدها هيفتحلك محتوى صفك بس.';
      var b = card.querySelector('.gate-btn');
      b.textContent = 'افتح حسابي'; b.setAttribute('href', 'profile.html');
      card.querySelector('.gate-alt').textContent = 'بعد ما تحفظ صفك، ارجع للصفحة دي وهتلاقي المحتوى مفتوح.';
    }
  }

  function boot() {
    var tries = 0;
    (function wait() {
      var sb = window.supabaseClient;
      if ((!sb || !sb.auth) && ++tries < 40) return setTimeout(wait, 100);
      var pMe = (window.myGrade ? window.myGrade().catch(function () { return null; }) : Promise.resolve(null));
      pMe.then(function (me) {
        hasGrade = !!(me && me.grade);
        userGrade = (me && me.grade) || null;
        var cta = document.getElementById('nzLoginCta');
        if (cta) {
          var sp = cta.querySelector('span');
          if (sp) sp.textContent = me ? 'حسابي' : 'تسجيل الدخول';
          cta.setAttribute('href', me ? 'profile.html' : 'login.html');
        }
        gate(hasGrade, !!me);
        return Promise.all([loadExams(), loadVideos(), loadSums()]);
      }).then(function (all) {
        exams = all[0] || []; videos = all[1] || []; sums = all[2] || [];
        mine = exams.filter(function (r) { return N.subjectOf(r.title).slug === SUB.slug; });
        paintHero();        paintPager(); paintChips(); paintPanels(); tabs();
      }).catch(function (e) {
        if (window.console) console.warn('nz subject', e);
        gate(false);
      });
    })();
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
