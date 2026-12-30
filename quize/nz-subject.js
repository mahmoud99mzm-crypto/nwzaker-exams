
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
  var VCOLS = 'id,title,grade,youtube_url,video_path,description,summary_path,summary_text,created_at';

  function loadVideos() {
    return new Promise(function (resolve) {
      var sb = window.supabaseClient;
      if (!sb || !sb.from) return resolve([]);
      function run(cols) {
        return new Promise(function (ok) {
          try {
            sb.from('videos').select(cols).order('created_at', { ascending: false })
              .then(function (r) { ok(r || {}); })
              .catch(function (e) { ok({ error: e }); });
          } catch (e) { ok({ error: e }); }
        });
      }
      run(VCOLS + ',subject').then(function (r) {
        if (!r.error && r.data) return resolve(r.data);
        // عمود subject لسه مش موجود في الجدول؟ نقرا من غيره ونرجع لتخمين العنوان
        run(VCOLS).then(function (r2) { resolve(!r2.error && r2.data ? r2.data : []); });
      });
    });
  }

  // مادة الفيديو: عمود videos.subject لو موجود وفيه قيمة معروفة، وإلا تخمين من العنوان
  function slugOf(text) {
    var t = N.norm(text), best = null, bestScore = 0;
    for (var i = 0; i < N.SUBS.length; i++) {
      var kw = N.SUBS[i].kw, sc = 0;
      for (var j = 0; j < kw.length; j++) if (t.indexOf(kw[j]) > -1) sc += 10;
      if (sc > bestScore) { bestScore = sc; best = N.SUBS[i].slug; }
    }
    return best;
  }
  function videoSlug(v) {
    var s = v && v.subject != null ? String(v.subject).trim() : '';
    if (s) { var a = slugOf(s); if (a) return a; }
    return slugOf(v && v.title) || 'other';
  }
  function fileUrl(path) {
    if (!path) return '';
    try {
      var r = window.supabaseClient.storage.from('videos').getPublicUrl(String(path));
      return (r && r.data && r.data.publicUrl) || '';
    } catch (e) { return ''; }
  }
  function logView(vid) {
    var sb = window.supabaseClient;
    if (!sb || !vid) return;
    try {
      sb.auth.getSession().then(function (s) {
        var uid = s && s.data && s.data.session && s.data.session.user && s.data.session.user.id;
        if (!uid) return;
        sb.from('video_views').insert({ user_id: uid, video_id: vid }).then(function () {}, function () {});
      });
    } catch (e) {}
  }
  // مشغل يوتيوب: مودال مليان الشاشة، وبيفتح يوتيوب في تاب تاني لو الإيمبد اتمنع
  function openVideo(id, title) {
    closeVideo();
    var wrap = document.createElement('div');
    wrap.className = 'nz-vmodal';
    wrap.innerHTML =
      '<div class="nz-vmodal-box" role="dialog" aria-modal="true">' +
        '<div class="nz-vmodal-head"><b>' + esc(title || '') + '</b>' +
          '<button class="nz-vclose" type="button" aria-label="قفل">×</button></div>' +
        '<div class="nz-vframe"><iframe src="https://www.youtube.com/embed/' + id +
          '?autoplay=1&rel=0&playsinline=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>' +
        '<a class="nz-vopen" href="https://www.youtube.com/watch?v=' + id + '" target="_blank" rel="noopener">الفيديو مش شغال؟ افتحه على يوتيوب</a>' +
      '</div>';
    document.body.appendChild(wrap);
    document.body.style.overflow = 'hidden';
    wrap.addEventListener('click', function (e) {
      if (e.target === wrap || (e.target.closest && e.target.closest('.nz-vclose'))) closeVideo();
    });
    document.addEventListener('keydown', escClose);
  }
  function escClose(e) { if (e.key === 'Escape') closeVideo(); }
  function closeVideo() {
    var m = document.querySelector('.nz-vmodal');
    if (m) m.remove();
    document.body.style.overflow = '';
    document.removeEventListener('keydown', escClose);
  }

  var SUMCOLS = 'id,title,grade,file_url';
  var SUM_ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>';
  var SUM_CSS =
    '.slist .srow{display:flex;align-items:center;gap:12px;background:#fff;border:1px solid var(--line,#dbe8e4);' +
    'border-radius:16px;padding:12px 14px;text-decoration:none;box-shadow:0 10px 20px -22px rgba(11,42,38,.9);' +
    'transition:border-color .15s,box-shadow .15s}' +
    '.slist .srow:hover{border-color:#34e0c4;box-shadow:0 12px 24px -18px rgba(15,118,110,.35)}' +
    '.slist .srow-ico{flex:0 0 auto;width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:#e6fbf5;color:#0f766e}' +
    '.slist .srow-ico svg{width:20px;height:20px}' +
    '.slist .srow-t{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1;text-align:start}' +
    '.slist .srow-t b{font-weight:800;font-size:1rem;color:var(--ink,#08201c);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.slist .srow-t small{font-size:.78rem;font-weight:700;color:var(--muted,#4e6b66)}' +
    '.slist .srow-go{flex:0 0 auto;font-size:.82rem;font-weight:800;color:#0f766e;background:#e6fbf5;border-radius:999px;padding:6px 12px}' +
    'html.nz-dark .slist .srow{background:#0f1f1c;border-color:#1d3630;box-shadow:none}' +
    'html.nz-dark .slist .srow-t b{color:#e8f5f1}' +
    'html.nz-dark .slist .srow-t small{color:#9dc0b8}' +
    'html.nz-dark .slist .srow-ico,html.nz-dark .slist .srow-go{background:#132a26;color:#34e0c4}';
  function injectSumCss() {
    if (document.getElementById('nz-sub-sums-css')) return;
    var st = document.createElement('style');
    st.id = 'nz-sub-sums-css';
    st.textContent = SUM_CSS;
    document.head.appendChild(st);
  }

  function loadSums() {
    return new Promise(function (resolve) {
      var sb = window.supabaseClient;
      if (!sb || !sb.from) return resolve([]);
      function run(cols, ordered) {
        return new Promise(function (ok) {
          try {
            var q = sb.from('summaries').select(cols);
            if (ordered) q = q.order('created_at', { ascending: false });
            q.then(function (r) { ok(r || {}); }).catch(function (e) { ok({ error: e }); });
          } catch (e) { ok({ error: e }); }
        });
      }
      // لو عمود subject (أو created_at) لسه مش موجود، نرجع للأعمدة القديمة
      run(SUMCOLS + ',subject,created_at', true).then(function (r) {
        if (!r.error && r.data) return resolve(r.data);
        run(SUMCOLS, false).then(function (r2) { resolve(!r2.error && r2.data ? r2.data : []); });
      });
    });
  }

  // مادة الملخص: عمود summaries.subject لو موجود، وإلا تخمين من العنوان.
  // '' معناها مش عارفين مادته — بنعرضه في كل المواد عشان ملخص قديم مايختفيش.
  function sumSlug(s) {
    var sub = s && s.subject != null ? String(s.subject).trim() : '';
    if (sub) return slugOf(sub) || 'other';
    return slugOf(s && s.title) || '';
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
    videos.forEach(function (v) { if (videoSlug(v) === SUB.slug) { var g = N.gradeOf(v); if (g) present[g] = 1; } });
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
      if (videoSlug(v) !== SUB.slug) return false;
      var g = N.gradeOf(v);
      return !activeGrade || g === activeGrade || !g;
    });
    if (!items.length) { grid.innerHTML = ''; return 0; }
    grid.innerHTML = items.map(function (v) {
      var id = window.youtubeId ? window.youtubeId(v.youtube_url) : N.ytId(v.youtube_url);
      var f = fileUrl(v.video_path);
      var art;
      if (f) {
        art = '<span class="v-art v-art-file"><video src="' + esc(f) + '" preload="metadata" playsinline controls controlslist="nodownload"></video></span>';
      } else if (id) {
        art = '<span class="v-art" style="background-image:url(https://img.youtube.com/vi/' + esc(id) + '/hqdefault.jpg)">' +
          '<button class="v-play" type="button" data-yt="' + esc(id) + '" data-title="' + esc(v.title) + '" aria-label="تشغيل الفيديو">' + I.play + '</button></span>';
      } else {
        art = '<span class="v-art"><span class="v-play">' + I.play + '</span></span>';
      }
      var sumUrl = fileUrl(v.summary_path);
      var sumText = String(v.summary_text || '').trim();
      var desc = String(v.description || '').trim() || N.gLabel(N.gradeOf(v));
      return '<article class="vcard" data-vid="' + esc(v.id) + '">' + art +
        '<div class="v-body"><h4>' + esc(v.title) + '</h4><p>' + esc(desc) + '</p>' +
        (sumUrl ? '<a class="v-sum" href="' + esc(sumUrl) + '" target="_blank" rel="noopener">الملخص (ملف)</a>' : '') +
        (sumText ? '<details class="v-sumtxt"><summary>الملخص</summary><p>' + esc(sumText) + '</p></details>' : '') +
        '</div></article>';
    }).join('');
    [].slice.call(grid.querySelectorAll('.v-play[data-yt]')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        openVideo(btn.dataset.yt, btn.dataset.title);
        var card = btn.closest('.vcard');
        logView(card && card.dataset.vid);
      });
    });
    [].slice.call(grid.querySelectorAll('.v-art-file video')).forEach(function (vd) {
      vd.addEventListener('play', function () {
        var card = vd.closest('.vcard');
        logView(card && card.dataset.vid);
      }, { once: true });
    });
    return items.length;
  }

  function paintSums() {
    var box = document.getElementById('sumsList');
    var items = sums.filter(function (s) {
      var sg = sumSlug(s);
      if (sg && sg !== SUB.slug) return false; // ملخص مادة تانية
      var g = window.normGrade ? window.normGrade(s.grade) : s.grade;
      return !activeGrade || g === activeGrade || !g;
    });
    if (!items.length) {
      box.innerHTML = '<p class="empty">مفيش ملخصات لمادة ' + esc(SUB.name) + ' في ' + esc(N.gLabel(activeGrade)) + ' لسه.</p>';
      return 0;
    }
    injectSumCss();
    box.innerHTML = items.map(function (s) {
      var g = N.gLabel(window.normGrade ? window.normGrade(s.grade) : s.grade);
      return '<a class="srow" href="' + esc(s.file_url || '#') + '" target="_blank" rel="noopener">' +
        '<i class="srow-ico" aria-hidden="true">' + SUM_ICO + '</i>' +
        '<span class="srow-t"><b>' + esc(s.title) + '</b><small>' + esc(g) + ' · PDF</small></span>' +
        '<span class="srow-go">فتح</span></a>';
    }).join('');
    return items.length;
  }

  function paintPanels() {
    var nE = paintExams(), nV = paintVideos(), nS = paintSums();
    // مفيش فيديوهات للمادة دي؟ التاب كله يختفي بدل ما يبقى قسم فاضي
    var vBtn = document.querySelector('.tab-btn[data-p="videos"]');
    var vPan = document.getElementById('p-videos');
    if (vBtn) vBtn.style.display = nV ? '' : 'none';
    if (!nV && vPan && vPan.classList.contains('on')) {
      vPan.classList.remove('on');
      var eBtn = document.querySelector('.tab-btn[data-p="exams"]');
      var ePan = document.getElementById('p-exams');
      if (eBtn) eBtn.classList.add('on');
      if (ePan) ePan.classList.add('on');
    }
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
    // بنعمل نسخة جديدة من الأزرار عشان أي مستمع قديم يتشال ومايتكررش
    [].slice.call(document.querySelectorAll('.tab-btn')).forEach(function (b) {
      if (b.parentNode) b.parentNode.replaceChild(b.cloneNode(true), b);
    });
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
