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
