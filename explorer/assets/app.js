/*
 * iMBrace explorer: the engine. Renders content.js (words) with bundle.js (recorded data). No network calls,
 * except in live mode (?live=1 on an http(s) page on the box), which asks the staff sites' own APIs and falls
 * back to the recordings when they do not answer.
 */
(function () {
  'use strict';
  const E = window.EXP, C = window.CONTENT, N = window.EXPNorm;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const params = new URLSearchParams(location.search);
  const LIVE = params.has('live') && /^https?:$/.test(location.protocol);
  const main = $('#main');
  const CO_BY_HASH = { uc1: 'emberlime', uc4: 'tidewater' };
  const MODULE = { staff: 'Staff site', decide: 'A person', intake: 'FlowOps · intake', classify: 'DocIQ', extract: 'DocIQ', flow: 'FlowOps', knowledge: 'Knowledge Hub', dataiq: 'DataIQ', llm: 'vLLM · Qwen 3.5', guard: 'Llama Guard 3', agent: 'AgentIQ', mask: 'PII masking proxy' };

  const S = {
    tab: 'intro', page: 0, mod: 0,
    uc: Object.fromEntries(Object.entries(C.ucs).map(([co, u]) => [co, { mode: u.defaultMode, depth: 'simple', run: null, idx: -1, playing: false, ctx: '', msg: null, answerShown: false, choice: {}, reveal: null }])),
  };
  let timer = null, revealTimer = null;

  /* ============================================================ helpers */
  const fmtSecs = (s) => (s == null ? null : s < 0.01 ? `${Math.round(s * 1000 * 10) / 10} ms` : s < 1 ? `${Math.round(s * 1000)} ms` : s < 120 ? `${Math.round(s * 10) / 10} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
  const shotSrc = (p) => (!p ? null : p.startsWith('ext/') ? E.paths.ext + p.slice(4) : p.startsWith('assets/') || p.startsWith('data/') ? p : E.paths.captures + p);
  function resolveFact(c) {
    if (c.objects) {
      const o = E.objects || {};
      const part = (co, name) => o[co] ? `${name}: ${o[co].total} iMBrace objects (${Object.entries(o[co].by).map(([k, n]) => `${n} ${k}`).join(', ')})` : '';
      return { tag: 'verified', text: `Built here through iMBrace’s own API. ${part('emberlime', 'Ember & Lime')}. ${part('tidewater', 'Tidewater')}.`, src: `${o.emberlime?.src} · ${o.tidewater?.src}` };
    }
    if (!c.fact) return c;
    const f = E.facts[c.fact];
    if (!f) return null;
    if (c.part === 'result' && f.result) return { tag: 'verified', text: f.result.text, src: f.result.src };
    if (f.stat) return { tag: 'verified', big: f.stat.value, text: f.stat.label, src: f.stat.src };
    if (f.result) return { tag: 'verified', text: f.result.text, src: f.result.src };
    return null;
  }
  function claimHTML(c0) {
    const c = resolveFact(c0);
    if (!c) return '';
    return `<div class="claim"><span class="tag ${c.tag}">${c.tag === 'vendor' ? 'Vendor says' : 'Verified here'}</span><div>${c.big ? `<b class="big">${esc(c.big)}</b>` : ''}${esc(c.text)}</div><span class="src">${c.tag === 'vendor' ? 'Source: ' : 'Evidence: '}${esc(c.src)}</span></div>`;
  }
  function shotHTML(p, cap) {
    const src = shotSrc(p);
    if (!src) return '';
    return `<button class="shot" data-zoom="${esc(src)}" data-cap="${esc(cap || p)}" aria-label="Enlarge screen: ${esc(cap || p)}"><img src="${esc(src)}" alt="${esc(cap || 'iMBrace screen')}" loading="lazy"></button>`;
  }
  // tiny, safe markdown: tables, headings, lists, bold, code
  function md(text) {
    const lines = String(text || '').split('\n');
    const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
    let out = '', i = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (/^\s*\|/.test(l)) {
        const rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(lines[i]); i++; }
        const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim());
        const body = rows.filter((r) => !/^\s*\|[\s:|-]+\|\s*$/.test(r));
        out += '<table>' + body.map((r, k) => `<tr>${cells(r).map((c) => (k === 0 ? `<th>${inline(c)}</th>` : `<td>${inline(c)}</td>`)).join('')}</tr>`).join('') + '</table>';
        continue;
      }
      if (/^\s*#{1,6}\s/.test(l)) { out += `<h4>${inline(l.replace(/^\s*#+\s/, ''))}</h4>`; i++; continue; }
      if (/^\s*([-*]|\d+\.)\s/.test(l)) {
        const ordered = /^\s*\d+\./.test(l);
        let items = '';
        while (i < lines.length && /^\s*([-*]|\d+\.)\s/.test(lines[i])) { items += `<li>${inline(lines[i].replace(/^\s*([-*]|\d+\.)\s/, ''))}</li>`; i++; }
        out += ordered ? `<ol>${items}</ol>` : `<ul>${items}</ul>`;
        continue;
      }
      if (/^\s*(---+|\*\*\*)\s*$/.test(l) || !l.trim()) { i++; continue; }
      let para = l; i++;
      while (i < lines.length && lines[i].trim() && !/^\s*(\||#|[-*]\s|\d+\.\s|---)/.test(lines[i])) { para += ' ' + lines[i]; i++; }
      out += `<p>${inline(para)}</p>`;
    }
    return out;
  }
  function openLightbox(src, cap) {
    const d = $('#lightbox');
    $('img', d).src = src; $('img', d).alt = cap || ''; $('figcaption', d).textContent = cap || '';
    d.showModal();
  }

  /* ============================================================ routing */
  function route() {
    const h = location.hash.replace('#', '');
    const m = h.match(/^intro-(\d)$/);
    if (CO_BY_HASH[h]) S.tab = h;
    else { S.tab = 'intro'; if (m) S.page = Math.min(C.intro.length - 1, Math.max(0, +m[1] - 1)); }
    stopTimers();
    for (const b of $$('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === S.tab));
    if (S.tab === 'intro') renderIntro(); else renderUC(CO_BY_HASH[S.tab]);
    document.title = S.tab === 'intro' ? 'iMBrace explorer' : `${C.ucs[CO_BY_HASH[S.tab]].tab} · iMBrace explorer`;
  }
  function stopTimers() { clearTimeout(timer); clearInterval(revealTimer); timer = null; revealTimer = null; for (const u of Object.values(S.uc)) u.playing = false; }
  $$('.tabs button').forEach((b) => b.addEventListener('click', () => {
    const t = b.dataset.tab;
    location.hash = t === 'intro' ? `intro-${S.page + 1}` : t;
  }));
  window.addEventListener('hashchange', route);

  /* ============================================================ tab 1: intro */
  function renderIntro() {
    const p = C.intro[S.page];
    const n = C.intro.length;
    let h = `<section class="intro" aria-labelledby="ih"><span class="eyebrow">${esc(p.kicker)}</span><h1 id="ih">${esc(p.title)}</h1><p class="lead">${esc(p.lead)}</p>`;
    if (p.modules) {
      const m = p.modules[S.mod];
      h += `<div class="mods"><div class="mod-list" role="group" aria-label="Modules">${p.modules.map((x, i) => `<button data-mod="${i}" aria-pressed="${i === S.mod}"><b>${esc(x.id)}</b><span>${esc(x.what)}</span></button>`).join('')}</div>
        <div class="mod-view"><h2 style="font-size:22px;margin-bottom:8px">${esc(m.id)}</h2>${shotHTML(m.shot, `${m.id} on the box: ${m.shot}`)}<p class="shot-cap">Real screen, iMBrace 2.0.0 on the box · ${esc(m.shot)}</p>${m.claims.map(claimHTML).join('')}</div></div>`;
    }
    if (p.claims && p.claims.length) h += `<div class="claims" style="margin-top:${p.modules ? 0 : 0}px">${p.claims.map(claimHTML).join('')}</div>`;
    if (p.onbox) {
      const rows = (E.facts.onbox?.items || []).filter((r) => Array.isArray(r));
      h += `<div class="onbox" aria-label="What runs on the box">${rows.map((r) => `<div class="row"><b>${esc(r[0])}</b><div>${esc(r[1])}<small>Verified here · ${esc(r[2])}</small></div></div>`).join('')}</div>`;
      h += `<div class="pane" style="margin-top:22px;padding:14px">${archSVG(null, true)}</div>`;
    }
    if (p.pair) h += `<div class="pair">${p.pair.map((x) => `<div><h3>${esc(x.head)}</h3><p>${esc(x.body)}</p>${shotHTML(x.shot, x.head + ': ' + x.shot)}<p class="shot-cap">${esc(x.shot)}</p>${x.claims.map(claimHTML).join('')}</div>`).join('')}</div>`;
    if (p.cases) {
      h += `<div class="cases">${Object.entries(C.ucs).map(([co, u]) => `<button class="case-card" data-go="${u.hash}"><span class="eyebrow">${esc(u.tab)} · ${esc(u.pkg)}</span><h2>${esc(u.company)}</h2><span>${esc(u.line)}</span><span class="big">${esc(u.card.stat)}</span><span class="note">${esc(u.card.src)}</span>${claimHTML(u.vendorOutcome)}<span class="chips">${u.chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</span><span class="go">Explore ${esc(u.short)} →</span></button>`).join('')}</div>`;
    }
    h += `</section><nav class="pager" aria-label="Pages"><button class="btn ghost" data-pg="-1" ${S.page === 0 ? 'disabled' : ''}>← Back</button><span class="count" aria-live="polite">${S.page + 1} / ${n} · ← →</span><button class="btn" data-pg="1" ${S.page === n - 1 ? 'disabled' : ''}>Next →</button></nav>`;
    main.innerHTML = h;
  }
  function introGo(d) {
    const n = C.intro.length;
    const p = Math.min(n - 1, Math.max(0, S.page + d));
    if (p !== S.page) { S.page = p; history.replaceState(null, '', `#intro-${p + 1}`); renderIntro(); window.scrollTo(0, 0); }
  }

  /* ============================================================ the architecture diagram */
  function archSVG(co, still) {
    const A = C.arch, u = co ? C.ucs[co] : null;
    const label = (k) => {
      if (u) {
        if (k === 'flow') return u.flowLabel; if (k === 'dataiq') return u.boardsLabel; if (k === 'agent') return u.agentLabel; if (k === 'decide') return u.decideLabel;
      }
      return A.nodes[k].label;
    };
    const ctr = (k) => ({ x: A.nodes[k].x + A.w / 2, y: A.nodes[k].y + A.h / 2 });
    const clip = (a, b) => { // point on a's rect border toward b
      const dx = b.x - a.x, dy = b.y - a.y; const sx = (A.w / 2 + 3) / Math.abs(dx || 1e-6), sy = (A.h / 2 + 3) / Math.abs(dy || 1e-6); const s = Math.min(sx, sy);
      return { x: a.x + dx * s, y: a.y + dy * s };
    };
    const CURVE = { 'dataiq|staff': [300, 150], 'decide|dataiq': [300, 312], 'agent|staff': [210, 330] };
    let edges = '';
    const seen = new Set();
    for (const [a, b, kind] of A.edges) {
      const key = [a, b].sort().join('|');
      if (seen.has(key)) continue; seen.add(key);
      const pa = ctr(a), pb = ctr(b);
      const cp = CURVE[key];
      let d;
      if (cp) { const s = clip(pa, { x: cp[0], y: cp[1] }), e = clip(pb, { x: cp[0], y: cp[1] }); d = `M${s.x},${s.y} Q${cp[0]},${cp[1]} ${e.x},${e.y}`; }
      else { const s = clip(pa, pb), e = clip(pb, pa); d = `M${s.x},${s.y} L${e.x},${e.y}`; }
      edges += `<path class="edge ${kind || ''}" data-e="${key}" d="${d}"/>`;
    }
    let nodes = '';
    for (const [k, n] of Object.entries(A.nodes)) {
      const [t1, t2] = label(k);
      const off = u && k === 'knowledge' && !u.knowledge;
      nodes += `<g class="node${off ? ' off' : ''}" data-n="${k}" ${still || off ? '' : `tabindex="0" role="button" aria-label="${esc(t1 + ', ' + t2)}"`} transform="translate(${n.x},${n.y})"><title>${esc(C.nodeHelp[k])}</title><rect width="${A.w}" height="${A.h}" rx="10"/><text x="12" y="22">${esc(t1)}</text><text class="sub" x="12" y="40">${esc(t2)}</text><text class="secs" x="0" y="-6"></text></g>`;
    }
    return `<svg class="arch" viewBox="0 0 760 470" role="img" aria-label="Architecture: staff site, FlowOps, DocIQ, DataIQ, AgentIQ, masking proxy, guardrail and the local model, all on one box">
      <rect class="box" x="150" y="8" width="604" height="456" rx="16"/><text class="boxlabel" x="168" y="452">One NVIDIA GB10 box · no data leaves it</text>
      ${edges}${nodes}</svg>`;
  }
  function paintArch(co) {
    const svg = $('#arch svg'); if (!svg) return;
    const U = S.uc[co];
    const steps = U.run ? U.run.steps : [];
    const st = steps[U.idx];
    const seenN = new Set(), seenE = new Set();
    for (let i = 0; i < Math.min(U.idx, steps.length); i++) { const p = pathOf(steps, i); p.forEach((n) => seenN.add(n)); edgesOf(p).forEach((e) => seenE.add(e)); }
    const curP = st ? pathOf(steps, U.idx) : [];
    const curE = new Set(edgesOf(curP));
    for (const g of $$('.node', svg)) {
      const k = g.dataset.n;
      g.classList.toggle('on', !!st && st.node === k);
      g.classList.toggle('seen', seenN.has(k) || curP.includes(k));
      const t = $('.secs', g);
      t.textContent = st && st.node === k ? (st.seconds != null ? `${fmtSecs(st.seconds)} in the real run` : '') : '';
    }
    for (const e of $$('.edge', svg)) { e.classList.toggle('on', curE.has(e.dataset.e)); e.classList.toggle('seen', seenE.has(e.dataset.e)); }
  }
  function pathOf(steps, i) {
    const st = steps[i];
    if (st.path && st.path.length) return st.path;
    const prev = i > 0 ? steps[i - 1].node : null;
    return prev && prev !== st.node ? [prev, st.node] : [st.node];
  }
  function edgesOf(p) { const o = []; for (let i = 1; i < p.length; i++) o.push([p[i - 1], p[i]].sort().join('|')); return o; }

  /* ============================================================ tabs 2 and 3: the explorer */
  function renderUC(co) {
    const u = C.ucs[co], U = S.uc[co];
    const siteHref = LIVE ? `${location.protocol}//${location.hostname}:${u.site.port}/` : E.paths.sites[co];
    main.innerHTML = `<div class="uc">
      <section class="uc-head" aria-label="What this use case shows">
        <div><span class="eyebrow">What this use case shows · ${esc(u.pkg)} · ${esc(u.company)} (fictional)</span>
          <h1>${esc(u.line)}</h1><p class="problem">${esc(u.problem)}</p><span class="src">Evidence: ${esc(u.problemSrc)}</span>
          <div class="chips">${u.chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div></div>
        <div class="uc-site"><a class="linkish" href="${esc(siteHref)}" target="_blank" rel="noopener">The customer’s own site: ${esc(u.site.label)} ↗</a><p class="note">${esc(u.site.behind)}${LIVE ? '' : ' This copy is the offline version, with recorded data.'}</p></div>
      </section>
      <div class="grid3">
        <section class="pane left" aria-label="Try it"><div class="pane-head"><h2>Try it</h2><div class="seg" role="group" aria-label="Mode"><button data-mode="ask" aria-pressed="${U.mode === 'ask'}">Ask the assistant</button><button data-mode="send" aria-pressed="${U.mode === 'send'}">Send a document</button></div></div><div class="pane-body" id="left"></div></section>
        <section class="pane" aria-label="How it flows through iMBrace"><div class="pane-head"><h2>How it flows through iMBrace</h2></div><div class="pane-body"><div id="arch">${archSVG(co)}</div><div id="ctl"></div><ol class="stations" id="stations" aria-label="Steps"></ol><div id="record"></div><div id="after" class="after"></div></div></section>
        <section class="pane right" aria-label="This step"><div class="pane-head"><h2>This step</h2><div class="seg" role="group" aria-label="Depth"><button data-depth="simple" aria-pressed="${U.depth === 'simple'}">Simple</button><button data-depth="tech" aria-pressed="${U.depth === 'tech'}">Technical</button></div></div><div class="pane-body" id="right" aria-live="polite"></div></section>
      </div>
      ${drawerHTML(co)}
    </div>`;
    paintLeft(co); paintRun(co);
  }

  /* ---------------- left: ask */
  function chatsFor(co) { return E.uc[co].chats; }
  function docsFor(co) { return E.uc[co].docs; }
  function topicOf(co, c) {
    const u = C.ucs[co];
    for (const t of u.topics) if ((t.groups && t.groups.includes(c.group)) || t.rx.test(c.question)) return t.name;
    return 'More questions';
  }
  function qBtn(co, c) {
    const U = S.uc[co];
    const on = U.run && U.run.kind === 'chat' && U.run.item.id === c.id;
    return `<button class="q" data-chat="${esc(c.id)}" aria-pressed="${on}">${esc(c.question)}<span class="meta">${c.blocked ? 'blocked by the guardrail · ' : ''}${c.seconds != null ? fmtSecs(c.seconds) + ' in the real run' : ''}</span></button>`;
  }
  function paintLeft(co) {
    const U = S.uc[co], u = C.ucs[co];
    const el = $('#left'); if (!el) return;
    $$('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === U.mode)));
    if (U.mode === 'ask') el.innerHTML = askHTML(co); else el.innerHTML = sendHTML(co);
  }
  function askHTML(co) {
    const U = S.uc[co], u = C.ucs[co];
    const chats = chatsFor(co);
    const general = chats.filter((c) => !c.context);
    const start = general.filter((c) => c.start);
    const groups = {};
    for (const c of general) if (!c.start) (groups[topicOf(co, c)] ||= []).push(c);
    const order = [...u.topics.map((t) => t.name), 'More questions'];
    const ctxDocs = docsFor(co).filter((d) => d.ref);
    const ctxDoc = ctxDocs.find((d) => d.id === U.ctx);
    const ctxChats = ctxDoc ? chats.filter((c) => c.context && c.context.ref === ctxDoc.ref) : [];
    let h = '';
    h += `<label class="ctx">About this ${u.docNoun} (optional)<select id="ctxsel"><option value="">Any ${u.docNoun}: questions about the whole company</option>${ctxDocs.map((d) => `<option value="${esc(d.id)}" ${d.id === U.ctx ? 'selected' : ''}>${esc(d.ref)} · ${esc(d.title)}</option>`).join('')}</select></label>`;
    h += `<form class="askbox" id="askform" autocomplete="off"><input id="askq" type="text" placeholder="Ask in your own words…" aria-label="Your question"><button class="btn" type="submit">Ask</button></form>`;
    h += `<p class="note">${LIVE ? 'Live: typed questions go to the real assistant on the box; if it does not answer, the closest recorded question is shown.' : 'Offline: answers are recorded; typed questions get the closest match.'}</p>`;
    h += `<div id="answer"></div>`;
    if (ctxDoc) {
      h += `<div class="start" style="margin-top:12px"><h3>About ${esc(ctxDoc.ref)}</h3>${ctxChats.length ? ctxChats.map((c) => qBtn(co, c)).join('') : `<p class="note" style="margin:0 0 8px">No questions recorded about this ${u.docNoun} yet. Typed questions are matched against all recordings, this ${u.docNoun} first.</p>`}</div>`;
    }
    h += `<div class="start" style="margin-top:12px"><h3>Start here</h3>${start.map((c) => qBtn(co, c)).join('')}</div>`;
    for (const t of order) if (groups[t]) h += `<div class="topic"><h3>${esc(t)}</h3>${groups[t].map((c) => qBtn(co, c)).join('')}</div>`;
    const n = chats.length, own = E.sources.chats[co];
    h += `<p class="note" style="margin-top:14px">${n} recorded answers from the ${co === 'emberlime' ? 'Contracts' : 'AP'} Assistant on the box${own && own.own < n ? ` (${own.own} from the explorer’s recordings, ${n - own.own} from earlier recordings)` : ''}.</p>`;
    return h;
  }
  function paintAnswer(co) {
    const el = $('#answer'); if (!el) return;
    const U = S.uc[co];
    if (!U.run || U.run.kind !== 'chat') { el.innerHTML = ''; return; }
    const c = U.run.item;
    const done = U.answerShown || U.idx >= U.run.steps.length - 1;
    let h = `<div class="answer${c.blocked ? ' blocked' : ''}">`;
    if (U.run.typed) h += `<p class="closest">${U.run.note ? esc(U.run.note) + ' ' : ''}${U.run.live ? 'Live answer from the assistant on the box.' : `Closest recorded question: “${esc(c.question)}”`}</p>`;
    else h += `<span class="eyebrow">${esc(c.question)}</span>`;
    if (!done) h += `<div class="working"><span class="spin"></span>The assistant is working: step ${U.idx + 1} of ${U.run.steps.length}. <button class="linkish" data-act="skip">Show the answer now</button></div>`;
    else {
      h += `<div class="md">${md(c.answer || '(no answer text in this recording)')}</div>`;
      const src = (c.sources && c.sources.length ? c.sources : c.retrieved || []).slice(0, 8);
      if (src.length) h += `<div class="srcs" aria-label="Sources">${src.map((s) => `<span>${esc(s)}</span>`).join('')}</div>`;
      h += `<p class="note">${c.seconds != null ? `${fmtSecs(c.seconds)} end to end in the real run` : ''}${c.recorded_at ? ` · recorded ${esc(c.recorded_at.slice(0, 16).replace('T', ' '))} UTC` : ''}${c.summaryOnly ? ' · this recording keeps the total time and tool names only' : ''}</p>`;
    }
    el.innerHTML = h + '</div>';
  }

  /* typed questions: closest recorded question (BM25 over question + context) */
  const STOP = new Set('a an the and or of to in on for is are was were be do does did we our us i me my you your it its this that these those what which who whom when where why how any all with from by at as about can could should would will there their them they have has had not no if than then so per'.split(' '));
  const toks = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9/.-]+/g, ' ').split(/\s+/).map((w) => w.replace(/^[./-]+|[./-]+$/g, '')).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => w.replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1'));
  function closest(co, q, ctxDoc) {
    const chats = chatsFor(co);
    const docs = chats.map((c) => toks([c.question, c.context ? `${c.context.ref} ${c.context.title || ''} ${c.context.counterparty || c.context.supplier || ''}` : ''].join(' ')));
    const avg = docs.reduce((s, d) => s + d.length, 0) / Math.max(1, docs.length);
    const df = {};
    for (const d of docs) for (const w of new Set(d)) df[w] = (df[w] || 0) + 1;
    const qt = toks(q + (ctxDoc ? ` ${ctxDoc.ref} ${ctxDoc.title} ${ctxDoc.counterparty || ''}` : ''));
    let best = -1, bestScore = 0;
    docs.forEach((d, i) => {
      let s = 0;
      for (const w of new Set(qt)) {
        const f = d.filter((x) => x === w).length; if (!f) continue;
        const idf = Math.log(1 + (docs.length - df[w] + 0.5) / (df[w] + 0.5));
        s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.length / avg));
      }
      const c = chats[i];
      if (ctxDoc && c.context && c.context.ref === ctxDoc.ref) s *= 1.5;
      if (!ctxDoc && c.context) s *= 0.6;
      if (c.blocked) s *= 0.9;
      if (s > bestScore) { bestScore = s; best = i; }
    });
    if (best < 0) return { chat: chats.find((c) => c.start && !c.blocked) || chats.find((c) => !c.blocked) || chats[0], none: true };
    return { chat: chats[best], none: false };
  }
  async function ask(co, text) {
    const U = S.uc[co];
    const ctxDoc = docsFor(co).find((d) => d.id === U.ctx);
    if (LIVE) {
      try {
        const live = await askLive(co, text, ctxDoc);
        if (live) { startRun(co, { kind: 'chat', item: live, steps: live.steps, typed: true, live: true }); return; }
      } catch (e) { U.liveError = String(e.message || e); }
    }
    const r = closest(co, text, ctxDoc);
    startRun(co, { kind: 'chat', item: r.chat, steps: r.chat.steps, typed: true, note: (U.liveError ? `Live call failed (${U.liveError}).` : '') + (r.none ? ' No recorded question shares a word with yours; here is a starting one.' : ''), asked: text });
  }
  async function askLive(co, text, ctxDoc) {
    const port = C.ucs[co].site.port;
    const base = `${location.protocol}//${location.hostname}:${port}`;
    const sent = ctxDoc ? `About ${C.ucs[co].docNoun} ${ctxDoc.ref} (${ctxDoc.counterparty || ''}, ${ctxDoc.title}): ${text}` : text;
    if (co === 'emberlime') {
      const r = await fetch(base + '/api/run/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: sent }) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const raw = await r.text();
      const events = raw.split('\n').filter((l) => l.startsWith('data:')).map((l) => { try { return JSON.parse(l.slice(5)); } catch { return null; } }).filter(Boolean);
      if (!events.length) throw new Error('no events');
      return N.chat(co, 'live', { question: text, sent, events, src: 'live, ' + base + '/api/run/chat', recorded_at: new Date().toISOString() }, {});
    }
    const t0 = performance.now();
    const r = await fetch(base + '/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: sent }) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const a = await r.json();
    const secs = Math.round((performance.now() - t0) / 10) / 100;
    const events = [{ type: 'sent', t: 0, question: sent, agent: { name: 'Tidewater AP Assistant' } }, ...(a.tools || []).map((tool) => ({ type: 'tool_call', tool, t: null })), { type: 'text', d: a.text || '', t: secs }, { type: 'guardrail', verdict: a.guardrail ? 'blocked' : 'passed', t: secs, basis: 'live, staff site /api/chat' }, { type: 'answer', blocked: !!a.guardrail, citations: [], t: secs }, { type: 'done', t: secs }];
    return N.chat(co, 'live', { question: text, sent, events, src: 'live, ' + base + '/api/chat', recorded_at: new Date().toISOString(), summary_only: true }, {});
  }

  /* ---------------- left: send */
  function docBtn(co, d) {
    const U = S.uc[co];
    const on = U.run && U.run.kind === 'doc' && U.run.item.id === d.id;
    const thumb = d.thumb ? `<img src="${esc(d.thumb)}" alt="" loading="lazy" draggable="false">` : '';
    const badge = co === 'tidewater' ? (d.kind || '') : (d.hero ? 'Lease, live drop' : '');
    return `<button class="doc" draggable="true" data-doc="${esc(d.id)}" aria-pressed="${on}" title="${esc(d.file || '')}"><span class="th">${thumb}</span>${esc(d.title)}${badge ? `<br><span class="badge">${esc(badge)}</span>` : ''}</button>`;
  }
  function sendHTML(co) {
    const U = S.uc[co], u = C.ucs[co];
    const docs = docsFor(co);
    const start = docs.filter((d) => d.start);
    const rest = docs.filter((d) => !d.start);
    const pack = E.samplePack[co] || E.samplePack.all;
    let h = `<div class="start"><h3>Start here</h3><div class="tray">${start.map((d) => docBtn(co, d)).join('')}</div></div>`;
    h += `<div class="drop" id="drop" tabindex="0" role="button" aria-label="Drop zone: drop a sample document here, or select a document above"><b>Drag a document here</b><br>or click one above. PDFs from your desktop work too.<br><label class="linkish" style="display:inline-block;margin-top:6px">Choose a file…<input type="file" id="filepick" accept="application/pdf,.pdf" class="sr"></label></div>`;
    if (U.msg) h += `<div class="msg" role="status">${U.msg}</div>`;
    if (U.run && U.run.kind === 'doc') {
      const d = U.run.item;
      h += `<div class="picked">${d.thumb ? `<img src="${esc(d.thumb)}" alt="">` : '<span></span>'}<div><b>${esc(d.title)}</b><br><span class="note">${esc(d.file || '')}${d.counterparty ? ' · ' + esc(d.counterparty) : ''}</span>${d.summary ? `<br><span class="note">${esc(d.summary)}</span>` : ''}</div></div>`;
    }
    // all documents, grouped
    const groups = {};
    for (const d of rest) {
      const g = co === 'tidewater' ? `${d.case || ''} · ${caseTitle(co, d.case)}` : ({ lease: 'Leases', supply: 'Supply', equipment: 'Equipment', software: 'Software', service: 'Services', licence: 'Licences', insurance: 'Insurance' }[d.kind] || 'Contracts');
      (groups[g] ||= []).push(d);
    }
    h += `<details class="all"><summary>All ${docs.length} sample documents</summary>${Object.entries(groups).map(([g, l]) => `<div class="casegroup"><h4>${esc(g)}</h4><div class="tray">${l.map((d) => docBtn(co, d)).join('')}</div></div>`).join('')}</details>`;
    if (pack) h += `<p class="note" style="margin-top:12px"><a href="${esc(pack.path)}" download>Download the sample documents</a> (${Math.round(pack.bytes / 1024 / 102.4) / 10} MB zip) to try dropping a file from your desktop.</p>`;
    const src = E.sources.docs[co];
    h += `<p class="note">${docs.length} documents with recorded runs${src ? ` (${src.own} from the explorer’s run recordings, ${src.fallback} adapted from earlier recordings)` : ''}.</p>`;
    return h;
  }
  function caseTitle(co, cs) {
    const inv = docsFor(co).find((d) => d.case === cs && /INV/.test(d.kind || ''));
    const m = inv && inv.steps.find((s) => s.out && s.out.status);
    return m ? (m.out.exception_type || m.out.status) : (inv && inv.status) || 'case';
  }
  async function sha256(buf) {
    if (window.crypto && crypto.subtle) {
      const h = await crypto.subtle.digest('SHA-256', buf);
      return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    return sha256js(new Uint8Array(buf));
  }
  async function handleFile(co, file) {
    const U = S.uc[co];
    U.msg = `<span class="spin" style="display:inline-block;vertical-align:-2px"></span> Reading ${esc(file.name)}…`;
    paintLeft(co);
    let hit = null;
    try { const h = await sha256(await file.arrayBuffer()); hit = E.fingerprints[h]; } catch (e) { /* fall through to the honest message */ }
    if (hit) {
      const otherCo = hit.company && hit.company !== co ? hit.company : null;
      const d = (otherCo ? docsFor(otherCo) : docsFor(co)).find((x) => x.id === hit.docId || x.file === hit.file);
      if (otherCo) {
        U.msg = `${esc(file.name)} is one of ${esc(C.ucs[otherCo].company)}’s sample documents. <a href="#${C.ucs[otherCo].hash}">Open ${esc(C.ucs[otherCo].tab)}</a> and drop it there.`;
        paintLeft(co); return;
      }
      if (d) { U.msg = `Recognised ${esc(file.name)}: the sample “${esc(d.title)}”. Playing its recorded run.`; startRun(co, { kind: 'doc', item: d, steps: d.steps }); return; }
    }
    const near = closestDoc(co, file.name);
    U.msg = `This offline copy can only read the sample documents; on the live system DocIQ would read “${esc(file.name)}”. The closest sample is <b>${esc(near.title)}</b>. <button class="linkish" data-doc-send="${esc(near.id)}">Send that one instead</button>`;
    paintLeft(co);
  }
  function closestDoc(co, name) {
    const t = toks(name.replace(/\.pdf$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2'));
    let best = null, bs = -1;
    for (const d of docsFor(co)) {
      const dt = toks(`${d.title} ${d.file} ${d.kind || ''} ${d.counterparty || ''}`.replace(/([a-z])([A-Z])/g, '$1 $2'));
      let s = t.filter((w) => dt.includes(w)).length + (d.start ? 0.1 : 0);
      if (/inv/i.test(name) && /INV/.test(d.kind || '')) s += 0.5;
      if (/lease|tenan/i.test(name) && d.kind === 'lease') s += 0.5;
      if (s > bs) { bs = s; best = d; }
    }
    return best;
  }

  /* ---------------- runs: play, pause, step */
  function startRun(co, run) {
    const U = S.uc[co];
    stopTimers();
    U.run = run; U.idx = 0; U.answerShown = false; U.choice = {}; U.reveal = null;
    if (run.kind === 'doc' && !(U.msg || '').includes('Recognised')) U.msg = null;
    paintLeft(co); paintRun(co);
    play(co);
    if (window.innerWidth < 860 && run.kind === 'doc') { const a = $('#arch'); a && a.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }
  function stepMs(st) { return st.seconds == null ? 2200 : 2000 + Math.min(2000, Math.log10(1 + st.seconds) * 1100); }
  function play(co) {
    const U = S.uc[co];
    if (!U.run) return;
    if (U.idx >= U.run.steps.length - 1 && !U.playing) { if (U.idx === U.run.steps.length - 1) { U.idx = 0; U.answerShown = false; } }
    U.playing = true; paintControls(co); tick(co);
  }
  function pause(co) { const U = S.uc[co]; U.playing = false; clearTimeout(timer); clearInterval(revealTimer); revealTimer = null; finishReveal(co); paintControls(co); paintBar(co, false); }
  function tick(co) {
    const U = S.uc[co];
    clearTimeout(timer);
    const st = U.run.steps[U.idx];
    paintStep(co, true);
    if (st.decision && st.decision.kind !== 'ask' && !U.choice[U.idx]) { U.playing = false; paintControls(co); paintBar(co, false); return; } // wait for the audience
    const ms = stepMs(st);
    timer = setTimeout(() => {
      if (!U.playing) return;
      if (U.idx < U.run.steps.length - 1) { U.idx++; tick(co); }
      else { U.playing = false; U.answerShown = true; paintStep(co, false); }
    }, ms);
  }
  function go(co, i, keepPlaying) {
    const U = S.uc[co];
    if (!U.run) return;
    U.idx = Math.max(0, Math.min(U.run.steps.length - 1, i));
    if (!keepPlaying) { U.playing = false; clearTimeout(timer); clearInterval(revealTimer); revealTimer = null; U.reveal = null; }
    if (U.idx === U.run.steps.length - 1) U.answerShown = true;
    if (keepPlaying && U.playing) tick(co); else paintStep(co, false);
  }
  function paintRun(co) { paintControls(co); paintStep(co, false); }
  function paintStep(co, animate) {
    const U = S.uc[co];
    paintArch(co); paintStations(co, animate); paintRecord(co, animate); paintRight(co); paintAfter(co); paintAnswer(co); paintControls(co);
  }
  function paintControls(co) {
    const el = $('#ctl'); if (!el) return;
    const U = S.uc[co];
    if (!U.run) { el.innerHTML = `<div class="idle">${C.ucs[co].defaultMode === 'ask' ? 'Pick a question on the left, or send a document.' : 'Send a document on the left, or ask the assistant.'} Its real path through iMBrace lights up here, with each step’s real time.</div>`; return; }
    const n = U.run.steps.length;
    const total = U.run.kind === 'chat' ? U.run.item.seconds : null;
    el.innerHTML = `<div class="controls"><button class="btn" data-act="${U.playing ? 'pause' : 'play'}" aria-label="${U.playing ? 'Pause' : 'Play'}">${U.playing ? '❚❚ Pause' : '▶ Play'}</button><button class="btn ghost" data-act="prev" ${U.idx <= 0 ? 'disabled' : ''} aria-label="Previous step">← Back</button><button class="btn ghost" data-act="next" ${U.idx >= n - 1 ? 'disabled' : ''} aria-label="Next step">Next →</button><span class="spacer"></span><span class="now">Step ${U.idx + 1} / ${n}${total != null ? ` · ${fmtSecs(total)} in the real run, played faster` : ' · played faster than real time'}</span></div>`;
  }
  function paintStations(co, animate) {
    const el = $('#stations'); if (!el) return;
    const U = S.uc[co];
    if (!U.run) { el.innerHTML = ''; return; }
    el.innerHTML = U.run.steps.map((st, i) => {
      const cls = i < U.idx ? 'done' : i === U.idx ? 'cur' : 'pending';
      const t = st.seconds != null ? `<b>${esc(fmtSecs(st.seconds))}</b>` : st.at != null ? `at ${esc(fmtSecs(st.at))}` : '';
      return `<li class="station ${cls}"><button data-step="${i}" aria-current="${i === U.idx ? 'step' : 'false'}"><span class="dot"></span><span><span class="st-label">${esc(st.label)}</span><span class="st-mod">${esc(MODULE[st.node] || '')}${st.adapted ? ' · audience step' : ''}</span></span><span class="st-time">${t}</span>${i === U.idx ? '<span class="bar"><i></i></span>' : ''}</button></li>`;
    }).join('');
    if (animate) paintBar(co, true);
    const cur = $('.station.cur', el);
    if (cur && animate) { const r = cur.getBoundingClientRect(); const pane = el.closest('.pane'); if (r.top < 60 || r.bottom > window.innerHeight) cur.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }
  function paintBar(co, run) {
    const U = S.uc[co];
    const bar = $('.station.cur .bar i'); if (!bar || !U.run) return;
    if (!run || !U.playing) { bar.style.transition = 'none'; bar.style.width = '0'; return; }
    const ms = stepMs(U.run.steps[U.idx]);
    bar.style.transition = 'none'; bar.style.width = '0'; void bar.offsetWidth;
    bar.style.transition = `width ${ms}ms linear`; bar.style.width = '100%';
  }
  // the record: fields fill in as DocIQ reads them
  function paintRecord(co, animate) {
    const el = $('#record'); if (!el) return;
    const U = S.uc[co];
    if (!U.run || U.run.kind !== 'doc') { el.innerHTML = ''; return; }
    let k = -1;
    for (let i = 0; i <= U.idx; i++) if (U.run.steps[i].fields) k = i;
    if (k < 0) { el.innerHTML = ''; return; }
    const st = U.run.steps[k];
    const f = st.fields;
    const live = animate && k === U.idx && U.playing;
    const show = live ? 0 : f.length;
    el.innerHTML = `<div class="record"><h3>${esc(st.fieldsTitle || 'What DocIQ read')} <span class="note" style="font-weight:400">· ${f.length} values${st.fields.some((x) => x.ok === false) ? `, ${f.filter((x) => x.ok === false).length} differ from the answer key` : ''}</span></h3><table class="fields"><tbody>${f.map((x, i) => fieldRow(x, i >= show)).join('')}</tbody></table></div>`;
    clearInterval(revealTimer); revealTimer = null;
    if (live) {
      const rows = $$('.fields tr', el);
      let n = 0;
      const per = Math.max(40, (stepMs(st) - 300) / rows.length);
      revealTimer = setInterval(() => { if (n >= rows.length) { clearInterval(revealTimer); revealTimer = null; return; } rows[n].hidden = false; rows[n].classList.add('new'); n++; }, per);
    }
  }
  function finishReveal() { $$('.fields tr[hidden]').forEach((r) => { r.hidden = false; }); }
  function fieldRow(x, hidden) {
    const bad = x.ok === false || (x.expected != null && x.ok == null && x.value !== '' && String(x.value).trim().toLowerCase() !== String(x.expected).trim().toLowerCase() && false);
    const v = x.value === '' || x.value == null ? '—' : x.value;
    return `<tr${hidden ? ' hidden' : ''}><td>${esc(x.name)}</td><td${bad ? ' class="bad"' : ''}>${esc(v)}${bad && x.expected != null ? `<span class="exp">answer key: ${esc(x.expected)}</span>` : ''}</td></tr>`;
  }

  /* ---------------- right: the step, Simple | Technical */
  function paintRight(co) {
    const el = $('#right'); if (!el) return;
    const U = S.uc[co];
    $$('[data-depth]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.depth === U.depth)));
    if (!U.run) {
      const k = U.nodeInfo;
      el.innerHTML = k ? `<div class="step"><span class="mod">${esc(MODULE[k])}</span><h3>${esc(C.nodeHelp[k])}</h3><p class="note">Pick a question or a document to see this module at work, step by step.</p></div>`
        : `<div class="step"><h3>Nothing playing yet</h3><p class="simple">Each step of a run is explained here: <b>Simple</b> says what happened in plain words; <b>Technical</b> shows the real iMBrace screen, the input and output, ids, model and timing.</p><p class="note">Select any box in the diagram to see what it does.</p></div>`;
      return;
    }
    const st = U.run.steps[U.idx];
    const timeLine = st.seconds != null ? `<span class="realtime">${esc(fmtSecs(st.seconds))} in the real run${st.secondsNote ? ` <small>· ${esc(st.secondsNote)}</small>` : ''}</span>` : `<span class="realtime"><small>${esc(st.secondsNote || 'Not timed separately in the recording')}</small></span>`;
    let h = `<div class="step"><span class="mod">${esc(MODULE[st.node] || st.node)}</span><h3>${esc(st.label)}</h3>${timeLine}`;
    if (U.depth === 'simple') {
      h += `<p class="simple">${esc(simpleFor(co, st, U.run))}</p>`;
    } else {
      const t = st.tech || {};
      if (st.screen) h += `${shotHTML(st.screen, st.screen)}<p class="shot-cap">Real iMBrace screen · ${esc(st.screen)}${st.screenIsThisDoc === false ? ' · the same step on the box, captured for another document' : ''}</p>`;
      const rows = [];
      if (t.input) rows.push(['Input', t.input, true]);
      if (t.output) rows.push(['Output', t.output, true]);
      if (st.fields && st.fields.length) rows.push(['Fields', `${st.fields.length} values: see “What DocIQ read”`]);
      if (t.ids && t.ids.length) rows.push(['Ids', t.ids.join('\n')]);
      if (t.config && t.config.length) rows.push(['Config', t.config.join('\n')]);
      if (t.timings && t.timings.length) rows.push(['Timings', t.timings.join('\n')]);
      if (t.note) rows.push(['Note', t.note]);
      h += `<div class="tech"><dl>${rows.map(([k, v, code]) => `<dt>${esc(k)}</dt><dd${code ? ' class="code"' : ''}>${esc(v)}</dd>`).join('')}</dl></div>`;
      h += `<p class="srcline">Source: ${esc(st.src || U.run.item.src || '')}</p>`;
    }
    if (st.decision) h += decisionHTML(co, st);
    el.innerHTML = h + '</div>';
  }
  function simpleFor(co, st, run) {
    if (st.simple) return st.simple;
    const o = st.out || {};
    const noun = C.ucs[co].docNoun;
    switch (st.key) {
      case 'upload': return co === 'tidewater' ? `The document comes in, as it would from the supplier’s email. ${st.label}.` : `The contract comes in. ${st.label}.`;
      case 'redelivery': return `${st.label}. Each copy is another DocIQ read; this is a known FlowOps behaviour on this box, shown rather than hidden.`;
      case 'flow_alert': return `The daily FlowOps check works out the notice deadline from the register and the rules. ${st.label}.${o.Status || o.status ? ` Status: ${o.Status || o.status}.` : ''}${o['What to do'] || o.todo ? ' ' + (o['What to do'] || o.todo) : ''}`;
      case 'flow_check': case 'next_check': return `${st.label}. The check needs no person: it reads the register, the rules and the alerts already raised, every morning.`;
      case 'text_layer': return o.text_chars ? `The flow reads the PDF’s text layer (${o.text_chars} characters), to see what kind of document it is.` : 'The flow tries to read the PDF’s text layer. A scan has none, so DocIQ will decide the type itself.';
      case 'route': return o.board_named ? `The title words say what it is, so the flow names the ${o.board_named} board for it.` : 'The title words did not say what it is, so DocIQ decides.';
      case 'reader_agent': return 'An internal AgentIQ agent hands the file to DocIQ, with the board to save to.';
      case 'webhook': return co === 'tidewater' ? 'A FlowOps webhook receives the file: the start of the intake flow.' : 'A FlowOps webhook receives the contract: the start of the intake flow.';
      case 'dociq_classify': return o.verdict === 'matched' ? `DocIQ recognises it and picks the “${o.model}” document model by itself.` : 'DocIQ’s own classifier did not pick a model here; the board named by the flow decides where the record goes.';
      case 'dociq_extract': return `DocIQ reads ${st.fields ? st.fields.length + ' values' : 'the fields'}, header and line items, with the local model.${st.tech?.note && /differ/.test(st.tech.note) ? ' ' + st.tech.note.replace(/^Honestly: /, 'Honestly: ') : ''}`;
      case 'board_write': return o.board ? `The record is saved on the ${o.board} board${o.right_board === false ? ', which is not the expected board' : ''}.` : st.label;
      case 'result_webhook': return 'A second flow logs the read in the AP Activity Log and, for an invoice, starts the three-way match.';
      case 'flow_match': return o.status ? `The three-way match checks order, delivery and ${noun} line by line against the rules. Result: ${o.status}${o.exception_type ? ` (${o.exception_type})` : ''}.${o.reasons ? ' ' + o.reasons : ''}${o.amount_at_risk_sgd ? ` SGD ${o.amount_at_risk_sgd} at risk.` : ''}` : st.label;
      case 'result_row': return 'The result goes on the Match Results board with the reason in plain English, the step is logged, and a PDF report is made.';
      case 'match_board': return o.status ? `On the pre-demo boards this ${noun} shows: ${o.status}${o.exception_type ? ` (${o.exception_type})` : ''}.` : st.label;
      case 'decision': return o.decision ? `${o.decision}${o.who ? ` · ${o.who}` : ''}.` : st.label;
      default: return st.label;
    }
  }
  function decisionHTML(co, st) {
    const U = S.uc[co];
    const d = st.decision;
    const run = U.run;
    if (d.kind === 'ask') return `<div class="decision"><h4>Ask about this ${esc(C.ucs[co].docNoun)}</h4><div class="btns"><button class="btn" data-act="askdoc">Ask about this document</button></div></div>`;
    const chosen = U.choice[U.idx];
    const noun = C.ucs[co].docNoun;
    let h = `<div class="decision"><h4>${esc(d.prompt || 'Your decision')}</h4>`;
    if (d.standIn) h += `<p class="note" style="margin:0 0 8px"><b>${esc(d.standIn)}.</b> This invoice’s own decision was not made on the board; the recorded one is played.</p>`;
    if (d.wrong && d.wrong.length) h += `<table class="cmp"><tr><th>Field</th><th>DocIQ read</th><th>The ${esc(noun)} says</th></tr>${d.wrong.map((w) => `<tr><td>${esc(w.field)}</td><td class="bad">${esc(w.read)}</td><td class="good">${esc(w.correct)}</td></tr>`).join('')}</table><p class="note">DocIQ: this run · the ${esc(noun)}: docubrain-emberlime/data/truth.json (answer key)</p>`;
    h += `<div class="btns">${(d.options || []).map((o) => `<button class="btn${chosen && chosen !== o.id ? ' secondary' : ''}" data-choose="${esc(o.id)}" aria-pressed="${chosen === o.id}">${esc(o.label)}</button>`).join('')}</div>`;
    if (chosen && d.kind === 'fix' && d.downstream) {
      const ds = d.downstream, row = (k, x) => `<tr><td>${esc(k)}</td><td>${esc(x.deadline || '—')}</td><td>${esc(x.status)}${x.days != null ? ` (${x.days} days)` : ''}<span class="exp" style="display:block;color:var(--muted);font-weight:400">${esc(x.todo)}</span></td></tr>`;
      h += `<div class="todo"><b>What changes downstream.</b> The 08:00 check on ${esc(ds.today)} (lease window ${esc(ds.rules.lease_window_days)} days):
        <table class="cmp"><tr><th></th><th>Notice deadline</th><th>Alert</th></tr>${row('As DocIQ read it', ds.asRead)}${row('After the correction', ds.fixed)}</table>
        <span class="note">Rule: docubrain-emberlime/build/04-check-flow.mjs (code step “Work out notice deadlines and alerts”).</span></div>`;
      h += `<div class="pair" style="grid-template-columns:1fr 1fr;gap:8px;margin-top:10px">${(d.screens || []).map((p) => `<div style="padding:0;background:none">${shotHTML(p, 'Contract Register record in iMBrace: ' + p)}</div>`).join('')}</div>`;
      h += `<p class="note"><b>${esc(d.label)}</b></p>`;
    }
    if (chosen && d.kind === 'approve') {
      const br = run.item.branches && run.item.branches[chosen];
      if (br) h += `<p class="note">Playing the recorded “${esc(chosen)}” on ${esc(br.invoice)} (${esc(br.case)}): portal → decision flow → Match Results → AP Activity Log.</p>`;
    }
    if (chosen) {
      const br = run.item.branches && run.item.branches[chosen];
      const vk = videoFor(co, 'decision', `${chosen}:${br ? br.case : run.item.case || ''}`, chosen);
      if (vk) h += `<div class="btns" style="margin-top:8px"><button class="btn secondary" data-video="${esc(vk)}">See it in the real site</button></div>`;
    }
    return h + '</div>';
  }
  function choose(co, id) {
    const U = S.uc[co];
    U.choice[U.idx] = id;
    const br = U.run.item.branches && U.run.item.branches[id];
    if (br && Array.isArray(br.steps)) {
      // a recorded branch: its steps follow the decision step, then the run's closing "ask" step
      const base = U.run.base || U.run.steps;
      const at = base.indexOf(U.run.steps[U.idx]);
      U.run = { ...U.run, base, steps: [...base.slice(0, at + 1), ...br.steps, ...base.slice(at + 1).filter((s) => s.decision?.kind === 'ask')] };
      U.playing = true; paintRight(co); U.idx++; tick(co); return;
    }
    paintRight(co);
    U.playing = true; paintControls(co);
    timer = setTimeout(() => { if (U.idx < U.run.steps.length - 1) { U.idx++; tick(co); } else { U.playing = false; paintStep(co, false); } }, 6000);
  }
  // "See it in the real site": a case key names a workflow; a workflow is a list of parts (video, still screen, gap card)
  function videoFor(co, kind, id, extra) {
    const c = (E.videos && E.videos.cases) || {};
    return c[`${co}:${kind}:${id}`] || (extra && c[`${co}:${kind}:${extra}`]) || c[`${co}:${kind}:*`] || null;
  }
  function paintAfter(co) {
    const el = $('#after'); if (!el) return;
    const U = S.uc[co];
    if (!U.run || U.idx < U.run.steps.length - 1) { el.innerHTML = ''; return; }
    const kind = U.run.kind === 'doc' ? 'doc' : 'chat';
    const v = videoFor(co, kind, U.run.item.id, U.run.kind === 'chat' && U.run.item.blocked ? 'blocked' : null);
    el.innerHTML = `${v ? `<button class="btn" data-video="${esc(v)}">See it in the real site</button>` : ''}${U.run.kind === 'doc' ? '<button class="btn secondary" data-act="askdoc">Ask about this document</button>' : ''}<button class="btn ghost" data-act="replay">↺ Play again</button>`;
  }
  const VB = { wf: null, i: 0, timer: null };
  function playVideo(id) {
    const wf = E.videos.workflows[id]; if (!wf) return;
    const d = $('#videobox');
    VB.wf = wf; VB.i = 0;
    $('#vb-title').textContent = wf.title;
    d.showModal(); playPart(0);
  }
  function stopPart() { clearTimeout(VB.timer); const v = $('#videobox video'); if (v) { v.onended = null; v.ontimeupdate = null; v.pause(); } }
  function playPart(i) {
    stopPart();
    const parts = VB.wf.parts;
    VB.i = Math.max(0, Math.min(parts.length - 1, i));
    const p = parts[VB.i];
    const media = $('#videobox .vb-media'), cap = $('#videobox .vb-cap');
    const next = () => { if (VB.i < parts.length - 1) playPart(VB.i + 1); };
    if (p.video) {
      // start / end trim one recording into segments. Playwright WebMs carry no duration (Infinity), so the end is
      // watched with timeupdate rather than computed; with no end, the ended event moves on.
      media.innerHTML = `<video controls playsinline muted preload="auto" src="${esc(p.video)}"></video>`;
      const v = $('video', media);
      let done = false;
      const fin = () => { if (done) return; done = true; v.pause(); next(); };
      v.onended = fin;
      v.ontimeupdate = () => { if (p.end != null && v.currentTime >= p.end) fin(); };
      v.onerror = () => { cap.textContent = 'This part is not available in this copy.'; VB.timer = setTimeout(next, 1500); };
      const go = () => { if (p.start) { try { v.currentTime = p.start; } catch { /* seek when ready */ } } v.play().catch(() => {}); };
      if (v.readyState >= 1) go(); else v.addEventListener('loadedmetadata', go, { once: true });
      cap.textContent = p.caption || '';
    } else if (p.image) {
      media.innerHTML = `<img src="${esc(shotSrc(p.image))}" alt="${esc(p.caption || p.image)}">`;
      cap.textContent = `${p.caption || ''} (real iMBrace screen, ${p.image})`;
      VB.timer = setTimeout(next, (p.seconds || 5) * 1000);
    } else {
      media.innerHTML = `<div class="vb-gap">${esc(p.gap)}</div>`;
      cap.textContent = '';
      VB.timer = setTimeout(next, 1500);
    }
    $('#videobox .vb-count').textContent = `Part ${VB.i + 1} / ${parts.length}`;
    $('#videobox [data-part="-1"]').disabled = VB.i === 0;
    $('#videobox [data-part="1"]').disabled = VB.i === parts.length - 1;
  }
  /* ---------------- bottom drawer */
  function drawerHTML(co) {
    const u = C.ucs[co];
    const meas = u.measured.map((id) => ({ id, f: E.facts[id] })).filter((x) => x.f);
    let rows = '';
    for (const { f } of meas) {
      if (f.stat) rows += `<div class="mrow"><b>${esc(f.stat.value)}</b> ${esc(f.stat.label)}<span class="src">${esc(f.title)} · ${esc(f.stat.src)}</span></div>`;
      if (f.result && (!f.stat || f.result.src !== f.stat.src || f.result.text.length > 20)) rows += `<div class="mrow">${esc(f.result.text)}<span class="src">${esc(f.result.src)}</span></div>`;
      for (const it of (f.items || []).filter(Array.isArray)) rows += `<div class="mrow"><b>${esc(it[0])}:</b> ${esc(it[1])}<span class="src">${esc(it[2])}</span></div>`;
    }
    const lim = (E.facts.limits?.items || []).filter((r) => Array.isArray(r) && u.limitsMatch.test(r[2]));
    return `<details class="drawer"><summary>What we measured, and the limits</summary><div class="body"><h3>What we measured</h3>${rows}<h3>The limits we hit</h3>${lim.map((r) => `<div class="mrow"><b>${esc(r[0])}:</b> ${esc(r[1])}<span class="src">${esc(r[2])}</span></div>`).join('')}</div></details>`;
  }

  /* ============================================================ events */
  const curCo = () => CO_BY_HASH[S.tab];
  document.addEventListener('click', (e) => {
    const t = e.target.closest('button, a, [data-zoom], g.node');
    if (!t) return;
    if (t.matches('[data-close]')) { t.closest('dialog').close(); return; }
    if (t.dataset.part) { playPart(VB.i + +t.dataset.part); return; }
    if (t.dataset.zoom) { openLightbox(t.dataset.zoom, t.dataset.cap); return; }
    if (t.dataset.pg) { introGo(+t.dataset.pg); return; }
    if (t.dataset.mod) { S.mod = +t.dataset.mod; renderIntro(); return; }
    if (t.dataset.go) { location.hash = t.dataset.go; window.scrollTo(0, 0); return; }
    const co = curCo(); if (!co) return;
    const U = S.uc[co];
    if (t.dataset.mode) { U.mode = t.dataset.mode; paintLeft(co); paintAnswer(co); return; }
    if (t.dataset.depth) { U.depth = t.dataset.depth; paintRight(co); return; }
    if (t.dataset.chat) { const c = chatsFor(co).find((x) => x.id === t.dataset.chat); if (c) startRun(co, { kind: 'chat', item: c, steps: c.steps }); return; }
    if (t.dataset.doc) { const d = docsFor(co).find((x) => x.id === t.dataset.doc); if (d) { U.msg = null; startRun(co, { kind: 'doc', item: d, steps: d.steps }); } return; }
    if (t.dataset.docSend) { const d = docsFor(co).find((x) => x.id === t.dataset.docSend); if (d) { U.msg = null; startRun(co, { kind: 'doc', item: d, steps: d.steps }); } return; }
    if (t.dataset.step) { go(co, +t.dataset.step, false); return; }
    if (t.dataset.choose) { choose(co, t.dataset.choose); return; }
    if (t.dataset.video) { playVideo(t.dataset.video); return; }
    if (t.matches('g.node')) { nodeClick(co, t.dataset.n); return; }
    const act = t.dataset.act;
    if (act === 'play') play(co);
    else if (act === 'pause') pause(co);
    else if (act === 'next') go(co, U.idx + 1, false);
    else if (act === 'prev') go(co, U.idx - 1, false);
    else if (act === 'replay') { U.idx = 0; U.answerShown = false; U.choice = {}; play(co); }
    else if (act === 'skip') { U.answerShown = true; paintAnswer(co); }
    else if (act === 'askdoc') { const d = U.run && U.run.item; U.mode = 'ask'; U.ctx = d && d.ref ? d.id : ''; stopTimers(); paintLeft(co); paintAnswer(co); paintControls(co); const l = $('#left'); l && l.scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => $('#askq') && $('#askq').focus({ preventScroll: true }), 300); }
  });
  function nodeClick(co, k) {
    const U = S.uc[co];
    if (k === 'knowledge' && !C.ucs[co].knowledge) return;
    if (U.run) { const i = U.run.steps.findIndex((s) => s.node === k); if (i >= 0) { go(co, i, false); return; } }
    U.nodeInfo = k;
    if (!U.run) paintRight(co);
    else { const el = $('#right'); el.insertAdjacentHTML('afterbegin', `<p class="note" style="background:var(--tint);border-radius:8px;padding:8px 10px">${esc(MODULE[k])}: ${esc(C.nodeHelp[k])} This run does not use it.</p>`); }
  }
  document.addEventListener('keydown', (e) => {
    const inField = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
    if (e.target.matches && e.target.matches('g.node') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); nodeClick(curCo(), e.target.dataset.n); return; }
    if (e.target.id === 'drop' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); $('#filepick').click(); return; }
    if (inField || e.altKey || e.ctrlKey || e.metaKey || $('dialog[open]')) return;
    if (S.tab === 'intro') { if (e.key === 'ArrowRight') introGo(1); if (e.key === 'ArrowLeft') introGo(-1); return; }
    const co = curCo(), U = S.uc[co];
    if (!U.run) return;
    if (e.key === 'ArrowRight') { go(co, U.idx + 1, false); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { go(co, U.idx - 1, false); e.preventDefault(); }
    else if (e.key === ' ' && (e.target === document.body || e.target === main)) { e.preventDefault(); U.playing ? pause(co) : play(co); }
  });
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'askform') return;
    e.preventDefault();
    const q = $('#askq').value.trim(); if (!q) return;
    ask(curCo(), q);
  });
  document.addEventListener('change', (e) => {
    const co = curCo(); if (!co) return;
    if (e.target.id === 'ctxsel') { S.uc[co].ctx = e.target.value; paintLeft(co); paintAnswer(co); }
    if (e.target.id === 'filepick' && e.target.files[0]) handleFile(co, e.target.files[0]);
  });
  // drag and drop: a tray thumbnail, or a file from the desktop
  document.addEventListener('dragstart', (e) => { const d = e.target.closest && e.target.closest('[data-doc]'); if (d) { e.dataTransfer.setData('text/x-doc', d.dataset.doc); e.dataTransfer.setData('text/plain', d.dataset.doc); e.dataTransfer.effectAllowed = 'copy'; } });
  document.addEventListener('dragover', (e) => { const z = e.target.closest && e.target.closest('#drop'); if (z) { e.preventDefault(); z.classList.add('over'); } else if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  document.addEventListener('dragleave', (e) => { const z = e.target.closest && e.target.closest('#drop'); if (z) z.classList.remove('over'); });
  document.addEventListener('drop', (e) => {
    const co = curCo();
    const z = e.target.closest && e.target.closest('#drop');
    if (!z) { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); return; }
    e.preventDefault(); z.classList.remove('over');
    if (!co) return;
    const id = e.dataTransfer.getData('text/x-doc');
    if (id) { const d = docsFor(co).find((x) => x.id === id); if (d) { S.uc[co].msg = null; startRun(co, { kind: 'doc', item: d, steps: d.steps }); } return; }
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handleFile(co, f);
  });
  for (const d of $$('dialog')) d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  $('#videobox').addEventListener('close', stopPart);

  /* ============================================================ sha-256 fallback (pages served over plain http on a LAN address) */
  function sha256js(bytes) {
    const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const l = bytes.length, nb = ((l + 9 + 63) >> 6) << 6;
    const m = new Uint8Array(nb); m.set(bytes); m[l] = 0x80;
    const dv = new DataView(m.buffer); dv.setUint32(nb - 4, (l * 8) >>> 0); dv.setUint32(nb - 8, Math.floor(l / 0x20000000));
    const W = new Uint32Array(64);
    const r = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < nb; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) { const s0 = r(W[i - 15], 7) ^ r(W[i - 15], 18) ^ (W[i - 15] >>> 3), s1 = r(W[i - 2], 17) ^ r(W[i - 2], 19) ^ (W[i - 2] >>> 10); W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0; }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    return [...H].map((x) => x.toString(16).padStart(8, '0')).join('');
  }

  /* test hooks for the build's headless check (no effect on use) */
  window.EXPLORER = { S, ask, startRun, go, closest, sha256js, playVideo };
  route();
})();
