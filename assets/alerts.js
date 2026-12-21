/* Alerting on top of the gauge reader. Every half second (one simulated minute) it takes the reader's
   latest result, applies thresholds with debounce and hysteresis, and sends a notification to the
   people who need it: operations first, then the duty officer and the client when it gets serious. */
(function () {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const DEBOUNCE = 3;   // readings in a row before raising
  const CLEAR_GAP = 5;  // cm below the threshold before clearing
  const BLIND = 6;      // missing readings in a row before "can't see the gauge"

  function createAlerts(root, gauge) {
    const warnIn = root.querySelector('[data-warn]'), critIn = root.querySelector('[data-crit]');
    const warnV = root.querySelector('[data-warn-v]'), critV = root.querySelector('[data-crit-v]');
    const strip = root.querySelector('[data-strip]');
    const feed = root.querySelector('[data-feed]');
    const stormBtn = root.querySelector('[data-storm]');
    const stateEl = root.querySelector('[data-state]');

    const hist = [];
    let level = 'normal', above = 0, below = 0, blind = 0, blindSent = false;
    let minute = 14 * 60, storm = null, alerted = new Set();
    const clock = () => `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
    const th = () => ({ warn: +warnIn.value, crit: +critIn.value });
    const m = (cm) => (cm / 100).toFixed(2) + ' m';

    function showThresholds() {
      if (+critIn.value <= +warnIn.value + 5) critIn.value = +warnIn.value + 5;
      warnV.textContent = m(+warnIn.value); critV.textContent = m(+critIn.value);
      drawStrip();
    }
    warnIn.addEventListener('input', showThresholds);
    critIn.addEventListener('input', showThresholds);

    const CH = {
      telegram: { name: 'Telegram', to: 'Operations group' },
      sms: { name: 'SMS', to: 'Duty officer' },
      email: { name: 'Email', to: 'Client contact' },
    };
    let empty = true;
    function send(sev, channels, text) {
      if (empty) { feed.innerHTML = ''; empty = false; }
      channels.forEach((c) => alerted.add(c));
      const html = channels.map((c) => `<div class="note ${sev}"><div class="note-top"><b>${CH[c].name}</b><span>to ${CH[c].to}</span><time>${clock()}</time></div><div>${esc(text)}</div></div>`).join('');
      feed.insertAdjacentHTML('afterbegin', html);
      while (feed.children.length > 12) feed.lastElementChild.remove();
    }
    function setState(s) {
      level = s;
      stateEl.textContent = { normal: 'Normal', warning: 'Warning', critical: 'Critical' }[s];
      stateEl.className = 'state ' + s;
    }

    function rate() {
      const ok = hist.slice(-6).filter((v) => v !== null);
      if (ok.length < 2) return 0;
      return (ok[ok.length - 1] - ok[0]) / (ok.length - 1);
    }
    const trend = () => { const r = rate(); return Math.abs(r) < 0.3 ? 'steady' : r > 0 ? `rising ${r.toFixed(1)} cm/min` : `falling ${(-r).toFixed(1)} cm/min`; };

    function step() {
      minute++;
      if (storm) {
        storm.i++;
        const p = storm.path[storm.i];
        if (p === undefined) stopStorm(); else gauge.setLevel(p);
      }
      const res = gauge.last();
      const v = res && res.cm !== undefined ? res.cm : null;
      hist.push(v); if (hist.length > 60) hist.shift();
      const { warn, crit } = th();

      // Blind camera: tell operations once, then again when it recovers.
      if (v === null) { blind++; if (blind === BLIND && !blindSent) { blindSent = true; send('info', ['telegram'], `Gauge G-01: no reliable reading for ${BLIND} min (too dark or foggy). Last good value ${m(lastGood())}. Check the camera.`); } }
      else { if (blindSent) send('info', ['telegram'], `Gauge G-01: readings are back. Level ${m(v)}.`); blind = 0; blindSent = false; }

      if (v !== null) {
        const target = v >= crit ? 'critical' : v >= warn ? 'warning' : 'normal';
        const rank = { normal: 0, warning: 1, critical: 2 };
        if (rank[target] > rank[level]) { above++; below = 0; if (above >= DEBOUNCE) raise(target, v, warn, crit); }
        else {
          above = 0;
          const clearAt = (level === 'critical' ? crit : warn) - CLEAR_GAP;
          if (level !== 'normal' && v < clearAt) { below++; if (below >= DEBOUNCE) lower(v, warn, crit); } else below = 0;
        }
      }
      drawStrip();
    }
    function lastGood() { for (let i = hist.length - 1; i >= 0; i--) if (hist[i] !== null) return hist[i]; return 0; }
    function raise(target, v, warn, crit) {
      above = 0;
      if (target === 'warning') send('warning', ['telegram'], `Warning: Gauge G-01 at ${m(v)}, above ${m(warn)}, ${trend()}. Prepare the response team.`);
      else send('critical', ['telegram', 'sms', 'email'], `Critical: Gauge G-01 at ${m(v)}, above ${m(crit)}, ${trend()}. Flood response now.`);
      setState(target);
    }
    function lower(v, warn, crit) {
      below = 0;
      const next = level === 'critical' && v >= warn ? 'warning' : 'normal';
      const who = next === 'normal' ? [...alerted] : ['telegram'];
      send('ok', who, next === 'normal' ? `All clear: Gauge G-01 back to ${m(v)}, below ${m(warn)}.` : `Down to warning: Gauge G-01 at ${m(v)}, below ${m(crit)}.`);
      if (next === 'normal') alerted = new Set();
      setState(next);
    }

    function drawStrip() {
      const w = 520, h = 140, lo = 0, hi = 200, pad = 6;
      const X = (i) => pad + (i / 59) * (w - pad * 2), Y = (cm) => h - 14 - ((cm - lo) / (hi - lo)) * (h - 24);
      const { warn, crit } = th();
      let d = '', pen = false;
      const off = 60 - hist.length;
      hist.forEach((v, i) => { if (v === null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i + off).toFixed(1)},${Y(v).toFixed(1)} `; pen = true; });
      strip.innerHTML = `<rect x="0" y="${Y(crit)}" width="${w}" height="${Y(warn) - Y(crit)}" fill="var(--yellow)" opacity=".18"/><rect x="0" y="0" width="${w}" height="${Y(crit)}" fill="var(--coral)" opacity=".12"/>
        <line x1="0" x2="${w}" y1="${Y(warn)}" y2="${Y(warn)}" stroke="#c99000" stroke-dasharray="5 4"/><text x="${w - 4}" y="${Y(warn) - 4}" text-anchor="end" font-size="11" fill="currentColor">warn ${m(warn)}</text>
        <line x1="0" x2="${w}" y1="${Y(crit)}" y2="${Y(crit)}" stroke="var(--coral)" stroke-dasharray="5 4"/><text x="${w - 4}" y="${Y(crit) - 4}" text-anchor="end" font-size="11" fill="currentColor">critical ${m(crit)}</text>
        <path d="${d}" fill="none" stroke="var(--teal)" stroke-width="2.4"/><text x="4" y="${h - 2}" font-size="11" fill="currentColor">last hour (1 reading per minute)</text>`;
    }

    function stopStorm() { storm = null; stormBtn.textContent = 'Simulate a storm'; }
    stormBtn.addEventListener('click', () => {
      if (storm) { stopStorm(); return; }
      const start = gauge.level(), path = [];
      for (let i = 1; i <= 30; i++) path.push(start + (165 - start) * (1 - Math.cos((Math.PI * i) / 30)) / 2);
      for (let i = 0; i < 8; i++) path.push(165 + 2 * Math.sin(i));
      for (let i = 1; i <= 30; i++) path.push(165 + (70 - 165) * (1 - Math.cos((Math.PI * i) / 30)) / 2);
      storm = { path, i: -1 };
      stormBtn.textContent = 'Stop the storm';
    });

    setState('normal'); showThresholds();
    setInterval(step, 500);
  }

  window.createAlerts = createAlerts;
})();
