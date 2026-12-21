/* The hero carton: a flat dieline printed with facts about me that folds into a box.
   Geometry (unscaled px): glue 28, depth 100, width 190, height 250, tuck 24. */
(function () {
  const G = 28, D = 100, W = 190, H = 250, T = 24;
  const FX = 36 + G + D, FY = 30 + T + D;           // front face top-left: 164, 154
  const CX = FX + W / 2, CY = FY + H / 2;           // box centre in the flat sheet

  // EAN-13 from a restricted-circulation prefix (20–29), so it can't be a real product's code.
  function ean13(d12) {
    const s = d12.split('').map(Number);
    const sum = s.reduce((a, n, i) => a + n * (i % 2 ? 3 : 1), 0);
    const digits = d12 + ((10 - (sum % 10)) % 10);
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
    const R = L.map((c) => c.replace(/./g, (b) => (b === '0' ? '1' : '0')));
    const Gc = R.map((c) => c.split('').reverse().join(''));
    const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'][+digits[0]];
    let bits = '101';
    for (let i = 1; i <= 6; i++) bits += (PAR[i - 1] === 'L' ? L : Gc)[+digits[i]];
    bits += '01010';
    for (let i = 7; i <= 12; i++) bits += R[+digits[i]];
    bits += '101';
    return { digits, bits };
  }

  function drawBarcode(svg) {
    const { digits, bits } = ean13('202612210001');
    let x = 9, rects = '';
    [...bits].forEach((b, i) => {
      const guard = i < 3 || (i >= 45 && i < 50) || i >= 92;
      if (b === '1') rects += `<rect x="${x}" y="0" width="1" height="${guard ? 34 : 30}"/>`;
      x += 1;
    });
    const t = (str, at) => `<text x="${at}" y="39" font-size="6.5" text-anchor="middle">${str}</text>`;
    svg.innerHTML = `<g fill="#13233f">${rects}</g><g fill="#13233f" font-family="IBM Plex Mono, monospace">${t(digits[0], 4)}${t(digits.slice(1, 7), 33)}${t(digits.slice(7), 79)}</g>`;
  }

  function drawNotes(svg) {
    const dash = 'stroke-dasharray="4 3"';
    const cut = `M64,154 L164,154 L164,54 L172,32 Q174,30 178,30 L340,30 Q344,30 346,32 L354,54 L354,154 L454,154 L644,154 L644,404 L644,500 Q644,504 640,504 L458,504 Q454,504 454,500 L454,404 L354,404 L164,404 L64,404 L36,392 L36,166 Z`;
    const folds = ['M64,154 V404', 'M164,154 V404', 'M354,154 V404', 'M454,154 V404', 'M164,154 H354', 'M164,54 H354', 'M454,404 H644'];
    const crop = (x, y, dx, dy) => `<path d="M${x + dx * 6},${y} h${dx * 14} M${x},${y + dy * 6} v${dy * 14}"/>`;
    const dim = (x1, x2, y, label) => `<path d="M${x1},${y} H${x2} M${x1},${y - 4} v8 M${x2},${y - 4} v8"/><text x="${(x1 + x2) / 2}" y="${y - 5}" text-anchor="middle">${label}</text>`;
    const chips = [['#13233f', 'ink'], ['#0e8384', 'water'], ['#ffc22e', 'signal'], ['#e5482f', 'alarm']]
      .map(([c, n], i) => `<rect x="${470 + i * 46}" y="518" width="12" height="12" fill="${c}"/><text x="${485 + i * 46}" y="528">${n}</text>`).join('');
    svg.innerHTML = `
      <path d="${cut}" fill="none" stroke="#13233f" stroke-width="1.1"/>
      <g fill="none" stroke="#13233f" stroke-width="0.9" ${dash} opacity=".75">${folds.map((d) => `<path d="${d}"/>`).join('')}</g>
      <g fill="none" stroke="#9a7b3a" stroke-width="0.8">${crop(22, 18, -1, -1)}${crop(658, 18, 1, -1)}${crop(22, 516, -1, 1)}${crop(658, 516, 1, 1)}</g>
      <g fill="none" stroke="#9a7b3a" stroke-width="0.8" font-size="9" font-family="IBM Plex Sans, sans-serif">
        ${dim(164, 354, 12, 'W')}${dim(354, 454, 140, 'D')}
        <path d="M660,154 V404 M656,154 h8 M656,404 h8"/>
      </g>
      <g fill="#9a7b3a" font-size="9" font-family="IBM Plex Sans, sans-serif">
        <text x="666" y="283">H</text>
        <circle cx="663" cy="34" r="6" fill="none" stroke="#9a7b3a" stroke-width=".8"/><path d="M653,34 h20 M663,24 v20" stroke="#9a7b3a" stroke-width=".8"/>
        <path d="M36,524 h20" stroke="#13233f" stroke-width="1.1"/><text x="61" y="527">cut</text>
        <path d="M86,524 h20" stroke="#13233f" stroke-width=".9" ${dash}/><text x="111" y="527">fold</text>
        <text x="140" y="527">· proof 01, Dec 2026</text>
        ${chips}
      </g>`;
  }

  function init(stage) {
    const scaleEl = stage.querySelector('.carton-scale');
    const world = stage.querySelector('.carton-world');
    const foldBtn = stage.querySelector('[data-fold]');
    const turns = stage.querySelector('[data-turns]');
    const hint = stage.querySelector('[data-hint]');
    const spinBtn = stage.querySelector('[data-spin]');
    drawNotes(stage.querySelector('.dieline-notes'));
    drawBarcode(stage.querySelector('.barcode'));

    let folded = false, rx = -14, ry = -32, rz = 0;
    let auto = true; // free tumbling until the visitor takes over
    // Outward normal of each closed face, in the front face's frame. A face turned away from the
    // viewer gets .away so it can't catch the pointer meant for the face in front of it.
    const NORMAL = { front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0], top: [0, -1, 0], bottom: [0, 1, 0] };
    const faces = [...stage.querySelectorAll('.face[data-face]')];
    function markFacing() {
      const m = new DOMMatrix().rotateAxisAngleSelf(1, 0, 0, rx).rotateAxisAngleSelf(0, 1, 0, ry).rotateAxisAngleSelf(0, 0, 1, rz);
      for (const f of faces) {
        const n = NORMAL[f.dataset.face];
        f.classList.toggle('away', folded && (!n || m.transformPoint(new DOMPoint(n[0], n[1], n[2], 0)).z < 0.02));
      }
    }
    const apply = () => {
      world.style.setProperty('--rx', rx + 'deg');
      world.style.setProperty('--ry', ry + 'deg');
      world.style.setProperty('--rz', rz + 'deg');
      markFacing();
    };
    function setAuto(a) {
      auto = a;
      spinBtn.textContent = a ? 'Stop spinning' : 'Spin again';
      spinBtn.setAttribute('aria-pressed', String(!a));
      hint.textContent = a ? 'Hover to pause it, or grab it to turn it yourself.' : 'Manual: drag to turn it any way you like.';
    }
    function layout() {
      const cw = stage.clientWidth;
      const sFlat = Math.min(1, cw / 680);
      const sFold = Math.min(1.6, cw / 360);
      const s = folded ? sFold : sFlat;
      const hh = folded ? Math.max(540 * sFlat, 450 * sFold) : 540 * sFlat;
      scaleEl.style.zoom = s;
      stage.style.setProperty('--stage-h', hh + 'px');
      const tx = folded ? cw / (2 * s) - CX : (cw / s - 680) / 2;
      const ty = folded ? hh / (2 * s) - CY : 0;
      world.style.setProperty('--tx', tx + 'px');
      world.style.setProperty('--ty', ty + 'px');
      scaleEl.style.perspectiveOrigin = `${CX + tx}px ${CY + ty}px`;
    }
    function setFolded(f) {
      folded = f;
      stage.classList.toggle('is-folded', f);
      foldBtn.textContent = f ? 'Unfold it' : 'Fold it';
      turns.hidden = !f; spinBtn.hidden = !f;
      if (f) { rx = -14; ry = -32; rz = 0; apply(); setAuto(auto); }
      else { hint.textContent = 'Solid lines are cuts, dashed lines are folds.'; markFacing(); }
      layout();
    }
    foldBtn.addEventListener('click', () => setFolded(!folded));
    turns.addEventListener('click', (e) => {
      const b = e.target.closest('[data-turn]'); if (!b) return;
      const near = (v, base) => base + 360 * Math.round((v - base) / 360); // the nearest way round, not several spins
      ry = near(ry, { front: 0, right: -90, back: -180, left: 90 }[b.dataset.turn]);
      rx = near(rx, -8); rz = near(rz, 0);
      pauseUntil = performance.now() + 5000; apply();
    });

    // Drag to turn (folded only).
    let drag = null;
    stage.addEventListener('pointerdown', (e) => {
      if (!folded || e.target.closest('button, a')) return;
      drag = { x: e.clientX, y: e.clientY, rx, ry };
      if (auto) setAuto(false); // grabbing it switches to manual
      world.classList.add('dragging');
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener('pointermove', (e) => {
      if (!drag) return;
      ry = drag.ry + (e.clientX - drag.x) * 0.45;
      rx = drag.rx - (e.clientY - drag.y) * 0.45; // free all the way round, top and bottom too
      apply();
    });
    const end = () => { drag = null; world.classList.remove('dragging'); };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);

    // It turns slowly by itself. Hovering stops it so the visitor can read or drag it;
    // it starts again a moment after the pointer leaves.
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let hovering = false, resumeTimer = 0, pauseUntil = 0, lastT = 0;
    stage.querySelector('.carton-scale').addEventListener('pointerenter', () => { hovering = true; clearTimeout(resumeTimer); });
    stage.querySelector('.carton-scale').addEventListener('pointerleave', () => { clearTimeout(resumeTimer); resumeTimer = setTimeout(() => (hovering = false), 1200); });
    function spin(t) {
      const dt = lastT ? Math.min(50, t - lastT) : 16; lastT = t;
      const on = folded && auto && !hovering && !drag && !calm && !document.hidden && t > pauseUntil;
      world.classList.toggle('spinning', on);
      if (on) { ry -= dt * 0.016; rx += dt * 0.011; rz += dt * 0.005; apply(); } // tumbling on all three axes
      requestAnimationFrame(spin);
    }
    requestAnimationFrame(spin);

    spinBtn.addEventListener('click', () => { setAuto(!auto); hovering = false; pauseUntil = 0; });

    // The quality seal can be turned by hand to read the words around its edge (without turning the box).
    const seal = stage.querySelector('.sticker');
    let sealAng = -6, sealDrag = null;
    seal.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const r = seal.getBoundingClientRect(), c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      sealDrag = { c, a0: Math.atan2(e.clientY - c.y, e.clientX - c.x), start: sealAng };
      seal.setPointerCapture(e.pointerId); seal.classList.add('turning');
    });
    seal.addEventListener('pointermove', (e) => {
      if (!sealDrag) return;
      const a = Math.atan2(e.clientY - sealDrag.c.y, e.clientX - sealDrag.c.x);
      sealAng = sealDrag.start + ((a - sealDrag.a0) * 180) / Math.PI;
      seal.style.transform = `rotate(${sealAng}deg)`;
    });
    const sealEnd = () => { sealDrag = null; seal.classList.remove('turning'); };
    seal.addEventListener('pointerup', sealEnd);
    seal.addEventListener('pointercancel', sealEnd);
    if (calm) setAuto(false);

    // The top flap opens the demos.
    stage.querySelector('[data-face="top"]').addEventListener('click', () => { if (folded) document.querySelector('#demos').scrollIntoView(); });

    apply();
    // Start folded, without playing the fold animation on page load.
    stage.classList.add('no-anim');
    setFolded(true);
    requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.remove('no-anim')));
    new ResizeObserver(layout).observe(stage);
  }

  window.initCarton = init;
})();
