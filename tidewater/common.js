// Shared helpers for the Tidewater portal: formatting, status tags, icons (Phosphor sprite, self-hosted) and the Assistant
// drawer (iMBrace AgentIQ agent "Tidewater AP Assistant" over /ai-agent/v2/chat).
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Data adapter: every page reads and writes through j(). Live, it calls this site's server (/api/*), which talks to
// iMBrace. In the offline copy, window.SNAPSHOT (snapshot.js, written by portal/snapshot.mjs) holds the captured
// responses and recorded real assistant answers; nothing is invented, and actions that change data are switched off.
const OFFLINE = typeof window !== 'undefined' && !!window.SNAPSHOT;
const NOT_OFFLINE = { ok: false, offline: true, message: 'Not available in the offline copy. Use the live site for this.' };
// ---- offline chat lookup (same rules as docubrain-emberlime/portal/public/assets/api.js and explorer/assets/app.js):
// with an invoice in context, its own recordings first (exact question, then closest within that invoice), then an
// exact recording without context, then the closest overall (BM25 over question + context). Never a dead end.
const STOPW = new Set('a an the and or of to in on for is are was were be do does did we our us i me my you your it its this that these those what which who whom when where why how any all with from by at as about can could should would will there their them they have has had not no if than then so per'.split(' '));
const toks = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9/.-]+/g, ' ').split(/\s+/).map((w) => w.replace(/^[./-]+|[./-]+$/g, '')).filter((w) => w.length > 1 && !STOPW.has(w)).map((w) => w.replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1'));
const nref = (r) => String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// personal data typed into a question is compared in the masked form it was recorded in
const maskQ = (s) => String(s).replace(/\b([STFGM])\d{4}(\d{3}[A-Z])\b/g, '$1****$2').replace(/\b\d{3}-\d{6}-\d\b/g, (m) => '••••' + m.slice(-4));
const low = (s) => maskQ(s).trim().toLowerCase().replace(/\s+/g, ' ').replace(/[?.!\s]+$/, '');
const ctxText = (c) => (c ? `${c.ref} ${c.title || ''} ${c.counterparty || c.supplier || ''} ${c.po || ''}` : '');
const sameCtx = (r, c) => !!(r.context && c && nref(r.context.ref) === nref(c.ref) && (r.context.copy || 1) === (c.copy || 1));
function bm25(recs, q, ctx) {
  const docs = recs.map((r) => toks(r.question + ' ' + ctxText(r.context)));
  const avg = docs.reduce((s, d) => s + d.length, 0) / Math.max(1, docs.length); const df = {};
  for (const d of docs) for (const w of new Set(d)) df[w] = (df[w] || 0) + 1;
  const qt = new Set(toks(maskQ(q) + ' ' + ctxText(ctx))); let best = null, bestScore = 0;
  docs.forEach((d, i) => {
    let s = 0;
    for (const w of qt) { const f = d.filter((x) => x === w).length; if (!f) continue; s += Math.log(1 + (docs.length - df[w] + 0.5) / (df[w] + 0.5)) * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.length / avg)); }
    const r = recs[i];
    if (ctx && r.context) s *= sameCtx(r, ctx) ? 1.5 : 0.5;
    if (!ctx && r.context) s *= 0.6;
    if (r.blocked) s *= 0.9;
    if (s > bestScore) { bestScore = s; best = r; }
  });
  return best;
}
/** -> { rec, exact, note }; ctx = { ref, supplier, po, copy? } or null */
function lookup(text, ctx) {
  const recs = window.SNAPSHOT.chat || [], t = low(text);
  const mine = ctx ? recs.filter((r) => sameCtx(r, ctx)) : [];
  let rec = mine.find((r) => low(r.question) === t) || recs.find((r) => low(r.sent) === t);
  if (rec) return { rec, exact: true };
  if (mine.length) {
    const qt = new Set(toks(maskQ(text))); const near = mine.filter((r) => toks(r.question).some((w) => qt.has(w)));
    if (near.length) return { rec: bm25(near, text, null), exact: false };
  }
  rec = recs.find((r) => !r.context && low(r.question) === t);
  if (rec) return { rec, exact: !ctx };
  rec = bm25(recs, text, ctx);
  if (rec) return { rec, exact: false };
  return { rec: recs.find((r) => r.group === 'assistant-chips' && !r.blocked) || recs[0], exact: false, note: 'No recorded question shares a word with yours; here is a starting one.' };
}
/** The context prompts recorded for every invoice, in recording order. */
const CTX_PROMPTS = OFFLINE ? [...new Set((window.SNAPSHOT.chat || []).filter((r) => r.context && r.context.kind === 'invoice').map((r) => r.question))] : [];
const j = async (url, opt = {}) => {
  if (OFFLINE) {
    const S = window.SNAPSHOT; const path = url.split('?')[0]; await new Promise((r) => setTimeout(r, 60));
    if (path === '/api/config') { let email = ''; try { email = sessionStorage.getItem('tw-offline-user') || ''; } catch {} return { ...S.get['/api/config'], user: S.users[email] ? { email, ...S.users[email] } : null }; }
    if (path === '/api/login') { try { sessionStorage.setItem('tw-offline-user', JSON.parse(opt.body).email); } catch {} return { ok: true }; }
    if (path === '/api/logout') { try { sessionStorage.removeItem('tw-offline-user'); } catch {} return { ok: true }; }
    if (path === '/api/chat') {
      const b = JSON.parse(opt.body); const { rec, exact, note } = lookup(b.text, b.ctx || null);
      const ev = rec.events || [];
      // a short pause in proportion to the recorded run (the live answer took rec.seconds), then the recorded answer
      await new Promise((r) => setTimeout(r, Math.min(2500, 400 + (rec.seconds || 0) * 40)));
      return { text: ev.filter((e) => e.type === 'text').map((e) => e.d).join(''), guardrail: !!ev.find((e) => e.type === 'guardrail' && e.verdict === 'blocked'),
        tools: [...new Set(ev.filter((e) => e.type === 'tool_call').map((e) => e.tool))], recorded: true, slug: rec.slug, exact,
        closest: exact ? null : rec.question + (rec.context ? ` (${rec.context.ref}${rec.context.copy ? ', second copy' : ''})` : ''), note: note || '' };
    }
    if (path.startsWith('/api/job/')) return { status: 'offline', outcome: 'offline', error: NOT_OFFLINE.message };
    if (path in S.get) return JSON.parse(JSON.stringify(S.get[path]));
    return NOT_OFFLINE;
  }
  const r = await fetch(url, { ...opt, headers: { 'content-type': 'application/json', ...(opt.headers || {}) } }); return r.json();
};
const reportUrl = (id) => (OFFLINE ? `reports/${id}.pdf` : `/report/${id}`);
/** Small chip shown only in the offline copy. */
const offlineChip = () => (OFFLINE ? `<span class="honest" title="Captured from the live site; actions that change data are off.">Offline · snapshot ${esc(String(window.SNAPSHOT.captured_at).slice(0, 10))}</span>` : '');
const icon = (name, cls = '') => `<svg class="ico ${cls}" aria-hidden="true"><use href="${OFFLINE ? '' : 'icons/sprite.svg'}#${name}"/></svg>`;
const logo = (onNavy = false) => `<a class="logo ${onNavy ? 'on-navy' : ''}" href="index.html"><span class="mark"><i></i><i></i><i></i></span><span><b>TIDEWATER</b><small>Seafood Trading · Singapore</small></span></a>`;

const fmt = (n, dp = 2) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
const amount = (n) => fmt(n);
/** 12,480<span class=cents>.00</span> */
const money = (n) => { const [a, b] = fmt(n).split('.'); return `${a}<span class="cents">.${b}</span>`; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "03 Dec 2026" in Singapore time */
const date = (v) => { if (!v) return '—'; const t = new Date(Date.parse(v) + (String(v).length > 10 ? 8 * 3600e3 : 0)); return `${String(t.getUTCDate()).padStart(2, '0')} ${MON[t.getUTCMonth()]} ${t.getUTCFullYear()}`; };
const dateTime = (v) => { if (!v) return '—'; const t = new Date(Date.parse(v) + 8 * 3600e3); return `${date(v)}, ${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')} SGT`; };
const ago = (v) => { const m = Math.round((Date.now() - Date.parse(v)) / 60000); if (!Number.isFinite(m)) return '—'; if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`; const h = Math.round(m / 60); if (h < 24) return `${h} h ago`; return `${Math.round(h / 24)} d ago`; };

const SHORT = { 'Short delivery': 'Short-shipped', 'Price creep': 'Price above PO', 'Missing DO': 'DO missing', 'Wrong GST': 'GST wrong', 'Catch-weight variance': 'Weight variance', 'Rejected stock, no credit note': 'Rejected, no CN', 'Duplicate invoice': 'Duplicate', 'Not on PO': 'Not on PO', 'Arithmetic': 'Totals wrong', 'Billed above delivered weight': 'Over-billed kg', 'No purchase order': 'PO missing' };
/** Match Results row -> { cls, text } for a status tag. */
function statusOf(r) {
  const d = r.Decision || '', s = r.Status || '';
  if (d === 'Approved for payment') return { cls: 'approved', text: 'Approved' };
  if (d === 'Rejected - on hold') return { cls: 'on-hold', text: 'On hold' };
  if (d === 'Auto-approved (within rules)') return { cls: 'matched', text: 'Matched' };
  if (s === 'Duplicate - blocked') return { cls: 'exception', text: 'Duplicate' };
  if (s === 'Matched - needs approval') return { cls: 'in-review', text: 'Above limit' };
  if (s.startsWith('Exception')) return { cls: 'exception', text: SHORT[String(r['Exception type'] || '').split(',')[0].trim()] || 'Exception' };
  return { cls: 'pending', text: s || 'Pending' };
}
const tag = (r) => { const s = statusOf(r); return `<span class="tag ${s.cls}">${esc(s.text)}</span>`; };

/** Assistant drawer, docked right. `opener` is a button that toggles it. */
function assistant(opener) {
  const session = crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (Math.random() * 16) >> (c / 4)).toString(16));
  document.body.insertAdjacentHTML('beforeend', `
  <aside class="drawer assistant" id="assistant" aria-label="Assistant">
    <header><div style="flex:1"><h3>Assistant</h3><div class="small muted">Answers from Tidewater AP data · Nov 2026 · runs on iMBrace AgentIQ</div></div>
      <button class="btn ghost" id="asClose" aria-label="Close">${icon('x')}</button></header>
    <div class="scroll" id="asMsgs">
      <div class="as-a">Ask about supplier invoices, matches, exceptions and approvals. I only answer from the AP boards.</div>
      <div class="as-prompts" id="asPrompts">
        <button class="btn ghost">Which invoices are waiting for approval and why?</button>
        <button class="btn ghost">How much did catch-weight variance cost us this month?</button>
        <button class="btn ghost">Which supplier had the most exceptions this month?</button>
      </div>
    </div>
    <form id="asForm" class="as-form"><input type="text" id="asIn" placeholder="Ask about invoices, POs, suppliers…" autocomplete="off" aria-label="Question">
      <button class="btn primary" aria-label="Send">${icon('paper-plane-right')}</button></form>${OFFLINE ? '<div class="small muted" id="asOffNote" style="padding:0 16px 10px">Offline: answers are recorded; typed questions get the closest match.</div>' : ''}
  </aside>`);
  const box = $('#assistant'), msgs = $('#asMsgs');
  let ctx = null; // offline copy only: an invoice put in context from the invoice drawer
  const toggle = (on) => { box.classList.toggle('open', on); document.body.classList.toggle('as-open', on); if (on) $('#asIn').focus(); };
  opener.onclick = () => toggle(!box.classList.contains('open'));
  $('#asClose').onclick = () => toggle(false);
  const add = (cls, html) => { msgs.insertAdjacentHTML('beforeend', `<div class="${cls}">${html}</div>`); msgs.scrollTop = msgs.scrollHeight; return msgs.lastElementChild; };
  const cite = (t) => t.replace(/\b(TW-PO-\d{2}-\d{4}|NV-INV-\d{4}-\d{5}|NV-DN-\d{2}-\d{5}|SA\/(?:INV|DO)\/\d{2}\/\d{3,4}|INV\/BLN\/[A-Z]+\/\d{4}\/\d{4}|SJ\/BLN\/[A-Z]+\/\d{4}\/\d{4}|GL-(?:TI|DO)-\d{6})\b/g, '<span class="chip">$1</span>');
  const render = (text) => {
    const lines = esc(text).split('\n'); const out = []; let tbl = null;
    const flush = () => { if (tbl) { out.push(`<div class="scrollx"><table class="tbl compact">${tbl.map((r, i) => `<tr>${r.map((c) => i ? `<td>${c}</td>` : `<th>${c}</th>`).join('')}</tr>`).join('')}</table></div>`); tbl = null; } };
    for (const l of lines) {
      if (/^\s*\|.*\|\s*$/.test(l)) { if (!/^\s*\|[\s:|-]+\|\s*$/.test(l)) (tbl ??= []).push(l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())); continue; }
      flush(); out.push(l.replace(/^#{1,4}\s*/, '').replace(/^\s*[-*] /, '· '));
    }
    flush();
    return cite(out.join('\n').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\n{3,}/g, '\n\n'));
  };
  async function ask(text) {
    if (!text.trim()) return;
    $('#asPrompts')?.remove();
    add('as-u', esc(text));
    const wait = add('as-a faint', 'Reading the boards…');
    try {
      const r = await j('/api/chat', { method: 'POST', body: JSON.stringify(OFFLINE ? { text, session, ctx } : { text, session }) });
      wait.remove();
      if (r.closest) add('as-a faint small', `${r.note ? esc(r.note) + ' ' : ''}Closest recorded question: “${esc(r.closest)}”`);
      if (r.guardrail) add('as-block', `<b>Stopped by the iMBrace guardrail</b><br>iMBrace's "Content safety (Llama Guard 3)" guardrail on this server blocked the message before it reached the agent. Nothing was sent to the model.`);
      else add('as-a', render(r.text || r.error || 'No answer.'));
    } catch { wait.remove(); add('as-a', 'The assistant could not be reached.'); }
  }
  $('#asForm').onsubmit = (e) => { e.preventDefault(); const v = $('#asIn').value; $('#asIn').value = ''; ask(v); };
  msgs.addEventListener('click', (e) => {
    if (e.target.closest('#asPrompts button, .as-ctxp button')) ask(e.target.closest('button').textContent);
    if (e.target.closest('[data-ctx-clear]')) { ctx = null; e.target.closest('.as-ctx').remove(); }
  });
  /** Offline copy: puts an invoice in context ({ ref, supplier, po, copy? }) and offers its recorded prompts. */
  return {
    askAbout(c) {
      ctx = c; $$('.as-ctx', msgs).forEach((x) => x.remove()); $('#asPrompts')?.remove();
      add('as-ctx', `<div class="small muted">${esc(c.ref)}${c.copy ? ' (second copy)' : ''} · ${esc(c.supplier || '')} added to context <button class="btn ghost" data-ctx-clear aria-label="Remove from context">${icon('x')}</button></div>
        <div class="as-prompts as-ctxp">${CTX_PROMPTS.map((p) => `<button class="btn ghost">${esc(p)}</button>`).join('')}</div>`);
      toggle(true);
    },
  };
}
