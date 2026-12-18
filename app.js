import * as core from './miles-core.js';
import { GitHubStore } from './github.js';
import * as awardsCore from './awards-core.js';

// Jeeves Miles: airline miles, expiry and elite status. Saves miles.json in a private data repo
// through the GitHub API, with the same queued-change sync as the expenses and travel apps.

const DEFAULT_REPO = 'miles-data';
const LS = { settings: 'miles.settings', cache: 'miles.cache', pending: 'miles.pending', travel: 'miles.travelCache', redeem: 'miles.redeem' };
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
let view = { tab: ['#rules', '#settings', '#redeem', '#redemptions'].includes(location.hash) ? location.hash.slice(1) : 'overview' };
let sync = { busy: false, error: null, last: 0, timer: null };

const configured = () => settings.owner && settings.repo && settings.token;
const store = () => new GitHubStore({ ...settings, pattern: /^(miles|awards|networks)\.json$/ });
const travelRepo = () => settings.travelRepo || 'travel-data';
// The travel app's own branch (its data lives on main), not this app's branch.
const travelBranch = () => settings.travelBranch || loadLS('trv.settings', {})?.branch || 'main';
let travel = loadLS(LS.travel, null); // { sha, items, trips, error }
let airports = null;
let redeemPrefs = Object.assign({ cabins: ['Y', 'J'], trip: 'oneway', sort: 'closest', limit: 15 }, loadLS(LS.redeem, {}));
const awards = () => { try { return remote?.files['awards.json'] ? JSON.parse(remote.files['awards.json']) : null; } catch { return null; } };

// Saved places come read-only from the travel app's data repo, with the same token.
async function loadTravel() {
  if (!configured()) return;
  try {
    const gh = new GitHubStore({ ...settings, repo: travelRepo(), branch: travelBranch(), pattern: /^(items|trips|fx)\.json$/ });
    const t = await gh.load();
    if (travel && travel.sha === t.sha && !travel.error && travel.fx) return;
    travel = { sha: t.sha, items: JSON.parse(t.files['items.json'] || '{"items":[]}').items || [], trips: JSON.parse(t.files['trips.json'] || '{"trips":[]}').trips || [], fx: JSON.parse(t.files['fx.json'] || 'null') };
  } catch (e) {
    travel = { ...(travel || { items: [], trips: [] }), error: e.status === 404 ? `Can't open ${travelRepo()} (404). Add it to this token's repositories, or fix the name in Settings.` : e.message };
  }
  try { saveLS(LS.travel, travel); } catch { /* storage full: keep in memory */ }
  if (view.tab === 'redeem' || view.tab === 'redemptions') render();
}

// Route networks (miles-data/networks.json): which airlines fly which routes. With them, redemption
// options follow real routings; without, each chart estimates the route itself.
let netCache = { src: null, net: null };
function networks(ap) {
  const src = remote?.files['networks.json'];
  if (!src || !ap) return null;
  if (netCache.src !== src) { try { netCache = { src, net: awardsCore.loadNetworks(src, ap) }; } catch { netCache = { src, net: null }; } }
  return netCache.net;
}
// Redemption ideas take a moment to work out, so keep the last result until something changes.
let recCache = { key: null, recs: null };

async function loadAirports() {
  if (airports) return airports;
  const r = await fetch('airports.json');
  airports = awardsCore.loadAirports(await r.json());
  return airports;
}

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
  if (view.tab === 'redeem' && configured()) return renderRedeem(main);
  if (view.tab === 'redemptions' && configured()) return renderRedemptions(main);
  if (view.tab === 'settings') return renderSettings(main);
  if (!configured()) {
    main.innerHTML = `<section class="card empty"><h2>Connect your miles data</h2><p>Open <b>Settings</b> and enter your GitHub username, the private <b>${esc(DEFAULT_REPO)}</b> repo, and an access token that can read and write it.</p><button class="primary" data-tab="settings">Open settings</button></section>`;
    return;
  }
  renderOverview(main);
}

function renderOverview(main) {
  const on = core.today();
  // Most points first (user's request); ties keep the usual order.
  const tracked = core.PROGRAM_IDS.filter((id) => state.programs[id]).sort((a, b) => (state.programs[b].balance || 0) - (state.programs[a].balance || 0));
  const untracked = core.PROGRAM_IDS.filter((id) => !state.programs[id]);
  const al = core.alerts(state, on);
  const t = core.totals(state);
  const expiries = tracked.map((id) => ({ id, x: core.milesExpiry(id, state.programs[id], on) })).filter((e) => e.x.date).sort((a, b) => a.x.date.localeCompare(b.x.date));
  const nextExp = expiries[0];
  const statuses = tracked.map((id) => state.programs[id].tier).filter((x, i) => x && x !== core.PROGRAMS[tracked[i]].baseTier).length;

  main.innerHTML = `
    <div class="tiles">
      <div class="tile"><div class="label">Avios pool (Aer Lingus + Finnair + Iberia)</div><div class="hero">${fmt(t.buckets.pool)}</div><div class="sub">${t.revConverted ? `+ ${fmt(t.revConverted)} RevPoints converted · ` : ''}BA ${fmt(t.buckets.bac)} · Qatar ${fmt(t.buckets.qrpc)} (kept separate)</div></div>
      <div class="tile"><div class="label">Revolut RevPoints</div><div class="hero">${state.revpoints ? fmt(state.revpoints.balance) : '–'}</div><div class="sub">${state.revpoints ? `as of ${niceDate(state.revpoints.asOf)} · 1 RevPoint = ${state.revpoints.rate} Avios or EuroBonus point · can go to BA, Qatar, the Avios pool or EuroBonus` : 'Not set'} <button class="link" data-action="revpoints">Update</button></div></div>
      <div class="tile"><div class="label">Next miles expiry</div><div class="hero ${nextExp ? `lv-${levelOf(nextExp.x.days)}` : ''}">${nextExp ? niceDate(nextExp.x.date) : '–'}</div><div class="sub">${nextExp ? `${esc(core.PROGRAMS[nextExp.id].name)} · ${fmt(nextExp.x.points)} ${esc(core.PROGRAMS[nextExp.id].unit)} · ${inDays(nextExp.x.days)}` : 'Nothing due'}</div></div>
      <div class="tile"><div class="label">Programmes</div><div class="hero">${tracked.length}</div><div class="sub">${statuses} with elite status</div></div>
    </div>
    <section class="card">
      <h3>Needs attention</h3>
      ${al.length ? `<ul class="alerts">${al.map((a) => `<li class="lv-${a.level}"><button class="link plain" data-action="edit" data-id="${a.program}"><b>${esc(core.PROGRAMS[a.program].name)}</b></button> ${esc(a.text)}${a.days < 9000 ? ` <span class="muted small">${inDays(a.days)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Nothing due in the next 6 months.</p>'}
    </section>
    <div class="miles-grid">${tracked.map((id) => programCard(id, on)).join('')}</div>
    ${untracked.length ? `<section class="card"><h3>${tracked.length ? 'Add another programme' : 'Add your programmes'}</h3><div class="chips">${untracked.map((id) => `<button class="chip plain" data-action="edit" data-id="${id}">+ ${esc(core.PROGRAMS[id].name)} <span class="muted small">${esc(core.PROGRAMS[id].airline)}</span></button>`).join('')}</div></section>` : ''}`;
}

function bar(n, label, p) {
  if (!n) return '';
  const one = (pct, text) => `<div class="tierbar"><div class="row between small"><span>${esc(text)}</span><span class="muted">${n.met ? 'Done' : `${Math.round(pct * 100)}%`}</span></div><div class="progress"><div style="width:${Math.round(pct * 100)}%"></div></div></div>`;
  const t = n.target || {};
  // Tiers that need (or accept) a number of flights get a second bar for the flights.
  if (t.flights && t.points && p) return one(n.pct, `${label}: ${p.statusUnit}`) + one(n.flightsPct, `${t.mode === 'or' ? 'or' : 'and'} ${t.flights} ${p.flightsUnit}`);
  if (t.flights && p) return one(n.flightsPct, `${label}: ${t.flights} ${p.flightsUnit}`);
  return one(n.pct, label);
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
    <div class="row between"><div><div class="pname">${esc(p.name)}</div><div class="muted small">${esc(p.airline)}${allianceLogo(p.alliance)}${r.member ? ` · #${esc(r.member)}` : ''}</div></div>
      <span class="tierbadge tier-${esc(tier.toLowerCase().replace(/[^a-z]+/g, '-'))}">${esc(tier)}</span></div>
    <div class="hero">${fmt(r.balance)} <span class="unit">${esc(p.unit)}</span></div>
    ${core.convertible(state, id).map((c) => `<div class="small muted">+ ${fmt(c.points)} from ${esc(core.PROGRAMS[c.from].name)} (${fmt(state.programs[c.from].balance)} points, ${1 / c.rate}:1)</div>`).join('')}
    ${p.transfers ? p.transfers.map((t) => `<div class="small muted">= ${fmt(Math.floor((r.balance || 0) * t.rate))} ${esc(core.PROGRAMS[t.to].unit)} if moved to ${esc(core.PROGRAMS[t.to].name)}</div>`).join('') : ''}
    ${state.revpoints && core.REVPOINTS_TARGETS.includes(id) ? `<div class="small muted">+ ${fmt(Math.floor(state.revpoints.balance * (state.revpoints.rate || 1)))} RevPoints converted</div>` : ''}
    ${spendLine(id, r)}
    <div class="sub">${r.balanceAsOf ? `as of ${niceDate(r.balanceAsOf)}` : 'Balance not set'}${tierEnd ? ` · ${esc(tier)} ${tierEnd}` : ''}</div>
    <p class="small">${exp}</p>
    <div class="status-box">
      <div class="row between small"><span>${p.flightsOnly ? `<b>${st.flights || 0}</b> ${esc(p.flightsUnit)}` : `<b>${fmt(P)}</b> ${esc(p.statusUnit)}`}${st.carried ? ` <span class="muted">(incl. ${fmt(st.carried)} carried)</span>` : ''}${st.flights && !p.flightsOnly ? ` · <b>${st.flights}</b> ${esc(p.flightsUnit)}` : ''}</span><span class="muted">${st.period.rolling ? 'last 12 months' : `${st.daysLeft} days left`}</span></div>
      <div class="muted small">${st.period.rolling ? `To ${niceDate(st.period.end)}` : period}${st.period.needsMonth ? ' · set your start month' : ''}${st.stale ? ' · points are from last period, update them' : ''}</div>
      ${st.keep && tier !== p.baseTier && !st.keep.met ? bar(st.keep, `Keep ${tier}`, p) : ''}
      ${st.next ? bar(st.next, st.next.tier, p) : ''}
      ${keepLine}${nextLine}
      ${st.carryOut && st.carryOut.points > 0 ? `<p class="small muted">${fmt(st.carryOut.points)} ${esc(p.statusUnit)} would carry into ${Number(st.period.end.slice(0, 4)) + 1} (above ${esc(st.carryOut.tier)}, max ${fmt(st.carryOut.cap)}).</p>` : ''}
      ${matchBlock(id)}
    </div>
    ${r.note ? `<p class="small muted">${esc(r.note)}</p>` : ''}
    ${p.card ? cardToggle(id, r) : ''}
    <div class="row wrap end">
      ${p.expiry.kind === 'inactivity' ? `<button data-action="activity" data-id="${id}" title="Record that you earned or spent ${esc(p.unit)} today">Activity today</button>` : ''}
      <button class="primary" data-action="edit" data-id="${id}">Update</button>
    </div>
  </article>`;
}

// Status match bar: Scandic Friends points still needed for the level that gives the next EuroBonus tier.
function matchBlock(id) {
  const m = core.matchProgress(state, id);
  if (!m) return '';
  const name = core.PROGRAMS[m.to].name;
  if (m.done) return `<p class="small lv-ok">Matches ${esc(name)} ${esc(m.tier)}, the highest this match gives.</p>`;
  return `${bar(m, `${name} ${m.tier} by status match`)}<p class="small">${m.met ? `${esc(m.level)} reached: link your accounts to get ${esc(name)} ${esc(m.tier)}.` : `${fmt(m.left)} more ${esc(core.PROGRAMS[id].unit)} for ${esc(m.level)}, which matches to ${esc(name)} ${esc(m.tier)}.`}</p>`;
}

// Total that can be spent on this programme's awards: its balance, plus the rest of the Avios pool,
// points other programmes convert into it (Scandic) and RevPoints. Shown only when it adds something.
function spendLine(id, r) {
  const s = awardsCore.spendable(state, id);
  if (!s.points || s.points === (r.balance || 0)) return '';
  const bits = [];
  if (s.pooled) bits.push('Avios pool');
  if (s.conv) bits.push(core.convertible(state, id).map((c) => core.PROGRAMS[c.from].name).join(', '));
  if (s.rev) bits.push('RevPoints');
  return `<div class="small muted">Total spending power: <b>${fmt(s.points)}</b> ${esc(core.PROGRAMS[id].unit)} (with ${esc(bits.join(' + '))})</div>`;
}

// Alliance logos, loaded from Wikipedia's copies (the name shows instead if they can't load, e.g. offline).
const ALLIANCE_LOGOS = {
  oneworld: 'https://en.wikipedia.org/wiki/Special:FilePath/Oneworld_Logo.svg?width=80',
  skyteam: 'https://en.wikipedia.org/wiki/Special:FilePath/SkyTeam_logo.svg?width=160',
  'star alliance': 'https://en.wikipedia.org/wiki/Special:FilePath/Star_Alliance_Logo.svg?width=80',
};
function allianceLogo(name) {
  if (!name) return '';
  const url = ALLIANCE_LOGOS[name.toLowerCase()];
  return url ? ` · <img class="alliance" src="${esc(url)}" alt="${esc(name)}" title="${esc(name)}" loading="lazy">` : ` · ${esc(name)}`;
}

// Co-brand card switch (Enrich: AmBank Enrich Visa cuts the Elite Points needed by 30%).
function cardToggle(id, r) {
  const c = core.PROGRAMS[id].card;
  const on = !!(r && r.card);
  return `<div class="row between small cardtoggle"><span>${esc(c.name)} <span class="muted">${on ? '30% fewer points needed' : `would cut ${esc(core.PROGRAMS[id].statusUnit)} needed by ${Math.round((1 - c.factor) * 100)}%`}</span></span><div class="seg"><button data-action="card" data-id="${id}" data-on="0" class="${on ? '' : 'active'}">No card</button><button data-action="card" data-id="${id}" data-on="1" class="${on ? 'active' : ''}">Have card</button></div></div>`;
}

function renderRules(main) {
  main.innerHTML = `<h2>Programme rules</h2>
    <p class="muted small">Checked against each programme's own pages in December 2026. Airlines change these often; follow the source link to confirm before relying on a date.</p>
    <div class="miles-grid">${core.PROGRAM_IDS.map((id) => {
      const p = core.PROGRAMS[id];
      const r = state.programs[id];
      const tiers = core.tiersFor(id, r);
      const period = core.periodFor(id, r);
      return `<article class="card program">
        <div class="pname">${esc(p.name)}</div><div class="muted small">${esc(p.airline)}${allianceLogo(p.alliance)}</div>
        <p class="small"><b>${esc(p.unit)}:</b> ${esc(p.expiryNote)}</p>
        <p class="small"><b>Status:</b> ${esc(p.periodNote || ({ calendar: 'Calendar year.', fiscal: `Year from 1 ${MONTHS[(p.period.startMonth || 1) - 1]}.`, anniversary: '12 months from your own start month.' }[p.period.kind] || ''))} This period: ${niceDate(period.start)} – ${niceDate(period.end)}.</p>
        <table class="small"><tr><th>Tier</th><th class="num">${esc(p.statusUnit)}</th><th>Also</th></tr>
          ${tiers.map((t) => `<tr><td>${esc(t.name)}</td><td class="num">${fmt(t.points)}</td><td class="muted">${t.flights ? `${t.mode === 'or' ? 'or' : '+'} ${t.flights} ${esc(p.flightsUnit)}` : ''}${t.alt ? ` (or ${fmt(t.alt)} alone)` : ''}</td></tr>`).join('')}
        </table>
        ${p.rules.length > 1 ? `<p class="small muted">${p.rules.map((x) => `Qualifying from ${niceDate(x.from)}: ${x.tiers.map((t) => `${t.name} ${fmt(t.points)}`).join(', ')}`).join('<br>')}</p>` : ''}
        ${p.card ? `<p class="small">${esc(p.card.note)}${r && r.card ? ' <b>On:</b> the table above includes it.' : ''} <a href="${esc(p.card.source)}" target="_blank" rel="noopener">Card</a></p>${cardToggle(id, r)}` : ''}
        <p class="small"><a href="${esc(p.source)}" target="_blank" rel="noopener">Source</a> <span class="muted">· checked ${niceDate(p.checked)}</span></p>
      </article>`;
    }).join('')}</div>
    ${awards()?.exceptions ? `<h2>Routing exceptions</h2><p class="muted small">Connections that cost nothing, journeys priced as one award, and routes a programme can't book. The redemption ideas use these. Re-checked every six months, last ${niceDate(awards().exceptions.checked)}.</p>
      <section class="card"><ul class="alerts">${awards().exceptions.rules.map((r) => `<li><b>${esc(core.PROGRAMS[r.program]?.name || r.program)}</b> ${esc(r.rule)} <a class="small" href="${esc(r.source)}" target="_blank" rel="noopener">Source</a></li>`).join('')}</ul></section>` : ''}`;
}

function renderSettings(main) {
  main.innerHTML = `<h2>Settings</h2>
    <form class="card form" id="settings-form">
      <label>GitHub username<input name="owner" value="${esc(settings.owner)}" required autocomplete="off" autocapitalize="off"></label>
      <label>Data repo name<input name="repo" value="${esc(settings.repo)}" required autocomplete="off" autocapitalize="off"></label>
      <label>Branch<input name="branch" value="${esc(settings.branch || 'main')}" required autocapitalize="off"></label>
      <label>Travel data repo (for redemption ideas)<input name="travelRepo" value="${esc(travelRepo())}" autocomplete="off" autocapitalize="off"></label>
      <label>Travel data branch<input name="travelBranch" value="${esc(travelBranch())}" autocomplete="off" autocapitalize="off"></label>
      <label>Access token<input name="token" type="password" value="${esc(settings.token)}" required autocomplete="off" placeholder="github_pat_…"></label>
      ${settings.borrowed ? `<p class="small">This token was copied from your travel or expenses app on this device. It works here once you add <b>${esc(settings.repo)}</b> to that token's repository access on GitHub.</p>` : ''}
      <p class="muted small">Use a fine-grained token that can access ${esc(settings.repo || DEFAULT_REPO)} with Contents: Read and write. It is stored only in this browser.</p>
      <div class="row"><button class="primary" type="submit">Save and connect</button></div>
    </form>`;
  $('#settings-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    settings = { owner: f.get('owner').trim(), repo: f.get('repo').trim(), branch: f.get('branch').trim() || 'main', token: f.get('token').trim(), travelRepo: f.get('travelRepo').trim() || 'travel-data', travelBranch: f.get('travelBranch').trim() || 'main' };
    travel = null;
    saveLS(LS.settings, settings);
    remote = null; saveLS(LS.cache, null);
    view.tab = 'overview'; history.replaceState(null, '', '#');
    render(); doSync(); loadTravel();
  });
}

// ---------- redeem ----------

const fmtPts = (id, n) => `${fmt(n)} ${core.PROGRAMS[id].unit === 'points' ? `${core.PROGRAMS[id].name} points` : core.PROGRAMS[id].unit}`;
let checkDest = null;

function optionLine(q, ret) {
  const p = core.PROGRAMS[q.program];
  const cost = ret ? q.returnCost : q.cost;
  const buf = ret ? q.returnBuffer : q.buffer;
  const need = cost + buf;
  const ok = ret ? q.enoughReturn : q.enough;
  const exp = (q.bucket === 'pool' ? awardsCore.POOL : [q.program]).map((id) => core.milesExpiry(id, state.programs[id])).filter((x) => x.date).sort((a, b) => a.days - b.days)[0] || {};
  const expiring = exp.date && exp.days <= 180 ? ` <span class="lv-amber small">uses miles expiring ${niceDate(exp.date)}</span>` : '';
  const pooled = q.bucket === 'pool' ? ` <span class="muted small">(Avios pool, book with ${esc(q.bookWith || p.name)}${q.pooled ? '; move Avios there first' : ''})</span>` : '';
  const special = q.note && /adds no|^fly |, then /.test(q.note);
  const via = q.legs ? routeLine(q) : special ? ` <span class="muted small">${esc(q.note)}</span>` : q.via ? ` <span class="muted small">via ${esc(q.via)}</span>` : '';
  const revNeed = Math.max(0, Math.min(q.revAvail || 0, need - (q.bucketOwn || 0)));
  const conv = q.convUsed ? ` <span class="small">uses ${fmt(q.convUsed * 2)} Scandic points (move to EuroBonus first)</span>` : '';
  const rev = ok && revNeed ? ` <span class="small">uses ${fmt(Math.ceil(revNeed / (state.revpoints?.rate || 1)))} RevPoints</span>` : '';
  const price = buf ? splitText(q.have, cost, buf, q.split ? null : q.program) : q.split ? `${fmt(cost)} points` : fmtPts(q.program, cost);
  const who = q.split ? 'two programmes' : q.bucket === 'pool' ? '' : q.bookWith ? `${p.name} → ${q.bookWith}` : p.name;
  const short = ret ? Math.max(0, need - q.have) : q.short ?? need - q.have;
  return `<li class="${ok ? '' : 'short'}"><b>${esc(awardsCore.CABIN_NAME[q.cabin])}</b>: ${price}${dynLink(q)} <span class="muted small">${esc(who)}${q.confidence === 'estimate' ? ', estimate' : ''}</span>${via}${q.split ? '' : pooled}${conv}${rev}${expiring}${ok ? '' : ` <span class="small lv-red">short ${fmt(short)}</span>`}</li>`;
}

// The routing: "OSL–LHR BA · LHR–IAD BA/UA", and for a booking in two awards, what each one costs.
function routeLine(q) {
  const legs = q.legs.map((l) => `${l.from}–${l.to} ${l.carriers.join('/')}`).join(' · ');
  const parts = q.parts.length > 1 ? `<br><span class="small">${q.parts.map((x) => `${esc(core.PROGRAMS[x.program].name)} ${fmt(x.cost)}${x.buffer ? `<span class="buf">+${fmt(x.buffer)}</span>` : ''} for ${esc(x.route)}`).join(' + ')}</span>` : '';
  const note = [q.simple ? q.note.split(';')[0] : null, q.swap, q.parts.length === 1 ? q.parts[0].note : null].filter(Boolean).join('; ');
  return `<br><span class="muted small route">${esc(legs)}${note ? `, ${esc(note)}` : ''}</span>${parts}`;
}

const unitOf = (id) => (!id ? 'points' : core.PROGRAMS[id].unit === 'points' ? `${core.PROGRAMS[id].name} points` : core.PROGRAMS[id].unit);
// Balance split across the price and the buffer, each coloured by how full it is:
// "75 / 75 base · 25 / 50 buffer" (green = covered, amber = part, red = none).
const fillClass = (got, of) => (got >= of ? 'fill-full' : got > 0 ? 'fill-part' : 'fill-none');
function splitText(have, base, buffer, program) {
  const inBase = Math.min(have, base);
  const inBuf = Math.min(Math.max(0, have - base), buffer || 0);
  const b = `<span class="${fillClass(inBase, base)}">${fmt(inBase)} / ${fmt(base)}${buffer ? ' base' : ''}</span>`;
  const f = buffer ? ` · <span class="${fillClass(inBuf, buffer)}">${fmt(inBuf)} / ${fmt(buffer)} buffer</span>` : '';
  return `${b}${f} ${esc(unitOf(program))}`;
}
// "Variable pricing" link to the airline's own award booking page.
const dynLink = (q) => (q.dynamic ? ` <a class="small dyn" href="${esc(q.dynamic.url || '#')}" target="_blank" rel="noopener" title="${esc(q.dynamic.note || 'Price changes by date; the buffer allows for that')}">${esc(q.dynamic.label || 'variable pricing')} ↗</a>` : '');

// Progress toward the closest option: own points, then RevPoints in a lighter shade. With variable
// pricing the bar runs to price + buffer, and the buffer part of the track is amber.
function redeemBar(r, ret) {
  const q = r.closest;
  const g = awardsCore.progressOf(q, ret ? 2 : 1);
  const rate = state.revpoints?.rate || 1;
  const pct = Math.min(100, Math.round(g.pct * 100));
  const ok = g.pct >= 1;
  const revTxt = g.revUsed ? ` incl. ${fmt(Math.ceil(g.revUsed / rate))} RevPoints` : '';
  const frac = splitText(q.have, g.cost, g.buffer, q.split ? null : q.program);
  const where = q.split ? q.parts.map((x) => core.PROGRAMS[x.program].name).join(' + ') : q.bucket === 'pool' ? 'Avios pool' : core.PROGRAMS[q.program].name;
  const label = `${ok ? 'Covered: ' : `${pct}%: `}${esc(awardsCore.CABIN_NAME[q.cabin])} with ${esc(where)}, ${frac}${revTxt}${dynLink(q)}`;
  const w = (x) => `${Math.max(0, Math.round(x * 1000) / 10)}%`;
  // Fill up to the chart price in blue (own, then RevPoints); anything past it fills the buffer in amber.
  const fill = Math.min(1, g.pct);
  const ownW = Math.min(g.own, g.base), revW = Math.min(g.rev, Math.max(0, g.base - ownW)), bufW = Math.max(0, fill - g.base);
  return `<div class="tierbar"><div class="small ${ok ? 'lv-ok' : 'muted'}">${label}</div><div class="progress split">${g.buffer ? `<span class="bufzone" style="left:${w(g.base)};width:${w(1 - g.base)}"></span>` : ''}<div style="width:${w(ownW)}"></div><div class="rev" style="width:${w(revW)}"></div>${bufW ? `<div class="buffill" style="width:${w(bufW)}"></div>` : ''}</div></div>`;
}

function renderRedeem(main) {
  const aw = awards();
  if (!airports) { main.innerHTML = '<p class="muted">Loading airports…</p>'; loadAirports().then(render); return; }
  const ap = airports;
  const loc = state.location && ap.byIata.get(state.location.iata);
  const ret = redeemPrefs.trip === 'return';
  const age = aw ? awardsCore.tablesAge(aw, core.today()) : null;
  let body = '';
  if (!aw) body = `<section class="card"><p>No award tables yet: <b>awards.json</b> is missing from ${esc(settings.repo)}.</p></section>`;
  else if (!loc) body = '<section class="card empty"><p>Tell me where you are to see what your miles can get you.</p></section>';
  else if (!travel || (!travel.items.length && !travel.error)) body = '<p class="muted">Loading your saved places…</p>';
  else {
    const net = networks(ap);
    const key = JSON.stringify([remote?.sha, state.programs, state.revpoints, loc.iata, travel.sha, { ...redeemPrefs, limit: 0 }, !!net]);
    if (recCache.key !== key) recCache = { key, recs: awardsCore.recommend({ awards: aw, milesState: state, ap, items: travel.items, trips: travel.trips, origin: loc, limit: 9999, cabins: redeemPrefs.cabins, expiring: core.expiringDays(state), sort: redeemPrefs.sort, trip: redeemPrefs.trip, net }) };
    const all = recCache.recs;
    const lim = redeemPrefs.limit || 15;
    const recs = all.slice(0, lim);
    body = recs.length ? `<div class="miles-grid">${recs.map((r) => {
      const show = r.picks.filter((q) => !ret || q.enoughReturn);
      const near = !show.length ? (ret ? r.quotes.slice().sort((a, b) => (a.returnNeed - a.have) - (b.returnNeed - b.have))[0] : r.nearest) : null;
      const typeList = Object.entries(r.types).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, n]) => `${n} ${t}`).join(', ');
      return `<article class="card program redeem ${show.length ? '' : 'dim'}">
        <div class="row between"><div><div class="pname">${esc(awardsCore.placeName(r.airport))} <span class="muted">${esc(r.airport.iata)}</span></div><div class="muted small">${esc(r.airport.name)} · ${fmt(r.distance)} mi from ${esc(loc.iata)}</div></div><span class="tierbadge" title="${r.done ? `${r.done} done` : 'none marked done yet'}${r.returning ? `, ${r.returning} need to return` : ''}">${redeemPrefs.sort === 'todo' ? `${r.todo} to do` : `${r.count} saved`}</span></div>
        ${r.progress ? redeemBar(r, ret) : ''}
        <p class="small muted">${r.done || r.returning ? `<span>${[`${r.todo} of ${r.count} to do`, r.returning ? `${r.returning} to return to` : ''].filter(Boolean).join(' · ')}</span><br>` : ''}${esc(r.sample.slice(0, 4).join(' · '))}${r.count > 4 ? ' …' : ''}${typeList ? `<br>${esc(typeList)}` : ''}${r.trips.length ? `<br>Trips: ${esc(r.trips.join(', '))}` : ''}</p>
        ${show.length ? `<ul class="opts">${show.map((q) => optionLine(q, ret)).join('')}</ul>` : `<p class="small">Not enough yet.${near ? ` Closest: ${esc(awardsCore.CABIN_NAME[near.cabin])} with ${esc(near.split ? near.parts.map((x) => core.PROGRAMS[x.program].name).join(' + ') : core.PROGRAMS[near.program].name)}, ${near.split ? `${fmt(ret ? near.returnCost : near.cost)} points` : fmtPts(near.program, ret ? near.returnCost : near.cost)}${near.buffer ? ` + ${fmt(ret ? near.returnBuffer : near.buffer)} buffer` : ''} (short ${fmt((ret ? near.returnNeed : near.need) - near.have)}).` : ''}</p>`}
        <details><summary class="small">All prices</summary><ul class="opts all">${r.quotes.map((q) => optionLine(q, ret)).join('')}</ul></details>
      </article>`;
    }).join('')}</div>${all.length > recs.length ? `<div class="row center"><button data-action="more">Show more (${fmt(recs.length)} of ${fmt(all.length)})</button></div>` : ''}` : '<section class="card"><p class="muted">No saved places with coordinates away from here yet.</p></section>';
  }
  let check = '';
  if (aw && loc && checkDest) {
    const qs = awardsCore.quotesBetween(aw, state, loc, checkDest, ap, networks(ap)).filter((q) => redeemPrefs.cabins.includes(q.cabin));
    check = `<section class="card"><h3>${esc(loc.iata)} → ${esc(awardsCore.placeName(checkDest))} (${esc(checkDest.iata)}) <span class="muted small">${fmt(awardsCore.miles(loc, checkDest))} mi</span></h3>${qs.length ? `<ul class="opts">${qs.map((q) => optionLine(q, ret)).join('')}</ul>` : '<p class="muted">None of the tables cover this route.</p>'}</section>`;
  }
  main.innerHTML = `
    <section class="card">
      <div class="row between"><h3>Where are you?</h3>${loc ? `<span class="muted small">since ${niceDate(state.location.since)}</span>` : ''}</div>
      <p>${loc ? `<b>${esc(state.location.label)}</b> <span class="muted">(${esc(loc.iata)}, ${esc(loc.name)})</span>` : '<span class="muted">Not set</span>'}</p>
      <form class="row wrap" id="loc-form">
        <input name="q" list="ap-list" placeholder="City or airport, e.g. KL, Auckland, LHR" autocomplete="off" style="flex:1;min-width:200px">
        <datalist id="ap-list"></datalist>
        <button class="primary" type="submit">Set</button>
        <button type="button" data-action="geo">Use my location</button>
      </form>
    </section>
    <div class="row wrap">
      <div class="seg">${awardsCore.CABINS.map((c) => `<button data-action="cabin" data-cabin="${c}" class="${redeemPrefs.cabins.includes(c) ? 'active' : ''}">${esc(awardsCore.CABIN_NAME[c])}</button>`).join('')}</div>
      <div class="seg"><button data-action="trip" data-trip="oneway" class="${ret ? '' : 'active'}">One way</button><button data-action="trip" data-trip="return" class="${ret ? 'active' : ''}">Return</button></div>
      <div class="seg" title="How the ideas are ordered">${[['closest', 'Closest to redeem'], ['places', 'Most saved places'], ['todo', 'Most to do']].map(([k, l]) => `<button data-action="sort" data-sort="${k}" class="${(redeemPrefs.sort || 'closest') === k ? 'active' : ''}" ${k === 'todo' ? 'title="Places not seen yet, plus ones marked need to return in the travel app"' : ''}>${l}</button>`).join('')}</div>
      <div class="seg" title="How many places to show">${[15, 30, 60, 9999].map((n) => `<button data-action="limit" data-n="${n}" class="${(redeemPrefs.limit || 15) === n ? 'active' : ''}">${n === 9999 ? 'All' : n}</button>`).join('')}</div>
    </div>
    ${travel?.error ? `<section class="card banner"><p>${esc(travel.error)}</p></section>` : ''}
    ${loc ? `<form class="row wrap" id="check-form"><input name="q" list="ap-list2" placeholder="Check any destination…" autocomplete="off" style="flex:1;min-width:200px"><datalist id="ap-list2"></datalist><button type="submit">Check</button>${checkDest ? '<button type="button" data-action="clear-check">Clear</button>' : ''}</form>` : ''}
    ${check}
    ${loc && travel && !travel.error ? `<h3>Ideas from your saved places</h3>` : ''}
    ${body}
    <p class="small muted">Saver / off-peak one-way prices, before taxes and surcharges. Programmes marked variable pricing show the usual floor price <span class="buf">+ a buffer</span> for dearer dates, and only count as covered when you have both. Seats on these prices are limited, so check availability before moving points. ${networks(ap) ? `Routings come from real schedules (${Object.keys(networks(ap).carriers).length} airlines, updated ${niceDate(networks(ap).built)}): each flight is priced with the programmes that can book the airline flying it, and two programmes are combined only when one alone can't cover it. ` : 'No route networks (networks.json) yet, so routings are estimated. '}${aw ? `Award tables checked ${niceDate(aw.checked)}${age > 35 ? ` <span class="lv-amber">(${age} days ago, the monthly refresh may have failed)</span>` : ''}.` : ''} Sources are in miles-data/awards.json.</p>`;
  const fillList = (input, list) => input.addEventListener('input', () => {
    list.innerHTML = awardsCore.searchAirports(ap, input.value, 8).map((a) => `<option value="${esc(a.iata)}">${esc(a.city || '')} · ${esc(a.name)}</option>`).join('');
  });
  const lf = $('#loc-form');
  fillList(lf.q, $('#ap-list'));
  lf.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = lf.q.value.trim();
    const a = awardsCore.searchAirports(ap, q, 1)[0];
    if (!a) { toast(`No airport found for "${q}"`, true); return; }
    act({ op: 'setLocation', iata: a.iata, label: /^[A-Za-z]{2,3}$/.test(q) ? awardsCore.placeName(a) : q });
  });
  const cf = $('#check-form');
  if (cf) {
    fillList(cf.q, $('#ap-list2'));
    cf.addEventListener('submit', (e) => {
      e.preventDefault();
      const a = awardsCore.searchAirports(ap, cf.q.value, 1)[0];
      if (!a) { toast('No airport found', true); return; }
      checkDest = a; render();
    });
  }
}

// ---------- redemptions log ----------

const fxTable = () => travel?.fx || null;

function renderRedemptions(main) {
  const stats = core.valueStats(state);
  const list = state.redemptions || [];
  main.innerHTML = `
    <div class="row between"><h2>Redemptions</h2><button class="primary" data-action="log-redemption">+ Log a redemption</button></div>
    <p class="muted small">Value per point = (cash price − taxes and surcharges you paid) ÷ points used. Avios in pence, United and Alaska in US cents, Enrich in MYR sen. RevPoints count as the Avios they became.</p>
    ${stats.length ? `<div class="tiles">${stats.map((g) => `<div class="tile"><div class="label">${esc(g.label)}</div><div class="hero">${core.fmtValue(g.perPoint, g.unit)}</div><div class="sub">average per point · ${g.count} redemption${g.count === 1 ? '' : 's'} · ${fmt(g.points)} points for ${esc(g.currency)} ${fmt(Math.round(g.saved))} saved</div></div>`).join('')}</div>` : ''}
    <section class="card scroll">
      ${list.length ? `<table class="small redemptions"><tr><th>Date</th><th>Programme</th><th class="num">Value</th><th class="num">Points</th><th class="num">Cash price</th><th class="num">Taxes + surcharges</th><th>Trip</th><th></th></tr>
        ${list.map((x) => { const v = core.redemptionValue(x); return `<tr>
          <td>${niceDate(x.date)}</td>
          <td>${esc(core.PROGRAMS[x.program]?.name || x.program)}</td>
          <td class="num"><b>${core.fmtValue(v.perPoint, v.unit)}</b></td>
          <td class="num">${fmt(x.points)}${x.revpoints ? `<br><span class="muted">+ ${fmt(x.revpoints)} RevPoints</span>` : ''}</td>
          <td class="num">${esc(x.currency)} ${fmt(x.price)}</td>
          <td class="num">${esc(x.currency)} ${fmt(x.surcharge)}</td>
          <td>${esc(x.route || '')}${x.cabin ? ` <span class="muted">${esc(awardsCore.CABIN_NAME[x.cabin] || x.cabin)}</span>` : ''}${x.note ? `<br><span class="muted">${esc(x.note)}</span>` : ''}</td>
          <td><button class="icon" data-action="del-redemption" data-id="${esc(x.id)}" aria-label="Remove">✕</button></td></tr>`; }).join('')}
      </table>` : '<p class="muted">No redemptions logged yet. Log one after you book an award to track what your points are worth.</p>'}
    </section>`;
}

function redemptionForm() {
  const dlg = $('#dialog');
  const ids = core.PROGRAM_IDS;
  const first = ids.find((id) => state.programs[id]) || 'bac';
  const curs = [...new Set(['GBP', 'USD', 'MYR', 'EUR', ...Object.keys(fxTable()?.rates || {})])];
  dlg.className = '';
  dlg.innerHTML = `<form class="form" method="dialog" id="red-form">
    <h2>Log a redemption</h2>
    <div class="two">
      <label>Programme<select name="program">${ids.map((id) => `<option value="${id}" ${id === first ? 'selected' : ''}>${esc(core.PROGRAMS[id].name)}</option>`).join('')}</select></label>
      <label>Date booked<input name="date" type="date" value="${core.today()}"></label>
    </div>
    <div class="two">
      <label>Points used<input name="points" inputmode="numeric" placeholder="0"></label>
      <label id="rev-field">RevPoints used<input name="revpoints" inputmode="numeric" placeholder="0"></label>
    </div>
    <div class="two">
      <label>Trip<input name="route" placeholder="e.g. KUL–AKL return"></label>
      <label>Cabin<select name="cabin"><option value="">–</option>${awardsCore.CABINS.map((c) => `<option value="${c}">${esc(awardsCore.CABIN_NAME[c])}</option>`).join('')}</select></label>
    </div>
    <div class="two">
      <label>Cash price of the same ticket<input name="price" inputmode="decimal" placeholder="0"></label>
      <label>Taxes + fuel surcharges paid<input name="surcharge" inputmode="decimal" placeholder="0"></label>
    </div>
    <div class="two">
      <label>Currency<select name="currency">${curs.map((c) => `<option>${esc(c)}</option>`).join('')}</select></label>
      <label id="fx-field">Rate<input name="fx" inputmode="decimal"><span class="hint muted" id="fx-hint"></span></label>
    </div>
    <label>Note<input name="note"></label>
    <label class="check"><input type="checkbox" name="deduct" checked> Take these points off my balances</label>
    <p class="muted small" id="red-preview"></p>
    <p class="error" id="red-err"></p>
    <div class="row end"><button type="button" data-action="close">Cancel</button><button class="primary" type="submit">Save</button></div>
  </form>`;
  dlg.showModal();
  const form = $('#red-form');
  let fxTouched = false;
  const sync = (e) => {
    const id = form.program.value;
    const vc = core.valueCurrency(id);
    if (e?.target === form.program) form.currency.value = vc;
    if (e?.target === form.fx) fxTouched = true;
    if (e?.target === form.currency || e?.target === form.program) fxTouched = false;
    $('#rev-field').hidden = !core.REVPOINTS_TARGETS.includes(id);
    const cur = form.currency.value;
    $('#fx-field').hidden = cur === vc;
    if (cur !== vc && !fxTouched) {
      const f = core.fxFactor(fxTable(), cur, vc);
      form.fx.value = f ? String(Math.round(f * 1e6) / 1e6) : '';
    }
    $('#fx-hint').textContent = `${vc} per 1 ${cur}${fxTable()?.date ? ` (rates from ${fxTable().date})` : ''}`;
    const x = { program: id, points: Number(form.points.value.replace(/,/g, '')) || 0, revpoints: core.REVPOINTS_TARGETS.includes(id) ? Number(form.revpoints.value.replace(/,/g, '')) || 0 : 0, revRate: state.revpoints?.rate || 1, price: Number(form.price.value.replace(/,/g, '')) || 0, surcharge: Number(form.surcharge.value.replace(/,/g, '')) || 0, fx: cur === vc ? 1 : Number(form.fx.value) || 0 };
    const v = core.redemptionValue(x);
    $('#red-preview').textContent = v.points && x.price ? `That's ${core.fmtValue(v.perPoint, v.unit)} per point.` : '';
  };
  form.addEventListener('input', sync);
  form.addEventListener('change', sync);
  form.currency.value = core.valueCurrency(first);
  sync();
  form.addEventListener('click', (e) => { if (e.target.closest('[data-action=close]')) dlg.close(); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const id = f.get('program');
    const g = (k) => String(f.get(k) ?? '').trim();
    try {
      act({ op: 'addRedemption', id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, program: id, date: g('date'), points: g('points'), revpoints: core.REVPOINTS_TARGETS.includes(id) ? g('revpoints') : '', price: g('price'), surcharge: g('surcharge'), currency: g('currency'), fx: g('fx'), route: g('route'), cabin: g('cabin'), note: g('note'), deduct: !!f.get('deduct') });
      dlg.close();
    } catch (err) { $('#red-err').textContent = err.message; }
  });
}

function useMyLocation() {
  if (!navigator.geolocation) { toast('Location is not available in this browser', true); return; }
  navigator.geolocation.getCurrentPosition(async (p) => {
    const ap = await loadAirports();
    const me = { lat: p.coords.latitude, lng: p.coords.longitude };
    const a = ap.large.reduce((best, x) => (awardsCore.miles(me, x) < awardsCore.miles(me, best) ? x : best), ap.large[0]);
    act({ op: 'setLocation', iata: a.iata, label: awardsCore.placeName(a) });
    toast(`Nearest big airport: ${a.name}`);
  }, (e) => toast(e.code === 1 ? 'Location permission was denied.' : `Couldn't get your location: ${e.message}`, true), { timeout: 20000 });
}

function revpointsForm() {
  const dlg = $('#dialog');
  const r = state.revpoints || {};
  dlg.className = '';
  dlg.innerHTML = `<form class="form" method="dialog" id="rev-form">
    <h2>Revolut RevPoints</h2>
    <label>Balance<input name="balance" inputmode="numeric" value="${r.balance ?? ''}" placeholder="0"></label>
    <label>Avios per RevPoint<input name="rate" inputmode="decimal" value="${r.rate ?? 1}"><span class="hint muted">Revolut lists BA, Iberia, Aer Lingus, Vueling, Qatar and Finnair as partners. Change this if your plan converts at a different rate.</span></label>
    <p class="muted small">RevPoints stay their own balance. Redemption ideas count them toward BA, Qatar or the Aer Lingus / Finnair / Iberia pool, and say how many each option would use.</p>
    <p class="error" id="rev-err"></p>
    <div class="row end"><button type="button" data-action="close">Cancel</button><button class="primary" type="submit">Save</button></div>
  </form>`;
  dlg.showModal();
  const form = $('#rev-form');
  form.addEventListener('click', (e) => { if (e.target.closest('[data-action=close]')) dlg.close(); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(form);
    try { act({ op: 'setRevpoints', balance: String(f.get('balance')).trim(), rate: String(f.get('rate')).trim() }); dlg.close(); } catch (err) { $('#rev-err').textContent = err.message; }
  });
}

// ---------- edit ----------

function editForm(id) {
  const p = core.PROGRAMS[id];
  const r = state.programs[id] || core.emptyRecord();
  const dlg = $('#dialog');
  const batched = p.expiry.kind === 'fixed' || p.expiry.kind === 'yearEnd';
  const expRow = (x = {}) => `<div class="batch two3 exp"><input name="x-points" inputmode="numeric" value="${x.points ?? ''}" placeholder="${esc(p.unit)}" aria-label="${esc(p.unit)} expiring"><input name="x-date" type="date" value="${esc(x.date || '')}" aria-label="Expiry date"><button type="button" class="icon" data-action="del-exp" aria-label="Remove">✕</button></div>`;
  const batchRow = (b = {}) => `<div class="batch two3"><input name="b-earned" type="month" value="${esc(b.earned || '')}" aria-label="Month earned"><input name="b-points" inputmode="numeric" value="${b.points ?? ''}" placeholder="${esc(p.unit)}" aria-label="${esc(p.unit)}"><button type="button" class="icon" data-action="del-batch" aria-label="Remove">✕</button></div>`;
  dlg.className = '';
  dlg.innerHTML = `<form class="form" method="dialog" id="edit-form">
    <h2>${esc(p.name)} <span class="muted small">${esc(p.airline)}</span></h2>
    <div class="two">
      <label>Balance (${esc(p.unit)})<input name="balance" inputmode="numeric" value="${r.balance ?? ''}" placeholder="0"></label>
      <label>Balance as of<input name="balanceAsOf" type="date" value="${esc(r.balanceAsOf || core.today())}"></label>
    </div>
    ${p.expiry.kind === 'inactivity' ? `<label>Last earned or spent ${esc(p.unit)}<input name="lastActivity" type="date" value="${esc(r.lastActivity || '')}"><span class="hint muted">${esc(p.expiryNote)}</span></label>` : ''}
    <fieldset><legend>Expiring, as your account shows it <span class="muted small">(optional)</span></legend><span class="hint muted">If ${esc(p.airline)} shows "X ${esc(p.unit)} expire on date", enter it here. It overrides the working-out ${batched ? 'from the rows below' : 'from your last activity'}.</span><div id="expiring">${(r.expiring && r.expiring.length ? r.expiring : [{}]).map(expRow).join('')}</div><button type="button" data-action="add-exp">+ Add row</button></fieldset>
    ${batched ? `<fieldset><legend>When your ${esc(p.unit)} were earned</legend><span class="hint muted">${esc(p.expiryNote)} Add one row per month (or year) with what is left from it.</span><div id="batches">${(r.batches.length ? r.batches : [{}]).map(batchRow).join('')}</div><button type="button" data-action="add-batch">+ Add row</button></fieldset>` : ''}
    <div class="two">
      <label>Status tier<select name="tier">${core.tierNames(id).map((t) => `<option ${t === (r.tier || p.baseTier) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
      <label>Status valid until<input name="tierExpires" type="date" value="${esc(r.tierExpires || '')}"></label>
    </div>
    <div class="two">
      ${p.flightsOnly ? '' : `<label>${esc(p.statusUnit)} this period<input name="points" inputmode="numeric" value="${r.points ?? ''}" placeholder="0"></label>`}
      <label>${p.flightsOnly ? `${esc(p.flightsUnit)}, last 12 months` : 'Flights this period'}<input name="flights" inputmode="numeric" value="${r.flights ?? ''}" placeholder="0"></label>
    </div>
    ${p.carryForward ? `<label>Carried forward into ${core.today().slice(0, 4)}<input name="carried" inputmode="numeric" value="${Number(r.carriedYear) === Number(core.today().slice(0, 4)) ? r.carried ?? '' : ''}" placeholder="0"><span class="hint muted">Enrich Online shows these separately. Enter ${esc(p.statusUnit)} earned this year above, without them.</span></label>` : ''}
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
    if (b.dataset.action === 'add-exp') $('#expiring').insertAdjacentHTML('beforeend', expRow());
    if (b.dataset.action === 'del-exp') b.closest('.batch').remove();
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
    if (p.carryForward) {
      const v = String(f.get('carried') || '').trim(), y = Number(core.today().slice(0, 4));
      const cur = Number(r.carriedYear) === y ? String(r.carried ?? '') : '';
      if (v !== cur) { set.carried = v; set.carriedYear = y; }
    }
    if ('tier' in set && set.tier === p.baseTier && !r.tier) delete set.tier;
    if ('balanceAsOf' in set && !('balance' in set) && r.balance != null) set.balance = r.balance; // re-log the balance on the new date
    if (batched) {
      const earned = f.getAll('b-earned'), pts = f.getAll('b-points');
      const batches = earned.map((m, i) => ({ earned: m, points: pts[i] })).filter((b) => b.earned || b.points);
      if (JSON.stringify(batches.map((b) => [b.earned, Number(b.points)])) !== JSON.stringify(r.batches.map((b) => [b.earned, b.points]))) set.batches = batches;
    }
    {
      const xp = f.getAll('x-points'), xd = f.getAll('x-date');
      const exp = xp.map((v, i) => ({ points: String(v).replace(/[,\s]/g, ''), date: xd[i] })).filter((x) => x.points || x.date);
      const cur = (r.expiring || []).map((x) => [Number(x.points), x.date]);
      if (JSON.stringify(exp.map((x) => [Number(x.points), x.date])) !== JSON.stringify(cur)) set.expiring = exp;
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
  if (b.dataset.action === 'geo') useMyLocation();
  if (b.dataset.action === 'revpoints') revpointsForm();
  if (b.dataset.action === 'card') act({ op: 'update', program: id, set: { card: b.dataset.on === '1' } });
  if (b.dataset.action === 'log-redemption') redemptionForm();
  if (b.dataset.action === 'del-redemption' && confirm('Remove this redemption? Any points it took off your balances are put back.')) act({ op: 'removeRedemption', id });
  if (b.dataset.action === 'clear-check') { checkDest = null; render(); }
  if (b.dataset.action === 'cabin') {
    const c = b.dataset.cabin;
    redeemPrefs.cabins = redeemPrefs.cabins.includes(c) ? redeemPrefs.cabins.filter((x) => x !== c) : [...redeemPrefs.cabins, c];
    if (!redeemPrefs.cabins.length) redeemPrefs.cabins = [c];
    saveLS(LS.redeem, redeemPrefs); render();
  }
  if (b.dataset.action === 'limit') { redeemPrefs.limit = Number(b.dataset.n); saveLS(LS.redeem, redeemPrefs); render(); }
  if (b.dataset.action === 'more') { redeemPrefs.limit = (redeemPrefs.limit || 15) + 15; saveLS(LS.redeem, redeemPrefs); render(); }
  if (b.dataset.action === 'sort') { redeemPrefs.sort = b.dataset.sort; saveLS(LS.redeem, redeemPrefs); render(); }
  if (b.dataset.action === 'trip') { redeemPrefs.trip = b.dataset.trip; saveLS(LS.redeem, redeemPrefs); render(); }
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
loadTravel();
if (view.tab === 'redeem') loadAirports().then(render);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
