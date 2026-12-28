/* Welcome overlay for the home page.
   A simulated sensor trace scrolls across the screen as raw, noisy readings. Under the cursor (the "lens")
   the true signal shows through. When the lens finds something, the trace pauses and a reading card says
   what it is (a normal event, a process anomaly or a sensor error), why, and the actions that fit.
   Picking an action brings in the second half of the line and the way into the site.
   Shown whenever someone arrives from outside the site (see index.html); ?welcome forces it. */
(function () {
  const root = document.documentElement;
  if (!root.classList.contains('wl')) return;

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // What each pattern means, and only the actions that fit it. The first action is the recommended one.
  const CASES = {
    spike: {
      type: 'error', label: 'Sensor error',
      title: 'One-reading spike on a conductivity probe',
      why: 'The value jumps and is back to normal on the next reading. Water quality can’t change that fast, so this is almost certainly electrical noise, not the water.',
      actions: [
        { do: 'Mark as noise and keep watching', done: 'Marked as noise, no one sent' },
        { do: 'Check the probe at the next routine visit', done: 'Probe check added to next visit' },
      ],
    },
    flat: {
      type: 'error', label: 'Sensor error',
      title: 'Level sensor stopped updating',
      why: 'The reading is frozen at one value while the real level keeps moving. The sensor or its data link has stalled, so operators are flying blind on this tank.',
      actions: [
        { do: 'Send the on-call technician to check it', done: 'On-call technician sent, about 20 min away' },
        { do: 'Try a remote reset of the data link first', done: 'Remote reset sent, watching for new data' },
        { do: 'See who is nearest and free', done: 'Nearest free technician: zone 3 crew' },
      ],
    },
    step: {
      type: 'anomaly', label: 'Anomaly',
      title: 'Flow dropped and stayed low',
      why: 'A sharp drop that holds for minutes, while the readings stay lively. This is the process changing, not the sensor: a pump trip or a blockage is likely.',
      actions: [
        { do: 'Alert the operators at the station', done: 'Station operators alerted' },
        { do: 'Send someone to check the pump', done: 'Technician on the way to the pump' },
        { do: 'Talk to the pump specialist', done: 'Pump specialist called in' },
      ],
    },
    surge: {
      type: 'event', label: 'Normal event',
      title: 'Smooth rise after rainfall',
      why: 'A gradual rise and fall that matches the rain forecast. Expected behaviour, not a fault, though it’s worth keeping capacity in hand.',
      actions: [
        { do: 'No action, keep watching', done: 'Logged as a rain event' },
        { do: 'Ask operators to have the standby pump ready', done: 'Standby pump on ready' },
      ],
    },
  };
  const KINDS = Object.keys(CASES);
  const LEN = { spike: 4, flat: 28, step: 36, surge: 44 };

  function build() {
    const el = document.createElement('div');
    el.className = 'welcome';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Welcome');
    const hover = matchMedia('(hover: hover)').matches;
    el.innerHTML = `
      <canvas aria-hidden="true"></canvas>
      <div class="wl-top"><span class="brand">Sanny Hong</span><button class="wl-skip" type="button">Skip intro</button></div>
      <div class="wl-copy">
        <p class="wl-line first">What the data says matters;</p>
        <p class="wl-line second">what we do about it matters more.</p>
      </div>
      <div class="wl-card" hidden aria-live="polite"></div>
      <div class="wl-foot">
        <div>
          <p class="wl-hint"><b>${hover ? 'Move across' : 'Drag across'} the signal</b> to read it. When it finds something, decide what to do.</p>
          <span class="wl-count"></span>
        </div>
        <button class="wl-enter" type="button">Want to understand more about who’s behind this? <span class="arrow" aria-hidden="true">↓</span></button>
      </div>
      <p class="wl-note">Simulated sensor data</p>`;
    document.body.appendChild(el);
    return el;
  }

  function start() {
    const el = build();
    const cv = el.querySelector('canvas');
    const ctx = cv.getContext('2d');
    const card = el.querySelector('.wl-card');
    const enter = el.querySelector('.wl-enter');
    const skip = el.querySelector('.wl-skip');
    const count = el.querySelector('.wl-count');
    const css = getComputedStyle(root);
    const col = (n) => css.getPropertyValue(n).trim();

    let W = 0, H = 0, dpr = 1, STEP = 4, bandTop = 0, bandBot = 0;
    let samples = [], t = 0, cooldown = 50, anomId = 0, kindIdx = Math.floor(Math.random() * KINDS.length);
    let read = 0, acted = 0, open = null, openedAt = 0;
    let lens = { x: -999, user: false, lastInput: 0 }, offset = 0, running = true, last = performance.now();
    const startedAt = last;

    // Simulated readings: a smooth daily-like signal, noise on top, and one pattern every so often.
    const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.8;
    let cur = null;
    function sample() {
      t++;
      let clean = 0.34 * Math.sin(t * 0.045) + 0.16 * Math.sin(t * 0.011 + 1.3) + 0.06 * Math.sin(t * 0.21);
      let mark = null;
      if (!cur && --cooldown <= 0) {
        const kind = KINDS[kindIdx++ % KINDS.length];   // cycle through the kinds so each one shows up
        cur = { kind, n: 0, len: LEN[kind], hold: clean, id: ++anomId };
        cooldown = 60 + Math.random() * 40;
      }
      let noise = 0.3;
      if (cur) {
        const a = cur; a.n++;
        const f = a.n / a.len;
        if (a.kind === 'spike') clean += [0, 1.1, 0.2, 0][a.n - 1] || 0;
        if (a.kind === 'flat') { clean = a.hold; noise = 0.03; }
        if (a.kind === 'step') clean -= 0.6 * Math.min(1, a.n / 3);
        if (a.kind === 'surge') clean += 0.75 * Math.sin(Math.PI * f);
        if (a.n === (a.kind === 'spike' ? 2 : Math.round(a.len / 2))) mark = { id: a.id, kind: a.kind, state: 'new' };
        if (a.n >= a.len) cur = null;
      }
      return { clean, noisy: clean + gauss() * noise, mark };
    }

    function band() {
      const er = el.getBoundingClientRect();
      bandTop = el.querySelector('.wl-copy').getBoundingClientRect().bottom - er.top + 20;
      bandBot = el.querySelector('.wl-foot').getBoundingClientRect().top - er.top - 16;
      if (bandBot - bandTop < 160) { bandTop = H * 0.5; bandBot = H * 0.82; }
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
    const midY = () => (bandTop + bandBot) / 2;
    const amp = () => (bandBot - bandTop) / 2 / 1.75;
    const LENS = () => Math.max(80, Math.min(150, W * 0.1));

    function updateCount() {
      count.textContent = `${read} ${read === 1 ? 'signal' : 'signals'} read · ${acted} ${acted === 1 ? 'action' : 'actions'} taken`;
    }

    // The reading card: what it is, why, and the actions that fit.
    // A first visit pauses the trace until the visitor decides. Passing over a point already handled
    // opens the same card without pausing, showing what was decided, and lets them choose again.
    function openCard(m, x, peek) {
      const c = CASES[m.kind];
      if (!peek) { m.state = 'open'; read++; updateCount(); }
      open = { m, x, peek }; openedAt = performance.now();
      const past = peek ? `<p class="wl-done">${m.result ? '✓ Action taken: ' + m.result : 'Closed without action'}</p>` : '';
      card.className = `wl-card ${c.type}${peek ? ' peek' : ''}`;
      card.innerHTML = `
        <div class="wl-card-head"><span class="wl-tag">${c.label}</span><button class="wl-x" type="button" aria-label="Close">×</button></div>
        <h2>${c.title}</h2>
        <p>${c.why}</p>
        ${past}
        <p class="wl-sug">${peek ? 'Choose a different action' : 'Suggested action'}</p>
        <div class="wl-acts">${c.actions.map((a, i) => `<button type="button" class="${i ? '' : 'best'}" data-i="${i}">${a.do}</button>`).join('')}</div>`;
      card.hidden = false;
      place();
      card.querySelectorAll('.wl-acts button').forEach((b) => b.addEventListener('click', () => choose(+b.dataset.i)));
      card.querySelector('.wl-x').addEventListener('click', () => closeCard(null));
    }
    function place() {
      if (!open) return;
      // Beside the lens, on the side with more room; on narrow screens, across the top of the chart.
      const cw = card.offsetWidth, ch = card.offsetHeight, L = LENS();
      let left;
      if (W < 760) left = (W - cw) / 2;
      else left = open.x < W / 2 ? open.x + L + 18 : open.x - L - 18 - cw;
      left = Math.min(Math.max(12, left), W - cw - 12);
      const top = Math.max(12, Math.min(W < 760 ? bandTop - 8 : bandTop, H - ch - 12));
      card.style.left = left + 'px'; card.style.top = top + 'px';
    }
    function choose(i) {
      if (!open) return;
      const c = CASES[open.m.kind], a = c.actions[i];
      open.m.result = a.done; open.m.state = 'done'; acted++; updateCount();
      card.querySelector('.wl-done')?.remove(); card.querySelector('.wl-sug')?.remove();
      card.querySelector('.wl-acts').outerHTML = `<p class="wl-done">✓ ${a.done}</p>`;
      if (acted === 1) { el.classList.add('acted'); setTimeout(() => el.classList.add('ready'), 900); }
      setTimeout(() => closeCard(a.done), 1300);
    }
    function closeCard(result) {
      if (!open) return;
      if (open.peek && !result) { open = null; card.hidden = true; return; }
      open.m.state = result ? 'done' : 'seen';
      open.m.result = result;
      open.m.born = performance.now();
      open = null; card.hidden = true;
      lens.lastInput = performance.now();   // give the reader a moment before the lens moves on
    }

    function draw(now) {
      const dt = Math.min(64, now - last); last = now;
      const paused = open && !open.peek;
      if (!reduce && !paused) {
        offset += dt * 0.05;
        while (offset >= STEP) { offset -= STEP; samples.shift(); samples.push(sample()); }
        // Autopilot: if nobody is steering, the lens sweeps on its own so the story still plays out.
        if ((!lens.user || now - lens.lastInput > 4000) && now - startedAt > 2000)
          lens.x = W * (0.5 + 0.36 * Math.sin((now - startedAt) / 2600));
      }
      // Nobody steering: take the recommended action after a pause so visitors still see the idea.
      if (paused && !open.m.result && now - lens.lastInput > 6000 && now - openedAt > 4200) choose(0);

      band();
      const ink = col('--ink'), muted = col('--muted'), teal = col('--teal'), coral = col('--coral'), soft = col('--soft-line'), yellow = col('--yellow');
      ctx.clearRect(0, 0, W, H);
      const my = midY(), A = amp(), L = LENS(), lx = paused ? open.x : lens.x;
      const xs = (i) => i * STEP - offset;
      const yOf = (v) => my - v * A;

      ctx.strokeStyle = soft; ctx.lineWidth = 1; ctx.globalAlpha = 0.55;
      for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(0, my + k * A * 0.8); ctx.lineTo(W, my + k * A * 0.8); ctx.stroke(); }
      for (let x = -offset; x < W; x += STEP * 25) { ctx.beginPath(); ctx.moveTo(x, bandTop); ctx.lineTo(x, bandBot); ctx.stroke(); }
      ctx.globalAlpha = 1;

      // Raw readings, everywhere
      ctx.beginPath(); ctx.strokeStyle = muted; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.6;
      samples.forEach((s, i) => { const x = xs(i), y = yOf(s.noisy); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke(); ctx.globalAlpha = 1;

      // The lens shows the true signal
      if (lx > -L && lx < W + L) {
        ctx.save();
        ctx.beginPath(); ctx.rect(lx - L, bandTop, L * 2, bandBot - bandTop); ctx.clip();
        ctx.fillStyle = col('--card'); ctx.globalAlpha = 0.8; ctx.fillRect(lx - L, bandTop, L * 2, bandBot - bandTop); ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.strokeStyle = teal; ctx.lineWidth = 3.2; ctx.lineJoin = 'round';
        samples.forEach((s, i) => { const x = xs(i), y = yOf(s.clean); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.strokeRect(lx - L, bandTop, L * 2, bandBot - bandTop);
      }

      // Patterns: unread ones pulse; the lens opens them; handled ones keep a small tag for a while
      samples.forEach((s, i) => {
        const m = s.mark; if (!m) return;
        const x = xs(i), y = yOf(s.clean);
        const near = Math.abs(x - lx) < L * 0.8 && x > 40 && x < W - 40;
        if (open && open.peek && open.m === m) {            // a revisited card follows its point, and closes when the lens moves off
          open.x = x; place();
          if (Math.abs(x - lx) > L * 1.1 || x < 0) closeCard(null);
        }
        if (near && m.state === 'new' && (!open || open.peek)) { if (open) closeCard(null); openCard(m, x, false); }
        else if (near && (m.state === 'done' || m.state === 'seen') && !open) openCard(m, x, true);
        if (m.state === 'new') {
          const r = 6 + 2.5 * Math.sin(now / 260 + m.id);
          ctx.beginPath(); ctx.arc(x, yOf(s.noisy), r, 0, Math.PI * 2); ctx.strokeStyle = coral; ctx.lineWidth = 2; ctx.stroke();
          return;
        }
        ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fillStyle = m.state === 'open' ? coral : yellow; ctx.fill();
        ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.stroke();
        if (m.state === 'done' && m.result) {
          const age = (now - m.born) / 1000; if (age > 6) return;
          ctx.globalAlpha = age > 5 ? 6 - age : 1;
          ctx.font = `600 ${W < 640 ? 12 : 13}px ${col('--body')}`;
          const text = '✓ ' + m.result, tw = ctx.measureText(text).width, pad = 9, bh = 26;
          const bx = Math.min(Math.max(8, x - tw / 2 - pad), W - tw - pad * 2 - 8), by = bandTop + 8;
          ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x, by + bh); ctx.strokeStyle = ink; ctx.lineWidth = 1.5; ctx.stroke();
          ctx.fillStyle = ink.toLowerCase() === '#13233f' ? '#13233f' : '#000'; ctx.fillRect(bx + 3, by + 3, tw + pad * 2, bh);
          ctx.fillStyle = yellow; ctx.fillRect(bx, by, tw + pad * 2, bh);
          ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.strokeRect(bx, by, tw + pad * 2, bh);
          ctx.fillStyle = '#13233f'; ctx.textBaseline = 'middle'; ctx.fillText(text, bx + pad, by + bh / 2 + 1);
          ctx.globalAlpha = 1;
        }
      });

      if (running && !reduce) requestAnimationFrame(draw);
    }

    function point(e) {
      if (e.target.closest && e.target.closest('.wl-card, button')) return;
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
    function key(e) {
      if (e.key === 'Escape') { open ? closeCard(null) : leave(); }
    }
    enter.addEventListener('click', leave);
    skip.addEventListener('click', leave);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', () => { resize(); place(); if (reduce) draw(performance.now()); });

    resize(); updateCount();
    if (reduce) {
      el.classList.add('acted', 'ready');
      lens.x = W * 0.62; draw(performance.now());
    } else {
      // Bring the way in after a while regardless, so nobody is stuck on the intro.
      setTimeout(() => { if (!el.classList.contains('ready')) el.classList.add('acted', 'ready'); }, 15000);
      requestAnimationFrame(draw);
    }
    el.tabIndex = -1; el.focus({ preventScroll: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
