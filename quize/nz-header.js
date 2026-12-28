/* nz-header.js — بيكمّل الهيدر الموحّد في كل الصفحات:
   - زرار الوضع الداكن في الهيدر (لو extras.js حاطط واحد، بنستخدمه وننقله جوّه الهيدر)
   - العنصر النشط في الهيدر والتاب بار حسب اسم الصفحة
   مفيش أي تغيير في محتوى الصفحة. */
(function () {
  var MOON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  var SUN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var root = document.documentElement;

  function isDark() { return root.classList.contains('nz-dark'); }
  function paint(btn) { btn.innerHTML = isDark() ? SUN : MOON; }
  function apply(d) {
    root.classList.toggle('nz-dark', d);
    try { localStorage.setItem('nz-theme', d ? 'dark' : 'light'); } catch (e) {}
    var b = document.getElementById('nzThemeBtn');
    if (b) paint(b);
  }
  try { if (localStorage.getItem('nz-theme') === 'dark') root.classList.add('nz-dark'); } catch (e) {}

  function ensureButton() {
    var host = document.querySelector('.hdr-actions');
    if (!host) return;
    var existing = host.querySelector('.nz-theme');
    if (existing) { existing.classList.add('nz-theme'); paint(existing); return; }
    var ext = document.querySelector('.site-header .nz-theme');
    if (ext && ext.parentElement !== host) { host.insertBefore(ext, host.firstChild); paint(ext); return; }
    if (document.getElementById('nzThemeBtn')) return;
    var b = document.createElement('button');
    b.type = 'button'; b.id = 'nzThemeBtn'; b.className = 'nz-theme icon-btn';
    b.setAttribute('aria-label', 'الوضع الداكن');
    paint(b);
    b.addEventListener('click', function () { apply(!isDark()); });
    host.insertBefore(b, host.firstChild);
  }

  function markActive() {
    var file = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (!file) file = 'index.html';
    var map = { 'subject.html': 'study.html', 'videos.html': 'study.html' };
    var target = map[file] || file;
    var links = document.querySelectorAll('.site-header .main-nav a, .tabbar .tab');
    for (var i = 0; i < links.length; i++) {
      var href = (links[i].getAttribute('href') || '').toLowerCase();
      if (href && href === target) links[i].classList.add('on');
    }
  }

  function boot() {
    ensureButton();
    markActive();
    var head = document.querySelector('.site-header');
    if (head && window.MutationObserver) {
      new MutationObserver(ensureButton).observe(head, { childList: true });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
