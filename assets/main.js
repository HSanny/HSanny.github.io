/* Tabs, theme and lazy start-up for each demo. */
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // Theme: follows the system until the visitor picks one.
  $('.theme').addEventListener('click', () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    try { localStorage.setItem('v2-theme', root.dataset.theme); } catch (e) {}
  });

  // Hero carton and the box assistant.
  window.initCarton($('#carton'));
  window.Boxy.init();

  const started = {};
  const starters = {
    'panel-agent': () => window.initAgent($('#panel-agent')),
    'panel-gauge': () => window.createAlerts($('#gauge-alerts'), window.createGauge($('#full-gauge'))),
    'panel-motion': () => window.initMotion($('#panel-motion')),
    'panel-tape': () => { const f = $('#panel-tape iframe'); f.src = f.dataset.src; },
  };
  function show(tab, focus) {
    $$('[role="tab"]').forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $('#' + t.getAttribute('aria-controls')).hidden = !on;
    });
    const id = tab.getAttribute('aria-controls');
    if (!started[id]) { started[id] = true; starters[id](); }
    if (focus) tab.focus();
    const url = new URL(location.href); url.searchParams.set('demo', id.replace('panel-', '')); history.replaceState(null, '', url);
  }
  const tabs = $$('[role="tab"]');
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => show(t));
    t.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (d) { e.preventDefault(); show(tabs[(i + d + tabs.length) % tabs.length], true); }
      if (e.key === 'Home') { e.preventDefault(); show(tabs[0], true); }
      if (e.key === 'End') { e.preventDefault(); show(tabs[tabs.length - 1], true); }
    });
  });
  const asked = new URL(location.href).searchParams.get('demo');
  show(tabs.find((t) => t.getAttribute('aria-controls') === 'panel-' + asked) || tabs[0]);
})();
