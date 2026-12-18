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
    // groups: { name: { airports, countries, regions, broad, except (airports), exceptCountries } }; rules (first match wins): { a, b, sameCountry, prices }.
    const inG = (ap1, g) => { const d = chart.groups[g]; return !!d && !(d.except || []).includes(ap1.iata) && !(d.exceptCountries || []).includes(ap1.country) && ((d.airports || []).includes(ap1.iata) || (d.countries || []).includes(ap1.country) || (d.regions || []).includes(regionOf(ap1)) || (d.broad || []).includes(broad(regionOf(ap1)))); };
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

// ---------- route networks: find real routings first, then price them ----------

// networks.json (miles-data, built by tools/build-networks.mjs): the nonstop routes each airline
// flies. Award charts list the airlines they can book in `carriers`. Adds the network's airports
// that airports.json lacks to `ap`, so they can be routed through.
export function loadNetworks(json, ap) {
  const n = typeof json === 'string' ? JSON.parse(json) : json;
  for (const [iata, [name, city, country, continent, lat, lng]] of Object.entries(n.airports || {})) {
    if (!ap.byIata.has(iata)) { const a = { iata, name, city, country, continent, lat, lng, large: false }; ap.byIata.set(iata, a); ap.list.push(a); }
  }
  const adj = new Map();
  const add = (x, y, c) => { let m = adj.get(x); if (!m) adj.set(x, (m = new Map())); let s = m.get(y); if (!s) m.set(y, (s = new Set())); s.add(c); };
  for (const [c, by] of Object.entries(n.routes || {})) for (const [h, list] of Object.entries(by)) for (const o of list.split(' ')) { add(h, o, c); add(o, h, c); }
  return { carriers: n.carriers || {}, adj, built: n.built, cache: new Map() };
}
export const servedBy = (net, a, b) => [...(net.adj.get(a)?.get(b) || [])];

// Real routings between two airports: nonstop, one stop, two stops, using only flights some
// airline in networks.json flies. Each routing: { pts: [airports], legs: [[carriers]], distance }.
// Long detours are dropped, but generously, so free connections (Finnair via Helsinki) still show.
export function findRoutings(net, ap, from, to, { maxLegs = 3, limit = 40 } = {}) {
  const nb = (x) => net.adj.get(x.iata) || new Map();
  const A = (i) => ap.byIata.get(i);
  const D = miles(from, to);
  const out = [];
  const push = (pts) => {
    const legs = [];
    let dist = 0;
    for (let i = 1; i < pts.length; i++) { legs.push([...net.adj.get(pts[i - 1].iata).get(pts[i].iata)]); dist += miles(pts[i - 1], pts[i]); }
    out.push({ pts, legs, distance: dist });
  };
  const nf = nb(from);
  if (nf.has(to.iata)) push([from, to]);
  const deg = (x) => (net.adj.get(x)?.size || 0);
  const one = [];
  for (const h of nf.keys()) {
    if (h === to.iata || !net.adj.get(h)?.has(to.iata)) continue;
    const a = A(h);
    if (a && miles(from, a) + miles(a, to) <= D * 1.6 + 500) one.push([from, a, to]);
  }
  one.sort((x, y) => miles(x[0], x[1]) + miles(x[1], x[2]) - (miles(y[0], y[1]) + miles(y[1], y[2])));
  one.slice(0, limit).forEach(push);
  if (maxLegs >= 3) {
    // Two stops: only through busy airports (30+ routes in the network), shortest first.
    const nt = nb(to);
    const two = [];
    for (const h1 of nf.keys()) {
      if (h1 === to.iata || deg(h1) < 30) continue;
      const a1 = A(h1); if (!a1) continue;
      const d1 = miles(from, a1);
      if (d1 > D * 1.4 + 400) continue;
      const n1 = net.adj.get(h1);
      for (const h2 of nt.keys()) {
        if (h2 === from.iata || h2 === h1 || deg(h2) < 30 || !n1.has(h2)) continue;
        const a2 = A(h2); if (!a2) continue;
        const d = d1 + miles(a1, a2) + miles(a2, to);
        if (d <= D * 1.4 + 400) two.push([d, [from, a1, a2, to]]);
      }
    }
    two.sort((x, y) => x[0] - y[0]).slice(0, limit).forEach(([, p]) => push(p));
  }
  return out;
}

// Ends of a chart's coverage (shared with quote()).
function fits(chart, from, to) {
  if (chart.scope && !(chart.scope.includes(broad(regionOf(from))) && chart.scope.includes(broad(regionOf(to))))) return false;
  if (chart.touchCountries && !(chart.touchCountries.includes(from.country) || chart.touchCountries.includes(to.country))) return false;
  return true;
}

// One award on one chart over consecutive flights pts[0] -> ... -> pts[n]. Every flight must be
// flown by an airline the chart can book (one airline for the whole award when `onePartner`).
// Hub-based charts (zones, route, region) only allow connecting at their hub; region charts that
// price by where you start and end (United, SAS) allow any connection.
export function priceAward(chart, pts, legs, ap, byId = {}, net = null) {
  const key = net && `${chart.id}|${pts.map((a) => a.iata).join('-')}|${legs.map((l) => l.join('.')).join('|')}`;
  if (key && net.cache.has(key)) return net.cache.get(key);
  const r = priceAward0(chart, pts, legs, ap, byId, net);
  if (key) net.cache.set(key, r);
  return r;
}
function priceAward0(chart, pts, legs, ap, byId, net) {
  const cs = chart.carriers;
  if (!cs) return null;
  const flown = legs.map((l) => l.filter((c) => cs.includes(c)));
  if (flown.some((l) => !l.length)) return null;
  let airline = null;
  if (chart.onePartner) {
    airline = flown.reduce((acc, l) => acc.filter((c) => l.includes(c)));
    if (!airline.length) return null;
  }
  if (chart.withOwn) {
    // Own airline plus exactly one partner (Enrich: Malaysia Airlines + one partner table).
    const other = flown.filter((l) => !l.includes(chart.withOwn));
    if (!other.length || other.length === flown.length) return null;
    const partner = other.reduce((acc, l) => acc.filter((c) => l.includes(c)));
    if (!partner.length) return null;
    airline = [chart.withOwn, partner[0]];
  }
  const from = pts[0], to = pts[pts.length - 1], mids = pts.slice(1, -1);
  if (!fits(chart, from, to)) return null;
  if ((chart.unless || []).some((id) => byId[id] && priceAward(byId[id], pts, legs, ap, byId, net))) return null;
  let dist = 0;
  const legMiles = [];
  for (let i = 1; i < pts.length; i++) { legMiles.push(miles(pts[i - 1], pts[i])); dist += legMiles[i - 1]; }
  const via = mids.map((a) => a.iata).join(', ') || null;
  const by = (airline || flown.map((l) => l[0]));
  const carriers = [...new Set(Array.isArray(by) ? by : [by])];
  if (chart.type === 'distance') {
    let p;
    if (chart.perSegment) { p = prices(band(chart.bands, legMiles[0], chart.shortSplit)); for (const m of legMiles.slice(1)) p = addPrices(p, prices(band(chart.bands, m, chart.shortSplit))); }
    else p = prices(band(chart.bands, dist, chart.shortSplit));
    return p && { prices: p, distance: dist, via, carriers, note: chart.perSegment && mids.length ? `priced per flight (${legMiles.length} flights)` : null };
  }
  if (chart.type === 'regionDistance' && !chart.via) {
    const z = [atmosZone(regionOf(from)), atmosZone(regionOf(to))];
    const zone = z.includes('APAC') ? 'APAC' : z.includes('EMEA') ? 'EMEA' : 'AMERICAS';
    const p = prices(band(chart.charts[zone], dist, null));
    return p && { prices: p, distance: dist, via, carriers };
  }
  const q = quote(chart, from, to, ap, byId);
  if (!q) return null;
  if (!['fromRegion', 'pairZones', 'flat'].includes(chart.type)) {
    // Hub-based: connections only at the chart's hub (the quote's via).
    if ((q.via || '') !== mids.map((a) => a.iata).join(', ')) return null;
    if (q.note && /^fly (from|into)/.test(q.note)) return null; // the routing already picks the airport
  }
  return { ...q, distance: dist, via, carriers };
}

// Charts that can book a flight flown by any of these airlines (memoised per set of airlines).
function chartsFor(charts, carriers, net) {
  const k = `#${carriers.join('.')}`;
  let v = net.cache.get(k);
  if (!v) { v = charts.filter((c) => c.carriers.some((x) => carriers.includes(x))); net.cache.set(k, v); }
  return v;
}

// Each programme's own airline, for the "own airline the whole way" option.
const OWN_AIRLINE = { bac: 'BA', qrpc: 'QR', enrich: 'MH', cathay: 'CX', finnair: 'AY', iberia: 'IB', aerclub: 'EI', eurobonus: 'SK', atmos: 'AS', mileageplus: 'UA' };
const OWN_NAME = { BA: 'British Airways', QR: 'Qatar Airways', MH: 'Malaysia Airlines', CX: 'Cathay Pacific', AY: 'Finnair', IB: 'Iberia', EI: 'Aer Lingus', SK: 'SAS', AS: 'Alaska', UA: 'United' };

// Every way to book a routing: one award, or two consecutive awards on different charts.
function bookings(charts, r, ap, byId, net) {
  const n = r.legs.length;
  const out = [];
  for (let mask = 0; mask < 1 << (n - 1); mask++) {
    const groups = [];
    let s = 0;
    for (let i = 0; i < n; i++) if (i === n - 1 || mask & (1 << i)) { groups.push([s, i + 1]); s = i + 1; }
    if (groups.length > 2) continue; // at most two awards: more is impractical to book
    const cands = groups.map(([a, b]) => {
      const pts = r.pts.slice(a, b + 1), legs = r.legs.slice(a, b);
      const list = [];
      // Only charts that can book every flight in the group.
      const usable = legs.map((l) => chartsFor(charts, l, net)).reduce((x, y) => x.filter((c) => y.includes(c)));
      for (const c of usable) { const q = priceAward(c, pts, legs, ap, byId, net); if (q) list.push({ chart: c, pts, q }); }
      return list.sort((x, y) => Math.min(...Object.values(x.q.prices)) - Math.min(...Object.values(y.q.prices))).slice(0, groups.length > 1 ? 6 : 99);
    });
    if (cands.some((l) => !l.length)) continue;
    const rec = (i, acc) => {
      if (i === cands.length) { out.push(acc); return; }
      for (const c of cands[i]) {
        if (acc.length && acc[acc.length - 1].chart.id === c.chart.id) continue; // same chart twice = the one-award case
        rec(i + 1, [...acc, c]);
      }
    };
    rec(0, []);
  }
  return out;
}

// What a balance can put toward an option made of parts from one or more buckets.
// RevPoints top up one bucket (BA, Qatar or the Avios pool): the one that is shortest.
function coverage(milesState, needBy) {
  const bal = (id) => milesState.programs[id]?.balance || 0;
  const rp = milesState.revpoints;
  const revTotal = rp ? Math.floor(rp.balance * (rp.rate || 1)) : 0;
  const rows = Object.entries(needBy).map(([bucket, need]) => {
    const own = (bucket === 'pool' ? POOL.reduce((t, id) => t + bal(id), 0) : bal(bucket)) + converted(milesState, bucket);
    return { bucket, need, own, revOk: ['bac', 'qrpc', 'pool', 'eurobonus'].includes(bucket) && revTotal > 0 };
  });
  let revTo = null;
  for (const r of rows) if (r.revOk && (!revTo || r.need - r.own > revTo.need - revTo.own)) revTo = r;
  let ratio = 0, used = 0, own = 0, short = 0;
  for (const r of rows) {
    const have = r.own + (r === revTo ? revTotal : 0);
    ratio = Math.max(ratio, have > 0 ? r.need / have : Infinity);
    own += Math.min(r.own, r.need);
    if (r === revTo) used = Math.max(0, Math.min(revTotal, r.need - r.own));
    short += Math.max(0, r.need - have);
  }
  return { ratio, own, rev: used, revAvail: revTo ? revTotal : 0, short, rows };
}

const routeText = (pts) => pts.map((a) => a.iata).join('-');

// Redemption options between two airports from real routings. Same shape as the per-chart quotes,
// plus `parts` (one per award), `route`, `legs` (who flies each flight) and `ratio` (need / balance,
// worst bucket). Keeps the cheapest routing per cabin for each programme (or mix of programmes).
// Nearby airports (same city, under 75 km) are tried too: "fly into KIX".
export function routeQuotes(awards, milesState, from, to, ap, net) {
  const byId = Object.fromEntries(awards.charts.map((c) => [c.id, c]));
  const charts = awards.charts.filter((c) => c.carriers);
  const near = (a) => {
    const list = [a];
    if (!net.adj.has(a.iata) || (net.adj.get(a.iata).size < 40)) {
      for (const b of ap.list) if (b !== a && net.adj.has(b.iata) && km(a, b) < 75) list.push(b);
    }
    return list.slice(0, 4);
  };
  const best = new Map();
  for (const f of near(from)) for (const t of near(to)) {
    if (f.iata === t.iata) continue;
    for (const r of findRoutings(net, ap, f, t)) {
      const detour = r.distance > miles(f, t) * 1.3 + 200;
      for (const parts of bookings(charts, r, ap, byId, net)) {
        // A long way round is only worth it as one award (Finnair's free Helsinki connections).
        if (detour && new Set(parts.map((p) => bucketOf(p.chart.program))).size > 1) continue;
        for (const cabin of CABINS) {
          if (!parts.every((p) => p.q.prices[cabin])) continue;
          const needBy = {};
          const ps = parts.map((p) => {
            const cost = p.q.prices[cabin];
            const dyn = p.chart.dynamic || null;
            const buffer = dyn ? Math.ceil((cost * (dyn.buffer || 0.25)) / 100) * 100 : 0;
            const b = bucketOf(p.chart.program);
            needBy[b] = (needBy[b] || 0) + cost + buffer;
            return { chart: p.chart.id, program: p.chart.program, bucket: b, label: p.chart.label, bookWith: p.chart.bookWith || null, from: p.pts[0].iata, to: p.pts[p.pts.length - 1].iata, route: routeText(p.pts), distance: p.q.distance, carriers: p.q.carriers, cost, buffer, dynamic: dyn ? { url: dyn.url || null, note: dyn.note || null, buffer: dyn.buffer || 0.25, label: dyn.label || 'variable pricing' } : null, note: p.q.note || null, confidence: p.chart.confidence };
          });
          const sig = `${cabin}|${[...new Set(ps.map((p) => p.bucket))].sort().join('+')}`;
          const cost = ps.reduce((t, p) => t + p.cost, 0), buffer = ps.reduce((t, p) => t + p.buffer, 0), need = cost + buffer;
          // Also keep the cheapest option flown by the programme's own airline the whole way, so the
          // obvious routing (Qatar via Doha) still shows next to a cheaper but odder one (Oman Air via Muscat).
          const ownCode = OWN_AIRLINE[parts[0].chart.program];
          const one = parts.length === 1 && ownCode && r.legs.every((l) => l.includes(ownCode));
          const prev = best.get(sig);
          const swap = [f !== from ? `fly from ${f.iata}` : '', t !== to ? `fly into ${t.iata}` : ''].filter(Boolean).join(', ');
          const rank = need + (swap ? 1 : 0) + r.legs.length * 0.01;
          if (one && r.legs.length > 1) {
            const k = `${sig}|one`, p1 = best.get(k);
            if (!p1 || p1.rank > rank) best.set(k, { rank, cabin, ps, needBy, cost, buffer, need, r, swap, simple: true });
          }
          if (prev && prev.rank <= rank) continue;
          best.set(sig, { rank, cabin, ps, needBy, cost, buffer, need, r, swap });
        }
      }
    }
  }
  const out = [];
  // Drop a "one airline" option that is the same routing as the cheapest one.
  for (const [k, o] of best) if (o.simple) { const main = best.get(k.slice(0, -4)); if (main && main.r === o.r && main.ps.length === o.ps.length) best.delete(k); }
  for (const o of best.values()) {
    const cv = coverage(milesState, o.needBy);
    const main = o.ps.slice().sort((a, b) => b.cost - a.cost)[0];
    const split = new Set(o.ps.map((p) => p.bucket)).size > 1;
    const dynPart = o.ps.find((p) => p.dynamic);
    const have = split ? cv.own + cv.rev : spendable(milesState, main.program).points;
    const s = spendable(milesState, main.program);
    const legs = o.r.legs.map((l, i) => ({ from: o.r.pts[i].iata, to: o.r.pts[i + 1].iata, carriers: l }));
    out.push({
      chart: o.ps.map((p) => p.chart).join('+'), program: main.program, bucket: split ? o.ps.map((p) => p.bucket).join('+') : main.bucket, split,
      bookWith: o.ps.length === 1 ? main.bookWith : null, label: o.ps.map((p) => p.label).join(' + '), cabin: o.cabin,
      cost: o.cost, buffer: o.buffer, need: o.need, returnCost: o.cost * 2, returnBuffer: o.buffer * 2, returnNeed: o.need * 2,
      dynamic: dynPart ? dynPart.dynamic : null, distance: o.r.distance, via: o.r.pts.slice(1, -1).map((a) => a.iata).join(', ') || null,
      route: routeText(o.r.pts), legs, parts: o.ps, swap: o.swap || null, simple: !!o.simple,
      note: [o.simple ? `${OWN_NAME[OWN_AIRLINE[main.program]] || 'own airline'} the whole way` : null, o.swap, o.ps.length === 1 ? main.note : null].filter(Boolean).join('; ') || null,
      confidence: o.ps.some((p) => p.confidence === 'estimate') ? 'estimate' : main.confidence,
      have, own: split ? cv.own : s.own, pooled: !split && s.pooled && o.need > s.own,
      convUsed: !split && s.conv ? Math.max(0, Math.min(s.conv, o.need - s.own)) : 0,
      rev: cv.rev, bucketOwn: split ? cv.own : s.bucketOwn, revAvail: split ? cv.rev : s.rev,
      baseEnough: coverage(milesState, Object.fromEntries(Object.keys(o.needBy).map((b) => [b, o.ps.filter((p) => p.bucket === b).reduce((t, p) => t + p.cost, 0)]))).short === 0,
      enough: cv.short === 0, enoughReturn: coverage(milesState, Object.fromEntries(Object.entries(o.needBy).map(([b, v]) => [b, v * 2]))).short === 0,
      short: cv.short, ratio: cv.ratio, buckets: cv.rows.map((r) => ({ bucket: r.bucket, need: r.need, own: r.own })),
    });
  }
  // Split bookings (two programmes) show where one programme alone can't do it: for programmes with
  // no single-award option, and up to two your balances cover when no single programme does.
  const keep = [];
  for (const cabin of CABINS) {
    const mine = out.filter((q) => q.cabin === cabin);
    const singles = mine.filter((q) => !q.split);
    const splits = mine.filter((q) => q.split && new Set(q.parts.map((p) => p.bucket)).size === 2).sort((a, b) => a.ratio - b.ratio || a.need - b.need);
    keep.push(...singles);
    // A programme that can't do the whole trip alone (Finnair Avios from KL to Mariehamn: Finnair
    // doesn't fly from KL) still shows, as its cheapest split with another programme.
    const alone = new Set(singles.map((q) => q.bucket));
    const extra = new Map();
    // For each such programme, prefer a split where it pays for the long flight (Finnair BKK-HEL-MHQ
    // after Enrich KUL-BKK), not just a short hop at the end; then covered, then cheapest.
    const longShare = (q, b) => q.parts.filter((p) => p.bucket === b).reduce((t, p) => t + p.distance, 0) / Math.max(1, q.distance);
    for (const b of new Set(splits.flatMap((q) => q.parts.map((p) => p.bucket)))) {
      if (alone.has(b)) continue;
      const pick = splits.filter((q) => q.parts.some((p) => p.bucket === b)).sort((x, y) => (longShare(y, b) >= 0.5) - (longShare(x, b) >= 0.5) || y.enough - x.enough || x.need - y.need)[0];
      if (pick) extra.set(b, pick);
    }
    const shown = new Set(extra.values());
    keep.push(...shown);
    if (singles.some((q) => q.enough)) continue;
    const ok = splits.filter((q) => q.enough);
    if (ok.length) keep.push(...ok.filter((q) => !shown.has(q)).slice(0, 2));
    else {
      const bestSingle = Math.min(...singles.map((q) => q.ratio));
      if (splits[0] && splits[0].ratio < bestSingle && !shown.has(splits[0])) keep.push(splits[0]);
    }
  }
  return keep.sort((a, b) => CABINS.indexOf(a.cabin) - CABINS.indexOf(b.cabin) || a.ratio - b.ratio || a.need - b.need);
}

// Points other programmes can convert into this one (Scandic Friends: 2 points = 1 EuroBonus point).
// Counted as the programme's own, since the move is free and takes minutes.
const CONVERTS = { eurobonus: [{ from: 'scandic', rate: 0.5 }] };
export function converted(milesState, program) {
  return (CONVERTS[program] || []).reduce((t, c) => t + Math.floor((milesState.programs[c.from]?.balance || 0) * c.rate), 0);
}

// What the user can spend on a chart: its program's balance, or the whole pool for the Aer Lingus /
// Finnair / Iberia Avios pool.
export function spendable(milesState, program) {
  const bal = (id) => milesState.programs[id]?.balance || 0;
  const rp = milesState.revpoints;
  // RevPoints can top up BA, Qatar, the Aer Lingus / Finnair / Iberia pool or EuroBonus (1:1, one at a time).
  const rev = rp && ['bac', 'qrpc', 'eurobonus', ...POOL].includes(program) ? Math.floor(rp.balance * (rp.rate || 1)) : 0;
  const conv = converted(milesState, program);
  const own = (POOL.includes(program) ? POOL.reduce((t, id) => t + bal(id), 0) : bal(program)) + conv;
  return { points: own + rev, own: bal(program), bucketOwn: own, rev, conv, pooled: POOL.includes(program) && own - conv > bal(program) };
}

// Redemption options between two airports. With route networks: real routings, priced leg by leg
// (routeQuotes). Without: each chart's own estimate of the route (the older, rougher method).
export function quotesBetween(awards, milesState, from, to, ap, net = null) {
  if (net) return routeQuotes(awards, milesState, from, to, ap, net);
  return chartQuotes(awards, milesState, from, to, ap);
}

// Every chart's price between two airports, with whether the balance covers it.
export function chartQuotes(awards, milesState, from, to, ap) {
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

// Cost as a share of the balance that pays for it (the worst bucket, for split bookings).
export const ratioOf = (q) => q.ratio ?? (q.have > 0 ? q.need / q.have : Infinity);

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
//   'places' ranks by how many saved places are around that airport,
//   'todo' ranks by how many are still to do there: not seen yet, or marked "need to return"
//   in the travel app (places marked done don't count).
// trip: 'oneway' or 'return' (prices doubled for the ranking).
export function recommend({ awards, milesState, ap, items, trips = [], origin, limit = 12, cabins = CABINS, expiring = {}, sort = 'closest', trip = 'oneway', net = null }) {
  if (!origin) return [];
  const cl = clusters(items, ap, { exclude: origin });
  const out = [];
  for (const c of cl) {
    const quotes = quotesBetween(awards, milesState, origin, c.airport, ap, net).filter((q) => cabins.includes(q.cabin));
    const affordable = quotes.filter((q) => q.enough);
    // Up to 3 affordable options per cabin, one per balance (the Avios pool shows only its cheapest
    // itinerary across Aer Lingus, Finnair and Iberia): miles expiring soon first, then the
    // option that uses the smallest share of a balance.
    const soon = (q) => (POOL.includes(q.program) ? POOL.some((id) => expiring[id] != null && expiring[id] <= 180) : expiring[q.program] != null && expiring[q.program] <= 180) ? 0 : 1;
    const best = {};
    const picks = [];
    for (const cabin of CABINS) {
      const seen = new Set();
      const opts = affordable.filter((q) => q.cabin === cabin).sort((a, b) => soon(a) - soon(b) || ratioOf(a) - ratioOf(b)).filter((q) => !seen.has(q.bucket) && seen.add(q.bucket)).slice(0, 3);
      if (opts.length) { best[cabin] = opts[0]; picks.push(...opts); }
    }
    // Closest option you can't afford yet: prefer balances you actually hold.
    const nearest = affordable.length ? null : quotes.slice().sort((a, b) => (b.have > 0) - (a.have > 0) || a.short / Math.max(1, a.need) - b.short / Math.max(1, b.need))[0] || null;
    const ids = new Set(c.items.map((i) => i.id));
    const tripNames = trips.filter((t) => (t.items || []).some((x) => ids.has(x.id || x))).map((t) => t.name);
    const types = {};
    for (const i of c.items) types[i.type] = (types[i.type] || 0) + 1;
    const done = c.items.filter((i) => i.status === 'done').length;
    const returning = c.items.filter((i) => i.status === 'return').length;
    const todo = c.items.length - done;
    // Name places still to do first (need to return, then not seen yet), done ones last.
    const order = { return: 0, '': 1, undefined: 1, done: 2 };
    const sample = c.items.slice().sort((a, b) => order[a.status || ''] - order[b.status || '']).slice(0, 6).map((i) => i.name);
    const mult = trip === 'return' ? 2 : 1;
    // Closest option: the smallest cost as a share of its balance (own points + RevPoints it can use).
    let closest = null, closeness = Infinity;
    for (const q of quotes) { const r = ratioOf(q) * mult; if (r < closeness) { closeness = r; closest = q; } }
    const progress = closest ? progressOf(closest, mult) : null;
    out.push({ airport: c.airport, distance: miles(origin, c.airport), count: c.items.length, todo, done, returning, closeness, closest, progress, sample, types, trips: tripNames, best, picks, affordable, nearest, quotes });
  }
  if (sort === 'todo') out.sort((a, b) => b.todo - a.todo || b.returning - a.returning || a.closeness - b.closeness);
  else if (sort === 'places') out.sort((a, b) => b.count - a.count || a.closeness - b.closeness);
  else out.sort((a, b) => a.closeness - b.closeness || b.count - a.count);
  return out.slice(0, limit);
}

// Days since the award tables were checked, for the "refresh due" hint.
export function tablesAge(awards, today) {
  const d = (s) => Date.parse(`${s}T00:00:00Z`);
  return Math.round((d(today) - d(awards.checked)) / 86400000);
}
