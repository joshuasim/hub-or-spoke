// ② Top-20 airport ranking with a passengers / destinations toggle.
import { fmt, fmtM, accessible } from './util.js';

const W = 420, M = { top: 8, right: 56, bottom: 8, left: 112 };
const ROW = 29;
let svg, onSelect;

export function initRanking(onSelectAirport, onMetric) {
  svg = d3.select('#ranking');
  onSelect = onSelectAirport;
  d3.selectAll('.tbtn').on('click', function () {
    onMetric(this.dataset.metric);
  });
}

export function updateRanking(model, state, totals) {
  d3.selectAll('.tbtn').attr('aria-pressed', function () {
    return this.dataset.metric === state.rankMetric;
  });
  const val = state.rankMetric === 'pax' ? (d) => d.pax : (d) => d.n_dest;
  const sorted = [...totals].sort((a, b) => val(b) - val(a));
  const rows = sorted.slice(0, 20).map((d, i) => ({ ...d, rank: i + 1 }));
  const selIdx = state.selectedAirport ? sorted.findIndex((d) => d.code === state.selectedAirport) : -1;
  const extra = selIdx >= 20 ? { ...sorted[selIdx], rank: selIdx + 1, extra: true } : null;
  const all = extra ? [...rows, extra] : rows;

  const height = M.top + all.length * ROW + (extra ? 18 : 0) + M.bottom;
  svg.attr('viewBox', `0 0 ${W} ${height}`);
  const x = d3.scaleLinear().domain([0, d3.max(rows, val) || 1]).range([0, W - M.left - M.right]);
  const y = (d, i) => M.top + i * ROW + (d.extra ? 18 : 0);

  const g = svg.selectAll('g.row').data(all, (d) => d.code).join((enter) => {
    const r = enter.append('g').attr('class', 'row');
    r.append('text').attr('class', 'label code');
    r.append('text').attr('class', 'value city');
    r.append('rect').attr('class', 'bar');
    r.append('text').attr('class', 'value num');
    return r;
  });
  g.attr('transform', (d, i) => `translate(0,${y(d, i)})`);
  g.select('.code').attr('x', 8).attr('y', ROW / 2 + 1).text((d) => `${d.rank}. ${d.code}`)
    .classed('strong', (d) => d.code === state.selectedAirport);
  g.select('.city').attr('x', 8).attr('y', ROW / 2 + 13).style('font-size', '10px')
    .text((d) => (d.city || '').slice(0, 16));
  const bars = g.select('.bar')
    .attr('x', M.left).attr('y', 4).attr('height', ROW - 8)
    .attr('width', (d) => Math.max(x(val(d)), 1))
    .attr('class', (d) =>
      d.code === state.selectedAirport ? 'bar selected'
        : state.selectedAirport ? 'bar dim' : 'bar');
  g.select('.num').attr('x', (d) => M.left + Math.max(x(val(d)), 1) + 5).attr('y', ROW / 2 + 4)
    .text((d) => (state.rankMetric === 'pax' ? fmtM(d.pax) : d.n_dest));

  accessible(
    bars,
    (d) => `Rank ${d.rank}, ${d.code}: ${fmt(d.pax)} passengers, ${d.n_dest} destinations`,
    (d) => `<b>#${d.rank} ${d.code}</b> · ${d.city}, ${d.state}<br>${fmt(d.pax)} passengers<br>${d.n_dest} nonstop destinations`,
    (d) => onSelect(d.code)
  );

  svg.selectAll('text.gap').data(extra ? [extra] : []).join('text')
    .attr('class', 'value gap').attr('x', 8).attr('y', M.top + 20 * ROW + 12).text('⋯ selected airport');
}
