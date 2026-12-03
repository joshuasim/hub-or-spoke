// ★ NEW (not in the proposal): one-stop connection finder.
// Answers the scenario question directly: "why do I always connect through Charlotte?"
import { fmt, fmtM, pct, accessible } from './util.js';

const W = 975, M = { top: 6, right: 330, bottom: 6, left: 210 };
const ROW = 27, MAX = 10;
let svg, onHub;

export function initFinder(model, { onFrom, onTo, onSwap, onClear, onTrip, onHubClick }) {
  svg = d3.select('#finder');
  onHub = onHubClick;
  const opts = model.airports
    .filter((d) => d.n_dest > 0)
    .sort((a, b) => b.pax - a.pax)
    .map((d) => `<option value="${d.code}">${d.code} · ${d.city}, ${d.state}</option>`);
  d3.select('#airport-list').html(opts.join(''));
  const parse = (v) => {
    const c = (v || '').trim().toUpperCase().slice(0, 3);
    return model.airportBy.has(c) ? c : null;
  };
  d3.select('#from').on('change', function () { onFrom(parse(this.value)); });
  d3.select('#to').on('change', function () { onTo(parse(this.value)); });
  d3.select('#swap').on('click', onSwap);
  d3.select('#clear-trip').on('click', onClear);
  d3.selectAll('[data-trip]').on('click', function () {
    const [a, b] = this.dataset.trip.split('-');
    onTrip(a, b);
  });
}

export function updateFinder(model, state, trip) {
  d3.select('#from').property('value', state.tripFrom ?? '');
  d3.select('#to').property('value', state.tripTo ?? '');
  const name = (c) => model.carrierName.get(c) ?? c;
  const summary = d3.select('#finder-summary');

  if (!state.tripFrom || !state.tripTo || !trip) {
    svg.attr('viewBox', `0 0 ${W} 40`).selectAll('*').remove();
    summary.text(
      state.tripFrom ? `From ${state.tripFrom}: now choose where you're going.`
        : state.tripTo ? `To ${state.tripTo}: now choose where you're starting.`
        : state.selectedAirport ? `Type a destination in "To" to plan a trip from ${state.selectedAirport}.`
        : 'Choose a start and an end airport (or select an airport on the map, then type a destination).');
    return;
  }
  const scope = state.selectedCarrier ? ` on ${name(state.selectedCarrier)} only` : '';
  const best = trip.hubs[0];
  summary.html(
    (trip.nonstop
      ? `${state.tripFrom} → ${state.tripTo} has a nonstop (${fmt(trip.nonstop.pax)} passengers${scope}). `
      : `No nonstop from ${state.tripFrom} to ${state.tripTo}${scope}. `) +
    (best
      ? `${trip.hubs.length} hubs connect them with one stop; the strongest is <b>${best.hub}</b> (${model.airportBy.get(best.hub)?.city ?? ''}).`
      : 'No one-stop connection found in this data.')
  );

  const rows = trip.hubs.slice(0, MAX);
  const height = M.top + Math.max(rows.length, 1) * ROW + M.bottom;
  svg.attr('viewBox', `0 0 ${W} ${height}`);
  const x = d3.scaleLinear().domain([0, d3.max(rows, (d) => d.bottleneck) || 1]).range([0, W - M.left - M.right]);

  const g = svg.selectAll('g.row').data(rows, (d) => d.hub).join((enter) => {
    const r = enter.append('g').attr('class', 'row');
    r.append('text').attr('class', 'label name');
    r.append('rect').attr('class', 'bar');
    r.append('text').attr('class', 'value num');
    return r;
  });
  g.attr('transform', (d, i) => `translate(0,${M.top + i * ROW})`);
  g.select('.name').attr('x', M.left - 8).attr('y', ROW / 2 + 4).attr('text-anchor', 'end')
    .text((d) => `via ${d.hub} · ${(model.airportBy.get(d.hub)?.city ?? '').slice(0, 20)}`)
    .classed('strong', (d) => d.hub === state.tripHub);
  const bars = g.select('.bar').attr('x', M.left).attr('y', 4).attr('height', ROW - 8)
    .attr('width', (d) => Math.max(x(d.bottleneck), 1))
    .attr('class', (d) => `bar trip${d.hub === state.tripHub ? ' active' : ''}`);
  g.select('.num').attr('x', (d) => M.left + Math.max(x(d.bottleneck), 1) + 6).attr('y', ROW / 2 + 4)
    .text((d) => {
      const det = d.detour == null ? '' : `${d.detour < 0.005 ? '+0%' : '+' + pct(d.detour)} distance · `;
      const air = d.sameAirline.length
        ? `${d.sameAirline.map(name).join('/')} both legs`
        : `${[...new Set(d.leg1.carriers)].join('/')} then ${[...new Set(d.leg2.carriers)].join('/')}`;
      return `${fmtM(d.bottleneck)} · ${det}${air}`;
    });

  accessible(
    bars,
    (d) => `Via ${d.hub}: ${fmt(d.bottleneck)} passengers on the thinner leg`,
    (d) => `<b>${state.tripFrom} → ${d.hub} → ${state.tripTo}</b><br>` +
      `Leg 1: ${fmt(d.leg1.pax)} passengers (${d.leg1.carriers.join(', ')})<br>` +
      `Leg 2: ${fmt(d.leg2.pax)} passengers (${d.leg2.carriers.join(', ')})<br>` +
      (d.detour != null ? `${pct(d.detour)} longer than flying direct<br>` : '') +
      `<i>Click to trace on the map</i>`,
    (d) => onHub(d.hub)
  );
}
