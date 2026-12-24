/* Duhha — floating robot button + small chat panel. One file, no libraries. */
(function () {
  if (window.__duhhaReady) return;
  window.__duhhaReady = true;

  var API = "/api/duhha";
  // Duhha photo. Same picture is the logo on his Duhha site, so try that first,
  // then the same file next to index.html, then duhha.*, then the drawn robot.
  // صورة المساعد: أيقونة نزاكر (كتاب ونجمة) — ملف واحد جوّه الموقع.
  var FACES = [
    "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA1MTIgNTEyIiB3aWR0aD0iNTEyIiBoZWlnaHQ9IjUxMiI+CiAgPGRlZnM+CiAgICA8bGluZWFyR3JhZGllbnQgaWQ9ImJnMiIgeDE9IjAiIHkxPSIwIiB4Mj0iMSIgeTI9IjEiPgogICAgICA8c3RvcCBvZmZzZXQ9IjAiIHN0b3AtY29sb3I9IiMwYTNhMzQiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMxNGI4YTYiLz4KICAgIDwvbGluZWFyR3JhZGllbnQ+CiAgPC9kZWZzPgogIDxjaXJjbGUgY3g9IjI1NiIgY3k9IjI1NiIgcj0iMjU2IiBmaWxsPSJ1cmwoI2JnMikiLz4KICA8IS0tINmD2KrYp9ioINmF2YHYqtmI2K0g2YXYqNiz2ZHYtyAtLT4KICA8cGF0aCBkPSJNMjU2IDE5MCBDMjI2IDE2MCAxNzYgMTUwIDEzMiAxNTYgTDEzMiAzNTAgQzE3NiAzNDQgMjI2IDM1NCAyNTYgMzg0IFoiIGZpbGw9IiNmZmZmZmYiIG9wYWNpdHk9IjAuOTYiLz4KICA8cGF0aCBkPSJNMjU2IDE5MCBDMjg2IDE2MCAzMzYgMTUwIDM4MCAxNTYgTDM4MCAzNTAgQzMzNiAzNDQgMjg2IDM1NCAyNTYgMzg0IFoiIGZpbGw9IiNmZmZmZmYiIG9wYWNpdHk9IjAuODIiLz4KICA8cGF0aCBkPSJNMjU2IDE5MCBMMjU2IDM4NCIgc3Ryb2tlPSIjMGY3NjZlIiBzdHJva2Utd2lkdGg9IjEwIiBzdHJva2UtbGluZWNhcD0icm91bmQiLz4KICA8cGF0aCBkPSJNMTY0IDIxNCBDMTk2IDIxMCAyMjQgMjE2IDI0NCAyMzIiIHN0cm9rZT0iIzBmNzY2ZSIgc3Ryb2tlLW9wYWNpdHk9IjAuNTUiIHN0cm9rZS13aWR0aD0iOSIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBmaWxsPSJub25lIi8+CiAgPHBhdGggZD0iTTE2NCAyNTQgQzE5NiAyNTAgMjI0IDI1NiAyNDQgMjcyIiBzdHJva2U9IiMwZjc2NmUiIHN0cm9rZS1vcGFjaXR5PSIwLjU1IiBzdHJva2Utd2lkdGg9IjkiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgZmlsbD0ibm9uZSIvPgogIDxwYXRoIGQ9Ik0zNDggMjE0IEMzMTYgMjEwIDI4OCAyMTYgMjY4IDIzMiIgc3Ryb2tlPSIjMGY3NjZlIiBzdHJva2Utb3BhY2l0eT0iMC4zNSIgc3Ryb2tlLXdpZHRoPSI5IiBzdHJva2UtbGluZWNhcD0icm91bmQiIGZpbGw9Im5vbmUiLz4KICA8IS0tINi02LHYp9ix2KkgLS0+CiAgPHBhdGggZD0iTTM3MiAxNTAgbDEwIDI0IDI2IDQgLTE5IDE4IDUgMjYgLTIyIC0xMiAtMjIgMTIgNSAtMjYgLTE5IC0xOCAyNiAtNCB6IiBmaWxsPSIjZmJiZjI0Ii8+Cjwvc3ZnPgo=",
    "/quize/bot-avatar.svg",
  ];

  var ROBOT =
    '<svg viewBox="0 0 64 64" aria-hidden="true">' +
    '<rect x="10" y="12" width="44" height="42" rx="14" fill="none" stroke="#fff" stroke-width="4"/>' +
    '<rect x="3" y="26" width="5" height="14" rx="2.5" fill="#fff"/>' +
    '<rect x="56" y="26" width="5" height="14" rx="2.5" fill="#fff"/>' +
    '<circle cx="24" cy="30" r="4.5" fill="#fff"/>' +
    '<circle cx="40" cy="30" r="4.5" fill="#fff"/>' +
    '<rect x="24" y="42" width="16" height="4" rx="2" fill="#fff" opacity=".8"/>' +
    "</svg>";

  var css = `
#dh-wrap{position:fixed;left:8px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:99990;display:flex;flex-direction:column;align-items:center;gap:6px;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;will-change:left,top}
#dh-btn{width:58px;height:58px;padding:0;border:0;border-radius:50%;overflow:hidden;cursor:pointer;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#0a3a34,#14b8a6);box-shadow:0 10px 26px rgba(99,102,241,.45);transition:transform .15s ease,box-shadow .15s ease;-webkit-tap-highlight-color:transparent;touch-action:none}
#dh-btn:hover{transform:translateY(-2px)}
#dh-btn:active{transform:scale(.96)}
#dh-btn svg{width:32px;height:32px;display:block}
.dh-face{width:100%;height:100%;object-fit:cover;object-position:50% 50%;border-radius:50%;display:block}
#dh-label{font-family:"Cairo","Segoe UI",Tahoma,Arial,sans-serif;font-size:11px;font-weight:700;line-height:1;padding:5px 9px;border-radius:999px;background:#123c35;color:#fff;box-shadow:0 4px 12px rgba(18,60,53,.28);white-space:nowrap;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:none}
#dh-btn[aria-expanded="true"]{box-shadow:0 0 0 3px rgba(139,92,246,.3),0 10px 26px rgba(99,102,241,.45)}
#dh-panel{position:fixed;left:12px;bottom:calc(108px + env(safe-area-inset-bottom));width:min(370px,calc(100vw - 24px));max-height:min(72vh,560px);z-index:99991;display:none;flex-direction:column;background:#fff;border:1px solid #e1ebe8;border-radius:18px;box-shadow:0 18px 50px rgba(18,60,53,.28);overflow:hidden;direction:rtl;text-align:right;font-family:"Cairo","Segoe UI",Tahoma,Arial,sans-serif}
#dh-panel.dh-open{display:flex}
.dh-head{display:flex;align-items:center;gap:10px;padding:10px 12px;background:linear-gradient(135deg,#123c35,#0f766e);color:#fff;flex-wrap:nowrap}
.dh-av{width:34px;height:34px;border-radius:50%;overflow:hidden;background:linear-gradient(135deg,#0a3a34,#14b8a6);display:flex;align-items:center;justify-content:center;flex:none}
.dh-av svg{width:22px;height:22px;display:block}
.dh-t{flex:1 1 auto;min-width:0;overflow:hidden}
.dh-t b{font-size:.98rem;font-weight:800;display:block;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dh-t small{font-size:.72rem;opacity:.85;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dh-x{margin-inline-start:auto;background:rgba(255,255,255,.16);border:0;color:#fff;width:30px;height:30px;border-radius:9px;font-size:20px;line-height:1;cursor:pointer;flex:none;font-family:inherit}
.dh-body{flex:1;overflow-y:auto;padding:12px;background:#f7fbfa;display:flex;flex-direction:column;gap:8px;min-height:130px;-webkit-overflow-scrolling:touch}
.dh-msg{max-width:86%;padding:8px 12px;border-radius:14px;font-size:.9rem;line-height:1.7;white-space:pre-wrap;overflow-wrap:break-word}
.dh-me{align-self:flex-end;background:#0f766e;color:#fff;border-bottom-left-radius:5px}
.dh-bot{align-self:flex-start;background:#fff;color:#14302b;border:1px solid #e1ebe8;border-bottom-right-radius:5px}
.dh-bot.dh-err{background:#fef2f2;border-color:#fecaca;color:#b91c1c}
.dh-typing{display:inline-flex;gap:4px;align-items:center;padding:2px 0}
.dh-typing i{width:6px;height:6px;border-radius:50%;background:#0f766e;opacity:.35;animation:dhDot 1s infinite}
.dh-typing i:nth-child(2){animation-delay:.15s}
.dh-typing i:nth-child(3){animation-delay:.3s}
@keyframes dhDot{0%,60%,100%{opacity:.25;transform:translateY(0)}30%{opacity:.9;transform:translateY(-2px)}}
.dh-chips{display:flex;gap:6px;flex-wrap:wrap;padding:0 12px 8px;background:#f7fbfa}
.dh-chip{background:#fff;border:1px solid #d7e7e3;color:#0f766e;border-radius:999px;padding:4px 10px;font-family:inherit;font-size:.78rem;cursor:pointer}
.dh-chip:active{background:#e6f4f1}
.dh-foot{display:flex;gap:8px;padding:10px;border-top:1px solid #e1ebe8;background:#fff;margin:0}
.dh-in{flex:1;min-width:0;border:1.5px solid #e1ebe8;border-radius:12px;padding:8px 10px;font-family:inherit;font-size:.9rem;background:#fff;color:#14302b}
.dh-in:focus{outline:none;border-color:#14b8a6;box-shadow:0 0 0 3px rgba(20,184,166,.15)}
.dh-send{border:0;border-radius:12px;padding:0 14px;background:#0f766e;color:#fff;font-family:inherit;font-weight:700;font-size:.9rem;cursor:pointer}
.dh-send:disabled{opacity:.5;cursor:wait}
.dh-gate{display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;padding:22px 14px}
.dh-gate[hidden]{display:none}
.dh-gate svg{width:36px;height:36px;color:#0f766e}
.dh-gate b{font-size:.95rem;color:#14302b}
.dh-gate p{margin:0;font-size:.82rem;color:#5b7570;line-height:1.7;max-width:250px}
.dh-gate a{display:inline-block;margin-top:6px;background:#0f766e;color:#fff;text-decoration:none;padding:10px 20px;border-radius:999px;font-weight:700;font-size:.86rem}
.dh-gate a:hover{background:#0b5d57}
.dh-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 12px;background:#eef7f5;border-bottom:1px solid #dbeae7;font-family:"Cairo","Segoe UI",Tahoma,Arial,sans-serif;font-size:.72rem;font-weight:700;color:#0f766e}
.dh-count{direction:ltr;unicode-bidi:isolate;font-weight:800;background:#0f766e;color:#fff;padding:3px 10px;border-radius:999px;font-size:.72rem;letter-spacing:.4px}
.dh-bar.dh-full .dh-count{background:#fbbf24;color:#14302b}
@media (max-width:400px){.dh-t small{display:none}}
@media (max-width:420px){#dh-panel{left:8px;width:calc(100vw - 16px);max-height:70vh;max-height:70dvh}}
@media (max-width:299px){#dh-label{display:none}#dh-panel{bottom:calc(88px + env(safe-area-inset-bottom))}}
`;

  var style = document.createElement("style");
  style.id = "dh-style";
  style.appendChild(document.createTextNode(css));
  document.head.appendChild(style);

  var btn = document.createElement("button");
  btn.id = "dh-btn";
  btn.type = "button";
  btn.setAttribute("aria-label", "افتح شات دحيح");
  btn.setAttribute("aria-expanded", "false");
  var faceSlots = [];
  var faceSrc;

  function paintFaces() {
    for (var i = 0; i < faceSlots.length; i++) {
      var el = faceSlots[i];
      el.innerHTML = "";
      if (faceSrc) {
        var img = document.createElement("img");
        img.className = "dh-face";
        img.alt = "";
        img.decoding = "async";
        img.src = faceSrc;
        el.appendChild(img);
      } else {
        el.innerHTML = ROBOT;
      }
    }
  }

  function findFace() {
    var list = FACES.slice();
    (function next() {
      if (!list.length) {
        faceSrc = null;
        paintFaces();
        return;
      }
      var url = list.shift();
      var probe = new Image();
      probe.onload = function () {
        faceSrc = url;
        paintFaces();
      };
      probe.onerror = next;
      probe.src = url;
    })();
  }

  faceSlots.push(btn);
  btn.innerHTML = ROBOT;

  var panel = document.createElement("div");
  panel.id = "dh-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "دحيح مساعد المذاكرة");
  panel.innerHTML =
    '<div class="dh-head">' +
    '<span class="dh-av"></span>' +
    '<span class="dh-t"><b>دحيح</b><small>اسألني في أي حاجة في المنهج</small></span>' +
    '<button type="button" class="dh-x" aria-label="اقفل الشات">&times;</button>' +
    "</div>" +
    '<div class="dh-bar" id="dh-bar"><span>أسئلتك النهاردة</span><b class="dh-count" id="dh-count" dir="ltr">0 / 12</b></div>' +
    '<div class="dh-body" id="dh-body"></div>' +
    '<div class="dh-gate" id="dh-gate" hidden>' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10.5" width="16" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor" stroke="none"/></svg>' +
    '<b>لازم تسجل دخولك الأول</b>' +
    '<p>المساعد متاح للطلاب المسجّلين بس. سجّل دخولك وارجع اسأل براحتك.</p>' +
    '<a href="login.html">تسجيل الدخول</a>' +
    "</div>" +
    '<div class="dh-chips" id="dh-chips"></div>' +
    '<form class="dh-foot" id="dh-form">' +
    '<input class="dh-in" id="dh-in" type="text" placeholder="اكتب سؤالك هنا..." autocomplete="off" enterkeyhint="send" aria-label="سؤالك">' +
    '<button class="dh-send" id="dh-send" type="submit">إرسال</button>' +
    "</form>";

  var wrap = document.createElement("div");
  wrap.id = "dh-wrap";

  var label = document.createElement("span");
  label.id = "dh-label";
  label.textContent = "اسأل دحيح عن منهجك";
  // الدوسة على الاسم أو على أي حتة في الزر تفتح الشات (المعالج تحت على wrap)

  wrap.appendChild(btn);
  wrap.appendChild(label);
  document.body.appendChild(wrap);

  // ---------- مكان الزر: يسحبه في أي حتة، ويفضل مكانه بعد كده ----------
  var POS_KEY = "duhha.pos";
  var MARGIN = 8;
  var pos = { x: 0, y: 1 }; // افتراضي: تحت على الشمال
  var suppressClick = false;

  function loadPos() {
    try {
      var raw = localStorage.getItem(POS_KEY);
      if (!raw) return null;
      var p = JSON.parse(raw);
      if (p && typeof p.x === "number" && typeof p.y === "number") return p;
    } catch (e) {}
    return null;
  }

  function savePos() {
    try {
      localStorage.setItem(POS_KEY, JSON.stringify(pos));
    } catch (e) {}
  }

  function bounds() {
    var w = wrap.offsetWidth || 58;
    var h = wrap.offsetHeight || 84;
    return {
      minX: MARGIN,
      minY: MARGIN,
      maxX: Math.max(MARGIN, window.innerWidth - w - MARGIN),
      maxY: Math.max(MARGIN, window.innerHeight - h - MARGIN),
    };
  }

  function paintPos() {
    var b = bounds();
    var x = b.minX + pos.x * (b.maxX - b.minX);
    var y = b.minY + pos.y * (b.maxY - b.minY);
    x = Math.min(Math.max(x, b.minX), b.maxX);
    y = Math.min(Math.max(y, b.minY), b.maxY);
    wrap.style.left = x + "px";
    wrap.style.top = y + "px";
    wrap.style.right = "auto";
    wrap.style.bottom = "auto";
  }

  function storePixels(x, y) {
    var b = bounds();
    var nx = (x - b.minX) / Math.max(1, b.maxX - b.minX);
    var ny = (y - b.minY) / Math.max(1, b.maxY - b.minY);
    pos = { x: Math.min(1, Math.max(0, nx)), y: Math.min(1, Math.max(0, ny)) };
    paintPos();
  }

  function placePanel() {
    if (!panel.classList.contains("dh-open")) return;
    var r = wrap.getBoundingClientRect();
    var pw = panel.offsetWidth;
    var ph = panel.offsetHeight;
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var left = r.left + r.width / 2 - pw / 2;
    if (left + pw > vw - MARGIN) left = vw - pw - MARGIN;
    if (left < MARGIN) left = MARGIN;
    var top = r.top - ph - 10;
    if (top < MARGIN) top = r.bottom + 10;
    if (top + ph > vh - MARGIN) top = Math.max(MARGIN, vh - ph - MARGIN);
    panel.style.left = left + "px";
    panel.style.top = top + "px";
    panel.style.right = "auto";
    panel.style.bottom = "auto";
  }

  var savedPos = loadPos();
  if (savedPos) pos = savedPos;
  paintPos();

  // سحب بإصبع أو بماوس. حركة صغيرة = دوسة عادية تفتح الشات.
  var drag = null;
  var holdTimer = null;

  function cancelHold() {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  }

  function resetPos() {
    pos = { x: 0, y: 1 };
    savePos();
    paintPos();
    placePanel();
    label.textContent = "رجعت لمكانها";
    setTimeout(function () {
      label.textContent = "اسأل دحيح عن منهجك";
    }, 1400);
  }

  wrap.addEventListener("pointerdown", function (e) {
    if (e.button != null && e.button !== 0) return;
    var r = wrap.getBoundingClientRect();
    drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, moved: false };
    try {
      wrap.setPointerCapture(e.pointerId);
    } catch (err) {}
    suppressClick = false;
    cancelHold();
    if (e.pointerType !== "mouse") {
      holdTimer = setTimeout(function () {
        holdTimer = null;
        if (drag && !drag.moved) {
          drag = null;
          suppressClick = true;
          resetPos();
          setTimeout(function () {
            suppressClick = false;
          }, 300);
        }
      }, 700);
    }
  });

  wrap.addEventListener(
    "pointermove",
    function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.sx;
      var dy = e.clientY - drag.sy;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
      if (!drag.moved) {
        drag.moved = true;
        cancelHold();
      }
      if (e.cancelable) e.preventDefault();
      var b = bounds();
      var x = Math.min(Math.max(drag.ox + dx, b.minX), b.maxX);
      var y = Math.min(Math.max(drag.oy + dy, b.minY), b.maxY);
      wrap.style.left = x + "px";
      wrap.style.top = y + "px";
      wrap.style.right = "auto";
      wrap.style.bottom = "auto";
    },
    { passive: false }
  );

  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    var moved = drag.moved;
    drag = null;
    cancelHold();
    if (moved) {
      suppressClick = true;
      var r = wrap.getBoundingClientRect();
      storePixels(r.left, r.top);
      savePos();
      placePanel();
      setTimeout(function () {
        suppressClick = false;
      }, 250);
    }
  }

  wrap.addEventListener("pointerup", endDrag);
  wrap.addEventListener("pointercancel", endDrag);
  wrap.addEventListener("contextmenu", function (e) {
    e.preventDefault();
  });

  window.addEventListener("resize", function () {
    paintPos();
    placePanel();
  });
  window.addEventListener("orientationchange", function () {
    setTimeout(function () {
      paintPos();
      placePanel();
    }, 250);
  });
  window.addEventListener("load", function () {
    paintPos();
  });

  document.body.appendChild(panel);
  faceSlots.push(panel.querySelector(".dh-av"));
  findFace();

  var bodyEl = panel.querySelector("#dh-body");
  var chipsEl = panel.querySelector("#dh-chips");
  var formEl = panel.querySelector("#dh-form");
  var inputEl = panel.querySelector("#dh-in");
  var sendEl = panel.querySelector("#dh-send");
  var gateEl = panel.querySelector("#dh-gate");
  var formEl0 = panel.querySelector("#dh-form");
  var authed = null; // null = لسه مش عارفين، true = داخل، false = مش داخل
  var countEl = panel.querySelector("#dh-count");
  var DAY_LIMIT = 12;   // عدد أسئلة الطالب في اليوم
  var usedToday = null;

  function paintCount(used, lim) {
    lim = lim || DAY_LIMIT;
    used = Math.max(0, Math.min(used || 0, lim));
    usedToday = used;
    if (!countEl) return;
    countEl.textContent = used + " / " + lim;
    if (countEl.parentNode) countEl.parentNode.classList.toggle("dh-full", used >= lim);
  }

  // بيقرا العدد الحالي من غير ما يزوّده (عشان العداد يبان صح أول ما يفتح)
  function peekCount() {
    var sb = window.supabaseClient;
    if (!sb || !sb.rpc) return;
    try {
      sb.rpc("nz_duhha_take", { p_limit: DAY_LIMIT, p_peek: true }).then(function (r) {
        if (!r || r.error || !r.data) return;
        var row = Array.isArray(r.data) ? r.data[0] : r.data;
        if (row) paintCount(row.used, row.lim);
      }).catch(function () {});
    } catch (e) {}
  }

  // بياخد سؤال من رصيد اليوم. لو الدالة مش موجودة في الداتا بيز، بيسيب الطالب يكمل.
  function takeOne() {
    var sb = window.supabaseClient;
    if (!sb || !sb.rpc) return Promise.resolve(true);
    try {
      return sb.rpc("nz_duhha_take", { p_limit: DAY_LIMIT }).then(function (r) {
        if (!r || r.error || !r.data) return true;
        var row = Array.isArray(r.data) ? r.data[0] : r.data;
        if (!row) return true;
        var lim = row.lim || DAY_LIMIT;
        paintCount(row.used || 0, lim);
        return !!row.allowed;
      }).catch(function () { return true; });
    } catch (e) { return Promise.resolve(true); }
  }

  function paintAuth() {
    var gated = authed === false;
    if (gateEl) gateEl.hidden = !gated;
    if (chipsEl) chipsEl.style.display = gated ? "none" : "";
    if (bodyEl) bodyEl.style.display = gated ? "none" : "";
    if (inputEl) inputEl.placeholder = gated ? "سجّل دخولك الأول عشان تسأل..." : "اكتب سؤالك هنا...";
  }

  function greet() {
    if (started) return;
    started = true;
    bubble("أهلاً، أنا دحيح. اسألني في أي حاجة في المنهج، أو اكتبلي المسألة وأنا أحلها معاك خطوة بخطوة.", "bot");
    addChips();
  }

  function checkAuth() {
    var sb = window.supabaseClient;
    if (!sb || !sb.auth) { authed = null; paintAuth(); return; }
    try {
      sb.auth.getSession().then(function (r) {
        authed = !!(r && r.data && r.data.session && r.data.session.user);
        paintAuth();
        if (authed) peekCount();
        if (authed && panel.classList.contains("dh-open")) greet();
      }).catch(function () { authed = null; paintAuth(); });
      if (sb.auth.onAuthStateChange) {
        sb.auth.onAuthStateChange(function (_evt, sess) {
          authed = !!(sess && sess.user);
          paintAuth();
          if (authed && panel.classList.contains("dh-open")) greet();
        });
      }
    } catch (e) { authed = null; paintAuth(); }
  }
  var closeEl = panel.querySelector(".dh-x");

  var history = [];
  var started = false;
  var busy = false;

  function scrollDown() {
    bodyEl.scrollTop = bodyEl.scrollHeight;
  }

  function bubble(text, who, isErr) {
    var d = document.createElement("div");
    d.className = "dh-msg " + (who === "me" ? "dh-me" : "dh-bot") + (isErr ? " dh-err" : "");
    d.textContent = text;
    bodyEl.appendChild(d);
    scrollDown();
    return d;
  }

  function typing() {
    var d = document.createElement("div");
    d.className = "dh-msg dh-bot";
    d.innerHTML = '<span class="dh-typing"><i></i><i></i><i></i></span>';
    bodyEl.appendChild(d);
    scrollDown();
    return d;
  }

  function addChips() {
    var list = ["اشرحلي درس", "حل مسألة", "امتحنّي سؤال"];
    chipsEl.innerHTML = "";
    list.forEach(function (label) {
      var c = document.createElement("button");
      c.type = "button";
      c.className = "dh-chip";
      c.textContent = label;
      c.addEventListener("click", function () {
        send(label);
      });
      chipsEl.appendChild(c);
    });
  }

  function send(text) {
    if (busy) return;
    if (authed === false) {
      paintAuth();
      inputEl.value = "";
      if (gateEl) gateEl.scrollIntoView({ block: "nearest" });
      return;
    }
    var q = String(text || "").trim();
    if (!q) return;
    inputEl.value = "";
    takeOne().then(function (ok) {
      if (!ok) {
        bubble("خلصت الـ" + DAY_LIMIT + " سؤال بتوع النهاردة. ارجع بكرة الصبح وأنا معاك.", "bot", true);
        return;
      }
      doSend(q);
    });
  }

  function doSend(q) {
    bubble(q, "me");
    chipsEl.innerHTML = "";
    inputEl.value = "";
    busy = true;
    sendEl.disabled = true;
    var t = typing();
    var botEl = null;
    var acc = "";

    function startBubble() {
      if (botEl) return;
      t.remove();
      botEl = bubble("", "bot");
    }
    function push(chunk) {
      if (!chunk) return;
      acc += chunk;
      startBubble();
      botEl.textContent = acc;
      scrollDown();
    }
    function fail(msg) {
      if (botEl) {
        if (!acc) { botEl.textContent = msg; botEl.classList.add("dh-err"); }
        return;
      }
      t.remove();
      bubble(msg, "bot", true);
    }

    fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: q,
        history: history.slice(-8),
        page: location.pathname,
        stream: true
      })
    })
      .then(function (r) {
        var ct = (r.headers.get("content-type") || "").toLowerCase();
        if (ct.indexOf("text/event-stream") === -1) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            if (r.ok && d && d.answer) push(d.answer);
            else fail((d && d.error) || "مش قادر أوصل للمساعد دلوقتي. جرّب تاني.");
          });
        }
        if (!r.body || !r.body.getReader) {
          return r.text().then(function (txt) {
            txt.split("\n").forEach(function (line) {
              if (line.indexOf("data:") !== 0) return;
              var o;
              try { o = JSON.parse(line.slice(5).trim()); } catch (e) { return; }
              if (o.delta) push(o.delta);
              else if (o.error) fail(o.error);
            });
          });
        }
        var reader = r.body.getReader();
        var dec = new TextDecoder();
        var buf = "";
        function pump() {
          return reader.read().then(function (res) {
            if (res.done) return;
            buf += dec.decode(res.value, { stream: true });
            var i;
            while ((i = buf.indexOf("\n")) > -1) {
              var line = buf.slice(0, i).trim();
              buf = buf.slice(i + 1);
              if (line.indexOf("data:") !== 0) continue;
              var raw = line.slice(5).trim();
              if (!raw) continue;
              var o;
              try { o = JSON.parse(raw); } catch (e) { continue; }
              if (o.delta) push(o.delta);
              else if (o.error) fail(o.error);
            }
            return pump();
          });
        }
        return pump();
      })
      .catch(function () {
        fail("النت واقع عندك؟ جرّب تبعت تاني بعد لحظة.");
      })
      .then(function () {
        t.remove();
        if (acc) {
          history.push({ role: "user", text: q });
          history.push({ role: "model", text: acc });
          history = history.slice(-8);
        }
        busy = false;
        sendEl.disabled = false;
        inputEl.focus();
      });
  }

  function openPanel() {
    panel.classList.add("dh-open");
    placePanel();
    requestAnimationFrame(placePanel);
    setTimeout(placePanel, 120);
    btn.setAttribute("aria-expanded", "true");
    checkAuth();
    paintAuth();
    if (authed !== false) { greet(); peekCount(); }
    setTimeout(ensureVisible, 60);
    setTimeout(ensureVisible, 260);
    setTimeout(function () { inputEl.focus(); }, 120);
  }

  function ensureVisible() {
    if (!panel.classList.contains("dh-open")) return;
    var r = panel.getBoundingClientRect();
    var vw = window.innerWidth, vh = window.innerHeight;
    if (!r.width || !r.height) return;
    var left = r.left, top = r.top;
    if (left < MARGIN || left + r.width > vw) left = Math.max(MARGIN, Math.min(left, vw - r.width - MARGIN));
    if (top < MARGIN || top + r.height > vh) top = Math.max(MARGIN, Math.min(top, vh - r.height - MARGIN));
    if (left !== r.left || top !== r.top) {
      panel.style.left = left + "px";
      panel.style.top = top + "px";
      panel.style.right = "auto";
      panel.style.bottom = "auto";
    }
  }

  function closePanel() {
    panel.classList.remove("dh-open");
    btn.setAttribute("aria-expanded", "false");
    btn.focus();
  }

  btn.addEventListener("click", function (e) {
    if (suppressClick) return;
    e.stopPropagation();
    if (panel.classList.contains("dh-open")) closePanel();
    else openPanel();
  });

  wrap.addEventListener("click", function (e) {
    if (suppressClick) return;
    if (e.target && e.target.closest && e.target.closest("#dh-panel")) return;
    if (panel.classList.contains("dh-open")) closePanel();
    else openPanel();
  });

  closeEl.addEventListener("click", closePanel);

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && panel.classList.contains("dh-open")) closePanel();
  });

  formEl.addEventListener("submit", function (e) {
    e.preventDefault();
    send(inputEl.value);
  });

  // اعرف حالة الدخول بدري، وجرّب تاني بعد ما Supabase يتحمّل
  checkAuth();
  setTimeout(checkAuth, 700);
  setTimeout(checkAuth, 1800);
  window.addEventListener("load", checkAuth);
})();
