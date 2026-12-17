// Airline miles tracker: program rules, the data model (miles.json) and every calculation.
// Shared by the dashboard (miles-app/miles-core.js) and the CLI (miles-data/tools/miles-core.mjs).
// Keep both copies identical.
//
// Rules were checked against each program's own pages and the main points blogs in December 2026.
// Airlines change them often: each program has a `checked` date and `source` link, and every
// threshold can be overridden per program in the data (see `overrides`).

export const VERSION = 1;

// ---------- program rules ----------
//
// expiry.kind:
//   none        miles never expire
//   inactivity  the whole balance expires `months` after the last earn or spend
//   fixed       each batch expires `months` after the month it was earned (end of that month);
//               activity does not extend it
//   yearEnd     each batch expires on 31 December, `years` after the year it was earned
// period.kind (status qualification window):
//   calendar    1 Jan to 31 Dec
//   fiscal      starts on 1 <startMonth> every year
//   anniversary starts on the 1st of the member's own month (set per program)
//   rolling     the last 12 months, up to the tier expiry date
// tier requirement: { points, flights, mode: 'and' | 'or', alt }  alt = points alone that also qualify

export const PROGRAMS = {
  enrich: {
    name: 'Enrich', airline: 'Malaysia Airlines', alliance: 'oneworld',
    unit: 'Enrich Points', statusUnit: 'Elite Points', flightsUnit: 'flights',
    expiry: { kind: 'fixed', months: 36 },
    expiryNote: 'Each batch lasts 3 years, to the end of the month it was earned. Earning more does not extend it; you can pay to extend up to 3 months before expiry.',
    period: { kind: 'calendar' },
    baseTier: 'Blue',
    rules: [
      // `from` = start of the qualifying year. Elite Points earned in 2025 decided 2026 status;
      // points earned from 1 Jan 2026 decide 2027 status at the higher thresholds.
      { from: '2025-01-01', tiers: [{ name: 'Silver', points: 30 }, { name: 'Gold', points: 60 }, { name: 'Platinum', points: 100 }] },
      { from: '2026-01-01', tiers: [{ name: 'Silver', points: 35 }, { name: 'Gold', points: 70 }, { name: 'Platinum', points: 140 }] },
    ],
    periodNote: 'Calendar year: Elite Points earned this year decide next year\'s tier.',
    // Principal AmBank Enrich Visa cardholders need 30% fewer Elite Points (Malaysian citizens and residents).
    // Tier Carry Forward: Elite Points above the tier you reach carry into next year (once), capped at
    // 50% of that tier's requirement. Carried points count toward next year's tier.
    carryForward: { cap: 0.5, source: 'https://enrich.malaysiaairlines.com/enrich/news/enrich-2026/new-updates.html' },
    card: { name: 'AmBank Enrich Visa', factor: 0.7, note: 'Principal AmBank Enrich Visa cardholders need 30% fewer Elite Points.', source: 'https://ambank.com.my/MH' },
    checked: '2026-12-17', source: 'https://enrich.malaysiaairlines.com/enrich/news/enrich-2026/new-updates.html',
  },
  aerclub: {
    name: 'AerClub', airline: 'Aer Lingus', alliance: '',
    unit: 'Avios', statusUnit: 'Tier Credits', flightsUnit: 'Aer Lingus flights',
    expiry: { kind: 'inactivity', months: 36 },
    expiryNote: 'All Avios expire after 36 months with no earning, spending, buying or transferring. Moving a few Avios to or from Iberia or Finnair counts.',
    period: { kind: 'fiscal', startMonth: 4 },
    baseTier: 'Green',
    rules: [
      { from: '2025-04-01', tiers: [{ name: 'Silver', points: 300, flights: 2, mode: 'and' }, { name: 'Platinum', points: 600, flights: 4, mode: 'and' }, { name: 'Concierge', points: 1050, flights: 6, mode: 'and' }] },
    ],
    checked: '2026-12-17', source: 'https://www.aerlingus.com/localized/en/modals/aerclub-terms-and-conditions.html',
  },
  qrpc: {
    name: 'Privilege Club', airline: 'Qatar Airways', alliance: 'oneworld',
    unit: 'Avios', statusUnit: 'Qpoints', flightsUnit: 'flights',
    expiry: { kind: 'inactivity', months: 36 },
    expiryNote: 'All Avios expire 36 months after your last earn or spend. Qpoints each last 12 months.',
    period: { kind: 'rolling', months: 12 },
    baseTier: 'Burgundy',
    rules: [
      { from: '2024-01-01', tiers: [{ name: 'Silver', points: 135 }, { name: 'Gold', points: 270 }, { name: 'Platinum', points: 540 }] },
    ],
    periodNote: 'Counted over the 12 months before your tier expiry (or double the Qpoints over 24 months, whichever is lower).',
    checked: '2026-12-17', source: 'https://www.qatarairways.com/en/Privilege-Club/supporting-your-membership.html',
  },
  eurobonus: {
    name: 'EuroBonus', airline: 'SAS', alliance: 'SkyTeam',
    unit: 'points', statusUnit: 'Level points', flightsUnit: 'qualifying flights',
    expiry: { kind: 'yearEnd', years: 4 },
    expiryNote: 'Points last 4 to 5 years: each year\'s points expire at the end of the 4th year after. Diamond members\' points do not expire.',
    noExpiryTiers: ['Diamond', 'Pandion'],
    period: { kind: 'anniversary' },
    baseTier: 'Member',
    rules: [
      { from: '2025-10-01', tiers: [{ name: 'Silver', points: 20000, flights: 10, mode: 'or' }, { name: 'Gold', points: 45000, flights: 45, mode: 'or' }, { name: 'Diamond', points: 90000, flights: 90, mode: 'or' }] },
    ],
    periodNote: '12 months from your join month, then a 3-month grace period before a downgrade.',
    checked: '2026-12-17', source: 'https://www.flysas.com/se-en/eurobonus/points/',
  },
  mileageplus: {
    name: 'MileagePlus', airline: 'United', alliance: 'Star Alliance',
    unit: 'miles', statusUnit: 'PQP', flightsUnit: 'PQF',
    expiry: { kind: 'none' },
    expiryNote: 'United miles do not expire.',
    period: { kind: 'calendar' },
    baseTier: 'Member',
    rules: [
      { from: '2025-01-01', tiers: [
        { name: 'Premier Silver', points: 5000, flights: 15, mode: 'and', alt: 6000 },
        { name: 'Premier Gold', points: 10000, flights: 30, mode: 'and', alt: 12000 },
        { name: 'Premier Platinum', points: 15000, flights: 45, mode: 'and', alt: 18000 },
        { name: 'Premier 1K', points: 22000, flights: 60, mode: 'and', alt: 28000 },
      ] },
    ],
    periodNote: 'Calendar year. Qualifying on PQP alone also needs at least 4 United flights.',
    checked: '2026-12-17', source: 'https://www.united.com/en/us/fly/mileageplus/premier.html',
  },
  atmos: {
    name: 'Atmos Rewards', airline: 'Alaska / Hawaiian', alliance: 'oneworld',
    unit: 'points', statusUnit: 'status points', flightsUnit: 'flights',
    expiry: { kind: 'none' },
    expiryNote: 'Atmos points do not expire.',
    period: { kind: 'calendar' },
    baseTier: 'Member',
    rules: [
      { from: '2026-01-01', tiers: [{ name: 'Silver', points: 20000 }, { name: 'Gold', points: 40000 }, { name: 'Platinum', points: 80000 }, { name: 'Titanium', points: 135000 }] },
    ],
    checked: '2026-12-17', source: 'https://news.alaskaair.com/loyalty/atmos-rewards-2026/',
  },
  bac: {
    name: 'British Airways Club', airline: 'British Airways', alliance: 'oneworld',
    unit: 'Avios', statusUnit: 'Tier Points', flightsUnit: 'flights',
    expiry: { kind: 'inactivity', months: 36 },
    expiryNote: 'All Avios expire after 36 months with no earning or spending. Any small Avios activity (or a transfer to/from Aer Lingus or Qatar) resets the clock.',
    period: { kind: 'fiscal', startMonth: 4 },
    baseTier: 'Blue',
    rules: [
      { from: '2025-04-01', tiers: [{ name: 'Bronze', points: 3500 }, { name: 'Silver', points: 7500 }, { name: 'Gold', points: 20000 }] },
      { from: '2027-04-01', tiers: [{ name: 'Bronze', points: 3500 }, { name: 'Silver', points: 8000 }, { name: 'Gold', points: 21000 }] },
    ],
    periodNote: 'Tier Points are collected 1 April to 31 March and reset after.',
    checked: '2026-12-17', source: 'https://britishairways.com/content/the-british-airways-club/about-tier-points',
  },
  finnair: {
    name: 'Finnair Plus', airline: 'Finnair', alliance: 'oneworld',
    unit: 'Avios', statusUnit: 'tier points', flightsUnit: 'flights',
    expiry: { kind: 'inactivity', months: 18 },
    expiryNote: 'All Avios expire 18 months after your last earn or spend. Moving Avios to or from Iberia or Aer Lingus counts.',
    period: { kind: 'anniversary' },
    baseTier: 'Basic',
    rules: [
      { from: '2024-01-01', tiers: [{ name: 'Silver', points: 15000 }, { name: 'Gold', points: 45000 }, { name: 'Platinum', points: 80000 }, { name: 'Platinum Lumo', points: 300000 }] },
    ],
    periodNote: 'Counted over your personal 12-month tracking period from the month you joined. Platinum Lumo needs 250,000 of its points from Finnair flights.',
    checked: '2026-12-17', source: 'https://www.finnair.com/INT/GB/finnair-plus/what-is-finnair-plus/rules',
  },
  iberia: {
    name: 'Iberia Club', airline: 'Iberia', alliance: 'oneworld',
    unit: 'Avios', statusUnit: 'Elite Points', flightsUnit: 'flights',
    expiry: { kind: 'inactivity', months: 36 },
    expiryNote: 'All Avios expire after 36 months with no earning or spending. Moving Avios to or from Aer Lingus or Finnair counts.',
    period: { kind: 'anniversary' },
    baseTier: 'Clásica',
    rules: [
      { from: '2025-04-01', tiers: [{ name: 'Plata', points: 3500, flights: 20, mode: 'or' }, { name: 'Oro', points: 7500, flights: 40, mode: 'or' }, { name: 'Platino', points: 20000, flights: 90, mode: 'or' }, { name: 'Platino Prime', points: 30000 }] },
    ],
    periodNote: 'Elite Points are 1 per euro spent (since April 2025), counted over your 12-month membership year; set its start month.',
    checked: '2026-12-17', source: 'https://thepointsguy.com/news/iberia-plus-spend-based-elite-status',
  },
  cathay: {
    name: 'Cathay', airline: 'Cathay Pacific', alliance: 'oneworld',
    unit: 'Asia Miles', statusUnit: 'Status Points', flightsUnit: 'flights',
    expiry: { kind: 'inactivity', months: 18 },
    expiryNote: 'Asia Miles stay valid as long as you earn or redeem at least once every 18 months.',
    period: { kind: 'calendar' },
    baseTier: 'Green',
    rules: [
      { from: '2026-01-01', tiers: [{ name: 'Silver', points: 300 }, { name: 'Gold', points: 600 }, { name: 'Diamond', points: 1200 }] },
      { from: '2027-01-01', tiers: [{ name: 'Silver', points: 300 }, { name: 'Gold', points: 600 }, { name: 'Diamond', points: 1200 }, { name: 'Diamond Exec', points: 2400 }] },
    ],
    periodNote: 'From 2027, Status Points are earned per calendar year and no longer reset when you move up a tier.',
    checked: '2026-12-17', source: 'https://www.cathaypacific.com/cx/en_AU/faqs/cathay-membership-programme/programme-updates-in-2027/status-qualifications/how-do-i-qualify-for-a-higher-membership-status-starting-in-2027.html',
  },
  norwegian: {
    name: 'Norwegian Reward', airline: 'Norwegian / Widerøe', alliance: '',
    unit: 'Spenn', statusUnit: 'qualifying flights', flightsUnit: 'qualifying flights', flightsOnly: true,
    expiry: { kind: 'fixed', months: 36 },
    expiryNote: 'Spenn last 3 years from the end of the month you get them (older CashPoints: the year earned plus 2). Gold members\' Spenn do not expire while they stay Gold.',
    noExpiryTiers: ['Gold'],
    period: { kind: 'rolling', months: 12, trailing: true },
    periodNote: 'Levels count qualifying flights on Norwegian and Widerøe in the last 12 months (a connection counts as two). A level lasts 12 months from the last flight that earned it.',
    baseTier: 'Member',
    rules: [
      { from: '2025-01-01', tiers: [{ name: 'Traveller', points: 0, flights: 8 }, { name: 'Bronze', points: 0, flights: 16 }, { name: 'Silver', points: 0, flights: 24 }, { name: 'Gold', points: 0, flights: 32 }] },
    ],
    checked: '2026-12-17', source: 'https://www.wideroe.no/en/reward',
  },
  scandic: {
    name: 'Scandic Friends', airline: 'Scandic Hotels', alliance: '', hotel: true,
    unit: 'Scandic points', statusUnit: 'points this membership year', flightsUnit: 'nights',
    expiry: { kind: 'fixed', months: 36 },
    expiryNote: 'Points expire 3 years after the month they were earned. Points moved from EuroBonus last 12 months at most.',
    period: { kind: 'anniversary' },
    periodNote: 'Levels count points earned in your membership year, which starts on the date you joined.',
    baseTier: 'New Friend',
    rules: [
      { from: '2025-01-01', tiers: [{ name: 'Good Friend', points: 5000 }, { name: 'Close Friend', points: 10000 }, { name: 'Dear Friend', points: 25000 }, { name: 'Loyal Friend', points: 100000 }, { name: 'True Friend', points: 250000 }, { name: 'Best Friend', points: 400000 }] },
    ],
    // 2 Scandic Friends points = 1 EuroBonus point (and back), free, in minutes, once the accounts are linked.
    // Linked accounts match status: these Scandic levels give these EuroBonus tiers.
    match: { to: 'eurobonus', tiers: { 'Dear Friend': 'Silver', 'Loyal Friend': 'Gold', 'True Friend': 'Diamond', 'Best Friend': 'Diamond' }, source: 'https://www.sasgroup.net/newsroom/press-releases/2025/sas-and-scandic-introduce-tier-matching-and-point-transfers/' },
    transfers: [{ to: 'eurobonus', rate: 0.5, note: '2 Scandic points = 1 EuroBonus point, free, in minutes (accounts linked). Moved points expire within 12 months.', source: 'https://www.scandichotels.com/en/scandic-friends/partners/sas-eurobonus' }],
    checked: '2026-12-17', source: 'https://magnify.club/guides/scandic-friends-guide/',
  },
};

// Points one programme can move into another (Scandic Friends -> EuroBonus), by target programme.
export const TRANSFERS_IN = {};
for (const [id, p] of Object.entries(PROGRAMS)) for (const t of p.transfers || []) (TRANSFERS_IN[t.to] ||= []).push({ from: id, ...t });
// How many target points the balances of other programmes convert into.
// Status match (Scandic Friends level -> EuroBonus tier): the next tier above the one you hold in the
// other programme, and how far this year's points are from the level that matches to it.
export function matchProgress(s, id, on = today()) {
  const p = PROGRAMS[id], m = p.match;
  const r = s.programs[id];
  if (!m || !r) return null;
  const target = PROGRAMS[m.to];
  const order = [target.baseTier, ...tierNames(m.to).filter((t) => t !== target.baseTier)];
  const have = Math.max(order.indexOf(s.programs[m.to]?.tier || target.baseTier), order.indexOf(m.tiers[r.tier] || target.baseTier));
  const tiers = tiersFor(id, r, on);
  const levels = tiers.filter((t) => m.tiers[t.name] && order.indexOf(m.tiers[t.name]) > have);
  if (!levels.length) return { done: true, tier: order[have], to: m.to };
  const lvl = levels[0];
  const P = r.points || 0;
  return { to: m.to, tier: m.tiers[lvl.name], level: lvl.name, target: lvl.points, points: P, left: Math.max(0, lvl.points - P), pct: Math.min(1, P / lvl.points), met: P >= lvl.points };
}

export function convertible(s, to) {
  return (TRANSFERS_IN[to] || []).map((t) => ({ from: t.from, rate: t.rate, points: Math.floor((s.programs[t.from]?.balance || 0) * t.rate) })).filter((x) => x.points > 0);
}

export const PROGRAM_IDS = Object.keys(PROGRAMS);
// Avios buckets. The user's BA account can't take part in transfers, so BA and Qatar Avios each
// stand alone and Aer Lingus, Finnair and Iberia Avios are treated as one pool.
export const AVIOS_BUCKETS = {
  bac: { name: 'BA Avios', programs: ['bac'] },
  qrpc: { name: 'Qatar Avios', programs: ['qrpc'] },
  pool: { name: 'Avios pool (Aer Lingus + Finnair + Iberia)', programs: ['aerclub', 'finnair', 'iberia'] },
};
export const AVIOS = ['bac', 'qrpc', 'aerclub', 'finnair', 'iberia'];

// Accepts a program id, its name, airline, or a common nickname.
const ALIASES = {
  enrich: ['mh', 'malaysia', 'malaysia airlines', 'enrich'],
  aerclub: ['ei', 'aer lingus', 'aerlingus', 'aer club', 'aerclub'],
  qrpc: ['qr', 'qatar', 'privilege club', 'qrpc', 'qatar privilege club'],
  finnair: ['ay', 'finnair', 'finnair plus', 'finnairplus'],
  iberia: ['ib', 'iberia', 'iberia club', 'iberia plus', 'iberiaplus'],
  eurobonus: ['sk', 'sas', 'eurobonus', 'sas ebb', 'ebb', 'sas eurobonus'],
  mileageplus: ['ua', 'united', 'mileage plus', 'mileageplus', 'united mileageplus'],
  atmos: ['as', 'alaska', 'atmos', 'alaska atmos', 'hawaiian', 'mileage plan'],
  bac: ['ba', 'british airways', 'bac', 'executive club', 'ba club', 'british airways club', 'avios'],
  cathay: ['cx', 'cathay', 'cathay pacific', 'asia miles', 'marco polo'],
  scandic: ['scandic', 'scandic friends', 'scandic hotels'],
  norwegian: ['dy', 'wf', 'norwegian', 'norwegian reward', 'wideroe', 'widerøe', 'spenn', 'cashpoints'],
};
export function findProgram(q) {
  const k = String(q || '').trim().toLowerCase();
  if (PROGRAMS[k]) return k;
  for (const [id, names] of Object.entries(ALIASES)) if (names.includes(k)) return id;
  for (const [id, names] of Object.entries(ALIASES)) if (names.some((n) => n.length > 2 && (n.includes(k) || k.includes(n)))) return id;
  return null;
}

// ---------- dates (plain YYYY-MM-DD strings, UTC) ----------

const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export const today = () => iso(new Date());
export function parseDate(s) {
  if (!s) return null;
  const m = String(s).match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, m[3] ? +m[3] : 1));
}
export function validDate(s, { month = false } = {}) {
  if (s === '' || s == null) return true;
  return month ? /^\d{4}-\d{2}(-\d{2})?$/.test(s) && !!parseDate(s) : /^\d{4}-\d{2}-\d{2}$/.test(s) && !!parseDate(s);
}
export function addMonths(s, n) {
  const d = parseDate(s);
  const day = d.getUTCDate();
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(day, last));
  return iso(t);
}
export const endOfMonth = (s) => { const d = parseDate(s); return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))); };
export const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function niceDate(s) {
  const d = parseDate(s);
  return d ? `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}` : '';
}
const addDays = (s, n) => iso(new Date(parseDate(s).getTime() + n * 86400000));

// ---------- data ----------

export function emptyState() { return { version: VERSION, location: null, revpoints: null, programs: {}, redemptions: [] }; }

// Revolut RevPoints: kept as their own balance, shown as "+ N RevPoints converted" on the programs
// they can move to. Revolut lists BA, Iberia, Aer Lingus, Vueling, Qatar and Finnair among its
// airline partners; rate is Avios per RevPoint (1 unless the user sets another).
export const REVPOINTS_TARGETS = ['bac', 'qrpc', 'aerclub', 'finnair', 'iberia', 'eurobonus'];

export function emptyRecord() {
  return { member: '', balance: null, balanceAsOf: '', lastActivity: '', tier: '', tierExpires: '', points: null, flights: null, pointsAsOf: '', periodStartMonth: null, batches: [], note: '', history: [], overrides: null, card: false, expiring: [] };
}

export function stateFromFiles(files) {
  const s = emptyState();
  if (files && files['miles.json']) {
    const j = JSON.parse(files['miles.json']);
    if (j.location && j.location.iata) s.location = j.location;
    if (j.revpoints) s.revpoints = j.revpoints;
    if (Array.isArray(j.redemptions)) s.redemptions = j.redemptions;
    for (const [id, r] of Object.entries(j.programs || {})) s.programs[id] = Object.assign(emptyRecord(), r);
  }
  return s;
}

export function filesFromState(s) {
  const programs = {};
  for (const id of Object.keys(s.programs).sort((a, b) => PROGRAM_IDS.indexOf(a) - PROGRAM_IDS.indexOf(b))) {
    const r = s.programs[id];
    const out = {};
    for (const [k, v] of Object.entries(r)) {
      if (v === '' || v == null || (Array.isArray(v) && !v.length)) continue;
      out[k] = v;
    }
    programs[id] = out;
  }
  const out = { version: VERSION };
  if (s.location) out.location = s.location;
  if (s.revpoints) out.revpoints = s.revpoints;
  out.programs = programs;
  if (s.redemptions && s.redemptions.length) out.redemptions = s.redemptions;
  return { 'miles.json': `${JSON.stringify(out, null, 2)}\n` };
}

export function changedFiles(before, after) {
  const out = {};
  for (const [k, v] of Object.entries(after)) if (before[k] !== v) out[k] = v;
  return out;
}

export const cloneState = (s) => JSON.parse(JSON.stringify(s));

// ---------- changes (ops) ----------
// { op: 'update', program, set: { field: value }, at: 'YYYY-MM-DD' }
//   Fields: member, balance, balanceAsOf, lastActivity, tier, tierExpires, points, flights,
//   pointsAsOf, periodStartMonth, batches, note, overrides. Setting balance also logs it in history.
// { op: 'remove', program }
// { op: 'setRevpoints', balance, rate }   Revolut RevPoints balance ('' clears)
// { op: 'setLocation', iata, label }   where the user is now (for redemption ideas); iata '' clears it
// { op: 'addRedemption', id, program, date, points, revpoints, price, surcharge, currency, fx,
//   route, cabin, note, deduct }   an award booked: miles (and RevPoints) used, what the same ticket
//   would have cost in cash, and the taxes/fuel surcharges paid. fx = value currency per 1 unit of
//   `currency` (fixed when logged). deduct takes the points off the balances.
// { op: 'removeRedemption', id }   deletes it (and puts back what it took off the balances)

const FIELDS = ['member', 'balance', 'balanceAsOf', 'lastActivity', 'tier', 'tierExpires', 'points', 'flights', 'pointsAsOf', 'periodStartMonth', 'batches', 'note', 'overrides', 'card', 'expiring', 'carried', 'carriedYear'];

function fail(msg) { throw Object.assign(new Error(msg), { validation: true }); }
function num(v, label, { int = true } = {}) {
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace(/[,\s]/g, ''));
  if (!Number.isFinite(n) || n < 0 || (int && !Number.isInteger(n))) fail(`${label} must be ${int ? 'a whole number' : 'a number'} of 0 or more`);
  return n;
}

export function tierNames(id) {
  const p = PROGRAMS[id];
  const names = new Set([p.baseTier]);
  for (const r of p.rules) for (const t of r.tiers) names.add(t.name);
  if (id === 'eurobonus') names.add('Pandion');
  if (id === 'cathay') names.add('Diamond Plus');
  return [...names];
}

export function applyOp(s, o) {
  if (o.op === 'addRedemption') return addRedemption(s, o);
  if (o.op === 'removeRedemption') {
    const i = (s.redemptions || []).findIndex((x) => x.id === o.id);
    if (i < 0) fail('that redemption is not in the list any more');
    const [x] = s.redemptions.splice(i, 1);
    const r = s.programs[x.program];
    if (x.deducted?.balance && r && r.balance != null) r.balance += x.deducted.balance;
    if (x.deducted?.revpoints && s.revpoints) s.revpoints.balance += x.deducted.revpoints;
    return null;
  }
  if (o.op === 'setRevpoints') {
    const balance = num(o.balance, 'RevPoints');
    if (balance == null) { s.revpoints = null; return null; }
    const rate = o.rate == null || o.rate === '' ? (s.revpoints?.rate || 1) : Number(o.rate);
    if (!(rate > 0)) fail('rate must be a number above 0');
    s.revpoints = { balance, asOf: o.at || today(), rate };
    return s.revpoints;
  }
  if (o.op === 'setLocation') {
    if (!o.iata) { s.location = null; return null; }
    if (!/^[A-Z]{3}$/.test(o.iata)) fail('location must be a 3-letter airport code');
    s.location = { iata: o.iata, label: String(o.label || o.iata).trim(), since: o.at || today() };
    return s.location;
  }
  const id = o.program;
  if (!PROGRAMS[id]) fail(`unknown programme "${id}"`);
  if (o.op === 'remove') { delete s.programs[id]; return null; }
  if (o.op !== 'update') fail(`unknown change "${o.op}"`);
  const r = s.programs[id] || (s.programs[id] = emptyRecord());
  const set = o.set || {};
  for (const [k, v] of Object.entries(set)) {
    if (!FIELDS.includes(k)) fail(`unknown field "${k}"`);
    if (['balance', 'points', 'flights', 'carried'].includes(k)) r[k] = num(v, k);
    else if (k === 'carriedYear') r[k] = num(v, 'carried year');
    else if (k === 'periodStartMonth') {
      const m = num(v, 'start month');
      if (m != null && (m < 1 || m > 12)) fail('start month must be 1 to 12');
      r[k] = m;
    } else if (['balanceAsOf', 'lastActivity', 'tierExpires', 'pointsAsOf'].includes(k)) {
      if (!validDate(v)) fail(`${k} must be a date like 2026-12-17`);
      r[k] = v || '';
    } else if (k === 'tier') {
      if (v && !tierNames(id).some((t) => t.toLowerCase() === String(v).toLowerCase())) fail(`${PROGRAMS[id].name} tiers are ${tierNames(id).join(', ')}`);
      r[k] = v ? tierNames(id).find((t) => t.toLowerCase() === String(v).toLowerCase()) : '';
    } else if (k === 'batches') {
      if (!Array.isArray(v)) fail('batches must be a list');
      r.batches = v.map((b) => {
        if (!validDate(b.earned, { month: true }) || !b.earned) fail('each batch needs the month it was earned, like 2025-03');
        const out = { earned: b.earned.slice(0, 7), points: num(b.points, 'batch points') ?? 0 };
        if (b.expires) { if (!validDate(b.expires)) fail('batch expiry must be a date like 2028-03-31'); out.expires = b.expires; }
        return out;
      }).sort((a, b) => a.earned.localeCompare(b.earned));
    } else if (k === 'expiring') {
      // What the programme itself says: "1,200 points expire on 31 Mar 2027" (any programme).
      if (!Array.isArray(v)) fail('expiring must be a list');
      r.expiring = v.map((x) => {
        if (!x.date || !validDate(x.date)) fail('each expiring amount needs a date like 2027-03-31');
        return { points: num(x.points, 'expiring points') ?? 0, date: x.date };
      }).filter((x) => x.points > 0).sort((a, b) => a.date.localeCompare(b.date));
    } else if (k === 'card') {
      if (!PROGRAMS[id].card) fail(`${PROGRAMS[id].name} has no co-brand card rule`);
      r.card = v === true || v === 'true' || v === 'yes' || v === 1;
    } else if (k === 'overrides') r.overrides = v && Object.keys(v).length ? v : null;
    else r[k] = v == null ? '' : String(v).trim();
  }
  const at = o.at || today();
  if ('balance' in set && r.balance != null) {
    if (!('balanceAsOf' in set)) r.balanceAsOf = at;
    const day = r.balanceAsOf || at;
    r.history = (r.history || []).filter((h) => h.date !== day);
    r.history.push({ date: day, balance: r.balance });
    r.history.sort((a, b) => a.date.localeCompare(b.date));
    if (r.history.length > 200) r.history = r.history.slice(-200);
  }
  if (('points' in set || 'flights' in set) && !('pointsAsOf' in set)) r.pointsAsOf = at;
  return r;
}

export function describeOp(o) {
  if (o.op === 'addRedemption') return `Redemption: ${Number(o.points || 0).toLocaleString('en-GB')} ${PROGRAMS[o.program]?.name || o.program}${Number(o.revpoints) ? ` + ${Number(o.revpoints).toLocaleString('en-GB')} RevPoints` : ''}${o.route ? `, ${o.route}` : ''}`;
  if (o.op === 'removeRedemption') return 'Remove a redemption';
  if (o.op === 'setRevpoints') return o.balance == null || o.balance === '' ? 'Clear RevPoints' : `RevPoints: ${Number(o.balance).toLocaleString('en-GB')}`;
  if (o.op === 'setLocation') return o.iata ? `Location: ${o.label || o.iata} (${o.iata})` : 'Clear location';
  const p = PROGRAMS[o.program];
  const name = p ? p.name : o.program;
  if (o.op === 'remove') return `Remove ${name}`;
  const set = o.set || {};
  const bits = [];
  if (set.balance != null && set.balance !== '') bits.push(`balance ${Number(set.balance).toLocaleString('en-GB')}`);
  if (set.tier) bits.push(set.tier);
  if (set.points != null && set.points !== '') bits.push(`${set.points} ${p ? p.statusUnit : 'status points'}`);
  if (set.lastActivity) bits.push(`activity ${set.lastActivity}`);
  if (set.batches) bits.push('expiry batches');
  if (set.expiring) bits.push('expiring amounts');
  return `Update ${name}${bits.length ? `: ${bits.join(', ')}` : ''}`;
}

// ---------- redemptions ----------

// What each programme's points are valued in: pence per Avios, US cents per mile, MYR sen per point.
export const CURRENCY_MINOR = { GBP: 'p', USD: '¢', MYR: 'sen', EUR: 'c', HKD: 'HK¢', SGD: 'S¢', AUD: 'A¢' };
export const VALUE_CURRENCY = { bac: 'GBP', qrpc: 'GBP', aerclub: 'GBP', finnair: 'GBP', iberia: 'GBP', mileageplus: 'USD', atmos: 'USD', enrich: 'MYR', cathay: 'USD', eurobonus: 'EUR', scandic: 'EUR', norwegian: 'EUR' };
export const valueCurrency = (id) => VALUE_CURRENCY[id] || 'USD';
export const minorUnit = (cur) => CURRENCY_MINOR[cur] || `${cur} cents`;

// Exchange factor from one currency to another with a rates table like travel-data/fx.json
// ({ base: 'USD', rates: { GBP: 0.78, ... } }). null if either is missing.
export function fxFactor(fx, from, to) {
  if (from === to) return 1;
  const r = fx && fx.rates;
  if (!r || !r[from] || !r[to]) return null;
  return r[to] / r[from];
}

function addRedemption(s, o) {
  if (!PROGRAMS[o.program]) fail(`unknown programme "${o.program}"`);
  if (!o.id) fail('redemption needs an id');
  if ((s.redemptions || []).some((x) => x.id === o.id)) return null; // replayed
  const points = num(o.points, 'points used') ?? 0;
  const revpoints = num(o.revpoints, 'RevPoints used') ?? 0;
  if (!points && !revpoints) fail('enter the points used');
  if (revpoints && !REVPOINTS_TARGETS.includes(o.program)) fail(`RevPoints can't go to ${PROGRAMS[o.program].name}`);
  const price = num(o.price, 'cash price', { int: false });
  if (price == null) fail('enter what the ticket would have cost in cash');
  const surcharge = num(o.surcharge, 'taxes and surcharges', { int: false }) ?? 0;
  const currency = String(o.currency || valueCurrency(o.program)).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) fail('currency must be a 3-letter code like GBP');
  const fx = currency === valueCurrency(o.program) ? 1 : Number(o.fx);
  if (!(fx > 0)) fail(`need an exchange rate from ${currency} to ${valueCurrency(o.program)}`);
  const date = o.date || o.at || today();
  if (!validDate(date) || !date) fail('date must look like 2026-12-17');
  const x = { id: String(o.id), date, program: o.program, points, price, surcharge, currency };
  if (revpoints) { x.revpoints = revpoints; x.revRate = s.revpoints?.rate || 1; }
  if (fx !== 1) x.fx = fx;
  for (const k of ['route', 'cabin', 'note']) if (o[k]) x[k] = String(o[k]).trim();
  if (o.deduct) {
    const d = {};
    const r = s.programs[o.program];
    if (r && r.balance != null && points) {
      d.balance = Math.min(points, r.balance);
      r.balance -= d.balance;
      r.balanceAsOf = date > (r.balanceAsOf || '') ? date : r.balanceAsOf;
      r.history = (r.history || []).filter((h) => h.date !== r.balanceAsOf);
      r.history.push({ date: r.balanceAsOf, balance: r.balance });
      r.history.sort((a, b) => a.date.localeCompare(b.date));
      // Batched programmes spend the oldest points first.
      let left = d.balance;
      for (const b of r.batches || []) { const take = Math.min(left, b.points); b.points -= take; left -= take; }
      if (r.batches) r.batches = r.batches.filter((b) => b.points > 0);
    }
    if (r && PROGRAMS[o.program].expiry.kind === 'inactivity' && date > (r.lastActivity || '')) r.lastActivity = date;
    if (revpoints && s.revpoints) { d.revpoints = Math.min(revpoints, s.revpoints.balance); s.revpoints.balance -= d.revpoints; }
    if (d.balance || d.revpoints) x.deducted = d;
  }
  (s.redemptions = s.redemptions || []).push(x);
  s.redemptions.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  return x;
}

// Value of one redemption: cash saved (price minus taxes/surcharges paid) per point, in the minor
// unit of the programme's value currency (e.g. 1.4 = 1.4p per Avios). RevPoints count as the Avios
// they converted to.
export function redemptionValue(x) {
  const cur = valueCurrency(x.program);
  const pts = x.points + Math.round((x.revpoints || 0) * (x.revRate || 1));
  const saved = (x.price - x.surcharge) * (x.fx || 1);
  return { currency: cur, unit: minorUnit(cur), points: pts, saved, perPoint: pts ? (saved * 100) / pts : 0 };
}

// Average value per point for each programme, plus all Avios together (weighted by points used).
export function valueStats(s) {
  const groups = {};
  const add = (key, label, x, v) => {
    const g = groups[key] || (groups[key] = { key, label, currency: v.currency, unit: v.unit, count: 0, points: 0, saved: 0, surcharge: 0 });
    g.count++; g.points += v.points; g.saved += v.saved; g.surcharge += x.surcharge * (x.fx || 1);
  };
  for (const x of s.redemptions || []) {
    const v = redemptionValue(x);
    add(x.program, PROGRAMS[x.program]?.name || x.program, x, v);
    if (AVIOS.includes(x.program)) add('avios', 'All Avios', x, v);
  }
  const out = Object.values(groups).map((g) => ({ ...g, perPoint: g.points ? (g.saved * 100) / g.points : 0 }));
  const order = [...PROGRAM_IDS, 'avios'];
  return out.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}

export const fmtValue = (v, unit) => `${(Math.round(v * 100) / 100).toLocaleString('en-GB', { maximumFractionDigits: 2 })}${unit === 'p' || unit === '¢' || unit === 'c' ? '' : ' '}${unit}`;

// ---------- calculations ----------

// The qualification window that contains `on`.
export function periodFor(id, r, on = today()) {
  const p = PROGRAMS[id];
  const d = parseDate(on);
  const y = d.getUTCFullYear();
  const kind = (r && r.overrides && r.overrides.periodKind) || p.period.kind;
  if (kind === 'rolling') {
    // trailing: always the 12 months up to today (Norwegian Reward); otherwise up to the tier expiry.
    const end = PROGRAMS[id].period.trailing ? on : r && r.tierExpires && r.tierExpires >= on ? r.tierExpires : addDays(addMonths(on, 12), -1);
    return { start: addDays(addMonths(end, -12), 1), end, rolling: true };
  }
  let startMonth = 1;
  if (kind === 'fiscal') startMonth = p.period.startMonth;
  if (kind === 'anniversary') startMonth = (r && r.periodStartMonth) || 1;
  let start = `${y}-${pad(startMonth)}-01`;
  if (start > on) start = `${y - 1}-${pad(startMonth)}-01`;
  const end = addDays(addMonths(start, 12), -1);
  return { start, end, needsMonth: kind === 'anniversary' && !(r && r.periodStartMonth) };
}

export function tiersFor(id, r, on = today()) {
  const p = PROGRAMS[id];
  const { start } = periodFor(id, r, on);
  let rule = p.rules[0];
  for (const x of p.rules) if (x.from <= start || x.from <= on && p.period.kind === 'rolling') rule = x;
  const ov = r && r.overrides && r.overrides.tiers;
  const tiers = ov && ov.length ? ov : rule.tiers;
  // Co-brand card (Enrich: AmBank Enrich Visa): fewer status points needed, rounded up.
  if (p.card && r && r.card) return tiers.map((t) => ({ ...t, points: Math.ceil(t.points * p.card.factor), card: true }));
  return tiers;
}

export function meets(t, points, flights) {
  const P = points || 0, F = flights || 0;
  if (t.alt && P >= t.alt) return true;
  if (!t.flights) return P >= t.points;
  return t.mode === 'or' ? P >= t.points || F >= t.flights : P >= t.points && F >= t.flights;
}

// Where the member stands this qualification period.
export function statusProgress(id, r, on = today()) {
  const p = PROGRAMS[id];
  const tiers = tiersFor(id, r, on);
  const period = periodFor(id, r, on);
  const points = r?.points || 0, flights = r?.flights || 0;
  // Points entered in an earlier period don't count for this one.
  const stale = r?.pointsAsOf && r.pointsAsOf < period.start && !period.rolling;
  // Points carried forward into this year (Enrich Tier Carry Forward) count toward the tier.
  const carried = p.carryForward && r?.carried && Number(r.carriedYear) === Number(period.start.slice(0, 4)) ? r.carried : 0;
  const P = (stale ? 0 : points) + carried, F = stale ? 0 : flights;
  let earned = p.baseTier;
  for (const t of tiers) if (meets(t, P, F)) earned = t.name;
  const current = r?.tier || p.baseTier;
  const ci = tiers.findIndex((t) => t.name === current);
  const keep = ci >= 0 ? tiers[ci] : null;
  const next = tiers.find((t) => !meets(t, P, F) && tiers.indexOf(t) > Math.max(ci, tiers.findIndex((x) => x.name === earned)));
  const daysLeft = daysBetween(on, period.end);
  const need = (t) => (t ? {
    tier: t.name,
    points: Math.max(0, t.points - P),
    flights: t.flights ? Math.max(0, t.flights - F) : 0,
    mode: t.mode || 'and',
    alt: t.alt ? Math.max(0, t.alt - P) : null,
    met: meets(t, P, F),
    // Flight-count tiers get their own share, for a second bar.
    flightsPct: t.flights ? Math.min(1, F / t.flights) : null,
    pct: t.points ? Math.min(1, P / t.points) : t.flights ? Math.min(1, F / t.flights) : 1,
    target: t,
  } : null);
  // What would carry into next year if the year ended now: points above the tier reached, capped.
  let carryOut = null;
  if (p.carryForward) {
    const t = tiers.filter((x) => P >= x.points).pop();
    carryOut = t ? { points: Math.min(P - t.points, Math.floor(t.points * p.carryForward.cap)), tier: t.name, cap: Math.floor(t.points * p.carryForward.cap) } : { points: 0, tier: null };
  }
  return { period, daysLeft, points: P, flights: F, stale, earned, current, keep: need(keep), next: need(next), tiers, carried, carryOut };
}

// Which miles expire, and when.
export function milesExpiry(id, r, on = today()) {
  const p = PROGRAMS[id];
  const e = p.expiry;
  if (!r) return { kind: e.kind };
  if (e.kind === 'none') return { kind: 'none' };
  if (p.noExpiryTiers && p.noExpiryTiers.includes(r.tier)) return { kind: 'none', reason: `${r.tier} members' points do not expire` };
  // Amounts and dates copied from the programme's own account page win over our own working-out.
  const stated = (r.expiring || []).map((x) => ({ ...x, expires: x.date, days: daysBetween(on, x.date) })).filter((x) => x.days >= 0 && x.points > 0).sort((a, b) => a.date.localeCompare(b.date));
  if (stated.length) {
    const first = stated[0];
    return { kind: 'stated', date: first.date, days: first.days, points: stated.filter((x) => x.date === first.date).reduce((t, x) => t + x.points, 0), batches: stated };
  }
  if (e.kind === 'inactivity') {
    if (!r.lastActivity) return { kind: 'inactivity', unknown: true };
    const date = addMonths(r.lastActivity, e.months);
    return { kind: 'inactivity', date, days: daysBetween(on, date), points: r.balance };
  }
  const batches = (r.batches || []).map((b) => {
    const expires = b.expires || (e.kind === 'fixed' ? endOfMonth(addMonths(`${b.earned}-01`, e.months)) : `${Number(b.earned.slice(0, 4)) + e.years}-12-31`);
    return { ...b, expires, days: daysBetween(on, expires) };
  }).filter((b) => b.days >= 0 && b.points > 0).sort((a, b) => a.expires.localeCompare(b.expires));
  if (!batches.length) return { kind: e.kind, unknown: !(r.batches || []).length, batches };
  const first = batches[0];
  const sameDay = batches.filter((b) => b.expires === first.expires).reduce((t, b) => t + b.points, 0);
  return { kind: e.kind, date: first.expires, days: first.days, points: sameDay, batches };
}

// Things to act on, soonest first. level: 'red' (act now), 'amber' (soon), 'info'.
export function alerts(s, on = today(), { horizon = 180 } = {}) {
  const out = [];
  for (const id of PROGRAM_IDS) {
    const r = s.programs[id];
    if (!r) continue;
    const p = PROGRAMS[id];
    const x = milesExpiry(id, r, on);
    if (x.date && x.days <= horizon) {
      const what = x.kind === 'inactivity' ? `All ${fmt(r.balance)} ${p.unit} expire` : `${fmt(x.points)} ${p.unit} expire`;
      const fix = x.kind === 'inactivity' ? ' unless you earn or spend some before then.' : '.';
      out.push({ program: id, date: x.date, days: x.days, level: x.days <= 60 ? 'red' : 'amber', kind: 'miles', text: `${what} on ${niceDate(x.date)}${fix}` });
    }
    if (x.unknown && x.kind === 'inactivity' && r.balance) out.push({ program: id, date: '', days: 9999, level: 'info', kind: 'setup', text: `Add your last ${p.unit} activity date, or what your account says is expiring, to see when they expire.` });
    if (x.unknown && (x.kind === 'fixed' || x.kind === 'yearEnd') && r.balance) out.push({ program: id, date: '', days: 9999, level: 'info', kind: 'setup', text: `Add when your ${p.unit} were earned, or what your account says is expiring, to see when they expire.` });
    if (r.tierExpires && r.tier && r.tier !== p.baseTier) {
      const d = daysBetween(on, r.tierExpires);
      if (d >= 0 && d <= 120) out.push({ program: id, date: r.tierExpires, days: d, level: d <= 45 ? 'red' : 'amber', kind: 'tier', text: `${r.tier} status ends on ${niceDate(r.tierExpires)}.` });
    }
    const st = statusProgress(id, r, on);
    if (st.keep && !st.keep.met && st.daysLeft <= 120) {
      out.push({ program: id, date: st.period.end, days: st.daysLeft, level: st.daysLeft <= 45 ? 'red' : 'amber', kind: 'status', text: `${needText(id, st.keep)} by ${niceDate(st.period.end)} to keep ${st.keep.tier}.` });
    } else if (st.next && st.daysLeft <= 90 && st.next.pct >= 0.75) {
      out.push({ program: id, date: st.period.end, days: st.daysLeft, level: 'info', kind: 'status', text: `Close to ${st.next.tier}: ${needText(id, st.next)} by ${niceDate(st.period.end)}.` });
    }
    if (r.balanceAsOf && daysBetween(r.balanceAsOf, on) > 120) out.push({ program: id, date: '', days: 9998, level: 'info', kind: 'stale', text: `Balance last updated ${niceDate(r.balanceAsOf)}.` });
  }
  return out.sort((a, b) => a.days - b.days);
}

export function needText(id, n) {
  const p = PROGRAMS[id];
  const pts = `${fmt(n.points)} more ${p.statusUnit}`;
  if (n.met) return 'Done';
  let t = pts;
  if (n.flights) t = n.mode === 'or' ? `${pts} or ${n.flights} more ${p.flightsUnit}` : n.points ? `${pts} and ${n.flights} more ${p.flightsUnit}` : `${n.flights} more ${p.flightsUnit}`;
  if (n.alt != null && n.flights) t += ` (or ${fmt(n.alt)} more ${p.statusUnit} alone)`;
  return t;
}

// Days until each tracked program's next miles expire (for redemption ideas).
export function expiringDays(s, on = today()) {
  const out = {};
  for (const id of Object.keys(s.programs)) { const x = milesExpiry(id, s.programs[id], on); if (x.date) out[id] = x.days; }
  return out;
}

// "2,300 Avios + 1,200 RevPoints converted" style text for a balance.
export function withRev(s, program, own, unit) {
  const rev = s.revpoints && REVPOINTS_TARGETS.includes(program) ? Math.floor(s.revpoints.balance * (s.revpoints.rate || 1)) : 0;
  return rev ? `${fmt(own)} ${unit} + ${fmt(rev)} RevPoints converted` : `${fmt(own)} ${unit}`;
}

export const fmt = (n) => (n == null ? '–' : Number(n).toLocaleString('en-GB'));

export function totals(s) {
  const buckets = {};
  for (const [k, b] of Object.entries(AVIOS_BUCKETS)) buckets[k] = b.programs.reduce((t, id) => t + (s.programs[id]?.balance || 0), 0);
  const rev = s.revpoints ? Math.floor(s.revpoints.balance * (s.revpoints.rate || 1)) : 0;
  return { avios: Object.values(buckets).reduce((a, b) => a + b, 0), buckets, revpoints: s.revpoints?.balance || 0, revConverted: rev, programs: Object.keys(s.programs).length };
}
