// الصفحة الرئيسية: عرض الامتحانات المتاحة
document.addEventListener("DOMContentLoaded", async () => {
  const list = document.getElementById("examList");
  const status = document.getElementById("statusMessage");
  const count = document.getElementById("examCount");
  if (!window.supabaseClient) { status.textContent = "راجع إعدادات Supabase في ملف supabase.js."; status.className = "notice error"; return; }
  const { data: sess } = await window.supabaseClient.auth.getSession();
  if (!sess?.session) { status.innerHTML = 'سجّل دخولك الأول بالاسم والصف عشان تشوف امتحانات صفك. <a href="login.html">دخول الطالب</a>'; return; }
  const me = await window.myGrade();
  if (me && me.grade) document.getElementById("examsTitle").textContent = "امتحانات " + window.gradeLabel(me.grade);
  const { data, error } = await window.supabaseClient.from("exams").select("id, title, description, duration_minutes").order("created_at", { ascending: false });
  if (error) { status.textContent = `تعذر تحميل الامتحانات: ${error.message}`; status.className = "notice error"; return; }
  if (!data.length) { status.textContent = "لسه مفيش امتحانات لصفك."; return; }
  status.textContent = "";
  count.textContent = `${data.length} امتحان`;
  data.forEach((e) => {
    const card = document.createElement("article");
    card.className = "exam-card";
    card.innerHTML = `<h3>${esc(e.title || "امتحان بدون عنوان")}</h3><p>${esc(e.description || "اختبر معلوماتك وابدأ الامتحان.")}</p><span class="pill">${e.duration_minutes || 0} دقيقة</span><a class="button" href="questions.html?exam_id=${encodeURIComponent(e.id)}">ابدأ الامتحان</a>`;
    list.append(card);
  });
});
