/* duhha-exam — «اعمل امتحان من درس كذا» للمشرف بس.
   ملف مستقل عن duhha-plus.js وduhha.js. بيستخدم نفس /api/duhha الموجود،
   وبيحفظ الامتحان في جدول exams وجدول questions بنفس شكل لوحة المشرف.
   الزرار مش بيظهر غير لو الحساب اللي داخل مشرف (public.nz_is_admin()). */
(function () {
  if (window.__duhhaExamReady) return;
  window.__duhhaExamReady = true;

  var API = "/api/duhha";
  var BATCH = 5;          // عدد الأسئلة في كل نداء للمساعد
  var MAX_Q = 30;
  var MIN_Q = 1;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function sb() { return window.supabaseClient || null; }

  var CSS =
    "#nzex-open{border:0;border-radius:9px;padding:0 10px;height:30px;background:rgba(255,255,255,.92);color:#123c35;font-family:inherit;font-weight:800;font-size:.78rem;cursor:pointer;flex:none;white-space:nowrap}" +
    "#nzex-panel{position:fixed;z-index:99996;left:50%;top:50%;transform:translate(-50%,-50%);width:min(620px,calc(100vw - 20px));max-height:min(88vh,800px);max-height:min(88dvh,800px);display:none;flex-direction:column;background:#fff;border:1px solid #d7e7e3;border-radius:20px;box-shadow:0 24px 70px rgba(18,60,53,.4);overflow:hidden;direction:rtl;text-align:right;font-family:'Cairo','Segoe UI',Tahoma,Arial,sans-serif}" +
    "#nzex-panel.nzex-on{display:flex}" +
    ".nzex-head{display:flex;align-items:center;gap:10px;padding:12px 14px;background:linear-gradient(135deg,#123c35,#0f766e 65%,#14b8a6);color:#fff;flex:none}" +
    ".nzex-head b{font-size:1rem;font-weight:800}" +
    ".nzex-head small{display:block;font-size:.72rem;opacity:.85;font-weight:400}" +
    ".nzex-x{margin-inline-start:auto;background:rgba(255,255,255,.18);border:0;color:#fff;width:30px;height:30px;border-radius:9px;font-size:20px;line-height:1;cursor:pointer;font-family:inherit;flex:none}" +
    ".nzex-body{flex:1;overflow-y:auto;padding:16px;background:#f7fbfa;-webkit-overflow-scrolling:touch}" +
    ".nzex-form{display:flex;flex-direction:column;gap:12px}" +
    ".nzex-form label{font-weight:800;font-size:.92rem;color:#123c35;display:block;margin-bottom:4px}" +
    ".nzex-form input,.nzex-form select,.nzex-form textarea{width:100%;padding:11px 12px;border:1.5px solid #e1ebe8;border-radius:12px;font:inherit;background:#fff;color:#14302b}" +
    ".nzex-form input:focus,.nzex-form select:focus,.nzex-form textarea:focus{outline:none;border-color:#14b8a6;box-shadow:0 0 0 3px rgba(20,184,166,.18)}" +
    ".nzex-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}" +
    ".nzex-go{border:0;border-radius:14px;padding:13px 20px;background:linear-gradient(135deg,#0f766e,#14b8a6);color:#fff;font-family:inherit;font-weight:800;font-size:1rem;cursor:pointer;box-shadow:0 6px 16px rgba(15,118,110,.3)}" +
    ".nzex-go:disabled{opacity:.6;cursor:wait}" +
    ".nzex-ghost{border:1.5px solid #0f766e;background:transparent;color:#0f766e;border-radius:14px;padding:11px 18px;font-family:inherit;font-weight:800;font-size:.95rem;cursor:pointer}" +
    ".nzex-err{padding:12px 14px;border-radius:12px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:.9rem;font-weight:700}" +
    ".nzex-ok{padding:12px 14px;border-radius:12px;background:#f0fdf4;border:1px solid #86efac;color:#14532d;font-size:.9rem;font-weight:700}" +
    ".nzex-prog{padding:12px 14px;border-radius:12px;background:#fff;border:1px solid #e1ebe8;font-size:.9rem;font-weight:700;color:#0f766e}" +
    ".nzex-q{background:#fff;border:1px solid #e1ebe8;border-radius:16px;padding:14px 16px;margin-bottom:10px}" +
    ".nzex-q h4{margin:0 0 8px;font-size:.98rem;line-height:1.7;color:#123c35}" +
    ".nzex-q .nzex-opt{padding:6px 10px;border-radius:8px;margin:4px 0;font-size:.9rem;background:#f7fbfa}" +
    ".nzex-q .nzex-opt.is-right{background:#dcfce7;font-weight:800;color:#14532d}" +
    ".nzex-q .nzex-why{margin-top:8px;font-size:.82rem;color:#5f7a74;line-height:1.7;border-top:1px dashed #e1ebe8;padding-top:8px}" +
    ".nzex-del{margin-top:8px;border:0;background:#fef2f2;color:#b91c1c;border-radius:10px;padding:6px 12px;font-family:inherit;font-weight:800;font-size:.8rem;cursor:pointer}" +
    ".nzex-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px}" +
    ".nzex-count{font-weight:800;color:#0f766e}" +
    "@media(max-width:520px){.nzex-row{grid-template-columns:1fr}#nzex-panel{width:calc(100vw - 12px);max-height:90vh;max-height:90dvh}}";

  function injectCss() {
    if (document.getElementById("nzex-css")) return;
    var st = document.createElement("style");
    st.id = "nzex-css";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  // ---------- API ----------
  function ask(message, history) {
    return fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: message, history: history || [], page: location.pathname })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error((d && d.error) || "المساعد مش راد دلوقتي.");
        var a = d && (d.answer || d.text || d.reply);
        if (!a) throw new Error("رد فاضي من المساعد.");
        return String(a);
      });
    });
  }

  function pickJson(txt, open, close) {
    var s = String(txt || "").replace(/```json/gi, "```").replace(/```/g, "");
    var a = s.indexOf(open), b = s.lastIndexOf(close);
    if (a < 0 || b <= a) return null;
    var raw = s.slice(a, b + 1);
    try { return JSON.parse(raw); } catch (e) {}
    try { return JSON.parse(raw.replace(/,\s*([}\]])/g, "$1")); } catch (e) {}
    return null;
  }

  // ---------- الحالة ----------
  var st = { lesson: "", title: "", grade: "", count: 10, minutes: 15, questions: [], busy: false, explanation: "" };

  function panelHtml() {
    return '<div class="nzex-head"><span><b>امتحان من درس</b><small>دحيح يكتبلك امتحان كامل من أي درس، جاهز للنسخ — للمشرف بس</small></span>' +
      '<button type="button" class="nzex-x" aria-label="اقفل">&times;</button></div>' +
      '<div class="nzex-body" id="nzex-body"></div>';
  }

  function open() {
    injectCss();
    var chat = $("#dh-panel");
    if (chat && chat.classList.contains("dh-open")) { var x = $(".dh-x", chat); if (x) x.click(); }
    var p = $("#nzex-panel");
    if (!p) {
      p = document.createElement("div");
      p.id = "nzex-panel";
      p.setAttribute("role", "dialog");
      p.setAttribute("aria-label", "توليد امتحان من درس");
      p.innerHTML = panelHtml();
      document.body.appendChild(p);
      $(".nzex-x", p).addEventListener("click", close);
      document.addEventListener("keydown", function (e) { if (e.key === "Escape" && p.classList.contains("nzex-on")) close(); });
    }
    p.classList.add("nzex-on");
    if (!st.questions.length) setup();
  }
  function close() { var p = $("#nzex-panel"); if (p) p.classList.remove("nzex-on"); }

  function body(html) { var b = $("#nzex-body"); if (b) { b.innerHTML = html; b.scrollTop = 0; } }

  // ---------- شاشة الإعداد ----------
  function setup() {
    var grades = (window.GRADES || []).map(function (g) { return '<option value="' + g[0] + '">' + esc(g[1]) + "</option>"; }).join("");
    body(
      '<div class="nzex-form">' +
        '<div><label for="nzexLesson">الدرس أو الموضوع</label>' +
          '<input id="nzexLesson" type="text" placeholder="مثال: الجمع والطرح في الكسور" value="' + esc(st.lesson) + '"></div>' +
        '<div><label for="nzexTitle">اسم الامتحان زي ما هيظهر للطلاب</label>' +
          '<input id="nzexTitle" type="text" placeholder="هيتكتب لوحده لو سيبته فاضي" value="' + esc(st.title) + '"></div>' +
        '<div class="nzex-row">' +
          '<div><label for="nzexGrade">الصف الدراسي</label><select id="nzexGrade"><option value="">كل الصفوف</option>' + grades + "</select></div>" +
          '<div><label for="nzexCount">عدد الأسئلة</label><input id="nzexCount" type="number" min="' + MIN_Q + '" max="' + MAX_Q + '" value="' + st.count + '"></div>' +
        "</div>" +
        '<div><label for="nzexMinutes">مدة الامتحان بالدقائق</label><input id="nzexMinutes" type="number" min="1" max="180" value="' + st.minutes + '"></div>' +
        '<button type="button" class="nzex-go" id="nzexGen">ولّد الأسئلة</button>' +
        '<p id="nzexMsg"></p>' +
      "</div>"
    );
    var gsel = $("#nzexGrade");
    if (gsel && st.grade) gsel.value = st.grade;
    $("#nzexGen").addEventListener("click", function () {
      st.lesson = String($("#nzexLesson").value || "").trim();
      st.title = String($("#nzexTitle").value || "").trim();
      st.grade = $("#nzexGrade").value;
      st.count = Math.min(MAX_Q, Math.max(MIN_Q, Number($("#nzexCount").value) || 10));
      st.minutes = Math.max(1, Number($("#nzexMinutes").value) || 15);
      if (!st.lesson) { $("#nzexLesson").focus(); return; }
      st.questions = []; st.explanation = "";
      generate();
    });
  }

  function gradeLabel(k) {
    if (window.gradeLabel) return window.gradeLabel(k);
    return k || "";
  }

  // ---------- التوليد ----------
  // على مرحلتين زي ما بيشتغل دحيح: الأول شرح الدرس، وبعدين الأسئلة من الشرح نفسه.
  // كده الرد بيبقى أدق، وبيعدي على المساعد كطلب مذاكرة عادي.
  async function generate() {
    if (st.busy) return;
    st.busy = true;
    var who = st.grade ? gradeLabel(st.grade) : "مصري";
    try {
      if (!st.explanation) {
        body('<div class="nzex-prog">بجهّز شرح الدرس…</div>');
        var ex = await ask("اشرحلي درس «" + st.lesson + "» بأسلوب بسيط لطالب " + who + "، في حدود 8 إلى 10 سطور، من غير مقدمات.", []);
        st.explanation = String(ex || "").replace(/```/g, "").trim();
        if (!st.explanation) throw new Error("مش قادر أجهّز شرح الدرس دلوقتي. جرّب تاني.");
      }

      var total = st.count;
      while (st.questions.length < total) {
        var want = Math.min(BATCH, total - st.questions.length);
        var avoid = st.questions.map(function (q) { return q.q; });
        body('<div class="nzex-prog">اتعمل ' + st.questions.length + " من " + total + " أسئلة…</div>");

        var prompt =
          "دي حصة شرح لطالب " + who + ":\n" + st.explanation + "\n\n" +
          "اعمل منها " + want + " أسئلة اختيار من متعدد بس، تقيس فهم الشرح ده. كل سؤال 4 اختيارات وإجابة واحدة صح، " +
          "والأسئلة تكون من مستوى الطالب ده ومتكونش سهلة أوي. وكل سؤال لازم يكون فيه شرح قصير يقول ليه الإجابة دي صح.\n" +
          (avoid.length ? "متكررش الأسئلة دي:\n" + avoid.slice(-12).map(function (a, i) { return (i + 1) + ") " + a; }).join("\n") + "\n" : "") +
          "رد بالـ JSON بس، مصفوفة من غير أي كلام تاني:\n" +
          '[{"q":"نص السؤال","options":["أ","ب","ج","د"],"correct":0,"why":"ليه دي الصح في سطر"}]';

        var raw = await ask(prompt, []);
        var arr = pickJson(raw, "[", "]");
        if (!arr || !Array.isArray(arr)) {
          var o = pickJson(raw, "{", "}");
          if (o && Array.isArray(o.questions)) arr = o.questions;
        }
        if (!arr || !Array.isArray(arr) || !arr.length) throw new Error("المساعد مرجّعش أسئلة مفهومة. جرّب تاني.");

        var added = 0;
        arr.forEach(function (q) {
          var norm = normalize(q);
          if (!norm) return;
          if (st.questions.length >= total) return;
          if (st.questions.some(function (x) { return x.q === norm.q; })) return;
          st.questions.push(norm);
          added++;
        });
        if (!added) throw new Error("الأسئلة اللي رجعت مكررة. جرّب تغيّر اسم الدرس أو زوّد عدد الأسئلة.");
      }
      st.busy = false;
      preview();
    } catch (e) {
      st.busy = false;
      body('<div class="nzex-err">' + esc(e.message || "حصلت مشكلة.") + "</div>" +
        '<div class="nzex-form" style="margin-top:12px"><button type="button" class="nzex-go" id="nzexRetry">جرّب تاني</button>' +
        '<button type="button" class="nzex-ghost" id="nzexBack">رجوع</button></div>');
      var rt = $("#nzexRetry"); if (rt) rt.addEventListener("click", function () { generate(); });
      var bk = $("#nzexBack"); if (bk) bk.addEventListener("click", setup);
    }
  }

  function normalize(q) {
    if (!q) return null;
    var text = q.q || q.question || q.text || q.question_text;
    var opts = q.options || q.choices || q.answers;
    if (!text || !Array.isArray(opts) || opts.length < 2) return null;
    opts = opts.slice(0, 4).map(function (o) { return String(o).trim(); });
    while (opts.length < 4) opts.push("");
    var c = q.correct;
    var idx;
    if (typeof c === "number") idx = c;
    else if (typeof c === "string") {
      var t = c.trim().toLowerCase();
      idx = ["a", "b", "c", "d"].indexOf(t);
      if (idx < 0) idx = ["أ", "ب", "ج", "د"].indexOf(c.trim());
      if (idx < 0) idx = parseInt(t, 10);
    }
    if (!(idx >= 0 && idx < opts.length)) idx = 0;
    return { q: String(text).trim(), options: opts, correct: idx, why: q.why ? String(q.why).trim() : (q.explanation ? String(q.explanation).trim() : "") };
  }

  // ---------- المعاينة ----------
  function preview() {
    var list = st.questions.map(function (q, i) {
      return '<div class="nzex-q" data-i="' + i + '">' +
        "<h4>" + (i + 1) + ". " + esc(q.q) + "</h4>" +
        q.options.map(function (o, k) {
          return '<div class="nzex-opt' + (k === q.correct ? " is-right" : "") + '">' + ["أ", "ب", "ج", "د"][k] + ") " + esc(o || "—") + (k === q.correct ? " ✔" : "") + "</div>";
        }).join("") +
        (q.why ? '<div class="nzex-why">الشرح: ' + esc(q.why) + "</div>" : '<div class="nzex-why" style="color:#b91c1c">مفيش شرح للسؤال ده</div>') +
        '<button type="button" class="nzex-del" data-del="' + i + '">امسح السؤال</button>' +
        "</div>";
    }).join("");

    body(
      '<div class="nzex-bar"><span class="nzex-count">' + st.questions.length + " سؤال جاهز</span>" +
        '<span style="color:#5f7a74;font-size:.85rem">راجعهم، وبعدين انسخهم واعمل بيهم اللي تحبه.</span></div>' +
      list +
      '<div class="nzex-form" style="margin-top:14px">' +
        '<button type="button" class="nzex-go" id="nzexCopy">انسخ الامتحان كله</button>' +
        '<button type="button" class="nzex-ghost" id="nzexMore">زوّد ' + BATCH + " أسئلة كمان</button>" +
        '<button type="button" class="nzex-ghost" id="nzexRestart">امتحان جديد</button>' +
        '<p id="nzexSaveMsg"></p>' +
        '<details style="margin-top:6px"><summary style="cursor:pointer;font-weight:800;color:#0f766e;font-size:.9rem">شوف النص اللي هيتنسخ</summary>' +
          '<textarea id="nzexRaw" readonly rows="12" style="margin-top:8px;font-family:inherit;font-size:.86rem;line-height:1.8"></textarea>' +
        "</details>" +
      "</div>"
    );

    [].forEach.call(document.querySelectorAll("#nzex-panel [data-del]"), function (b) {
      b.addEventListener("click", function () {
        st.questions.splice(Number(b.dataset.del), 1);
        if (!st.questions.length) { setup(); return; }
        preview();
      });
    });
    $("#nzexCopy").addEventListener("click", copyExam);
    $("#nzexMore").addEventListener("click", function () {
      if (st.count + BATCH <= MAX_Q) st.count += BATCH;
      generate();
    });
    $("#nzexRestart").addEventListener("click", function () { st.questions = []; st.explanation = ""; setup(); });
    var raw = $("#nzexRaw");
    if (raw) raw.value = examText();
  }

  // ---------- النص والنسخ (مفيش أي حفظ في المنصة) ----------
  var LETTERS = ["أ", "ب", "ج", "د"];

  function examText() {
    var lines = [];
    lines.push("امتحان: " + (st.title || st.lesson));
    if (st.grade) lines.push("الصف: " + gradeLabel(st.grade));
    lines.push("عدد الأسئلة: " + st.questions.length + " · المدة: " + st.minutes + " دقيقة");
    lines.push("");
    st.questions.forEach(function (q, i) {
      lines.push((i + 1) + ". " + q.q);
      q.options.forEach(function (o, k) { if (o) lines.push(LETTERS[k] + ") " + o); });
      lines.push("الإجابة: " + LETTERS[q.correct]);
      if (q.why) lines.push("الشرح: " + q.why);
      lines.push("");
    });
    return lines.join("\n");
  }

  function copyExam() {
    var msg = $("#nzexSaveMsg");
    var text = examText();
    var raw = $("#nzexRaw");
    if (raw) raw.value = text;
    function done(ok) {
      if (!msg) return;
      msg.className = ok ? "nzex-ok" : "nzex-err";
      msg.textContent = ok
        ? "اتنسخ. الصقه في أي مكان تحبه."
        : "المتصفح مش سامح بالنسخ لوحده. افتح «شوف النص اللي هيتنسخ» وحدد الكلام كله وانسخه.";
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }).catch(function () { done(false); });
      return;
    }
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      done(ok);
    } catch (e) { done(false); }
  }

  // ---------- التركيب ----------
  async function isAdmin() {
    var c = sb();
    if (!c) return false;
    try {
      var r = await c.rpc("nz_is_admin");
      if (r && !r.error) return r.data === true;
    } catch (e) {}
    return false;
  }

  async function mount() {
    var dh = $("#dh-panel");
    if (!dh || dh.dataset.nzexMounted) return;
    dh.dataset.nzexMounted = "1";
    if (!(await isAdmin())) return;
    injectCss();
    var head = $(".dh-head", dh);
    if (!head || $("#nzex-open")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "nzex-open";
    btn.textContent = "🛠️ امتحان";
    btn.setAttribute("aria-label", "اعمل امتحان من درس");
    var x = $(".dh-x", head);
    if (x) head.insertBefore(btn, x); else head.appendChild(btn);
    btn.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); open(); });
  }

  function boot() {
    mount();
    var tries = 0;
    var t = setInterval(function () {
      mount();
      if (++tries > 60) clearInterval(t);
    }, 500);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.duhhaExam = { open: open, isAdmin: isAdmin };
})();
