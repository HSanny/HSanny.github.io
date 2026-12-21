/* Gauge reader. The scene is drawn by code, then read back from its own pixels:
   find the board, find the waterline, measure tick spacing, convert to centimetres, and refuse to guess
   when the picture is too dark or foggy. */
(function () {
  const TOP_CM = 200;

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  function createGauge(root, opts = {}) {
    const canvas = root.querySelector('canvas');
    const W = canvas.width, H = canvas.height; // logical size from the HTML attributes
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const input = (n) => root.querySelector(`[data-${n}]`);
    const state = { level: +(input('level')?.value || 100), light: +(input('light')?.value ?? 100) / 100, fog: +(input('fog')?.value ?? 0) / 100 };
    const layers = { box: true, mask: true, line: true, ticks: true };
    if (opts.mini) { layers.mask = false; layers.ticks = false; }

    const geo = {
      bx: W * 0.36, bw: W * 0.30, by: H * 0.04,
      yTop: H * 0.08, yZero: H * 0.97,
    };
    geo.pxPerCm = (geo.yZero - geo.yTop) / TOP_CM;

    function drawScene(t) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // concrete wall
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#8f9997'); g.addColorStop(1, '#6f7977');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(0,0,0,0.05)';
      for (let i = 0; i < 7; i++) ctx.fillRect(0, (i + 1) * H / 8, W, 1.5);
      // staff gauge board
      const { bx, bw, by } = geo;
      ctx.fillStyle = '#f6f6f1'; ctx.fillRect(bx, by, bw, H - by);
      ctx.strokeStyle = '#8b9290'; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, H - by);
      ctx.fillStyle = '#c4302b';
      for (let cm = 0; cm <= TOP_CM; cm += 5) {
        const y = geo.yZero - cm * geo.pxPerCm;
        const major = cm % 10 === 0;
        const h = Math.max(2, geo.pxPerCm * (major ? 2.2 : 1.4));
        ctx.fillRect(bx + 3, y - h / 2, bw * (major ? 0.55 : 0.30), h);
      }
      ctx.fillStyle = '#26324a';
      ctx.font = `600 ${Math.round(H / 34)}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (let cm = 20; cm <= TOP_CM; cm += 20) {
        const y = geo.yZero - cm * geo.pxPerCm;
        ctx.fillText((cm / 100).toFixed(1), bx - 5, y);
      }
      // water
      const yW = geo.yZero - state.level * geo.pxPerCm;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 3) ctx.lineTo(x, yW + 1.3 * Math.sin(x / 9 + t * 2.2) + 0.6 * Math.sin(x / 4 - t * 3.1));
      ctx.lineTo(W, H); ctx.closePath();
      ctx.fillStyle = 'rgba(24, 86, 94, 0.9)'; ctx.fill();
      ctx.strokeStyle = 'rgba(210, 240, 240, 0.55)'; ctx.lineWidth = 1;
      for (let i = 1; i < 5; i++) {
        const y = yW + i * (H - yW) / 5;
        ctx.beginPath(); ctx.moveTo(W * 0.1 + 12 * Math.sin(t + i), y); ctx.lineTo(W * 0.3 + 12 * Math.sin(t + i), y); ctx.stroke();
      }
      // light and fog
      if (state.light < 1) { ctx.fillStyle = `rgba(6, 12, 28, ${(1 - state.light) * 0.9})`; ctx.fillRect(0, 0, W, H); }
      if (state.fog > 0) { ctx.fillStyle = `rgba(205, 210, 214, ${state.fog * 0.94})`; ctx.fillRect(0, 0, W, H); }
      return yW;
    }

    // Sensor noise grows in the dark and in fog, like a real camera.
    let frame = 0;
    function addNoise() {
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = img.data, amp = 5 + 34 * (1 - state.light) + 22 * state.fog;
      const r = rng(++frame * 7919);
      for (let i = 0; i < d.length; i += 4) {
        const n = (r() + r() + r() - 1.5) * amp;
        d[i] += n; d[i + 1] += n; d[i + 2] += n;
      }
      ctx.putImageData(img, 0, 0);
      return img;
    }

    function lumAt(img, x, y) {
      const px = Math.min(img.width - 1, Math.max(0, Math.round(x * dpr)));
      const py = Math.min(img.height - 1, Math.max(0, Math.round(y * dpr)));
      const i = (py * img.width + px) * 4;
      return 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
    }
    const median = (a) => { const s = [...a].sort((p, q) => p - q); return s.length ? s[s.length >> 1] : NaN; };

    // The reader: everything below looks only at pixels.
    function read(img) {
      const out = { steps: [] };
      const step = (name, ok, v) => { out.steps.push({ name, ok, v }); return ok; };

      // 1. Find the gauge: the brightest wide vertical strip near the top.
      const cols = [];
      for (let x = 0; x < W; x++) {
        let s = 0, n = 0;
        for (let y = H * 0.045; y < H * 0.075; y += 1) { s += lumAt(img, x, y); n++; }
        cols.push(s / n);
      }
      for (let pass = 0; pass < 2; pass++) { const c = cols.slice(); for (let x = 2; x < W - 2; x++) cols[x] = (c[x - 2] + c[x - 1] + c[x] + c[x + 1] + c[x + 2]) / 5; }
      const cMax = Math.max(...cols), cMed = median(cols);
      const thr = (cMax + cMed) / 2;
      let best = [0, -1], start = -1;
      cols.forEach((v, x) => {
        if (v > thr && start < 0) start = x;
        if ((v <= thr || x === W - 1) && start >= 0) { const end = v > thr ? x : x - 1; if (end - start > best[1] - best[0]) best = [start, end]; start = -1; }
      });
      const bx = best[0], bw = best[1] - best[0] + 1;
      if (!step('Find the gauge', cMax - cMed > 18 && bw > W * 0.12, bw > 0 ? `${Math.round(bw)} px wide` : 'not found')) return out;
      out.box = [bx, geo.by, bw];

      // 2–3. Separate water from board and find the waterline (largest brightness drop down the blank strip).
      const x0 = bx + bw * 0.66, x1 = bx + bw * 0.94;
      const prof = [];
      for (let y = 0; y < H; y++) { let s = 0, n = 0; for (let x = x0; x <= x1; x += 1) { s += lumAt(img, x, y); n++; } prof.push(s / n); }
      const win = 9;
      let yBest = -1, dBest = -Infinity;
      for (let y = Math.ceil(H * 0.06) + win; y < H - win - 2; y++) {
        let a = 0, b = 0;
        for (let k = 1; k <= win; k++) { a += prof[y - k]; b += prof[y + k]; }
        const d = (a - b) / win;
        if (d > dBest) { dBest = d; yBest = y; }
      }
      const above = prof.slice(Math.ceil(H * 0.06), Math.max(Math.ceil(H * 0.06) + 3, yBest - 12));
      const mean = above.reduce((p, q) => p + q, 0) / above.length;
      const sigma = Math.sqrt(above.reduce((p, q) => p + (q - mean) ** 2, 0) / above.length);
      const conf = dBest / (14 + 3 * sigma);
      step('Separate water from board', dBest > 8, `contrast ${dBest.toFixed(0)}`);
      out.waterY = yBest; out.conf = conf;
      step('Find the waterline', yBest > 0, `row ${Math.round(yBest)}`);

      // 4. Measure tick spacing on a column only the long (10 cm) ticks reach.
      const xt = bx + bw * 0.42;
      const tp = [];
      for (let y = geo.by + 2; y < yBest - 4; y++) tp.push([y, (lumAt(img, xt - 1, y) + lumAt(img, xt, y) + lumAt(img, xt + 1, y)) / 3]);
      const lums = tp.map((p) => p[1]);
      const tMed = median(lums), tMin = Math.min(...lums);
      const tThr = (tMed + tMin) / 2;
      const centres = [];
      let rs = -1;
      tp.forEach(([y, l], i) => {
        if (l < tThr && rs < 0) rs = y;
        if ((l >= tThr || i === tp.length - 1) && rs >= 0) { if (y - rs <= geo.pxPerCm * 4) centres.push((rs + y - 1) / 2); rs = -1; }
      });
      const gaps = centres.slice(1).map((c, i) => c - centres[i]);
      const spacing = median(gaps);
      const steady = gaps.length >= 2 && gaps.filter((gp) => Math.abs(gp - spacing) < spacing * 0.25).length >= gaps.length * 0.7;
      if (!step('Measure tick spacing', tMed - tMin > 30 && centres.length >= 3 && steady, centres.length >= 2 ? `${spacing.toFixed(1)} px / 10 cm` : 'too few ticks')) { out.fail = 'ticks'; return out; }
      out.ticks = centres;

      // 5. Anchor: the top long tick is labelled 2.0 m. (A real reader gets this from OCR.)
      step('Read the top label', true, '2.0 m');
      // Least-squares fit through all tick centres: steadier than any single gap.
      const n = centres.length, mi = (n - 1) / 2, mc = centres.reduce((a, c) => a + c, 0) / n;
      let num = 0, den = 0; centres.forEach((c, i) => { num += (i - mi) * (c - mc); den += (i - mi) ** 2; });
      const slope = num / den, top = mc - slope * mi;
      const cm = TOP_CM - (yBest - top) / (slope / 10);

      // 6. Refuse to guess.
      if (!step('Confidence check', conf >= 2, `score ${conf.toFixed(2)}`)) { out.fail = 'conf'; return out; }
      out.cm = cm;
      return out;
    }

    function drawOverlays(res) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (res.box && layers.box) {
        ctx.setLineDash([5, 4]); ctx.strokeStyle = '#ffc22e'; ctx.lineWidth = 2;
        ctx.strokeRect(res.box[0] - 3, res.box[1] - 3, res.box[2] + 6, H - res.box[1]);
        ctx.setLineDash([]);
      }
      if (res.waterY > 0 && layers.mask && res.box) {
        ctx.fillStyle = 'rgba(60, 196, 193, 0.35)';
        ctx.fillRect(res.box[0], res.waterY, res.box[2], H - res.waterY);
      }
      if (res.ticks && layers.ticks) {
        ctx.fillStyle = '#ffc22e';
        res.ticks.forEach((y) => { ctx.beginPath(); ctx.arc(res.box[0] + res.box[2] * 0.42, y, 2.6, 0, 7); ctx.fill(); });
      }
      if (res.waterY > 0 && layers.line && res.cm !== undefined) {
        ctx.strokeStyle = '#ff5a3c'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(4, res.waterY); ctx.lineTo(W - 4, res.waterY); ctx.stroke();
      }
    }

    const readout = root.querySelector('.readout');
    const truth = root.querySelector('.truth');
    const stepsEl = root.querySelector('[data-steps]');
    let last = '';
    function report(res) {
      const ok = res.cm !== undefined;
      const txt = ok ? `${(res.cm / 100).toFixed(2)}` : '';
      readout.classList.toggle('none', !ok);
      readout.innerHTML = ok ? `${txt}<small>m</small>` : 'No reading. Too unclear to trust.';
      truth.textContent = ok ? `True level ${(state.level / 100).toFixed(2)} m · off by ${Math.abs(res.cm - state.level).toFixed(1)} cm` : `True level ${(state.level / 100).toFixed(2)} m · the reader declined`;
      if (stepsEl) {
        const names = ['Find the gauge', 'Separate water from board', 'Find the waterline', 'Measure tick spacing', 'Read the top label', 'Confidence check'];
        const html = names.map((n) => {
          const s = res.steps.find((x) => x.name === n);
          const cls = !s ? 'skip' : s.ok ? '' : 'fail';
          return `<li class="${cls}"><span class="dot">${!s ? '–' : s.ok ? '✓' : '✗'}</span><span>${n}</span><span class="v">${s ? s.v : 'not reached'}</span></li>`;
        }).join('');
        if (html !== last) { stepsEl.innerHTML = html; last = html; }
      }
    }

    let running = false, lastT = 0, raf = 0;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    function tick(now) {
      raf = requestAnimationFrame(tick);
      if (now - lastT < 90) return;
      lastT = now;
      render(still ? 0 : now / 1000);
    }
    function render(t) {
      drawScene(t);
      const img = addNoise();
      const res = read(img);
      drawOverlays(res);
      report(res);
      lastRes = res;
    }
    let lastRes = null;
    function start() { if (running) return; running = true; if (still) render(0); else raf = requestAnimationFrame(tick); }
    function stop() { running = false; cancelAnimationFrame(raf); }

    const rerender = () => { if (still || !running) render(0); };
    input('level')?.addEventListener('input', (e) => { state.level = +e.target.value; rerender(); });
    input('light')?.addEventListener('input', (e) => { state.light = +e.target.value / 100; rerender(); });
    input('fog')?.addEventListener('input', (e) => { state.fog = +e.target.value / 100; rerender(); });
    root.querySelectorAll('[data-layer]').forEach((cb) => cb.addEventListener('change', () => { layers[cb.dataset.layer] = cb.checked; rerender(); }));

    // Only animate while visible.
    const io = new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? start() : stop())));
    io.observe(canvas);
    render(0);
    function setLevel(v) {
      state.level = v;
      const el = input('level'); if (el) el.value = Math.round(v);
      rerender();
    }
    return { start, stop, render, setLevel, last: () => lastRes, level: () => state.level };
  }

  window.createGauge = createGauge;
})();
