/* admin-nz-announcements — تاب «الإعلانات» في لوحة المشرف.
   ملف مستقل: بيضيف تاب جديد ولوحة جديدة، ومبيلمسش أي تاب أو كود قديم.
   البيانات في جدول nz_announcements (شغّل nz-notifications.sql مرة واحدة الأول).
   الإعلان النشط بيظهر شريط في كل صفحات الموقع، وكمان كإشعار في صفحة الإشعارات. */
(function () {
  if (window.__nzAdminAnnReady) return;
  window.__nzAdminAnnReady = true;

  var T = "nz_announcements";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var editing = null;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function sb() { return window.supabaseClient || null; }
  function pad(n) { return String(n).padStart(2, "0"); }

  // datetime-local <-> ISO (بتوقيت جهاز المشرف)
  function toInput(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function fromInput(v) { return v ? new Date(v).toISOString() : null; }
  function nice(iso) {
    if (!iso) return "—";
    try { return new Date(iso).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }); }
    catch (e) { return iso; }
  }
  function gradeText(g) {
    if (!g || g === "all") return "كل الصفوف";
    return (window.gradeLabel ? window.gradeLabel(g) : g);
  }

  var CSS =
    "#nzAnnTab .nz-ann-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}" +
    "#nzAnnTab textarea{min-height:88px}" +
    "#nzAnnTab .nz-ann-chk{display:inline-flex;align-items:center;gap:8px;font-weight:700;margin:6px 0 0}" +
    "#nzAnnTab .nz-ann-chk input{width:auto}" +
    "#nzAnnTab .nz-ann-item{background:#fff;border:1px solid #e1ebe8;border-radius:14px;padding:14px;margin:0 0 10px;box-shadow:0 3px 12px rgba(18,60,53,.06)}" +
    "#nzAnnTab .nz-ann-item.off{background:#f7faf9;border-style:dashed;opacity:.85}" +
    "#nzAnnTab .nz-ann-body{font-weight:700;white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 6px;color:#14302b}" +
    "#nzAnnTab .nz-ann-meta{font-size:.82rem;color:#5f7a74;margin:0 0 10px;line-height:1.7}" +
    "#nzAnnTab .nz-ann-meta b{color:#0f766e}" +
    "#nzAnnTab .nz-ann-tag{display:inline-block;border-radius:999px;padding:1px 10px;font-size:.78rem;font-weight:800;margin-inline-start:6px}" +
    "#nzAnnTab .nz-ann-tag.on{background:#dcfce7;color:#166534}" +
    "#nzAnnTab .nz-ann-tag.off{background:#f1f5f4;color:#5f7a74}" +
    "#nzAnnTab .nz-ann-acts{display:flex;gap:8px;flex-wrap:wrap}" +
    "#nzAnnTab .nz-ann-acts .button{padding:6px 14px;font-size:.88rem}" +
    "html.nz-dark #nzAnnTab .nz-ann-item{background:#10201f;border-color:#24413d}" +
    "html.nz-dark #nzAnnTab .nz-ann-item.off{background:#0d1b1a}" +
    "html.nz-dark #nzAnnTab .nz-ann-body{color:#e7f3f0}" +
    "html.nz-dark #nzAnnTab .nz-ann-tag.on{background:#14532d;color:#dcfce7}";

  function injectCss() {
    if (document.getElementById("nz-ann-css")) return;
    var st = document.createElement("style");
    st.id = "nz-ann-css";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function paneHtml() {
    var opts = (window.gradeOptions ? window.gradeOptions(true, "all") : '<option value="all">كل الصفوف</option>');
    return '' +
      '<form id="nzAnnForm" class="card">' +
      '  <h3>➕ إعلان جديد</h3>' +
      '  <div class="field"><label for="nzAnnBody">نص الإعلان</label>' +
      '    <textarea id="nzAnnBody" required placeholder="مثال: امتحان الرياضيات يوم الخميس الساعة 7، متنساش تراجع الوحدة التالتة."></textarea>' +
      '  </div>' +
      '  <div class="nz-ann-grid">' +
      '    <div class="field"><label for="nzAnnGrade">الصف المستهدف</label><select id="nzAnnGrade">' + opts + '</select></div>' +
      '    <div class="field"><label for="nzAnnStart">يبدأ امتى</label><input id="nzAnnStart" type="datetime-local"></div>' +
      '    <div class="field"><label for="nzAnnEnd">ينتهي امتى (اختياري)</label><input id="nzAnnEnd" type="datetime-local"></div>' +
      '  </div>' +
      '  <label class="nz-ann-chk"><input id="nzAnnActive" type="checkbox" checked> نشط (يظهر للطلاب)</label>' +
      '  <div class="form-actions" style="margin-top:14px">' +
      '    <button type="submit" class="button" id="nzAnnSave">حفظ الإعلان</button>' +
      '    <button type="button" class="button button-outline hidden" id="nzAnnCancel">إلغاء التعديل</button>' +
      '  </div>' +
      '  <p id="nzAnnMsg" class="notice" role="status"></p>' +
      '</form>' +
      '<h3>الإعلانات الحالية</h3>' +
      '<div id="nzAnnList"><p class="muted">جاري التحميل...</p></div>';
  }

  function setMsg(text, bad) {
    var m = $("#nzAnnMsg");
    if (!m) return;
    m.textContent = text || "";
    m.className = bad ? "notice error" : "notice success";
  }

  function resetForm() {
    editing = null;
    $("#nzAnnBody").value = "";
    $("#nzAnnGrade").value = "all";
    $("#nzAnnStart").value = toInput(new Date().toISOString());
    $("#nzAnnEnd").value = "";
    $("#nzAnnActive").checked = true;
    $("#nzAnnSave").textContent = "حفظ الإعلان";
    $("#nzAnnCancel").classList.add("hidden");
  }

  async function load() {
    var c = sb(), box = $("#nzAnnList");
    if (!c || !box) return;
    box.innerHTML = '<p class="muted">جاري التحميل...</p>';
    var r = await c.from(T).select("*").order("starts_at", { ascending: false }).limit(100);
    if (r.error) {
      var miss = /42P01|PGRST205|does not exist|schema cache|could not find the table/i.test(String(r.error.message || "") + String(r.error.code || ""));
      box.innerHTML = '<p class="notice error">' + (miss
        ? "جدول nz_announcements لسه مش موجود. شغّل ملف nz-notifications.sql في Supabase مرة واحدة."
        : "تعذر تحميل الإعلانات: " + esc(r.error.message || "")) + '</p>';
      return;
    }
    var rows = r.data || [];
    if (!rows.length) { box.innerHTML = '<p class="muted">مفيش إعلانات لسه. اكتب أول إعلان من الفورم فوق.</p>'; return; }
    box.innerHTML = rows.map(function (a) {
      var live = a.active && (!a.ends_at || new Date(a.ends_at) > new Date()) && (!a.starts_at || new Date(a.starts_at) <= new Date());
      return '<div class="nz-ann-item' + (a.active ? "" : " off") + '" data-id="' + esc(a.id) + '">' +
        '<p class="nz-ann-body">' + esc(a.body) + '</p>' +
        '<p class="nz-ann-meta">' +
        '<b>' + esc(gradeText(a.grade)) + '</b> · من ' + esc(nice(a.starts_at)) +
        ' · إلى ' + esc(a.ends_at ? nice(a.ends_at) : "مفتوح") +
        '<span class="nz-ann-tag ' + (a.active ? "on" : "off") + '">' + (a.active ? (live ? "ظاهر للطلاب" : "نشط بس خارج الفترة") : "موقوف") + '</span>' +
        '</p>' +
        '<div class="nz-ann-acts">' +
        '<button type="button" class="button button-small button-outline" data-act="edit">تعديل</button>' +
        '<button type="button" class="button button-small button-outline" data-act="toggle">' + (a.active ? "إيقاف" : "تشغيل") + '</button>' +
        '<button type="button" class="button button-small button-danger" data-act="del">مسح</button>' +
        '</div></div>';
    }).join("");
  }


  async function onListClick(e) {
    var btn = e.target.closest ? e.target.closest("button[data-act]") : null;
    if (!btn) return;
    var wrap = btn.closest(".nz-ann-item");
    var id = wrap && wrap.getAttribute("data-id");
    if (!id) return;
    var c = sb();
    var act = btn.getAttribute("data-act");

    if (act === "edit") {
      var r = await c.from(T).select("*").eq("id", id).maybeSingle();
      if (r.error || !r.data) { setMsg("تعذر فتح الإعلان: " + esc((r.error && r.error.message) || ""), true); return; }
      var a = r.data;
      editing = id;
      $("#nzAnnBody").value = a.body || "";
      $("#nzAnnGrade").value = a.grade || "all";
      $("#nzAnnStart").value = toInput(a.starts_at);
      $("#nzAnnEnd").value = toInput(a.ends_at);
      $("#nzAnnActive").checked = !!a.active;
      $("#nzAnnSave").textContent = "حفظ التعديل";
      $("#nzAnnCancel").classList.remove("hidden");
      setMsg("بتعدّل إعلان موجود. عدّل واحفظ.", false);
      $("#nzAnnBody").scrollIntoView({ behavior: "smooth", block: "center" });
      $("#nzAnnBody").focus();
      return;
    }

    if (act === "toggle") {
      var cur = await c.from(T).select("active").eq("id", id).maybeSingle();
      if (cur.error) { setMsg("تعذر التعديل: " + esc(cur.error.message || ""), true); return; }
      var u = await c.from(T).update({ active: !(cur.data && cur.data.active) }).eq("id", id);
      if (u.error) { setMsg("تعذر التعديل: " + esc(u.error.message || ""), true); return; }
      setMsg("تم تغيير حالة الإعلان.");
      load();
      return;
    }

    if (act === "del") {
      if (!confirm("متأكد إنك عايز تمسح الإعلان ده؟")) return;
      var d = await c.from(T).delete().eq("id", id);
      if (d.error) { setMsg("تعذر المسح: " + esc(d.error.message || ""), true); return; }
      if (editing === id) resetForm();
      setMsg("تم مسح الإعلان.");
      load();
    }
  }

  async function onSave(e) {
    e.preventDefault();
    var c = sb();
    var body = ($("#nzAnnBody").value || "").trim();
    if (!body) { setMsg("اكتب نص الإعلان الأول.", true); return; }
    var payload = {
      body: body,
      grade: ($("#nzAnnGrade").value === "all" ? null : $("#nzAnnGrade").value),
      starts_at: fromInput($("#nzAnnStart").value) || new Date().toISOString(),
      ends_at: fromInput($("#nzAnnEnd").value),
      active: $("#nzAnnActive").checked
    };
    if (payload.ends_at && new Date(payload.ends_at) <= new Date(payload.starts_at)) {
      setMsg("تاريخ النهاية لازم يكون بعد البداية.", true);
      return;
    }
    var btn = $("#nzAnnSave");
    btn.disabled = true;
    var r;
    if (editing) r = await c.from(T).update(payload).eq("id", editing);
    else r = await c.from(T).insert(payload);
    btn.disabled = false;
    if (r.error) { setMsg("تعذر الحفظ: " + esc(r.error.message || ""), true); return; }
    setMsg(editing ? "تم حفظ التعديل." : "تم إضافة الإعلان. هيظهر للطلاب في كل الصفحات.");
    resetForm();
    load();
  }

  function wire() {
    $("#nzAnnForm").addEventListener("submit", onSave);
    $("#nzAnnList").addEventListener("click", onListClick);
    $("#nzAnnCancel").addEventListener("click", function () { resetForm(); setMsg(""); });
    resetForm();
  }

  function build() {
    var adminBox = $("#adminBox");
    var tabs = $(".tabs", adminBox) || $(".tabs");
    if (!adminBox || !tabs) return false;
    if ($("#nzAnnTab")) return true;

    injectCss();

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tab";
    btn.dataset.tab = "nzAnnTab";
    btn.textContent = "الإعلانات";
    btn.addEventListener("click", function () {
      document.querySelectorAll(".tab").forEach(function (x) { x.classList.toggle("active", x === btn); });
      document.querySelectorAll(".tabpane").forEach(function (p) { p.classList.toggle("hidden", p.id !== "nzAnnTab"); });
      load();
    });
    tabs.appendChild(btn);

    var sec = document.createElement("section");
    sec.id = "nzAnnTab";
    sec.className = "tabpane hidden";
    sec.innerHTML = paneHtml();
    adminBox.appendChild(sec);

    wire();
    return true;
  }

  function boot() {
    if (build()) return;
    var tries = 0;
    var t = setInterval(function () { if (build() || ++tries > 40) clearInterval(t); }, 400);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.nzAdminAnnouncements = { reload: load };
})();
