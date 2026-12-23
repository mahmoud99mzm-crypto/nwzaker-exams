/* نزاكر - service worker: يخلي الموقع يفتح من غير نت ويشتغل كتطبيق */
const CACHE = "nz-cache-v2";
const CORE = [
  "./index.html", "./study.html", "./games.html", "./videos.html", "./profile.html",
  "./styles.css", "./extras.js", "./helpers.js", "./supabase.js", "./supabase-js.min.js", "./logo.svg",
  "./icon-192.png", "./icon-512.png"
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
