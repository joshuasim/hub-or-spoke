// ③ Hub dependence: share of each airline's passengers on segments touching its busiest airport.
import { fmt, pct, accessible } from './util.js';

const W = 520, M = { top: 26, right: 50, bottom: 8, left: 150 };
const ROW = 32;
let svg, onSelect;

export function initAirlines(onSelectCarrier) {
  svg = d3.select('#airlines');
  onSelect = onSelectCarrier;
}

export function updateAirlines(model, state) {
  const data = model.airlines; // already sorted by hub_share in prepare_data.py
  const height = M.top + data.length * ROW + M.bottom;
  svg.attr('viewBox', `0 0 ${W} ${height}`);
  const x = d3.scaleLinear().domain([0, 1]).range([0, W - M.left - M.right]);

  svg.selectAll('g.axis').data([0]).join('g').attr('class', 'axis')
    .attr('transform', `translate(${M.left},${M.top - 4})`)
    .call(d3.axisTop(x).ticks(5, '%').tickSize(-(data.length * ROW)))
    .call((g) => g.selectAll('.tick line').attr('stroke', '#e6e9ee'))
    .call((g) => g.select('.domain').remove());

  const g = svg.selectAll('g.row').data(data, (d) => d.carrier).join((enter) => {
    const r = enter.append('g').attr('class', 'row');
    r.append('text').attr('class', 'label name');
    r.append('rect').attr('class', 'bar');
    r.append('text').attr('class', 'value num');
    return r;
  });
  g.attr('transform', (d, i) => `translate(0,${M.top + i * ROW})`);
  g.select('.name').attr('x', M.left - 8).attr('y', ROW / 2 + 4).attr('text-anchor', 'end')
    .text((d) => `${d.name} (${d.hub})`)
    .classed('strong', (d) => d.carrier === state.selectedCarrier || d.hub === state.selectedAirport);
  const bars = g.select('.bar')
    .attr('x', M.left).attr('y', 5).attr('height', ROW - 10)
    .attr('width', (d) => x(d.hub_share))
    .attr('class', (d) => {
      let c = 'bar';
      if (d.carrier === state.selectedCarrier) c += ' selected';
      else if (state.selectedCarrier) c += ' dim';
      if (state.selectedAirport && d.hub === state.selectedAirport) c += ' hub-of';
      return c;
    });
  g.select('.num').attr('x', (d) => M.left + x(d.hub_share) + 5).attr('y', ROW / 2 + 4)
    .text((d) => pct(d.hub_share));

  accessible(
    bars,
    (d) => `${d.name}: ${pct(d.hub_share)} of passengers via ${d.hub}`,
    (d) => `<b>${d.name}</b> (${d.carrier})<br>${pct(d.hub_share)} of its ${fmt(d.pax)} passengers fly on segments touching <b>${d.hub}</b><br>Serves ${d.n_airports} airports<br><i>Click to filter the map, ranking and fares</i>`,
    (d) => onSelect(d.carrier)
  );
}
