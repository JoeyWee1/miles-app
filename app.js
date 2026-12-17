import * as core from './miles-core.js';
import { GitHubStore } from './github.js';

// Jeeves Miles: airline miles, expiry and elite status. Saves miles.json in a private data repo
// through the GitHub API, with the same queued-change sync as the expenses and travel apps.

const DEFAULT_REPO = 'miles-data';
const LS = { settings: 'miles.settings', cache: 'miles.cache', pending: 'miles.pending' };
const loadLS = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const saveLS = (k, v) => localStorage.setItem(k, JSON.stringify(v));

// First run: borrow the GitHub username and token from the travel or expenses app on this site.
function readSettings() {
  const own = loadLS(LS.settings, null);
  if (own) return own;
  const other = loadLS('trv.settings', null) || loadLS('exp.settings', {});
  return { owner: other.owner || '', repo: DEFAULT_REPO, branch: 'main', token: other.token || '', borrowed: !!other.token };
}

let settings = readSettings();
let remote = loadLS(LS.cache, null);
let pending = loadLS(LS.pending, []);
let state = core.emptyState();
let view = { tab: ['#rules', '#settings'].includes(location.hash) ? location.hash.slice(1) : 'overview' };
let sync = { busy: false, error: null, last: 0, timer: null };

const configured = () => settings.owner && settings.repo && settings.token;
const store = () => new GitHubStore({ ...settings, pattern: /^miles\.json$/ });

// ---------- state + sync (same queued-change design as the travel dashboard) ----------

function rebuild() {
  const s = remote ? core.stateFromFiles(remote.files) : core.emptyState();
  const kept = [];
  for (const o of pending) {
    try { core.applyOp(s, o); kept.push(o); } catch (e) { toast(`Dropped "${core.describeOp(o)}": ${e.message}`, true); }
  }
  if (kept.length !== pending.length) { pending = kept; saveLS(LS.pending, pending); }
  state = s;
}

function act(o) {
  o.at = o.at || core.today();
  core.applyOp(core.cloneState(state), o); // throws a readable error if invalid
  pending.push(o);
  saveLS(LS.pending, pending);
  rebuild();
  render();
  scheduleSync(600);
}

function scheduleSync(ms = 1500) { clearTimeout(sync.timer); sync.timer = setTimeout(doSync, ms); }

async function doSync() {
  if (!configured()) { renderStatus(); return; }
  if (sync.busy) { scheduleSync(); return; }
  sync.busy = true; sync.error = null; renderStatus();
  const before = remote?.sha;
  try {
    const gh = store();
    for (let attempt = 0; attempt < 5; attempt++) {
      const fresh = await gh.load();
      remote = fresh;
      const sending = pending.slice();
      if (!sending.length) break;
      const s = core.stateFromFiles(fresh.files);
      const applied = [];
      for (const o of sending) {
        try { core.applyOp(s, o); applied.push(o); } catch (e) { toast(`Dropped "${core.describeOp(o)}": ${e.message}`, true); }
      }
      const changes = core.changedFiles(fresh.files, core.filesFromState(s));
      if (Object.keys(changes).length) {
        const msg = applied.length === 1 ? `${core.describeOp(applied[0])} (via dashboard)` : `${applied.length} miles changes (via dashboard)\n\n${applied.map((o) => core.describeOp(o)).join('\n')}`;
        try {
          const sha = await gh.commit(fresh.sha, changes, msg);
          remote = { sha, files: { ...fresh.files, ...changes } };
        } catch (e) { if (e.conflict) continue; throw e; }
      }
      pending = pending.filter((o) => !sending.includes(o));
      break;
    }
    saveLS(LS.cache, remote);
    saveLS(LS.pending, pending);
    sync.last = Date.now();
  } catch (e) {
    sync.error = navigator.onLine === false ? 'Offline' : e.message;
    if (e.status === 401) sync.error = 'Token rejected (401). Check Settings.';
    if (e.status === 404) sync.error = `${settings.repo} not found (404). Check Settings and that the token can access it.`;
  } finally {
    sync.busy = false;
    const changed = remote?.sha !== before;
    rebuild();
    if (changed || sync.error) render(); else renderStatus();
    if (pending.length && !sync.error) scheduleSync();
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && pending.length) doSync();
  if (document.visibilityState === 'visible' && Date.now() - sync.last > 30000) doSync();
});
window.addEventListener('online', () => doSync());
window.addEventListener('beforeunload', (e) => { if (pending.length) { doSync(); e.preventDefault(); } });

// ---------- helpers ----------

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = core.fmt;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const niceDate = core.niceDate;
const inDays = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 0 ? `${-n} days ago` : n < 60 ? `in ${n} days` : n < 730 ? `in ${Math.round(n / 30.4)} months` : `in ${(n / 365.25).toFixed(1)} years`);
const levelOf = (days) => (days <= 60 ? 'red' : days <= 180 ? 'amber' : 'ok');

function renderStatus() {
  const el = $('#status');
  let cls = 'ok', text = 'Saved';
  if (!configured()) { cls = 'warn'; text = 'Not connected'; }
  else if (sync.busy) { cls = 'busy'; text = pending.length ? 'Saving…' : 'Loading…'; }
  else if (sync.error) { cls = 'err'; text = pending.length ? `${pending.length} unsaved · ${sync.error}` : sync.error; }
  else if (pending.length) { cls = 'busy'; text = `${pending.length} unsaved`; }
  el.className = `status ${cls}`;
  el.textContent = text;
  el.title = sync.error || '';
}

// ---------- render ----------

function render() {
  renderStatus();
  for (const b of document.querySelectorAll('nav [data-tab]')) b.classList.toggle('active', b.dataset.tab === view.tab);
  const main = $('#main');
  if (view.tab === 'rules') return renderRules(main);
  if (view.tab === 'settings') return renderSettings(main);
  if (!configured()) {
    main.innerHTML = `<section class="card empty"><h2>Connect your miles data</h2><p>Open <b>Settings</b> and enter your GitHub username, the private <b>${esc(DEFAULT_REPO)}</b> repo, and an access token that can read and write it.</p><button class="primary" data-tab="settings">Open settings</button></section>`;
    return;
  }
  renderOverview(main);
}

function renderOverview(main) {
  const on = core.today();
  const tracked = core.PROGRAM_IDS.filter((id) => state.programs[id]);
  const untracked = core.PROGRAM_IDS.filter((id) => !state.programs[id]);
  const al = core.alerts(state, on);
  const t = core.totals(state);
  const expiries = tracked.map((id) => ({ id, x: core.milesExpiry(id, state.programs[id], on) })).filter((e) => e.x.date).sort((a, b) => a.x.date.localeCompare(b.x.date));
  const nextExp = expiries[0];
  const statuses = tracked.map((id) => state.programs[id].tier).filter((x, i) => x && x !== core.PROGRAMS[tracked[i]].baseTier).length;

  main.innerHTML = `
    <div class="tiles">
      <div class="tile"><div class="label">Avios (BA + Aer Lingus + Qatar)</div><div class="hero">${fmt(t.avios)}</div><div class="sub">One currency: you can move them between the three</div></div>
      <div class="tile"><div class="label">Next miles expiry</div><div class="hero ${nextExp ? `lv-${levelOf(nextExp.x.days)}` : ''}">${nextExp ? niceDate(nextExp.x.date) : '–'}</div><div class="sub">${nextExp ? `${esc(core.PROGRAMS[nextExp.id].name)} · ${fmt(nextExp.x.points)} ${esc(core.PROGRAMS[nextExp.id].unit)} · ${inDays(nextExp.x.days)}` : 'Nothing due'}</div></div>
      <div class="tile"><div class="label">Programs</div><div class="hero">${tracked.length}</div><div class="sub">${statuses} with elite status</div></div>
    </div>
    <section class="card">
      <h3>Needs attention</h3>
      ${al.length ? `<ul class="alerts">${al.map((a) => `<li class="lv-${a.level}"><button class="link plain" data-action="edit" data-id="${a.program}"><b>${esc(core.PROGRAMS[a.program].name)}</b></button> ${esc(a.text)}${a.days < 9000 ? ` <span class="muted small">${inDays(a.days)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Nothing due in the next 6 months.</p>'}
    </section>
    <div class="miles-grid">${tracked.map((id) => programCard(id, on)).join('')}</div>
    ${untracked.length ? `<section class="card"><h3>${tracked.length ? 'Add another program' : 'Add your programs'}</h3><div class="chips">${untracked.map((id) => `<button class="chip plain" data-action="edit" data-id="${id}">+ ${esc(core.PROGRAMS[id].name)} <span class="muted small">${esc(core.PROGRAMS[id].airline)}</span></button>`).join('')}</div></section>` : ''}`;
}

function bar(n, label) {
  if (!n) return '';
  const pct = Math.round(n.pct * 100);
  return `<div class="tierbar"><div class="row between small"><span>${esc(label)}</span><span class="muted">${n.met ? 'Done' : `${pct}%`}</span></div><div class="progress"><div style="width:${pct}%"></div></div></div>`;
}

function programCard(id, on) {
  const p = core.PROGRAMS[id];
  const r = state.programs[id];
  const x = core.milesExpiry(id, r, on);
  const st = core.statusProgress(id, r, on);
  const tier = r.tier || p.baseTier;
  let exp;
  if (x.kind === 'none') exp = `<span class="lv-ok">${esc(x.reason || 'Never expire')}</span>`;
  else if (x.date) exp = `<span class="lv-${levelOf(x.days)}">${x.kind === 'inactivity' ? 'All expire' : `${fmt(x.points)} expire`} ${niceDate(x.date)}</span> <span class="muted">(${inDays(x.days)})</span>`;
  else if (x.unknown) exp = `<span class="muted">${x.kind === 'inactivity' ? 'Add your last activity date' : 'Add earning batches'} to see expiry</span>`;
  else exp = '<span class="muted">Nothing expiring</span>';
  const tierEnd = r.tierExpires ? `until ${niceDate(r.tierExpires)}` : '';
  const P = st.points;
  const period = `${niceDate(st.period.start)} – ${niceDate(st.period.end)}`;
  const keepLine = st.keep && tier !== p.baseTier
    ? (st.keep.met ? `<p class="small lv-ok">${esc(tier)} secured for next year.</p>` : `<p class="small">To keep ${esc(tier)}: ${esc(core.needText(id, st.keep))}.</p>`) : '';
  const nextLine = st.next ? `<p class="small">To reach ${esc(st.next.tier)}: ${esc(core.needText(id, st.next))}.</p>` : '';
  return `<article class="card program">
    <div class="row between"><div><div class="pname">${esc(p.name)}</div><div class="muted small">${esc(p.airline)}${p.alliance ? ` · ${esc(p.alliance)}` : ''}${r.member ? ` · #${esc(r.member)}` : ''}</div></div>
      <span class="tierbadge tier-${esc(tier.toLowerCase().replace(/[^a-z]+/g, '-'))}">${esc(tier)}</span></div>
    <div class="hero">${fmt(r.balance)} <span class="unit">${esc(p.unit)}</span></div>
    <div class="sub">${r.balanceAsOf ? `as of ${niceDate(r.balanceAsOf)}` : 'Balance not set'}${tierEnd ? ` · ${esc(tier)} ${tierEnd}` : ''}</div>
    <p class="small">${exp}</p>
    <div class="status-box">
      <div class="row between small"><span><b>${fmt(P)}</b> ${esc(p.statusUnit)}${st.flights ? ` · <b>${st.flights}</b> ${esc(p.flightsUnit)}` : ''}</span><span class="muted">${st.period.rolling ? 'last 12 months' : `${st.daysLeft} days left`}</span></div>
      <div class="muted small">${st.period.rolling ? `To ${niceDate(st.period.end)}` : period}${st.period.needsMonth ? ' · set your start month' : ''}${st.stale ? ' · points are from last period, update them' : ''}</div>
      ${st.keep && tier !== p.baseTier && !st.keep.met ? bar(st.keep, `Keep ${tier}`) : ''}
      ${st.next ? bar(st.next, st.next.tier) : ''}
      ${keepLine}${nextLine}
    </div>
    ${r.note ? `<p class="small muted">${esc(r.note)}</p>` : ''}
    <div class="row wrap end">
      ${p.expiry.kind === 'inactivity' ? `<button data-action="activity" data-id="${id}" title="Record that you earned or spent ${esc(p.unit)} today">Activity today</button>` : ''}
      <button class="primary" data-action="edit" data-id="${id}">Update</button>
    </div>
  </article>`;
}

function renderRules(main) {
  main.innerHTML = `<h2>Program rules</h2>
    <p class="muted small">Checked against each program's own pages in December 2026. Airlines change these often; follow the source link to confirm before relying on a date.</p>
    <div class="miles-grid">${core.PROGRAM_IDS.map((id) => {
      const p = core.PROGRAMS[id];
      const r = state.programs[id];
      const tiers = core.tiersFor(id, r);
      const period = core.periodFor(id, r);
      return `<article class="card program">
        <div class="pname">${esc(p.name)}</div><div class="muted small">${esc(p.airline)}${p.alliance ? ` · ${esc(p.alliance)}` : ''}</div>
        <p class="small"><b>${esc(p.unit)}:</b> ${esc(p.expiryNote)}</p>
        <p class="small"><b>Status:</b> ${esc(p.periodNote || ({ calendar: 'Calendar year.', fiscal: `Year from 1 ${MONTHS[(p.period.startMonth || 1) - 1]}.`, anniversary: '12 months from your own start month.' }[p.period.kind] || ''))} This period: ${niceDate(period.start)} – ${niceDate(period.end)}.</p>
        <table class="small"><tr><th>Tier</th><th class="num">${esc(p.statusUnit)}</th><th>Also</th></tr>
          ${tiers.map((t) => `<tr><td>${esc(t.name)}</td><td class="num">${fmt(t.points)}</td><td class="muted">${t.flights ? `${t.mode === 'or' ? 'or' : '+'} ${t.flights} ${esc(p.flightsUnit)}` : ''}${t.alt ? ` (or ${fmt(t.alt)} alone)` : ''}</td></tr>`).join('')}
        </table>
        ${p.rules.length > 1 ? `<p class="small muted">${p.rules.slice(1).map((x) => `From ${niceDate(x.from)}: ${x.tiers.map((t) => `${t.name} ${fmt(t.points)}`).join(', ')}`).join('<br>')}</p>` : ''}
        <p class="small"><a href="${esc(p.source)}" target="_blank" rel="noopener">Source</a> <span class="muted">· checked ${niceDate(p.checked)}</span></p>
      </article>`;
    }).join('')}</div>`;
}

function renderSettings(main) {
  main.innerHTML = `<h2>Settings</h2>
    <form class="card form" id="settings-form">
      <label>GitHub username<input name="owner" value="${esc(settings.owner)}" required autocomplete="off" autocapitalize="off"></label>
      <label>Data repo name<input name="repo" value="${esc(settings.repo)}" required autocomplete="off" autocapitalize="off"></label>
      <label>Branch<input name="branch" value="${esc(settings.branch || 'main')}" required autocapitalize="off"></label>
      <label>Access token<input name="token" type="password" value="${esc(settings.token)}" required autocomplete="off" placeholder="github_pat_…"></label>
      ${settings.borrowed ? `<p class="small">This token was copied from your travel or expenses app on this device. It works here once you add <b>${esc(settings.repo)}</b> to that token's repository access on GitHub.</p>` : ''}
      <p class="muted small">Use a fine-grained token that can access ${esc(settings.repo || DEFAULT_REPO)} with Contents: Read and write. It is stored only in this browser.</p>
      <div class="row"><button class="primary" type="submit">Save and connect</button></div>
    </form>`;
  $('#settings-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    settings = { owner: f.get('owner').trim(), repo: f.get('repo').trim(), branch: f.get('branch').trim() || 'main', token: f.get('token').trim() };
    saveLS(LS.settings, settings);
    remote = null; saveLS(LS.cache, null);
    view.tab = 'overview'; history.replaceState(null, '', '#');
    render(); doSync();
  });
}

// ---------- edit ----------

function editForm(id) {
  const p = core.PROGRAMS[id];
  const r = state.programs[id] || core.emptyRecord();
  const dlg = $('#dialog');
  const batched = p.expiry.kind === 'fixed' || p.expiry.kind === 'yearEnd';
  const batchRow = (b = {}) => `<div class="batch two3"><input name="b-earned" type="month" value="${esc(b.earned || '')}" aria-label="Month earned"><input name="b-points" inputmode="numeric" value="${b.points ?? ''}" placeholder="${esc(p.unit)}" aria-label="${esc(p.unit)}"><button type="button" class="icon" data-action="del-batch" aria-label="Remove">✕</button></div>`;
  dlg.className = '';
  dlg.innerHTML = `<form class="form" method="dialog" id="edit-form">
    <h2>${esc(p.name)} <span class="muted small">${esc(p.airline)}</span></h2>
    <div class="two">
      <label>Balance (${esc(p.unit)})<input name="balance" inputmode="numeric" value="${r.balance ?? ''}" placeholder="0"></label>
      <label>Balance as of<input name="balanceAsOf" type="date" value="${esc(r.balanceAsOf || core.today())}"></label>
    </div>
    ${p.expiry.kind === 'inactivity' ? `<label>Last earned or spent ${esc(p.unit)}<input name="lastActivity" type="date" value="${esc(r.lastActivity || '')}"><span class="hint muted">${esc(p.expiryNote)}</span></label>` : ''}
    ${batched ? `<fieldset><legend>When your ${esc(p.unit)} were earned</legend><span class="hint muted">${esc(p.expiryNote)} Add one row per month (or year) with what is left from it.</span><div id="batches">${(r.batches.length ? r.batches : [{}]).map(batchRow).join('')}</div><button type="button" data-action="add-batch">+ Add row</button></fieldset>` : ''}
    <div class="two">
      <label>Status tier<select name="tier">${core.tierNames(id).map((t) => `<option ${t === (r.tier || p.baseTier) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
      <label>Status valid until<input name="tierExpires" type="date" value="${esc(r.tierExpires || '')}"></label>
    </div>
    <div class="two">
      <label>${esc(p.statusUnit)} this period<input name="points" inputmode="numeric" value="${r.points ?? ''}" placeholder="0"></label>
      <label>Flights this period<input name="flights" inputmode="numeric" value="${r.flights ?? ''}" placeholder="0"></label>
    </div>
    ${p.period.kind === 'anniversary' ? `<label>Qualification year starts in<select name="periodStartMonth"><option value="">Not set</option>${MONTHS.map((m, i) => `<option value="${i + 1}" ${r.periodStartMonth === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select><span class="hint muted">${esc(p.periodNote || '')}</span></label>` : ''}
    <label>Member number<input name="member" value="${esc(r.member || '')}" autocomplete="off"></label>
    <label>Note<textarea name="note" rows="2">${esc(r.note || '')}</textarea></label>
    <p class="error" id="edit-err"></p>
    <div class="row between">
      ${state.programs[id] ? '<button type="button" class="danger" data-action="remove">Stop tracking</button>' : '<span></span>'}
      <div class="row"><button type="button" data-action="close">Cancel</button><button class="primary" type="submit">Save</button></div>
    </div>
  </form>`;
  dlg.showModal();
  const form = $('#edit-form');
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action]');
    if (!b) return;
    if (b.dataset.action === 'close') dlg.close();
    if (b.dataset.action === 'add-batch') $('#batches').insertAdjacentHTML('beforeend', batchRow());
    if (b.dataset.action === 'del-batch') b.closest('.batch').remove();
    if (b.dataset.action === 'remove' && confirm(`Stop tracking ${p.name}? Its saved details are removed from miles.json (they stay in git history).`)) { act({ op: 'remove', program: id }); dlg.close(); }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const set = {};
    for (const k of ['balance', 'balanceAsOf', 'lastActivity', 'tier', 'tierExpires', 'points', 'flights', 'periodStartMonth', 'member', 'note']) {
      if (!f.has(k)) continue;
      const v = String(f.get(k)).trim();
      const old = r[k] ?? '';
      if (String(old) !== v) set[k] = v;
    }
    if ('tier' in set && set.tier === p.baseTier && !r.tier) delete set.tier;
    if ('balanceAsOf' in set && !('balance' in set) && r.balance != null) set.balance = r.balance; // re-log the balance on the new date
    if (batched) {
      const earned = f.getAll('b-earned'), pts = f.getAll('b-points');
      const batches = earned.map((m, i) => ({ earned: m, points: pts[i] })).filter((b) => b.earned || b.points);
      if (JSON.stringify(batches.map((b) => [b.earned, Number(b.points)])) !== JSON.stringify(r.batches.map((b) => [b.earned, b.points]))) set.batches = batches;
    }
    if (!state.programs[id] && !Object.keys(set).length) set.tier = p.baseTier;
    if (!Object.keys(set).length) { dlg.close(); return; }
    try { act({ op: 'update', program: id, set }); dlg.close(); } catch (err) { $('#edit-err').textContent = err.message; }
  });
}

// ---------- events ----------

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action], [data-tab]');
  if (!b || b.closest('#dialog')) return;
  if (b.dataset.tab) { view.tab = b.dataset.tab; history.replaceState(null, '', b.dataset.tab === 'overview' ? '#' : `#${b.dataset.tab}`); render(); return; }
  const id = b.dataset.id;
  if (b.dataset.action === 'edit') editForm(id);
  if (b.dataset.action === 'activity') {
    act({ op: 'update', program: id, set: { lastActivity: core.today() } });
    toast(`${core.PROGRAMS[id].name}: activity recorded today. Expiry moved to ${niceDate(core.addMonths(core.today(), core.PROGRAMS[id].expiry.months))}.`);
  }
});

function toast(msg, isErr = false) {
  const el = document.createElement('div');
  el.className = `toast ${isErr ? 'err' : ''}`;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), isErr ? 6000 : 3500);
}

rebuild();
render();
doSync();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
