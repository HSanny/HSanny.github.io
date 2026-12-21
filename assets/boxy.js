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
    { id: 'multi', name: 'Multi-agent alert triage', text: 'He built a multi-agent alert system with a LangGraph state graph: verifier, explainer, feedback and rule agents. It filters known false alerts, explains alerts on Telegram with charts and hybrid-search context, and turns false alerts approved by the technical lead into new detection rules.', tags: 'multi agent agents langgraph langgraph state graph orchestration alerts triage human in the loop approval telegram rules verifier explainer agentic workflow', src: [CV, demo('agent', 'Water-network demo')] },
    { id: 'qa', name: 'Operator Q&A agent', text: 'He built a tool-calling agent on his own orchestration layer that answers operators\' questions from operational databases and work-order PDFs, using read-only parameterised SQL tools, hybrid search and a provider-agnostic model layer (OpenAI, Anthropic, Azure OpenAI).', tags: 'chatbot assistant tool calling function calling sql rag retrieval documents pdf search llm openai anthropic azure claude gpt customer support question answering', src: [CV, demo('agent', 'Water-network demo')] },
    { id: 'eval', name: 'Evaluation and cost control', text: 'He evaluates against ground truth from production data, traces every step, caps steps and cost, handles rate limits, and cut tokens per question by about 84% with result compaction and on-demand context.', tags: 'evaluation eval testing metrics quality accuracy cost tokens latency tracing observability monitoring langsmith langfuse ragas guardrails reliability', src: [CV] },
    { id: 'rag', name: 'Hybrid search and RAG', text: 'Both production agents use hybrid search (keyword plus vector, pgvector) over documents: work-order PDFs for the Q&A agent and the sensor data catalogue for the alert explainer.', tags: 'rag retrieval search hybrid bm25 vector embeddings pgvector knowledge base documents chunking reranking', src: [CV] },
    { id: 'anomaly', name: 'Sensor anomaly detection', text: 'He designed fault detection for water-quality sensors with per-sensor baselines, CUSUM and LSTM models and DTW matching against known fault shapes, backtested against historical fault events.', tags: 'anomaly detection time series sensors iot forecasting cusum lstm dtw machine learning ml monitoring signals backtesting', src: [CV, demo('agent', 'Alert agents demo')] },
    { id: 'vision', name: 'Flood-gauge computer vision', text: 'He engineered two CPU-only water-level readers for flood gauges: SVM classification with OCR, and segmentation with edge-based waterline detection. He compared six OCR engines along the way.', tags: 'computer vision cv image camera ocr segmentation detection opencv cpu edge no gpu deeplab segformer yolo', src: [CV, demo('gauge', 'Gauge reader demo')] },
    { id: 'motion', name: 'Motion analyser', text: 'His motion analyser detects objects, tracks them between frames, counts line crossings and measures dwell time. The browser version on this site runs on your device.', tags: 'video tracking object detection counting people cars computer vision yolo coco', src: [demo('motion', 'Motion analyser demo')] },
    { id: 'deploy', name: 'Deployment and MLOps', text: 'He packages services as Docker containers on Hyper-V virtual machines on the client\'s own servers, built SCADA historian ingestion into a star-schema store, and runs scheduled jobs and health checks for each system.', tags: 'deployment deploy deployed deploying docker mlops devops on premise servers infrastructure scada data pipeline etl production ci cd', src: [CV] },
    { id: 'gientech', name: 'Banking and HR systems', text: 'At GienTech (2022) he worked as a full-stack developer: SIBS Connect for OCBC Malaysia, used by staff to look up accounts and approve operations with role-based access, deployed through Jenkins CI/CD; and an HR system in React, TypeScript and Django. He also migrated code to TypeScript and trained interns.', tags: 'bank banking finance fintech full stack frontend backend react typescript django hr enterprise ocbc jenkins mentoring web app', src: [CV] },
    { id: 'freelance', name: 'Freelance products', text: 'From 2022 to 2024 he built mini-programs, management systems and customer-service chatbots for small businesses, plus an e-commerce site with a recommendation engine and demand forecasting behind a customer chatbot (MongoDB).', tags: 'freelance startup small business e commerce shop retail recommendation forecasting chatbot mongodb product', src: [CV] },
    { id: 'tapesense', name: 'TapeSense', text: 'TapeSense is his own product: a macroeconomic knowledge graph that links economic events to market moves, checks each causal chain against real prices after every data release, and uses AI agents to explain markets and propose updates for human review.', tags: 'markets finance macro economics trading crypto stocks knowledge graph investment product side project', src: [demo('tape', 'TapeSense')] },
    { id: 'intel', name: 'Company Intel', text: 'Company Intel is a multi-agent research system he is building: it analyses companies from SEC filings and financial statements, applies lenses such as a job seeker\'s goals, and answers with citations. Still in progress.', tags: 'research agents langgraph sec filings financial analysis companies citations in progress side project', src: [CV] },
    { id: 'clients', name: 'Working with clients', text: 'He starts at the client\'s desk. On one project the client asked for far more than was needed and struggled to explain it, so he helped them define the real business problem first, then built the solution and iterated with the operators.', tags: 'client stakeholder communication requirements business problem consulting forward deployed solutions engineer customer facing people teamwork', src: [CV] },
    { id: 'skills', name: 'Tools and languages', text: 'Python, Java, TypeScript, JavaScript, React, FastAPI, Django, PostgreSQL, SQL Server, MongoDB, Docker; LangGraph, LangChain, MCP, pgvector, Azure OpenAI; PyTorch, scikit-learn, Hugging Face, OpenCV.', tags: 'skills stack tools languages programming python java typescript react fastapi django postgres sql mongodb docker langchain mcp pytorch tensorflow', src: [CV] },
    { id: 'edu', name: 'Education', text: 'Bachelor of Information Technology from the Australian National University (2017 to 2022), majoring in computer science and mathematics. He started a Master of IT in Business (AI) at Singapore Management University on a scholarship, currently on leave.', tags: 'education degree university anu smu master bachelor study school', src: [CV] },
    { id: 'lang', name: 'Languages', text: 'English (full professional), Mandarin and Cantonese (native), Japanese (conversational).', tags: 'languages speak chinese mandarin cantonese japanese english', src: [CV] },
    { id: 'design', name: 'Design', text: 'He has designed packaging and brand assets for a haircare line, which is why this page is a box.', tags: 'design packaging brand visual ui ux taste box', src: [] },
    { id: 'looking', name: 'What he\'s looking for', text: 'Applied AI, Forward Deployed and AI Solutions roles in Singapore. He is available now.', tags: 'hiring looking for job role open to work available availability start date notice when', src: [] },
  ];
  const PRIVATE = /\b(visa|ep|employment pass|sponsor\w*|salary|pay|compensation|expected|age|married|religion|nationality|citizen)\b/i;

  // ---------- Hybrid search ----------
  const STOP = new Set('a an the and or of for at in on is are was were be to with by from as it its he his him does did do has have had can what which who how why when where about any some your you me i my this that there these those tell sanny box please experience know knows good use used using built build work worked'.split(' '));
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
  function answer(q) {
    const t = q.trim();
    if (/^(hi|hello|hey|yo|hola|你好|こんにちは)\b/i.test(t)) return { text: "Hi! I'm Sanny's box. Ask me what he's built, what he knows, or how he works. I only answer from his CV and this site.", src: [] };
    if (PRIVATE.test(t)) return { text: "That's one for Sanny himself. Email him and he'll answer directly.", src: [{ label: 'Email Sanny', href: 'mailto:synhong43@gmail.com' }] };
    if (/\b(contact|email|reach|phone|linkedin|call)\b/i.test(t)) return { text: 'Email synhong43@gmail.com, or find him on LinkedIn. He replies within a working day.', src: [{ label: 'Email', href: 'mailto:synhong43@gmail.com' }, { label: 'LinkedIn', href: 'https://www.linkedin.com/in/sanny-hong-020781187' }] };
    if (/\b(shipped|projects?|portfolio|achievements?|delivered)\b/i.test(t)) {
      const list = ['multi', 'qa', 'anomaly', 'vision', 'gientech', 'tapesense'].map((id) => FACTS.find((f) => f.id === id));
      return { text: `Shipped: ${list.map((f) => f.name).join('; ')}. Ask me about any of them.`, src: [CV, demo('agent', 'Try the demos')] };
    }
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
      <g class="bx-eyes"><g class="bx-eye"><circle cx="48" cy="68" r="3.7"/></g><g class="bx-eye"><circle cx="66" cy="68" r="3.7"/></g></g>
      <ellipse class="bx-cheek" cx="42" cy="77" rx="4.2" ry="2.4"/><ellipse class="bx-cheek" cx="72" cy="77" rx="4.2" ry="2.4"/>
      <path class="bx-mouth" d="M53,78 q4,4 8,0"/>
      <ellipse class="bx-mouth-open" cx="57" cy="80" rx="3.4" ry="2.6"/>
      <path class="bx-arm" d="M28,74 q-9,-2 -12,-10"/>
    </g>
    <g class="bx-steam"><path d="M48,24 q-4,-6 0,-12"/><path d="M60,22 q-4,-6 0,-12"/><path d="M72,24 q-4,-6 0,-12"/></g>
  </svg>`;

  function init() {
    const root = document.createElement('div');
    root.className = 'boxy';
    root.innerHTML = `
      <div class="boxy-tease" data-tease hidden><button type="button" class="boxy-x" data-untease aria-label="Hide">×</button>Hi, I'm Sanny's box. Ask me anything about him.</div>
      <button class="boxy-btn" type="button" aria-expanded="false" aria-controls="boxy-panel" aria-label="Ask Sanny's box">${FACE}</button>
      <section class="boxy-panel" id="boxy-panel" role="dialog" aria-label="Sanny's box" hidden>
        <header class="boxy-head">
          <div class="boxy-avatar">${FACE}</div>
          <div><b>Sanny's box</b><small>Answers only from his CV and this site. Runs in your browser.</small></div>
          <button type="button" class="boxy-close" data-close aria-label="Close">×</button>
        </header>
        <div class="seg boxy-modes" role="group" aria-label="Mode">
          <button type="button" data-bmode="ask" aria-pressed="true">Ask</button>
          <button type="button" data-bmode="cook" aria-pressed="false">Cook up an idea</button>
        </div>
        <div class="boxy-log" data-log aria-live="polite"></div>
        <div class="boxy-chips" data-chips></div>
        <form class="boxy-form" data-form><input data-input autocomplete="off" placeholder="Has he built multi-agent systems?" aria-label="Your question"><button class="btn small primary" type="submit">Ask</button></form>
      </section>`;
    document.body.appendChild(root);

    const btn = root.querySelector('.boxy-btn'), panel = root.querySelector('.boxy-panel');
    const log = root.querySelector('[data-log]'), chips = root.querySelector('[data-chips]');
    const form = root.querySelector('[data-form]'), input = root.querySelector('[data-input]');
    const submit = form.querySelector('button');
    const tease = root.querySelector('[data-tease]');
    const avatar = root.querySelector('.boxy-avatar');
    let mode = 'ask';

    const SUGGEST = {
      ask: ['Has he built multi-agent systems?', 'What has he shipped?', 'Can he work with clients?', 'What languages does he speak?', 'Does he know computer vision?'],
      cook: ['A support agent for an online shop', 'Monitoring alerts for a factory', 'Search over our policy documents', 'Reading meters from camera photos'],
    };
    const renderChips = () => { chips.innerHTML = SUGGEST[mode].map((s) => `<button type="button" class="boxy-chip">${esc(s)}</button>`).join(''); };

    const setMood = (m) => { root.dataset.mood = m; };
    const say = (html, who = 'box') => { log.insertAdjacentHTML('beforeend', `<div class="bmsg ${who}">${html}</div>`); log.scrollTop = log.scrollHeight; };
    const srcHtml = (src) => (src && src.length ? `<div class="bsrc">${src.map((s) => `<a href="${esc(s.href)}" ${s.demo ? `data-demo="${s.demo}"` : s.href.startsWith('http') || s.href.endsWith('.pdf') ? 'target="_blank" rel="noopener"' : ''}>${esc(s.label)}</a>`).join('')}</div>` : '');

    function think(ms, fn) {
      setMood('thinking');
      setTimeout(() => { setMood('talking'); fn(); setTimeout(() => setMood('idle'), 1400); }, still() ? 0 : ms);
    }
    function ask(q) {
      say(esc(q), 'you');
      const a = answer(q);
      think(650, () => say(`<p>${esc(a.text)}</p>${srcHtml(a.src)}`));
    }
    function cookUp(q) {
      say(esc(q), 'you');
      const r = cook(q);
      const id = 'pot' + Date.now();
      say(`<div class="pot" id="${id}">${r.ingredients.map((f, i) => `<span class="ing" style="--i:${i}">${esc(f.name)}</span>`).join('')}</div><p class="muted small">Packing the ingredients…</p>`);
      setMood('cooking');
      const done = () => {
        setMood('talking');
        say(`<div class="recipe"><div class="r-title">Recipe: ${esc(r.title)}</div>
          <div class="r-sub">Ingredients from Sanny's work</div>
          <ul>${r.ingredients.map((f) => `<li><b>${esc(f.name)}</b>${f.src[0] ? ` <a href="${esc(f.src[0].href)}" ${f.src[0].demo ? `data-demo="${f.src[0].demo}"` : 'target="_blank" rel="noopener"'}>${esc(f.src[0].label)}</a>` : ''}</li>`).join('')}</ul>
          <div class="r-sub">How he'd cook it</div>
          <ol>${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
          <div class="r-foot">Mixed by simple rules from his CV, not a language model. For the real thing, <a href="mailto:synhong43@gmail.com">email Sanny</a>.</div></div>`);
        setTimeout(() => setMood('idle'), 1400);
      };
      setTimeout(done, still() ? 0 : 600 + r.ingredients.length * 380);
    }

    function setMode(m) {
      mode = m;
      root.querySelectorAll('[data-bmode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.bmode === m)));
      input.placeholder = m === 'ask' ? 'Has he built multi-agent systems?' : 'What are you building or hiring for?';
      submit.textContent = m === 'ask' ? 'Ask' : 'Cook it';
      renderChips();
    }
    root.querySelectorAll('[data-bmode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.bmode)));
    chips.addEventListener('click', (e) => { const c = e.target.closest('.boxy-chip'); if (!c) return; (mode === 'ask' ? ask : cookUp)(c.textContent); });
    form.addEventListener('submit', (e) => { e.preventDefault(); const q = input.value.trim(); if (!q) return; input.value = ''; (mode === 'ask' ? ask : cookUp)(q); });

    // Demo links switch the tab instead of reloading.
    log.addEventListener('click', (e) => {
      const a = e.target.closest('[data-demo]'); if (!a) return;
      e.preventDefault();
      document.querySelector(`#tab-${a.dataset.demo}`)?.click();
      document.querySelector('#demos')?.scrollIntoView({ behavior: still() ? 'auto' : 'smooth' });
    });

    function open(v) {
      panel.hidden = !v; btn.setAttribute('aria-expanded', String(v)); root.classList.toggle('is-open', v); tease.hidden = true;
      if (v) {
        if (!log.children.length) { setMood('talking'); say(`<p>Hi! I'm Sanny's box. I know what's in his CV and on this site, and I'll show you where each answer comes from. If I don't know, I'll say so.</p>`); setTimeout(() => setMood('idle'), 1400); }
        input.focus();
      }
    }
    btn.addEventListener('click', () => open(panel.hidden));
    root.querySelector('[data-close]').addEventListener('click', () => { open(false); btn.focus(); });
    root.querySelector('[data-untease]').addEventListener('click', (e) => { e.stopPropagation(); tease.hidden = true; try { sessionStorage.setItem('boxy-tease', '1'); } catch (x) {} });
    tease.addEventListener('click', () => open(true));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { open(false); btn.focus(); } });

    // Eyes follow the pointer a little; blink now and then.
    const eyes = root.querySelectorAll('.bx-eye');
    window.addEventListener('pointermove', (e) => {
      if (still()) return;
      root.querySelectorAll('.bx-eyes').forEach((g) => {
        const r = g.closest('svg').getBoundingClientRect();
        const dx = Math.max(-2, Math.min(2, (e.clientX - (r.left + r.width / 2)) / 120));
        const dy = Math.max(-1.6, Math.min(1.6, (e.clientY - (r.top + r.height / 2)) / 160));
        g.style.transform = `translate(${dx}px, ${dy}px)`;
      });
    });
    const blink = () => { root.classList.add('blink'); setTimeout(() => root.classList.remove('blink'), 140); setTimeout(blink, 2600 + Math.random() * 3200); };
    if (!still()) setTimeout(blink, 2000);

    let seen = false; try { seen = sessionStorage.getItem('boxy-tease') === '1'; } catch (x) {}
    if (!seen) setTimeout(() => { if (panel.hidden) tease.hidden = false; }, 3500);
    setMood('idle'); setMode('ask');
    return { ask, cookUp, open, answer, cook };
  }

  window.Boxy = { init, answer, cook, search };
})();
