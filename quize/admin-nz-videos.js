/* admin-nz-videos — رفع فيديو (لينك يوتيوب أو ملف من الجهاز) + ملخص من لوحة المشرف.
   ملف مستقل: بيضيف كارت جديد فوق فورم يوتيوب في تاب «الفيديوهات»، ومبيلمسش أي كود قديم.
   الفيديو: لازم لينك يوتيوب أو ملف مرفوع. الملخص اختياري ومستقل.

   المطلوب مرة واحدة في Supabase: شغّل quize/videos-upload.sql
   (بيعمل bucket اسمه videos + أعمدة video_path / summary_path / summary_text في جدول videos).

   محتاج supabase.js وhelpers.js (موجودين أصلاً في admin.html). */
(function () {
  if (window.__nzVidUploadReady) return;
  window.__nzVidUploadReady = true;

  var SUBJECTS = ["عربي", "رياضيات", "علوم", "دراسات", "إنجليزي", "دين", "كمبيوتر"];
  var BUCKET = "videos";
  var MAX_MB = 50;               // حد الملف الواحد في خطة سوبابيز المجانية
  var MAX_BYTES = MAX_MB * 1024 * 1024;

  function $(s, r) { return (r || document).querySelector(s); }
  function sb() { return window.supabaseClient || null; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }

  // supabase.js بيعرّفهم كـ const على مستوى السكريبت، فبنقراهم كمتغيرات عامة
  function apiBase() {
    try { return String(SUPABASE_URL).replace(/\/+$/, ""); } catch (e) { return ""; }
  }
  function apiKey() {
    try { return String(SUPABASE_ANON_KEY); } catch (e) { return ""; }
  }

  var CSS =
    "#nzVidUpForm .nz-vf-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin:14px 0}" +
    "#nzVidUpForm .nz-vf-box{border:1.5px dashed #b9ded7;border-radius:14px;padding:12px;background:#fff}" +
    "#nzVidUpForm .nz-vf-box h4{margin:0 0 8px;font-size:1rem}" +
    "#nzVidUpForm .nz-vf-box input[type=file]{font-size:.9rem;padding:8px}" +
    "#nzVidUpForm .nz-vf-box small{display:block;margin-top:6px;font-size:.8rem;color:#5f7a74}" +
    "#nzVidUpForm .nz-vf-prog{display:none;align-items:center;gap:10px;margin:12px 0}" +
    "#nzVidUpForm .nz-vf-prog.on{display:flex}" +
    "#nzVidUpForm .nz-vf-bar{flex:1;height:12px;border-radius:999px;background:#e1ebe8;overflow:hidden}" +
    "#nzVidUpForm .nz-vf-bar i{display:block;height:100%;width:0;border-radius:999px;background:linear-gradient(90deg,#0f766e,#14b8a6);transition:width .18s}" +
    "#nzVidUpForm .nz-vf-prog span{font-weight:700;font-size:.9rem;color:#0f766e;min-width:44px;text-align:left}" +
    "#nzVidUpForm .nz-vf-err{background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;border-radius:12px;padding:10px 14px;font-weight:700}" +
    "#nzVidUpForm .nz-vf-ok{background:#f0fdf4;border:1px solid #86efac;color:#14532d;border-radius:12px;padding:10px 14px;font-weight:700}";

  function injectCss() {
    if ($("#nz-vf-css")) return;
    var st = document.createElement("style");
    st.id = "nz-vf-css";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function formHtml() {
    return '' +
      '<form id="nzVidUpForm" class="card" style="background:#f0faf8">' +
        '<h3>⬆️ إضافة فيديو (لينك يوتيوب أو ملف) أو ملخص</h3>' +
        '<p class="muted" style="margin-top:0">الفيديو يا إما لينك يوتيوب يا إما ملف من جهازك — واحد منهم على الأقل. ' +
          'الملخص اختياري. حد الملف الواحد ' + MAX_MB + ' ميجا.</p>' +
        '<div class="field"><label for="nzVfTitle">عنوان الدرس</label>' +
          '<input id="nzVfTitle" maxlength="200" placeholder="مثال: مراجعة النحو — أولى إعدادي"></div>' +
        '<div class="field"><label for="nzVfGrade">الصف الدراسي</label><select id="nzVfGrade"></select></div>' +
        '<div class="field"><label for="nzVfSubject">المادة</label><select id="nzVfSubject" required></select></div>' +
        '<div class="field"><label for="nzVfDesc">وصف (اختياري)</label><input id="nzVfDesc" maxlength="300"></div>' +
        '<div class="nz-vf-grid">' +
          '<div class="nz-vf-box"><h4>🎬 فيديو</h4>' +
            '<label for="nzVfUrl" style="font-size:.9rem;font-weight:700">رابط يوتيوب (اختياري)</label>' +
            '<input id="nzVfUrl" type="text" dir="ltr" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://www.youtube.com/watch?v=..." style="margin-bottom:10px">' +
            '<small id="nzVfUrlInfo" style="margin-top:0">لو حطيت رابط يوتيوب مش محتاج ترفع ملف.</small>' +
            '<label for="nzVfFile" style="font-size:.9rem;font-weight:700">أو ارفع ملف فيديو</label>' +
            '<input id="nzVfFile" type="file" accept="video/*">' +
            '<small id="nzVfFileInfo">مفيش ملف مختار</small></div>' +
          '<div class="nz-vf-box"><h4>ملخص (اختياري)</h4>' +
            '<input id="nzVfSumFile" type="file" accept="application/pdf,image/*,.doc,.docx,.txt">' +
            '<small id="nzVfSumInfo">مفيش ملف مختار — أو اكتب الملخص تحت</small>' +
            '<textarea id="nzVfSumText" maxlength="8000" placeholder="اكتب الملخص هنا…" style="margin-top:8px;min-height:90px"></textarea></div>' +
        '</div>' +
        '<div id="nzVfProg" class="nz-vf-prog"><div class="nz-vf-bar"><i id="nzVfBar"></i></div><span id="nzVfPct">0%</span></div>' +
        '<div class="form-actions"><button id="nzVfSave" class="button" type="submit">رفع وحفظ</button></div>' +
        '<p id="nzVfMsg" class="notice" role="status"></p>' +
      '</form>';
  }


  // بيقبل watch?v= / youtu.be / shorts / embed / live، أو الـ id لوحده (11 حرف)
  function ytId(v) {
    var s = String(v == null ? "" : v).trim();
    if (!s) return "";
    var m = s.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})/i);
    if (m) return m[1];
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    return "";
  }

  function setMsg(text, kind) {
    var el = $("#nzVfMsg");
    if (!el) return;
    el.textContent = text || "";
    el.className = "notice" + (kind === "error" ? " nz-vf-err" : kind === "success" ? " nz-vf-ok" : "");
  }

  function setProgress(pct) {
    var box = $("#nzVfProg"), bar = $("#nzVfBar"), txt = $("#nzVfPct");
    if (!box) return;
    if (pct == null) { box.classList.remove("on"); bar.style.width = "0"; txt.textContent = "0%"; return; }
    box.classList.add("on");
    var p = Math.max(0, Math.min(100, Math.round(pct)));
    bar.style.width = p + "%";
    txt.textContent = p + "%";
  }

  function humanSize(b) {
    if (!b) return "0";
    if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(1) + " ميجا";
    return Math.round(b / 1024) + " كيلو";
  }

  function cleanName(name, fallbackExt) {
    var base = String(name || "").split(/[\\/]/).pop() || "file";
    var m = base.match(/\.([A-Za-z0-9]{1,8})$/);
    var ext = (m ? m[1] : (fallbackExt || "")).toLowerCase().replace(/[^a-z0-9]/g, "");
    var stem = base.replace(/\.[^.]+$/, "")
      .replace(/[^A-Za-z0-9-]+/g, "-")
      .replace(/-+/g, "-").replace(/^-|-$/g, "")
      .slice(0, 40);
    return (stem || "file") + (ext ? "." + ext : "");
  }

  function stamp() {
    var d = new Date();
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }

  async function token() {
    try {
      var r = await sb().auth.getSession();
      return (r && r.data && r.data.session && r.data.session.access_token) || "";
    } catch (e) { return ""; }
  }

  // رفع بـ XHR عشان نعرف نعرض نسبة التقدم (supabase-js مبيوريهاش)
  function uploadWithProgress(path, file, onLoaded) {
    return new Promise(function (resolve, reject) {
      var base = apiBase();
      if (!base) return reject(new Error("إعدادات سوبابيز مش مقروءة (supabase.js)."));
      token().then(function (tk) {
        if (!tk) return reject(new Error("مفيش جلسة دخول للمشرف. سجّل خروج وادخل تاني."));
        var xhr = new XMLHttpRequest();
        xhr.open("POST", base + "/storage/v1/object/" + BUCKET + "/" + path.split("/").map(encodeURIComponent).join("/"), true);
        xhr.setRequestHeader("Authorization", "Bearer " + tk);
        xhr.setRequestHeader("apikey", apiKey());
        xhr.setRequestHeader("x-upsert", "true");
        xhr.setRequestHeader("cache-control", "max-age=31536000");
        xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
        if (xhr.upload) {
          xhr.upload.onprogress = function (e) {
            if (e.lengthComputable) onLoaded(e.loaded);
          };
        }
        xhr.onload = function () {
          if (xhr.status >= 200 && xhr.status < 300) return resolve(true);
          var msg = "";
          try { msg = (JSON.parse(xhr.responseText) || {}).message || ""; } catch (e) { msg = xhr.responseText || ""; }
          var err = new Error(msg || ("كود " + xhr.status));
          err.status = xhr.status;
          reject(err);
        };
        xhr.onerror = function () { reject(new Error("الشبكة قطعت أثناء الرفع.")); };
        xhr.send(file);
      }).catch(reject);
    });
  }

  function explain(err) {
    var m = String((err && err.message) || err || "");
    var s = err && err.status;
    if (s === 413 || /too large|exceeded the maximum/i.test(m)) return "الملف أكبر من الحد المسموح (" + MAX_MB + " ميجا). اضغط الفيديو أو ارفعه على يوتيوب.";
    if (s === 403 || /row-level security|Unauthorized|new row violates/i.test(m)) return "الرفع مرفوض: تأكد إنك داخل بحساب مشرف وإن videos-upload.sql اتشغّل.";
    if (s === 404 || /Bucket not found/i.test(m)) return "الـ bucket اسمه videos مش موجود. شغّل quize/videos-upload.sql في سوبابيز مرة واحدة.";
    if (/column|schema cache|does not exist/i.test(m)) return "أعمدة الفيديو/الملخص لسه مش موجودة في الجدول. شغّل quize/videos-upload.sql مرة واحدة. (" + m + ")";
    return m || "حصل خطأ غير معروف.";
  }

  function publicUrl(path) {
    try {
      var r = sb().storage.from(BUCKET).getPublicUrl(path);
      return (r && r.data && r.data.publicUrl) || "";
    } catch (e) { return ""; }
  }

  async function submit(e) {
    if (e) e.preventDefault();
    var c = sb();
    if (!c) return setMsg("إعدادات سوبابيز مش متظبطة في supabase.js.", "error");

    var title = String($("#nzVfTitle").value || "").trim();
    var grade = String($("#nzVfGrade").value || "");
    var subject = String($("#nzVfSubject").value || "");
    var desc = String($("#nzVfDesc").value || "").trim();
    var vurl = String($("#nzVfUrl").value || "").trim();
    var vfile = ($("#nzVfFile").files || [])[0] || null;
    var sfile = ($("#nzVfSumFile").files || [])[0] || null;
    var stext = String($("#nzVfSumText").value || "").trim();

    if (!title) return setMsg("اكتب عنوان الدرس الأول.", "error");
    if (!grade) return setMsg("اختار الصف الدراسي.", "error");
    if (!subject) return setMsg("اختار مادة الفيديو.", "error");
    if (vurl && !ytId(vurl)) return setMsg("رابط يوتيوب غير صالح — الصق لينك زي https://www.youtube.com/watch?v=...", "error");
    if (!vurl && !vfile && !sfile && !stext) return setMsg("حط رابط يوتيوب، أو اختار ملف فيديو، أو أضف ملخص.", "error");
    if (vfile && vfile.size > MAX_BYTES) return setMsg("الفيديو " + humanSize(vfile.size) + " — أكبر من " + MAX_MB + " ميجا. اضغطه أو ارفعه على يوتيوب.", "error");
    if (sfile && sfile.size > MAX_BYTES) return setMsg("ملف الملخص " + humanSize(sfile.size) + " — أكبر من " + MAX_MB + " ميجا.", "error");

    var btn = $("#nzVfSave");
    btn.disabled = true;
    var oldLabel = btn.textContent;
    btn.textContent = (vfile || sfile) ? "بيرفع..." : "بيحفظ...";
    setMsg("");
    var total = (vfile ? vfile.size : 0) + (sfile ? sfile.size : 0);
    var done = 0;
    setProgress(total ? 0 : 100);

    var vpath = "", spath = "";
    try {
      if (vfile) {
        vpath = grade + "/" + stamp() + "-" + cleanName(vfile.name, "mp4");
        await uploadWithProgress(vpath, vfile, function (loaded) {
          setProgress(total ? (100 * (done + loaded)) / total : 100);
        });
        done += vfile.size;
      }
      if (sfile) {
        spath = grade + "/summary-" + stamp() + "-" + cleanName(sfile.name, "pdf");
        await uploadWithProgress(spath, sfile, function (loaded) {
          setProgress(total ? (100 * (done + loaded)) / total : 100);
        });
        done += sfile.size;
      }
    } catch (err) {
      setProgress(null);
      btn.disabled = false; btn.textContent = oldLabel;
      setMsg("الرفع وقف: " + explain(err), "error");
      return;
    }

    setProgress(100);
    btn.textContent = "بيحفظ البيانات...";
    var row = { title: title, grade: grade, description: desc, subject: subject };
    if (vurl) row.youtube_url = vurl;
    if (vpath) { row.video_path = vpath; row.size_bytes = vfile.size; }
    if (spath) row.summary_path = spath;
    if (stext) row.summary_text = stext;

    var ins = await c.from("videos").insert(row);
    var noSubjectCol = false;
    if (ins.error && /subject/i.test(ins.error.message || "")) {
      delete row.subject;
      noSubjectCol = true;
      ins = await c.from("videos").insert(row);
    }
    if (ins.error) {
      setProgress(null);
      btn.disabled = false; btn.textContent = oldLabel;
      // لو الحفظ فشل، نشيل الملفات اللي اترفعت عشان مايفضلوش محتلين مساحة
      try {
        if (vpath) await c.storage.from(BUCKET).remove([vpath]);
        if (spath) await c.storage.from(BUCKET).remove([spath]);
      } catch (e2) {}
      setMsg("الملفات اترفعت بس الحفظ فشل: " + explain(ins.error), "error");
      return;
    }

    setProgress(null);
    btn.disabled = false; btn.textContent = oldLabel;
    $("#nzVidUpForm").reset();
    $("#nzVfUrlInfo").textContent = "لو حطيت رابط يوتيوب مش محتاج ترفع ملف.";
    $("#nzVfUrlInfo").style.color = "";
    $("#nzVfFileInfo").textContent = "مفيش ملف مختار";
    $("#nzVfSumInfo").textContent = "مفيش ملف مختار — أو اكتب الملخص تحت";
    var bits = [];
    if (vurl) bits.push("فيديو يوتيوب");
    else if (vpath) bits.push("الفيديو");
    if (spath || stext) bits.push("الملخص");
    setMsg("تم الحفظ: " + bits.join(" + ") + " لـ " + (window.gradeLabel ? window.gradeLabel(grade) : grade) + "." +
      (noSubjectCol ? " بس من غير مادة: عمود subject لسه مش موجود في جدول videos — شغّل nz_admin_subject_questions.sql في سوبابيز، وبعدها احفظ الفيديو تاني عشان يظهر تحت المادة." : ""), noSubjectCol ? "error" : "success");
    if (typeof window.loadVideos === "function") { try { window.loadVideos(); } catch (e) {} }
    if (vpath) console.log("[nz-videos] public url:", publicUrl(vpath));
  }

  function wire() {
    var form = $("#nzVidUpForm");
    if (!form) return;
    $("#nzVfGrade").innerHTML = '<option value="">اختار الصف</option>' + (window.gradeOptions ? window.gradeOptions(true) : "");
    $("#nzVfSubject").innerHTML = '<option value="">اختار المادة</option>' + SUBJECTS.map(function (x) { return '<option value="' + esc(x) + '">' + esc(x) + "</option>"; }).join("");
    form.addEventListener("submit", submit);
    $("#nzVfUrl").addEventListener("input", function () {
      var s = this.value.trim();
      var info = $("#nzVfUrlInfo");
      if (!s) { info.textContent = "لو حطيت رابط يوتيوب مش محتاج ترفع ملف."; info.style.color = ""; return; }
      if (ytId(s)) { info.textContent = "رابط يوتيوب مقروء ✓ — مش محتاج ترفع ملف."; info.style.color = "#0f766e"; }
      else { info.textContent = "الرابط ده مش رابط يوتيوب صالح."; info.style.color = "#b91c1c"; }
    });
    $("#nzVfFile").addEventListener("change", function () {
      var f = (this.files || [])[0];
      var info = $("#nzVfFileInfo");
      info.textContent = f ? (f.name + " — " + humanSize(f.size)) : "مفيش ملف مختار";
      info.style.color = f && f.size > MAX_BYTES ? "#b91c1c" : "";
    });
    $("#nzVfSumFile").addEventListener("change", function () {
      var f = (this.files || [])[0];
      $("#nzVfSumInfo").textContent = f ? (f.name + " — " + humanSize(f.size)) : "مفيش ملف مختار — أو اكتب الملخص تحت";
    });
  }

  function build() {
    var pane = $("#videosTab");
    if (!pane) return false;
    if ($("#nzVidUpForm")) return true;
    injectCss();
    var anchor = $("#videoForm");
    var wrap = document.createElement("div");
    wrap.innerHTML = formHtml();
    var node = wrap.firstElementChild;
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(node, anchor);
    else pane.insertBefore(node, pane.firstChild);
    wire();
    return true;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", build);
  } else {
    build();
  }
  // admin.html بيبني التابات من الأول، لكن لو حصل تأخير نحاول تاني
  var tries = 0;
  var timer = setInterval(function () {
    if (build() || ++tries > 20) clearInterval(timer);
  }, 250);
})();
