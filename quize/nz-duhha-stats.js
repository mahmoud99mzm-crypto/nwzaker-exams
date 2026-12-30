/* ===== دحيح عارف أرقام المنصة =====
   بيجيب إحصائيات المنصة من الدالة nz_platform_stats (أو من الجداول
   العامة لو الدالة لسه مش متشغلة)، وبعدين بيحط سطر الحقائق جوّه أي
   سؤال رايح لـ /api/duhha. الطالب بيشوف سؤاله زي ما هو. */
(function () {
  var CACHE_KEY = 'nz:platformStats:v1';
  var TTL = 10 * 60 * 1000;
  var state = { at: 0, line: '' };

  function sb() { return window.supabaseClient || null; }
  function gl(k) {
    try { return (window.gradeLabel && window.gradeLabel(k)) || k || ''; }
    catch (e) { return k || ''; }
  }
  function grades(obj) {
    if (!obj || typeof obj !== 'object') return '';
    var keys = Object.keys(obj).filter(function (k) { return k && k !== 'null'; });
    keys.sort();
    return keys.map(function (k) { return gl(k) + ' ' + obj[k]; }).join('، ');
  }
  // أرقام بس — أسماء الطلاب مكانها صفحة المتصدرين ومش بتروح للمساعد
  function perGradeTop(obj) {
    if (!obj || typeof obj !== 'object') return '';
    var keys = Object.keys(obj).filter(function (k) { return k && k !== 'null'; });
    keys.sort();
    return keys.map(function (k) {
      var v = obj[k] || {};
      var one = gl(k) + ' أعلى ' + v.best + '%';
      if (v.above80) one += ' و' + v.above80 + ' فوق 80%';
      return one;
    }).join('، ');
  }

  function buildLine(s) {
    if (!s) return '';
    var bits = [];
    if (s.students_total != null) bits.push('الطلاب المسجلين ' + s.students_total);
    if (s.students_active != null) bits.push('الطلاب اللي بيدخلوا بانتظام ' + s.students_active);
    if (s.videos_total != null) bits.push('فيديوهات الشرح ' + s.videos_total + (grades(s.videos_by_grade) ? ' (لكل صف: ' + grades(s.videos_by_grade) + ')' : ''));
    if (s.exams_total != null) bits.push('الامتحانات ' + s.exams_total + (grades(s.exams_by_grade) ? ' (لكل صف: ' + grades(s.exams_by_grade) + ')' : ''));
    if (s.questions_total) bits.push('بنك الأسئلة ' + s.questions_total + ' سؤال');
    if (s.students_solved != null) bits.push('طلاب حلوا امتحانات ' + s.students_solved);
    if (s.avg_score != null) bits.push('متوسط درجات الطلاب ' + s.avg_score + '%');
    if (s.best_score != null) bits.push('أعلى درجة في المنصة ' + s.best_score + '%');
    if (s.above_90) bits.push('طلاب فوق 90% ' + s.above_90);
    if (s.above_80) bits.push('طلاب فوق 80% ' + s.above_80);
    if (perGradeTop(s.top_by_grade)) bits.push('لكل صف: ' + perGradeTop(s.top_by_grade));
    if (s.max_streak) bits.push('أطول سلسلة يومية ' + s.max_streak + ' يوم');
    if (s.streak_3plus) bits.push('طلاب عدّوا 3 أيام متتالية ' + s.streak_3plus);
    if (!bits.length) return '';
    return 'حقائق مذاكرتي من قاعدة البيانات (استخدم الأرقام دي لو الطالب سأل عن عدد أو ترتيب، ومتقولهاش لوحدها، ومتذكرش أسماء طلاب أبداً — أسماء المتصدرين في صفحة المتصدرين بس): ' + bits.join(' · ');
  }

  function readCache() {
    try {
      var raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var p = JSON.parse(raw);
      if (p && p.at && p.line && Date.now() - p.at < TTL) return p;
    } catch (e) {}
    return null;
  }
  function saveCache(line) {
    state = { at: Date.now(), line: line };
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function fromRpc() {
    var c = sb();
    if (!c || !c.rpc) return Promise.reject(new Error('no supabase'));
    return c.rpc('nz_platform_stats').then(function (r) {
      if (r && r.error) throw r.error;
      var d = r && r.data;
      if (Array.isArray(d)) d = d[0];
      if (d && d.result) d = d.result;
      if (!d || typeof d !== 'object') throw new Error('empty stats');
      return d;
    });
  }

  // لو الدالة لسه مش متشغلة: بنعدّ اللي متاح للعامة (امتحانات + فيديوهات)
  function fromTables() {
    var c = sb();
    if (!c) return Promise.resolve(null);
    function col(t) {
      return c.from(t).select('grade').then(function (r) {
        if (r && r.error) throw r.error;
        return { ok: true, rows: (r && r.data) || [] };
      })['catch'](function () { return { ok: false, rows: [] }; });
    }
    return Promise.all([col('exams'), col('videos')]).then(function (out) {
      function count(res) {
        if (!res.ok || !res.rows.length) return null;   // مش عارفين العدد؟ منقولش رقم غلط
        var by = {}, n = 0;
        res.rows.forEach(function (x) {
          var g = (x && x.grade) || 'غير محدد';
          by[g] = (by[g] || 0) + 1; n++;
        });
        return { total: n, by: by };
      }
      var e = count(out[0]), v = count(out[1]);
      if (!e && !v) return null;
      var s = {};
      if (e) { s.exams_total = e.total; s.exams_by_grade = e.by; }
      if (v) { s.videos_total = v.total; s.videos_by_grade = v.by; }
      return s;
    });
  }

  function load() {
    if (state.line && Date.now() - state.at < TTL) return Promise.resolve(state.line);
    var c = readCache();
    if (c) { state = c; return Promise.resolve(c.line); }
    return fromRpc()
      .then(function (s) { return s; })['catch'](function () { return fromTables(); })
      .then(function (s) {
        var line = buildLine(s);
        if (line) saveCache(line);
        return line;
      })['catch'](function () { return ''; });
  }

  // بنلفّ fetch عشان نحط الحقائق في السؤال من غير ما نغيّر الشكل اللي الطالب شايفه
  var origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function (input, init) {
      try {
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        var isDuhha = url.indexOf('/api/duhha') !== -1;
        var isPost = init && init.method && String(init.method).toUpperCase() === 'POST';
        if (isDuhha && isPost && typeof init.body === 'string' && init.body.indexOf('"message"') !== -1) {
          var body = JSON.parse(init.body);
          if (body && typeof body.message === 'string' && body.message.indexOf('حقائق مذاكرتي') === -1) {
            return load().then(function (line) {
              if (line) {
                body.message = body.message + '\n\n[' + line + ']';
                init.body = JSON.stringify(body);
              }
              return origFetch.call(window, input, init);
            })['catch'](function () {
              return origFetch.call(window, input, init);
            });
          }
        }
      } catch (e) {}
      return origFetch.call(window, input, init);
    };
  }

  window.NZ_STATS = {
    facts: load,
    buildLine: buildLine,
    clear: function () { state = { at: 0, line: '' }; try { sessionStorage.removeItem(CACHE_KEY); } catch (e) {} }
  };

  // نجيب الأرقام بدري عشان أول سؤال يبقى جاهز
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { load(); });
  } else {
    load();
  }
})();
