document.addEventListener("DOMContentLoaded", () => {
let examId = new URLSearchParams(window.location.search).get("exam_id");
// اللينك اللي الطالب دخل منه: بيفضل زي ما هو حتى لو examId اتغير بعدين،
// عشان لينك امتحان مباشر ميتحولش للرئيسية بعد الدخول.
const nzEntryExamId = examId;

// ---- حفظ آخر محاولة على الجهاز، عشان نقدر نراجعها بعدين ----
function nzAttemptKey(id) { return "nz_attempt_" + String(id); }
function nzSaveAttempt(grade) {
  try {
    localStorage.setItem(nzAttemptKey(examId), JSON.stringify({
      ts: Date.now(),
      title: (titleEl && titleEl.textContent) || "",
      score: score,
      total: questions.length,
      questions: questions,
      grade: grade
    }));
  } catch (e) { console.warn("could not save attempt", e); }
}
function nzLoadAttempt(id) {
  try { var raw = localStorage.getItem(nzAttemptKey(id)); return raw ? JSON.parse(raw) : null; }
  catch (e) { return null; }
}
const statusMessageEl = document.getElementById("statusMessage");
const quizContentEl = document.getElementById("quizContent");
const examPickerEl = document.getElementById("examPicker");
const availableExamsEl = document.getElementById("availableExams");
const titleEl = document.getElementById("examTitle");
const progressEl = document.getElementById("progress");
const questionEl = document.getElementById("questionText");
const optionsBoxEl = document.getElementById("optionsBox");
const nextBtnEl = document.getElementById("nextBtn");
const prevBtnEl = document.getElementById("prevBtn");
const resultBoxEl = document.getElementById("resultBox");
const timerEl = document.getElementById("timer");
const studentAuthForm = document.getElementById("studentAuthForm");
const authHeadingEl = document.getElementById("authHeading");
const authDescriptionEl = document.getElementById("authDescription");
const authSubmitBtn = document.getElementById("authSubmit");
const logoutBtn = document.getElementById("logoutBtn");
const pickerLogoutBtn = document.getElementById("pickerLogoutBtn");

let questions = [];
let currentIndex = 0;
let score = 0;
let selectedOption = null;
let answers = [];
let finished = false;
let timerInterval = null;
let secondsRemaining = 0;
let authMode = "login";

function showStatus(message, type) {
  statusMessageEl.textContent = message;
  statusMessageEl.className = `notice${type ? ` ${type}` : ""}`;
}

function showAuthForm() {
  studentAuthForm.classList.remove("hidden");
  quizContentEl.classList.add("hidden");
  examPickerEl.classList.add("hidden");
}

function setAuthMode() { showStatus(""); }
const gradeSelect = document.getElementById("studentGrade");
gradeSelect.innerHTML = '<option value="">اختار الصف</option>' + window.gradeOptions(false);

function updateTimer() {
  if (secondsRemaining <= 0) {
    finishExam();
    return;
  }
  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = secondsRemaining % 60;
  timerEl.textContent = `الوقت المتبقي: ${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  secondsRemaining -= 1;
}

function renderQuestion() {
  selectedOption = answers[currentIndex] || null;
  resultBoxEl.textContent = "";
  const question = questions[currentIndex];
  progressEl.textContent = `السؤال ${currentIndex + 1} من ${questions.length}`;
  questionEl.innerHTML = (window.nzBidi || function (x) { return String(x == null ? '' : x); })(question.question_text);
  optionsBoxEl.replaceChildren();

  ["a", "b", "c", "d"].forEach((key) => {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "option-button";
    option.innerHTML = `${key.toUpperCase()}) ${(window.nzBidi || function (x) { return String(x == null ? "" : x); })(question[`option_${key}`] || "")}`;
    if (selectedOption === key) option.classList.add("selected");
    option.addEventListener("click", () => {
      selectedOption = key;
      optionsBoxEl.querySelectorAll(".option-button").forEach((button) => button.classList.remove("selected"));
      option.classList.add("selected");
    });
    optionsBoxEl.append(option);
  });
  nextBtnEl.textContent = currentIndex === questions.length - 1 ? "إنهاء الامتحان" : "السؤال التالي";
  if (prevBtnEl) prevBtnEl.disabled = currentIndex === 0;
}

// صف الطالب الحالي — بنستخدمه في كل حاجة بتعرض امتحانات.
async function myGradeKey() {
  try {
    const me = window.myGrade ? await window.myGrade() : null;
    return window.normGrade(me && me.grade);
  } catch (e) { return null; }
}

// شاشة "اختار صفك الأول" — بتظهر بس لما صف الطالب يبقى مش معروف.
function renderGradeGate() {
  availableExamsEl.replaceChildren();
  const w = document.getElementById("welcomeLine");
  if (w) w.textContent = "محتاجين نعرف صفك الأول عشان نوريك امتحاناتك.";
  const card = document.createElement("article");
  card.className = "exam-card";
  const h = document.createElement("h3");
  h.textContent = "اختار صفك الأول";
  const p = document.createElement("p");
  p.textContent = "مش عارفين صفك لسه، فمش بنعرضلك امتحانات. اختار صفك وهتلاقي امتحاناتك على طول.";
  const sel = document.createElement("select");
  sel.id = "pickGrade";
  sel.innerHTML = '<option value="">اختار الصف</option>' + window.gradeOptions(false);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "button";
  btn.textContent = "احفظ صفّي وكمّل";
  const msg = document.createElement("p");
  msg.className = "notice";
  msg.setAttribute("role", "status");
  const link = document.createElement("a");
  link.href = "profile.html";
  link.className = "muted";
  link.style.cssText = "display:inline-block;margin-top:10px;font-size:.9rem";
  link.textContent = "أو اختار صفك من صفحة حسابي";
  btn.addEventListener("click", async () => {
    const g = window.normGrade(sel.value);
    if (!g) { msg.className = "notice error"; msg.textContent = "اختار صفك الدراسي الأول."; sel.focus(); return; }
    btn.disabled = true;
    msg.className = "notice";
    msg.textContent = "جاري الحفظ...";
    try {
      await window.setMyGrade(g);
      btn.disabled = false;
      await loadAvailableExams();
    } catch (e) {
      btn.disabled = false;
      msg.className = "notice error";
      msg.textContent = (e && e.message) || "تعذر حفظ الصف. جرّب تاني.";
    }
  });
  card.append(h, p, sel, btn, link, msg);
  availableExamsEl.append(card);
  showStatus("");
}

async function loadAvailableExams() {
  const myGrade = await myGradeKey();

  studentAuthForm.classList.add("hidden");
  quizContentEl.classList.add("hidden");
  examPickerEl.classList.remove("hidden");
  availableExamsEl.replaceChildren();

  // مفيش صف للطالب: مش بنعرض امتحانات عشوائية — بنطلب منه يختار صفه.
  if (!myGrade) { renderGradeGate(); return; }

  const { data: exams, error } = await window.supabaseClient
    .from("exams")
    .select("id, title, description, duration_minutes, grade")
    .in("grade", [myGrade, "all"])
    .order("created_at", { ascending: false });
  if (error) {
    console.error("Could not load exams for student:", error);
    showStatus(`تعذر تحميل الامتحانات: ${error.message}`, "error");
    return;
  }

  availableExamsEl.replaceChildren();
  if (!exams.length) {
    const empty = document.createElement("article");
    empty.className = "exam-card";
    const eh = document.createElement("h3");
    eh.textContent = "لسه مفيش امتحانات لصفك";
    const ep = document.createElement("p");
    ep.textContent = `مفيش امتحانات على ${window.gradeLabel(myGrade)} لسه. جرّب تاني بعدين.`;
    empty.append(eh, ep);
    availableExamsEl.append(empty);
    showStatus("");
    return;
  }

  exams.forEach((exam) => {
    const card = document.createElement("article");
    card.className = "exam-card";
    const title = document.createElement("h3");
    title.textContent = exam.title || "امتحان بدون عنوان";
    const description = document.createElement("p");
    description.textContent = exam.description || "اختبر معلوماتك وابدأ الامتحان.";
    const duration = document.createElement("span");
    duration.className = "pill";
    duration.textContent = `${exam.duration_minutes || 0} دقيقة`;
    const start = document.createElement("button");
    start.type = "button";
    start.className = "button";
    start.textContent = "ابدأ الامتحان";
    start.addEventListener("click", async () => {
      examId = exam.id;
      await loadExam();
    });
    card.append(title, description, duration, start);
    availableExamsEl.append(card);
  });
  showStatus("");
}

// الأسئلة بتيجي من دالة على السيرفر، من غير الإجابة الصحيحة.
// لو الدالة لسه مش متعملة في الداتابيز، بيرجع للطريقة القديمة عشان الموقع ميقفش.
async function fetchQuestions(id) {
  const numId = Number(id);
  const rpc = await window.supabaseClient.rpc("nz_exam_questions", { p_exam_id: Number.isFinite(numId) ? numId : id });
  if (!rpc.error && Array.isArray(rpc.data)) return { data: rpc.data, error: null };
  const base = "question_text, option_a, option_b, option_c, option_d, correct_option";
  let r = await window.supabaseClient.from("questions").select(base + ", explanation").eq("exam_id", id).order("created_at", { ascending: true }).order("id", { ascending: true });
  if (r.error) r = await window.supabaseClient.from("questions").select(base).eq("exam_id", id).order("created_at", { ascending: true }).order("id", { ascending: true });
  return r;
}

// تصحيح احتياطي في المتصفح (بيشتغل بس لو الإجابة موجودة مع السؤال، زي قبل التعديل)
function gradeLocally() {
  const map = {};
  let right = 0;
  questions.forEach((q, i) => {
    const correct = String(q.correct_option || "").toLowerCase();
    const mine = answers[i] || null;
    const ok = !!mine && mine === correct;
    if (ok) right += 1;
    map[q.id] = { chosen: mine, ok: ok, correct: correct || null, explanation: q.explanation || "" };
  });
  return { score: right, total: questions.length, answers: map };
}

// التصحيح على السيرفر: الإجابة الصحيحة مش بتنزل للمتصفح قبل كده
async function gradeOnServer() {
  if (!window.supabaseClient) return null;
  const payload = {};
  questions.forEach((q, i) => { if (answers[i]) payload[q.id] = answers[i]; });
  const numId = Number(examId);
  try {
    const r = await window.supabaseClient.rpc("nz_grade_exam", {
      p_exam_id: Number.isFinite(numId) ? numId : examId,
      p_answers: payload
    });
    if (r.error || !r.data || typeof r.data.score !== "number") return null;
    return r.data;
  } catch (e) {
    console.warn("server grading failed", e);
    return null;
  }
}

function renderReview(grade) {
  const old = document.getElementById("reviewBox");
  if (old) old.remove();
  const box = document.createElement("section");
  box.id = "reviewBox";
  const items = (grade && grade.answers) || {};
  const right = grade && typeof grade.score === "number" ? grade.score : 0;
  const head = document.createElement("h2");
  head.textContent = `مراجعة الإجابات: ${right} صح و ${questions.length - right} غلط`;
  box.append(head);
  const names = { a: "أ", b: "ب", c: "ج", d: "د" };
  questions.forEach((q, i) => {
    const info = items[q.id] || {};
    const correct = String(info.correct || q.correct_option || "").toLowerCase();
    const mine = answers[i] || info.chosen || null;
    const ok = !!mine && mine === correct;
    const why = String(info.explanation || q.explanation || "").trim();
    const item = document.createElement("article");
    item.className = `review-item ${ok ? "ok" : mine ? "bad" : "skip"}`;
    const title = document.createElement("h3");
    title.innerHTML = `${i + 1}. ${(window.nzBidi || function (x) { return String(x == null ? "" : x); })(q.question_text)}`;
    item.append(title);
    ["a", "b", "c", "d"].forEach((k) => {
      const row = document.createElement("div");
      row.className = "review-option" + (k === correct ? " is-correct" : "") + (k === mine && !ok ? " is-wrong" : "");
      const mark = k === correct ? "✔ " : (k === mine ? "✘ " : "");
      row.innerHTML = `${mark}${names[k]}) ${(window.nzBidi || function (x) { return String(x == null ? "" : x); })(q[`option_${k}`] || "")}${k === mine ? "  (إجابتك)" : ""}`;
      item.append(row);
    });
    const verdict = document.createElement("p");
    verdict.className = "review-verdict";
    if (!correct) {
      verdict.textContent = ok ? "إجابتك صحيحة ✔" : (mine ? "إجابتك غلط ✘" : "لم تجب.");
    } else {
      verdict.textContent = ok ? "إجابتك صحيحة ✔" : mine ? `إجابتك غلط ✘، الإجابة الصحيحة: ${names[correct] || correct}` : `لم تجب. الإجابة الصحيحة: ${names[correct] || correct}`;
    }
    item.append(verdict);
    if (!ok && why) {
      const whyBox = document.createElement("div");
      whyBox.className = "review-why";
      const wt = document.createElement("strong");
      wt.textContent = "الشرح: ";
      const wb = document.createElement("span");
      wb.innerHTML = (window.nzBidi || function (x) { return String(x == null ? '' : x); })(why);
      whyBox.append(wt, wb);
      item.append(whyBox);
    }
    box.append(item);
  });
  resultBoxEl.after(box);
}

async function saveResult(grade) {
  try {
    const { data } = await window.supabaseClient.auth.getSession();
    const uid = data?.session?.user?.id;
    if (!uid) return;
    // النتيجة بتتحسب وتتحفظ على السيرفر جوه دالة التصحيح.
    // لو الدالة لسه مش متعملة في الداتابيز، بنحفظ من المتصفح زي الأول لحد ما تتشغل.
    if (!(grade && grade.server && grade.saved)) {
      await window.supabaseClient.from("exam_results").insert({
        user_id: uid, exam_id: String(examId), exam_title: titleEl.textContent, score, total: questions.length
      });
    }
    await window.logActivity("finish_exam", `${titleEl.textContent}: ${score}/${questions.length}`);
  } catch (e) { console.warn("could not save result", e); }
}

async function finishExam() {
  if (!questions.length || finished) return;
  finished = true;
  if (prevBtnEl) prevBtnEl.classList.add("hidden");
  clearInterval(timerInterval);
  nextBtnEl.disabled = true;
  progressEl.textContent = "";
  questionEl.textContent = "انتهى الامتحان";
  optionsBoxEl.replaceChildren();
  timerEl.textContent = "";
  resultBoxEl.className = "result-score";
  resultBoxEl.textContent = "بنصحح...";

  // التصحيح بقى على السيرفر، والإجابة الصحيحة مش موجودة في المتصفح
  const server = await gradeOnServer();
  const grade = server || gradeLocally();
  score = grade.score;
  resultBoxEl.textContent = `نتيجتك: ${score} من ${grade.total || questions.length}`;
  renderReview(grade);
  nzSaveAttempt(grade);
  await saveResult(grade);
  nextBtnEl.textContent = "العودة للامتحانات";
  nextBtnEl.disabled = false;
  nextBtnEl.addEventListener("click", () => { window.location.href = "index.html"; }, { once: true });
}

nextBtnEl.addEventListener("click", () => {
  if (nextBtnEl.textContent === "العودة للامتحانات") {
    window.location.href = "index.html";
    return;
  }
  if (!selectedOption) {
    resultBoxEl.textContent = "اختار إجابة الأول.";
    resultBoxEl.className = "notice error";
    return;
  }
  answers[currentIndex] = selectedOption;
  currentIndex += 1;
  if (currentIndex < questions.length) renderQuestion();
  else finishExam();
});

if (prevBtnEl) prevBtnEl.addEventListener("click", () => {
  if (currentIndex === 0 || finished) return;
  if (selectedOption) answers[currentIndex] = selectedOption;
  currentIndex -= 1;
  renderQuestion();
});

async function loadExam() {
  if (!examId) {
    showStatus("رابط الامتحان غير مكتمل.", "error");
    return;
  }
  if (!window.supabaseClient) {
    showStatus("راجع إعدادات Supabase في ملف supabase.js.", "error");
    return;
  }

  const [{ data: exam, error: examError }, { data: examQuestions, error: questionsError }] = await Promise.all([
    window.supabaseClient.from("exams").select("id, title, duration_minutes, grade").eq("id", examId).maybeSingle(),
    fetchQuestions(examId)
  ]);

  if (examError || questionsError) {
    const error = examError || questionsError;
    console.error("Could not load exam:", error);
    showStatus(`تعذر تحميل الامتحان: ${error.message}`, "error");
    return;
  }
  if (!exam) {
    showStatus("الامتحان غير موجود.");
    return;
  }
  // الامتحان بتاع صف تاني: بنرجع الطالب لامتحانات صفه بدل ما يفتحه.
  const examGrade = window.normGrade(exam.grade);
  const mine = await myGradeKey();
  if (examGrade && examGrade !== mine) {
    examId = null;
    await loadAvailableExams();
    showStatus(mine
      ? `الامتحان ده لـ ${window.gradeLabel(examGrade)}، وده مش صفك. دي امتحانات صفك.`
      : "اختار صفك الأول عشان نوريك امتحاناتك.", "error");
    return;
  }
  if (!examQuestions.length) {
    showStatus("الامتحان ده لسه مفيهوش أسئلة.");
    return;
  }

  questions = examQuestions;
  titleEl.textContent = exam.title || "امتحان بدون عنوان";
  secondsRemaining = Math.max(0, Number(exam.duration_minutes) || 0) * 60;
  studentAuthForm.classList.add("hidden");
  examPickerEl.classList.add("hidden");
  quizContentEl.classList.remove("hidden");
  showStatus("");
  window.scrollTo({ top: 0, behavior: "smooth" });
  answers = []; currentIndex = 0; score = 0; finished = false;
  renderQuestion();
  window.logActivity("start_exam", exam.title || "");
  if (secondsRemaining > 0) {
    updateTimer();
    timerInterval = window.setInterval(updateTimer, 1000);
  } else {
    timerEl.textContent = "بدون مؤقّت";
  }
}

// بعد التسجيل/الدخول: الرئيسية على طول، مش صفحة «اختار امتحانك».
// الاستثناء الوحيد: الطالب داخل من لينك امتحان مباشر (exam_id) أو من لينك مراجعة،
// فبيكمل على الامتحان نفسه عشان لينكات الامتحانات اللي بتتبعت للطلاب تفضل شغالة.
function nzGoHomeAfterAuth(delayMs) {
  const params = new URLSearchParams(window.location.search);
  if (examId || nzEntryExamId || params.get("review") === "1") return false;
  const go = () => window.location.replace("index.html");
  if (delayMs > 0) setTimeout(go, delayMs);
  else go();
  return true;
}

async function afterLogin() {
  logoutBtn.classList.remove("hidden");
  const me = await window.myGrade();
  const w = document.getElementById("welcomeLine");
  const g = window.normGrade(me && me.grade);
  if (w && me) w.textContent = g
    ? `أهلًا ${me.name || ""} - ${window.gradeLabel(g)}. دي امتحانات صفك بس.`
    : `أهلًا ${me.name || ""}. اختار صفك عشان نوريك امتحاناتك.`;
  if (examId) await loadExam();
  else await loadAvailableExams();
}

// زرار إظهار/إخفاء الرقم السري
function wirePinToggle(input, button) {
  if (!input || !button) return;
  button.addEventListener("click", () => {
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    button.textContent = show ? "إخفاء" : "إظهار";
  });
}

const pinInput = document.getElementById("studentPin");
wirePinToggle(pinInput, document.getElementById("pinToggle"));

// شاشة "حدد رقمك السري" للحسابات القديمة اللي جلساتها مفتوحة على الجهاز ده
const pinSetupEl = document.getElementById("pinSetup");
const setupPinInput = document.getElementById("setupPin");
const setupSaveBtn = document.getElementById("setupPinSave");
const setupMsgEl = document.getElementById("setupMsg");
wirePinToggle(setupPinInput, document.getElementById("setupPinToggle"));

function showPinSetup() {
  studentAuthForm.classList.add("hidden");
  examPickerEl.classList.add("hidden");
  quizContentEl.classList.add("hidden");
  if (pinSetupEl) pinSetupEl.classList.remove("hidden");
  showStatus("");
}

if (setupSaveBtn && setupPinInput) {
  setupSaveBtn.addEventListener("click", async () => {
    const problem = window.pinProblem(setupPinInput.value);
    if (problem) { setupMsgEl.className = "notice error"; setupMsgEl.textContent = problem; setupPinInput.focus(); return; }
    setupSaveBtn.disabled = true;
    setupMsgEl.className = "notice";
    setupMsgEl.textContent = "جاري الحفظ...";
    try {
      const { error } = await window.supabaseClient.auth.updateUser({
        password: window.normPin(setupPinInput.value),
        data: { pin_set: true }
      });
      if (error) throw error;
      setupPinInput.value = "";
      if (pinSetupEl) pinSetupEl.classList.add("hidden");
      const doneMessage = "تم حفظ الرقم السري. هتحتاجه لو دخلت من جهاز جديد أو عملت خروج.";
      showStatus(doneMessage, "success");
      await afterLogin();
      if (nzGoHomeAfterAuth(3000)) {
        showStatus(doneMessage + " بنوديك للرئيسية دلوقتي…", "success");
        return;
      }
      showStatus(doneMessage, "success");
    } catch (e) {
      console.error("PIN setup failed:", e);
      setupMsgEl.className = "notice error";
      setupMsgEl.textContent = (e && e.message) ? ("تعذر حفظ الرقم السري: " + e.message) : "تعذر حفظ الرقم السري.";
    } finally {
      setupSaveBtn.disabled = false;
    }
  });
}

studentAuthForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (window.location.protocol === "file:") {
    showStatus("افتح الموقع عبر localhost أو HTTPS قبل الاتصال بـ Supabase، وليس file://.", "error");
    return;
  }
  if (!window.supabaseClient) {
    showStatus("راجع إعدادات Supabase في ملف supabase.js.", "error");
    return;
  }
  const nameInput = document.getElementById("studentName");
  const name = nameInput.value.replace(/\s+/g, " ").trim();
  const grade = gradeSelect.value;
  const pin = pinInput ? pinInput.value : "";
  if (name.length < 2) { showStatus("اكتب اسمك الأول.", "error"); nameInput.focus(); return; }
  if (!grade) { showStatus("اختار صفك الدراسي.", "error"); return; }
  const pinProblem = window.pinProblem(pin);
  if (pinProblem) { showStatus(pinProblem, "error"); if (pinInput) pinInput.focus(); return; }
  authSubmitBtn.disabled = true;
  showStatus("جاري الدخول...");
  try {
    const result = await window.studentLogin(name, grade, pin);
    const mode = (result && result.mode) || "returning";
    sessionStorage.setItem("loginLogged", "1");
    window.logActivity("login", mode);
    const okMessage = mode === "new"
      ? "تم عمل حسابك. احفظ الرقم السري اللي كتبته، هتحتاجه لو دخلت من جهاز جديد أو عملت خروج."
      : "تم تسجيل الدخول.";
    showStatus(okMessage, "success");
    if (pinInput) pinInput.value = "";
    await afterLogin();
    // الرئيسية على طول بعد الدخول/التسجيل. الحساب الجديد بنسيبله رسالة الرقم السري
    // شوية قبل ما ننقله، عشان يعرف إنه لازم يفتكرها.
    if (nzGoHomeAfterAuth(mode === "returning" ? 300 : 2600)) {
      if (mode !== "returning") {
        // بنخفي «اختار امتحانك» في الوقت ده: الطالب رايح الرئيسية مش بيكمل هنا
        examPickerEl.classList.add("hidden");
        showStatus(okMessage + " بنوديك للرئيسية دلوقتي…", "success");
      }
      return;
    }
    // رسالة أول مرة مهمة، بنعرضها تاني بعد ما قايمة الامتحانات تتحمل
    if (mode !== "returning") showStatus(okMessage, "success");
  } catch (error) {
    console.error("Student login failed:", error);
    const code = (error && error.code) || "";
    if (code === "name_taken") {
      // مفيش أي محاولة دخول بالطريقة القديمة. اللي عنده حساب قديم من غير رقم سري
      // مش بنعرفه من غير ما نجرب كلمة سر، فالسطر التاني بيقوله يعمل إيه.
      showStatus(
        window.knownAccount(name, grade)
          ? "الرقم السري غلط. جرب تاني. ولو حسابك قديم من غير رقم سري: حسابك قديم ومحتاج تفعيل. كلم المطور."
          : "الاسم مستخدم من قبل. لو ده حسابك، اكتب نفس الرقم السري اللي اخترته أول مرة. ولو حسابك قديم من غير رقم سري: حسابك قديم ومحتاج تفعيل. كلم المطور.",
        "error"
      );
    } else {
      showStatus((error && error.message) || "تعذر الدخول.", "error");
    }
  } finally {
    authSubmitBtn.disabled = false;
  }
});

async function signOutStudent() {
  // الجلسة بتفضل مفتوحة، فالخروج محتاج تأكيد عشان ميتعملش بالغلط
  const sure = window.confirm("متأكد إنك عايز تخرج؟ هتحتاج تكتب اسمك ورقمك السري تاني.");
  if (!sure) return;
  const { error } = await window.supabaseClient.auth.signOut();
  if (error) {
    console.error("Student sign-out failed:", error);
    showStatus(`تعذر تسجيل الخروج: ${error.message}`, "error");
    return;
  }
  clearInterval(timerInterval);
  sessionStorage.removeItem("loginLogged");
  logoutBtn.classList.add("hidden");
  studentAuthForm.reset();
  showAuthForm();
  showStatus("تم تسجيل الخروج.");
}

logoutBtn.addEventListener("click", signOutStudent);
pickerLogoutBtn.addEventListener("click", signOutStudent);

// وضع المراجعة: questions.html?exam_id=X&review=1
  if (new URLSearchParams(window.location.search).get("review") === "1") {
    var savedAttempt = nzLoadAttempt(examId);
    studentAuthForm.classList.add("hidden");
    examPickerEl.classList.add("hidden");
    quizContentEl.classList.remove("hidden");
    var headEl = document.querySelector(".exam-panel-head");
    if (headEl) headEl.remove();
    if (statusMessageEl) statusMessageEl.style.display = "none";
    var progEl = document.getElementById("progress"); if (progEl) progEl.style.display = "none";
    var timeEl = document.getElementById("timer"); if (timeEl) timeEl.style.display = "none";
    questionEl.textContent = "";
    questionEl.style.display = "none";
    optionsBoxEl.replaceChildren();
    optionsBoxEl.style.display = "none";
    if (nextBtnEl) nextBtnEl.classList.add("hidden");
    if (prevBtnEl) prevBtnEl.classList.add("hidden");
    titleEl.textContent = savedAttempt ? (savedAttempt.title || "مراجعة الامتحان") : "مراجعة الامتحان";
    if (!savedAttempt) {
      resultBoxEl.className = "notice error";
      resultBoxEl.textContent = "مفيش مراجعة محفوظة للامتحان ده على الجهاز ده. حل الامتحان الأول وهتلاقي مراجعته هنا.";
      return;
    }
    questions = savedAttempt.questions || [];
    answers = [];
    score = savedAttempt.score || 0;
    resultBoxEl.className = "result-score";
    resultBoxEl.textContent = "نتيجتك: " + (savedAttempt.score || 0) + " من " + (savedAttempt.total || questions.length);
    renderReview(savedAttempt.grade || {});
    return;
  }

if (!window.supabaseClient) {
  showAuthForm();
  showStatus("راجع إعدادات Supabase في ملف supabase.js.", "error");
} else {
  showAuthForm();
  window.supabaseClient.auth.getSession().then(({ data, error }) => {
    if (error) {
      console.error("Could not restore student session:", error);
      showStatus(`تعذر استعادة جلسة الدخول: ${error.message}`, "error");
      return;
    }
    if (!data.session) {
      // زائر مش مسجل: لازم نص «جاري تحميل الامتحان...» يتغيّر، وإلا بيفضل واقف فوق الفورم للأبد
      showStatus("سجل دخولك الأول عشان تبدأ الامتحان.");
      return;
    }
    // حساب قديم مفتوح على الجهاز ده: بنطلب منه رقم سري مرة واحدة بس
    if (window.needsPinSetup(data.session)) { showPinSetup(); return; }
    if (!sessionStorage.getItem("loginLogged")) { sessionStorage.setItem("loginLogged", "1"); window.logActivity("login", "session"); }
    afterLogin();
  });
}
});
      
