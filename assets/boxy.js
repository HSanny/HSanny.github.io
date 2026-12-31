/* The box, on Sanny's behalf. A small character that answers questions from Sanny's CV and demos only
   (hybrid keyword search: BM25 + trigram similarity, fused), cites where each answer comes from, and says
   "I don't know" when the evidence isn't there. "Cook up" packs matching ingredients and returns a recipe. */
(function () {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CV = { label: 'CV', href: 'cv.pdf' };
  const demo = (id, label) => ({ label, href: `?demo=${id}#demos`, demo: id });

  // ---------- What the box knows (from the CV and this site, nothing else) ----------
  const FACTS = [
    { id: 'role', name: 'Production AI for a water utility', text: 'Sanny was the AI engineer at Flotech Controls (Dec 2024 to Dec 2026), building AI systems for public water-infrastructure clients and owning them end to end: requirements, design, deployment, monitoring and improvement from user feedback.', tags: 'job role work experience current recent flotech employer company water utility production years', src: [CV] },
    { id: 'multi', name: 'Multi-agent alert triage', text: 'She built a multi-agent alert system with a LangGraph state graph: verifier, explainer, feedback and rule agents. It filters known false alerts, explains alerts on Telegram with charts and hybrid-search context, and turns false alerts approved by the technical lead into new detection rules.', tags: 'multi agent agents langgraph langgraph state graph orchestration alerts triage human in the loop approval telegram rules verifier explainer agentic workflow', src: [CV, demo('agent', 'Water-network demo')] },
    { id: 'qa', name: 'Operator Q&A agent', text: 'She built a tool-calling agent on her own orchestration layer that answers operators\' questions from operational databases and work-order PDFs, using read-only parameterised SQL tools, hybrid search and a provider-agnostic model layer (OpenAI, Anthropic, Azure OpenAI).', tags: 'chatbot assistant tool calling function calling sql rag retrieval documents pdf search llm openai anthropic azure claude gpt customer support question answering', src: [CV, demo('agent', 'Water-network demo')] },
    { id: 'eval', name: 'Evaluation and cost control', text: 'She evaluates against ground truth from production data, traces every step, caps steps and cost, handles rate limits, and cut tokens per question by about 84% with result compaction and on-demand context.', tags: 'evaluation eval testing metrics quality accuracy cost tokens latency tracing observability monitoring langsmith langfuse ragas guardrails reliability', src: [CV] },
    { id: 'rag', name: 'Hybrid search and RAG', text: 'Both production agents use hybrid search (keyword plus vector, pgvector) over documents: work-order PDFs for the Q&A agent and the sensor data catalogue for the alert explainer.', tags: 'rag retrieval search hybrid bm25 vector embeddings pgvector knowledge base documents chunking reranking', src: [CV] },
    { id: 'anomaly', name: 'Sensor anomaly detection', text: 'She designed fault detection for water-quality sensors with per-sensor baselines, CUSUM and LSTM models and DTW matching against known fault shapes, backtested against historical fault events.', tags: 'anomaly detection time series sensors iot forecasting cusum lstm dtw machine learning ml monitoring signals backtesting', src: [CV, demo('agent', 'Alert agents demo')] },
    { id: 'vision', name: 'Flood-gauge computer vision', text: 'She engineered two CPU-only water-level readers for flood gauges: SVM classification with OCR, and segmentation with edge-based waterline detection. She compared six OCR engines along the way.', tags: 'computer vision cv image camera ocr segmentation detection opencv cpu edge no gpu deeplab segformer yolo', src: [CV, demo('gauge', 'Gauge reader demo')] },
    { id: 'motion', name: 'Motion analyser', text: 'Her motion analyser detects objects, tracks them between frames, counts line crossings and measures dwell time. The browser version on this site runs on your device.', tags: 'video tracking object detection counting people cars computer vision yolo coco', src: [demo('motion', 'Motion analyser demo')] },
    { id: 'deploy', name: 'Deployment and MLOps', text: 'She packages services as Docker containers on Hyper-V virtual machines on the client\'s own servers, built SCADA historian ingestion into a star-schema store, and runs scheduled jobs and health checks for each system.', tags: 'deployment deploy deployed deploying docker mlops devops on premise servers infrastructure scada data pipeline etl production ci cd', src: [CV] },
    { id: 'gientech', name: 'Banking and HR systems', text: 'At GienTech (2022) she worked as a full-stack developer: SIBS Connect for OCBC Malaysia, used by staff to look up accounts and approve operations with role-based access, deployed through Jenkins CI/CD; and an HR system in React, TypeScript and Django. She also migrated code to TypeScript and trained interns.', tags: 'bank banking finance fintech full stack frontend backend react typescript django hr enterprise ocbc jenkins mentoring web app', src: [CV] },
    { id: 'freelance', name: 'Freelance products', text: 'From 2022 to 2024 she built mini-programs, management systems and customer-service chatbots for small businesses, plus an e-commerce site with a recommendation engine and demand forecasting behind a customer chatbot (MongoDB).', tags: 'freelance startup small business e commerce shop retail recommendation forecasting chatbot mongodb product', src: [CV] },
    { id: 'tapesense', name: 'TapeSense', text: 'TapeSense is her own product: a macroeconomic knowledge graph that links economic events to market moves, checks each causal chain against real prices after every data release, and uses AI agents to explain markets and propose updates for human review.', tags: 'markets finance macro economics trading crypto stocks knowledge graph investment product side project', src: [demo('tape', 'TapeSense')] },
    { id: 'intel', name: 'Company Intel', text: 'Company Intel is a multi-agent research system she is building: it analyses companies from SEC filings and financial statements, applies lenses such as a job seeker\'s goals, and answers with citations. Still in progress.', tags: 'research agents langgraph sec filings financial analysis companies citations in progress side project', src: [CV] },
    { id: 'clients', name: 'Working with clients', text: 'She starts at the client\'s desk. On one project the client asked for far more than was needed and struggled to explain it, so she helped them define the real business problem first, then built the solution and iterated with the operators.', tags: 'client stakeholder communication requirements business problem consulting forward deployed solutions engineer customer facing people teamwork', src: [CV] },
    { id: 'skills', name: 'Tools and languages', text: 'Python, Java, TypeScript, JavaScript, React, FastAPI, Django, PostgreSQL, SQL Server, MongoDB, Docker; LangGraph, LangChain, MCP, pgvector, Azure OpenAI; PyTorch, scikit-learn, Hugging Face, OpenCV.', tags: 'skills stack tools languages programming python java typescript react fastapi django postgres sql mongodb docker langchain mcp pytorch tensorflow', src: [CV] },
    { id: 'edu', name: 'Education', text: 'Bachelor of Information Technology from the Australian National University (2017 to 2022), majoring in computer science and mathematics. She started a Master of IT in Business (AI) at Singapore Management University on a scholarship, currently on leave.', tags: 'education degree university anu smu master bachelor study school', src: [CV] },
    { id: 'lang', name: 'Languages', text: 'English (full professional), Mandarin and Cantonese (native), Japanese (conversational).', tags: 'languages speak chinese mandarin cantonese japanese english', src: [CV] },
    { id: 'drive', name: 'What drives her', text: "She learns deeply, not just widely: she wants to understand how something works and how it can be useful. What drives her is turning the flood of information and tools out there into things that give real value and actually help people.", tags: 'drive drives motivation motivated motivates passion passionate interested interests interest why learn learning curious curiosity values value purpose goal personality', src: [] },
    { id: 'design', name: 'Design', text: 'She has designed packaging and brand assets for a haircare line, which is why this page is a box.', tags: 'design packaging brand visual ui ux taste box', src: [] },
    { id: 'looking', name: 'What she\'s looking for', text: 'Applied AI, Forward Deployed and AI Solutions roles in Singapore. She is available now.', tags: 'hiring looking for job role open to work available availability start date notice when', src: [] },
  ];
  const PRIVATE = /\b(visa|ep|employment pass|sponsor\w*|salary|pay|compensation|expected|age|married|religion|nationality|citizen)\b/i;

  // ---------- Hybrid search ----------
  const STOP = new Set('a an the and or of for at in on is are was were be to with by from as it its she her her does did do has have had can what which who how why when where about any some your you me i my this that there these those tell sanny box please experience know knows good use used using built build work worked'.split(' '));
  const SYN = { llm: 'llm gpt claude openai anthropic model', agentic: 'agent agents agentic', chatbot: 'chatbot assistant agent', bot: 'chatbot agent', ml: 'machine learning ml', ai: 'ai llm agent', cv: 'computer vision', finance: 'bank banking finance markets', stack: 'skills tools', hire: 'hiring looking', available: 'available availability' };
  const tok = (s) => (s.toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => !STOP.has(w));
  const expand = (ws) => ws.flatMap((w) => (SYN[w] ? tok(SYN[w]) : [w]));
  const docs = FACTS.map((f) => tok(`${f.name} ${f.name} ${f.tags} ${f.tags} ${f.text}`));
  const avg = docs.reduce((a, d) => a + d.length, 0) / docs.length;
  const df = {}; docs.forEach((d) => new Set(d).forEach((w) => (df[w] = (df[w] || 0) + 1)));
  const bm25 = (qs) => docs.map((d) => qs.reduce((s, w) => { const f = d.filter((x) => x === w).length; if (!f) return s; const idf = Math.log(1 + (docs.length - df[w] + 0.5) / (df[w] + 0.5)); return s + idf * (f * 2.4) / (f + 1.4 * (0.25 + 0.75 * d.length / avg)); }, 0));
  const grams = (s) => { const m = {}; const t = ` ${s.toLowerCase().replace(/[^a-z ]/g, '')} `; for (let i = 0; i < t.length - 2; i++) m[t.slice(i, i + 3)] = (m[t.slice(i, i + 3)] || 0) + 1; return m; };
  const cos = (a, b) => { let d = 0, na = 0, nb = 0; for (const k in a) { na += a[k] ** 2; if (b[k]) d += a[k] * b[k]; } for (const k in b) nb += b[k] ** 2; return d / Math.sqrt(na * nb || 1); };
  const G = FACTS.map((f) => grams(`${f.name} ${f.tags}`));
  const stem = (w) => (w.length > 5 ? w.slice(0, 5) : w);
  const STEMS = docs.map((d) => new Set(d.map(stem)));
  function coverage(q, i) {
    const words = tok(q); if (!words.length) return 0;
    return words.filter((w) => (SYN[w] ? tok(SYN[w]) : [w]).some((x) => STEMS[i].has(stem(x)))).length / words.length;
  }
  function search(q, k = 3) {
    const qs = expand(tok(q));
    if (!qs.length) return [];
    const b = bm25(qs), qg = grams(qs.join(' ')), v = G.map((g) => cos(qg, g));
    const rank = (arr) => { const o = arr.map((x, i) => [x, i]).sort((p, r) => r[0] - p[0]); const rk = []; o.forEach(([, i], r) => (rk[i] = r + 1)); return rk; };
    const rb = rank(b), rv = rank(v);
    return FACTS.map((f, i) => ({ f, bm: b[i], sim: v[i], cov: coverage(q, i), score: 1 / (60 + rb[i]) + 1 / (60 + rv[i]) }))
      .filter((x) => x.bm > 0.8 && (x.cov >= 0.5 || x.bm >= 5)).sort((p, r) => r.score - p.score).slice(0, k);
  }

  // ---------- Answers ----------
  // Fixed replies that never need a model: greetings, private topics, contact details, the project list.
  function quick(q) {
    const t = q.trim();
    if (/^(hi|hello|hey|yo|hola|你好|こんにちは)\b/i.test(t) && t.split(/\s+/).length <= 3) return { text: "Hi! I'm Sanny's box. Ask me what she's built, what she knows, or how she works. I only answer from her CV and this site.", src: [] };
    if (PRIVATE.test(t)) return { text: "That's one for Sanny herself. Email her and she'll answer directly.", src: [{ label: 'Email Sanny', href: 'mailto:synhong43@gmail.com' }] };
    if (/\b(contact|email|reach|phone|linkedin|call)\b/i.test(t)) return { text: 'Email synhong43@gmail.com, or find her on LinkedIn. She replies within a working day.', src: [{ label: 'Email', href: 'mailto:synhong43@gmail.com' }, { label: 'LinkedIn', href: 'https://www.linkedin.com/in/sanny-hong-020781187' }] };
    if (/\b(shipped|projects?|portfolio|achievements?|delivered)\b/i.test(t)) {
      const list = ['multi', 'qa', 'anomaly', 'vision', 'gientech', 'tapesense'].map((id) => FACTS.find((f) => f.id === id));
      return { text: `Shipped: ${list.map((f) => f.name).join('; ')}. Ask me about any of them.`, src: [CV, demo('agent', 'Try the demos')] };
    }
    return null;
  }
  // Sources for the facts a model answer cited.
  const srcFor = (ids) => [...new Map(ids.map((id) => FACTS.find((f) => f.id === id)).filter(Boolean).flatMap((f) => f.src).map((s) => [s.label, s])).values()];

  // Live answers from Claude through the Worker (assets: window.BOXY_API). Empty = keyword search only.
  const API = (typeof window !== 'undefined' && window.BOXY_API) || '';
  let session = '';
  try { session = sessionStorage.getItem('boxy-session') || ''; if (!session) { session = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()); sessionStorage.setItem('boxy-session', session); } } catch (x) { session = String(Math.random()).slice(2) + Date.now(); }
  const history = [];
  async function askLive(q) {
    if (!API) return null;
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
        body: JSON.stringify({ q, session, page: location.pathname, history: history.slice(-6) }) });
      if (!r.ok) return null;
      const d = await r.json();
      if (!d || !d.text) return null;
      history.push({ role: 'user', content: q }, { role: 'assistant', content: d.text });
      return { text: d.text, src: srcFor(d.ids || []), live: true };
    } catch (x) { return null; } finally { clearTimeout(timer); }
  }

  function answer(q) {
    const t = q.trim();
    const fixed = quick(t); if (fixed) return fixed;
    const hits = search(t, 3);
    if (!hits.length) return { text: "I don't know that one, and I won't guess. Ask Sanny directly.", src: [{ label: 'Email Sanny', href: 'mailto:synhong43@gmail.com' }], none: true };
    const top = hits[0], more = hits.slice(1).filter((h) => h.bm > top.bm * 0.55);
    const yes = /^(has|have|does|did|can|do)\b/i.test(t) && top.cov >= 0.6 ? 'Yes. ' : top.cov < 0.6 ? "Here's the closest thing I know: " : '';
    return {
      text: yes + top.f.text + (more.length ? ` Related: ${more.map((h) => h.f.name).join(', ')}.` : ''),
      src: [...new Map([...top.f.src, ...more.flatMap((h) => h.f.src)].map((s) => [s.label, s])).values()],
      hits,
    };
  }

  const METHODS = [
    { re: /support|customer|chat|assistant|helpdesk|service desk|faq|question/i, step: 'Build the smallest useful agent: one tool-calling assistant with read-only tools, and hand anything risky to a person.' },
    { re: /document|search|knowledge|pdf|policy|contract|rag/i, step: 'Put hybrid search over your own documents, so every answer quotes where it came from.' },
    { re: /alert|monitor|anomal|sensor|fraud|incident|iot|maintenance/i, step: 'Detect first, then let agents verify and explain each alert; only a lead-approved false alarm becomes a rule.' },
    { re: /image|camera|video|vision|inspect|ocr|scan|visual/i, step: 'Start with a CPU-friendly vision pipeline and make it refuse to guess when the picture is unclear.' },
    { re: /forecast|demand|predict|sales|inventory|price/i, step: 'Beat simple baselines first, then add models only where they win on your data.' },
    { re: /research|analy|report|filing|market|finance|invest/i, step: 'Split the work across agents (research, analysis, a fit check) and make every claim cite its source.' },
  ];
  function cook(q) {
    const hits = search(q, 5);
    const picked = (hits.length ? hits : search('agent evaluation clients deployment', 4)).map((h) => h.f).filter((f) => f.id !== 'looking' && f.id !== 'lang' && f.id !== 'edu').slice(0, 4);
    if (!picked.some((f) => f.id === 'clients')) picked.push(FACTS.find((f) => f.id === 'clients'));
    const m = METHODS.find((x) => x.re.test(q));
    return {
      title: q.trim(),
      ingredients: picked,
      steps: [
        "Sit with the people who will use it, and find the real problem behind the request.",
        m ? m.step : 'Ship the simplest version that solves that problem, behind a demo people can try.',
        'Test it against real answers before launch, and track cost and speed per request.',
        'Launch, watch it, and let user feedback improve it, with a person approving what it learns.',
      ],
    };
  }

  // ---------- The character ----------
  const FACE = `<svg class="boxy-svg" viewBox="0 0 120 120" aria-hidden="true">
    <ellipse class="bx-shadow" cx="60" cy="108" rx="30" ry="5"/>
    <g class="bx-body">
      <g class="bx-flaps">
        <path class="bx-flap l" d="M30,42 L56,42 L50,30 L33,33 Z"/>
        <path class="bx-flap r" d="M58,42 L86,42 L96,34 L64,31 Z"/>
      </g>
      <path class="bx-top" d="M28,42 L42,33 L98,33 L86,42 Z"/>
      <path class="bx-side" d="M86,42 L98,33 L98,90 L86,100 Z"/>
      <rect class="bx-front" x="28" y="42" width="58" height="58" rx="5"/>
      <circle class="bx-logo" cx="36" cy="50" r="2.6"/>
      <g class="bx-brows"><path d="M42,62 q4,-4 9,-4"/><path d="M72,62 q-4,-4 -9,-4"/></g>
      <g class="bx-eyes">
        <g class="bx-eye"><circle cx="48" cy="68" r="3.7"/></g><g class="bx-eye"><circle cx="66" cy="68" r="3.7"/></g>
        <g class="bx-happy-eyes"><path d="M44,69 q4,-6 8,0"/><path d="M62,69 q4,-6 8,0"/></g>
      </g>
      <ellipse class="bx-cheek" cx="42" cy="77" rx="4.2" ry="2.4"/><ellipse class="bx-cheek" cx="72" cy="77" rx="4.2" ry="2.4"/>
      <path class="bx-mouth" d="M53,78 q4,4 8,0"/>
      <path class="bx-grin" d="M51,77 q6,8 12,0 z"/>
      <path class="bx-frown" d="M53,81 q4,-4 8,0"/>
      <ellipse class="bx-mouth-open" cx="57" cy="80" rx="3.4" ry="2.6"/>
      <path class="bx-tear" d="M45,73 q-2,4 0,6 q2,-2 0,-6 z"/>
      <path class="bx-arm" d="M28,74 q-9,-2 -12,-10"/>
    </g>
    <g class="bx-steam"><path d="M48,24 q-4,-6 0,-12"/><path d="M60,22 q-4,-6 0,-12"/><path d="M72,24 q-4,-6 0,-12"/></g>
  </svg>`;

  const CHEER = ['Ooh, good one!', 'Yes! Love this question.', 'Ah, I know this one!', 'Happy to tell you!', 'Great question!'];
  const NOPE = /^\s*(no+\b|nope|nah|go away|leave( me)?( alone)?|stop|not now|no thanks|i don'?t need|i'?m (fine|good|ok)|bye|shoo|later)/i;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  function init() {
    const BOX = 84;
    const fine = matchMedia('(pointer: fine)').matches;
    const roamable = () => fine && !still() && innerWidth > 760;

    // The character (moves around the page) and the chat panel (stays put).
    const pet = document.createElement('div');
    pet.className = 'boxy';
    pet.innerHTML = `
      <div class="boxy-bubble" data-bubble hidden>
        <p data-bubble-text>Hello hello! Can I help you?</p>
        <div class="bb-actions"></div>
      </div>
      <button class="boxy-btn" type="button" aria-expanded="false" aria-controls="boxy-panel" aria-label="Ask Sanny's box">${FACE}</button>
      <div class="boxy-sparks" aria-hidden="true"></div>`;
    const panel = document.createElement('section');
    panel.className = 'boxy-panel'; panel.id = 'boxy-panel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', "Sanny's box");
    panel.innerHTML = `
      <header class="boxy-head">
        <div class="boxy-avatar boxy-mini">${FACE}</div>
        <div><b>Sanny's box</b><small>${API ? 'Answers only from her CV and this site, using Claude. Questions are logged so Sanny can see what visitors ask.' : 'Answers only from her CV and this site. Runs in your browser.'}</small></div>
        <button type="button" class="boxy-close" data-close aria-label="Close">×</button>
      </header>
      <div class="seg boxy-modes" role="group" aria-label="Mode">
        <button type="button" data-bmode="ask" aria-pressed="true">Ask</button>
        <button type="button" data-bmode="cook" aria-pressed="false">Cook up an idea</button>
      </div>
      <div class="boxy-log" data-log aria-live="polite"></div>
      <div class="boxy-chips" data-chips></div>
      <form class="boxy-form" data-form><input data-input autocomplete="off" placeholder="Has she built multi-agent systems?" aria-label="Your question"><button class="btn small primary" type="submit">Ask</button></form>`;
    document.body.append(pet, panel);

    const btn = pet.querySelector('.boxy-btn');
    const bubble = pet.querySelector('[data-bubble]'), bubbleText = pet.querySelector('[data-bubble-text]');
    const sparks = pet.querySelector('.boxy-sparks');
    const log = panel.querySelector('[data-log]'), chips = panel.querySelector('[data-chips]');
    const form = panel.querySelector('[data-form]'), input = panel.querySelector('[data-input]');
    const submit = form.querySelector('button');
    const mini = panel.querySelector('.boxy-mini');
    let mode = 'ask';

    // ----- mood (shared by the roaming box and the panel avatar) -----
    let moodTimer = 0;
    function setMood(m, back, ms = 1500) {
      pet.dataset.mood = m; mini.dataset.mood = m;
      clearTimeout(moodTimer);
      if (back) moodTimer = setTimeout(() => setMood(back), ms);
    }
    function burst(kind = 'spark') {
      if (still()) return;
      const glyph = kind === 'heart' ? '♥' : '✦';
      sparks.innerHTML = Array.from({ length: 7 }, (_, i) => `<i style="--a:${i * 51 + Math.random() * 20}deg;--d:${26 + Math.random() * 18}px">${glyph}</i>`).join('');
      sparks.classList.remove('go'); void sparks.offsetWidth; sparks.classList.add('go');
    }

    // ----- movement -----
    const pos = { x: innerWidth - BOX - 22, y: innerHeight - BOX - 18 }, vel = { x: 0, y: 0 };
    const mouse = { x: innerWidth / 2, y: innerHeight / 2, t: 0 };
    let state = 'corner'; // roam | corner
    let dismissed = false; try { dismissed = sessionStorage.getItem('boxy-away') === '1'; } catch (x) {}
    let wander = null, wanderAt = 0;
    const corner = () => ({ x: innerWidth - BOX - 22, y: innerHeight - BOX - 18 });
    let focus = null; // an element the box is explaining
    let nudge = null, rest = null;
    // Is the cursor on the box or its bubble? Worked out from positions, because enter/leave events
    // don't fire when the box moves away from under a cursor that is standing still.
    const inside = (r) => mouse.x >= r.left && mouse.x <= r.right && mouse.y >= r.top && mouse.y <= r.bottom;
    // The bubble only counts once the cursor has moved since it appeared (it may have popped up under a resting cursor).
    let bubbleShownAt = 0;
    // Likewise the box only counts if the cursor moved after the box last moved (it may have slid under the cursor).
    let movedAt = 0;
    const isOverPet = () => (mouse.t > movedAt && inside(btn.getBoundingClientRect())) || (!bubble.hidden && mouse.t > bubbleShownAt && inside(bubble.getBoundingClientRect()));
    // Never park on top of something clickable: step aside to the nearest free spot.
    const CONTROLS = 'a, button, input, select, textarea, [role="tab"], label, canvas, .phone';
    function blocks(x, y) {
      for (const [a, c] of [[.5, .5], [.15, .15], [.85, .15], [.15, .85], [.85, .85]]) {
        const el = document.elementsFromPoint(x + BOX * a, y + BOX * c).find((e) => !e.closest('.boxy, .boxy-panel'));
        if (el && el.closest(CONTROLS)) return true;
      }
      return false;
    }
    setInterval(() => {
      if (state !== 'roam' || !panel.hidden || !bubble.hidden || isOverPet() || focus || Math.hypot(vel.x, vel.y) > 0.4) return;
      if (!blocks(pos.x, pos.y)) return;
      const step = BOX + 26;
      const spots = [[0, step], [0, -step], [step, 0], [-step, 0], [step, step], [-step, step], [step, -step], [-step, -step], [0, 2 * step], [2 * step, 0], [-2 * step, 0]]
        .map(([dx, dy]) => ({ x: pos.x + dx, y: pos.y + dy }))
        .filter((q) => q.x > 8 && q.y > 70 && q.x < innerWidth - BOX - 8 && q.y < innerHeight - BOX - 8);
      const free = spots.find((q) => !blocks(q.x, q.y));
      if (free) nudge = { ...free, mx: mouse.x, my: mouse.y };
    }, 450);
    // How far the cursor is from a rectangle (0 when inside it).
    const gap = (r) => Math.hypot(Math.max(r.left - mouse.x, 0, mouse.x - r.right), Math.max(r.top - mouse.y, 0, mouse.y - r.bottom));
    // The visitor is reaching for the box or its bubble: hold still so the click lands.
    const reaching = () => isOverPet() || (mouse.t > movedAt && gap(btn.getBoundingClientRect()) < 18) || (!bubble.hidden && mouse.t > bubbleShownAt && gap(bubble.getBoundingClientRect()) < 140);
    function target(now) {
      if (panel.hidden && state === 'roam' && reaching()) return { x: pos.x, y: pos.y }; // someone is reaching for it: hold still
      if (focus && panel.hidden) {
        const r = focus.el.getBoundingClientRect();
        const away = gap(r) > 260 && !reaching();
        if (away || r.bottom < 0 || r.top > innerHeight) { endFocus(); bubble.hidden = true; clearTimeout(bubbleTimer); } // they've moved on
        else return { x: Math.min(r.right - 24, innerWidth - BOX - 12), y: Math.max(170, r.top - 24) };
      }
      if (state !== 'roam' || !panel.hidden) return corner();
      if (reaching()) return { x: pos.x, y: pos.y };
      const idle = now - mouse.t > 7000;
      if (idle) { // wander about on its own when the visitor stops moving
        nudge = null; rest = null;
        if (!wander || now > wanderAt) { wander = { x: 60 + Math.random() * (innerWidth - BOX - 120), y: 90 + Math.random() * (innerHeight - BOX - 140) }; wanderAt = now + 3500 + Math.random() * 2500; }
        return wander;
      }
      wander = null;
      const d = Math.hypot(mouse.x - (pos.x + BOX / 2), mouse.y - (pos.y + BOX / 2));
      if (nudge) { if (d < 320 && Math.hypot(mouse.x - nudge.mx, mouse.y - nudge.my) < 100) return nudge; nudge = null; } // stay in the free spot until the cursor moves on
      const ox = mouse.x > innerWidth - 200 ? -BOX - 46 : 46, oy = mouse.y > innerHeight - 200 ? -BOX - 40 : 34;
      // Close enough: settle on a fixed spot beside the cursor (never on it) and wait there, so it can be clicked.
      if (d < 150) { if (!rest) rest = { x: mouse.x + ox, y: mouse.y + oy }; return rest; }
      rest = null;
      return { x: mouse.x + ox, y: mouse.y + oy };
    }
    let last = performance.now();
    function frame(now) {
      const dt = Math.min(40, now - last) / 16.7; last = now;
      const t = target(now);
      const tx = Math.max(8, Math.min(innerWidth - BOX - 8, t.x)), ty = Math.max(70, Math.min(innerHeight - BOX - 8, t.y));
      vel.x += ((tx - pos.x) * 0.026 - vel.x * 0.27) * dt;
      vel.y += ((ty - pos.y) * 0.026 - vel.y * 0.27) * dt;
      pos.x += vel.x * dt; pos.y += vel.y * dt;
      const speed = Math.hypot(vel.x, vel.y);
      const hop = speed > 0.6 ? -Math.abs(Math.sin(now / 90)) * Math.min(10, speed * 1.6) : 0;
      const tilt = Math.max(-14, Math.min(14, vel.x * 1.4));
      const squash = 1 + Math.min(0.12, speed * 0.012);
      pet.style.transform = `translate3d(${pos.x}px, ${pos.y + hop}px, 0) rotate(${tilt}deg) scale(${squash}, ${2 - squash})`;
      pet.classList.toggle('moving', speed > 0.6);
      if (speed > 0.6) movedAt = now;
      if (!bubble.hidden && speed > 0.6 && !reaching()) placeBubble(); // re-place only while the box travels, never as someone reaches for it
      requestAnimationFrame(frame);
    }
    if (still()) pet.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
    else requestAnimationFrame(frame);
    addEventListener('resize', () => { if (still()) { const c = corner(); pos.x = c.x; pos.y = c.y; pet.style.transform = `translate3d(${c.x}px, ${c.y}px, 0)`; } });

    // Eyes follow the pointer wherever the box is, even when it's sulking in the corner.
    addEventListener('pointermove', (e) => {
      mouse.x = e.clientX; mouse.y = e.clientY; mouse.t = performance.now();
      if (still()) return;
      document.querySelectorAll('.boxy .bx-eyes, .boxy-mini .bx-eyes').forEach((g) => {
        const r = g.closest('svg').getBoundingClientRect();
        const dx = Math.max(-2.4, Math.min(2.4, (e.clientX - (r.left + r.width / 2)) / 90));
        const dy = Math.max(-1.8, Math.min(1.8, (e.clientY - (r.top + r.height / 2)) / 120));
        g.style.transform = `translate(${dx}px, ${dy}px)`;
      });
    });
    const blink = () => { document.querySelectorAll('.boxy, .boxy-mini').forEach((el) => el.classList.add('blink')); setTimeout(() => document.querySelectorAll('.blink').forEach((el) => el.classList.remove('blink')), 140); setTimeout(blink, 2400 + Math.random() * 3000); };
    if (!still()) setTimeout(blink, 1800);

    // ----- bubble -----
    const actsEl = bubble.querySelector('.bb-actions');
    function placeBubble() {
      const roomR = innerWidth - pos.x - BOX > 290, roomL = pos.x > 290, roomB = innerHeight - pos.y - BOX > 130, roomT = pos.y > 190;
      const cursorLeft = mouse.x < pos.x + BOX / 2, cursorAbove = mouse.y < pos.y + BOX / 2;
      const fx = roomR && (cursorLeft || !roomL), fy = roomB && (cursorAbove || !roomT);
      bubble.classList.toggle('flip-x', fx); bubble.classList.toggle('flip-y', fy);
    }
    let acts = [], bubbleTimer = 0, bubbleKind = '', helloAt = 0;
    function showBubble(text, actions = [], ms = 0, kind = '') {
      bubbleKind = kind; bubbleShownAt = performance.now();
      placeBubble();
      bubbleText.textContent = text;
      acts = actions;
      actsEl.innerHTML = actions.map((a, i) => `<button type="button" class="${a.cls || ''}" data-act="${i}">${esc(a.label)}</button>`).join('');
      actsEl.hidden = !actions.length;
      bubble.hidden = false;
      clearTimeout(bubbleTimer);
      if (ms) bubbleTimer = setTimeout(hideWhenFree, ms);
      if (kind === 'hello') helloAt = performance.now();
    }
    // Time's up, but never while the visitor is on the bubble reading it: check again shortly.
    function hideWhenFree() {
      if (isOverPet()) { bubbleTimer = setTimeout(hideWhenFree, 2500); return; }
      bubble.hidden = true; if (focus) endFocus();
    }
    bubble.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      e.stopPropagation(); bubble.hidden = true; clearTimeout(bubbleTimer);
      acts[+b.dataset.act].fn();
    });
    function behave() { // the visitor said no
      dismissed = true; try { sessionStorage.setItem('boxy-away', '1'); } catch (x) {}
      endFocus(); open(false);
      setMood('sad');
      showBubble('Okay… I\'ll behave myself.', [], 2600);
      state = 'corner';
      setTimeout(() => setMood('idle'), 5200);
    }
    function cheerUp() {
      setMood('happy', 'idle', 1600); burst('heart');
    }

    // ----- explain what the visitor is looking at -----
    const F = (id) => FACTS.find((f) => f.id === id);
    const EXPLAIN = [
      ['.carton-hero h1', "That's Sanny's motto: build every part for a reason, like the folds of a box.", 'design'],
      ['.face.fc-front', "This is a real packaging dieline, the flat sheet a box is cut from. Sanny has designed packaging, so she introduces herself as a box! Press “Fold it” to watch it fold.", 'design'],
      ['.face.fc-right', 'These are systems she built that run in production at a water utility: alert agents, a Q&A agent, flood-gauge readers and sensor anomaly detection.', 'multi'],
      ['.face.fc-back', 'Her tech stack, written like an ingredients list. Yes, “patience with vague requirements” is a real skill!', 'skills'],
      ['.barcode', "A real EAN-13 barcode, drawn by code. It uses a store-only prefix, so it can't match a real product.", null],
      ['.face.fc-left', "What drives her: learning deeply, not just learning more. She keeps asking how something can be useful, then turns the flood of information and tools out there into things that actually help people.", 'drive'],
      ['.face.fc-top', 'The lid! Fold the box and click it to jump to the demos.', null],
      ['.face.fc-bottom', '“Best before: keeps learning.” Her little joke, and also true.', null],
      ['.sticker', "Her quality seal! These systems run in production, were tested against real data before launch, and are secured: they run on the client's own servers and the agents can only read data, never change it.", 'eval'],
      ['#tab-agent', 'A rebuild of two agents she shipped for a water utility, on made-up data: a Q&A agent and a team of alert agents.', 'qa'],
      ['#tab-gauge', "Real image processing on a drawn gauge: it finds the waterline, measures the ticks, and refuses to guess when it can't see.", 'vision'],
      ['#tab-motion', 'Object detection running on your own device. Drop in a video and drag the line to count what crosses it.', 'motion'],
      ['#tab-tape', 'TapeSense, her own product that explains how a news release flows through to markets.', 'tapesense'],
      ['.gnode[data-node="detector"]', "The Detector watches the readings and raises an alert, unless a confirmed rule says it's a known false alarm.", 'anomaly'],
      ['.gnode[data-node="verifier"]', "The Verifier re-reads the raw data to make sure the alert isn't a glitch.", 'multi'],
      ['.gnode[data-node="explainer"]', 'The Explainer searches the equipment catalogue and writes a plain-language explanation.', 'rag'],
      ['.gnode[data-node="telegram"]', 'Alerts reach operators on Telegram with a chart, the way her real system does.', 'multi'],
      ['.gnode[data-node="operator"]', 'Operators mark alerts as real or false. Their feedback alone never changes the detector.', 'multi'],
      ['.gnode[data-node="feedback"]', 'The Feedback agent records who said what, with their role, and sorts it into a category.', 'multi'],
      ['.gnode[data-node="lead"]', "Only the technical lead can confirm a false alarm. That's the human in the loop.", 'multi'],
      ['.gnode[data-node="rule"]', "The Rule agent turns the lead's decision into a detection rule, so the same false alarm won't page anyone again.", 'multi'],
      ['.step.tool', 'A read-only database query: the agent can look, but it can never change anything.', 'qa'],
      ['.step.search', 'Hybrid search: keyword scores plus similarity scores, fused, so it finds the right page of the manual.', 'rag'],
      ['.step.verify', 'Every answer is checked against the raw data before it is shown.', 'eval'],
      ['.step.answer', 'The final answer, with a chart drawn from the same data the agent used.', 'qa'],
      ['.step.tg', "This is the message operators get on Telegram: what happened, what it probably means, and a chart.", 'multi'],
      ['#full-gauge canvas', 'Every frame it finds the gauge, finds the waterline, measures the ticks and converts to centimetres. Try turning the daylight down!', 'vision'],
      ['[data-steps]', 'The six steps of the reader. Watch them pass or fail live as you change the scene.', 'vision'],
      ['.strip', "Alerts fire only after 3 readings in a row over the line, and clear 5 cm under it, so waves don't make them flap.", null],
      ['[data-feed]', 'Who gets told what: operations hear about warnings, and the duty officer and client are added when it turns critical.', null],
      ['[data-storm]', 'Press it! The water rises and falls, and you can watch the alerts go out and clear by themselves.', null],
      ['[data-viewer]', 'Drop a video here. Detection runs in your browser, so nothing is uploaded anywhere.', 'motion'],
      ['.phone', 'TapeSense: pick a data release and follow how it moves rates, the dollar, stocks and crypto.', 'tapesense'],
      ['.bench svg', "Company Intel, a LangGraph system she's building: research, analysis, a fit check, then a draft that waits for her approval.", 'intel'],
      ['.honest', "This note tells you what's real and what's rebuilt on made-up data, because the client's data is confidential.", null],
      ['#contact .cta', "She's open to Applied AI, Forward Deployed and AI Solutions roles. Email works best!", 'looking'],
    ];
    function explainFor(node) {
      if (!node || !node.closest || node.closest('.boxy, .boxy-panel')) return null;
      const hits = EXPLAIN.map(([sel, text, fact]) => ({ el: node.closest(sel), text, fact })).filter((h) => h.el);
      if (hits.length) return hits.find((h) => hits.every((o) => o === h || o.el.contains(h.el))) || hits[0];
      const about = node.closest('#about .about-list > div');
      if (about) { const r = search(about.textContent, 1)[0]; if (r) return { el: about, text: r.f.text, fact: r.f.id }; }
      return null;
    }
    const offered = new Set();
    let hoverEl = null, hoverHit = null, hoverSince = 0, lastOffer = -1e9, lastDown = -1e9, hoverNo = 0, hoverOff = false;
    addEventListener('pointerover', (e) => {
      const h = explainFor(e.target);
      if (!h) { hoverEl = null; hoverHit = null; return; }
      if (h.el !== hoverEl) { hoverEl = h.el; hoverHit = h; hoverSince = performance.now(); }
    });
    addEventListener('pointerdown', () => (lastDown = performance.now()));
    function canOffer(now) {
      return roamable() && state === 'roam' && !dismissed && !hoverOff && panel.hidden && helloAt > 0 && now - helloAt > 3500 && (bubble.hidden || (bubbleKind === 'hello' && hoverSince > helloAt)) && !focus && !isOverPet()
        && now - lastOffer > 7000 && now - lastDown > 1500 && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '');
    }
    function endFocus() {
      if (focus) focus.el.classList.remove('boxy-focus');
      focus = null;
    }
    function offer(h) {
      offered.add(h.el); lastOffer = performance.now();
      focus = h; h.el.classList.add('boxy-focus');
      setMood('happy', 'idle', 1200);
      showBubble(pick(['Ooh, curious about this bit?', 'Want me to explain this part?', 'I know about this one! Want to hear?']), [
        { label: 'Yes, explain!', cls: 'bb-yes', fn: () => explainNow(h) },
        { label: 'No thanks', cls: 'bb-no', fn: declineHover },
      ], 7000);
    }
    function explainNow(h) {
      focus = h; h.el.classList.add('boxy-focus');
      setMood('talking', 'happy', 1600); burst();
      const f = h.fact && F(h.fact);
      showBubble(h.text, [
        ...(f ? [{ label: 'Tell me more', cls: 'bb-yes', fn: () => { endFocus(); open(true); say(`<p>${esc(f.text)}</p>${srcHtml(f.src)}`); setMood('talking', 'happy', 1400); } }] : []),
        { label: 'Got it!', cls: 'bb-no', fn: () => { endFocus(); setMood('happy', 'idle', 900); } },
      ], 15000);
    }
    function declineHover() {
      endFocus(); hoverNo++;
      if (hoverNo >= 2) { hoverOff = true; setMood('sad', 'idle', 2200); showBubble("Okay, I'll stop pointing things out.", [], 2400); }
    }
    setInterval(() => {
      const now = performance.now();
      if (mouse.t) {
        const under = document.elementsFromPoint(mouse.x, mouse.y).find((e) => !e.closest('.boxy, .boxy-panel'));
        const h = explainFor(under);
        if (!h) { hoverEl = null; hoverHit = null; }
        else if (h.el !== hoverEl) { hoverEl = h.el; hoverHit = h; hoverSince = now; }
      }
      if (hoverEl && hoverHit && !offered.has(hoverEl) && now - hoverSince > 1300 && canOffer(now)) offer(hoverHit);
    }, 250);

    // ----- panel -----
    const SUGGEST = {
      ask: ['Has she built multi-agent systems?', 'What has she shipped?', 'Can she work with clients?', 'What languages does she speak?', 'Does she know computer vision?'],
      cook: ['A support agent for an online shop', 'Monitoring alerts for a factory', 'Search over our policy documents', 'Reading meters from camera photos'],
    };
    const renderChips = () => { chips.innerHTML = SUGGEST[mode].map((x) => `<button type="button" class="boxy-chip">${esc(x)}</button>`).join(''); };
    const say = (html, who = 'box') => { log.insertAdjacentHTML('beforeend', `<div class="bmsg ${who}">${html}</div>`); log.scrollTop = log.scrollHeight; };
    const srcHtml = (src) => (src && src.length ? `<div class="bsrc">${src.map((x) => `<a href="${esc(x.href)}" ${x.demo ? `data-demo="${x.demo}"` : x.href.startsWith('http') || x.href.endsWith('.pdf') ? 'target="_blank" rel="noopener"' : ''}>${esc(x.label)}</a>`).join('')}</div>` : '');

    function reply(a) {
      const lead = a.none ? 'Hmm… ' : !a.live && a.src.length && !/^(Hi|That's one)/.test(a.text) ? `${pick(CHEER)} ` : '';
      const paras = (lead + a.text).split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join('');
      say(`${paras}${srcHtml(a.src)}`);
      if (a.none) setMood('sad', 'idle', 1800); else { setMood('talking', 'happy', 1300); setTimeout(() => setMood('happy', 'idle', 1200), 1300); burst(); }
    }
    let busy = false;
    async function ask(q) {
      say(esc(q), 'you');
      if (NOPE.test(q)) { say('<p>Oh… okay. I\'ll behave myself.</p>'); setTimeout(behave, still() ? 0 : 900); return; }
      setMood('thinking');
      const fixed = quick(q);
      if (fixed || !API || busy) { const a = fixed || answer(q); setTimeout(() => reply(a), still() ? 0 : 650); return; }
      busy = true; submit.disabled = true;
      say('<p class="muted small" data-typing>Thinking…</p>');
      const live = await askLive(q);
      log.querySelector('[data-typing]')?.closest('.bmsg')?.remove();
      busy = false; submit.disabled = false;
      reply(live || answer(q));
    }
    function cookUp(q) {
      say(esc(q), 'you');
      if (NOPE.test(q)) { say('<p>Oh… okay. I\'ll behave myself.</p>'); setTimeout(behave, still() ? 0 : 900); return; }
      const r = cook(q);
      say(`<div class="pot">${r.ingredients.map((f, i) => `<span class="ing" style="--i:${i}">${esc(f.name)}</span>`).join('')}</div><p class="muted small">Let's cook! Packing the ingredients…</p>`);
      setMood('cooking');
      setTimeout(() => {
        say(`<div class="recipe"><div class="r-title">Recipe: ${esc(r.title)}</div>
          <div class="r-sub">Ingredients from Sanny's work</div>
          <ul>${r.ingredients.map((f) => `<li><b>${esc(f.name)}</b>${f.src[0] ? ` <a href="${esc(f.src[0].href)}" ${f.src[0].demo ? `data-demo="${f.src[0].demo}"` : 'target="_blank" rel="noopener"'}>${esc(f.src[0].label)}</a>` : ''}</li>`).join('')}</ul>
          <div class="r-sub">How she'd cook it</div>
          <ol>${r.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
          <div class="r-foot">Ta-da! Mixed by simple rules from her CV, not a language model. For the real thing, <a href="mailto:synhong43@gmail.com">email Sanny</a>.</div></div>`);
        setMood('happy', 'idle', 1800); burst();
      }, still() ? 0 : 600 + r.ingredients.length * 380);
    }
    function setMode(m) {
      mode = m;
      panel.querySelectorAll('[data-bmode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.bmode === m)));
      input.placeholder = m === 'ask' ? 'Has she built multi-agent systems?' : 'What are you building or hiring for?';
      submit.textContent = m === 'ask' ? 'Ask' : 'Cook it';
      renderChips();
    }
    panel.querySelectorAll('[data-bmode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.bmode)));
    chips.addEventListener('click', (e) => { const c = e.target.closest('.boxy-chip'); if (c) (mode === 'ask' ? ask : cookUp)(c.textContent); });
    form.addEventListener('submit', (e) => { e.preventDefault(); const q = input.value.trim(); if (!q) return; input.value = ''; (mode === 'ask' ? ask : cookUp)(q); });
    log.addEventListener('click', (e) => {
      const a = e.target.closest('[data-demo]'); if (!a) return;
      e.preventDefault();
      document.querySelector(`#tab-${a.dataset.demo}`)?.click();
      document.querySelector('#demos')?.scrollIntoView({ behavior: still() ? 'auto' : 'smooth' });
    });

    function open(v) {
      panel.hidden = !v; btn.setAttribute('aria-expanded', String(v)); pet.classList.toggle('is-open', v);
      if (v) {
        bubble.hidden = true; endFocus();
        if (!log.children.length) { say(`<p>Hello hello! I'm Sanny's box, and I'm so happy you're here! Ask me anything about her work. I only answer from her CV and this site, and I'll show you where each answer comes from.</p>`); setMood('talking', 'happy', 1400); }
        input.focus();
      } else if (!dismissed && roamable()) state = 'roam';
    }
    btn.addEventListener('click', () => {
      if (panel.hidden) { if (dismissed) { dismissed = false; try { sessionStorage.removeItem('boxy-away'); } catch (x) {} } cheerUp(); open(true); }
      else open(false);
    });
    panel.querySelector('[data-close]').addEventListener('click', () => { open(false); btn.focus(); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { open(false); btn.focus(); } });

    // Arrival: hop out of the corner and say hello.
    setMood('idle'); setMode('ask');
    // If the welcome screen is up, wait until the visitor has come through it before saying hello;
    // otherwise the hello plays (and times out) hidden behind the welcome screen.
    const arrive = (fn) => {
      const root = document.documentElement;
      if (!root.classList.contains('wl')) return fn();
      const mo = new MutationObserver(() => { if (!root.classList.contains('wl')) { mo.disconnect(); fn(); } });
      mo.observe(root, { attributes: true, attributeFilter: ['class'] });
    };
    if (!dismissed) arrive(() => setTimeout(() => {
      if (!panel.hidden) return;
      if (roamable()) state = 'roam';
      setMood('happy', 'idle', 1400); burst();
      setTimeout(() => { if (!panel.hidden || dismissed || !bubble.hidden) return; showBubble('Hello hello! Can I help you?', [{ label: 'Yes please!', cls: 'bb-yes', fn: () => { cheerUp(); open(true); } }, { label: 'No thanks', cls: 'bb-no', fn: behave }], 9000, 'hello'); }, roamable() ? 1300 : 0);
    }, 2200));
    return { ask, cookUp, open };
  }

  window.Boxy = { init, answer, cook, search };
})();
