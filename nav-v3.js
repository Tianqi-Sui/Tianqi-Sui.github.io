/* nav-v3：重构导航，居中展开搜索，联想弹层 + 回车直达，无结果跳 Bing */
(function () {
  'use strict';

  function buildSearch() {
    var form = document.createElement('form');
    form.className = 'site-search';
    form.setAttribute('role', 'search');
    form.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="11" cy="11" r="7"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>' +
      '<input type="search" name="q" placeholder="搜索站内页面，回车直达…" aria-label="站内搜索" autocomplete="off" spellcheck="false" aria-expanded="false">' +
      '<span class="key">ENTER</span>' +
      '<div class="site-suggest" role="listbox" aria-label="搜索联想"></div>';
    return form;
  }

  function restructure() {
    var nav = document.querySelector('nav.nav');
    if (!nav || nav.dataset.v3 === '1') return null;

    var home = nav.querySelector('a.home') || nav.querySelector('a');
    if (!home) return null;

    /* 兼容历史页面：清掉已下线的 Rice 教程入口，统一品牌名 */
    Array.prototype.forEach.call(nav.querySelectorAll('a[href="/rice.html"]'), function (a) {
      if (a.parentNode) a.parentNode.removeChild(a);
    });
    if (!home.textContent.trim() || home.textContent.trim() === '主页' || home.textContent.trim() === 'Thome') {
      home.textContent = "T's Blog";
    }
    if (document.title.indexOf('Thome') !== -1) {
      document.title = document.title.replace(/Thome/g, "T's Blog");
    }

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

    /* 当前页高亮：与视觉层级一致，让用户知道自己在哪里 */
    var here = location.pathname.replace(/\/index\.html$/, '/');
    Array.prototype.forEach.call(wrap.querySelectorAll('a'), function (a) {
      var p = (a.getAttribute('href') || '').split('#')[0];
      if (!p) return;
      if (p === here || (p.length > 1 && p !== '/' && here.indexOf(p) === 0)) {
        a.setAttribute('aria-current', 'page');
      }
    });

    var form = buildSearch();
    home.parentNode.insertBefore(form, home.nextSibling);
    nav.appendChild(wrap);
    if (actions) nav.appendChild(actions);
    nav.dataset.v3 = '1';
    return form;
  }

  var indexCache = null;
  var indexPromise = null;
  function loadIndex() {
    if (!indexPromise) {
      indexPromise = fetch('/search-index.json', { cache: 'no-cache' })
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (list) { indexCache = Array.isArray(list) ? list : []; return indexCache; })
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

  function rank(list, q) {
    var lower = q.toLowerCase();
    var tokens = lower.split(/\s+/).filter(Boolean);
    return (Array.isArray(list) ? list : []).map(function (entry) {
      return { entry: entry, score: score(entry, lower, tokens) };
    }).sort(function (a, b) { return b.score - a.score; });
  }

  function bindSearch(form) {
    var input = form.querySelector('input');
    var panel = form.querySelector('.site-suggest');
    var active = -1;
    var seq = 0;
    var timer = null;

    function bingUrl(q) { return 'https://www.bing.com/search?q=' + encodeURIComponent(q); }

    function close() {
      panel.classList.remove('open');
      input.setAttribute('aria-expanded', 'false');
      active = -1;
    }

    function open() {
      panel.classList.add('open');
      input.setAttribute('aria-expanded', 'true');
    }

    function itemNodes() { return panel.querySelectorAll('.sg-item'); }

    function setActive(i) {
      var nodes = itemNodes();
      if (!nodes.length) { active = -1; return; }
      active = Math.max(0, Math.min(nodes.length - 1, i));
      Array.prototype.forEach.call(nodes, function (n, idx) {
        n.classList.toggle('active', idx === active);
      });
      nodes[active].scrollIntoView({ block: 'nearest' });
    }

    function escapeHtml(s) {
      return s.replace(/[&<>"']/g, function (c) {
        return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
      });
    }

    function render(list, q) {
      var ranked = rank(list, q);
      var strong = ranked.filter(function (x) { return x.score >= 14; });
      var show = strong.slice(0, 6);
      panel.innerHTML = '';

      var head = document.createElement('div');
      head.className = 'sg-head';
      head.innerHTML = '<span>站内结果</span><b>' + show.length + ' 条</b>';
      panel.appendChild(head);

      if (!show.length) {
        var empty = document.createElement('div');
        empty.className = 'sg-empty';
        empty.textContent = '没有找到相关页面，回车将使用 Bing 搜索 “' + q + '”';
        panel.appendChild(empty);
      }

      show.forEach(function (r, i) {
        var a = document.createElement('a');
        a.className = 'sg-item';
        a.href = r.entry.path;
        a.style.setProperty('--i', i);
        var ico = document.createElement('span');
        ico.className = 'sg-ico';
        ico.textContent = '页';
        var main = document.createElement('span');
        main.className = 'sg-main';
        var title = document.createElement('span');
        title.className = 'sg-title';
        title.textContent = r.entry.title || r.entry.path;
        var path = document.createElement('span');
        path.className = 'sg-path';
        path.textContent = r.entry.path;
        main.appendChild(title);
        main.appendChild(path);
        a.appendChild(ico);
        a.appendChild(main);
        a.addEventListener('click', function () { close(); });
        panel.appendChild(a);
      });

      var bing = document.createElement('a');
      bing.className = 'sg-bing';
      bing.href = bingUrl(q);
      bing.innerHTML = '<span class="sg-ico">↗</span><span>在 Bing 中搜索 “' + escapeHtml(q) + '”</span>';
      panel.appendChild(bing);

      var foot = document.createElement('div');
      foot.className = 'sg-foot';
      foot.innerHTML = '<span>↑ ↓ 选择</span><span>Enter 打开</span><span>Esc 关闭</span>';
      panel.appendChild(foot);

      active = -1;
      open();
    }

    function refresh(q) {
      var token = ++seq;
      loadIndex().then(function (list) {
        if (token !== seq) return;
        if (input.value.trim() !== q) return;
        render(list, q);
      });
    }

    function schedule() {
      clearTimeout(timer);
      var q = input.value.trim();
      if (!q) { close(); return; }
      timer = setTimeout(function () { refresh(q); }, 80);
    }

    input.addEventListener('input', schedule);
    input.addEventListener('focus', function () {
      loadIndex();
      if (input.value.trim()) schedule();
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var q = input.value.trim();
      if (!q) return;

      if (active >= 0) {
        var nodes = itemNodes();
        if (nodes[active]) { location.href = nodes[active].href; return; }
      }

      function go(list) {
        var best = rank(list, q)[0];
        if (best && best.score >= 14) location.href = best.entry.path;
        else location.href = bingUrl(q);
      }
      if (indexCache) go(indexCache);
      else loadIndex().then(go).catch(function () { location.href = bingUrl(q); });
    });

    document.addEventListener('pointerdown', function (e) {
      if (!form.contains(e.target)) close();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && panel.classList.contains('open')) { close(); input.blur(); }
    });

    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!panel.classList.contains('open')) { schedule(); return; }
        setActive(active + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        var len = itemNodes().length;
        setActive(active <= 0 ? len - 1 : active - 1);
      } else if (e.key === 'Enter' && active >= 0) {
        var node = itemNodes()[active];
        if (node) { e.preventDefault(); location.href = node.getAttribute('href'); }
      }
    });
  }

  /* 设置面板：锚定导航栏齿轮；只在打开/缩放时定位，滚动不再重算，避免抖动偏移 */
  function bindSettings() {
    var pop = document.getElementById('glassPop');
    var nav = document.querySelector('nav.nav');
    if (!pop || !nav) return;
    var btn = document.getElementById('navSettingBtn') || nav.querySelector('.nav-setting');
    if (!btn) return;

    pop.classList.add('nav-bound');

    function place() {
      if (pop.hidden) return;
      var vw = window.innerWidth;
      var navR = nav.getBoundingClientRect();
      var btnR = btn.getBoundingClientRect();
      if (vw <= 820) {
        var w = Math.min(vw - 20, 420);
        pop.classList.add('nav-wide');
        pop.style.width = Math.round(w) + 'px';
        pop.style.left = Math.round((vw - w) / 2) + 'px';
        pop.style.top = Math.round(navR.bottom + 6) + 'px';
      } else {
        pop.classList.remove('nav-wide');
        pop.style.width = Math.min(320, vw - 20) + 'px';
        var pw = pop.offsetWidth || 320;
        var left = Math.min(Math.max(10, btnR.right - pw), vw - pw - 10);
        pop.style.left = Math.round(left) + 'px';
        var top = navR.bottom + 10;
        var h = pop.offsetHeight || 0;
        if (h && top + h > window.innerHeight - 8) top = Math.max(8, window.innerHeight - h - 8);
        pop.style.top = Math.round(top) + 'px';
      }
    }

    new MutationObserver(place).observe(pop, { attributes: true, attributeFilter: ['hidden'] });
    btn.addEventListener('click', function () { setTimeout(place, 0); });
    window.addEventListener('resize', place);
    window.addEventListener('orientationchange', place);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { if (!pop.hidden) place(); });
    place();
  }
  var form = restructure();
  if (form) bindSearch(form);
  bindSettings();
})();