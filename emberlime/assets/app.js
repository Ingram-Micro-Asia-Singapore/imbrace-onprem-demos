// Ember & Lime HQ. Contracts and alerts come live from iMBrace through this site's server (/api/register, /api/alerts);
// the assistant is the iMBrace Contracts Assistant (/api/chat). Outlets, people and food-safety content come from data.js.
(() => {
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const I = (n, cls = '') => (window.ICONS[n] || '').replace('class="i"', `class="i ${cls}"`);
const icons = (root = document) => root.querySelectorAll('i[data-i]').forEach((el) => { el.outerHTML = I(el.dataset.i); });
const H = window.HQ;
const TODAY = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const day = (d) => Math.floor(Date.parse(d + 'T00:00:00Z') / 864e5);
const addD = (d, n) => new Date((day(d) + n) * 864e5).toISOString().slice(0, 10);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fmt = (d) => { if (!d) return '—'; const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MON[m - 1]} ${y}`; };
const fmtW = (d) => `${WD[new Date(d + 'T00:00:00Z').getUTCDay()]} ${fmt(d)}`;
const iso = (v) => { const s = String(v ?? ''); if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10); const t = Date.parse(s); return isFinite(t) ? new Date(t + 8 * 3600e3).toISOString().slice(0, 10) : ''; };
const sgd = (n) => (n === '' || n == null || isNaN(n)) ? '—' : 'S$' + Number(n).toLocaleString('en-SG', { maximumFractionDigits: 0 });
const sgdM = (n) => 'S$' + (n / 1e6).toFixed(2) + ' m';
const URG = (d) => d == null ? 'closed' : d < 0 ? 'overdue' : d <= 14 ? 'critical' : d <= 45 ? 'soon' : d <= 120 ? 'planned' : 'clear';
const ULAB = { overdue: 'Overdue', critical: 'Critical', soon: 'Soon', planned: 'Planned', clear: 'Clear', closed: 'No notice' };
const chip = (d) => { const u = URG(d); return `<span class="chip u-${u}">${ULAB[u]}${d == null ? '' : ` · ${Math.abs(d)} d`}</span>`; };
const UFG = { overdue: 'var(--urg-critical-fg)', critical: 'var(--urg-critical-fg)', soon: 'var(--urg-soon-fg)', planned: 'var(--urg-planned-fg)', clear: 'var(--urg-clear-fg)', closed: 'var(--ink-400)' };
const initials = (n) => n.replace(/\b(bin|bte|binte|d\/o|s\/o)\b/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const OWNERS = { Lease: 'Tan Mei Ling', Licence: 'Tan Mei Ling', Insurance: 'Michelle Tan Hui Lin', Supply: 'Kelvin Yeo Boon Kiat', Software: 'Michelle Tan Hui Lin', Equipment: 'Farah binte Ismail', Services: 'Farah binte Ismail' };

// ---------- data ----------
let REG = [], ALERTS = [], loaded = false, loadErr = '';
function outletOf(text) {
  const t = String(text || '').toLowerCase();
  if (/central kitchen|defu/.test(t) && !/all outlet|outlets 1/.test(t)) return 'CK';
  if (/all outlet|outlets 1|all sites/.test(t)) return 'ALL';
  for (const o of H.OUTLETS) if (t.includes(o.mall.toLowerCase().split(' ')[0]) || t.includes(`outlet ${o.id}`)) return o.id;
  return 'ALL';
}
function outletTag(id) {
  if (id === 'ALL') return '<span class="tag" style="--c:#8C837B">All outlets</span>';
  const o = id === 'CK' ? H.CK : H.OUTLETS.find((x) => x.id === id);
  return `<span class="tag" style="--c:${H.BRANDS[o.brand].tag}">${id === 'CK' ? 'Central Kitchen' : esc(o.mall)}</span>`;
}
function contracts() {
  const by = {};
  for (const r of REG) {
    const k = String(r['Contract reference'] ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!k) continue;
    const filled = Object.values(r).filter((v) => v !== '' && v != null).length;
    if (!by[k] || filled > by[k]._f) by[k] = { ...r, _f: filled };
  }
  return Object.values(by).map((r) => {
    const end = iso(r['End date']); const nd = Number(r['Notice period (days)']) || 0;
    let dl = iso(r['Notice deadline']); if (!dl && end && nd) dl = addD(end, -nd);
    const ref = String(r['Contract reference']);
    const doc = window.DOCINDEX[ref] || Object.entries(window.DOCINDEX).find(([k]) => k.replace(/[^A-Z0-9]/gi, '').toUpperCase() === ref.replace(/[^A-Z0-9]/gi, '').toUpperCase())?.[1];
    const type = String(r['Contract type'] || '');
    return { ...r, ref, doc, end, dl, type, start: iso(r['Start date']), dd: dl ? day(dl) - day(TODAY) : null, de: end ? day(end) - day(TODAY) : null,
      outlet: outletOf(r.Outlet), owner: OWNERS[type] || 'Farah binte Ismail', fee: Number(r['Monthly base rent or fee (SGD)']) || 0 };
  }).filter((c) => c.de == null || c.de >= -30);
}
async function load() {
  try {
    const [a, b] = await Promise.all([API.get('/api/register'), API.get('/api/alerts')]);
    REG = a.rows || []; ALERTS = b.rows || []; loaded = true;
  } catch (e) { loadErr = 'Could not reach iMBrace.'; loaded = true; }
  const cs = contracts();
  $('#nav-contracts').textContent = cs.length || '';
  const unread = ALERTS.filter((x) => x['Checked on'] === TODAY).length;
  $('#nav-alerts').textContent = unread || ''; $('#bell').textContent = unread; $('#bell').hidden = !unread;
  route();
}

// ---------- pieces ----------
function alertRow(a) {
  const ref = String(a['Contract reference'] || '');
  const dl = iso(a['Notice deadline']); const d = dl ? day(dl) - day(TODAY) : (iso(a['End date']) ? day(iso(a['End date'])) - day(TODAY) : null);
  const u = /passed/i.test(a.Status) ? 'overdue' : URG(d);
  const ic = u === 'overdue' ? 'warning-circle' : /ending/i.test(a.Status) ? 'calendar-dots' : 'clock';
  const unread = a['Checked on'] === TODAY;
  const sentence = /passed/i.test(a.Status) ? `notice date passed on <b>${fmt(dl)}</b>` : /ending/i.test(a.Status) ? `ends on <b>${fmt(iso(a['End date']))}</b>` : `serve notice by <b>${fmt(dl)}</b> (${d} days)`;
  return `<div class="al ${unread ? 'unread' : ''}" style="--uc:${UFG[u]}"><span class="ic">${I(ic)}</span>
    <div><p><b>${esc(a.Counterparty)}</b> · ${sentence}</p><p class="small">${esc(a['What to do'] || '')}</p><p class="small"><a href="#/contracts/${encodeURIComponent(ref)}" class="mono">${esc(ref)}</a> · Renewal &amp; notice check</p></div>
    <div class="when">${chip(u === 'overdue' && d > 0 ? -1 : d)}<span class="small">${esc(a['Checked on'] || '')}</span>${unread ? '<span class="dot"></span>' : ''}</div></div>`;
}
const sortAlerts = (rows) => [...rows].sort((a, b) => (day(iso(a['Notice deadline']) || iso(a['End date']) || '2999-01-01')) - (day(iso(b['Notice deadline']) || iso(b['End date']) || '2999-01-01')));
const action = (c) => c['Auto-renews'] === 'Yes' ? `Serve non-renewal notice to ${c.Counterparty}, or let it renew` : c.type === 'Lease' ? `Exercise the option to renew with ${c.Counterparty}, or plan exit` : `Confirm renewal with ${c.Counterparty}`;
function agenda(cs, days) {
  const rows = cs.filter((c) => c.dd != null && c.dd <= days && (c.de == null || c.de >= 0)).sort((a, b) => a.dd - b.dd);
  if (!rows.length) return '<p class="muted" style="padding:12px 0">No notice deadlines in this window.</p>';
  let out = '', month = '';
  for (const c of rows) {
    const m = c.dd < 0 ? 'Passed · contract still running' : `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][+c.dl.slice(5, 7) - 1]} ${c.dl.slice(0, 4)}`;
    if (m !== month) { out += `<div class="eyebrow month">${m}</div>`; month = m; }
    out += `<a class="agrow" href="#/contracts/${encodeURIComponent(c.ref)}" style="color:inherit;text-decoration:none">
      <div class="d"><b>${+c.dl.slice(8)}</b><span>${WD[new Date(c.dl + 'T00:00:00Z').getUTCDay()]}</span></div>
      <div class="what"><b>${esc(c.Counterparty)}</b> <span class="mono muted">${esc(c.ref)}</span><br><span class="muted">${esc(action(c))}</span> · ${outletTag(c.outlet)}</div>
      <div class="meta">${chip(c.dd)}<span class="av s" title="${esc(c.owner)}">${initials(c.owner)}</span></div></a>`;
  }
  return out;
}
const footer = () => `<div class="footer"><div><h4>Ember &amp; Lime Hospitality</h4><p>22 Kaki Bukit Crescent #03-15</p><p>Kaki Bukit Foodlink, Singapore 416260</p><p class="mono">UEN 201714823K</p></div>
  <div><h4>Help</h4><p>Legal &amp; Compliance · ext 2100</p><p>IT service desk · ext 2177</p><p>Food safety hotline · ext 2160</p></div>
  <div><h4>Systems</h4><p>Contract register and alerts: iMBrace DocIQ, DataIQ and FlowOps</p><p>Contracts Assistant: iMBrace AgentIQ (on-premise)</p></div>
  <div><h4>Photography</h4><p>${H.PHOTOS.map((p) => esc(p[1])).filter((v, i, a) => a.indexOf(v) === i).join(', ')} on Unsplash (Unsplash License)</p></div></div>`;

// ---------- pages ----------
const PAGES = {};
PAGES.home = () => {
  const cs = contracts(); const hr = new Date(Date.now() + 8 * 3600e3).getUTCHours();
  const greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const due30 = cs.filter((c) => c.dd != null && c.dd >= 0 && c.dd <= 30).length;
  const annual = cs.reduce((a, c) => a + c.fee * 12, 0);
  const avg = (H.LICENCES.reduce((a, l) => a + l.audit, 0) / H.LICENCES.length).toFixed(1);
  const d = new Date(TODAY + 'T00:00:00Z');
  return `<section class="mast" style="background-image:url(assets/photos/masthead.webp)">
    <div class="eyebrow">${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()]} ${d.getUTCDate()} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getUTCMonth()]}</div>
    <h1>${greet}, Mei Ling</h1>
    <p>${due30} notice deadline${due30 === 1 ? '' : 's'} in the next 30 days · 2 food-safety audits this week</p>
    <form class="ask" id="homeask"><input placeholder="Ask about any contract…" id="homeq"><button class="btn" type="submit">Ask</button></form>
    <div class="sugg"><button data-q="Which leases need a notice decision before March 2027?">Leases needing notice before March</button><button data-q="What are the supplier and service terms for the Central Kitchen?">Supplier terms at Central Kitchen</button></div>
  </section>
  <div class="page">
    ${loadErr ? `<p class="blocked"><b>Register unavailable</b>${esc(loadErr)}</p>` : ''}
    <div class="grid12">
      <section class="c8"><div class="sechead"><span class="eyebrow">Notice deadlines · next 90 days</span><a class="right" href="#/timeline">Open timeline →</a></div>${loaded ? agenda(cs, 90) : skel(6)}</section>
      <section class="c4"><div class="sechead"><span class="eyebrow">Needs attention</span><a class="right" href="#/alerts">All alerts →</a></div><div class="inbox">${loaded ? (sortAlerts(ALERTS).slice(0, 5).map(alertRow).join('') || '<p class="muted">Nothing needs attention.</p>') : skel(5)}</div></section>
      <section class="c12"><div class="sechead"><span class="eyebrow">The numbers</span></div>
        <div class="kpis"><div class="kpi"><b>${cs.length}</b><span class="small">active contracts in the register</span></div><div class="kpi"><b>${sgdM(annual)}</b><span class="small">annual fixed commitments</span></div><div class="kpi"><b>7 · 1</b><span class="small">outlets · central kitchen</span></div><div class="kpi"><b>${avg}%</b><span class="small">average last SFA audit score</span></div></div></section>
      <section class="c12"><div class="sechead"><span class="eyebrow">Our outlets</span><a class="right" href="#/outlets">All outlets →</a></div>
        <div class="strip" style="margin-top:12px">${H.OUTLETS.map((o) => `<a class="tile" href="#/outlets/${o.id}" style="background-image:url(assets/photos/${o.photos[0]}-640.webp)"><span><b>${esc(H.BRANDS[o.brand].name)}</b><i>${esc(o.mall)}</i></span></a>`).join('')}</div></section>
    </div>
  </div>${footer()}`;
};
const skel = (n) => Array.from({ length: n }, () => '<div style="padding:12px 0;border-bottom:1px solid var(--line-200)"><div class="skel" style="width:70%"></div></div>').join('');

let regState = { tab: 'all', urg: false, q: '', compact: false };
PAGES.contracts = (arg) => {
  if (arg) return contractDetail(decodeURIComponent(arg));
  const cs = contracts();
  const annual = cs.reduce((a, c) => a + c.fee * 12, 0);
  const exp90 = cs.filter((c) => c.de != null && c.de >= 0 && c.de <= 90).length;
  const TABS = [['all', 'All'], ['mine', 'My contracts'], ['Lease', 'Leases'], ['Supply', 'Suppliers'], ['Services', 'Services'], ['due', 'Notice ≤ 90 d']];
  let rows = cs.filter((c) => regState.tab === 'all' || (regState.tab === 'mine' ? c.owner === 'Tan Mei Ling' : regState.tab === 'due' ? (c.dd != null && c.dd <= 90) : c.type === regState.tab));
  if (regState.urg) rows = rows.filter((c) => c.dd != null && c.dd <= 45);
  if (regState.q) { const q = regState.q.toLowerCase(); rows = rows.filter((c) => JSON.stringify(c).toLowerCase().includes(q)); }
  rows.sort((a, b) => (a.dd ?? 1e6) - (b.dd ?? 1e6));
  return `<div class="page"><div class="pagehead"><div><h1>Contracts</h1><div class="small count">${cs.length} active · ${exp90} expiring in 90 days · ${sgdM(annual)} p.a. fixed</div></div>
    <div class="actions"><button class="btn" id="csv">${I('download-simple')}Export CSV</button><button class="btn primary" id="upload">${I('upload-simple')}Upload contract</button></div></div>
    <div class="tabs">${TABS.map(([k, l]) => `<button data-tab="${k}" class="${regState.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="filters"><button class="fchip ${regState.urg ? 'on' : ''}" id="f-urg">${I('funnel')}Urgency: critical or soon</button>${regState.q ? `<button class="fchip on" id="f-q">“${esc(regState.q)}” ${I('x')}</button>` : ''}
      <div class="right"><span class="small">${rows.length} result${rows.length === 1 ? '' : 's'}</span><button class="fchip" id="dens">${regState.compact ? 'Comfortable' : 'Compact'}</button></div></div>
    <div class="tablewrap"><table class="t ${regState.compact ? 'compact' : ''}"><thead><tr><th>Contract</th><th class="hide-m">Counterparty</th><th class="hide-m">Outlet</th><th class="hide-m">Type</th><th class="r hide-m">Value (SGD p.a.)</th><th class="hide-m">Expiry</th><th>Notice by</th><th class="hide-m">Owner</th></tr></thead><tbody>
    ${!loaded ? `<tr><td colspan="8">${skel(8)}</td></tr>` : rows.map((c) => `<tr class="row" data-ref="${esc(c.ref)}"><td><span class="ttl">${esc(c.doc?.title || c['Contract title'] || c.ref)}</span><span class="id">${esc(c.ref)}</span></td>
      <td class="hide-m cp" title="${esc(c.Counterparty)}">${esc(c.Counterparty)}</td><td class="hide-m nb">${outletTag(c.outlet)}</td><td class="hide-m ty" title="${esc(c.type)}">${esc(c.type)}</td><td class="r mono hide-m">${c.fee ? (c.fee * 12).toLocaleString('en-SG') : '—'}</td>
      <td class="mono hide-m nb">${fmt(c.end)}</td><td class="nb"><span class="mono">${c.dl ? fmt(c.dl) : '—'}</span> ${c.dl ? chip(c.dd) : '<span class="chip u-closed">No notice</span>'}</td><td class="hide-m"><span class="av s" title="${esc(c.owner)}">${initials(c.owner)}</span></td></tr>`).join('') || '<tr><td colspan="8" class="muted">No contracts match.</td></tr>'}
    </tbody></table></div><p class="small" style="margin-top:10px">Read from the iMBrace Contract Register (DocIQ). Each row is the most complete reading of that contract.</p></div>`;
};
function contractDetail(ref) {
  const c = contracts().find((x) => x.ref === ref);
  if (!c) return `<div class="page"><h1>Contract not in the register</h1><p class="muted">${esc(ref)} has not been read into the register yet. Upload the signed PDF to DocIQ.</p><a href="#/contracts">← Back to register</a></div>`;
  const F = (l, v, flag) => `<div class="${flag ? 'flag' : ''}"><label>${l}</label><span>${v == null || v === '' ? '<span class="muted">Not stated</span>' : v}</span></div>`;
  const opens = c.dl ? addD(c.dl, -90) : null;
  const stage = c.dd == null ? 0 : c.dd < 0 ? 2 : c.dd <= 90 ? 1 : 0;
  return `<div class="page"><a href="#/contracts" class="small">← Register</a>
  <div class="grid12" style="margin-top:12px"><section class="c8">
    <div class="eyebrow">${esc(c.type)} · ${outletTag(c.outlet)}</div>
    <h1 style="font-size:22px;line-height:28px;font-weight:600;margin:6px 0 2px">${esc(c.doc?.title || c['Contract title'] || c.ref)}</h1>
    <div class="mono muted">${esc(c.ref)} · ${esc(c.Counterparty)}</div>
    <div class="section" style="margin-top:24px"><h2 class="sec">Key terms <span class="small" style="margin-left:auto;font-weight:400">Read by iMBrace DocIQ</span></h2>
    <div class="kt">${F('Start', `<span class="mono">${fmt(c.start)}</span>`)}${F('Expiry', `<span class="mono">${fmt(c.end)}</span>`)}${F('Term', c['Term (months)'] ? c['Term (months)'] + ' months' : '')}
      ${F('Auto-renews', esc(c['Auto-renews']), c['Auto-renews'] === 'Yes')}${F('Notice period', c['Notice period (days)'] ? c['Notice period (days)'] + ' days' : '')}${F('Notice by', c.dl ? `<span class="mono">${fmt(c.dl)}</span> ${chip(c.dd)}` : '')}
      ${F('Monthly rent / fee', c.fee ? `<span class="mono">${sgd(c.fee)}</span>` : '')}${F('Security deposit', c['Security deposit (SGD)'] ? `<span class="mono">${sgd(c['Security deposit (SGD)'])}</span>` : '')}${F('Personal guarantor', esc(c['Personal guarantor']), !!c['Personal guarantor'])}
      ${F('Renewal', esc(c['Renewal option']), /12%|110%|market/i.test(c['Renewal option'] || ''))}${F('Escalation', esc(c['Rent escalation']), /3%|8%|jump|rise/i.test(c['Rent escalation'] || '') && c.type === 'Lease')}${F('GTO rent', esc(c['GTO rent']))}
      ${F('Reinstatement', esc(c['Reinstatement obligation']), /80,000|bare shell/i.test(c['Reinstatement obligation'] || ''))}${F('Radius', esc(c['Radius restriction']))}${F('Outlet', esc(c.Outlet))}</div>
    <p class="small" style="margin-top:8px"><span style="display:inline-block;width:7px;height:7px;background:var(--turmeric);transform:rotate(45deg)"></span> marks a term that departs from our standard position (personal guarantee, auto-renewal, uplift or reinstatement exposure).</p></div>
    <div class="section"><h2 class="sec">Notice</h2>
      <div class="stepper"><div class="${stage >= 1 ? 'done' : ''}">Decision window opens<b>${fmt(opens)}</b></div><div class="key">Last day to serve notice<b>${fmt(c.dl)}</b></div><div class="${stage >= 2 ? 'done' : ''}">Expiry<b>${fmt(c.end)}</b></div></div>
      <p class="small">${c.dl ? `Serve notice by ${fmtW(c.dl)} (${c.dd < 0 ? Math.abs(c.dd) + ' days ago' : c.dd + ' days'}). ${c['Auto-renews'] === 'Yes' ? 'If no notice is served, the contract renews automatically.' : 'If no notice is served, the option lapses and the contract ends on expiry.'}` : 'The contract states no notice period.'}</p></div>
    <div class="section"><h2 class="sec">Activity</h2><div class="feed">
      <div class="ev">${I('file-text')}<span><b>iMBrace DocIQ</b> read the contract into the register</span><time>${esc((c._created || '').slice(0, 10))}</time></div>
      ${ALERTS.filter((a) => a['Contract reference'] === c.ref).map((a) => `<div class="ev">${I('bell-simple')}<span><b>Renewal &amp; notice check</b> raised <b>${esc(a.Status)}</b></span><time>${esc(a['Checked on'])}</time></div>`).join('')}
      <div class="ev">${I('check-circle')}<span><b>${esc(c.owner)}</b> is the contract owner</span><time></time></div></div></div>
  </section>
  <aside class="c4">
    ${c.doc ? `<span class="pdf"><img src="assets/docs/${c.doc.id}.webp" alt="First page of ${esc(c.doc.file)}"></span><p class="mono small" style="margin:6px 0 0">${esc(c.doc.file)}${c.doc.messy ? ' · scanned' : ''}</p>` : '<p class="muted">Signed PDF not linked.</p>'}
    <div class="section" style="margin-top:24px"><h2 class="sec">Parties</h2><dl class="kv" style="margin-top:10px"><dt>Counterparty</dt><dd>${esc(c.Counterparty)}</dd><dt>Ember &amp; Lime</dt><dd>Ember &amp; Lime Hospitality Pte Ltd</dd><dt>Owner</dt><dd>${esc(c.owner)}</dd><dt>Notices to</dt><dd>${c.type === 'Lease' ? 'Head of Leasing, by hand or registered post' : 'Account notice address, in writing'}</dd></dl></div>
    <button class="btn primary" style="margin-top:20px" id="askthis">${I('chat-centered-text')}Ask about this contract</button>
  </aside></div></div>`;
}
PAGES.timeline = () => {
  const cs = contracts().filter((c) => c.dl || c.end);
  const from = addD(TODAY, -30), to = addD(TODAY, 365), span = day(to) - day(from);
  const x = (d) => Math.max(0, Math.min(100, ((day(d) - day(from)) / span) * 100));
  const months = []; for (let d = new Date(from + 'T00:00:00Z'); d <= new Date(to + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1, 1)) months.push(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString().slice(0, 10));
  const weeks = []; for (let d = day(from); d <= day(to); d += 7) weeks.push(((d - day(from)) / span) * 100);
  const groups = {}; for (const c of cs) (groups[c.outlet] ||= []).push(c);
  const order = [...H.OUTLETS.map((o) => o.id), 'CK', 'ALL'];
  const lane = (c) => {
    const u = URG(c.dd); const st = `--fg:${UFG[u]};--bg:var(--urg-${u === 'overdue' ? 'critical' : u}-bg)`;
    let inner = weeks.map((w) => `<span class="wk" style="left:${w}%"></span>`).join('') + `<span class="today" style="left:${x(TODAY)}%"></span>`;
    if (c.dl) { const o = addD(c.dl, -90); inner += `<span class="bar ${c.dd < 0 ? 'past' : ''}" style="${st};left:${x(o)}%;width:${Math.max(0.6, x(c.dl) - x(o))}%"></span><span class="dia" style="${st};left:${x(c.dl)}%"></span>`; }
    if (c.end && day(c.end) <= day(to)) inner += `<span class="circ" style="left:${x(c.end)}%"></span>`;
    return `<a class="ln" href="#/contracts/${encodeURIComponent(c.ref)}" style="color:inherit;text-decoration:none" title="${esc(c.Counterparty)}: notice by ${fmt(c.dl)}, expiry ${fmt(c.end)}"><div class="lab"><b>${esc(c.Counterparty)}</b><span class="mono muted" style="font-size:11px">${esc(c.ref)} · ${c.dl ? fmt(c.dl) : 'no notice'}</span></div><div class="lane">${inner}</div></a>`;
  };
  return `<div class="page"><div class="pagehead"><div><h1>Notice timeline</h1><div class="small count">Next 12 months · bar = 90-day decision window · diamond = last day to serve notice · circle = expiry</div></div></div>
    <div class="legend">${['overdue', 'critical', 'soon', 'planned', 'clear'].map((u) => `<span><span class="chip u-${u}">${ULAB[u]}</span></span>`).join('')}<span class="small">Overdue = 0 or fewer days · Critical ≤ 14 d · Soon ≤ 45 d · Planned ≤ 120 d</span></div>
    <div class="gantt"><div class="hd"><div class="eyebrow" style="padding:12px 0">Contract</div><div class="axis">${months.map((m) => `<span class="m" style="left:${x(m)}%">${MON[+m.slice(5, 7) - 1]}${m.slice(5, 7) === '01' ? ' ' + m.slice(2, 4) : ''}</span>`).join('')}<span class="today" style="left:${x(TODAY)}%;top:0;bottom:0"><span>TODAY ${+TODAY.slice(8)} ${MON[+TODAY.slice(5, 7) - 1].toUpperCase()}</span></span></div></div>
    ${order.filter((o) => groups[o]).map((o) => `<div class="ln" style="display:block;border:0"><div class="grp">${outletTag(o)}<span class="small">${groups[o].length}</span></div></div>${groups[o].sort((a, b) => (a.dd ?? 1e6) - (b.dd ?? 1e6)).map(lane).join('')}`).join('')}
    </div></div>`;
};
PAGES.alerts = () => `<div class="page"><div class="pagehead"><div><h1>Alerts</h1><div class="small count">${ALERTS.length} open · raised by the daily renewal &amp; notice check at 8 am</div></div></div>
  <div class="inbox">${loaded ? (sortAlerts(ALERTS).map(alertRow).join('') || '<p class="muted">No open alerts.</p>') : skel(8)}</div>
  <p class="small" style="margin-top:12px">The check reads the Contract Register and the Alert Rules (default window ${'90'} days, leases 180 days) in iMBrace FlowOps and writes one row per contract and status per day.</p></div>`;
PAGES.outlets = (arg) => {
  if (arg) return outletDetail(arg);
  const cs = contracts();
  const leaseOf = (o) => cs.find((c) => o.lease && c.ref === o.lease);
  const row = (o) => { const l = leaseOf(o); return `<div class="orow">${o.photos.slice(0, 3).map((p) => `<a class="ph" href="#/outlets/${o.id}" style="background-image:url(assets/photos/${p}-640.webp)"></a>`).join('')}
    <dl class="facts"><div class="nm"><b>${esc(H.BRANDS[o.brand].name)}</b> · ${esc(o.mall)}</div><dt>Unit</dt><dd class="mono">${esc(o.unit)}</dd><dt>Manager</dt><dd><span class="av s">${initials(o.manager)}</span> ${esc(o.manager)}</dd><dt>${o.seats ? 'Seats' : 'Staff'}</dt><dd class="tnum">${o.seats || o.staff}</dd>
    <dt>Lease</dt><dd>${l ? `<span class="mono">${fmt(l.end)}</span> ${chip(l.dd)}` : o.lease ? '<span class="chip u-closed">Not yet in register</span>' : o.licence ? '<span class="muted">Kiosk licence, see register</span>' : '<span class="muted">Lease held by group property, not in this register</span>'}</dd>
    <dt>SFA licence</dt><dd class="mono">${o.sfa} · Grade ${o.grade}</dd><dt>Last audit</dt><dd class="tnum">${o.audit}%</dd><dd style="grid-column:1/-1"><a href="#/outlets/${o.id}">Open outlet →</a></dd></dl></div>`; };
  return `<div class="page"><div class="pagehead"><div><h1>Outlets</h1><div class="small count">7 outlets · 1 central kitchen · 7 malls</div></div></div>
    ${['lime', 'ember', 'kopi'].map((b) => `<div class="brandhead" style="--c:${H.BRANDS[b].tag}"><span class="sq"></span><h3>${H.BRANDS[b].name}</h3><span class="muted">${H.BRANDS[b].desc}</span></div>${H.OUTLETS.filter((o) => o.brand === b).map(row).join('')}`).join('')}
    <div class="brandhead" style="--c:${H.BRANDS.ck.tag}"><span class="sq"></span><h3>Central Kitchen</h3><span class="muted">${H.BRANDS.ck.desc}</span></div>${row({ ...H.CK, photos: ['chef-kitchen', 'laksa', 'roast-pork'] })}
  </div>${footer()}`;
};
function outletDetail(id) {
  const o = id === 'CK' ? H.CK : H.OUTLETS.find((x) => String(x.id) === String(id));
  if (!o) return '<div class="page"><h1>Outlet not found</h1></div>';
  const cs = contracts().filter((c) => c.outlet === o.id || c.outlet === 'ALL');
  const lic = H.LICENCES.find((l) => l.id === o.id);
  return `<div class="split"><div class="ph" style="background-image:url(assets/photos/${o.photos[0]}.webp)"></div><div class="tx">
    <div class="eyebrow">${esc(H.BRANDS[o.brand].name)}</div><h1 style="margin:6px 0 16px">${esc(o.id === 'CK' ? 'Central Kitchen' : o.mall)}</h1>
    <dl class="kv"><dt>Address</dt><dd>${esc(o.id === 'CK' ? '8 Defu Lane 10 #04-11, Singapore 539188' : o.mall + ' ' + o.unit)}</dd><dt>Manager</dt><dd>${esc(o.manager)}</dd><dt>Opened</dt><dd>${o.opened}</dd><dt>${o.seats ? 'Seats' : 'Staff'}</dt><dd>${o.seats || o.staff}</dd><dt>SFA licence</dt><dd class="mono">${o.sfa} · Grade ${o.grade} · exp ${fmt(lic.expiry)}</dd><dt>Halal</dt><dd>${esc(lic.halal)}</dd><dt>Last audit</dt><dd>${o.audit}%</dd></dl></div></div>
  <div class="page"><div class="sechead"><span class="eyebrow">Contracts covering this site</span><span class="small right">${cs.length}</span></div>
    <table class="t compact"><tbody>${cs.sort((a, b) => (a.dd ?? 1e6) - (b.dd ?? 1e6)).map((c) => `<tr class="row" data-ref="${esc(c.ref)}"><td><span class="ttl">${esc(c.Counterparty)}</span><span class="id">${esc(c.ref)} · ${esc(c.type)}</span></td><td class="mono hide-m">${fmt(c.end)}</td><td>${c.dl ? chip(c.dd) : ''}</td></tr>`).join('')}</tbody></table></div>`;
}
PAGES.ck = () => outletDetail('CK');
PAGES.people = () => {
  const outl = (v) => v === 'HQ' ? '<span class="tag" style="--c:#5A524C">HQ, Kaki Bukit</span>' : outletTag(v === 'CK' ? 'CK' : v);
  const R = H.ROTA;
  return `<div class="page"><div class="pagehead"><div><h1>People</h1><div class="small count">186 staff · 7 outlets · central kitchen · showing 40</div></div><div class="actions"><button class="fchip">Certifications expiring ≤ 60 d</button></div></div>
  <div class="grid12"><section class="c8"><div class="tablewrap"><table class="t compact"><thead><tr><th>Name</th><th>Role</th><th class="hide-m">Outlet</th><th>Food hygiene</th><th class="hide-m">Work pass</th></tr></thead><tbody>
  ${H.PEOPLE.map((p) => `<tr><td class="nb"><span class="av s" style="display:inline-grid;vertical-align:middle;margin-right:6px">${initials(p.name)}</span>${esc(p.name)}</td><td class="ty" style="max-width:170px" title="${esc(p.role)}">${esc(p.role)} <span class="mtag">${p.type}</span></td><td class="hide-m nb">${outl(p.outlet)}</td>
    <td class="nb">${p.fhc ? `<span class="mono">${fmt(p.fhc)}</span> ${day(p.fhc) - day(TODAY) <= 60 ? chip(day(p.fhc) - day(TODAY)) : ''}` : '<span class="muted">n/a</span>'}</td><td class="hide-m nb">${p.pass ? `<span class="mono">${fmt(p.pass)}</span> ${day(p.pass) - day(TODAY) <= 60 ? chip(day(p.pass) - day(TODAY)) : ''}` : ''}</td></tr>`).join('')}
  </tbody></table></div></section>
  <aside class="c4"><div class="sechead"><span class="eyebrow">This week at ${esc(H.OUTLETS[3].mall)}</span></div>
  <table class="rota"><thead><tr><th></th>${R.days.map((d) => `<th>${d.split(' ')[0]}<br>${d.split(' ').slice(1).join(' ')}</th>`).join('')}</tr></thead><tbody>
  ${R.rows.map(([n, s]) => `<tr><td style="white-space:nowrap;font-size:12px"><span class="av s" title="${esc(n)}">${n === '(open shift)' ? '—' : initials(n)}</span></td>${s.map((x) => `<td>${x ? `<span class="shift ${n === '(open shift)' ? 'gap' : ''}">${x.split('-').map((t) => t.replace(/^0/, '').replace(':00', '')).join('–')}</span>` : ''}</td>`).join('')}</tr>`).join('')}
  </tbody></table><p class="small" style="margin-top:8px">Fri and Sat dinner each have one unfilled shift.</p></aside></div></div>${footer()}`;
};
PAGES['food-safety'] = () => {
  const L = H.LICENCES; const nextAudit = 'Lime Leaf Kitchen · Woodgrove Plaza, Wed 9 Dec';
  const sev = { critical: 'Critical', soon: 'Soon', planned: 'Planned', clear: 'Closed' };
  return `<section class="banner" style="background-image:url(assets/photos/food-safety.webp)"><h1>Food Safety</h1><p>SFA licences ${L.length}/${L.length} valid · next audit ${nextAudit}</p></section>
  <div class="page">
  <div class="sechead"><span class="eyebrow">Licences and certificates</span></div>
  <div class="tablewrap"><table class="t compact"><thead><tr><th>Premises</th><th>SFA licence</th><th>Grade</th><th>Expiry</th><th class="hide-m">Halal</th><th class="hide-m">Pest control</th></tr></thead><tbody>
  ${L.map((l) => { const d = day(l.expiry) - day(TODAY); return `<tr><td>${outletTag(l.id)}</td><td class="mono">${l.sfa}</td><td>${l.grade}</td><td><span class="mono">${fmt(l.expiry)}</span> ${d <= 120 ? chip(d) : ''}</td><td class="hide-m">${esc(l.halal)}</td><td class="hide-m"><a class="mono" href="#/contracts/GPM-26-0130">GPM-26-0130</a></td></tr>`; }).join('')}
  </tbody></table></div>
  <div class="grid12 section"><section class="c8"><div class="sechead"><span class="eyebrow">Daily checks · last 14 days</span><span class="small right"><span class="dot" style="border-radius:0;background:var(--lime-700)"></span> done &nbsp;<span class="dot" style="border-radius:0;background:var(--turmeric)"></span> late &nbsp;<span class="dot" style="border-radius:0;background:var(--urg-critical-fg)"></span> missed</span></div>
    <div class="matrix" style="margin-top:12px">${H.CHECKS.map((c) => `<span class="lbl">${esc(c.name.replace(' · ', ' · '))}</span>${c.days.map((s, i) => `<span class="cell ${s === 'ok' ? '' : s}" title="${fmt(addD(TODAY, i - 14))}: ${s === 'ok' ? 'all temperature checks logged' : s === 'late' ? 'logged after 11:00' : 'not logged'}"></span>`).join('')}`).join('')}</div></section>
  <section class="c4"><div class="sechead"><span class="eyebrow">Open findings</span></div><div class="inbox">${H.FINDINGS.map((f) => `<div class="al ${f.closed ? '' : 'unread'}" style="--uc:${UFG[f.sev]}"><span class="ic">${I(f.closed ? 'check-circle' : 'warning-circle')}</span><div><p>${esc(f.text)}</p><p class="small">${outletTag(f.outlet)} · ${esc(f.owner)}</p></div><div class="when"><span class="chip u-${f.sev}">${sev[f.sev]}</span><span class="small mono">${fmt(f.due)}</span></div></div>`).join('')}</div></section></div>
  <div class="section"><div class="sechead"><span class="eyebrow">Food Hygiene Officers</span></div><table class="t compact"><tbody>${H.FHO.map((f) => { const d = day(f.expiry) - day(TODAY); return `<tr><td>${outletTag(f.outlet)}</td><td>${esc(f.officer)}</td><td class="hide-m">${f.cert}</td><td><span class="mono">${fmt(f.expiry)}</span> ${d <= 60 ? chip(d) : ''}</td></tr>`; }).join('')}</tbody></table></div>
  </div>${footer()}`;
};

// ---------- router ----------
const CRUMB = { home: 'Home', contracts: 'Contracts · Register', timeline: 'Contracts · Notice timeline', alerts: 'Alerts', outlets: 'Operations · Outlets', people: 'Operations · People', 'food-safety': 'Operations · Food Safety', ck: 'Operations · Central Kitchen' };
function route() {
  const [, r = 'home', arg] = (location.hash || '#/home').split('/');
  if (r === 'deep') { location.replace('#/home'); return; } // the explainer layers moved to the presentation
  const page = PAGES[r] ? r : 'home';
  document.querySelectorAll('.nav').forEach((n) => n.classList.toggle('on', n.dataset.r === page || (page === 'outlets' && arg === 'CK' && n.dataset.r === 'ck' )));
  if (page === 'outlets' && arg === 'CK') document.querySelector('.nav[data-r="outlets"]').classList.remove('on');
  $('#crumbs').innerHTML = `Ember &amp; Lime HQ · <b>${CRUMB[page]}</b>`;
  $('#view').innerHTML = PAGES[page](arg);
  $('#scroll').scrollTop = 0; $('#side').classList.remove('open');
  bindView();
}
function bindView() {
  const v = $('#view');
  v.querySelectorAll('tr.row').forEach((tr) => tr.onclick = () => { location.hash = '#/contracts/' + encodeURIComponent(tr.dataset.ref); });
  v.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => { regState.tab = b.dataset.tab; route(); });
  if ($('#f-urg')) $('#f-urg').onclick = () => { regState.urg = !regState.urg; route(); };
  if ($('#f-q')) $('#f-q').onclick = () => { regState.q = ''; $('#q').value = ''; route(); };
  if ($('#dens')) $('#dens').onclick = () => { regState.compact = !regState.compact; route(); };
  if ($('#csv')) $('#csv').onclick = () => API.csv(REG, `contract-register-${TODAY}.csv`);
  if ($('#upload')) $('#upload').onclick = openUpload;
  if ($('#homeask')) $('#homeask').onsubmit = (e) => { e.preventDefault(); const q = $('#homeq').value.trim(); if (q) ask(q); };
  v.querySelectorAll('.sugg button').forEach((b) => b.onclick = () => ask(b.dataset.q));
  if ($('#askthis')) $('#askthis').onclick = () => { const [, , ref] = location.hash.split('/'); const c = contracts().find((x) => x.ref === decodeURIComponent(ref)); setCtx(c); openChat(); $('#t').focus(); };
}

// ---------- chat ----------
const SESSION = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
let CTX = null;
const PROMPTS = ['Which leases need a notice decision before March 2027?', 'Summarise the rent-review and escalation clauses in our leases', 'What do we owe on exit at Outlet 2 (Bayfront Arcade)?', 'Which contracts renew automatically in the next 90 days?', 'Compare payment terms across our suppliers'];
function openChat() { $('#chat').hidden = false; }
function setCtx(c) { CTX = c || null; $('#ctx').innerHTML = CTX ? `<span>${esc(CTX.Counterparty)} · ${esc(CTX.ref)} added to context <button id="ctxx" aria-label="Remove">${I('x')}</button></span>` : ''; if ($('#ctxx')) $('#ctxx').onclick = () => setCtx(null); paintPrompts(); }
// Prompts menu. In the offline copy, with a contract in context, the recorded context prompts come first.
function paintPrompts() {
  const ctxP = API.OFFLINE && CTX ? API.CTX_PROMPTS : [];
  $('#pmenu').innerHTML = (ctxP.length ? `<span class="small" style="display:block;padding:4px 10px">About ${esc(CTX.ref)}</span>` + ctxP.map((p) => `<button>${esc(p)}</button>`).join('') + '<span class="small" style="display:block;padding:4px 10px">All contracts</span>' : '')
    + PROMPTS.map((p) => `<button>${esc(p)}</button>`).join('');
}
function md(t) {
  let h = esc(t.trim());
  h = h.replace(/\[([^\]]+)\]\([^)]*\)/g, '<span class="cite">$1</span>')
    .replace(/\b(EL-[A-Za-z0-9-]+\.pdf)\b(?![^<]*<\/span>)/g, '<span class="cite">$1</span>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/^#{1,4} (.*)$/gm, '<b>$1</b>');
  const lines = h.split('\n'); let out = '', list = false, table = [];
  const flushT = () => { if (table.length) { out += '<table>' + table.filter((r) => !/^\|?\s*-{2,}/.test(r)).map((r) => '<tr>' + r.replace(/^\||\|$/g, '').split('|').map((c) => `<td>${c.trim()}</td>`).join('') + '</tr>').join('') + '</table>'; table = []; } };
  for (const l of lines) {
    if (/^\s*\|/.test(l)) { table.push(l.trim()); continue; } flushT();
    if (/^\s*[-*] /.test(l)) { if (!list) { out += '<ul>'; list = true; } out += `<li>${l.replace(/^\s*[-*] /, '')}</li>`; continue; }
    if (list) { out += '</ul>'; list = false; }
    if (l.trim()) out += `<p>${l}</p>`;
  }
  flushT(); if (list) out += '</ul>';
  return out;
}
function addMsg(cls, html) { const d = document.createElement('div'); d.className = 'm ' + cls; d.innerHTML = cls === 'a' ? `<span class="mono-av">E<em>&amp;</em>L</span><div class="body">${html}</div>` : html; $('#msgs').append(d); $('#msgs').scrollTop = 1e9; return d; }
async function ask(text) {
  openChat(); $('#send').disabled = true;
  addMsg('u', esc(text));
  const w = addMsg('a', '<span class="thinking">Reading the contracts…</span>');
  const q = CTX ? `About contract ${CTX.ref} (${CTX.Counterparty}, ${CTX['Contract title'] || ''}): ${text}` : text;
  const body = w.querySelector('.body');
  try {
    let out = '', blocked = false, closestQ = null, closestNote = '';
    const r = await API.runChat(CTX && !API.OFFLINE ? q : text, SESSION, (e) => {
      if (e.type === 'text') { out += e.d; if (out.trim() !== "I'm sorry, your request is not allowed.") { body.innerHTML = md(out); $('#msgs').scrollTop = 1e9; } }
      if (e.type === 'guardrail') blocked = e.verdict === 'blocked';
      if (e.type === 'closest') { closestQ = e.question; closestNote = e.note || ''; }
    }, API.OFFLINE ? { ctx: CTX ? { ref: CTX.ref, counterparty: CTX.Counterparty, title: CTX['Contract title'] || '' } : null } : undefined);
    Object.assign(r, { blocked, text: out, recorded_for: closestQ });
    if (r.blocked) body.innerHTML = '<div class="blocked"><b>Stopped by the iMBrace guardrail</b>This question was checked by the iMBrace content-safety guardrail (Llama Guard 3, running on-premise) and was not passed to the assistant.</div>';
    else body.innerHTML = md(r.text || 'No answer.') + (r.recorded_for ? `<p class="small">${closestNote ? esc(closestNote) + ' ' : ''}Closest recorded question: “${esc(r.recorded_for)}”</p>` : '');
  } catch { body.textContent = 'Could not reach the assistant.'; }
  $('#send').disabled = false; $('#msgs').scrollTop = 1e9;
}

// ---------- upload ----------
/** Turns an upload run event into a step line for the dialog (business wording; figures from the event). */
function uploadLabel(e) {
  const s = (t) => (t == null ? '' : `${(+t).toFixed(1)} s`);
  switch (e.type) {
    case 'webhook': return { label: 'Sent to the iMBrace intake flow', detail: e.flow, state: 'done' };
    case 'reader_agent': return { label: 'Contract Reader agent handed it to DocIQ', detail: s(e.t), state: 'done' };
    case 'dociq_received': return { label: 'DocIQ received the file', detail: `${e.pages ? e.pages + ' pages' : ''}${e.scanned ? ' · scan (OCR)' : ''}`, state: 'done' };
    case 'model_choice': return { label: e.verdict === 'matched' ? `Matched the document model "${e.model}"` : e.verdict === 'wrong_model' ? `Picked another document model: "${e.model}"` : 'No document model matched; read with the register fields', detail: e.score ? `score ${e.score}` : e.reason || '', state: e.verdict === 'matched' ? 'done' : 'warn' };
    case 'extraction': return { label: `Filled ${e.fields.length} fields`, detail: e.note_to_human ? `DocIQ note: ${e.note_to_human}` : '', state: e.asks_human ? 'warn' : 'done' };
    case 'saved': return { label: e.outcome === 'saved' ? `Saved to ${e.board || 'the board'}` : 'DocIQ did not save a record', detail: `${s(e.seconds)} after upload`, state: e.outcome === 'saved' ? 'done' : 'fail' };
    case 'register': { const r = e.record; return { label: `In the Contract Register: ${r['Contract reference']}`, detail: `${r.Counterparty || ''} · auto-renews ${r['Auto-renews'] ?? '?'} · notice ${r['Notice period (days)'] ?? '?'} days`, state: 'done' }; }
    case 'redelivery': return { label: `${e.copies} extra cop${e.copies === 1 ? 'y' : 'ies'} from FlowOps re-delivery`, detail: '', state: 'warn' };
    case 'next_check': return { label: 'The daily notice check (08:00) will raise any alert', detail: e.flow, state: 'info' };
    case 'error': return { label: 'Stopped: ' + e.message, state: 'fail' };
    default: return null;
  }
}
function openUpload() {
  let dlg = $('#updlg');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'updlg'; dlg.className = 'updlg'; document.body.append(dlg); }
  dlg.innerHTML = `<div class="uphd"><h3>Upload a signed contract</h3><button class="iconbtn" id="upx">${I('x')}</button></div>
    <p class="small">The PDF goes to iMBrace: the intake flow hands it to DocIQ, which reads it into the Contract Register. The daily notice check raises any alert.</p>
    ${API.OFFLINE ? `<p class="small">This copy replays a recorded upload of <span class="mono">${esc(window.SNAPSHOT.runs.upload.file)}</span> (${esc(String(window.SNAPSHOT.runs.upload.recorded_at).slice(0, 16).replace('T', ' '))} UTC).</p><button class="btn primary" id="upgo">${I('upload-simple')}Replay the recorded upload</button>`
      : `<label class="btn"><input type="file" id="upf" accept="application/pdf" hidden>${I('file-pdf')}Choose PDF</label> <span class="small" id="upn"></span> <button class="btn primary" id="upgo" disabled>${I('upload-simple')}Upload</button>`}
    <ol class="upsteps" id="upsteps"></ol>`;
  dlg.showModal(); icons(dlg);
  $('#upx').onclick = () => dlg.close();
  const f = $('#upf'); if (f) f.onchange = () => { $('#upn').textContent = f.files[0]?.name || ''; $('#upgo').disabled = !f.files[0]; };
  $('#upgo').onclick = async () => {
    $('#upgo').disabled = true; const list = $('#upsteps'); list.innerHTML = '';
    const add = (st) => { const li = document.createElement('li'); li.className = 'st-' + (st.state || 'done'); li.innerHTML = `<b>${esc(st.label)}</b>${st.detail ? `<span class="small"> · ${esc(st.detail)}</span>` : ''}`; list.append(li); };
    const step = (e) => { const L = uploadLabel(e); if (L) add(L); };
    try { await API.runUpload(f?.files[0], step, { speed: 4 }); add({ label: 'Done. Open the register to see the record.', state: 'info' }); if (!API.OFFLINE) load(); }
    catch (e) { add({ label: 'Upload failed: ' + e.message, state: 'fail' }); }
  };
}

if (API.OFFLINE) {
  const m = $('#offline'); m.hidden = false; m.textContent = 'Offline · snapshot ' + fmt(API.SNAPSHOT_AT.slice(0, 10));
  $('.composer').insertAdjacentHTML('afterend', '<div class="disclaim" id="offnote">Offline: answers are recorded; typed questions get the closest match.</div>');
}

// ---------- boot ----------
icons();
$('#me-av').textContent = H.USER.initials; $('#me-name').textContent = H.USER.name; $('#me-role').textContent = H.USER.role;
$('#askhq').onclick = () => { const c = $('#chat'); c.hidden = !c.hidden; if (!c.hidden) $('#t').focus(); };
$('#chat-close').onclick = () => { $('#chat').hidden = true; };
$('#chat-clear').onclick = () => { $('#msgs').innerHTML = ''; setCtx(null); };
$('#send').onclick = () => { const t = $('#t').value.trim(); if (t) { $('#t').value = ''; ask(t); } };
$('#t').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#send').click(); } };
$('#t').oninput = () => { $('#t').style.height = 'auto'; $('#t').style.height = Math.min(140, $('#t').scrollHeight) + 'px'; };
paintPrompts();
$('#pbtn').onclick = () => { $('#pmenu').hidden = !$('#pmenu').hidden; };
$('#pmenu').onclick = (e) => { if (e.target.tagName === 'BUTTON') { $('#pmenu').hidden = true; ask(e.target.textContent); } };
$('#menu').onclick = () => $('#side').classList.toggle('open');
$('#q').onkeydown = (e) => { if (e.key === 'Enter') { regState.q = $('#q').value.trim(); regState.tab = 'all'; location.hash = '#/contracts'; route(); } };
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#q').focus(); }
  if (e.key === 'Escape') $('#chat').hidden = true;
});
addMsg('a', '<p>Ask me about any contract in the register: notice dates, renewals, rent, deposits, what we owe on exit. I cite the source contract.</p>');
window.addEventListener('hashchange', route);
window.HQAPP = { contracts, I, icons, esc, fmt, chip, outletTag, ask: (q) => ask(q) };
route(); load();
})();
