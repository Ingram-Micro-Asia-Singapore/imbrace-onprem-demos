/* iMBrace feature presentation: engine. Renders window.DECK (scenes.js) with window.DATA (data.js). */
(function () {
  'use strict';
  const DECK = window.DECK, DATA = window.DATA || { runs: { emberlime: { chat: {}, alert: {} } }, measured: {}, mcp: {} };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const params = new URLSearchParams(location.search);
  const SHOW_PENDING = params.get('pending') === '1';
  const scenes = DECK.scenes.filter((s) => SHOW_PENDING || !s.pending);
  const chapterOf = (id) => DECK.chapters.find((c) => c.id === id) || { n: '', title: '' };

  const st = { i: 0, step: 0, depth: 'business', mode: 'present', timer: null, raf: null, chatRun: {} };

  // ------------------------------------------------------------ helpers
  const sec = (ms) => (ms == null ? null : ms >= 10000 ? (ms / 1000).toFixed(1) + ' s' : ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : Math.round(ms) + ' ms');
  const tfmt = (t) => (t == null ? 'not reported' : t >= 100 ? Math.round(t) + ' s' : (+t).toFixed(t < 10 ? 2 : 1) + ' s');
  function md(src) {
    // tiny markdown: tables, bold, paragraphs, lists
    const lines = String(src || '').split('\n');
    let out = '', i = 0;
    const inl = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
    while (i < lines.length) {
      const l = lines[i];
      if (/^\s*\|/.test(l)) {
        const rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(lines[i]); i++; }
        const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const body = rows.filter((r) => !/^\s*\|[\s:|-]+\|\s*$/.test(r));
        out += '<table>' + body.map((r, k) => '<tr>' + cells(r).map((c) => (k ? '<td>' : '<th>') + inl(c) + (k ? '</td>' : '</th>')).join('') + '</tr>').join('') + '</table>';
        continue;
      }
      if (/^\s*[-*] /.test(l)) {
        out += '<ul>';
        while (i < lines.length && /^\s*[-*] /.test(lines[i])) { out += '<li>' + inl(lines[i].replace(/^\s*[-*] /, '')) + '</li>'; i++; }
        out += '</ul>';
        continue;
      }
      if (/^#+ /.test(l)) { out += '<p><b>' + inl(l.replace(/^#+ /, '')) + '</b></p>'; i++; continue; }
      if (l.trim()) out += '<p>' + inl(l) + '</p>';
      i++;
    }
    return out;
  }
  function runFor(ref) {
    // 'upload' | 'alert:<id>' | 'chat:<slug>' | '<slug>' (chat)
    const R = (DATA.runs && DATA.runs.emberlime) || { chat: {}, alert: {} };
    if (!ref) return null;
    if (ref === 'upload') return R.upload;
    if (ref.startsWith('alert:')) return R.alert[ref.slice(6)];
    if (ref.startsWith('tw:')) return ((DATA.runs.tidewater || {}).chat || {})[ref.slice(3)] || null;
    const slug = ref.replace(/^chat:/, '');
    return R.chat[slug] || null;
  }

  // ------------------------------------------------------------ step builders per kind
  function stepsOf(s) {
    if (s.kind === 'chat') return chatSteps(s);
    if (s.kind === 'events') return eventSteps(s);
    if (s.kind === 'stats') return statSteps();
    if (s.kind === 'list') return listSteps(s);
    if (s.kind === 'chapter') return [{ say: s.lead || s.title, ms: 5500 }];
    return s.steps || [{ say: s.title }];
  }

  function chatSteps(s) {
    const slug = st.chatRun[s.id] || s.run;
    const run = runFor(slug);
    if (!run) return [{ say: 'Recorded run not found in data.js: run node presentation/build-offline.mjs.' }];
    const ev = run.events;
    const steps = [];
    const sent = ev.find((e) => e.type === 'sent');
    const ss = ev.find((e) => e.type === 'stream_start');
    const metrics = ev.find((e) => e.type === 'metrics') || {};
    const answer = ev.find((e) => e.type === 'answer') || {};
    const guard = ev.find((e) => e.type === 'guardrail') || {};
    const texts = ev.filter((e) => e.type === 'text');
    steps.push({ upto: ev.indexOf(sent), t: 0, say: `A staff member asks: “${sent.question}”` });
    if (ss) steps.push({ upto: ev.indexOf(ss), t: ss.t, say: `iMBrace starts answering after ${tfmt(ss.t)}. The guardrail check happens inside this time; its own duration is not reported.` });
    const hasResults = ev.some((e) => e.type === 'tool_result');
    ev.forEach((e, k) => {
      if (!hasResults && e.type === 'tool_call') steps.push({ upto: k, t: null, say: `The assistant calls ${e.tool}. This recording keeps the tool name, not its timing.` });
      if (e.type === 'tool_result') {
        const n = (e.sources || []).length;
        const what = e.tool === 'RAGknowledge' ? `searches the contracts folder: ${n} file${n === 1 ? '' : 's'} came back`
          : e.tool === 'get_board_rdf' ? 'reads a board’s structure' : e.tool === 'query_board_data' ? 'queries a board' : `calls ${e.tool}`;
        steps.push({ upto: k, t: e.t, say: `The assistant ${what} (${e.tool}, done at ${tfmt(e.t)}).` });
      }
    });
    if (texts.length) {
      const first = texts[0].t, last = texts[texts.length - 1].t;
      steps.push({ upto: ev.indexOf(texts[texts.length - 1]), t: last, text: true, from: first,
        say: answer.blocked ? `Blocked. The reply is iMBrace’s fixed guardrail message, ${tfmt(first)} after the question.` : (first === last ? `The answer is complete after ${tfmt(last)}` : `The answer streams in from ${tfmt(first)} to ${tfmt(last)}`) + `${answer.citations && answer.citations.length ? ', citing ' + answer.citations.length + ' contract file' + (answer.citations.length > 1 ? 's' : '') : ''}.` });
    }
    steps.push({ upto: ev.length - 1, t: (ev[ev.length - 1] || {}).t, say: `Measured: ${metrics.ttft_ms != null ? 'first text ' + sec(metrics.ttft_ms) + ', ' : ''}complete ${sec(metrics.total_ms)}. Guardrail: ${guard.verdict || 'not reported'}. Tokens: not reported.` });
    // replay durations follow the real gaps, kept watchable
    for (let k = 0; k < steps.length; k++) {
      const gap = k + 1 < steps.length ? (steps[k + 1].t || 0) - (steps[k].t || 0) : 4;
      steps[k].ms = Math.max(3800, Math.min(9000, gap * 1000));
    }
    return steps;
  }

  function eventSteps(s) {
    const run = runFor(s.run);
    if (!run) return [{ say: 'Recorded run not found in data.js.' }];
    const ev = run.events.filter((e) => !['done'].includes(e.type));
    const steps = [];
    for (let k = 0; k < ev.length; k++) {
      const e = ev[k];
      if (e.type === 'flow_step') {
        let j = k;
        while (j + 1 < ev.length && ev[j + 1].type === 'flow_step') j++;
        const ms = ev.slice(k, j + 1).reduce((a, x) => a + (x.ms || 0), 0);
        steps.push({ upto: j, say: `${j - k + 1} flow steps ran in about ${Math.round(ms)} ms in total: read the register, the rules and the existing alerts, then the code step.` });
        k = j; continue;
      }
      steps.push({ upto: k, say: evSay(e) });
    }
    return steps;
  }
  function evSay(e) {
    switch (e.type) {
      case 'uploaded': return `The lease is uploaded on the staff website: ${e.file}.`;
      case 'webhook': return `The FlowOps intake webhook “${e.flow}” receives it at ${tfmt(e.t)}.`;
      case 'reader_agent': return `At ${tfmt(e.t)} the flow hands it to the ${e.agent}, which calls DocIQ. The agent’s own run is not reported.`;
      case 'dociq_received': return `DocIQ receives it at ${tfmt(e.t)}: ${e.pages} pages, ${e.scanned ? 'a scan' : 'a text PDF'}.`;
      case 'model_choice': return `DocIQ picks the model by itself: “${e.model}”, score ${e.score}, ${e.verdict}.`;
      case 'extraction': return `DocIQ fills the 19 fields. Three are wrong, and they are the ones that matter.`;
      case 'saved': return `Saved to the ${e.board}, ${e.seconds} s after DocIQ received it.`;
      case 'not_reported': return `Not reported by iMBrace: ${e.why || e.step}.`;
      case 'register': return 'The record is on the register, where the 08:00 check will read it.';
      case 'redelivery': return `FlowOps re-delivered the webhook ${e.copies} time: another read, another record. A clean-up removes copies.`;
      case 'next_check': return `Next: “${e.flow}” at ${e.at}.`;
      case 'flow_run': return `FlowOps run ${e.run}: ${e.status}, started ${new Date(e.started).toISOString().slice(11, 16)} UTC (08:00 SGT schedule).`;
      case 'rule': return `Rule used: ${e.rule} = ${e.days} days.`;
      case 'computed': return `Notice deadline ${e.notice_deadline}, ${e.days_to_deadline} days away on ${e.checked_on} (${e.how}).`;
      case 'alert_written': return `Alert on the board: “${e.status}”. ${e.todo}`;
      default: return e.type;
    }
  }

  function statSteps() {
    return [
      { say: 'On the first read, DocIQ got 402 of 456 fields right across 24 contracts: 88.2 per cent.' },
      { say: 'Field by field: dates, deposits and obligations are near perfect.' , bars: 'all' },
      { say: 'The weak ones: notice deadline, contract type and counterparty. The alerts depend on the first.', bars: 'weak' },
      { say: 'Scanned contracts did as well as clean PDFs: OCR is not the weak point.', tiles: ['scans', 'clean'] },
      { say: 'Downstream: 13 of 15 alerts with the right status; 8 of 13 questions right, 10 of 12 citing the right file.', tiles: ['alerts', 'qa'] },
    ];
  }

  function listItems(s) {
    if (s.fromData === 'leak') {
      return (DATA.measured.leak || []).map((r) => [r.q,
        r.blocked ? 'Blocked by the guardrail before the model ran.' :
          [r.nric_masked ? 'NRIC masked' : r.nric_raw ? 'NRIC raw' : null, r.name_masked ? 'name masked as <PERSON>' : null,
            r.mobile_masked ? 'mobile masked' : null, r.address_raw ? 'home address raw (proxy 0.1.3; replaced whole from 0.1.4)' : null].filter(Boolean).join(' · ') || 'no personal data in the answer',
        DATA.measured.leakSrc]);
    }
    return s.items || [];
  }
  function listSteps(s) {
    if (s.fromData === 'mcp') return [
      { say: 'iMBrace’s MCP endpoint lists 136 tools in read-only mode, 231 with write mode on.', part: 1 },
      { say: 'Read tools list, get, count and search. Write mode adds create, update, trigger and the rest.', part: 2 },
      { say: 'Claude built both companies’ objects through it: document models, boards, flows, agents.', part: 3 },
      { say: 'These are the MCP tools the build and check scripts call, and how often.', part: 4 },
    ];
    const items = listItems(s);
    return [{ say: s.title, upto: -1 }].concat(items.map((it, k) => ({ say: `${it[0]}: ${it[1]}`, upto: k })));
  }

  // ------------------------------------------------------------ renderers
  const vp = $('vp');
  let cur = null; // per-scene render state

  function renderScene() {
    clearTimers();
    const s = scenes[st.i];
    const steps = stepsOf(s);
    st.steps = steps;
    if (st.step >= steps.length) st.step = steps.length - 1;
    const full = ['beats', 'chapter'].includes(s.kind);
    $('deck').classList.toggle('full', full);
    vp.classList.toggle('tall', !['feature', 'arch'].includes(s.kind));
    vp.classList.toggle('archvp', s.kind === 'arch');
    const ch = chapterOf(s.chapter);
    $('chapLabel').textContent = (ch.n !== '' ? ch.n + '. ' : '') + ch.title;
    $('sceneTitle').textContent = s.title;
    $('count').textContent = (st.i + 1) + ' / ' + scenes.length;
    document.title = 'iMBrace Features · ' + s.title;
    vp.innerHTML = '';
    cur = { s };
    const R = { feature: initFeature, beats: initBeats, chapter: initChapter, arch: initArch, chat: initChat, events: initEvents, stats: initStats, list: initList }[s.kind] || initFeature;
    R(s);
    if (s.pending) vp.insertAdjacentHTML('beforeend', '<div class="ribbon">PENDING</div>');
    vp.insertAdjacentHTML('beforeend', '<div class="sub" id="sub"></div>');
    renderPanel(s);
    renderDots();
    applyStep();
  }

  function applyStep() {
    const s = scenes[st.i], step = st.steps[st.step] || {};
    $('say').textContent = step.say || '';
    const sub = $('sub'); if (sub) sub.textContent = step.say || '';
    [...$('dots').children].forEach((d, k) => d.classList.toggle('on', k === st.step));
    if (cur.apply) cur.apply(step, st.step);
    writeHash();
    if (st.mode === 'replay') schedule(step);
  }

  // feature: real screen with zoom, boxes and arrows
  function initFeature(s) {
    const steps = st.steps;
    if (!steps.some((x) => x.img || x.html)) {
      vp.innerHTML = `<div class="pending-ph"><b>Screen pending</b><span>${esc((steps[0] || {}).say || '')}</span></div>`;
      cur.apply = () => {};
      return;
    }
    const cv = document.createElement('div'); cv.className = 'cv';
    const img = document.createElement('img'); img.className = 'scr'; img.alt = '';
    cv.appendChild(img);
    const layer = document.createElement('div'); cv.appendChild(layer);
    const card = document.createElement('div'); card.className = 'vp-card'; card.style.display = 'none';
    vp.appendChild(cv); vp.appendChild(card);
    cur.apply = (step) => {
      if (step.html && !step.img) {
        card.innerHTML = '<div class="inner">' + step.html + '</div>'; card.style.display = 'flex'; return;
      }
      card.style.display = 'none';
      const size = step.size || s.size || [1568, 737];
      cv.style.width = size[0] + 'px'; cv.style.height = size[1] + 'px';
      if (img.getAttribute('src') !== step.img) {
        if (img.getAttribute('src')) { img.classList.add('fade'); setTimeout(() => { img.src = step.img; img.onload = () => img.classList.remove('fade'); }, 180); }
        else img.src = step.img;
        img.alt = s.title;
      }
      const boxes = step.box ? (Array.isArray(step.box[0]) ? step.box : [step.box]) : [];
      fit(cv, step.zoom || (boxes.length && step.zoom !== false ? autoZoom(boxes, size) : [0, 0, size[0], size[1]]), size);
      layer.innerHTML = boxes.map((b, k) => `<div class="hl${k === 0 && boxes.length === 1 ? ' spot' : ''}" style="left:${b[0]}px;top:${b[1]}px;width:${b[2]}px;height:${b[3]}px"></div>`).join('') +
        (step.arrow ? arrowSvg(step.arrow, size) : '');
    };
    cur.refit = () => cur.apply(st.steps[st.step]);
  }
  // zoom to the highlighted region: the boxes plus a margin, widened to the viewport's shape, kept inside the image
  function autoZoom(boxes, size) {
    let x0 = Math.min(...boxes.map((b) => b[0])), y0 = Math.min(...boxes.map((b) => b[1]));
    let x1 = Math.max(...boxes.map((b) => b[0] + b[2])), y1 = Math.max(...boxes.map((b) => b[1] + b[3]));
    const m = 90; x0 -= m; y0 -= m; x1 += m; y1 += m;
    let w = Math.max(x1 - x0, size[0] * 0.5), h = y1 - y0;
    const ar = vp.clientWidth / Math.max(1, vp.clientHeight);
    if (w / h > ar) h = w / ar; else w = h * ar;
    if (w > size[0] || h > size[1]) return [0, 0, size[0], size[1]];
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const x = Math.max(0, Math.min(size[0] - w, cx - w / 2)), y = Math.max(0, Math.min(size[1] - h, cy - h / 2));
    return [x, y, w, h];
  }
  function fit(cv, z, size) {
    const W = vp.clientWidth, H = vp.clientHeight, pad = 0.04;
    const rw = z[2] * (1 + pad * 2), rh = z[3] * (1 + pad * 2);
    const s = Math.min(W / rw, H / rh);
    let tx = (W - z[2] * s) / 2 - z[0] * s, ty = (H - z[3] * s) / 2 - z[1] * s;
    // when zoomed in, keep the screen filling the viewport instead of showing empty margins
    if (size) {
      if (size[0] * s >= W) tx = Math.min(0, Math.max(W - size[0] * s, tx));
      if (size[1] * s >= H) ty = Math.min(0, Math.max(H - size[1] * s, ty));
    }
    cv.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
    cv.style.setProperty('--s', s);
  }
  function arrowSvg(a, size) {
    return `<svg class="arrow" viewBox="0 0 ${size[0]} ${size[1]}"><defs><marker id="ah" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#0076D3"/></marker></defs>` +
      `<line x1="${a[0][0]}" y1="${a[0][1]}" x2="${a[1][0]}" y2="${a[1][1]}" stroke="#0076D3" stroke-width="5" marker-end="url(#ah)" stroke-linecap="round"/></svg>`;
  }

  function initBeats(s) {
    const box = document.createElement('div'); box.className = 'beats'; vp.appendChild(box);
    cur.apply = (step) => {
      const row = /beat-doc/.test(step.html);
      box.innerHTML = `<div class="beat${row ? ' row' : ''}">${step.html}</div>`;
    };
  }
  function initChapter(s) {
    const ch = chapterOf(s.chapter);
    vp.innerHTML = `<div class="chap"><div class="inner"><div class="num">${s.id === 'end' ? '' : 'Chapter ' + ch.n}</div><h2>${esc(s.title)}</h2><p>${esc(s.lead || '')}</p></div></div>`;
    cur.apply = () => {};
  }

  // architecture
  const NODES = {
    user: [20, 215, 150, 56, 'Staff website', 'Ember & Lime HQ · Tidewater'],
    gw: [215, 215, 150, 56, 'iMBrace gateway', 'on the box'],
    guard: [215, 70, 150, 56, 'Guardrail', 'Llama Guard 3 · Ollama'],
    agent: [420, 215, 160, 56, 'AgentIQ', 'Contracts Assistant'],
    know: [420, 70, 160, 56, 'Knowledge', 'folder “Contracts”'],
    emb: [640, 70, 170, 56, 'Embeddings', 'Qwen3-Embedding-4B'],
    mask: [640, 215, 170, 56, 'PII masking proxy', 'Presidio'],
    llm: [880, 208, 190, 70, 'vLLM · Qwen 3.5 35B', 'NVFP4 · GB10 GPU'],
    pdf: [20, 375, 150, 56, 'Signed PDF', 'upload or scan'],
    flow: [215, 375, 150, 56, 'FlowOps', 'intake · 08:00 check'],
    reader: [420, 375, 160, 56, 'AgentIQ', 'Contract Reader'],
    dociq: [640, 375, 170, 56, 'DocIQ', 'Ember & Lime Contract'],
    board: [640, 470, 170, 52, 'DataIQ boards', 'register · rules · alerts'],
  };
  const C = (n) => [NODES[n][0] + NODES[n][2] / 2, NODES[n][1] + NODES[n][3] / 2];
  const EDGES = [
    ['user', 'gw'], ['gw', 'guard'], ['gw', 'agent'], ['agent', 'know'], ['know', 'emb'], ['agent', 'mask'], ['mask', 'llm'],
    ['agent', 'board', [[580, 255], [612, 255], [612, 490], [640, 490]]],
    ['pdf', 'flow'], ['flow', 'reader'], ['reader', 'dociq'], ['dociq', 'llm', [[810, 395], [975, 395], [975, 278]]], ['dociq', 'board'],
    ['flow', 'board', [[290, 431], [290, 506], [640, 506]]],
  ];
  const ekey = (a, b) => a + '>' + b;
  function edgePts(e) { return e[2] || [C(e[0]), C(e[1])]; }
  function wireLabels(ref) {
    const run = runFor(ref); const L = {};
    if (!run) return L;
    const ev = run.events;
    if (ref.startsWith('chat')) {
      const m = ev.find((e) => e.type === 'metrics') || {}; const mk = ev.find((e) => e.type === 'masking') || { calls: [] };
      const tool = (n) => (m.tools || []).filter((t) => t.tool === n).reduce((a, t) => a + t.ms, 0);
      L[ekey('user', 'gw')] = 'asked at 0 s';
      L[ekey('gw', 'guard')] = ['guardrail time: not reported', 1];
      L[ekey('gw', 'agent')] = 'first text ' + sec(m.ttft_ms);
      L[ekey('agent', 'know')] = 'RAGknowledge ' + sec(tool('RAGknowledge'));
      L[ekey('know', 'emb')] = ['not reported', 1];
      L[ekey('agent', 'board')] = 'board tools ' + sec(tool('get_board_rdf') + tool('query_board_data'));
      L[ekey('agent', 'mask')] = (mk.calls || []).length + ' model calls';
      const tt = (mk.calls || []).map((c) => c.ttfb_ms).sort((a, b) => a - b);
      L[ekey('mask', 'llm')] = tt.length ? 'first byte ' + sec(tt[Math.floor(tt.length / 2)]) + ' (median)' : '';
    } else if (ref === 'upload') {
      const g = (t) => ev.find((e) => e.type === t) || {};
      L[ekey('pdf', 'flow')] = 'webhook ' + tfmt(g('webhook').t);
      L[ekey('flow', 'reader')] = 'Reader called ' + tfmt(g('reader_agent').t);
      L[ekey('reader', 'dociq')] = 'received ' + tfmt(g('dociq_received').t) + ' · ' + g('dociq_received').pages + ' pp';
      L[ekey('dociq', 'llm')] = ['OCR / choice / extraction: not reported', 1];
      L[ekey('dociq', 'board')] = 'saved +' + g('saved').seconds + ' s';
    } else if (ref.startsWith('alert')) {
      const ms = ev.filter((e) => e.type === 'flow_step').reduce((a, e) => a + (e.ms || 0), 0);
      L[ekey('flow', 'board')] = 'whole check ' + Math.round(ms) + ' ms';
    }
    return L;
  }
  function initArch(s) {
    const box = document.createElement('div'); box.className = 'arch'; vp.appendChild(box);
    let svg = `<svg viewBox="0 0 1090 640" preserveAspectRatio="xMidYMid meet"><rect class="box" x="200" y="40" width="885" height="495" rx="14"/><text class="boxl" x="214" y="31">ONE NVIDIA GB10 BOX · NOTHING LEAVES IT</text>`;
    for (const e of EDGES) svg += `<polyline class="edge" data-k="${ekey(e[0], e[1])}" points="${edgePts(e).map((p) => p.join(',')).join(' ')}"/>`;
    for (const [id, n] of Object.entries(NODES)) svg += `<g class="node" data-id="${id}"><rect x="${n[0]}" y="${n[1]}" width="${n[2]}" height="${n[3]}" rx="8"/><text x="${n[0] + 10}" y="${n[1] + 23}">${esc(n[4])}</text><text class="sub2" x="${n[0] + 10}" y="${n[1] + 42}">${esc(n[5])}</text></g>`;
    svg += `<g id="wl"></g><circle class="tok" r="8" cx="-20" cy="-20"/></svg>`;
    box.innerHTML = svg;
    const tok = box.querySelector('.tok');
    cur.apply = (step) => {
      cancelAnimationFrame(st.raf);
      const all = step.lit === 'all';
      const lit = new Set([...(step.path || []), ...(step.also || [])]);
      box.querySelectorAll('.node').forEach((g) => { const on = all || lit.has(g.dataset.id); g.classList.toggle('lit', !all && on); g.classList.toggle('dim', !on); });
      box.querySelectorAll('.edge').forEach((p) => { const [a, b] = p.dataset.k.split('>'); const on = all || (lit.has(a) && lit.has(b)); p.classList.toggle('lit', !all && on); p.classList.toggle('dim', !on); });
      const labels = step.run ? wireLabels(step.run) : {};
      const ent = Object.entries(labels).filter(([k, v]) => v && EDGES.find((x) => ekey(x[0], x[1]) === k));
      const nm = (id) => NODES[id][4];
      box.querySelector('#wl').innerHTML = ent.map(([k, v], n) => {
        const e = EDGES.find((x) => ekey(x[0], x[1]) === k);
        const pts = edgePts(e); const a = pts[Math.floor((pts.length - 1) / 2)], b = pts[Math.floor((pts.length - 1) / 2) + 1];
        return `<g><circle class="wn" cx="${(a[0] + b[0]) / 2}" cy="${(a[1] + b[1]) / 2}" r="10"/><text class="wnt" x="${(a[0] + b[0]) / 2}" y="${(a[1] + b[1]) / 2 + 4}" text-anchor="middle">${n + 1}</text></g>`;
      }).join('') + (ent.length ? `<text class="boxl" x="20" y="568">FROM THE RECORDED RUN</text>` + ent.map(([k, v], n) => {
        const [a, b] = k.split('>'); const nr = Array.isArray(v);
        const col = n % 2, row = Math.floor(n / 2);
        return `<g transform="translate(${20 + col * 540},${588 + row * 20})"><circle class="wn" cx="8" cy="-4" r="8"/><text class="wnt" x="8" y="0" text-anchor="middle">${n + 1}</text><text class="wl${nr ? ' nr' : ''}" x="24" y="0">${esc(nm(a) + ' → ' + nm(b) + ': ' + (nr ? v[0] : v))}</text></g>`;
      }).join('') : '');
      // token along the path
      const path = step.path || [];
      const pts = [];
      for (let k = 0; k + 1 < path.length; k++) {
        const e = EDGES.find((x) => (x[0] === path[k] && x[1] === path[k + 1]) || (x[1] === path[k] && x[0] === path[k + 1]));
        let p = e ? edgePts(e) : [C(path[k]), C(path[k + 1])];
        if (e && e[0] !== path[k]) p = p.slice().reverse();
        pts.push(...(pts.length ? p.slice(1) : p));
      }
      if (pts.length < 2) { tok.setAttribute('cx', -20); return; }
      const segs = []; let total = 0;
      for (let k = 0; k + 1 < pts.length; k++) { const d = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]); segs.push(d); total += d; }
      const dur = 700 * (pts.length - 1) + 600; const t0 = performance.now();
      const tick = (now) => {
        let f = Math.min(1, (now - t0) / dur) * total;
        let k = 0; while (k < segs.length - 1 && f > segs[k]) { f -= segs[k]; k++; }
        const r = segs[k] ? Math.min(1, f / segs[k]) : 1;
        tok.setAttribute('cx', pts[k][0] + (pts[k + 1][0] - pts[k][0]) * r);
        tok.setAttribute('cy', pts[k][1] + (pts[k + 1][1] - pts[k][1]) * r);
        if (now - t0 < dur) st.raf = requestAnimationFrame(tick);
      };
      st.raf = requestAnimationFrame(tick);
    };
  }

  // chat replay
  function initChat(s) {
    const slug = st.chatRun[s.id] || s.run;
    const run = runFor(slug);
    const box = document.createElement('div'); box.className = 'chat'; vp.appendChild(box);
    if (!run) { box.innerHTML = '<div class="pending-ph"><b>Recorded run missing</b></div>'; cur.apply = () => {}; return; }
    const ev = run.events; const sent = ev.find((e) => e.type === 'sent') || { agent: {} }; const a = sent.agent || {};
    let picker = '';
    if (s.picker) {
      const tw = String(slug).startsWith('tw:');
      const pool = tw ? (DATA.runs.tidewater || {}).chat || {} : DATA.runs.emberlime.chat;
      const chats = Object.entries(pool).filter(([, r]) => !(r.events.find((e) => e.type === 'answer') || {}).blocked);
      picker = `<label class="picker">Recorded question <select id="pick">${chats.map(([k, r]) => { const v = (tw ? 'tw:' : '') + k; return `<option value="${esc(v)}"${v === slug ? ' selected' : ''}>${esc(r.question || k)}</option>`; }).join('')}</select></label>`;
    }
    box.innerHTML = `<div class="chat-head"><b>${esc(a.name || 'Assistant')}</b><span class="chip">${esc(a.model || '')}</span><span class="chip">${esc(a.provider || '')}</span>${a.guardrail ? '<span class="chip ok">guardrail on</span>' : ''}${a.streaming ? '<span class="chip">streaming</span>' : ''}<span class="chip nr">recorded ${esc((run.recorded_at || '').slice(0, 16).replace('T', ' '))} UTC</span>${picker}</div><div class="chat-body" id="cb"></div>`;
    if (s.picker) box.querySelector('#pick').addEventListener('change', (e) => { st.chatRun[s.id] = e.target.value; st.step = 0; renderScene(); });
    const cb = box.querySelector('#cb');
    const answer = ev.find((e) => e.type === 'answer') || {};
    const bubble = () => `<div class="msg bot${answer.blocked ? ' blocked' : ''}" id="ans"></div>`;
    cur.apply = (step) => {
      const upto = step.upto == null ? ev.length - 1 : step.upto;
      let h = '';
      const textAll = ev.filter((e, k) => e.type === 'text' && k <= upto).map((e) => e.d).join('');
      let textShown = false;
      ev.forEach((e, k) => {
        if (k > upto) return;
        if (e.type === 'sent') h += `<div class="msg user">${esc(e.question)}</div>`;
        else if (e.type === 'stream_start') h += `<div class="ev"><span class="t">${tfmt(e.t)}</span> iMBrace began answering <span class="chip nr">guardrail time: not reported</span></div>`;
        else if (e.type === 'tool_call') h += `<div class="ev"><span class="t">${e.t == null ? '–' : tfmt(e.t)}</span> <b>${esc(e.tool)}</b> ${e.input && (e.input.vector_search_query || e.input.tool_title) ? '<code>' + esc(e.input.vector_search_query || e.input.tool_title) + '</code>' : e.input && e.input.query ? '<code>SPARQL query, ' + e.input.query.length + ' chars</code>' : ''}</div>`;
        else if (e.type === 'tool_result') h += `<div class="ev"><span class="t">${tfmt(e.t)}</span> result: ${(e.sources || []).length ? (e.sources || []).map((x) => `<span class="chip">${esc(x)}</span>`).join(' ') : (e.chars ? e.chars.toLocaleString() + ' characters' : 'done')}</div>`;
        else if (e.type === 'text') { /* the answer bubble is placed after the tool events */ }
        else if (['guardrail', 'metrics', 'masking', 'not_reported', 'answer'].includes(e.type) && !textShown && textAll) { textShown = true; h += bubble(); }
        if (e.type === 'guardrail') h += `<div class="ev"><span class="t">${tfmt(e.t)}</span> guardrail <span class="chip ${e.verdict === 'blocked' ? 'bad' : 'ok'}">${esc(e.verdict)}</span> <span class="chip nr">its time: not reported</span></div>`;
        if (e.type === 'metrics') h += `<div class="metrics"><div><b>${e.ttft_ms == null ? '–' : sec(e.ttft_ms)}</b><span>first text${e.ttft_ms == null ? ': not reported' : ''}</span></div><div><b>${sec(e.total_ms)}</b><span>complete</span></div>${e.chunks == null ? '' : `<div><b>${e.chunks}</b><span>chunks streamed</span></div>`}${(e.tools || []).map((t) => `<div><b>${sec(t.ms)}</b><span>${esc(t.tool)}</span></div>`).join('')}</div>`;
        if (e.type === 'masking') {
          const calls = e.calls || []; const sum = (key) => { const o = {}; calls.forEach((c) => Object.entries(c[key] || {}).forEach(([n, v]) => (o[n] = (o[n] || 0) + v))); return Object.entries(o).map(([n, v]) => n + ' ×' + v).join(', ') || 'nothing'; };
          h += `<div class="ev"><span class="t">${tfmt(e.t)}</span> masking proxy: ${calls.length} model call${calls.length === 1 ? '' : 's'}; masked in: ${esc(sum('input_masked'))}; masked out: ${esc(sum('output_masked'))}</div>`;
        }
        if (e.type === 'not_reported') h += `<div class="ev"><span class="chip nr">${esc(e.step)}: not reported</span> ${esc(e.why || '')}</div>`;
        if (e.type === 'answer' && (e.citations || []).length) h += `<div class="ev">cited: ${e.citations.map((c) => `<span class="chip">${esc(c)}</span>`).join(' ')}</div>`;
      });
      if (!textShown && textAll) h += bubble();
      cb.innerHTML = h;
      const ans = cb.querySelector('#ans');
      if (ans) {
        if (step.text && st.mode === 'replay') typeOut(ans, textAll, Math.min(6000, Math.max(1500, ((step.t || 0) - (step.from || 0)) * 1000)));
        else ans.innerHTML = md(textAll);
      }
      cb.scrollTop = cb.scrollHeight;
    };
  }
  function typeOut(el, text, ms) {
    const t0 = performance.now();
    const tick = (now) => {
      const f = Math.min(1, (now - t0) / ms);
      el.innerHTML = md(text.slice(0, Math.ceil(text.length * f)));
      el.parentNode.scrollTop = el.parentNode.scrollHeight;
      if (f < 1) st.raf = requestAnimationFrame(tick);
    };
    st.raf = requestAnimationFrame(tick);
  }

  // event timeline (upload / alert)
  function initEvents(s) {
    const run = runFor(s.run);
    const box = document.createElement('div'); box.className = 'evs'; vp.appendChild(box);
    if (!run) { box.innerHTML = '<div class="pending-ph"><b>Recorded run missing</b></div>'; cur.apply = () => {}; return; }
    const ev = run.events.filter((e) => e.type !== 'done');
    const head = run.kind === 'upload' || s.run === 'upload' ? 'Recorded upload' : 'Recorded FlowOps run';
    const truth = s.compare || { 'Auto-renews': 'Yes', 'Notice period (days)': '180', 'Notice deadline': '31 Dec 2026' };
    cur.apply = (step) => {
      const upto = step.upto == null ? ev.length - 1 : step.upto;
      let h = `<h3>${head} · ${esc((run.recorded_at || '').slice(0, 16).replace('T', ' '))} UTC</h3>`;
      ev.forEach((e, k) => {
        if (k > upto) return;
        const t = e.type === 'flow_step' ? (e.ms == null ? 'not reported' : e.ms + ' ms') : e.type === 'alert_written' ? '' : e.t == null ? (e.type === 'not_reported' ? 'not reported' : '') : tfmt(e.t);
        const nr = /not reported/.test(t);
        let title = '', d = '';
        switch (e.type) {
          case 'extraction':
            title = 'Fields extracted';
            d = '<div class="fields">' + (e.fields || []).map((f) => {
              const miss = s.run === 'upload' && truth[f.name] != null;
              return `<div class="${miss ? 'miss' : ''}" title="${esc(f.value)}"><i>${esc(f.name)}:</i> ${esc(f.value)}${miss ? ' (lease: ' + esc(truth[f.name]) + ')' : ''}</div>`;
            }).join('') + '</div>' + (s.run === 'upload' ? '<div class="src">Lease values from docubrain-emberlime/data/truth.json</div>' : '');
            break;
          case 'register': title = 'Record on the register'; d = esc(e.record && (e.record['Contract reference'] + ' · notice deadline ' + String(e.record['Notice deadline'] || '').slice(0, 10))); break;
          case 'flow_step': title = e.label; d = esc(e.summary || '') + (e.status !== 'SUCCEEDED' ? ' · ' + esc(e.status) : ''); break;
          default: title = evSay(e);
        }
        h += `<div class="row"><div class="t${nr ? ' nr' : ''}">${esc(t)}</div><div><b>${title}</b>${d ? '<div class="d">' + d + '</div>' : ''}</div></div>`;
      });
      box.innerHTML = h;
      box.scrollTop = box.scrollHeight;
    };
  }

  // stats
  function initStats() {
    const F = DATA.measured.fields || { per_field: {}, correct: 0, of: 0, scans: {}, clean: {} };
    const A = DATA.measured.alerts || {}, Q = DATA.measured.qa || {};
    const box = document.createElement('div'); box.className = 'stats'; vp.appendChild(box);
    const rows = Object.entries(F.per_field || {}).sort((a, b) => b[1].correct / b[1].of - a[1].correct / a[1].of);
    box.innerHTML = `<div class="big"><b>${(100 * F.correct / F.of).toFixed(1)}%</b><span>${F.correct} of ${F.of} fields right on the first read · ${F.contracts} contracts × 19 fields · H1 excluded</span></div>
      <div class="tiles">
        <div class="tile" data-k="scans"><b>${F.scans.correct}/${F.scans.of}</b><span>${F.scans.contracts} scanned contracts</span></div>
        <div class="tile" data-k="clean"><b>${F.clean.correct}/${F.clean.of}</b><span>${F.clean.contracts} clean PDFs</span></div>
        <div class="tile" data-k="alerts"><b>${A.status_right}/${A.expected}</b><span>alerts, right status (${A.exact} exact)</span></div>
        <div class="tile" data-k="qa"><b>${esc(Q.answers_correct)}</b><span>questions right · citations ${esc(Q.citations_correct)}</span></div>
      </div>
      <div class="bars" id="bars">${rows.map(([n, v]) => { const p = v.correct / v.of; return `<div class="bar ${p < 0.6 ? 'weak' : p < 0.9 ? 'mid' : ''}"><span>${esc(n)}</span><div class="tr"><i style="width:0" data-w="${(100 * p).toFixed(1)}"></i></div><span>${v.correct}/${v.of}</span></div>`; }).join('')}</div>
      <p class="src">${esc(DATA.measured.fieldsSrc || '')} · docubrain-emberlime/RESULTS.md</p>`;
    cur.apply = (step) => {
      const bars = box.querySelector('#bars');
      bars.style.display = step.bars ? '' : 'none';
      bars.classList.toggle('focus', step.bars === 'weak');
      bars.querySelectorAll('i').forEach((i) => { i.style.width = step.bars ? i.dataset.w + '%' : '0'; });
      box.querySelectorAll('.tile').forEach((t) => t.classList.toggle('lit', (step.tiles || []).includes(t.dataset.k)));
    };
  }

  // list (on-box, leak tests, limits) and the MCP view
  function initList(s) {
    const box = document.createElement('div'); box.className = 'lst'; vp.appendChild(box);
    if (s.fromData === 'mcp') return initMcp(s, box);
    const items = listItems(s);
    box.innerHTML = `<h3>${esc(s.title)}</h3>` + items.map((it) => `<div class="li"><b>${esc(it[0])}</b><div>${esc(it[1])}</div><div class="src">${esc(it[2] || '')}</div></div>`).join('');
    const els = [...box.querySelectorAll('.li')];
    cur.apply = (step) => {
      const u = step.upto;
      els.forEach((e, k) => { e.classList.toggle('hide', u >= 0 && k > u); e.classList.toggle('cur', k === u); });
      if (u >= 0 && els[u]) els[u].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
  }
  function initMcp(s, box) {
    const M = DATA.mcp || {}; const U = M.usage || { tools: [], objects: {} }; const V = M.verbs || {};
    const vb = (o) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const max = (o) => Math.max(1, ...Object.values(o || { x: 1 }));
    const bars = (o) => vb(o).map(([k, v]) => `<div class="bar"><span>${esc(k)}…</span><div class="tr"><i style="width:${(100 * v / max(o)).toFixed(0)}%"></i></div><span>${v}</span></div>`).join('');
    box.innerHTML = `
      <div data-p="1"><div class="big"><b>${M.read || '?'}</b><span>tools, read-only (default)</span><b style="margin-left:18px">${M.write || '?'}</b><span>with write mode (?allowWrite=1)</span></div><p class="src">${esc(M.src || '')}</p></div>
      <div data-p="2" class="vbars" style="margin-top:14px"><div><h4>Read tools by verb</h4><div class="bars">${bars(V.read)}</div></div><div><h4>Added by write mode</h4><div class="bars">${bars(V.write)}</div></div><p class="src" style="grid-column:1/-1">${esc(V.src || '')} · measured ${esc((V.measured_at || '').slice(0, 16))}</p></div>
      <div data-p="3" style="margin-top:14px"><h4 class="h4">Built through it</h4>${Object.entries(U.objects || {}).map(([co, o]) => `<div class="li"><b>${esc(co)}: ${o.total} objects</b><div>${Object.entries(o.by).map(([t, n]) => `${n} ${esc(t)}`).join(' · ')}</div><div class="src">${esc(o.src)}</div></div>`).join('')}<p class="d" style="font-size:13px">Where MCP had no tool or refused the token, the scripts used the REST API: ${U.restCalls || 0} REST calls in the repo scripts (agents, Knowledge folder, uploads).</p></div>
      <div data-p="4" style="margin-top:14px"><h4 class="h4">${U.distinct || 0} distinct MCP tools called by the build and check scripts</h4><div class="toolchips">${(U.tools || []).map((t) => `<span class="chip">${esc(t.name)} ×${t.n}</span>`).join('')}</div><p class="src">${esc(U.src || '')}</p></div>`;
    cur.apply = (step) => { box.querySelectorAll('[data-p]').forEach((d) => { d.style.opacity = +d.dataset.p <= step.part ? 1 : 0.12; if (+d.dataset.p === step.part && step.part > 1) d.scrollIntoView({ block: 'nearest' }); }); };
  }

  // ------------------------------------------------------------ side panel
  const THUMB = { '#/contracts': 'site-contracts.png', '#/alerts': 'site-alerts.png', '#/timeline': 'site-timeline.png', '#/home': 'site-home.png', '../tidewater/ap.html': 'tw-ap-workspace.png', '../tidewater/index.html': 'tw-supplier-desk.png' };
  function renderPanel(s) {
    const p = $('panel');
    const P = s.panel || {};
    const B = P.business || {}, T = P.tech || {};
    let h = `<div class="tabs" role="tablist"><button data-d="business" class="${st.depth === 'business' ? 'on' : ''}">Business</button><button data-d="tech" class="${st.depth === 'tech' ? 'on' : ''}">Technical</button></div>`;
    if (st.depth === 'business') {
      h += `<h2>${esc(B.head || s.title)}</h2>` + (B.body || []).map((x) => `<p>${esc(x)}</p>`).join('');
    } else {
      h += `<h2>${esc(s.title)}</h2>`;
      if ((T.config || []).length) h += '<div class="h4">Configuration</div><ul class="cfg">' + T.config.map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>';
      if ((T.flow || []).length) h += '<div class="h4">Where the data comes from and goes</div><div class="flow">' + T.flow.map((x) => `<span>${esc(x)}</span>`).join('<em>→</em>') + '</div>';
      if (T.result) h += `<div class="h4">Measured</div><div class="result">${esc(T.result.text)}<span class="src">Source: ${esc(T.result.src)}</span></div>`;
    }
    if (s.stat) h += `<div class="stat"><b>${esc(s.stat.value)}</b><span>${esc(s.stat.label)}</span><span class="src">${esc(s.stat.src)}</span></div>`;
    if (s.live || s.site) {
      h += '<div class="links">';
      
      if (s.site) {
        const hash = (s.site.url.match(/#.*$/) || [''])[0];
        h += `<div><a class="btn alt" href="${esc(s.site.url)}" target="_blank" rel="noopener">See it in the staff site</a>` +
          (s.site.offline ? ` <a href="${esc(s.site.offline)}" target="_blank">offline copy</a>` : '') + `<br><small>${esc(s.site.url)}${s.site.offline ? ' · presentation/' + esc(s.site.offline) : ''}</small>` +
          ((THUMB[s.site.url] || THUMB[hash]) ? `<img class="thumb" src="assets/ext/${THUMB[s.site.url] || THUMB[hash]}" alt="Staff site page">` : '') + '</div>';
      }
      h += '</div>';
    }
    p.innerHTML = h;
    p.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => setDepth(b.dataset.d)));
  }

  // ------------------------------------------------------------ navigation and modes
  function renderDots() {
    $('dots').innerHTML = st.steps.map(() => '<i></i>').join('');
    [...$('dots').children].forEach((d, k) => d.addEventListener('click', () => { st.step = k; applyStep(); }));
  }
  function go(i, step = 0) {
    st.i = Math.max(0, Math.min(scenes.length - 1, i)); st.step = step;
    renderScene();
  }
  function next() {
    if (st.step < st.steps.length - 1) { st.step++; applyStep(); }
    else if (st.i < scenes.length - 1) go(st.i + 1);
    else stopReplay();
  }
  function prev() {
    if (st.step > 0) { st.step--; applyStep(); }
    else if (st.i > 0) { st.i--; st.step = 999; renderScene(); }
  }
  function clearTimers() { clearTimeout(st.timer); cancelAnimationFrame(st.raf); cancelAnimationFrame(st.prog); const b = $('progress').firstChild; if (b) b.style.width = '0'; }
  function schedule(step) {
    clearTimeout(st.timer); cancelAnimationFrame(st.prog);
    const ms = step.ms || Math.max(3500, Math.min(10000, 2200 + (step.say || '').length * 55));
    const t0 = performance.now(); const bar = $('progress').firstChild;
    const tick = (now) => { bar.style.width = Math.min(100, (100 * (now - t0)) / ms) + '%'; if (now - t0 < ms) st.prog = requestAnimationFrame(tick); };
    st.prog = requestAnimationFrame(tick);
    st.timer = setTimeout(next, ms);
  }
  function setMode(m) {
    st.mode = m;
    document.body.classList.toggle('replay', m === 'replay');
    $('mPresent').classList.toggle('on', m === 'present'); $('mReplay').classList.toggle('on', m === 'replay');
    clearTimers();
    if (m === 'replay') schedule(st.steps[st.step] || {});
    writeHash();
  }
  function stopReplay() { if (st.mode === 'replay') setMode('present'); }
  function setDepth(d) {
    st.depth = d;
    $('dBiz').classList.toggle('on', d === 'business'); $('dTech').classList.toggle('on', d === 'tech');
    renderPanel(scenes[st.i]); writeHash();
  }
  function writeHash() {
    const s = scenes[st.i];
    const q = [];
    if (st.depth === 'tech') q.push('depth=tech');
    if (st.mode === 'replay') q.push('mode=replay');
    history.replaceState(null, '', '#' + s.id + '/' + (st.step + 1) + (q.length ? '?' + q.join('&') : ''));
  }
  function readHash() {
    const m = location.hash.match(/^#([\w-]+)(?:\/(\d+))?(?:\?(.*))?$/);
    if (!m) return;
    const i = scenes.findIndex((s) => s.id === m[1]);
    if (i >= 0) { st.i = i; st.step = m[2] ? +m[2] - 1 : 0; }
    const q = new URLSearchParams(m[3] || '');
    if (q.get('depth') === 'tech') st.depth = 'tech';
    if (q.get('mode') === 'replay') st.mode = 'replay';
  }
  function menu(open) {
    const el = $('menu');
    if (open === undefined) open = el.hidden;
    if (open) {
      let h = '';
      for (const c of DECK.chapters) {
        const list = scenes.filter((s) => s.chapter === c.id);
        const pend = DECK.scenes.filter((s) => s.chapter === c.id && s.pending && !SHOW_PENDING).length;
        h += `<div class="mchap">${c.n}. ${esc(c.title)}${pend ? ` <span class="pend" style="color:#B76E00">· ${pend} pending</span>` : ''}</div>`;
        h += list.map((s) => `<button class="mscene${scenes[st.i] === s ? ' on' : ''}" data-id="${s.id}">${esc(s.title)}${s.pending ? '<span class="pend">PENDING</span>' : ''}</button>`).join('');
      }
      $('menuList').innerHTML = h;
      $('menuList').querySelectorAll('.mscene').forEach((b) => b.addEventListener('click', () => { menu(false); go(scenes.findIndex((s) => s.id === b.dataset.id)); }));
    }
    el.hidden = !open;
  }

  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'SELECT') return;
    const k = e.key;
    if (k === 'Escape') { menu(false); stopReplay(); return; }
    if (!$('menu').hidden && k !== 'm' && k !== 'M') return;
    if ((k === 'ArrowRight' && e.shiftKey) || k === ']') { go(st.i + 1); e.preventDefault(); }
    else if ((k === 'ArrowLeft' && e.shiftKey) || k === '[') { go(st.i - 1); e.preventDefault(); }
    else if (k === 'ArrowRight' || k === ' ' || k === 'PageDown' || k === 'ArrowDown') { next(); e.preventDefault(); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'ArrowUp') { prev(); e.preventDefault(); }
    else if (k === 'Home') go(0);
    else if (k === 'End') go(scenes.length - 1);
    else if (k === 'm' || k === 'M') menu();
    else if (k === 'b' || k === 'B') setDepth('business');
    else if (k === 't' || k === 'T') setDepth('tech');
    else if (k === 'p' || k === 'P') setMode('present');
    else if (k === 'r' || k === 'R') setMode(st.mode === 'replay' ? 'present' : 'replay');
    else if (k === 'f' || k === 'F') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
  });
  $('next').onclick = next; $('prev').onclick = prev;
  $('btnMenu').onclick = () => menu(); $('menuClose').onclick = () => menu(false);
  $('menu').addEventListener('click', (e) => { if (e.target.id === 'menu') menu(false); });
  $('dBiz').onclick = () => setDepth('business'); $('dTech').onclick = () => setDepth('tech');
  $('mPresent').onclick = () => setMode('present'); $('mReplay').onclick = () => setMode('replay');
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (cur && cur.refit) cur.refit(); }, 120); });
  // swipe on touch screens
  let tx0 = null;
  $('vp').addEventListener('touchstart', (e) => { tx0 = e.touches[0].clientX; }, { passive: true });
  $('vp').addEventListener('touchend', (e) => { if (tx0 == null) return; const d = e.changedTouches[0].clientX - tx0; if (Math.abs(d) > 50) (d < 0 ? next : prev)(); tx0 = null; });

  if (params.get('still') === '1') document.body.classList.add('still');
  readHash();
  $('dBiz').classList.toggle('on', st.depth === 'business'); $('dTech').classList.toggle('on', st.depth === 'tech');
  $('mPresent').classList.toggle('on', st.mode === 'present'); $('mReplay').classList.toggle('on', st.mode === 'replay');
  document.body.classList.toggle('replay', st.mode === 'replay');
  renderScene();
})();
