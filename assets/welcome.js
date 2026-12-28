/* Welcome overlay for the home page.
   A simulated sensor trace drifts across the screen as raw, noisy readings. When the visitor hovers over it,
   the trace holds still and a lens follows the cursor, showing the true signal underneath. Resting the lens on
   a marked point opens a reading card: what it is (a normal event, an anomaly or a sensor error), why, and the
   actions that fit. Taking an action brings in the second half of the line and the way into the site.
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
      <p class="wl-invite"><b>Want to see what the data is saying?</b> ${hover ? 'Move your mouse over the trend' : 'Touch and slide along the trend'} and rest on a marked point to hear what it’s trying to tell you.</p>
      <div class="wl-card" hidden aria-live="polite"></div>
      <div class="wl-foot">
        <span class="wl-count"></span>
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
    const invite = el.querySelector('.wl-invite');
    const enter = el.querySelector('.wl-enter');
    const skip = el.querySelector('.wl-skip');
    const count = el.querySelector('.wl-count');

    // Colours are read once, and again only if the theme changes (reading CSS every frame is slow).
    let C = {};
    const readColours = () => {
      const css = getComputedStyle(root), g = (n) => css.getPropertyValue(n).trim();
      C = { ink: g('--ink'), muted: g('--muted'), teal: g('--teal'), coral: g('--coral'), soft: g('--soft-line'), yellow: g('--yellow'), card: g('--card'), body: g('--body') };
    };
    readColours();
    new MutationObserver(readColours).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', readColours);

    let W = 0, H = 0, dpr = 1, STEP = 4, bandTop = 0, bandBot = 0;
    let samples = [], t = 0, cooldown = 40, anomId = 0, kindIdx = Math.floor(Math.random() * KINDS.length);
    let read = 0, acted = 0, open = null;
    const lens = { x: 0, y: 0, on: false, still: 0, moved: 0 };
    let offset = 0, running = true, last = performance.now();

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
        cooldown = 70 + Math.random() * 40;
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
      bandTop = el.querySelector('.wl-invite').getBoundingClientRect().bottom - er.top + 14;
      bandBot = el.querySelector('.wl-foot').getBoundingClientRect().top - er.top - 14;
      if (bandBot - bandTop < 150) { bandTop = H * 0.5; bandBot = H * 0.82; }
    }
    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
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
    const LENS = () => Math.max(70, Math.min(120, W * 0.08));
    const xs = (i) => i * STEP - offset;

    function updateCount() {
      count.textContent = read ? `${read} ${read === 1 ? 'signal' : 'signals'} read · ${acted} ${acted === 1 ? 'action' : 'actions'} taken` : '';
    }

    // ----- the reading card -----
    function openCard(m, x) {
      const c = CASES[m.kind];
      const seen = m.state !== 'new';
      if (!seen) { m.state = 'seen'; read++; updateCount(); }
      open = { m, x };
      const past = m.result ? `<p class="wl-done">✓ Action taken: ${m.result}</p>` : '';
      card.className = `wl-card ${c.type}`;
      card.innerHTML = `
        <div class="wl-card-head"><span class="wl-tag">${c.label}</span><button class="wl-x" type="button" aria-label="Close">×</button></div>
        <h2>${c.title}</h2>
        <p>${c.why}</p>
        ${past}
        <p class="wl-sug">${m.result ? 'Choose a different action' : 'Suggested action'}</p>
        <div class="wl-acts">${c.actions.map((a, i) => `<button type="button" class="${i ? '' : 'best'}" data-i="${i}">${a.do}</button>`).join('')}</div>`;
      card.hidden = false;
      place();
      card.querySelectorAll('.wl-acts button').forEach((b) => b.addEventListener('click', () => choose(+b.dataset.i)));
      card.querySelector('.wl-x').addEventListener('click', closeCard);
    }
    function place() {
      if (!open) return;
      // Beside the lens, on the side with more room; on narrow screens, across the top of the chart.
      const cw = card.offsetWidth, ch = card.offsetHeight, L = LENS();
      let left = W < 760 ? (W - cw) / 2 : open.x < W / 2 ? open.x + L + 18 : open.x - L - 18 - cw;
      left = Math.min(Math.max(12, left), W - cw - 12);
      const top = Math.max(12, Math.min(W < 760 ? bandTop - 8 : bandTop, H - ch - 12));
      card.style.left = left + 'px'; card.style.top = top + 'px';
    }
    function choose(i) {
      if (!open) return;
      const m = open.m, a = CASES[m.kind].actions[i];
      m.result = a.done; m.born = performance.now(); acted++; updateCount();
      card.querySelector('.wl-done')?.remove(); card.querySelector('.wl-sug')?.remove();
      card.querySelector('.wl-acts').outerHTML = `<p class="wl-done">✓ ${a.done}</p>`;
      if (acted === 1) { el.classList.add('acted'); setTimeout(() => el.classList.add('ready'), 700); }
      setTimeout(() => { if (open && open.m === m) closeCard(); }, 1600);
    }
    function closeCard() { cancelClose(); open = null; card.hidden = true; overCard = false; }
    // Leaving the point doesn't close the card at once: the visitor may be on the way to its buttons.
    // It closes after a short grace period, unless the pointer reaches the card or comes back.
    let closeTimer = 0, overCard = false;
    function scheduleClose() {
      if (closeTimer || !open) return;
      closeTimer = setTimeout(() => { closeTimer = 0; if (!overCard) { closeCard(); dirty = true; } }, 900);
    }
    function cancelClose() { clearTimeout(closeTimer); closeTimer = 0; }
    card.addEventListener('pointerenter', () => { overCard = true; cancelClose(); });
    card.addEventListener('pointerleave', () => { overCard = false; scheduleClose(); });

    // ----- drawing -----
    let dirty = true;
    function draw(now) {
      const dt = Math.min(64, now - last); last = now;
      // The trace drifts only while nobody is reading it.
      if (!reduce && !lens.on && !open) {
        offset += dt * 0.04;
        while (offset >= STEP) { offset -= STEP; samples.shift(); samples.push(sample()); }
        dirty = true;
      }
      // Resting the lens on a point for a moment opens its card.
      if (lens.on && !open && now - lens.moved > 450) {
        const L = LENS();
        let best = null, bd = 1e9;
        samples.forEach((s, i) => { if (s.mark) { const d = Math.abs(xs(i) - lens.x); if (d < L * 0.75 && d < bd) { bd = d; best = { m: s.mark, x: xs(i) }; } } });
        if (best) { openCard(best.m, best.x); dirty = true; }
      }
      const pulsing = samples.some((s) => s.mark && s.mark.state === 'new');
      if (dirty || pulsing) render(now);
      dirty = false;
      if (running && !reduce) requestAnimationFrame(draw);
    }

    function render(now) {
      ctx.clearRect(0, 0, W, H);
      const my = midY(), A = amp(), L = LENS(), lx = open ? open.x : lens.x;
      const yOf = (v) => my - v * A;

      ctx.strokeStyle = C.soft; ctx.lineWidth = 1; ctx.globalAlpha = 0.55;
      ctx.beginPath();
      for (let k = -2; k <= 2; k++) { ctx.moveTo(0, my + k * A * 0.8); ctx.lineTo(W, my + k * A * 0.8); }
      for (let x = -offset; x < W; x += STEP * 25) { ctx.moveTo(x, bandTop); ctx.lineTo(x, bandBot); }
      ctx.stroke(); ctx.globalAlpha = 1;

      ctx.beginPath(); ctx.strokeStyle = C.muted; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.6;
      samples.forEach((s, i) => { const x = xs(i), y = yOf(s.noisy); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke(); ctx.globalAlpha = 1;

      // The lens shows the true signal, only while the visitor is on the trend
      if (lens.on || open) {
        ctx.save();
        ctx.beginPath(); ctx.rect(lx - L, bandTop, L * 2, bandBot - bandTop); ctx.clip();
        ctx.fillStyle = C.card; ctx.globalAlpha = 0.85; ctx.fillRect(lx - L, bandTop, L * 2, bandBot - bandTop); ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.strokeStyle = C.teal; ctx.lineWidth = 3.2; ctx.lineJoin = 'round';
        samples.forEach((s, i) => { const x = xs(i), y = yOf(s.clean); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.strokeRect(lx - L, bandTop, L * 2, bandBot - bandTop);
      }

      // Marked points: new ones pulse; read ones are yellow, and the open one is coral
      samples.forEach((s, i) => {
        const m = s.mark; if (!m) return;
        const x = xs(i);
        if (x < -10 || x > W + 10) return;
        if (m.state === 'new') {
          const r = 6 + 2.5 * Math.sin(now / 260 + m.id);
          ctx.beginPath(); ctx.arc(x, yOf(s.noisy), r, 0, Math.PI * 2); ctx.strokeStyle = C.coral; ctx.lineWidth = 2; ctx.stroke();
          return;
        }
        ctx.beginPath(); ctx.arc(x, yOf(s.clean), 6, 0, Math.PI * 2);
        ctx.fillStyle = open && open.m === m ? C.coral : C.yellow; ctx.fill();
        ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.stroke();
      });
    }

    // ----- input -----
    function point(e) {
      const p = e.touches ? e.touches[0] : e;
      if (!p) return;
      if (e.target.closest && e.target.closest('.wl-card, button')) return;
      const er = el.getBoundingClientRect(), y = p.clientY - er.top;
      const onTrend = y > bandTop - 10 && y < bandBot + 10;
      const wasOn = lens.on;
      lens.on = onTrend;
      if (onTrend) {
        if (Math.abs(p.clientX - lens.x) > 2) lens.moved = performance.now();
        lens.x = p.clientX;
        invite.classList.add('used');
        if (open) { if (Math.abs(open.x - lens.x) > LENS() * 0.9) scheduleClose(); else cancelClose(); }
      } else if (open) scheduleClose();
      dirty = true;
      if (reduce) render(performance.now());
    }
    el.addEventListener('pointermove', point);
    el.addEventListener('pointerdown', point);
    el.addEventListener('touchmove', point, { passive: true });
    el.addEventListener('pointerleave', () => { lens.on = false; dirty = true; });

    function leave() {
      if (!running) return;
      el.classList.add('leaving');
      setTimeout(() => {
        running = false; el.remove(); root.classList.remove('wl');
        document.removeEventListener('keydown', key);
        const h = document.querySelector('main h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
      }, reduce ? 0 : 760);
    }
    function key(e) { if (e.key === 'Escape') { open ? closeCard() : leave(); } }
    enter.addEventListener('click', leave);
    skip.addEventListener('click', leave);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', () => { resize(); place(); dirty = true; if (reduce) render(performance.now()); });
    document.fonts?.ready.then(() => { band(); dirty = true; });

    resize(); updateCount();
    if (reduce) { el.classList.add('acted', 'ready'); render(performance.now()); }
    else {
      // Bring the way in after a while regardless, so nobody is stuck on the intro.
      setTimeout(() => el.classList.add('acted', 'ready'), 12000);
      requestAnimationFrame(draw);
    }
    el.tabIndex = -1; el.focus({ preventScroll: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
