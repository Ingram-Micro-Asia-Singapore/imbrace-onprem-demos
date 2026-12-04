// Data adapter. Every page reads data only through window.API.
// Live: calls this site's server (/api/*), which talks to iMBrace and streams the real events of each run.
// Offline: window.SNAPSHOT (assets/snapshot.js, written by portal/snapshot.mjs) holds recorded responses and recorded
// runs (their real events with real timings), replayed through the same code. Nothing is invented offline.
window.API = (() => {
  const S = window.SNAPSHOT || null;
  const OFFLINE = !!S;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clone = (v) => JSON.parse(JSON.stringify(v));

  async function get(path) {
    if (OFFLINE) {
      if (!(path in S.get)) throw new Error('Not in the offline copy: ' + path);
      await sleep(60); return clone(S.get[path]);
    }
    const r = await fetch(path, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error(`${path} ${r.status}`);
    return r.json();
  }

  /** Replays recorded events at their real times (t, seconds), divided by speed. Returns when done or skipped. */
  function replay(events, onEvent, { speed = 1, control = {}, maxGap = null } = {}) {
    return new Promise(async (resolve) => {
      const start = performance.now(); let shift = 0, prevT = 0;
      for (const e of events) {
        // maxGap (seconds): long silences (tool calls, model thinking) are shortened to keep the replay moving
        if (e.t != null && maxGap != null) { if (e.t - prevT > maxGap) shift += e.t - prevT - maxGap; prevT = e.t; }
        if (e.t != null && !control.skip) { const due = ((e.t - shift) * 1000) / speed; const wait = due - (performance.now() - start); if (wait > 0) await new Promise((r) => { const id = setTimeout(r, wait); control.cancel = () => { clearTimeout(id); r(); }; }); }
        onEvent(clone(e));
      }
      resolve();
    });
  }

  // ---- offline chat lookup (same rules in flowai-tidewater/portal/public/common.js and explorer/assets/app.js):
  // with a contract in context, its own recordings first (exact question, then closest within that contract), then an
  // exact recording without context, then the closest overall (BM25 over question + context). Never a dead end.
  const STOPW = new Set('a an the and or of to in on for is are was were be do does did we our us i me my you your it its this that these those what which who whom when where why how any all with from by at as about can could should would will there their them they have has had not no if than then so per'.split(' '));
  const toks = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9/.-]+/g, ' ').split(/\s+/).map((w) => w.replace(/^[./-]+|[./-]+$/g, '')).filter((w) => w.length > 1 && !STOPW.has(w)).map((w) => w.replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1'));
  const nref = (r) => String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const low = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/[?.!\s]+$/, '');
  const ctxText = (c) => (c ? `${c.ref} ${c.title || ''} ${c.counterparty || c.supplier || ''} ${c.po || ''}` : '');
  function bm25(recs, q, ctx) {
    const docs = recs.map((r) => toks(r.question + ' ' + ctxText(r.context)));
    const avg = docs.reduce((s, d) => s + d.length, 0) / Math.max(1, docs.length); const df = {};
    for (const d of docs) for (const w of new Set(d)) df[w] = (df[w] || 0) + 1;
    const qt = new Set(toks(q + ' ' + ctxText(ctx))); let best = null, bestScore = 0;
    docs.forEach((d, i) => {
      let s = 0;
      for (const w of qt) { const f = d.filter((x) => x === w).length; if (!f) continue; s += Math.log(1 + (docs.length - df[w] + 0.5) / (df[w] + 0.5)) * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.length / avg)); }
      const r = recs[i];
      if (ctx && r.context) s *= nref(r.context.ref) === nref(ctx.ref) ? 1.5 : 0.5; // another contract's answer is a last resort
      if (!ctx && r.context) s *= 0.6;
      if (r.blocked) s *= 0.9;
      if (s > bestScore) { bestScore = s; best = r; }
    });
    return best;
  }
  /** -> { rec, exact, note } ; ctx = { ref, counterparty, title } or null */
  function lookup(text, ctx) {
    const recs = S.runs.chat, t = low(text);
    const mine = ctx ? recs.filter((r) => r.context && nref(r.context.ref) === nref(ctx.ref)) : [];
    let rec = mine.find((r) => low(r.question) === t) || recs.find((r) => low(r.sent) === t);
    if (rec) return { rec, exact: true };
    if (mine.length) {
      const qt = new Set(toks(text)); const near = mine.filter((r) => toks(r.question).some((w) => qt.has(w)));
      if (near.length) return { rec: bm25(near, text, null), exact: false };
    }
    rec = recs.find((r) => !r.context && low(r.question) === t);
    if (rec) return { rec, exact: !ctx };
    rec = bm25(recs, text, ctx);
    if (rec) return { rec, exact: false };
    return { rec: recs.find((r) => r.group === 'prompts-menu' && !r.blocked) || recs[0], exact: false, note: 'No recorded question shares a word with yours; here is a starting one.' };
  }
  // the context prompts recorded for every contract, in recording order
  const CTX_PROMPTS = OFFLINE ? [...new Set(S.runs.chat.filter((r) => r.context && r.context.kind === 'contract').map((r) => r.question))] : [];

  /** A question to the Contracts Assistant. onEvent receives every event of the run as it happens. */
  async function runChat(text, session, onEvent, opts = {}) {
    if (OFFLINE) {
      const ctx = opts.ctx || null; const { rec, exact, note } = lookup(text, ctx);
      const label = (r) => r.question + (r.context ? ` (${r.context.ref})` : '');
      if (!exact) onEvent({ type: 'closest', t: 0, question: label(rec), note });
      await replay(rec.events, onEvent, { maxGap: 1.5, ...opts });
      return { recorded: true, recorded_at: rec.recorded_at, slug: rec.slug, exact };
    }
    const r = await fetch('/api/run/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, session }) });
    if (!r.ok || !r.body) throw new Error('chat failed');
    const rd = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true }); let i;
      while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.startsWith('data:')) onEvent(JSON.parse(line.slice(5))); }
    }
    return { recorded: false };
  }

  /** Upload a contract and follow it through iMBrace. */
  async function runUpload(file, onEvent, opts = {}) {
    if (OFFLINE) { await replay(S.runs.upload.events, onEvent, opts); return { recorded: true, recorded_at: S.runs.upload.recorded_at, file: S.runs.upload.file }; }
    const fd = new FormData(); fd.append('file', file, file.name);
    const r = await fetch('/api/run/upload', { method: 'POST', body: fd }); const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'upload failed');
    let sent = 0; const t0 = Date.now();
    for (;;) {
      const s = await get(`/api/run/upload/events?file=${encodeURIComponent(j.file)}&since=${encodeURIComponent(j.at)}&atMs=${j.atMs}`);
      for (const e of s.events.slice(sent)) onEvent(e); sent = s.events.length;
      if (s.done && s.events.some((e) => e.type === 'next_check')) break;
      if (Date.now() - t0 > 900e3) { onEvent({ type: 'error', message: 'stopped waiting after 15 minutes' }); break; }
      await sleep(3000);
    }
    onEvent({ type: 'done', t: +((Date.now() - t0) / 1000).toFixed(1) });
    return { recorded: false, file: j.file };
  }

  /** History: the DocIQ read behind a register record, and the flow run behind an alert. */
  const runRecord = async (ref) => OFFLINE ? (S.runs.record[ref] ? clone(S.runs.record[ref]) : { events: [{ type: 'not_recorded' }] }) : get(`/api/run/record?ref=${encodeURIComponent(ref)}`);
  const runAlert = async (id) => OFFLINE ? (S.runs.alert[id] ? clone(S.runs.alert[id]) : { events: [{ type: 'not_recorded' }] }) : get(`/api/run/alert?id=${encodeURIComponent(id)}`);

  function csv(rows, name) {
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r).filter((k) => !k.startsWith('_'))))];
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const blob = new Blob([[cols.map(q).join(','), ...rows.map((r) => cols.map((c) => q(r[c])).join(','))].join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  }
  return { OFFLINE, SNAPSHOT_AT: S?.captured_at || null, CTX_PROMPTS, lookup, get, replay, runChat, runUpload, runRecord, runAlert, csv };
})();
