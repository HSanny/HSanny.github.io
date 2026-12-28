/* Welcome overlay for the home page.
   A sensor trace scrolls across the screen as raw, noisy readings. Under the cursor (the "lens") the true
   signal shows through. When the lens crosses an anomaly, it becomes an action, and the second half of
   the line arrives with the way into the site. Shown once per browser session; ?welcome forces it. */
(function () {
  const root = document.documentElement;
  if (!root.classList.contains('wl')) return;

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Each kind of anomaly gets an action that fits it.
  const ACTIONS = {
    spike: ['Conductivity spike → sample taken', 'Turbidity spike → inlet checked'],
    flat: ['Flatline on a level sensor → technician sent', 'Frozen flow reading → sensor reset'],
    step: ['Sudden drop in flow → pump inspected', 'Pressure step-down → valve checked'],
  };
  const used = { spike: 0, flat: 0, step: 0 };

  function build() {
    const el = document.createElement('div');
    el.className = 'welcome';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Welcome');
    el.innerHTML = `
      <canvas aria-hidden="true"></canvas>
      <div class="wl-top"><span class="brand">Sanny Hong</span><button class="wl-skip" type="button">Skip intro</button></div>
      <div class="wl-copy">
        <p class="wl-line first">What the data says matters;</p>
        <p class="wl-line second">what we do about it matters more.</p>
      </div>
      <div class="wl-foot">
        <div>
          <p class="wl-hint">${matchMedia('(hover: hover)').matches ? '<b>Move across the signal</b> to read what it’s really saying.' : '<b>Drag across the signal</b> to read what it’s really saying.'}</p>
          <span class="wl-count" aria-live="polite"></span>
        </div>
        <button class="wl-enter" type="button">Want to understand more about who’s behind this? <span class="arrow" aria-hidden="true">↓</span></button>
      </div>`;
    document.body.appendChild(el);
    return el;
  }

  function start() {
    const el = build();
    const cv = el.querySelector('canvas');
    const ctx = cv.getContext('2d');
    const enter = el.querySelector('.wl-enter');
    const skip = el.querySelector('.wl-skip');
    const count = el.querySelector('.wl-count');
    const css = getComputedStyle(root);
    const col = (n) => css.getPropertyValue(n).trim();
    let W = 0, H = 0, dpr = 1, STEP = 4;
    let samples = [], t = 0, cooldown = 60, anomId = 0, actions = 0, flags = [];
    let lens = { x: -999, user: false, lastInput: 0 }, offset = 0, running = true, last = performance.now();
    const startedAt = last;

    const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.8;
    let anomaly = null;
    function sample() {
      t++;
      let clean = 0.34 * Math.sin(t * 0.045) + 0.16 * Math.sin(t * 0.011 + 1.3) + 0.06 * Math.sin(t * 0.21);
      let mark = null;
      if (!anomaly && --cooldown <= 0) {
        const kind = ['spike', 'flat', 'step'][Math.floor(Math.random() * 3)];
        anomaly = { kind, left: kind === 'spike' ? 4 : kind === 'flat' ? 26 : 34, hold: clean, id: ++anomId, n: 0 };
        cooldown = 70 + Math.random() * 60;
      }
      if (anomaly) {
        const a = anomaly; a.n++;
        if (a.kind === 'spike') clean += [0, 0.9, 1.25, 0.6][Math.min(a.n - 1, 3)] || 0;
        if (a.kind === 'flat') clean = a.hold;
        if (a.kind === 'step') clean -= 0.55;
        if (a.n === Math.ceil((a.kind === 'spike' ? 3 : a.kind === 'flat' ? 13 : 4))) mark = { id: a.id, kind: a.kind, done: false };
        if (--a.left <= 0) anomaly = null;
      }
      const noisy = anomaly && anomaly.kind === 'flat' ? clean + gauss() * 0.05 : clean + gauss() * 0.32;
      return { clean, noisy, mark };
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = el.clientWidth; H = el.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      STEP = W < 640 ? 3 : 4;
      band();
      const need = Math.ceil(W / STEP) + 4;
      while (samples.length < need) samples.push(sample());
      if (samples.length > need) samples = samples.slice(samples.length - need);
    }

    // The chart lives in the band between the headline and the footer, so it never runs under the words.
    let bandTop = 0, bandBot = 0;
    function band() {
      const er = el.getBoundingClientRect();
      bandTop = el.querySelector('.wl-copy').getBoundingClientRect().bottom - er.top + 20;
      bandBot = el.querySelector('.wl-foot').getBoundingClientRect().top - er.top - 16;
      if (bandBot - bandTop < 160) { bandTop = H * 0.5; bandBot = H * 0.82; }
    }
    const midY = () => (bandTop + bandBot) / 2;
    const amp = () => (bandBot - bandTop) / 2 / 1.75;
    const LENS = () => Math.max(90, Math.min(170, W * 0.11));

    function act(m, x) {
      m.done = true; actions++;
      flags.push({ id: m.id, text: ACTIONS[m.kind][used[m.kind]++ % ACTIONS[m.kind].length], born: performance.now(), row: (actions - 1) % 2 });
      count.textContent = actions === 1 ? '1 signal read, 1 action taken' : `${actions} signals read, ${actions} actions taken`;
      if (actions === 1) {
        el.classList.add('acted');
        setTimeout(() => el.classList.add('ready'), 900);
      }
    }

    function draw(now) {
      const dt = Math.min(64, now - last); last = now;
      if (!reduce) {
        offset += dt * 0.05;
        while (offset >= STEP) { offset -= STEP; samples.shift(); samples.push(sample()); }
        if (!lens.user || now - lens.lastInput > 2600) {
          // Autopilot: after a pause, the lens sweeps on its own so the story still plays out.
          if (now - startedAt > 2200) lens.x = W * (0.5 + 0.36 * Math.sin((now - startedAt) / 2300));
        }
      }
      const ink = col('--ink'), muted = col('--muted'), teal = col('--teal'), coral = col('--coral'), soft = col('--soft-line'), yellow = col('--yellow');
      band();
      ctx.clearRect(0, 0, W, H);

      // Chart-recorder paper: faint rules
      ctx.strokeStyle = soft; ctx.lineWidth = 1; ctx.globalAlpha = 0.55;
      const my = midY(), A = amp();
      for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(0, my + k * A * 0.8); ctx.lineTo(W, my + k * A * 0.8); ctx.stroke(); }
      for (let x = -offset; x < W; x += STEP * 25) { ctx.beginPath(); ctx.moveTo(x, bandTop); ctx.lineTo(x, bandBot); ctx.stroke(); }
      ctx.globalAlpha = 1;

      const L = LENS(), lx = lens.x;
      const xs = (i) => i * STEP - offset;
      const yOf = (v) => my - v * A;
      const inLens = (x) => Math.abs(x - lx) < L;

      // Raw readings: thin, jittery, everywhere
      ctx.beginPath(); ctx.strokeStyle = muted; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.6;
      samples.forEach((s, i) => { const x = xs(i), y = yOf(s.noisy); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke(); ctx.globalAlpha = 1;

      // The lens: true signal, bold
      if (lx > -L && lx < W + L) {
        ctx.save();
        ctx.beginPath(); ctx.rect(lx - L, bandTop, L * 2, bandBot - bandTop); ctx.clip();
        ctx.fillStyle = col('--card'); ctx.globalAlpha = 0.78; ctx.fillRect(lx - L, bandTop, L * 2, bandBot - bandTop); ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.strokeStyle = teal; ctx.lineWidth = 3.2; ctx.lineJoin = 'round';
        samples.forEach((s, i) => { const x = xs(i), y = yOf(s.clean); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = ink; ctx.lineWidth = 2;
        ctx.strokeRect(lx - L, bandTop, L * 2, bandBot - bandTop);
      }

      // Anomalies: unread ones pulse coral; the lens turns them into actions
      samples.forEach((s, i) => {
        if (!s.mark) return;
        const x = xs(i), y = yOf(s.clean);
        if (!s.mark.done && inLens(x) && x > 0 && x < W) act(s.mark, x);
        if (!s.mark.done) {
          const r = 6 + 2.5 * Math.sin(now / 260 + s.mark.id);
          ctx.beginPath(); ctx.arc(x, yOf(s.noisy), r, 0, Math.PI * 2); ctx.strokeStyle = coral; ctx.lineWidth = 2; ctx.stroke();
        } else {
          ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fillStyle = yellow; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.stroke();
          const f = flags.find((q) => q.id === s.mark.id);
          if (f) {
            const age = (now - f.born) / 1000; if (age > 5) return;
            const a = age < 0.25 ? age / 0.25 : age > 4.2 ? Math.max(0, (5 - age) / 0.8) : 1;
            ctx.globalAlpha = a;
            ctx.font = `600 ${W < 640 ? 12 : 14}px ${col('--body')}`;
            const tw = ctx.measureText(f.text).width, pad = 10, bh = W < 640 ? 26 : 30;
            const bx = Math.min(Math.max(8, x - tw / 2 - pad), W - tw - pad * 2 - 8), by = bandTop + 8 + (f.row || 0) * (bh + 8);
            ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x, by + bh); ctx.strokeStyle = ink; ctx.lineWidth = 1.5; ctx.stroke();
            ctx.fillStyle = ink.toLowerCase() === '#13233f' ? '#13233f' : '#000'; ctx.fillRect(bx + 3, by + 3, tw + pad * 2, bh);
            ctx.fillStyle = yellow; ctx.fillRect(bx, by, tw + pad * 2, bh);
            ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.strokeRect(bx, by, tw + pad * 2, bh);
            ctx.fillStyle = '#13233f'; ctx.textBaseline = 'middle'; ctx.fillText(f.text, bx + pad, by + bh / 2 + 1);
            ctx.globalAlpha = 1;
          }
        }
      });

      if (running && !reduce) requestAnimationFrame(draw);
    }

    function point(e) {
      const p = e.touches ? e.touches[0] : e;
      lens.x = p.clientX; lens.user = true; lens.lastInput = performance.now();
      if (reduce) draw(performance.now());
    }
    el.addEventListener('pointermove', point);
    el.addEventListener('touchmove', point, { passive: true });
    el.addEventListener('pointerdown', point);

    function leave() {
      if (!running) return;
      try { sessionStorage.setItem('welcomed', '1'); } catch (e) {}
      el.classList.add('leaving');
      setTimeout(() => {
        running = false; el.remove(); root.classList.remove('wl');
        document.removeEventListener('keydown', key);
        const h = document.querySelector('main h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
      }, reduce ? 0 : 760);
    }
    function key(e) { if (e.key === 'Escape' || (e.key === 'Enter' && document.activeElement === document.body)) leave(); }
    enter.addEventListener('click', leave);
    skip.addEventListener('click', leave);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', () => { resize(); if (reduce) draw(performance.now()); });

    resize();
    if (reduce) {
      el.classList.add('acted', 'ready');
      lens.x = W * 0.62; draw(performance.now());
    } else {
      // On touch devices, or if nobody moves, still bring the way in after a while.
      setTimeout(() => { if (!el.classList.contains('ready')) el.classList.add('acted', 'ready'); }, 9000);
      requestAnimationFrame(draw);
    }
    el.tabIndex = -1; el.focus({ preventScroll: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
