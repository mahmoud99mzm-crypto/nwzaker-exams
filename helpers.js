// دوال مساعدة مشتركة (تحمّل بعد supabase.js)
window.esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
window.fmtDate = (d) => d ? new Date(d).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) : "-";

// تسجيل نشاط الطالب (يتجاهل الأخطاء حتى لا يعطل الموقع)
window.logActivity = async (action, details = "") => {
  try {
    const { data } = await window.supabaseClient.auth.getSession();
    const uid = data?.session?.user?.id;
    if (!uid) return;
    await window.supabaseClient.from("student_activity").insert({ user_id: uid, action, details });
  } catch (e) { console.warn("activity log failed", e); }
};

// يستخرج معرف فيديو يوتيوب من أي صيغة رابط
window.youtubeId = (url) => {
  const m = String(url || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/);
  return m ? m[1] : null;
};

// ===== الصفوف الدراسية + دخول الطالب بالاسم والصف فقط =====
window.GRADES = [
  ["p1", "الصف الأول الابتدائي"], ["p2", "الصف الثاني الابتدائي"], ["p3", "الصف الثالث الابتدائي"],
  ["p4", "الصف الرابع الابتدائي"], ["p5", "الصف الخامس الابتدائي"], ["p6", "الصف السادس الابتدائي"],
  ["m1", "الصف الأول الإعدادي"], ["m2", "الصف الثاني الإعدادي"], ["m3", "الصف الثالث الإعدادي"]
];
window.gradeLabel = (k) => (k === "all" || !k) ? "كل الصفوف" : ((window.GRADES.find((g) => g[0] === k) || [])[1] || k);
window.gradeOptions = (withAll, selected) =>
  (withAll ? [["all", "كل الصفوف"]] : []).concat(window.GRADES)
    .map((g) => `<option value="${g[0]}"${g[0] === selected ? " selected" : ""}>${g[1]}</option>`).join("");

window.normName = (n) => String(n || "").normalize("NFKC")
  .replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/\s+/g, " ").trim().toLowerCase();

async function sha256hex(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
// نفس الاسم + نفس الصف = نفس الحساب دائمًا (حتى من جهاز تاني). مفيش كلمة سر يكتبها الطالب.
window.studentLogin = async (name, grade) => {
  const sb = window.supabaseClient;
  const clean = String(name || "").replace(/\s+/g, " ").trim();
  const hex = await sha256hex("nwzaker|" + window.normName(clean) + "|" + grade);
  const email = "s" + hex.slice(0, 40) + "@students.nwzaker.app";
  const password = hex.slice(40, 64) + "Aa1";
  let r = await sb.auth.signInWithPassword({ email, password });
  if (r.error) {
    r = await sb.auth.signUp({ email, password, options: { data: { full_name: clean, grade } } });
    if (r.error) throw r.error;
    if (!r.data.session) throw new Error("فعّل تسجيل الدخول بدون تأكيد الإيميل في Supabase (انظر خطوات التركيب).");
  }
  const uid = r.data.session.user.id;
  await sb.from("students").upsert({ user_id: uid, name: clean, grade }, { onConflict: "user_id", ignoreDuplicates: true });
  return { user: r.data.session.user, name: clean, grade };
};
window.myGrade = async () => {
  const { data: s } = await window.supabaseClient.auth.getSession();
  const uid = s?.session?.user?.id;
  if (!uid) return null;
  const { data } = await window.supabaseClient.from("students").select("name, grade").eq("user_id", uid).maybeSingle();
  return data || { name: s.session.user.user_metadata?.full_name || "", grade: null };
};
