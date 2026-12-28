// دوال مساعدة مشتركة (تحمّل بعد supabase.js)
/* الأرقام والكسور في صفحة RTL بتتقلب (٣/٤ تظهر ٤/٣) — بنعزل كل تعبير رقمي LTR */
window.nzBidi = function (raw) {
  var t = String(raw == null ? "" : raw);
  var out = window.esc(t).replace(
    /([\u0660-\u0669\u06F0-\u06F9\d]+)\s*([\/\\\u00F7\u00D7x*+\-\u2212])\s*([\u0660-\u0669\u06F0-\u06F9\d]+)/g,
    function (m, a, op, b) { return '<bdi dir="ltr">' + a + op + b + '</bdi>'; }
  );
  return out.replace(/([\u0660-\u0669\u06F0-\u06F9\d]+)\s*([<>=])\s*([\u0660-\u0669\u06F0-\u06F9\d]+)/g,
    function (m, a, op, b) { return '<bdi dir="ltr">' + a + op + b + '</bdi>'; });
};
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

// ===== الصفوف الدراسية + دخول الطالب بالاسم والصف والرقم السري =====
window.GRADES = [
  ["p1", "الصف الأول الابتدائي"], ["p2", "الصف الثاني الابتدائي"], ["p3", "الصف الثالث الابتدائي"],
  ["p4", "الصف الرابع الابتدائي"], ["p5", "الصف الخامس الابتدائي"], ["p6", "الصف السادس الابتدائي"],
  ["m1", "الصف الأول الإعدادي"], ["m2", "الصف الثاني الإعدادي"], ["m3", "الصف الثالث الإعدادي"]
];
window.gradeLabel = (k) => (k === "all" || !k) ? "كل الصفوف" : ((window.GRADES.find((g) => g[0] === k) || [])[1] || k);
window.gradeOptions = (withAll, selected) =>
  (withAll ? [["all", "كل الصفوف"]] : []).concat(window.GRADES)
    .map((g) => `<option value="${g[0]}"${g[0] === selected ? " selected" : ""}>${g[1]}</option>`).join("");

// مفتاح الصف زي ما هو متخزن في exams.grade و videos.grade (p1..p6 / m1..m3).
// بيرجع null لأي حاجة مش صف معروف، عشان الصفحات ما تعرضش محتوى كل الصفوف بالغلط.
window.normGrade = (g) => {
  const v = String(g == null ? "" : g).trim();
  if (!v) return null;
  const low = v.toLowerCase();
  if (low === "all" || v === "كل الصفوف") return null;
  if (window.GRADES.some((x) => x[0] === low)) return low;
  const byLabel = window.GRADES.find((x) => x[1] === v);
  return byLabel ? byLabel[0] : null;
};

window.normName = (n) => String(n || "").normalize("NFKC")
  .replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/\s+/g, " ").trim().toLowerCase();

async function sha256hex(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
// ===== دخول الطالب: الاسم + الصف + رقم سري من اختياره =====
// الاسم والصف بيعملوا اسم الحساب، والرقم السري هو اللي بيدخله.
// الرقم السري بيتخزن مشفر عند Supabase، ومش بيتحفظ عندنا في أي مكان.
//
// مفيش أي طريق دخول قديم: مش بنجرب كلمة السر اللي كانت بتتولد من الاسم والصف،
// لأنها مش دليل إن اللي بيكتبها صاحب الحساب. الحساب القديم بيتفعل بطريقتين بس:
// إما من جهاز داخل عليه بالفعل (شوف needsPinSetup تحت)، أو المطور بيفعله.

window.PIN_MIN = 6;
window.PIN_MAX = 12;

// الأرقام العربي والإنجليزي يتقالوا في صيغة واحدة
window.normPin = (pin) => String(pin == null ? "" : pin)
  .replace(/[\u0660-\u0669]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
  .replace(/[\u06F0-\u06F9]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
  .replace(/\s+/g, "");

window.pinProblem = (pin) => {
  const p = window.normPin(pin);
  if (!p) return "اكتب الرقم السري.";
  if (!/^[0-9]+$/.test(p)) return "الرقم السري أرقام إنجليزي بس (0-9).";
  if (p.length < window.PIN_MIN) return "الرقم السري لازم " + window.PIN_MIN + " أرقام على الأقل.";
  if (p.length > window.PIN_MAX) return "الرقم السري " + window.PIN_MAX + " رقم بالكتير.";
  return "";
};

function nzAuthError(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function nzKnownKey(cleanName, grade) {
  return "nz_acct|" + window.normName(cleanName) + "|" + grade;
}

// علامة على الجهاز إن الحساب ده اتفتح هنا قبل كده. مش بتتحقق من أي حاجة،
// وظيفتها بس تفرق بين "الرقم السري غلط" و"الاسم ده مش بتاعك".
window.knownAccount = (name, grade) => {
  try { return localStorage.getItem(nzKnownKey(name, grade)) === "1"; } catch (e) { return false; }
};

// الحساب القديم = اتفتح قبل ما الرقم السري يبقى موجود، فمعندوش علامة pin_set.
// ده بيتشيك بس على جهاز فيه جلسة مفتوحة بالفعل، يعني صاحب الحساب نفسه.
window.needsPinSetup = (session) => {
  const meta = (session && session.user && session.user.user_metadata) || {};
  return meta.pin_set !== true;
};

// Supabase بيرجع خطأ "مستخدم بالفعل" لما الإيميل يكون موجود، أو بيرجع مستخدم وهمي
// من غير identities لما يكون تأكيد الإيميل شغال. الحالتين معناهم إن الاسم محجوز.
function nzNameTaken(r) {
  if (r && r.error) {
    const t = String(r.error.code || "") + " " + String(r.error.message || "");
    return /already|exists|registered/i.test(t);
  }
  const u = r && r.data && r.data.user;
  if (u && (!u.identities || u.identities.length === 0)) return true;
  return false;
}

function nzTranslateAuthError(e) {
  const msg = String((e && e.message) || "");
  const code = String((e && e.code) || "");
  if (/rate|limit|too many/i.test(msg) || (e && e.status === 429)) {
    return nzAuthError("rate_limit", "الموقع مستخدم كتير دلوقتي. استنى دقيقة وجرب تاني.");
  }
  if (/fetch|network|timeout|offline/i.test(msg)) {
    return nzAuthError("network", "مفيش اتصال بالسيرفر. اتأكد من النت وجرب تاني.");
  }
  if (/signups? not allowed|signup.*(disabled|not allowed)/i.test(msg)) {
    return nzAuthError("signup_off", "التسجيل مقفول في إعدادات Supabase. لازم يفضل مفتوح عشان الطالب الجديد يعمل حسابه.");
  }
  if (/password/i.test(msg) || /weak_password/i.test(code)) {
    return nzAuthError("weak_pin", "الرقم السري ده ضعيف أو قصير أوي عند Supabase. جرب أرقام أكتر، وابعد عن 123456.");
  }
  if (/already|exists/i.test(msg)) return nzAuthError("name_taken", "الاسم مستخدم من قبل");
  return nzAuthError("unknown", "تعذر الدخول: " + (msg || "خطأ غير معروف"));
}

async function nzFinishLogin(sb, session, clean, grade, mode) {
  // الصف بيتحفظ من خلال دالة على السيرفر (nz_save_me) — الطالب مش بيقدر يكتب في الجدول مباشرة.
  // لو الدالة لسه مش متعملة، بنجرب الطريقة القديمة عشان الدخول ميقفش.
  try {
    const r = await sb.rpc("nz_save_me", { p_name: clean, p_grade: grade });
    if (r && r.error) {
      console.warn("nz_save_me failed", r.error);
      try {
        const up = await sb.from("students").upsert(
          { user_id: session.user.id, name: clean, grade },
          { onConflict: "user_id" }
        );
        if (up && up.error) console.warn("students row upsert failed", up.error);
      } catch (e) { console.warn("students row upsert failed", e); }
    }
  } catch (e) { console.warn("nz_save_me failed", e); }
  try { localStorage.setItem(nzKnownKey(clean, grade), "1"); } catch (e) {}
  return { user: session.user, name: clean, grade, mode };
}

// mode: new = أول مرة، returning = داخل برقمه
window.studentLogin = async (name, grade, pin) => {
  const sb = window.supabaseClient;
  const clean = String(name || "").replace(/\s+/g, " ").trim();
  const pinText = window.normPin(pin);
  const pinError = window.pinProblem(pinText);
  if (pinError) throw nzAuthError("bad_pin", pinError);
  if (clean.length < 2) throw nzAuthError("bad_name", "اكتب اسمك.");
  if (!grade) throw nzAuthError("bad_grade", "اختار صفك الدراسي.");

  const hex = await sha256hex("nwzaker|" + window.normName(clean) + "|" + grade);
  const email = "s" + hex.slice(0, 40) + "@students.nwzaker.app";

  // 1) طالب راجع: رقمه السري بيفتح حسابه
  const signIn = await sb.auth.signInWithPassword({ email, password: pinText });
  if (!signIn.error && signIn.data && signIn.data.session) {
    return await nzFinishLogin(sb, signIn.data.session, clean, grade, "returning");
  }
  // "الرقم غلط" عادي ونكمل. إنما ضغط على السيرفر أو الشبكة واقعة، بنوقف ونقول السبب.
  const signInText = String((signIn.error && signIn.error.message) || "") + " " + String((signIn.error && signIn.error.code) || "");
  if (signIn.error && (signIn.error.status === 429 || /rate|limit|too many|fetch|network|timeout|offline/i.test(signInText))) {
    throw nzTranslateAuthError(signIn.error);
  }

  // 2) أول مرة: بنعمل حساب جديد بالرقم السري اللي اختاره
  const signUp = await sb.auth.signUp({
    email,
    password: pinText,
    options: { data: { full_name: clean, grade, pin_set: true } }
  });
  if (!signUp.error && signUp.data && signUp.data.session) {
    return await nzFinishLogin(sb, signUp.data.session, clean, grade, "new");
  }

  if (!nzNameTaken(signUp)) {
    if (!signUp.error && !(signUp.data && signUp.data.session)) {
      throw nzAuthError("confirm_email", "تأكيد الإيميل شغال في Supabase، وده بيمنع الطالب إنه يدخل بعد ما يعمل حسابه. اقفله من Authentication > Sign In / Providers > Email.");
    }
    throw nzTranslateAuthError(signUp.error);
  }

  // 3) الاسم محجوز. مش بنجرب أي كلمة سر تانية، ومفيش طريق دخول قديم.
  throw nzAuthError("name_taken", "الاسم مستخدم من قبل");
};


// ===== الاسم: تنظيف + حفظ =====
// «طالب» مش اسم — دي قيمة افتراضية قديمة اتسجلت بالغلط في students.
// بنعتبرها فاضية في كل حتة، وبنوقف إننا نكتبها تاني.
window.nzCleanName = function (v) {
  var s = String(v == null ? "" : v).trim().replace(/\s+/g, " ");
  if (!s) return "";
  var low = s.toLowerCase();
  var junk = ["طالب", "طالب مسجل", "طالب جديد", "مستخدم", "غير معروف", "student", "user", "unknown", "null", "undefined"];
  if (junk.indexOf(low) !== -1) return "";
  return s;
};

// بيحفظ اسم الطالب في حسابه (user_metadata) وفي جدول students
window.setMyName = async function (raw) {
  var sb = window.supabaseClient;
  if (!sb || !sb.auth) throw new Error("الموقع مش متوصل.");
  var name = window.nzCleanName(raw);
  if (name.length < 2) throw new Error("اكتب اسمك (حرفين على الأقل).");
  var sess = await sb.auth.getSession();
  var user = sess && sess.data && sess.data.session && sess.data.session.user;
  if (!user) throw new Error("لازم تسجل دخولك الأول.");
  try { await sb.auth.updateUser({ data: { full_name: name } }); } catch (e) {}
  var grade = window.normGrade((user.user_metadata || {}).grade) || null;
  try {
    var r = await sb.rpc("nz_save_me", { p_name: name, p_grade: grade });
    if (r && r.error) throw r.error;
  } catch (e) {
    var up = await sb.from("students").upsert({ user_id: user.id, name: name }, { onConflict: "user_id" });
    if (up && up.error) throw up.error;
  }
  return name;
};

// ===== صف الطالب =====
// بنجيب الصف من students الأول. لو الصف مش موجود هناك، أو خانة الصف فاضية، أو قراءة الجدول
// اترفضت (صلاحيات/RLS)، بنرجع للصف المحفوظ في حساب الطالب نفسه (user_metadata.grade)
// اللي بيتسجل وقت التسجيل. لو الاتنين فاضيين بنرجع { grade: null } بوضوح،
// والصفحات بتطلب من الطالب يختار صفه بدل ما تعرضله محتوى كل الصفوف.
window.myGrade = async () => {
  const sb = window.supabaseClient;
  if (!sb || !sb.auth) return null;
  const { data: s } = await sb.auth.getSession();
  const user = s?.session?.user;
  if (!user) return null;
  const meta = user.user_metadata || {};
  const metaGrade = window.normGrade(meta.grade);
  const metaName = window.nzCleanName(meta.full_name || meta.name);
  let row = null, readError = null;
  try {
    const r = await sb.from("students").select("name, grade").eq("user_id", user.id).maybeSingle();
    if (r && r.error) readError = r.error.message || String(r.error);
    else row = (r && r.data) || null;
  } catch (e) { readError = (e && e.message) || String(e); }
  const rowGrade = window.normGrade(row && row.grade);
  const grade = rowGrade || metaGrade || null;
  const name = window.nzCleanName((row && row.name) || metaName);
  // الصف معروف من حساب الطالب بس مش متسجل في students: بنكتبه.
  // لو الكتابة اترفضت، الصف لسه محفوظ في الحساب والصفحات بتشتغل عادي.
  if (grade && !rowGrade) {
    try {
      const r = await sb.rpc("nz_save_me", { p_name: name || null, p_grade: grade });
      if (r && r.error) {
        const up = await sb.from("students").upsert({ user_id: user.id, name: name || "", grade }, { onConflict: "user_id" });
        if (up && up.error) console.warn("students grade save failed", up.error);
      }
    } catch (e) { console.warn("students grade save failed", e); }
  }
  return { name, grade, source: rowGrade ? "students" : (metaGrade ? "account" : "none"), readError };
};

// الطالب بيختار صفه بنفسه من صفحة حسابي. بنحفظه في حسابه وفي students.
window.setMyGrade = async (grade) => {
  const sb = window.supabaseClient;
  if (!sb || !sb.auth) throw nzAuthError("offline", "الموقع مش متوصل بـ Supabase.");
  const g = window.normGrade(grade);
  if (!g) throw nzAuthError("bad_grade", "اختار صفك الدراسي.");
  const { data: s } = await sb.auth.getSession();
  const user = s?.session?.user;
  if (!user) throw nzAuthError("auth", "لازم تسجل دخولك الأول.");
  const meta = user.user_metadata || {};
  const name = window.nzCleanName(meta.full_name || meta.name);
  let savedInStudents = false;
  try {
    // الحفظ من خلال دالة على السيرفر — الطالب مش بيكتب في الجدول مباشرة
    const r = await sb.rpc("nz_save_me", { p_name: name || null, p_grade: g });
    if (r && !r.error) savedInStudents = true;
    else {
      console.warn("nz_save_me failed", r && r.error);
      const up = await sb.from("students").upsert({ user_id: user.id, name: name || "", grade: g }, { onConflict: "user_id" });
      if (up && !up.error) savedInStudents = true;
      else if (up && up.error) console.warn("students grade save failed", up.error);
    }
  } catch (e) { console.warn("students grade save failed", e); }
  const u = await sb.auth.updateUser({ data: { grade: g } });
  if (u && u.error) throw nzAuthError("save", "مقدرناش نحفظ صفك: " + u.error.message);
  return { grade: g, savedInStudents };
};
