/* Motion analyser, browser edition. COCO-SSD (TensorFlow.js) finds objects; this file tracks them between
   frames, counts crossings of a line the visitor can drag, and times how long each object stays in view. */
(function () {
  const LIBS = [
    'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js',
    'https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js',
  ];
  const loadScript = (src) => new Promise((ok, fail) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => fail(new Error('Could not load ' + src)); document.head.appendChild(s); });

  function init(root) {
    const viewer = root.querySelector('[data-viewer]');
    const drop = root.querySelector('[data-drop]');
    const canvas = root.querySelector('[data-canvas]');
    const ctx = canvas.getContext('2d');
    const status = root.querySelector('[data-status]');
    const countsEl = root.querySelector('[data-counts]');
    const nowEl = root.querySelector('[data-now]');
    const fileIn = root.querySelector('[data-file]');
    const camBtn = root.querySelector('[data-cam]');

    let model = null, loading = null;
    let source = null, video = null, stream = null, raf = 0, busy = false;
    let dets = [], tracks = [], nextId = 1, counts = { in: 0, out: 0 };
    const line = { a: { x: 0.5, y: 0.15 }, b: { x: 0.5, y: 0.85 } };
    let drag = null;

    const say = (t) => (status.textContent = t);
    function loadModel() {
      if (model) return Promise.resolve(model);
      if (!loading) {
        say('Loading the detector (about 5 MB, once)…');
        loading = LIBS.reduce((p, src) => p.then(() => loadScript(src)), Promise.resolve())
          .then(() => window.cocoSsd.load({ base: 'lite_mobilenet_v2' }))
          .then((m) => { model = m; say('Detector ready. Everything runs on your device.'); return m; })
          .catch((e) => { loading = null; say('The detector could not load here. Check your connection, or try the live site.'); throw e; });
      }
      return loading;
    }

    function stopSource() {
      cancelAnimationFrame(raf);
      if (video) { video.pause(); if (video.src) URL.revokeObjectURL(video.src); video = null; }
      if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; camBtn.textContent = 'Use camera'; }
      dets = []; tracks = []; counts = { in: 0, out: 0 }; nextId = 1;
    }

    function fitCanvas(w, h) {
      const scale = Math.min(1, 960 / w);
      canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
      canvas.hidden = false; drop.hidden = true;
    }

    // ----- tracking -----
    const side = (p) => Math.sign((line.b.x - line.a.x) * (p.y - line.a.y) - (line.b.y - line.a.y) * (p.x - line.a.x));
    const withinSegment = (p) => {
      const dx = line.b.x - line.a.x, dy = line.b.y - line.a.y;
      const t = ((p.x - line.a.x) * dx + (p.y - line.a.y) * dy) / (dx * dx + dy * dy || 1);
      return t >= -0.05 && t <= 1.05;
    };
    function updateTracks(found, now) {
      const W = canvas.width, H = canvas.height;
      const pts = found.filter((d) => d.score > 0.5).map((d) => ({ d, x: (d.bbox[0] + d.bbox[2] / 2) / W, y: (d.bbox[1] + d.bbox[3] / 2) / H }));
      const used = new Set();
      pts.forEach((p) => {
        let best = null, bd = 0.15;
        tracks.forEach((t) => { if (used.has(t) || t.cls !== p.d.class) return; const dd = Math.hypot(t.x - p.x, t.y - p.y); if (dd < bd) { bd = dd; best = t; } });
        if (best) {
          used.add(best);
          const s = side(p);
          if (best.side && s && s !== best.side && withinSegment(p)) { if (s > 0) counts.in++; else counts.out++; best.flash = now; }
          Object.assign(best, { x: p.x, y: p.y, box: p.d.bbox, last: now, side: s || best.side });
        } else {
          const t = { id: nextId++, cls: p.d.class, x: p.x, y: p.y, box: p.d.bbox, first: now, last: now, side: side(p) };
          tracks.push(t); used.add(t);
        }
      });
      tracks = tracks.filter((t) => now - t.last < 1200);
    }

    // ----- drawing -----
    function draw(frameSrc, now) {
      const W = canvas.width, H = canvas.height;
      ctx.drawImage(frameSrc, 0, 0, W, H);
      ctx.lineWidth = Math.max(2, W / 320);
      ctx.font = `600 ${Math.max(12, W / 50)}px "IBM Plex Sans", sans-serif`;
      const list = source === 'image' ? dets.filter((d) => d.score > 0.5).map((d, i) => ({ box: d.bbox, label: `${d.class} ${(d.score * 100).toFixed(0)}%`, key: i })) : tracks.map((t) => ({ box: t.box, label: `${t.cls} #${t.id} · ${((now - t.first) / 1000).toFixed(1)} s`, flash: t.flash && now - t.flash < 500 }));
      list.forEach((o) => {
        const [x, y, w, h] = o.box;
        ctx.strokeStyle = o.flash ? '#ff5a3c' : '#ffc22e';
        ctx.strokeRect(x, y, w, h);
        const tw = ctx.measureText(o.label).width + 10, th = Math.max(18, W / 40);
        ctx.fillStyle = o.flash ? '#ff5a3c' : '#ffc22e';
        ctx.fillRect(x, Math.max(0, y - th), tw, th);
        ctx.fillStyle = '#13233f'; ctx.fillText(o.label, x + 5, Math.max(th - 5, y - 5));
      });
      if (source !== 'image') {
        const A = { x: line.a.x * W, y: line.a.y * H }, B = { x: line.b.x * W, y: line.b.y * H };
        ctx.strokeStyle = '#ffc22e'; ctx.lineWidth = Math.max(4, W / 160);
        ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
        [A, B].forEach((p) => { ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(9, W / 70), 0, 7); ctx.fillStyle = '#ffc22e'; ctx.fill(); ctx.strokeStyle = '#13233f'; ctx.lineWidth = 2; ctx.stroke(); });
        // "in" arrow on the positive side
        const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, nx = -(B.y - A.y), ny = B.x - A.x, nl = Math.hypot(nx, ny) || 1;
        ctx.fillStyle = '#ffc22e'; ctx.font = `700 ${Math.max(13, W / 45)}px "IBM Plex Sans", sans-serif`;
        ctx.fillText('in →', mx + (nx / nl) * 18 - 10, my + (ny / nl) * 18);
      }
    }

    function renderCounts() {
      countsEl.innerHTML = source === 'image' ? '<div class="count-row muted"><span>Counting needs a video or the camera</span></div>' : `<div class="count-row"><span>In</span><b>${counts.in}</b></div><div class="count-row"><span>Out</span><b>${counts.out}</b></div>`;
      const by = {};
      (source === 'image' ? dets.filter((d) => d.score > 0.5).map((d) => d.class) : tracks.map((t) => t.cls)).forEach((c) => (by[c] = (by[c] || 0) + 1));
      const rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
      nowEl.innerHTML = rows.length ? rows.map(([c, n]) => `<div class="count-row"><span>${c}</span><b>${n}</b></div>`).join('') : '<div class="count-row muted"><span>Nothing found</span></div>';
    }

    // ----- sources -----
    async function useImage(file) {
      stopSource(); source = 'image';
      const img = new Image();
      img.src = URL.createObjectURL(file);
      await img.decode();
      fitCanvas(img.naturalWidth, img.naturalHeight);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const m = await loadModel();
      say('Looking…');
      dets = await m.detect(canvas, 40);
      draw(img, performance.now()); renderCounts();
      say(`Found ${dets.filter((d) => d.score > 0.5).length} objects.${file.type === 'image/gif' ? ' GIFs are read as a still: use MP4 for motion.' : ''}`);
      URL.revokeObjectURL(img.src);
    }
    function loop() {
      raf = requestAnimationFrame(loop);
      if (!video || video.readyState < 2) return;
      const now = performance.now();
      if (!busy && model) {
        busy = true;
        model.detect(video, 30).then((d) => { dets = d; updateTracks(d.map((x) => ({ ...x, bbox: x.bbox.map((v, i) => v * (i % 2 ? canvas.height / video.videoHeight : canvas.width / video.videoWidth)) })), performance.now()); renderCounts(); busy = false; }).catch(() => (busy = false));
      }
      draw(video, now);
    }
    async function useVideo(srcObj, isCam) {
      stopSource(); source = isCam ? 'camera' : 'video';
      video = document.createElement('video');
      video.muted = true; video.playsInline = true; video.loop = !isCam;
      if (isCam) video.srcObject = srcObj; else video.src = URL.createObjectURL(srcObj);
      await video.play();
      fitCanvas(video.videoWidth, video.videoHeight);
      renderCounts();
      await loadModel();
      say(isCam ? 'Camera on. Drag the line\'s ends to where people walk past.' : 'Playing on a loop. Drag the line\'s ends to move it.');
      loop();
    }

    function handle(file) {
      if (!file) return;
      if (file.type.startsWith('video/')) useVideo(file, false).catch(() => say('That video could not be played here. Try an MP4.'));
      else if (file.type.startsWith('image/')) useImage(file).catch(() => say('That image could not be read.'));
      else say('Please choose a photo or a video.');
    }
    fileIn.addEventListener('change', () => handle(fileIn.files[0]));
    ['dragenter', 'dragover'].forEach((ev) => viewer.addEventListener(ev, (e) => { e.preventDefault(); viewer.classList.add('dragover'); }));
    ['dragleave', 'drop'].forEach((ev) => viewer.addEventListener(ev, (e) => { e.preventDefault(); viewer.classList.remove('dragover'); }));
    viewer.addEventListener('drop', (e) => handle(e.dataTransfer.files[0]));
    camBtn.addEventListener('click', async () => {
      if (stream) { stopSource(); canvas.hidden = true; drop.hidden = false; say('Camera off.'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        camBtn.textContent = 'Stop camera';
        await useVideo(stream, true);
      } catch (e) { stream = null; say('No camera access. Allow it in your browser, or upload a video instead.'); }
    });

    // ----- dragging the line -----
    const toNorm = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
    canvas.addEventListener('pointerdown', (e) => {
      if (source === 'image') return;
      const p = toNorm(e), r = canvas.getBoundingClientRect(), tol = 28 / r.width;
      drag = ['a', 'b'].find((k) => Math.hypot(line[k].x - p.x, (line[k].y - p.y) * (r.height / r.width)) < tol) || null;
      if (drag) canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => { if (!drag) return; const p = toNorm(e); line[drag] = { x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) }; tracks.forEach((t) => (t.side = side(t))); });
    canvas.addEventListener('pointerup', () => (drag = null));

    return { stop: stopSource };
  }

  window.initMotion = init;
})();
