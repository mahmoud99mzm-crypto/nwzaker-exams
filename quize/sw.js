/* مذاكرتي - service worker: يخلي الموقع يفتح من غير نت، وبيستقبل إشعارات push */
const CACHE = "nz-cache-v3";
const CORE = [
  "./index.html", "./study.html", "./games.html", "./videos.html", "./profile.html",
  "./styles.css", "./extras.js", "./helpers.js", "./supabase.js", "./supabase-js.min.js", "./logo.svg",
  "./icon-192.png", "./icon-512.png", "./nz-push.js", "./nz-push.css"
];

self.addEventListener("install", function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(CORE.map(function (u) { return c.add(u).catch(function () {}); }));
  }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.indexOf("/quize/") !== 0) return;
  e.respondWith(
    fetch(req).then(function (r) {
      var copy = r.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
      return r;
    }).catch(function () {
      return caches.match(req).then(function (m) {
        return m || (req.mode === "navigate" ? caches.match("./index.html") : undefined);
      });
    })
  );
});

/* ===== الإشعارات ===== */
// بتيجي من دالة push-send على السيرفر: { title, body, url, tag, icon }
self.addEventListener("push", function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; }
  catch (err) { try { d = { body: e.data.text() }; } catch (e2) { d = {}; } }

  var title = d.title || "مذاكرتي";
  title = String(title).replace(/نزاكر/g, "مذاكرتي");
  var body = d.body || "عندك حاجة جديدة على مذاكرتي.";
  body = String(body).replace(/نزاكر/g, "مذاكرتي");
  var options = {
    body: body,
    icon: d.icon || "./icon-192.png",
    badge: "./icon-192.png",
    dir: "rtl",
    lang: "ar",
    tag: d.tag || "nz",
    renotify: true,
    vibrate: [90, 50, 90],
    data: { url: d.url || "./index.html", ts: Date.now() }
  };
  e.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var target = (e.notification.data && e.notification.data.url) || "./index.html";
  var full = new URL(target, self.location.href).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].url === full && "focus" in list[i]) return list[i].focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(full);
    })
  );
});

// لو المتصفح جدّد الاشتراك لوحده، بنطلب من أي صفحة مفتوحة تحفظ الاشتراك الجديد
self.addEventListener("pushsubscriptionchange", function (e) {
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      list.forEach(function (c) { try { c.postMessage({ type: "nz-push-resubscribe" }); } catch (err) {} });
    })
  );
});
