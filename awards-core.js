// Award redemption estimates: airports, regions, award charts and recommendations.
// Shared by the dashboard (miles-app/awards-core.js) and the CLI (miles-data/tools/awards-core.mjs).
// Keep both copies identical. The award tables themselves are data: miles-data/awards.json.

export const CABINS = ['Y', 'W', 'J', 'F'];
export const CABIN_NAME = { Y: 'Economy', W: 'Premium economy', J: 'Business', F: 'First' };
// Which balance pays for a chart: BA and Qatar Avios stand alone; Aer Lingus, Finnair and Iberia
// Avios are one pool (free transfers between them). Every other program is its own bucket.
export const POOL = ['aerclub', 'finnair', 'iberia'];
export const bucketOf = (program) => (POOL.includes(program) ? 'pool' : program);

// ---------- airports ----------

// airports.json: { fields: [iata, name, city, country, continent, lat, lng, large], airports: [[...]] }
export function loadAirports(json) {
  const j = typeof json === 'string' ? JSON.parse(json) : json;
  const list = j.airports.map(([iata, name, city, country, continent, lat, lng, large]) => ({ iata, name, city, country, continent, lat, lng, large: !!large }));
  const byIata = new Map(list.map((a) => [a.iata, a]));
  return { list, byIata, large: list.filter((a) => a.large) };
}

// Everyday names for a few cities, so "I'm in KL" works.
const NICKNAMES = {
  kl: 'KUL', 'kuala lumpur': 'KUL', nyc: 'JFK', 'new york': 'JFK', la: 'LAX', 'los angeles': 'LAX', sf: 'SFO', 'san francisco': 'SFO',
  hk: 'HKG', 'hong kong': 'HKG', london: 'LHR', paris: 'CDG', tokyo: 'HND', osaka: 'KIX', seoul: 'ICN', singapore: 'SIN', bangkok: 'BKK',
  sydney: 'SYD', melbourne: 'MEL', auckland: 'AKL', dubai: 'DXB', doha: 'DOH', dublin: 'DUB', oslo: 'OSL', stockholm: 'ARN', copenhagen: 'CPH',
  chicago: 'ORD', seattle: 'SEA', washington: 'IAD', boston: 'BOS', vancouver: 'YVR', toronto: 'YYZ', beijing: 'PEK', shanghai: 'PVG', taipei: 'TPE',
  penang: 'PEN', 'kota kinabalu': 'BKI', kuching: 'KCH', jakarta: 'CGK', bali: 'DPS', manila: 'MNL', delhi: 'DEL', mumbai: 'BOM', zurich: 'ZRH',
  rome: 'FCO', milan: 'MXP', madrid: 'MAD', barcelona: 'BCN', amsterdam: 'AMS', frankfurt: 'FRA', munich: 'MUC', athens: 'ATH', honolulu: 'HNL',
  edinburgh: 'EDI', glasgow: 'GLA', aberdeen: 'ABZ', inverness: 'INV', helsinki: 'HEL', manchester: 'MAN', lisbon: 'LIS',
  christchurch: 'CHC', wellington: 'WLG', queenstown: 'ZQN', perth: 'PER', brisbane: 'BNE',
};

// A friendly name for an airport's city ("Kuala Lumpur" for KUL, not "Sepang").
export function placeName(a) {
  const nick = Object.entries(NICKNAMES).find(([k, v]) => v === a.iata && k.length > 3);
  return nick ? nick[0].replace(/\b\w/g, (c) => c.toUpperCase()) : a.city || a.name;
}

// Find airports for "KL", "KUL", "Auckland", "Heathrow". Best match first.
export function searchAirports(ap, q, limit = 8) {
  const k = String(q || '').trim().toLowerCase();
  if (!k) return [];
  const out = [];
  const add = (a) => { if (a && !out.includes(a)) out.push(a); };
  if (NICKNAMES[k]) add(ap.byIata.get(NICKNAMES[k]));
  if (k.length === 3) add(ap.byIata.get(k.toUpperCase()));
  const score = (a) => {
    const city = (a.city || '').toLowerCase(), name = a.name.toLowerCase();
    if (city === k) return 0;
    if (city.startsWith(k)) return 1;
    if (name.startsWith(k)) return 2;
    if (name.includes(k) || city.includes(k)) return 3;
    return 9;
  };
  const hits = ap.list.map((a) => [score(a), a]).filter(([s]) => s < 9).sort((x, y) => x[0] - y[0] || y[1].large - x[1].large);
  for (const [, a] of hits) add(a);
  return out.slice(0, limit);
}

// Great-circle distance in statute miles (what award charts use).
export function miles(a, b) {
  const R = 3958.8, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}
const km = (a, b) => miles(a, b) * 1.609344;

// ---------- regions ----------

const ME = new Set(['AE', 'SA', 'QA', 'BH', 'KW', 'OM', 'IL', 'JO', 'LB', 'SY', 'IQ', 'IR', 'YE', 'PS']);
const AF_NORTH = new Set(['MA', 'DZ', 'TN', 'LY', 'EG', 'SD', 'EH']);
const CENTRAL_AMERICA = new Set(['MX', 'BZ', 'GT', 'SV', 'HN', 'NI', 'CR', 'PA']);
const SA_NORTH = new Set(['CO', 'VE', 'EC', 'PE', 'GY', 'SR', 'GF']);
const ASIA_NORTH = new Set(['JP', 'KR', 'KP', 'CN', 'HK', 'MO', 'TW', 'MN']);
const ASIA_CENTRAL = new Set(['IN', 'PK', 'LK', 'NP', 'BD', 'MV', 'BT', 'AF', 'KZ', 'UZ', 'TM', 'KG', 'TJ']);
const SEA = new Set(['TH', 'MY', 'SG', 'ID', 'PH', 'VN', 'KH', 'LA', 'MM', 'BN', 'TL']);

// One detailed region per airport; each chart maps it to its own regions.
export function regionOf(a) {
  const c = a.country;
  if (ME.has(c)) return 'ME';
  if (c === 'US') return a.lng < -140 ? (a.lat > 50 ? 'US_ALASKA' : 'US_HAWAII') : 'US';
  if (c === 'CA') return 'CA';
  if (CENTRAL_AMERICA.has(c)) return 'CENTRAL_AMERICA';
  if (a.continent === 'NA') return 'CARIB';
  if (a.continent === 'SA') return SA_NORTH.has(c) ? 'SA_NORTH' : 'SA_SOUTH';
  if (a.continent === 'AF') return AF_NORTH.has(c) ? 'AF_NORTH' : 'AF';
  if (a.continent === 'EU') return 'EU';
  if (a.continent === 'OC') return 'OC';
  if (ASIA_NORTH.has(c)) return 'ASIA_NORTH';
  if (ASIA_CENTRAL.has(c)) return 'ASIA_CENTRAL';
  if (SEA.has(c)) return 'ASIA_SOUTH';
  return a.continent === 'AS' ? 'ASIA_CENTRAL' : 'OTHER';
}
const broad = (r) => ({ US: 'NA', US_ALASKA: 'NA', US_HAWAII: 'NA', CA: 'NA', CENTRAL_AMERICA: 'NA', CARIB: 'NA', SA_NORTH: 'SA', SA_SOUTH: 'SA', AF_NORTH: 'AF', AF: 'AF', EU: 'EU', ME: 'ME', OC: 'OC', ASIA_NORTH: 'AS', ASIA_CENTRAL: 'AS', ASIA_SOUTH: 'AS' }[r] || 'OTHER');
const atmosZone = (r) => (['ASIA_NORTH', 'ASIA_CENTRAL', 'ASIA_SOUTH', 'OC', 'US_HAWAII'].includes(r) ? 'APAC' : ['EU', 'ME', 'AF', 'AF_NORTH'].includes(r) ? 'EMEA' : 'AMERICAS');
const unitedRegion = (r) => ({ US_ALASKA: 'CA', CA: 'CA', CARIB: 'CARIB', CENTRAL_AMERICA: 'CENTRAL_AMERICA', SA_NORTH: 'SA_NORTH', SA_SOUTH: 'SA_SOUTH', EU: 'EU', ME: 'ME', AF_NORTH: 'AF_NORTH', AF: 'AF', ASIA_CENTRAL: 'ASIA_CENTRAL', ASIA_NORTH: 'ASIA_NORTH', ASIA_SOUTH: 'ASIA_SOUTH', OC: 'OC', US_HAWAII: 'OC' }[r] || null);
const sasRegion = (r) => ({ US: 'NA', US_ALASKA: 'NA', US_HAWAII: 'NA', CA: 'NA', CENTRAL_AMERICA: 'CENTRAL_AMERICA', CARIB: 'CARIB', SA_NORTH: 'SA', SA_SOUTH: 'SA', EU: 'EU', ME: 'ME', AF_NORTH: 'AF_NORTH', AF: 'AF', ASIA_NORTH: 'ASIA', ASIA_CENTRAL: 'ASIA', ASIA_SOUTH: 'SEA', OC: 'OC' }[r] || null);

// ---------- quotes ----------

function band(bands, dist, split) {
  for (const b of bands) {
    if (dist > b.max) continue;
    if (b.type && split) { if ((dist <= split) !== (b.type === 1)) continue; }
    return b;
  }
  return null;
}
function prices(row) {
  if (!row) return null;
  const out = {};
  for (const c of CABINS) if (row[c]) out[c] = row[c];
  return Object.keys(out).length ? out : null;
}
function addPrices(a, b) {
  if (!a || !b) return null;
  const out = {};
  for (const c of CABINS) if (a[c] && b[c]) out[c] = a[c] + b[c];
  return Object.keys(out).length ? out : null;
}
const scale = (p, f) => { if (!p || f === 1) return p; const o = {}; for (const [k, v] of Object.entries(p)) o[k] = Math.round(v * f); return o; };

// One-way price for one chart between two airports, or null if the chart doesn't cover it.
// Returns { prices: {Y,W,J,F}, distance, via, note }.
export function quote(chart, from, to, ap, byId = {}) {
  if (!from || !to || from.iata === to.iata) return null;
  // scope: both ends must be in these broad regions (e.g. Aer Lingus only flies Europe and North America)
  if (chart.scope && !(chart.scope.includes(broad(regionOf(from))) && chart.scope.includes(broad(regionOf(to))))) return null;
  // bigAirports: both ends must be big airports (charts for airline networks that skip small regional fields)
  if (chart.bigAirports && !(from.large && to.large)) return null;
  // touchCountries: one end must be in one of these countries (where the airlines on this chart are based)
  if (chart.touchCountries && !(chart.touchCountries.includes(from.country) || chart.touchCountries.includes(to.country))) return null;
  const direct = miles(from, to);
  const sensible = (via) => via <= direct * 1.5 + 300; // don't route through a hub on the other side of the world
  if (chart.type === 'distance') {
    const hub = chart.hubs && chart.hubs.map((h) => ap.byIata.get(h)).find(Boolean);
    const viaHub = hub && from.iata !== hub.iata && to.iata !== hub.iata ? hub : null;
    if (viaHub && !sensible(miles(from, viaHub) + miles(viaHub, to))) return null;
    if (viaHub && chart.perSegment) {
      const p = addPrices(prices(band(chart.bands, miles(from, viaHub), chart.shortSplit)), prices(band(chart.bands, miles(viaHub, to), chart.shortSplit)));
      return p && { prices: p, distance: miles(from, viaHub) + miles(viaHub, to), via: viaHub.iata };
    }
    const dist = viaHub ? miles(from, viaHub) + miles(viaHub, to) : direct;
    const p = prices(band(chart.bands, dist, chart.shortSplit));
    return p && { prices: p, distance: dist, via: viaHub ? viaHub.iata : null, note: chart.perSegment ? 'nonstop price; a connection costs two awards' : null };
  }
  if (chart.type === 'zones') {
    // Prices from a hub by destination zone; a zone matches countries or detailed regions.
    const hub = ap.byIata.get(chart.hub);
    const zone = (a) => chart.zones.find((z) => (z.airports || []).includes(a.iata) || (z.countries || []).includes(a.country) || (z.regions || []).includes(regionOf(a)));
    const leg = (a) => { const z = zone(a); return z ? prices(z) : null; };
    if (from.iata === hub.iata) { const p = leg(to); return p && { prices: p, distance: direct, via: null }; }
    if (to.iata === hub.iata) { const p = leg(from); return p && { prices: p, distance: direct, via: null }; }
    // Connections pay for each flight, except flights in a connectFree zone (Finnair zone 1), which
    // add nothing; if both flights are in it, one zone price is charged. A free connection is worth
    // showing even when the detour through the hub is long.
    const zf = zone(from), zt = zone(to);
    if (!zf || !zt) return null;
    if (!(zf.connectFree || zt.connectFree) && !sensible(miles(from, hub) + miles(hub, to))) return null;
    let p, note;
    if (zf.connectFree && zt.connectFree) { p = prices(zf); note = `through ${hub.iata}, one ${zf.name} price`; }
    else if (zf.connectFree || zt.connectFree) { p = prices(zf.connectFree ? zt : zf); note = `through ${hub.iata}; the ${(zf.connectFree ? from : to).iata} flight adds no points`; }
    else { p = addPrices(prices(zf), prices(zt)); note = `two awards through ${hub.iata}`; }
    return p && { prices: p, distance: miles(from, hub) + miles(hub, to), via: hub.iata, note };
  }
  if (chart.type === 'pairZones') {
    // Prices by which groups the two ends are in (SAS: domestic, within Nordic+, Nordic+ to Europe...).
    // groups: { name: { countries, regions } }; rules (first match wins): { a, b, sameCountry, prices }.
    const inG = (ap1, g) => { const d = chart.groups[g]; return !!d && ((d.countries || []).includes(ap1.country) || (d.regions || []).includes(regionOf(ap1)) || (d.broad || []).includes(broad(regionOf(ap1)))); };
    const r = chart.rules.find((x) => (!x.sameCountry || from.country === to.country) && ((inG(from, x.a) && inG(to, x.b)) || (inG(from, x.b) && inG(to, x.a))));
    return r ? { prices: prices(r), distance: direct, via: null, note: r.name || null } : null;
  }
  if (chart.type === 'flat') {
    if (!(chart.countries.includes(from.country) && chart.countries.includes(to.country))) return null;
    return { prices: prices(chart.prices), distance: direct, via: null, note: chart.flatNote || null };
  }
  if (chart.type === 'regionDistance') {
    // via: a partner that connects through its hub (Icelandair KEF, Condor FRA), priced on the
    // cumulative distance flown; `zone` fixes which regional chart, `cabins` limits what's sold.
    if (chart.via) {
      const hub = ap.byIata.get(chart.via);
      const dist = from.iata === hub.iata || to.iata === hub.iata ? direct : miles(from, hub) + miles(hub, to);
      if (from.iata !== hub.iata && to.iata !== hub.iata && !sensible(dist)) return null;
      const row = band(chart.charts[chart.zone || 'EMEA'], dist, null);
      const p = row && prices(Object.fromEntries(Object.entries(row).filter(([k]) => k === 'max' || !chart.cabins || chart.cabins.includes(k))));
      return p && { prices: p, distance: dist, via: from.iata === hub.iata || to.iata === hub.iata ? null : hub.iata };
    }
    const z = [atmosZone(regionOf(from)), atmosZone(regionOf(to))];
    const zone = z.includes('APAC') ? 'APAC' : z.includes('EMEA') ? 'EMEA' : 'AMERICAS';
    const p = prices(band(chart.charts[zone], direct, null));
    return p && { prices: p, distance: direct, via: null };
  }
  if (chart.type === 'region') {
    const hub = ap.byIata.get(chart.hubs[0]);
    const leg = (a) => prices(chart.regions[broad(regionOf(a))]);
    if (from.iata === hub.iata) { const p = leg(to); return p && { prices: p, distance: direct, via: null }; }
    if (to.iata === hub.iata) { const p = leg(from); return p && { prices: p, distance: direct, via: null }; }
    if (!sensible(miles(from, hub) + miles(hub, to))) return null;
    const dist = miles(from, hub) + miles(hub, to);
    // through: journeys via the hub are one award, not two. A published price for the pair wins
    // (matched either way round); otherwise the two legs added up and scaled by `factor`.
    const t = chart.through;
    if (t) {
      const hit = (x, y) => (t.prices || []).find((e) => (e.from || []).includes(broad(regionOf(x))) && ((e.airports || []).includes(y.iata) || (!e.airports && (e.to || []).includes(broad(regionOf(y))))));
      const e = hit(from, to) || hit(to, from);
      if (e) return { prices: prices(e), distance: dist, via: hub.iata, note: `one award through ${hub.iata}` };
      const sum = addPrices(leg(from), leg(to));
      if (!sum) return null;
      const p = {};
      for (const [c, v] of Object.entries(sum)) p[c] = Math.round((v * (t.factor || 1)) / 500) * 500;
      return { prices: p, distance: dist, via: hub.iata, note: `one award through ${hub.iata}, estimated` };
    }
    const p = addPrices(leg(from), leg(to));
    return p && { prices: p, distance: dist, via: hub.iata, note: 'two legs through the hub, estimated' };
  }
  if (chart.type === 'fromRegion') {
    if (chart.id.startsWith('mileageplus')) {
      const rf = regionOf(from), rt = regionOf(to);
      const other = rf === 'US' ? rt : rt === 'US' ? rf : null;
      if (!other || other === 'US') return null;
      const r = unitedRegion(other);
      const p = r && prices(chart.regions[r]);
      return p && { prices: p, distance: direct, via: null };
    }
    const rf = sasRegion(regionOf(from)), rt = sasRegion(regionOf(to));
    for (const o of Object.keys(chart.byOrigin)) {
      const other = rf === o ? rt : rt === o ? rf : null;
      if (!other) continue;
      const p = prices(chart.byOrigin[o][other]);
      if (p) return { prices: scale(p, chart.oneWayFactor || 1), distance: direct, via: null };
    }
    return null;
  }
  if (chart.type === 'route') {
    // aliases: a nearby airport the airline doesn't serve maps to one it does (Osaka Itami -> Kansai).
    const al = chart.aliases || {};
    const alias = (a) => (al[a.iata] && !chart.routes[a.iata] ? ap.byIata.get(al[a.iata]) || a : a);
    const f0 = from, t0 = to;
    from = alias(from); to = alias(to);
    const swapNote = [f0, t0].filter((a, i) => a !== [from, to][i]).map((a) => `fly ${a === f0 ? 'from' : 'into'} ${(a === f0 ? from : to).iata}`).join(', ');
    if (swapNote) { const q = quote({ ...chart, aliases: null }, from, to, ap, byId); return q && { ...q, note: [swapNote, q.note].filter(Boolean).join('; ') }; }
    const r = chart.routes;
    // feeder: another chart can price the flight to the hub (Enrich: MH Saver KUL-SIN, then Singapore
    // Airlines beyond). The cheaper of that and this chart's own price for the leg is used, per cabin.
    if (chart.feeder && byId[chart.feeder] && from.iata !== chart.hub && to.iata !== chart.hub) {
      const hub = ap.byIata.get(chart.hub);
      const legOf = (a) => {
        const own = r[a.iata] ? prices(r[a.iata]) : null;
        const fq = quote(byId[chart.feeder], a, hub, ap, byId);
        const f = fq && fq.prices;
        if (!own && !f) return null;
        const out = {}; const used = {};
        for (const c of CABINS) { const x = own && own[c], y = f && f[c]; if (x || y) { out[c] = Math.min(x || Infinity, y || Infinity); used[c] = y && (!x || y < x); } }
        return { p: out, viaFeeder: Object.values(used).some(Boolean) };
      };
      let best = null;
      for (const [near, far] of [[from, to], [to, from]]) {
        if (!r[far.iata] || miles(hub, far) < miles(hub, near)) continue; // the long flight is the one from the hub
        const nl = legOf(near);
        if (!nl || !sensible(miles(near, hub) + miles(hub, far))) continue;
        const p = addPrices(nl.p, prices(r[far.iata]));
        if (!p) continue;
        const tot = Math.min(...Object.values(p));
        if (!best || tot < best.tot) best = { tot, p, near, nl, far };
      }
      if (best) return { prices: best.p, distance: miles(best.near, hub) + miles(hub, best.far), via: chart.hub, note: best.nl.viaFeeder ? `${best.near.iata}-${chart.hub} on the cheaper of ${chart.feederLabel || 'the feeder airline'} or this table, then ${chart.bookWith || 'this airline'}` : `two legs through ${chart.hub}` };
    }
    if (from.iata === chart.hub && r[to.iata]) return { prices: prices(r[to.iata]), distance: direct, via: null };
    if (to.iata === chart.hub && r[from.iata]) return { prices: prices(r[from.iata]), distance: direct, via: null };
    if (r[from.iata] && r[to.iata]) {
      const h = ap.byIata.get(chart.hub);
      if (!sensible(miles(from, h) + miles(h, to))) return null;
      return { prices: addPrices(prices(r[from.iata]), prices(r[to.iata])), distance: miles(from, h) + miles(h, to), via: chart.hub, note: 'two legs through Kuala Lumpur, estimated' };
    }
    return null;
  }
  return null;
}

// What the user can spend on a chart: its program's balance, or the whole pool for the Aer Lingus /
// Finnair / Iberia Avios pool.
export function spendable(milesState, program) {
  const bal = (id) => milesState.programs[id]?.balance || 0;
  const rp = milesState.revpoints;
  // RevPoints can top up BA, Qatar or the Aer Lingus / Finnair / Iberia pool (one at a time).
  const rev = rp && ['bac', 'qrpc', ...POOL].includes(program) ? Math.floor(rp.balance * (rp.rate || 1)) : 0;
  const own = POOL.includes(program) ? POOL.reduce((t, id) => t + bal(id), 0) : bal(program);
  return { points: own + rev, own: bal(program), bucketOwn: own, rev, pooled: POOL.includes(program) && own > bal(program) };
}

// Every chart's price between two airports, with whether the balance covers it.
export function quotesBetween(awards, milesState, from, to, ap) {
  const out = [];
  const byId = Object.fromEntries(awards.charts.map((c) => [c.id, c]));
  for (const chart of awards.charts) {
    // unless: skip this chart where a more specific one prices the route (BA partners vs BA short-haul).
    if ((chart.unless || []).some((id) => byId[id] && quote(byId[id], from, to, ap, byId))) continue;
    const q = quote(chart, from, to, ap, byId);
    if (!q) continue;
    const s = spendable(milesState, chart.program);
    for (const cabin of CABINS) {
      const cost = q.prices[cabin];
      if (!cost) continue;
      // Variable (dynamic) pricing: the chart price is a floor, so add a buffer on top of it.
      const dyn = chart.dynamic || null;
      const buffer = dyn ? Math.ceil((cost * (dyn.buffer || 0.25)) / 100) * 100 : 0;
      const need = cost + buffer;
      out.push({ chart: chart.id, program: chart.program, bucket: bucketOf(chart.program), bookWith: chart.bookWith || null, label: chart.label, cabin, cost, buffer, need, returnCost: cost * 2, returnBuffer: buffer * 2, returnNeed: need * 2, dynamic: dyn ? { url: dyn.url || null, note: dyn.note || null, buffer: dyn.buffer || 0.25, label: dyn.label || 'variable pricing' } : null, distance: q.distance, via: q.via, note: q.note || null, confidence: chart.confidence, have: s.points, own: s.own, pooled: s.pooled && need > s.own, rev: Math.max(0, Math.min(s.rev, need - s.bucketOwn)), bucketOwn: s.bucketOwn, revAvail: s.rev, baseEnough: s.points >= cost, enough: s.points >= need, enoughReturn: s.points >= need * 2, short: Math.max(0, need - s.points) });
    }
  }
  // The Avios pool shows only its cheapest itinerary per cabin across Aer Lingus, Finnair and Iberia.
  const cheapestPool = {};
  for (const q of out) if (q.bucket === 'pool' && (!cheapestPool[q.cabin] || q.need < cheapestPool[q.cabin].need)) cheapestPool[q.cabin] = q;
  return out.filter((q) => q.bucket !== 'pool' || cheapestPool[q.cabin] === q)
    .sort((a, b) => CABINS.indexOf(a.cabin) - CABINS.indexOf(b.cabin) || a.need / Math.max(1, a.have) - b.need / Math.max(1, b.have));
}

// How far a balance gets toward one option: own points first, then RevPoints.
// The target is the price plus any variable-pricing buffer. { own, rev } are shares of that target
// (0..1), pct = both together, base = where the chart price ends (1 when there is no buffer).
export function progressOf(q, mult = 1) {
  const cost = q.cost * mult, buffer = (q.buffer || 0) * mult, total = cost + buffer;
  if (!total) return { own: 0, rev: 0, pct: 0, revUsed: 0, base: 1, have: 0, cost, buffer };
  const own = Math.min(q.bucketOwn ?? q.have, total);
  const revUsed = Math.min(q.revAvail || 0, total - own);
  return { own: own / total, rev: revUsed / total, pct: (own + revUsed) / total, revUsed, base: cost / total, have: own + revUsed, cost, buffer };
}

// ---------- clusters of saved places ----------

// Groups saved travel places by their nearest big airport.
export function clusters(items, ap, { exclude = null, maxKm = 300 } = {}) {
  const groups = new Map();
  for (const it of items) {
    const lat = it.location?.lat, lng = it.location?.lng;
    if (lat == null || lng == null) continue;
    const p = { lat, lng };
    let best = null, bestKm = Infinity;
    for (const a of ap.large) { const d = km(p, a); if (d < bestKm) { bestKm = d; best = a; } }
    if (bestKm > maxKm) {
      for (const a of ap.list) { const d = km(p, a); if (d < bestKm) { bestKm = d; best = a; } }
      if (bestKm > maxKm) continue;
    }
    if (exclude && km(p, exclude) < 150) continue;
    if (!groups.has(best.iata)) groups.set(best.iata, { airport: best, items: [] });
    groups.get(best.iata).items.push(it);
  }
  return [...groups.values()].sort((a, b) => b.items.length - a.items.length);
}

// Redemption ideas from where the user is to each cluster of saved places.
// expiring: { program: daysUntilMilesExpire } puts programs whose miles expire within 6 months first.
// sort: 'closest' (default) ranks places by how close a balance is to covering the cheapest option
//   (share of the balance it needs: under 1 = affordable now; smaller = more comfortably),
//   'places' ranks by how many saved places are around that airport.
// trip: 'oneway' or 'return' (prices doubled for the ranking).
export function recommend({ awards, milesState, ap, items, trips = [], origin, limit = 12, cabins = CABINS, expiring = {}, sort = 'closest', trip = 'oneway' }) {
  if (!origin) return [];
  const cl = clusters(items, ap, { exclude: origin });
  const out = [];
  for (const c of cl) {
    const quotes = quotesBetween(awards, milesState, origin, c.airport, ap).filter((q) => cabins.includes(q.cabin));
    const affordable = quotes.filter((q) => q.enough);
    // Up to 3 affordable options per cabin, one per balance (the Avios pool shows only its cheapest
    // itinerary across Aer Lingus, Finnair and Iberia): miles expiring soon first, then the
    // option that uses the smallest share of a balance.
    const soon = (q) => (POOL.includes(q.program) ? POOL.some((id) => expiring[id] != null && expiring[id] <= 180) : expiring[q.program] != null && expiring[q.program] <= 180) ? 0 : 1;
    const best = {};
    const picks = [];
    for (const cabin of CABINS) {
      const seen = new Set();
      const opts = affordable.filter((q) => q.cabin === cabin).sort((a, b) => soon(a) - soon(b) || a.need / Math.max(1, a.have) - b.need / Math.max(1, b.have)).filter((q) => !seen.has(q.bucket) && seen.add(q.bucket)).slice(0, 3);
      if (opts.length) { best[cabin] = opts[0]; picks.push(...opts); }
    }
    // Closest option you can't afford yet: prefer balances you actually hold.
    const nearest = affordable.length ? null : quotes.slice().sort((a, b) => (b.have > 0) - (a.have > 0) || a.short / Math.max(1, a.need) - b.short / Math.max(1, b.need))[0] || null;
    const ids = new Set(c.items.map((i) => i.id));
    const tripNames = trips.filter((t) => (t.items || []).some((x) => ids.has(x.id || x))).map((t) => t.name);
    const types = {};
    for (const i of c.items) types[i.type] = (types[i.type] || 0) + 1;
    const mult = trip === 'return' ? 2 : 1;
    // Closest option: the smallest cost as a share of its balance (own points + RevPoints it can use).
    let closest = null, closeness = Infinity;
    for (const q of quotes) { const r = q.have > 0 ? (q.need * mult) / q.have : Infinity; if (r < closeness) { closeness = r; closest = q; } }
    const progress = closest ? progressOf(closest, mult) : null;
    out.push({ airport: c.airport, distance: miles(origin, c.airport), count: c.items.length, closeness, closest, progress, sample: c.items.slice(0, 6).map((i) => i.name), types, trips: tripNames, best, picks, affordable, nearest, quotes });
  }
  if (sort === 'places') out.sort((a, b) => b.count - a.count || a.closeness - b.closeness);
  else out.sort((a, b) => a.closeness - b.closeness || b.count - a.count);
  return out.slice(0, limit);
}

// Days since the award tables were checked, for the "refresh due" hint.
export function tablesAge(awards, today) {
  const d = (s) => Date.parse(`${s}T00:00:00Z`);
  return Math.round((d(today) - d(awards.checked)) / 86400000);
}
