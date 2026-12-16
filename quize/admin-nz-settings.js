/* admin-nz-settings — تاب «بيانات الموقع» في لوحة المشرف.
   ملف مستقل: بيضيف تاب جديد ولوحة جديدة، ومبيلمسش أي تاب أو كود قديم.
   البيانات بتتحفظ في جدول nz_site_settings، وصفحة about.html بتقراها.
   محتاج supabase.js (الموجود أصلاً في admin.html) و nz-site-settings.sql متشغّل مرة واحدة. */
(function () {
  if (window.__nzAdminSettingsReady) return;
  window.__nzAdminSettingsReady = true;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var ROW_ID = 1;
  var BUCKET = "nz-site";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }

  var CSS =
    "#nzSiteTab .nz-set-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}" +
    "#nzSiteTab .nz-set-field{margin:0}" +
    "#nzSiteTab .nz-set-field label{display:block;font-weight:700;margin-bottom:4px;font-size:.92rem}" +
    "#nzSiteTab .nz-set-field input{width:100%;padding:10px 12px;border:1.5px solid #e1ebe8;border-radius:10px;font:inherit;background:#fff}" +
    "#nzSiteTab .nz-set-field input:focus{outline:none;border-color:#14b8a6;box-shadow:0 0 0 3px rgba(20,184,166,.2)}" +
    "#nzSiteTab .nz-set-field small{display:block;color:#5f7a74;font-size:.8rem;margin-top:3px}" +
    "#nzSiteTab .nz-set-photo{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin:14px 0;padding:14px;border:1px dashed #d7e7e3;border-radius:14px;background:#fafdfc}" +
    "#nzSiteTab .nz-set-photo img,#nzSiteTab .nz-set-photo .nz-set-noimg{width:78px;height:78px;border-radius:50%;object-fit:cover;background:#eef2f1;display:flex;align-items:center;justify-content:center;font-size:1.6rem;color:#0f766e;flex:none;border:2px solid #fff;box-shadow:0 4px 12px rgba(18,60,53,.14)}" +
    "#nzSiteTab .nz-set-photo .nz-set-pbox{flex:1;min-width:200px}" +
    "#nzSiteTab .nz-set-photo input[type=file]{font-size:.9rem}" +
    "#nzSiteTab .nz-set-note{padding:10px 14px;border-radius:12px;font-size:.9rem;font-weight:700;margin:10px 0}" +
    "#nzSiteTab .nz-set-note.ok{background:#f0fdf4;border:1px solid #86efac;color:#14532d}" +
    "#nzSiteTab .nz-set-note.bad{background:#fef2f2;border:1px solid #fecaca;color:#b91c1c}" +
    "#nzSiteTab .nz-set-note:empty{display:none}" +
    "#nzSiteTab .nz-set-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:14px}";

  function injectCss() {
    if (document.getElementById("nz-set-css")) return;
    var st = document.createElement("style");
    st.id = "nz-set-css";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function paneHtml() {
    return '' +
      '<h3>بيانات صفحة «عن الموقع»</h3>' +
      '<p class="muted" style="margin-top:0">اللي بتكتبه هنا هو اللي بيظهر في صفحة <a href="about.html" target="_blank" rel="noopener">عن الموقع</a>. أي خانة تسيبها فاضية بتختفي لوحدها.</p>' +
      '<p id="nzSetMsg" class="nz-set-note" role="status"></p>' +
      '<form id="nzSetForm" class="card">' +
        '<div class="nz-set-grid">' +
          '<div class="nz-set-field"><label for="nzName">الاسم بالعربي</label><input id="nzName" type="text" maxlength="80" placeholder="محمود احمد"></div>' +
          '<div class="nz-set-field"><label for="nzNameLatin">الاسم بالإنجليزي</label><input id="nzNameLatin" type="text" maxlength="80" dir="ltr" placeholder="Mahmoud Ahmed"></div>' +
          '<div class="nz-set-field"><label for="nzRole">الوصف تحت الاسم</label><input id="nzRole" type="text" maxlength="120" placeholder="مطوّر ومصمّم الموقع · مهندس"></div>' +
          '<div class="nz-set-field"><label for="nzEmail">البريد الإلكتروني (اختياري)</label><input id="nzEmail" type="email" dir="ltr" maxlength="120" placeholder="you@example.com"></div>' +
          '<div class="nz-set-field"><label for="nzGithub">رابط GitHub</label><input id="nzGithub" type="url" dir="ltr" maxlength="200" placeholder="https://github.com/username"><small>سيبه فاضي لو مش عايزه يظهر</small></div>' +
          '<div class="nz-set-field"><label for="nzLinkedin">رابط LinkedIn</label><input id="nzLinkedin" type="url" dir="ltr" maxlength="200" placeholder="https://www.linkedin.com/in/username"><small>سيبه فاضي لو مش عايزه يظهر</small></div>' +
        '</div>' +
        '<div class="nz-set-photo">' +
          '<div id="nzSetAvatar"></div>' +
          '<div class="nz-set-pbox">' +
            '<label for="nzPhotoFile" style="display:block;font-weight:700;margin-bottom:4px">صورتك</label>' +
            '<input id="nzPhotoFile" type="file" accept="image/*">' +
            '<small style="display:block;color:#5f7a74;font-size:.8rem;margin-top:3px">أو الصق رابط صورة جاهز هنا:</small>' +
            '<input id="nzPhotoUrl" type="url" dir="ltr" maxlength="400" placeholder="https://..." style="margin-top:4px">' +
          '</div>' +
        '</div>' +
        '<div class="nz-set-actions">' +
          '<button type="submit" class="button" id="nzSetSave">حفظ البيانات</button>' +
          '<button type="button" class="button button-outline" id="nzSetReload">إلغاء التعديلات</button>' +
        '</div>' +
      '</form>';
  }

  function setMsg(text, kind) {
    var el = $("#nzSetMsg");
    if (!el) return;
    el.textContent = text || "";
    el.className = "nz-set-note" + (kind ? " " + kind : "");
  }

  function paintAvatar(url) {
    var box = $("#nzSetAvatar");
    if (!box) return;
    box.innerHTML = "";
    if (url) {
      var img = document.createElement("img");
      img.src = url;
      img.alt = "";
      img.onerror = function () { box.innerHTML = '<div class="nz-set-noimg">؟</div>'; };
      box.appendChild(img);
    } else {
      box.innerHTML = '<div class="nz-set-noimg">📷</div>';
    }
  }

  function sb() { return window.supabaseClient || null; }

  async function load() {
    var c = sb();
    if (!c) { setMsg("راجع إعدادات Supabase في ملف supabase.js.", "bad"); return; }
    setMsg("جاري التحميل...");
    try {
      var r = await c.from("nz_site_settings").select("*").eq("id", ROW_ID).maybeSingle();
      if (r.error) {
        setMsg("الجدول لسه مش موجود. شغّل كود nz-site-settings.sql في Supabase مرة واحدة.", "bad");
        return;
      }
      var d = r.data || {};
      $("#nzName").value = d.name || "";
      $("#nzNameLatin").value = d.name_latin || "";
      $("#nzRole").value = d.role || "";
      $("#nzEmail").value = d.email || "";
      $("#nzGithub").value = d.github || "";
      $("#nzLinkedin").value = d.linkedin || "";
      $("#nzPhotoUrl").value = d.photo_url || "";
      paintAvatar(d.photo_url || "");
      setMsg(d.updated_at ? "آخر تحديث: " + new Date(d.updated_at).toLocaleString("ar-EG") : "");
    } catch (e) {
      setMsg("تعذر تحميل البيانات: " + (e.message || ""), "bad");
    }
  }

  async function uploadPhoto(file) {
    var c = sb();
    if (!c || !file) return null;
    var ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    var path = "maker/photo-" + Date.now() + "." + ext;
    var up = await c.storage.from(BUCKET).upload(path, file, { upsert: true, cacheControl: "3600" });
    if (up.error) throw up.error;
    var pub = c.storage.from(BUCKET).getPublicUrl(path);
    return pub && pub.data ? pub.data.publicUrl : null;
  }

  async function save(e) {
    if (e) e.preventDefault();
    var c = sb();
    if (!c) return;
    var btn = $("#nzSetSave");
    var fileEl = $("#nzPhotoFile");
    var photo = String($("#nzPhotoUrl").value || "").trim();

    btn.disabled = true;
    var oldLabel = btn.textContent;
    btn.textContent = "بيحفظ...";
    try {
      if (fileEl && fileEl.files && fileEl.files[0]) {
        btn.textContent = "بيرفع الصورة...";
        try {
          var url = await uploadPhoto(fileEl.files[0]);
          if (url) photo = url;
        } catch (err) {
          setMsg("الرفع مش شغال (" + (err.message || err) + "). الصق رابط الصورة في الخانة بدل الرفع، أو شغّل جزء الـ storage من كود SQL.", "bad");
          btn.disabled = false;
          btn.textContent = oldLabel;
          return;
        }
      }
      var payload = {
        id: ROW_ID,
        name: String($("#nzName").value || "").trim() || null,
        name_latin: String($("#nzNameLatin").value || "").trim() || null,
        role: String($("#nzRole").value || "").trim() || null,
        photo_url: photo || null,
        github: String($("#nzGithub").value || "").trim() || null,
        linkedin: String($("#nzLinkedin").value || "").trim() || null,
        email: String($("#nzEmail").value || "").trim() || null,
        updated_at: new Date().toISOString()
      };
      var r = await c.from("nz_site_settings").upsert(payload, { onConflict: "id" });
      if (r.error) throw r.error;
      $("#nzPhotoUrl").value = photo || "";
      if (fileEl) fileEl.value = "";
      paintAvatar(photo);
      setMsg("تم الحفظ. افتح صفحة «عن الموقع» عشان تشوف الشكل.", "ok");
    } catch (err) {
      setMsg("تعذر الحفظ: " + (err.message || err) + " (تأكد إنك داخل بحساب مشرف وإن الجدول متشغّل).", "bad");
    } finally {
      btn.disabled = false;
      btn.textContent = oldLabel;
    }
  }

  function wire() {
    var form = $("#nzSetForm");
    if (form) form.addEventListener("submit", save);
    var reload = $("#nzSetReload");
    if (reload) reload.addEventListener("click", function () { setMsg(""); load(); });
    var urlEl = $("#nzPhotoUrl");
    if (urlEl) urlEl.addEventListener("change", function () { paintAvatar(urlEl.value.trim()); });
    var fileEl = $("#nzPhotoFile");
    if (fileEl) fileEl.addEventListener("change", function () {
      var f = fileEl.files && fileEl.files[0];
      if (!f) return;
      try { paintAvatar(URL.createObjectURL(f)); } catch (e) {}
    });
  }

  function build() {
    var adminBox = $("#adminBox");
    var tabs = $(".tabs", adminBox) || $(".tabs");
    if (!adminBox || !tabs) return false;
    if ($("#nzSiteTab")) return true;

    injectCss();

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tab";
    btn.dataset.tab = "nzSiteTab";
    btn.textContent = "بيانات الموقع";
    btn.addEventListener("click", function () {
      document.querySelectorAll(".tab").forEach(function (x) { x.classList.toggle("active", x === btn); });
      document.querySelectorAll(".tabpane").forEach(function (p) { p.classList.toggle("hidden", p.id !== "nzSiteTab"); });
      load();
    });
    tabs.appendChild(btn);

    var sec = document.createElement("section");
    sec.id = "nzSiteTab";
    sec.className = "tabpane hidden";
    sec.innerHTML = paneHtml();
    adminBox.appendChild(sec);

    wire();
    return true;
  }

  function boot() {
    if (build()) return;
    var tries = 0;
    var t = setInterval(function () {
      if (build() || ++tries > 40) clearInterval(t);
    }, 400);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.nzAdminSettings = { reload: load };
})();
