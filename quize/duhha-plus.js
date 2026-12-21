/* duhha-plus — وضع «درس» لدحيح. ملف إضافي بس.
   مبيلمسش duhha.js ولا /api/duhha. بيستخدم نفس نقطة الـ API الموجودة،
   بس بيشتغل على 3 مراحل: خطة الدرس ← الشرح ← 3 أسئلة من الشرح نفسه،
   ولو الطالب غلط بيطلب شرح أبسط ويرجّعله السؤال تاني.
   ولو اختار امتحان من الموقع، بيبني الشرح والأسئلة من أسئلته الحقيقية. */
(function () {
  if (window.__duhhaPlusReady) return;
  window.__duhhaPlusReady = true;

  var API = "/api/duhha";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }

  // ================= الـ API =================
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

  // بيطلع JSON من رد المساعد مهما حطّ حواليه كلام أو ```
  function pickJson(txt, open, close) {
    var s = String(txt || "").replace(/```json/gi, "```").replace(/```/g, "");
    var a = s.indexOf(open), b = s.lastIndexOf(close);
    if (a < 0 || b <= a) return null;
    var raw = s.slice(a, b + 1);
    try { return JSON.parse(raw); } catch (e) {}
    // محاولة تنضيف: شيل الفواصل الزيادة في آخر الأوبجكت
    try { return JSON.parse(raw.replace(/,\s*([}\]])/g, "$1")); } catch (e) {}
    return null;
  }

  function tidy(txt) {
    return String(txt || "")
      .replace(/```[a-z]*/gi, "")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/^\s*[-•]\s*/gm, "• ")
      .trim();
  }

  // ================= بيانات الطالب =================
  function sb() { return window.supabaseClient || null; }

  function myGrade() {
    try { if (window.myGrade) return window.myGrade(); } catch (e) {}
    return Promise.resolve(null);
  }

  function loadExams(grade) {
    var c = sb();
    if (!c) return Promise.resolve([]);
    return c.from("exams").select("id, title, grade").order("created_at", { ascending: false })
      .then(function (r) {
        var rows = (r && r.data) || [];
        // امتحانات صف الطالب بس. من غير صف معروف مفيش قائمة،
        // بدل ما نعرضله امتحانات كل الصفوف على إنها بتاعته.
        if (!grade) return [];
        return rows.filter(function (e) { return e.grade === grade || e.grade === "all"; });
      })
      .catch(function () { return []; });
  }

  function loadQuestions(examId) {
    var c = sb();
    if (!c || !examId) return Promise.resolve([]);
    function clean(rows) {
      return (rows || []).filter(function (q) {
        return q.question_text && ["a", "b", "c", "d"].indexOf(String(q.correct_option || "").toLowerCase()) > -1
          && q["option_a"] && q["option_b"];
      });
    }
    var numId = Number(examId);
    // الأسئلة بالإجابات بقت بتيجي من دالة على السيرفر للمسجلين
    return c.rpc("nz_exam_answers", { p_exam_id: isFinite(numId) ? numId : examId })
      .then(function (r) {
        if (r && !r.error && Array.isArray(r.data)) return clean(r.data);
        return c.from("questions").select("question_text, option_a, option_b, option_c, option_d, correct_option, explanation")
          .eq("exam_id", examId).order("created_at", { ascending: true })
          .then(function (r2) {
            if (r2 && !r2.error) return clean(r2.data);
            return c.from("questions").select("question_text, option_a, option_b, option_c, option_d, correct_option")
              .eq("exam_id", examId).then(function (r3) { return clean(r3 && r3.data); });
          });
      })
      .catch(function () { return []; });
  }

  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // ================= الحالة =================
  var st = {
    topic: "", grade: null, gradeLabel: "", examId: "", examTitle: "",
    plan: null, lesson: "", source: "",
    questions: [], qi: 0, score: 0, answered: false,
    busy: false
  };

  var panel, bodyEl;

  // ================= الواجهة =================
  function buildPanel() {
    if ($("#dhl-panel")) return;
    panel = document.createElement("div");
    panel.id = "dhl-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "false");
    panel.setAttribute("aria-label", "درس مع دحيح");
    panel.innerHTML =
      '<div class="dhl-head">' +
        '<span><b>درس مع دحيح</b><small style="display:block;font-size:.72rem;opacity:.85;font-weight:400">شرح ← 3 أسئلة ← ولو غلطت شرح أبسط</small></span>' +
        '<button type="button" class="dhl-x" aria-label="اقفل">&times;</button>' +
      "</div>" +
      '<div class="dhl-body" id="dhl-body"></div>' +
      '<div class="dhl-foot" id="dhl-foot" style="display:none"></div>';
    document.body.appendChild(panel);
    bodyEl = $("#dhl-body", panel);
    $(".dhl-x", panel).addEventListener("click", close);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && panel.classList.contains("dhl-open")) close();
    });
  }

  function open() {
    var chat = $("#dh-panel");
    if (chat && chat.classList.contains("dh-open")) {
      var x = $(".dh-x", chat);
      if (x) x.click();
    }
    buildPanel();
    panel.classList.add("dhl-open");
    if (!bodyEl.dataset.started) { bodyEl.dataset.started = "1"; setupScreen(); }
    else if (!bodyEl.querySelector(".dhl-form") && !bodyEl.querySelector(".dhl-lesson") && !bodyEl.querySelector(".dhl-q")) setupScreen();
  }
  function close() { if (panel) panel.classList.remove("dhl-open"); }

  function stepBar(active, done) {
    var names = ["خطة الدرس", "الشرح", "3 أسئلة"];
    return '<div id="dhl-steps">' + names.map(function (n, i) {
      var cls = "dhl-step" + (done > i ? " is-done" : active === i ? " is-active" : "");
      return '<div class="' + cls + '"><span class="dhl-dot">' + (done > i ? "✓" : (i + 1)) + "</span><span>" + n + "</span></div>";
    }).join("") + "</div>";
  }

  function setBody(html) { bodyEl.innerHTML = html; bodyEl.scrollTop = 0; }

  // ---------- شاشة البداية ----------
  function setupScreen() {
    setBody(
      stepBar(-1, 0) +
      '<div class="dhl-form">' +
        '<div><label for="dhl-topic">اكتب موضوع الدرس</label>' +
        '<input id="dhl-topic" type="text" placeholder="مثال: النحو، الكسور، Present Simple" autocomplete="off"></div>' +
        '<div><label for="dhl-exam">أو اشرح من امتحان عندك (اختياري)</label>' +
        '<select id="dhl-exam"><option value="">من غير امتحان — شرح عام</option></select></div>' +
        '<div class="dhl-chips" id="dhl-chips"></div>' +
        '<button type="button" class="dhl-go" id="dhl-go">ابدأ الدرس</button>' +
      "</div>"
    );
    var chips = $("#dhl-chips", bodyEl);
    ["النحو", "الكسور", "قواعد الإنجليزي", "الخلايا", "الجمع والطرح"].forEach(function (t) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "dhl-chip"; b.textContent = t;
      b.addEventListener("click", function () { $("#dhl-topic", bodyEl).value = t; });
      chips.appendChild(b);
    });

    myGrade().then(function (me) {
      st.grade = me && me.grade ? me.grade : null;
      st.gradeLabel = st.grade && window.gradeLabel ? window.gradeLabel(st.grade) : "";
      return loadExams(st.grade);
    }).then(function (exams) {
      var sel = $("#dhl-exam", bodyEl);
      if (!sel) return;
      exams.forEach(function (e) {
        var o = document.createElement("option");
        o.value = e.id; o.textContent = e.title || "امتحان";
        sel.appendChild(o);
      });
    }).catch(function () {});

    $("#dhl-go", bodyEl).addEventListener("click", function () {
      var topic = String($("#dhl-topic", bodyEl).value || "").trim();
      var sel = $("#dhl-exam", bodyEl);
      st.examId = sel ? sel.value : "";
      st.examTitle = sel && sel.selectedIndex > 0 ? sel.options[sel.selectedIndex].textContent : "";
      st.topic = topic || st.examTitle;
      if (!st.topic) { $("#dhl-topic", bodyEl).focus(); return; }
      start();
    });
  }

  // ---------- الدرس ----------
  async function start() {
    if (st.busy) return;
    st.busy = true;
    st.plan = null; st.lesson = ""; st.questions = []; st.qi = 0; st.score = 0; st.answered = false;

    setBody(stepBar(0, 0) +
      '<div class="dhl-lesson" id="dhl-live">بجهّز خطة الدرس…</div>');

    var who = st.gradeLabel ? "طالب في " + st.gradeLabel + " في مصر" : "طالب مصري";

    try {
      // ===== 1) خطة الدرس =====
      var planPrompt =
        "أنت مدرّس خبير. الطالب " + who + ".\n" +
        "الموضوع: «" + st.topic + "».\n" +
        "اكتب خطة درس مختصرة: 4 نقاط أساسية لازم الطالب يفهمها في الموضوع ده، كل نقطة سطر واحد قصير.\n" +
        "رد بالـ JSON بس، من غير أي كلام قبله أو بعده، بالشكل ده بالظبط:\n" +
        '{"title":"عنوان الدرس","points":["نقطة 1","نقطة 2","نقطة 3","نقطة 4"]}';
      var planRaw = await ask(planPrompt, []);
      var plan = pickJson(planRaw, "{", "}");
      if (plan && plan.points && plan.points.length) st.plan = plan;
      else st.plan = { title: st.topic, points: [] };

      // ===== 2) الشرح (مبني على الخطة + أسئلة الامتحان لو فيه) =====
      var realQs = await loadQuestions(st.examId);
      var grounding = "";
      if (realQs.length) {
        grounding = "\nدي أسئلة حقيقية من امتحان «" + st.examTitle + "» على نفس الموضوع، اشرح على أساسها وركّز على الأفكار اللي بتتقاس بيها:\n" +
          realQs.slice(0, 8).map(function (q, i) { return (i + 1) + ") " + q.question_text; }).join("\n");
        st.source = "مبني على " + realQs.length + " سؤال من امتحان «" + st.examTitle + "»";
      } else {
        st.source = st.gradeLabel ? "مستوى " + st.gradeLabel : "";
      }

      $("#dhl-live", bodyEl).textContent = "بكتب الشرح…";
      var explainPrompt =
        "أنت مدرّس " + (st.gradeLabel || "مصري") + " وبتشرح لطالب واحد. اتكلم بالمصري البسيط، جمل قصيرة، من غير مقدمات ولا مجاملات.\n" +
        "اشرح الموضوع: «" + (st.plan.title || st.topic) + "».\n" +
        (st.plan.points.length ? "امشي على النقاط دي بالترتيب:\n" + st.plan.points.map(function (p, i) { return (i + 1) + ") " + p; }).join("\n") + "\n" : "") +
        "الشرح لازم يكون فيه:\n" +
        "1) يعني إيه الموضوع ببساطة (سطرين).\n" +
        "2) شرح كل نقطة في سطرين مع مثال.\n" +
        "3) مثال من الحياة اليومية.\n" +
        "4) أشهر غلطة بيغلطها الطلاب.\n" +
        "5) آخر سطر يبدأ بـ «الخلاصة:» وفيه أهم حاجة يفتكرها.\n" +
        grounding +
        "\nمتنفعش تقول إنك مساعد أو إنك بتستخدم نموذج، اتكلم كمدرّس بس. من غير رموز ماركداون كتير.";

      var lesson = await ask(explainPrompt, []);
      st.lesson = tidy(lesson);

      renderLesson();

      // ===== 3) الأسئلة =====
      if (realQs.length >= 3) {
        st.questions = shuffle(realQs).slice(0, 3).map(function (q) {
          return {
            q: q.question_text,
            options: ["a", "b", "c", "d"].map(function (k) { return q["option_" + k]; }).filter(Boolean),
            correct: ["a", "b", "c", "d"].indexOf(String(q.correct_option).toLowerCase()),
            why: q.explanation ? String(q.explanation) : ""
          };
        });
      } else {
        st.questions = await makeQuiz();
      }
    } catch (e) {
      setBody(stepBar(-1, 0) + '<div class="dhl-err">' + esc(e.message || "حصلت مشكلة.") + "</div>" +
        '<div class="dhl-form" style="margin-top:12px"><button type="button" class="dhl-go" id="dhl-retry">جرّب تاني</button></div>');
      var rt = $("#dhl-retry", bodyEl);
      if (rt) rt.addEventListener("click", function () { st.busy = false; start(); });
      st.busy = false;
      return;
    }
    st.busy = false;
  }

  function renderLesson() {
    setBody(stepBar(2, 2) +
      '<div class="dhl-lesson"><h2>' + esc((st.plan && st.plan.title) || st.topic) + "</h2>" + st.lesson + "</div>" +
      (st.source ? '<p class="dhl-src">📎 ' + esc(st.source) + "</p>" : "") +
      '<div class="dhl-form" style="margin-top:14px">' +
        '<button type="button" class="dhl-go" id="dhl-quiz">يلا امتحنّي في اللي شرحته</button>' +
        '<button type="button" class="dhl-chip" id="dhl-another">درس تاني</button>' +
      "</div>");
    $("#dhl-quiz", bodyEl).addEventListener("click", function () { askNext(); });
    $("#dhl-another", bodyEl).addEventListener("click", function () { setupScreen(); });
  }

  // ---------- توليد الأسئلة ----------
  async function makeQuiz() {
    var prompt =
      "دي حصة شرح لطالب " + (st.gradeLabel || "مصري") + ":\n" + st.lesson + "\n\n" +
      "اعمل منها 3 أسئلة اختيار من متعدد بس، تقيس فهم الشرح ده. كل سؤال 4 اختيارات وإجابة واحدة صح، " +
      "والأسئلة تكون من مستوى الطالب ده ومتكونش سهلة أوي.\n" +
      "رد بالـ JSON بس، مصفوفة من غير أي كلام تاني:\n" +
      '[{"q":"نص السؤال","options":["أ","ب","ج","د"],"correct":0,"why":"ليه دي الصح في سطر"}]';
    var raw = await ask(prompt, []);
    var arr = pickJson(raw, "[", "]");
    if (!arr || !arr.length) arr = pickJson(raw, "{", "}");
    if (arr && !Array.isArray(arr) && Array.isArray(arr.questions)) arr = arr.questions;
    if (!arr || !Array.isArray(arr)) arr = [];
    arr = arr.filter(function (q) {
      return q && q.q && Array.isArray(q.options) && q.options.length >= 2;
    }).slice(0, 3);
    if (!arr.length) throw new Error("المساعد مرجّعش أسئلة مفهومة. جرّب درس تاني.");
    return arr.map(function (q) {
      var c = Number(q.correct);
      if (!(c >= 0 && c < q.options.length)) c = 0;
      return { q: String(q.q), options: q.options.map(String), correct: c, why: q.why ? String(q.why) : "" };
    });
  }

  // ---------- الأسئلة ----------
  function askNext() {
    if (st.qi >= st.questions.length) return summary();
    st.answered = false;
    var q = st.questions[st.qi];
    var head = stepBar(2, 2) +
      '<p class="dhl-src" style="margin:0 0 8px">سؤال ' + (st.qi + 1) + " من " + st.questions.length + " · صح " + st.score + "</p>" +
      '<div class="dhl-lesson">' +
      '<p class="dhl-q">' + esc(q.q) + "</p>" +
      q.options.map(function (o, i) {
        return '<button type="button" class="dhl-opt" data-i="' + i + '">' + (i + 1) + ") " + esc(o) + "</button>";
      }).join("") +
      '<div id="dhl-after"></div>' +
      "</div>";
    setBody(head);

    [].forEach.call(bodyEl.querySelectorAll(".dhl-opt"), function (btn) {
      btn.addEventListener("click", function () { answer(Number(btn.dataset.i)); });
    });
  }

  async function answer(pick) {
    if (st.answered) return;
    st.answered = true;
    var q = st.questions[st.qi];
    var opts = [].slice.call(bodyEl.querySelectorAll(".dhl-opt"));
    opts.forEach(function (b) {
      b.disabled = true;
      var i = Number(b.dataset.i);
      if (i === q.correct) b.classList.add("is-right");
      if (i === pick && pick !== q.correct) b.classList.add("is-wrong");
    });
    var after = $("#dhl-after", bodyEl);
    var ok = pick === q.correct;
    if (ok) st.score++;

    after.innerHTML = '<p class="dhl-verdict ' + (ok ? "ok" : "no") + '">' +
      (ok ? "صح ✔" : "غلط ✘ — الصح: " + esc(q.options[q.correct])) + "</p>" +
      (!ok && q.why ? '<p class="dhl-src">' + esc(q.why) + "</p>" : "") +
      '<div class="dhl-form" style="margin-top:10px" id="dhl-nextwrap"></div>';
    var wrap = $("#dhl-nextwrap", bodyEl);

    if (!ok) {
      // شرح أبسط لنفس الفكرة
      var box = document.createElement("div");
      box.className = "dhl-simple";
      box.innerHTML = "<b>خلّيني أشرحها تاني، أبسط:</b><span>بجهّز شرح أبسط…</span>";
      after.appendChild(box);
      try {
        var simpler = await ask(
          "الطالب ده " + (st.gradeLabel || "مصري") + " غلط في السؤال ده:\n«" + q.q + "»\n" +
          "الإجابة الصح: «" + q.options[q.correct] + "».\n" +
          "اشرحله الفكرة دي تاني من الأول، بأسلوب أبسط بكتير من الأول، في 3 جمل قصيرة، " +
          "بمثال حسّي من حياته اليومية، ومن غير أي كلام زيادة أو مقدمات.",
          []);
        $("span", box).textContent = String(simpler).replace(/```/g, "").trim();
      } catch (e) {
        $("span", box).textContent = "مش قادر أوصل للمساعد دلوقتي. جرّب تاني بعد شوية.";
      }
      var again = document.createElement("button");
      again.type = "button"; again.className = "dhl-go"; again.textContent = "فهمتها، كمّل";
      again.addEventListener("click", function () { st.qi++; askNext(); });
      wrap.appendChild(again);
    } else {
      var next = document.createElement("button");
      next.type = "button"; next.className = "dhl-go";
      next.textContent = st.qi + 1 >= st.questions.length ? "شوف نتيجتك" : "السؤال اللي بعده";
      next.addEventListener("click", function () { st.qi++; askNext(); });
      wrap.appendChild(next);
    }
  }

  function summary() {
    var n = st.questions.length;
    var pct = n ? Math.round(st.score / n * 100) : 0;
    var msg = pct === 100 ? "ممتاز! فهمت الدرس كله 🌟"
      : pct >= 67 ? "كويس جدًا 👏 ناقصك حاجة صغيرة."
      : pct > 0 ? "محتاج مراجعة بسيطة، بس إنت في الطريق."
      : "متقلقش، نرجع نشرح تاني وأبسط.";
    setBody(stepBar(-1, 3) +
      '<div class="dhl-score"><b>' + st.score + " / " + n + "</b><span>" + esc(msg) + "</span></div>" +
      '<div class="dhl-form" style="margin-top:16px">' +
        '<button type="button" class="dhl-go" id="dhl-new">درس جديد</button>' +
        '<button type="button" class="dhl-chip" id="dhl-again">اشرحلي نفس الدرس تاني</button>' +
      "</div>");
    $("#dhl-new", bodyEl).addEventListener("click", function () { setupScreen(); });
    $("#dhl-again", bodyEl).addEventListener("click", function () { st.busy = false; start(); });
  }

  // ================= التركيب على شات دحيح =================
  function mount() {
    var dh = $("#dh-panel");
    if (!dh || dh.dataset.dhlPlus) return;
    dh.dataset.dhlPlus = "1";

    var head = $(".dh-head", dh);
    if (head) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.id = "dhl-open";
      btn.textContent = "📚 درس";
      btn.setAttribute("aria-label", "افتح وضع الدرس");
      var x = $(".dh-x", head);
      if (x) head.insertBefore(btn, x); else head.appendChild(btn);
      btn.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); open(); });
    }

    // «اشرحلي درس» في الشات القديم تفتح وضع الدرس بدل ما تتبعت للمساعد
    var chips = $("#dh-chips", dh);
    if (chips) {
      chips.addEventListener("click", function (e) {
        var c = e.target && e.target.closest ? e.target.closest(".dh-chip") : null;
        if (!c) return;
        if (String(c.textContent || "").trim() === "اشرحلي درس") {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          open();
        }
      }, true);
    }
  }

  function boot() {
    mount();
    if ($("#dh-panel")) return;
    var tries = 0;
    var t = setInterval(function () {
      mount();
      if ($("#dh-panel") || ++tries > 60) clearInterval(t);
    }, 500);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.duhhaPlus = { open: open };
})();
