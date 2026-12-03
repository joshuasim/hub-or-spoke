// ① U.S. airport map (the required geomap).
import { fmt, fmtM, accessible } from './util.js';
import { partnersOf, carrierPairs, routesBetweenMarkets } from './summaries.js';

const W = 975, H = 610;
let svg, gStates, gRoutes, gAirports, gLabels, projection, path, rScale;

export function initMap(model, onSelectAirport) {
  svg = d3.select('#map');
  projection = d3.geoAlbersUsa().scale(1280).translate([W / 2, H / 2]);
  path = d3.geoPath(projection);
  const states = topojson.feature(model.states, model.states.objects.states);
  gStates = svg.append('g');
  gStates.selectAll('path').data(states.features).join('path').attr('class', 'state').attr('d', path);
  gRoutes = svg.append('g');
  gAirports = svg.append('g');
  gLabels = svg.append('g');

  // project once; airports outside AlbersUsa (PR, VI, Guam) stay in rankings only
  model.airports.forEach((d) => {
    const p = d.lat == null ? null : projection([d.lon, d.lat]);
    d.xy = p;
  });
  // fixed size scale (all airlines) so circles shrink when one airline is selected
  rScale = d3.scaleSqrt().domain([0, d3.max(model.airports, (d) => d.pax)]).range([0, 24]);
  initMap.onSelect = onSelectAirport;

  d3.select('#map-legend').html(
    `<svg width="150" height="26" style="display:inline;vertical-align:middle;width:150px">
       ${[1e6, 1e7, 5e7].map((v, i) => `<circle cx="${[14, 48, 104][i]}" cy="13" r="${Math.max(rScale(v) / 2, 1.5)}"
         fill="#6f8fb3" fill-opacity=".55" stroke="#3f5f86"/>`).join('')}
     </svg> 1M · 10M · 50M passengers (half size) ·
     <span style="color:#e66100">●</span> selected &nbsp;
     <span style="color:#6a3d9a">●</span> destination / hub &nbsp;
     <span style="color:#0b7a5c">●</span> trip ends`
  );
}

// Great-circle lines between contiguous-U.S. airports. Alaska and Hawaii sit in
// insets, so a great circle to them is meaningless: draw a straight line instead.
const INSET = new Set(['AK', 'HI']);
const line = (a, b) => ({ a, b });
const linePath = ({ a, b }) =>
  INSET.has(a.state) || INSET.has(b.state)
    ? `M${a.xy[0]},${a.xy[1]}L${b.xy[0]},${b.xy[1]}`
    : path({ type: 'LineString', coordinates: [[a.lon, a.lat], [b.lon, b.lat]] });

export function updateMap(model, state, totals, trip) {
  const ap = model.airportBy;
  const inTrip = trip && trip.hubs;
  const partners = state.selectedAirport && !inTrip
    ? partnersOf(model, state.selectedAirport, state.selectedCarrier) : new Map();

  // ----- lines -----
  let lines = [];
  if (inTrip) {
    const from = ap.get(state.tripFrom), to = ap.get(state.tripTo);
    const top = trip.hubs.slice(0, 8);
    const w = d3.scaleSqrt().domain([0, d3.max(top, (d) => d.bottleneck) || 1]).range([1, 9]);
    for (const h of top) {
      const hub = ap.get(h.hub);
      if (!hub?.xy || !from?.xy || !to?.xy) continue;
      const active = state.tripHub === h.hub;
      lines.push({ k: `t1${h.hub}`, geo: line(from, hub), cls: `trip${active ? ' active' : ''}`, w: w(h.bottleneck) });
      lines.push({ k: `t2${h.hub}`, geo: line(hub, to), cls: `trip${active ? ' active' : ''}`, w: w(h.bottleneck) });
    }
    if (trip.nonstop && from?.xy && to?.xy)
      lines.push({ k: 'direct', geo: line(from, to), cls: 'route market', w: 2 });
  } else if (state.selectedAirport) {
    const sel = ap.get(state.selectedAirport);
    const w = d3.scaleSqrt().domain([0, d3.max(partners.values(), (d) => d.pax) || 1]).range([0.6, 8]);
    if (sel?.xy)
      for (const p of partners.values()) {
        const o = ap.get(p.code);
        if (o?.xy) lines.push({ k: `r${p.code}`, geo: line(sel, o), cls: 'route', w: w(p.pax) });
      }
  } else if (state.selectedCarrier) {
    const pairs = carrierPairs(model, state.selectedCarrier);
    const w = d3.scaleSqrt().domain([0, d3.max(pairs, (d) => d.pax) || 1]).range([0.4, 5]);
    for (const r of pairs) {
      const a = ap.get(r.a), b = ap.get(r.b);
      if (a?.xy && b?.xy) lines.push({ k: `n${r.a}${r.b}`, geo: line(a, b), cls: 'route net', w: w(r.pax) });
    }
  }
  if (state.selectedMarket && !inTrip) {
    for (const r of routesBetweenMarkets(model, state.selectedMarket.m1, state.selectedMarket.m2, state.selectedCarrier)) {
      const a = ap.get(r.a), b = ap.get(r.b);
      if (a?.xy && b?.xy) lines.push({ k: `m${r.a}${r.b}`, geo: line(a, b), cls: 'route market', w: 3 });
    }
  }
  gRoutes.selectAll('path').data(lines, (d) => d.k).join('path')
    .attr('class', (d) => d.cls).attr('d', (d) => linePath(d.geo)).attr('stroke-width', (d) => d.w);

  // ----- airports -----
  const tripEnds = new Set(inTrip ? [state.tripFrom, state.tripTo] : []);
  const tripHubs = new Set(inTrip ? trip.hubs.slice(0, 8).map((d) => d.hub) : []);
  const pts = totals.filter((d) => ap.get(d.code)?.xy).map((d) => ({ ...d, xy: ap.get(d.code).xy }))
    .sort((a, b) => b.pax - a.pax);
  const cls = (d) => {
    if (tripEnds.has(d.code)) return 'airport trip-end';
    if (tripHubs.has(d.code)) return 'airport partner';
    if (d.code === state.selectedAirport && !inTrip) return 'airport selected';
    if (partners.has(d.code)) return 'airport partner';
    if ((state.selectedAirport && !inTrip) || inTrip) return 'airport dim';
    return 'airport';
  };
  const circles = gAirports.selectAll('circle').data(pts, (d) => d.code).join('circle')
    .attr('cx', (d) => d.xy[0]).attr('cy', (d) => d.xy[1])
    .attr('r', (d) => Math.max(rScale(d.pax), 2))
    .attr('class', cls);
  accessible(
    circles,
    (d) => `${d.code}, ${d.city}: ${fmt(d.pax)} passengers`,
    (d) => {
      const p = partners.get(d.code);
      return `<b>${d.code}</b> · ${d.name ?? ''}<br>${d.city}, ${d.state}<br>` +
        `${fmt(d.pax)} passengers · ${d.n_dest} nonstop destinations` +
        (p ? `<br><b>Route from ${state.selectedAirport}:</b> ${fmt(p.pax)} passengers, ${fmt(p.deps)} flights<br>Carriers: ${p.carriers.join(', ')}` : '');
    },
    (d) => initMap.onSelect(d.code)
  );
  // keep selected/highlighted circles on top
  circles.filter((d) => cls(d) !== 'airport' && cls(d) !== 'airport dim').raise();

  // ----- labels -----
  const lab = new Set(pts.slice(0, 10).map((d) => d.code));
  if (state.selectedAirport) lab.add(state.selectedAirport);
  tripEnds.forEach((c) => lab.add(c));
  if (inTrip) trip.hubs.slice(0, 3).forEach((h) => lab.add(h.hub));
  if (state.selectedAirport && !inTrip) {
    [...partners.values()].sort((a, b) => b.pax - a.pax).slice(0, 5).forEach((p) => lab.add(p.code));
  }
  const labPts = pts.filter((d) => lab.has(d.code));
  gLabels.selectAll('text').data(labPts, (d) => d.code).join('text')
    .attr('class', 'maplabel')
    .attr('x', (d) => d.xy[0] + Math.max(rScale(d.pax), 2) + 3)
    .attr('y', (d) => d.xy[1] + 4)
    .text((d) => d.code);

  d3.select('#map-hint').text(
    inTrip ? `Trip ${state.tripFrom} → ${state.tripTo}: green lines are one-stop paths through the top hubs (width = bottleneck passengers)${trip.nonstop ? '; dashed = existing nonstop' : ''}.`
      : state.selectedAirport ? `${state.selectedAirport}: ${partners.size} nonstop destinations${state.selectedCarrier ? ` on ${model.carrierName.get(state.selectedCarrier)}` : ''}. Line width = route passengers. Click it again to clear.`
      : state.selectedCarrier ? `${model.carrierName.get(state.selectedCarrier)} network: every nonstop route it operates. Circle area = its passengers at each airport.`
      : 'Circle area = passengers. Click a circle to select an airport and draw its nonstop routes (line width = route passengers).'
  );
}
