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
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['the', 'and', 'our', 'what', 'which', 'are', 'for', 'how', 'this', 'that', 'did', 'much', 'with'].includes(w));
function closestAnswer(q) {
  const recs = window.SNAPSHOT.chat || []; const exact = recs.find((r) => r.question.trim().toLowerCase() === q.trim().toLowerCase());
  if (exact) return { ...exact, closest: false };
  const a = new Set(norm(q)); let best = null, score = 0;
  for (const r of recs) { const b = new Set(norm(r.question)); const s = [...a].filter((w) => b.has(w)).length / Math.max(1, Math.min(a.size, b.size)); if (s > score) { score = s; best = r; } }
  return score >= 0.6 ? { ...best, closest: true } : null;
}
const j = async (url, opt = {}) => {
  if (OFFLINE) {
    const S = window.SNAPSHOT; const path = url.split('?')[0]; await new Promise((r) => setTimeout(r, 60));
    if (path === '/api/config') { let email = ''; try { email = sessionStorage.getItem('tw-offline-user') || ''; } catch {} return { ...S.get['/api/config'], user: S.users[email] ? { email, ...S.users[email] } : null }; }
    if (path === '/api/login') { try { sessionStorage.setItem('tw-offline-user', JSON.parse(opt.body).email); } catch {} return { ok: true }; }
    if (path === '/api/logout') { try { sessionStorage.removeItem('tw-offline-user'); } catch {} return { ok: true }; }
    if (path === '/api/chat') {
      const q = JSON.parse(opt.body).text; const rec = closestAnswer(q);
      if (!rec) return { text: 'This question was not recorded in the offline copy. Ask it on the live site, where the Assistant answers from the AP boards.', recorded: false };
      return { ...rec.answer, text: (rec.closest ? `Closest recorded question: "${rec.question}"\n\n` : '') + rec.answer.text, recorded: true };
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
      <button class="btn primary" aria-label="Send">${icon('paper-plane-right')}</button></form>
  </aside>`);
  const box = $('#assistant'), msgs = $('#asMsgs');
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
      const r = await j('/api/chat', { method: 'POST', body: JSON.stringify({ text, session }) });
      wait.remove();
      if (r.guardrail) add('as-block', `<b>Stopped by the iMBrace guardrail</b><br>iMBrace's "Content safety (Llama Guard 3)" guardrail on this server blocked the message before it reached the agent. Nothing was sent to the model.`);
      else add('as-a', render(r.text || r.error || 'No answer.'));
    } catch { wait.remove(); add('as-a', 'The assistant could not be reached.'); }
  }
  $('#asForm').onsubmit = (e) => { e.preventDefault(); const v = $('#asIn').value; $('#asIn').value = ''; ask(v); };
  msgs.addEventListener('click', (e) => { if (e.target.closest('#asPrompts button')) ask(e.target.closest('button').textContent); });
}
