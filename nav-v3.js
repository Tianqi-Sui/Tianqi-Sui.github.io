/* nav-v3：重构导航，居中展开搜索，回车直达首个站内结果，无结果跳 Bing */
(function () {
  'use strict';

  function buildSearch() {
    var form = document.createElement('form');
    form.className = 'site-search';
    form.setAttribute('role', 'search');
    form.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="11" cy="11" r="7"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>' +
      '<input type="search" name="q" placeholder="搜索站内页面，回车直达…" aria-label="站内搜索" autocomplete="off" spellcheck="false">' +
      '<span class="key">ENTER</span>';
    return form;
  }

  function restructure() {
    var nav = document.querySelector('nav.nav');
    if (!nav || nav.dataset.v3 === '1') return null;

    var home = nav.querySelector('a.home') || nav.querySelector('a');
    if (!home) return null;

    var actions = nav.querySelector('.nav-actions');
    var oldSearch = nav.querySelectorAll('.eggsearch, .nav-search, .search-box, .search-widget');
    Array.prototype.forEach.call(oldSearch, function (el) { el.style.display = 'none'; });

    var links = [];
    Array.prototype.forEach.call(nav.querySelectorAll('a'), function (a) {
      if (a === home) return;
      if (actions && actions.contains(a)) return;
      links.push(a);
    });

    var wrap = document.createElement('div');
    wrap.className = 'nav-links';
    links.forEach(function (a) { wrap.appendChild(a); });

    var form = buildSearch();
    home.parentNode.insertBefore(form, home.nextSibling);
    nav.appendChild(wrap);
    if (actions) nav.appendChild(actions);
    nav.dataset.v3 = '1';
    return form;
  }

  var indexPromise = null;
  function loadIndex() {
    if (!indexPromise) {
      indexPromise = fetch('/search-index.json', { cache: 'no-cache' })
        .then(function (r) { return r.ok ? r.json() : []; })
        .catch(function () { return []; });
    }
    return indexPromise;
  }

  function score(entry, q, tokens) {
    var title = String(entry.title || '').toLowerCase();
    var kw = String(entry.kw || '').toLowerCase();
    var path = String(entry.path || '').toLowerCase();
    var s = 0;
    if (title === q) s += 1000;
    else if (title.indexOf(q) !== -1) s += 520;
    else if (kw.indexOf(q) !== -1) s += 240;
    tokens.forEach(function (t) {
      if (title.indexOf(t) !== -1) s += 42;
      if (kw.indexOf(t) !== -1) s += 14;
      if (path.indexOf(t) !== -1) s += 5;
    });
    return s;
  }

  function bindSearch(form) {
    var input = form.querySelector('input');
    var busy = false;

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var q = (input.value || '').trim();
      if (!q || busy) return;
      busy = true;
      input.disabled = true;
      loadIndex().then(function (list) {
        var lower = q.toLowerCase();
        var tokens = lower.split(/\s+/).filter(Boolean);
        var best = null, bestScore = 0;
        (Array.isArray(list) ? list : []).forEach(function (entry) {
          var s = score(entry, lower, tokens);
          if (s > bestScore) { bestScore = s; best = entry; }
        });
        if (best && bestScore >= 14) {
          location.href = best.path;
          return;
        }
        location.href = 'https://www.bing.com/search?q=' + encodeURIComponent(q);
      }).catch(function () {
        location.href = 'https://www.bing.com/search?q=' + encodeURIComponent(q);
      }).finally(function () {
        busy = false;
        input.disabled = false;
      });
    });

    input.addEventListener('focus', function () { loadIndex(); });
  }

  var form = restructure();
  if (form) bindSearch(form);
})();
