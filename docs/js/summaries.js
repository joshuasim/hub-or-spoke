// Data loading and everything derived from it (filter + re-total).
// Views only receive the results of these functions.

const MILES_PER_RADIAN = 3958.8;

export async function loadAll() {
  const num = (d, keys) => {
    keys.forEach((k) => (d[k] = d[k] === '' || d[k] == null ? null : +d[k]));
    return d;
  };
  const [airports, routes, airlines, fares, states, meta] = await Promise.all([
    d3.csv('data/airports.csv', (d) => num(d, ['lat', 'lon', 'pax', 'n_dest', 'market'])),
    d3.csv('data/routes.csv', (d) => num(d, ['pax', 'deps', 'miles'])),
    d3.csv('data/airlines.csv', (d) => num(d, ['hub_share', 'pax', 'n_airports'])),
    d3.csv('data/fares.csv', (d) => num(d, ['market1', 'market2', 'miles', 'fare', 'pax_per_day'])),
    d3.json('data/states-10m.json'),
    d3.json('data/meta.json'),
  ]);
  return buildModel({ airports, routes, airlines, fares, states, meta });
}

function buildModel(raw) {
  const airportBy = new Map(raw.airports.map((d) => [d.code, d]));
  const byAirport = new Map(); // code -> route rows touching it
  for (const r of raw.routes) {
    for (const c of [r.a, r.b]) {
      if (!byAirport.has(c)) byAirport.set(c, []);
      byAirport.get(c).push(r);
    }
  }
  const airportsByMarket = d3.group(
    raw.airports.filter((d) => d.market != null),
    (d) => d.market
  );
  const carrierName = new Map(raw.airlines.map((d) => [d.carrier, d.name]));

  // national fare-vs-distance fit (ordinary least squares)
  let fit = null;
  if (raw.fares.length > 2) {
    const mx = d3.mean(raw.fares, (d) => d.miles);
    const my = d3.mean(raw.fares, (d) => d.fare);
    const sxy = d3.sum(raw.fares, (d) => (d.miles - mx) * (d.fare - my));
    const sxx = d3.sum(raw.fares, (d) => (d.miles - mx) ** 2);
    const slope = sxy / sxx;
    fit = { slope, intercept: my - slope * mx };
    raw.fares.forEach((d) => (d.resid = d.fare - (fit.intercept + fit.slope * d.miles)));
  }

  return { ...raw, airportBy, byAirport, airportsByMarket, carrierName, fit };
}

// Airport totals for the current airline filter.
// All airlines -> the full totals from prepare_data.py.
// One airline  -> re-totaled from that airline's routes.
export function airportTotals(model, carrier) {
  if (!carrier) return model.airports;
  const pax = new Map(), dest = new Map();
  for (const r of model.routes) {
    if (r.carrier !== carrier) continue;
    for (const [x, y] of [[r.a, r.b], [r.b, r.a]]) {
      pax.set(x, (pax.get(x) || 0) + r.pax);
      if (!dest.has(x)) dest.set(x, new Set());
      dest.get(x).add(y);
    }
  }
  return model.airports
    .filter((d) => pax.has(d.code))
    .map((d) => ({ ...d, pax: pax.get(d.code), n_dest: dest.get(d.code).size }));
}

// Nonstop partners of one airport, summed over carriers.
export function partnersOf(model, code, carrier) {
  const out = new Map();
  for (const r of model.byAirport.get(code) || []) {
    if (carrier && r.carrier !== carrier) continue;
    const other = r.a === code ? r.b : r.a;
    if (!out.has(other)) out.set(other, { code: other, pax: 0, deps: 0, miles: r.miles, carriers: [] });
    const o = out.get(other);
    o.pax += r.pax;
    o.deps += r.deps;
    o.carriers.push(r.carrier);
  }
  return out;
}

// All airport pairs flown by one carrier (for the network view on the map).
export function carrierPairs(model, carrier) {
  return model.routes.filter((r) => r.carrier === carrier);
}

// Fare markets for the current selection.
export function marketsFor(model, airportCode, carrier) {
  let rows = model.fares;
  if (carrier) {
    const ok = new Set();
    for (const r of carrierPairs(model, carrier)) {
      const ma = model.airportBy.get(r.a)?.market, mb = model.airportBy.get(r.b)?.market;
      if (ma != null && mb != null) ok.add(key(ma, mb));
    }
    rows = rows.filter((d) => ok.has(key(d.market1, d.market2)));
  }
  if (airportCode) {
    const m = model.airportBy.get(airportCode)?.market;
    rows = m == null ? [] : rows.filter((d) => d.market1 === m || d.market2 === m);
  }
  return rows;
}
export const key = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

// Nonstop routes between the airports of two city markets (fare dot -> map).
export function routesBetweenMarkets(model, m1, m2, carrier) {
  const A = new Set((model.airportsByMarket.get(m1) || []).map((d) => d.code));
  const B = new Set((model.airportsByMarket.get(m2) || []).map((d) => d.code));
  const pairs = new Map();
  for (const r of model.routes) {
    if (carrier && r.carrier !== carrier) continue;
    if ((A.has(r.a) && B.has(r.b)) || (A.has(r.b) && B.has(r.a))) {
      const k = key(r.a, r.b);
      if (!pairs.has(k)) pairs.set(k, { a: r.a, b: r.b, pax: 0 });
      pairs.get(k).pax += r.pax;
    }
  }
  return [...pairs.values()];
}

export function milesBetween(model, x, y) {
  const a = model.airportBy.get(x), b = model.airportBy.get(y);
  if (!a || !b || a.lat == null || b.lat == null) return null;
  return d3.geoDistance([a.lon, a.lat], [b.lon, b.lat]) * MILES_PER_RADIAN;
}

// ★ NEW: one-stop connections from -> hub -> to.
// A hub qualifies if both legs are nonstop routes in the data. Bottleneck =
// passengers on the thinner leg; detour = extra distance vs. flying direct.
export function connections(model, from, to, carrier) {
  const p1 = partnersOf(model, from, carrier);
  const p2 = partnersOf(model, to, carrier);
  const direct = milesBetween(model, from, to);
  const nonstop = p1.get(to) || null;
  const hubs = [];
  for (const [h, leg1] of p1) {
    if (h === to || !p2.has(h)) continue;
    const leg2 = p2.get(h);
    const m1 = milesBetween(model, from, h), m2 = milesBetween(model, h, to);
    hubs.push({
      hub: h,
      leg1,
      leg2,
      bottleneck: Math.min(leg1.pax, leg2.pax),
      sameAirline: leg1.carriers.filter((c) => leg2.carriers.includes(c)),
      detour: direct && m1 != null && m2 != null ? (m1 + m2) / direct - 1 : null,
    });
  }
  hubs.sort((a, b) => b.bottleneck - a.bottleneck);
  return { nonstop, hubs, direct };
}
