
/* ===== المواد + أدوات مشتركة (الرئيسية وصفحة المادة) ===== */
(function () {
  var I = {"exam": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M9 3h6l1 2h3v16H5V5h3z\"/><path d=\"M9 12l2 2 4-4\"/></svg>", "arrow": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M14 6l-6 6 6 6\"/></svg>", "book": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z\"/><path d=\"M4 21V5\"/></svg>", "search": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\"><circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"M20 20l-3.7-3.7\"/></svg>", "play": "<svg viewBox=\"0 0 24 24\" fill=\"currentColor\"><path d=\"M9 6.5l8 5.5-8 5.5z\"/></svg>", "trophy": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 4h8v5a4 4 0 0 1-8 0z\"/><path d=\"M8 5H5v2a3 3 0 0 0 3 3M16 5h3v2a3 3 0 0 1-3 3\"/><path d=\"M12 13v4M9 21h6\"/></svg>", "undo": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 12a9 9 0 1 0 3-6.7\"/><path d=\"M3 4v5h5\"/><path d=\"M12 8v4l3 2\"/></svg>", "cal": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"3\" y=\"4.5\" width=\"18\" height=\"16\" rx=\"3\"/><path d=\"M8 3v3M16 3v3M3 9.5h18\"/><path d=\"M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01\"/></svg>", "spark": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z\"/></svg>", "user": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M4.5 21a7.5 7.5 0 0 1 15 0\"/></svg>", "home": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z\"/></svg>", "game": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"3\" y=\"8\" width=\"18\" height=\"10\" rx=\"5\"/><path d=\"M8 11v4M6 13h4M16 12h.01M18 14h.01\"/></svg>", "chev": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M15 6l-6 6 6 6\"/></svg>", "lock": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"4.5\" y=\"10.5\" width=\"15\" height=\"10\" rx=\"2.5\"/><path d=\"M8 10.5V7.5a4 4 0 0 1 8 0v3\"/></svg>"};
  var SUBS = [
    { slug: 'eloom',   name: 'علوم',           tint: 'c-teal',   ico: I.spark, kw: ['علوم','ساينس','science','فيزياء','كيمياء','احياء'] },
    { slug: 'math',    name: 'رياضيات',         tint: 'c-indigo', ico: I.exam,  kw: ['رياضيات','رياضه','ماث','math','جبر','هندسه','حساب','تفاضل','تكامل','احصاء','كسور','معادله','معادلات','محيط','مساحه','زوايا','مثلث','تناسب','نسبه'] },
    { slug: 'arabic',  name: 'لغة عربية',       tint: 'c-amber',  ico: I.book,  kw: ['عربي','عربيه','نحو','نصوص','قراءه','املاء','تعبير','بلاغه','ادب','شعر'] },
    { slug: 'social',  name: 'دراسات اجتماعية', tint: 'c-rose',   ico: I.exam,  kw: ['دراسات','تاريخ','جغرافيا'] },
    { slug: 'english', name: 'لغة إنجليزية',    tint: 'c-cyan',   ico: I.exam,  kw: ['انجليزي','انجليزيه','english','انجلش'] },
    { slug: 'other',   name: 'امتحانات أخرى',   tint: 'c-violet', ico: I.exam,  kw: [] }
  ];
  function norm(t) {
    return String(t == null ? '' : t).normalize('NFKC')
      .replace(/[\u064B-\u0652\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/اعدادي/g, ' ')
      .replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function subjectOf(title) {
    var t = norm(title), best = SUBS[SUBS.length - 1], bestScore = 0;
    for (var i = 0; i < SUBS.length; i++) {
      var sc = 0, kw = SUBS[i].kw;
      for (var j = 0; j < kw.length; j++) if (t.indexOf(kw[j]) > -1) sc += 10;
      if (sc > bestScore) { bestScore = sc; best = SUBS[i]; }
    }
    return best;
  }
  function gradeOf(row) {
    var g = window.normGrade ? window.normGrade(row.grade) : (row.grade || null);
    if (g) return g;
    var t = norm(row.title), list = window.GRADES || [];
    for (var i = 0; i < list.length; i++) if (t.indexOf(norm(list[i][1])) > -1) return list[i][0];
    return null;
  }
  function gLabel(k) { return (window.gradeLabel && window.gradeLabel(k)) || k || ''; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function mins(row) { var m = parseInt(row.duration_minutes, 10); return (m > 0 ? m : 30) + ' دقيقة'; }
  function ytId(u) { var m = String(u || '').match(/(?:v=|youtu\.be\/|embed\/)([A-Za-z0-9_-]{11})/); return m ? m[1] : null; }

  window.NZ = {
    I: I, SUBS: SUBS, norm: norm, subjectOf: subjectOf, gradeOf: gradeOf,
    gLabel: gLabel, esc: esc, mins: mins, ytId: ytId,
    bySlug: function (slug) {
      for (var i = 0; i < SUBS.length; i++) if (SUBS[i].slug === slug) return SUBS[i];
      return SUBS[0];
    }
  };
})();
