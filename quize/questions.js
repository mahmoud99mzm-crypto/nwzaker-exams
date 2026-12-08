document.addEventListener("DOMContentLoaded", () => {
let examId = new URLSearchParams(window.location.search).get("exam_id");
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
  questionEl.textContent = question.question_text;
  optionsBoxEl.replaceChildren();

  ["a", "b", "c", "d"].forEach((key) => {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "option-button";
    option.textContent = `${key.toUpperCase()}) ${question[`option_${key}`] || ""}`;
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

async function loadAvailableExams() {
  const { data: exams, error } = await window.supabaseClient
    .from("exams")
    .select("id, title, description, duration_minutes")
    .order("created_at", { ascending: false });
  if (error) {
    console.error("Could not load exams for student:", error);
    showStatus(`تعذر تحميل الامتحانات: ${error.message}`, "error");
    return;
  }

  studentAuthForm.classList.add("hidden");
  quizContentEl.classList.add("hidden");
  examPickerEl.classList.remove("hidden");
  availableExamsEl.replaceChildren();
  if (!exams.length) {
    showStatus("لسه مفيش امتحانات");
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

// يجيب الأسئلة مع الشرح (explanation). لو العمود لسه مش موجود في قاعدة البيانات يعيد الطلب من غيره.
async function fetchQuestions(id) {
  const base = "question_text, option_a, option_b, option_c, option_d, correct_option";
  let r = await window.supabaseClient.from("questions").select(base + ", explanation").eq("exam_id", id).order("created_at", { ascending: true });
  if (r.error) r = await window.supabaseClient.from("questions").select(base).eq("exam_id", id).order("created_at", { ascending: true });
  return r;
}

function ensureReviewStyles() {
  if (document.getElementById("reviewExtraStyles")) return;
  const st = document.createElement("style");
  st.id = "reviewExtraStyles";
  st.textContent =
    ".review-model{margin:8px 0 0;padding:10px 12px;border-radius:12px;background:#ecfdf5;border:1px solid #86efac;border-right:6px solid #10b981;color:#14532d;line-height:1.85}" +
    ".review-model strong{color:#065f46}" +
    "html.nz-dark .review-model{background:#0f2e1b;color:#dcfce7;border-color:#14532d;border-right-color:#10b981}" +
    "html.nz-dark .review-model strong{color:#a7f3d0}";
  document.head.append(st);
}

function renderReview() {
  ensureReviewStyles();
  const old = document.getElementById("reviewBox");
  if (old) old.remove();
  const box = document.createElement("section");
  box.id = "reviewBox";
  const right = questions.filter((q, i) => answers[i] && answers[i] === String(q.correct_option).toLowerCase()).length;
  const head = document.createElement("h2");
  head.textContent = `مراجعة الإجابات: ${right} صح و ${questions.length - right} غلط`;
  box.append(head);
  const sub = document.createElement("p");
  sub.className = "muted";
  sub.textContent = "تحت كل سؤال نموذج الإجابة، ولو فيه شرح مكتوب بيظهر معاه.";
  box.append(sub);
  const names = { a: "أ", b: "ب", c: "ج", d: "د" };
  questions.forEach((q, i) => {
    const correct = String(q.correct_option).toLowerCase();
    const mine = answers[i] || null;
    const ok = mine === correct;
    const item = document.createElement("article");
    item.className = `review-item ${ok ? "ok" : mine ? "bad" : "skip"}`;
    const title = document.createElement("h3");
    title.textContent = `${i + 1}. ${q.question_text}`;
    item.append(title);
    ["a", "b", "c", "d"].forEach((k) => {
      const row = document.createElement("div");
      row.className = "review-option" + (k === correct ? " is-correct" : "") + (k === mine && !ok ? " is-wrong" : "");
      const mark = k === correct ? "✔ " : (k === mine ? "✘ " : "");
      row.textContent = `${mark}${names[k]}) ${q[`option_${k}`] || ""}${k === mine ? "  (إجابتك)" : ""}`;
      item.append(row);
    });
    const verdict = document.createElement("p");
    verdict.className = "review-verdict";
    verdict.textContent = ok ? "إجابتك صحيحة ✔" : mine ? "إجابتك غلط ✘" : "لم تجب على السؤال";
    item.append(verdict);

    // نموذج الإجابة: بيتعرض تحت كل سؤال، سواء إجابته صح أو غلط
    const model = document.createElement("p");
    model.className = "review-model";
    const modelLabel = document.createElement("strong");
    modelLabel.textContent = "نموذج الإجابة: ";
    const modelValue = document.createElement("span");
    modelValue.dir = "auto";
    modelValue.textContent = `${names[correct] || correct}) ${q[`option_${correct}`] || ""}`;
    model.append(modelLabel, modelValue);
    item.append(model);

    // الشرح: لو العمود موجود وفيه كلام، بيظهر لكل سؤال. لو فاضي، نموذج الإجابة لوحده كفاية.
    const whyText = q.explanation == null ? "" : String(q.explanation).trim();
    if (whyText) {
      const why = document.createElement("div");
      why.className = "review-why";
      const wt = document.createElement("strong");
      wt.textContent = "الشرح: ";
      const wb = document.createElement("span");
      wb.dir = "auto";
      wb.textContent = whyText;
      why.append(wt, wb);
      item.append(why);
    }
    box.append(item);
  });
  resultBoxEl.after(box);
}

async function saveResult() {
  try {
    const { data } = await window.supabaseClient.auth.getSession();
    const uid = data?.session?.user?.id;
    if (!uid) return;
    await window.supabaseClient.from("exam_results").insert({
      user_id: uid, exam_id: String(examId), exam_title: titleEl.textContent, score, total: questions.length
    });
    await window.logActivity("finish_exam", `${titleEl.textContent}: ${score}/${questions.length}`);
  } catch (e) { console.warn("could not save result", e); }
}

function finishExam() {
  if (!questions.length || finished) return;
  finished = true;
  score = questions.reduce((n, q, i) => n + (answers[i] && answers[i] === String(q.correct_option).toLowerCase() ? 1 : 0), 0);
  saveResult();
  if (prevBtnEl) prevBtnEl.classList.add("hidden");
  clearInterval(timerInterval);
  nextBtnEl.disabled = true;
  progressEl.textContent = "";
  questionEl.textContent = "انتهى الامتحان";
  optionsBoxEl.replaceChildren();
  timerEl.textContent = "";
  resultBoxEl.className = "result-score";
  resultBoxEl.textContent = `نتيجتك: ${score} من ${questions.length}`;
  renderReview();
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
    window.supabaseClient.from("exams").select("id, title, duration_minutes").eq("id", examId).maybeSingle(),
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

async function afterLogin() {
  logoutBtn.classList.remove("hidden");
  const me = await window.myGrade();
  const w = document.getElementById("welcomeLine");
  if (w && me) w.textContent = `أهلًا ${me.name || ""} - ${window.gradeLabel(me.grade)}. دي امتحانات صفك بس.`;
  if (examId) await loadExam();
  else await loadAvailableExams();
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
  const name = document.getElementById("studentName").value.replace(/\s+/g, " ").trim();
  const grade = gradeSelect.value;
  if (name.length < 2) { showStatus("اكتب اسمك الأول.", "error"); return; }
  if (!grade) { showStatus("اختار صفك الدراسي.", "error"); return; }
  authSubmitBtn.disabled = true;
  showStatus("جاري الدخول...");
  try {
    await window.studentLogin(name, grade);
    sessionStorage.setItem("loginLogged", "1");
    window.logActivity("login", "name+grade");
    showStatus("تم تسجيل الدخول.", "success");
    await afterLogin();
  } catch (error) {
    console.error("Student login failed:", error);
    showStatus(`تعذر الدخول: ${error.message}`, "error");
  } finally {
    authSubmitBtn.disabled = false;
  }
});

async function signOutStudent() {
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
    if (!data.session) return;
    if (!sessionStorage.getItem("loginLogged")) { sessionStorage.setItem("loginLogged", "1"); window.logActivity("login", "session"); }
    afterLogin();
  });
}
});
      
