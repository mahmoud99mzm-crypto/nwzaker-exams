// الصفحة الرئيسية: عرض الامتحانات المتاحة
document.addEventListener("DOMContentLoaded", async () => {
  const list = document.getElementById("examList");
  const status = document.getElementById("statusMessage");
  const count = document.getElementById("examCount");
  if (!window.supabaseClient) { status.textContent = "راجع إعدادات Supabase في ملف supabase.js."; status.className = "notice error"; return; }
  const sb = window.supabaseClient;

  // الصف: الطالب المسجل بيشوف امتحانات صفه بس. لو صفه مش معروف بنطلبه يختاره،
  // بدل ما نعرضله امتحانات كل الصفوف على إنها بتاعته. الزائر (مش مسجل) بيشوف الكل.
  let grade = null;
  try {
    const { data: sess } = await sb.auth.getSession();
    if (sess && sess.session && window.myGrade) {
      const me = await window.myGrade();
      grade = window.normGrade(me && me.grade);
      if (!grade) {
        status.className = "notice";
        status.innerHTML = 'لسه مش عارفين صفك، فمش بنعرضلك امتحانات. اختار صفك من <a href="profile.html">حسابي</a> وهتلاقي امتحانات صفك هنا.';
        count.textContent = "";
        return;
      }
    }
  } catch (e) { console.warn("grade lookup failed", e); }

  let q = sb.from("exams").select("id, title, description, duration_minutes, grade").order("created_at", { ascending: false });
  if (grade) q = q.in("grade", [grade, "all"]);
  const { data, error } = await q;
  if (error) { status.textContent = `تعذر تحميل الامتحانات: ${error.message}`; status.className = "notice error"; return; }
  if (!data.length) { status.textContent = grade ? "لسه مفيش امتحانات لـ " + window.gradeLabel(grade) + "." : "لسه مفيش امتحانات."; return; }
  status.textContent = "";
  count.textContent = grade ? `${data.length} امتحان - ${window.gradeLabel(grade)}` : `${data.length} امتحان`;
  data.forEach((e) => {
    const card = document.createElement("article");
    card.className = "exam-card";
    let savedAttempt = null;
    try { const raw = localStorage.getItem("nz_attempt_" + String(e.id)); if (raw) savedAttempt = JSON.parse(raw); } catch (err) { savedAttempt = null; }
    const startBtn = savedAttempt
      ? `<a class="button" href="questions.html?exam_id=${encodeURIComponent(e.id)}&review=1">راجع إجاباتك</a><span class="pill" style="margin-inline-start:8px">آخر نتيجة: ${savedAttempt.score}/${savedAttempt.total}</span>`
      : `<a class="button" href="questions.html?exam_id=${encodeURIComponent(e.id)}">ابدأ الامتحان</a>`;
    card.innerHTML = `<h3>${esc(e.title || "امتحان بدون عنوان")}</h3><p>${esc(e.description || "اختبر معلوماتك وابدأ الامتحان.")}</p><span class="pill">${e.duration_minutes || 0} دقيقة</span>` + startBtn;
    list.append(card);
  });
});
