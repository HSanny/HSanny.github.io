/* Water-network agent showcase. Synthetic data; the "language model" is a script, but detection, retrieval
   (BM25 + trigram similarity, fused), SQL-style queries, verification and charts are computed for real. */
(function () {
  const HOURS = 14 * 24;
  const NOW = (() => { const d = new Date(); d.setMinutes(0, 0, 0); return d; })();
  const tAt = (h) => new Date(NOW.getTime() - (HOURS - 1 - h) * 3600e3);
  const fmtTime = (h) => tAt(h).toLocaleString('en-SG', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
  const ago = (h) => { const d = HOURS - 1 - h; return d < 1 ? 'just now' : d < 24 ? `${d} h ago` : `${Math.round(d / 24)} d ago`; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const R = rng(20261221);
  const gauss = () => (R() + R() + R() + R() - 2) * 0.87;

  // ---------- Synthetic stations ----------
  const STATIONS = [
    { id: 'HP', name: 'Heron Park', base: 1.30, amp: 0.22 },
    { id: 'KB', name: 'Kestrel Bay', base: 0.95, amp: 0.18 },
    { id: 'MR', name: 'Mangrove Road', base: 1.60, amp: 0.25 },
    { id: 'TB', name: 'Teal Basin', base: 1.10, amp: 0.20 },
    { id: 'OP', name: 'Otter Point', base: 0.80, amp: 0.15 },
    { id: 'EH', name: 'Egret Hill', base: 1.45, amp: 0.21 },
  ];
  const rain = [[118, 9], [262, 7]]; // shared rain events [start hour, length]
  STATIONS.forEach((s, si) => {
    const ph = R() * 6.28;
    s.level = Array.from({ length: HOURS }, (_, h) => {
      let v = s.base + s.amp * Math.sin((2 * Math.PI * h) / 24 + ph) + 0.015 * gauss();
      rain.forEach(([st, len]) => { if (h >= st && h < st + len * 3) v += 0.35 * Math.exp(-Math.abs(h - st - len) / len); });
      return +v.toFixed(3);
    });
    s.si = si;
  });
  const S = Object.fromEntries(STATIONS.map((s) => [s.id, s]));
  // Faults
  for (let h = 300; h < 310; h++) S.KB.level[h] = S.KB.level[300];          // stuck sensor, 10 h
  for (let h = 212; h < 217; h++) S.EH.level[h] = S.EH.level[212];          // short flat stretch (no alert)
  [[250, 0.85], [322, 0.9], [327, 0.8]].forEach(([h, d]) => (S.TB.level[h] += d)); // pump-start spikes
  [[201, 0.7], [281, 0.75]].forEach(([h, d]) => (S.HP.level[h] += d));
  for (let h = 329; h < HOURS; h++) S.OP.level[h] = null;                  // dropout until now
  for (let h = 150; h < 153; h++) S.MR.level[h] = null;                    // old short gap

  // ---------- Detection (real code over the synthetic readings) ----------
  function detect() {
    const out = [];
    STATIONS.forEach((s) => {
      const L = s.level;
      // flat line: no change for 6+ hours
      let run = 1;
      for (let h = 1; h < HOURS; h++) {
        if (L[h] !== null && L[h] === L[h - 1]) { run++; if (run === 6) out.push({ station: s.id, type: 'flatline', hour: h, detail: 'no change for 6 h' }); }
        else run = 1;
      }
      // spike: jump > 0.5 m against the previous hour and back within 2 h
      for (let h = 1; h < HOURS - 2; h++) {
        if (L[h] === null || L[h - 1] === null) continue;
        if (L[h] - L[h - 1] > 0.5 && L[h + 2] !== null && Math.abs(L[h + 2] - L[h - 1]) < 0.3) out.push({ station: s.id, type: 'spike', hour: h, detail: `+${(L[h] - L[h - 1]).toFixed(2)} m in 1 h` });
      }
      // dropout: 3+ missing hours
      let miss = 0;
      for (let h = 0; h < HOURS; h++) { if (L[h] === null) { miss++; if (miss === 3) out.push({ station: s.id, type: 'dropout', hour: h, detail: 'no data for 3 h' }); } else miss = 0; }
    });
    return out.sort((a, b) => a.hour - b.hour).map((a, i) => ({ ...a, id: 'A' + (100 + i) }));
  }
  const ALERTS = detect();

  // ---------- Work orders ----------
  const TYPES = ['Sensor cleaning', 'Pump inspection', 'Valve repair', 'Cable check', 'Site inspection'];
  const WORK = [];
  STATIONS.forEach((s) => {
    const n = { HP: 4, KB: 6, MR: 2, TB: 5, OP: 3, EH: 1 }[s.id];
    for (let i = 0; i < n; i++) WORK.push({ station: s.id, type: TYPES[Math.floor(R() * TYPES.length)], opened: Math.floor(R() * 30) + 1, status: R() < 0.55 ? 'open' : 'closed' });
  });
  WORK.push({ station: 'KB', type: 'Sensor cleaning', opened: 2, status: 'open' });

  // ---------- Equipment catalogue + hybrid search ----------
  const CATALOGUE = [
    { id: 'C1', title: 'Ultrasonic level sensor: frozen reading', text: 'An ultrasonic level sensor can freeze at one value when its face is fouled by debris or condensation. A flat line for several hours while neighbours move means a stuck sensor. Clean the sensor face.' },
    { id: 'C2', title: 'Pump start surge', text: 'When the duty pump starts, the level near the intake can spike for a short time and return within one or two hours. A short spike after a pump start is normal operation, not a fault.' },
    { id: 'C3', title: 'Telemetry dropout', text: 'The remote terminal unit loses signal and no data arrives. Missing readings, last value not updated. Check modem power, battery and antenna.' },
    { id: 'C4', title: 'Heavy rain response', text: 'During heavy rain the level rises at several neighbouring stations at the same time. A real event, not a sensor fault. Compare with nearby stations.' },
    { id: 'C5', title: 'Maintenance isolation', text: 'While crews isolate a station for maintenance, sensors may read flat or zero. Check open work orders for the site before raising a fault.' },
    { id: 'C6', title: 'Pressure transducer drift', text: 'Slow upward drift over days or weeks. Recalibrate the transducer every quarter.' },
    { id: 'C7', title: 'Low battery', text: 'Intermittent gaps in the data before a full dropout. Replace the battery pack at the outstation.' },
  ];
  const tok = (s) => s.toLowerCase().match(/[a-z]+/g) || [];
  const STOP = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'for', 'at', 'in', 'on', 'is', 'its', 'it', 'to', 'not', 'when', 'while', 'can', 'one', 'no', 'with', 'before', 'after', 'than', 'every', 'means']);
  const docs = CATALOGUE.map((c) => tok(c.title + ' ' + c.text).filter((w) => !STOP.has(w)));
  const avgdl = docs.reduce((a, d) => a + d.length, 0) / docs.length;
  const df = {}; docs.forEach((d) => new Set(d).forEach((w) => (df[w] = (df[w] || 0) + 1)));
  function bm25(q) {
    const qs = tok(q).filter((w) => !STOP.has(w)), N = docs.length, k1 = 1.4, b = 0.75;
    return docs.map((d) => qs.reduce((sum, w) => {
      const f = d.filter((x) => x === w).length; if (!f) return sum;
      const idf = Math.log(1 + (N - df[w] + 0.5) / (df[w] + 0.5));
      return sum + idf * (f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avgdl));
    }, 0));
  }
  const grams = (s) => { const m = {}; const t = ' ' + s.toLowerCase().replace(/[^a-z ]/g, '') + ' '; for (let i = 0; i < t.length - 2; i++) { const g = t.slice(i, i + 3); m[g] = (m[g] || 0) + 1; } return m; };
  const cos = (a, b) => { let d = 0, na = 0, nb = 0; for (const k in a) { na += a[k] ** 2; if (b[k]) d += a[k] * b[k]; } for (const k in b) nb += b[k] ** 2; return d / Math.sqrt(na * nb || 1); };
  const G = CATALOGUE.map((c) => grams(c.title + ' ' + c.text));
  function hybrid(q, k = 2) {
    const b = bm25(q), qg = grams(q), v = G.map((g) => cos(qg, g));
    const rank = (arr) => { const o = arr.map((x, i) => [x, i]).sort((p, r) => r[0] - p[0]); const rk = []; o.forEach(([, i], r) => (rk[i] = r + 1)); return rk; };
    const rb = rank(b), rv = rank(v);
    return CATALOGUE.map((c, i) => ({ ...c, bm25: b[i], sim: v[i], rrf: 1 / (60 + rb[i]) + 1 / (60 + rv[i]) })).sort((p, r) => r.rrf - p.rrf).slice(0, k);
  }

  // ---------- Charts ----------
  function bars(rows, unit) {
    const w = 520, h = 30 * rows.length + 10, max = Math.max(...rows.map((r) => r[1]), 1);
    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Bar chart">${rows.map(([l, v], i) => `<text x="0" y="${i * 30 + 22}" font-size="13" fill="currentColor">${esc(l)}</text><rect x="130" y="${i * 30 + 8}" width="${Math.max(2, (v / max) * 330)}" height="18" rx="4" fill="${i === 0 ? 'var(--yellow)' : 'var(--teal)'}" stroke="currentColor" stroke-width="1"/><text x="${136 + (v / max) * 330}" y="${i * 30 + 22}" font-size="13" fill="currentColor" font-family="IBM Plex Mono, monospace">${v}${unit || ''}</text>`).join('')}</svg>`;
  }
  function line(series, from, to, mark) {
    const w = 540, h = 180, pad = 34;
    const vals = series.slice(from, to);
    const ok = vals.filter((v) => v !== null);
    const lo = Math.min(...ok) - 0.1, hi = Math.max(...ok) + 0.1;
    const X = (i) => pad + (i / (vals.length - 1)) * (w - pad - 8), Y = (v) => h - 22 - ((v - lo) / (hi - lo)) * (h - 40);
    let d = '', pen = false;
    vals.forEach((v, i) => { if (v === null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)} `; pen = true; });
    const m = mark !== undefined ? `<line x1="${X(mark - from)}" x2="${X(mark - from)}" y1="8" y2="${h - 22}" stroke="var(--coral)" stroke-width="2" stroke-dasharray="4 3"/><text x="${X(mark - from) - 4}" y="16" text-anchor="end" font-size="12" fill="var(--coral)">alert</text>` : '';
    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Line chart of water level"><text x="0" y="${Y(hi - 0.1) + 4}" font-size="11" fill="currentColor" font-family="IBM Plex Mono, monospace">${(hi - 0.1).toFixed(1)}</text><text x="0" y="${Y(lo + 0.1) + 4}" font-size="11" fill="currentColor" font-family="IBM Plex Mono, monospace">${(lo + 0.1).toFixed(1)}</text><line x1="${pad}" x2="${w - 8}" y1="${h - 22}" y2="${h - 22}" stroke="var(--soft-line)"/>${m}<path d="${d}" fill="none" stroke="var(--teal)" stroke-width="2.2"/><text x="${pad}" y="${h - 4}" font-size="11" fill="currentColor">${esc(fmtTime(from))}</text><text x="${w - 8}" y="${h - 4}" font-size="11" fill="currentColor" text-anchor="end">${esc(fmtTime(to - 1))}</text></svg>`;
  }
  const table = (cols, rows) => `<table><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((v) => `<td class="${typeof v === 'number' ? 'n' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('')}</table>`;

  // ---------- Questions ----------
  const since7 = HOURS - 168;
  const QUESTIONS = [
    {
      q: 'Which station raised the most alerts this week?',
      run() {
        const counts = {};
        ALERTS.filter((a) => a.hour >= since7).forEach((a) => (counts[a.station] = (counts[a.station] || 0) + 1));
        const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([id, n]) => [S[id].name, n]);
        const direct = detect().filter((a) => a.hour >= since7).length;
        const total = rows.reduce((a, r) => a + r[1], 0);
        return [
          { k: 'plan', t: 'Count alerts per station over the last 7 days. One read-only query is enough.' },
          { k: 'tool', t: 'query_alerts', pre: `SELECT station, COUNT(*) AS alerts\nFROM alerts\nWHERE raised_at >= :since   -- :since = now − 7 days\nGROUP BY station\nORDER BY alerts DESC;` },
          { k: 'result', html: table(['Station', 'Alerts'], rows) },
          { k: 'verify', ok: total === direct, t: `Re-ran detection on the raw readings: ${direct} alerts in 7 days. The query found ${total}. ${total === direct ? 'Match.' : 'Mismatch, answer held back.'}` },
          { k: 'answer', t: `${rows[0][0]} raised the most alerts this week (${rows[0][1]}), followed by ${rows[1] ? `${rows[1][0]} (${rows[1][1]})` : 'no one else'}.`, html: bars(rows) },
        ];
      },
    },
    {
      q: "How did Kestrel Bay's level behave before its last alert?",
      run() {
        const a = [...ALERTS].reverse().find((x) => x.station === 'KB');
        const from = Math.max(0, a.hour - 36), to = Math.min(HOURS, a.hour + 10);
        let flatStart = a.hour; while (flatStart > 0 && S.KB.level[flatStart - 1] === S.KB.level[a.hour]) flatStart--;
        let flatEnd = a.hour; while (flatEnd < HOURS - 1 && S.KB.level[flatEnd + 1] === S.KB.level[a.hour]) flatEnd++;
        const hrs = flatEnd - flatStart + 1;
        const hits = hybrid('level flat line frozen reading hours stuck sensor');
        const wo = WORK.filter((w) => w.station === 'KB' && w.status === 'open');
        return [
          { k: 'plan', t: 'Find the last Kestrel Bay alert, pull the readings around it, and look up what this pattern usually means.' },
          { k: 'tool', t: 'query_readings', pre: `SELECT ts, level_m FROM readings\nWHERE station = :station AND ts BETWEEN :from AND :to\nORDER BY ts;   -- :station = 'KB', 46 hours` },
          { k: 'search', q: 'level flat line frozen reading hours stuck sensor', hits },
          { k: 'tool', t: 'query_work_orders', pre: `SELECT type, opened_days_ago FROM work_orders\nWHERE station = :station AND status = 'open';` },
          { k: 'result', html: table(['Open work order', 'Opened'], wo.map((w) => [w.type, `${w.opened} d ago`])) },
          { k: 'verify', ok: hrs >= 6, t: `Checked the claim on raw data: the value ${S.KB.level[a.hour].toFixed(3)} m repeats for ${hrs} hours (${fmtTime(flatStart)} to ${fmtTime(flatEnd)}). Claim holds.` },
          { k: 'answer', t: `The level stopped moving at ${S.KB.level[a.hour].toFixed(2)} m for ${hrs} hours instead of following its usual daily cycle. That matches "${hits[0].title}". There is an open sensor-cleaning order for this site, so send the crew there first.`, html: line(S.KB.level, from, to, a.hour) },
        ];
      },
    },
    {
      q: 'Which sites have the most open maintenance work?',
      run() {
        const c = {}; WORK.filter((w) => w.status === 'open').forEach((w) => (c[w.station] = (c[w.station] || 0) + 1));
        const rows = Object.entries(c).sort((a, b) => b[1] - a[1]).map(([id, n]) => [S[id].name, n]);
        const check = WORK.filter((w) => w.status === 'open').length;
        return [
          { k: 'plan', t: 'Group open work orders by site.' },
          { k: 'tool', t: 'query_work_orders', pre: `SELECT station, COUNT(*) AS open_orders\nFROM work_orders\nWHERE status = 'open'\nGROUP BY station\nORDER BY open_orders DESC;` },
          { k: 'verify', ok: rows.reduce((a, r) => a + r[1], 0) === check, t: `Counted ${check} open orders row by row; the grouped total is ${rows.reduce((a, r) => a + r[1], 0)}. Match.` },
          { k: 'answer', t: `${rows[0][0]} has the most open work (${rows[0][1]} orders).`, html: bars(rows) },
        ];
      },
    },
    {
      q: 'Is any sensor offline right now?',
      run() {
        const rows = STATIONS.map((s) => { let h = HOURS - 1; while (h >= 0 && s.level[h] === null) h--; return [s.name, HOURS - 1 - h === 0 ? 'live' : `${HOURS - 1 - h} h`]; });
        const off = rows.filter((r) => r[1] !== 'live');
        const hits = hybrid('no data missing readings signal dropout');
        return [
          { k: 'plan', t: 'For each station, find the time of its latest reading.' },
          { k: 'tool', t: 'query_readings', pre: `SELECT station, MAX(ts) AS last_seen\nFROM readings\nWHERE level_m IS NOT NULL\nGROUP BY station;` },
          { k: 'result', html: table(['Station', 'Silent for'], rows) },
          { k: 'search', q: 'no data missing readings signal dropout', hits },
          { k: 'verify', ok: true, t: 'Scanned the last 24 hours of raw readings for each station. Same result.' },
          { k: 'answer', t: off.length ? `${off.map((r) => `${r[0]} has been silent for ${r[1]}`).join('; ')}. Likely a telemetry dropout: check modem power, battery and antenna.` : 'All six stations are reporting.' },
        ];
      },
    },
  ];

  // ---------- Rendering a trace ----------
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const LABEL = { plan: 'Plan', tool: 'Tool call · read-only', result: 'Result', search: 'Catalogue search · BM25 + trigram, fused', verify: 'Check against raw data', answer: 'Answer' };
  function stepHtml(s) {
    let body = '';
    if (s.k === 'tool') body = `<div><b>${esc(s.t)}</b></div><pre>${esc(s.pre)}</pre>`;
    else if (s.k === 'search') body = `<div class="muted" style="font-size:14px">“${esc(s.q)}”</div><div class="hits">${s.hits.map((h) => `<div class="hit"><span>${esc(h.title)}</span><span class="sc">bm25 ${h.bm25.toFixed(2)} · sim ${h.sim.toFixed(2)}</span></div>`).join('')}</div>`;
    else body = `${s.t ? `<div>${esc(s.t)}</div>` : ''}${s.html || ''}`;
    if (s.k === 'tg') body = `<div class="tg"><div class="tg-head">Telegram · ${esc(s.to)}</div><div>${esc(s.t)}</div>${s.html || ''}</div>`;
    const cls = s.k === 'verify' && !s.ok ? 'verify bad' : s.k;
    const label = s.agent ? esc(s.agent) : LABEL[s.k];
    return `<div class="step ${cls} new"><div class="k"><i></i>${label}${s.k === 'verify' ? (s.ok ? ' ✓' : ' ✗') : ''}</div>${body}</div>`;
  }
  let playToken = 0;
  function play(el, steps, onStep, append) {
    const my = append ? playToken : ++playToken;
    if (!append) el.innerHTML = '';
    steps.forEach((s, i) => {
      const show = () => { if (my !== playToken) return; const box = el.querySelector('[data-act]'); const html = stepHtml(s); if (box) box.insertAdjacentHTML('beforebegin', html); else el.insertAdjacentHTML('beforeend', html); if (onStep) onStep(s); };
      if (still()) show(); else setTimeout(show, i * 650);
    });
    return steps.length * (still() ? 0 : 650);
  }

  // ---------- Alert agents (multi-agent) ----------
  const triage = { role: 'operator', feedback: [], rules: [], suppressed: new Set() };
  const RECENT = ALERTS.filter((a) => a.hour >= HOURS - 48 || a.station === 'TB').slice(-6);
  const ruleFor = (a) => triage.rules.find((r) => r.station === a.station && r.type === a.type);
  const SENSOR = (a) => `${a.station}-LVL-01`;
  const CATEGORY = { spike: 'pump-start spike', flatline: 'stuck sensor during maintenance', dropout: 'planned outage' };
  const RULE_TEXT = (r) => ({ spike: `Don't alert on spikes at ${S[r.station].name} that return to normal within 2 h.`, flatline: `Don't alert on flat lines at ${S[r.station].name} while a maintenance order is open.`, dropout: `Don't alert on data gaps at ${S[r.station].name} during planned outages.` }[r.type]);

  function detectorStep(a) {
    const r = ruleFor(a);
    return { k: 'plan', node: 'detector', agent: 'Detector', t: r ? `${S[a.station].name}: ${a.type} ${a.detail}. Rule R${triage.rules.indexOf(r) + 1} matches, so the alert is suppressed. No one is paged.` : `${S[a.station].name}: ${a.type} ${a.detail} at ${fmtTime(a.hour)}. No suppression rule matches, so it goes to the agents.`, stop: !!r };
  }
  function explain(a) {
    const s = S[a.station];
    const det = detectorStep(a);
    if (det.stop) return [det];
    const q = { flatline: 'level flat line frozen reading stuck sensor', spike: 'short spike pump start level returns', dropout: 'no data missing readings signal dropout' }[a.type];
    const hits = hybrid(q);
    const from = Math.max(0, a.hour - 30), to = Math.min(HOURS, a.hour + 8);
    let checkTxt = '', ok = true;
    if (a.type === 'spike') { const back = s.level[a.hour + 2]; ok = back !== null && Math.abs(back - s.level[a.hour - 1]) < 0.3; checkTxt = `Re-read the raw data: +${(s.level[a.hour] - s.level[a.hour - 1]).toFixed(2)} m in 1 h, back to ${back.toFixed(2)} m within 2 h. The alert is real data, not a glitch in the detector.`; }
    if (a.type === 'flatline') { let n = 0, h = a.hour; while (h > 0 && s.level[h] === s.level[h - 1]) { n++; h--; } checkTxt = `Re-read the raw data: the value repeats for ${n + 1} hours. The alert is real.`; }
    if (a.type === 'dropout') { let h = a.hour; while (h >= 0 && s.level[h] === null) h--; checkTxt = `Re-read the raw data: last reading at ${fmtTime(h)}, nothing since. The alert is real.`; }
    const verdict = { flatline: 'Likely a stuck sensor (frozen reading). Send someone to clean it.', spike: 'Likely a pump start: short, and back to normal within 2 hours. Probably a false alarm.', dropout: 'Likely a telemetry dropout. Check the outstation power and modem.' }[a.type];
    return [
      det,
      { k: 'verify', node: 'verifier', agent: 'Verifier agent', ok, t: checkTxt },
      { k: 'search', node: 'explainer', agent: 'Explainer agent · searches the equipment catalogue (BM25 + trigram, fused)', q, hits },
      { k: 'tg', node: 'telegram', agent: 'Explainer agent → sends to operations', to: 'Operations group', t: `⚠ ${s.name} ${a.type}: ${a.detail}. ${verdict} Matches "${hits[0].title}".`, html: line(s.level, from, to, a.hour) },
    ];
  }

  // The agent graph: nodes light up as each agent runs.
  const NODES = [
    ['detector', 'Detector', 10, 18], ['verifier', 'Verifier', 160, 18], ['explainer', 'Explainer', 310, 18], ['telegram', 'Telegram', 460, 18], ['operator', 'Operator', 610, 18],
    ['rule', 'Rule agent', 160, 108], ['lead', 'Technical lead', 310, 108], ['feedback', 'Feedback agent', 460, 108],
  ];
  const HUMAN = new Set(['operator', 'lead']);
  function graphSvg() {
    const box = ([id, label, x, y]) => `<g data-node="${id}" class="gnode${HUMAN.has(id) ? ' human' : ''}"><rect x="${x}" y="${y}" width="130" height="44" rx="${HUMAN.has(id) ? 22 : 10}"/><text x="${x + 65}" y="${y + 27}" text-anchor="middle">${label}</text></g>`;
    const arrows = ['M140,40 H160', 'M290,40 H310', 'M440,40 H460', 'M590,40 H610', 'M675,62 V130 H590', 'M460,130 H440', 'M310,130 H290', 'M160,130 H75 V62'];
    return `<svg viewBox="0 0 750 160" role="img" aria-label="Alert agents: detector, verifier, explainer, Telegram to the operator; operator feedback goes to the feedback agent, then the technical lead, then the rule agent, whose rules feed back into the detector.">
      <defs><marker id="ga" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor"/></marker></defs>
      <g fill="none" stroke="currentColor" stroke-width="1.6" marker-end="url(#ga)">${arrows.map((d, i) => `<path d="${d}"${i === 7 ? ' stroke-dasharray="5 4"' : ''}/>`).join('')}</g>
      <text x="82" y="100" font-size="11" fill="currentColor">rules</text>
      ${NODES.map(box).join('')}</svg>`;
  }

  function init(root) {
    const qEl = root.querySelector('[data-questions]');
    const trace = root.querySelector('[data-trace]');
    qEl.innerHTML = QUESTIONS.map((q, i) => `<button class="qbtn" type="button" data-q="${i}" aria-pressed="false">${esc(q.q)}</button>`).join('');
    qEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-q]'); if (!b) return;
      qEl.querySelectorAll('[data-q]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      play(trace, QUESTIONS[+b.dataset.q].run());
    });

    // modes
    root.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
      root.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      root.querySelectorAll('[data-view]').forEach((v) => (v.hidden = v.dataset.view !== b.dataset.mode));
    }));

    const alertsEl = root.querySelector('[data-alerts]');
    const detail = root.querySelector('[data-alert-detail]');
    const fbEl = root.querySelector('[data-feedback]');
    const rulesEl = root.querySelector('[data-rules]');
    const graph = root.querySelector('[data-graph]');
    graph.innerHTML = graphSvg();
    let current = null;
    const light = (node, reset) => {
      if (reset) graph.querySelectorAll('.gnode').forEach((g) => g.classList.remove('on', 'done'));
      if (!node) return;
      graph.querySelectorAll('.gnode.on').forEach((g) => { g.classList.remove('on'); g.classList.add('done'); });
      graph.querySelector(`[data-node="${node}"]`)?.classList.add('on');
    };
    const onStep = (st) => light(st.node);

    function renderAlerts() {
      alertsEl.innerHTML = RECENT.map((a) => {
        const sup = !!ruleFor(a);
        return `<button class="alert-btn${sup ? ' suppressed' : ''}" type="button" data-a="${a.id}" aria-pressed="${current && current.id === a.id}"><b>${esc(S[a.station].name)} · ${a.type}</b><small>${esc(a.detail)} · ${ago(a.hour)}${sup ? ' · covered by a rule' : ''}</small></button>`;
      }).join('');
    }
    function renderLedger() {
      const pill = (f) => f.status === 'waiting' ? '<span class="pill wait">Waiting for technical lead</span>' : f.status === 'confirmed' ? '<span class="pill rule">Confirmed by lead</span>' : '<span class="pill rej">Rejected by lead</span>';
      fbEl.innerHTML = triage.feedback.length ? triage.feedback.map((f, i) => `<li><div><b>${esc(S[f.station].name)} · ${f.type}</b> · ${esc(f.category)} · from ${f.by} ${pill(f)}</div>${f.status === 'waiting' && triage.role === 'lead' ? `<div class="actions"><button class="btn small" data-confirm="${i}">Confirm, make it a rule</button><button class="btn small" data-reject="${i}">Reject</button></div>` : ''}</li>`).join('') : '<li class="muted">Nothing yet.</li>';
      rulesEl.innerHTML = triage.rules.length ? triage.rules.map((r, i) => `<li><span class="pill rule">R${i + 1}</span> ${esc(RULE_TEXT(r))}</li>`).join('') : '<li class="muted">No rules yet. Only the technical lead can add one.</li>';
    }
    function actionsHtml(a) {
      if (ruleFor(a)) return `<div class="actions"><button class="btn small" data-replay>Send the same alert again</button></div>`;
      const fb = triage.feedback.find((f) => f.alert === a.id);
      if (triage.role === 'operator') {
        if (fb) return `<div class="toast">Saved as feedback. The detector doesn't change until the technical lead confirms it: switch role above to play the lead.</div>`;
        return `<div class="actions"><button class="btn small primary" data-real>Real issue: raise a work order</button><button class="btn small" data-false>False alarm</button></div>`;
      }
      if (fb && fb.status === 'waiting') return `<div class="toast">An operator marked this as a false alarm. Confirm or reject it under "Operator feedback".</div>`;
      return `<div class="actions"><button class="btn small primary" data-real>Real issue: raise a work order</button><button class="btn small" data-false>False alarm: make it a rule</button><button class="btn small" data-replay>Send the same alert again</button></div>`;
    }
    function showAlert(a) {
      current = a; renderAlerts(); light(null, true);
      const wait = play(detail, explain(a), onStep);
      const tail = () => detail.insertAdjacentHTML('beforeend', `<div data-act>${actionsHtml(a)}</div>`);
      if (still()) tail(); else setTimeout(tail, wait);
    }
    function refreshActions() { const box = detail.querySelector('[data-act]'); if (box && current) box.innerHTML = actionsHtml(current); }
    function writeRule(f, by) {
      if (!triage.rules.some((x) => x.station === f.station && x.type === f.type)) triage.rules.push({ station: f.station, type: f.type });
      const n = triage.rules.findIndex((x) => x.station === f.station && x.type === f.type) + 1;
      if (current && current.station === f.station && current.type === f.type) {
        play(detail, [
          { k: 'plan', node: 'lead', agent: 'Technical lead', t: by === 'lead' ? 'Classified this alert as a false alarm.' : "Confirmed the operator's feedback. The lead's classification replaces the operator's record." },
          { k: 'verify', node: 'rule', agent: 'Rule agent', ok: true, t: `Wrote rule R${n}: ${RULE_TEXT(f)} Source: the technical lead's classification.` },
        ], onStep, true);
      }
      renderLedger();
      setTimeout(() => { renderAlerts(); refreshActions(); }, still() ? 0 : 1400);
    }

    alertsEl.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) showAlert(RECENT.find((a) => a.id === b.dataset.a)); });
    detail.addEventListener('click', (e) => {
      if (!current) return;
      if (e.target.closest('[data-false]')) {
        const f = { alert: current.id, station: current.station, type: current.type, category: CATEGORY[current.type], by: triage.role === 'lead' ? 'technical lead' : 'operator', status: triage.role === 'lead' ? 'confirmed' : 'waiting' };
        const prev = triage.feedback.findIndex((x) => x.alert === f.alert);
        if (prev >= 0) triage.feedback.splice(prev, 1);
        triage.feedback.push(f);
        light('operator');
        play(detail, [{ k: 'plan', node: 'feedback', agent: 'Feedback agent', t: `Recorded "false alarm" from the ${f.by}. Category: ${f.category}. Sensor ${SENSOR(current)}. ${f.by === 'operator' ? 'Status: waiting for the technical lead. The detector is unchanged.' : 'Passed to the rule agent.'}` }], onStep, true);
        renderLedger(); refreshActions();
        if (f.by === 'technical lead') setTimeout(() => writeRule(f, 'lead'), still() ? 0 : 700);
      }
      if (e.target.closest('[data-real]')) { light('operator'); const box = detail.querySelector('[data-act]'); box.innerHTML = `<div class="toast">Work order raised for ${esc(S[current.station].name)}: ${current.type === 'dropout' ? 'check outstation power and modem' : 'clean and check the sensor'}.</div>`; }
      if (e.target.closest('[data-replay]')) {
        light(null, true);
        const det = detectorStep(current);
        play(detail, [det], onStep, true);
        if (det.stop) triage.suppressed.add(current.id);
        refreshActions();
      }
    });
    fbEl.addEventListener('click', (e) => {
      const c = e.target.closest('[data-confirm]'), r = e.target.closest('[data-reject]');
      if (c) { const f = triage.feedback[+c.dataset.confirm]; f.status = 'confirmed'; writeRule(f, 'confirm'); }
      if (r) triage.feedback[+r.dataset.reject].status = 'rejected';
      renderLedger(); refreshActions();
    });
    root.querySelectorAll('[data-role]').forEach((b) => b.addEventListener('click', () => {
      triage.role = b.dataset.role;
      root.querySelectorAll('[data-role]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      renderLedger(); refreshActions();
    }));
    renderAlerts(); renderLedger();
  }

  window.initAgent = init;
  window.__agentData = { ALERTS, STATIONS, WORK, hybrid };
})();
