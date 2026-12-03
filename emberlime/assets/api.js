// Data adapter. Every page reads data only through window.API.
// Live: calls this site's server (/api/*), which talks to iMBrace and streams the real events of each run.
// Offline: window.SNAPSHOT (assets/snapshot.js, written by portal/snapshot.mjs) holds recorded responses and recorded
// runs (their real events with real timings), replayed through the same code. Nothing is invented offline.
window.API = (() => {
  const S = window.SNAPSHOT || null;
  const OFFLINE = !!S;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
  const STOP = new Set(['the', 'and', 'our', 'what', 'which', 'are', 'for', 'with', 'any', 'does', 'how', 'about', 'this', 'that', 'there', 'when', 'who', 'contract', 'contracts']);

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
  function replay(events, onEvent, { speed = 1, control = {} } = {}) {
    return new Promise(async (resolve) => {
      const start = performance.now();
      for (const e of events) {
        if (e.t != null && !control.skip) { const due = (e.t * 1000) / speed; const wait = due - (performance.now() - start); if (wait > 0) await new Promise((r) => { const id = setTimeout(r, wait); control.cancel = () => { clearTimeout(id); r(); }; }); }
        onEvent(clone(e));
      }
      resolve();
    });
  }

  function closest(q) {
    const a = new Set(norm(q)); let best = null, score = 0;
    for (const rec of S.runs.chat) {
      const b = new Set(norm(rec.question)); const inter = [...a].filter((w) => b.has(w)).length;
      const s = inter / Math.max(1, Math.min(a.size, b.size) + (Math.abs(a.size - b.size) > 4 ? 2 : 0));
      if (s > score) { score = s; best = rec; }
    }
    return score >= 0.6 ? best : null;
  }

  /** A question to the Contracts Assistant. onEvent receives every event of the run as it happens. */
  async function runChat(text, session, onEvent, opts = {}) {
    if (OFFLINE) {
      const rec = S.runs.chat.find((r) => r.question.trim().toLowerCase() === text.trim().toLowerCase()) || closest(text);
      if (!rec) {
        onEvent({ type: 'sent', t: 0, question: text }); onEvent({ type: 'unrecorded', t: 0 });
        onEvent({ type: 'text', t: 0, d: 'This question was not recorded in the offline copy. Ask it in the live version of Ember & Lime HQ, where the Contracts Assistant answers from the contracts.' });
        onEvent({ type: 'done', t: 0 }); return { recorded: false };
      }
      if (rec.question !== text) onEvent({ type: 'closest', t: 0, question: rec.question });
      await replay(rec.events, onEvent, opts);
      return { recorded: true, recorded_at: rec.recorded_at };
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
  return { OFFLINE, SNAPSHOT_AT: S?.captured_at || null, get, replay, runChat, runUpload, runRecord, runAlert, csv };
})();
