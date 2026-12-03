// ④ Fare vs. distance scatterplot with a national reference line.
import { fmt, usd, accessible } from './util.js';
import { marketsFor, key } from './summaries.js';

const W = 700, H = 470, M = { top: 20, right: 20, bottom: 46, left: 62 };
let svg, x, y, onSelect;

export function initFares(model, onSelectMarket) {
  svg = d3.select('#fares');
  onSelect = onSelectMarket;
  if (!model.fares.length) {
    svg.append('text').attr('class', 'empty').attr('x', W / 2).attr('y', H / 2).attr('text-anchor', 'middle')
      .text('Fare data not loaded yet: add the DOT fare table to data_raw/ and rerun prepare_data.py');
    return;
  }
  x = d3.scaleLinear().domain([0, d3.max(model.fares, (d) => d.miles) * 1.03]).nice().range([M.left, W - M.right]);
  y = d3.scaleLinear().domain([0, d3.max(model.fares, (d) => d.fare) * 1.05]).nice().range([H - M.bottom, M.top]);
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - M.bottom})`)
    .call(d3.axisBottom(x).ticks(6).tickFormat((d) => fmt(d)));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(${M.left},0)`)
    .call(d3.axisLeft(y).ticks(6).tickFormat(usd));
  svg.append('text').attr('class', 'value').attr('x', (M.left + W - M.right) / 2).attr('y', H - 8)
    .attr('text-anchor', 'middle').text('Nonstop distance between the two cities (miles)');
  svg.append('text').attr('class', 'value').attr('transform', `translate(16,${(M.top + H - M.bottom) / 2}) rotate(-90)`)
    .attr('text-anchor', 'middle').text('Average one-way fare, 2025');

  const f = model.fit;
  const [x0, x1] = x.domain();
  svg.append('line').attr('class', 'fitline')
    .attr('x1', x(x0)).attr('y1', y(f.intercept + f.slope * x0))
    .attr('x2', x(x1)).attr('y2', y(f.intercept + f.slope * x1));
  svg.append('text').attr('class', 'annot').attr('x', x(x0) + 12).attr('y', M.top + 14)
    .text('↑ expensive for the distance');
  svg.append('text').attr('class', 'annot').attr('x', x(x1) - 12).attr('y', H - M.bottom - 12)
    .attr('text-anchor', 'end').text('cheap for the distance ↓');
  svg.append('g').attr('class', 'dots');
  svg.append('g').attr('class', 'labels');
  svg.append('text').attr('class', 'empty msg').attr('x', W / 2).attr('y', M.top + 20).attr('text-anchor', 'middle');
}

export function updateFares(model, state) {
  if (!model.fares.length) return;
  const visible = state.selectedCarrier ? marketsFor(model, null, state.selectedCarrier) : model.fares;
  const onSet = new Set(state.selectedAirport ? marketsFor(model, state.selectedAirport, state.selectedCarrier).map((d) => key(d.market1, d.market2)) : []);
  const selKey = state.selectedMarket ? key(state.selectedMarket.m1, state.selectedMarket.m2) : null;
  const cls = (d) => {
    const k = key(d.market1, d.market2);
    if (k === selKey) return 'dot selected';
    if (state.selectedAirport) return onSet.has(k) ? 'dot on' : 'dot dim';
    return 'dot';
  };
  const sorted = [...visible].sort((a, b) => (cls(a) === 'dot dim') - (cls(b) === 'dot dim')).reverse();
  const dots = svg.select('g.dots').selectAll('circle').data(sorted, (d) => key(d.market1, d.market2)).join('circle')
    .attr('cx', (d) => x(d.miles)).attr('cy', (d) => y(d.fare))
    .attr('r', (d) => (cls(d) === 'dot dim' ? 3 : 4.5))
    .attr('class', cls);
  dots.filter((d) => cls(d) !== 'dot dim').raise();
  dots.filter((d) => cls(d) === 'dot selected').raise();
  accessible(
    dots,
    (d) => `${d.city1} to ${d.city2}: ${usd(d.fare)}, ${fmt(d.miles)} miles`,
    (d) => `<b>${d.city1} ↔ ${d.city2}</b><br>${usd(d.fare)} average fare · ${fmt(d.miles)} mi<br>` +
      `${d.resid >= 0 ? usd(d.resid) + ' above' : usd(-d.resid) + ' below'} the national trend<br>` +
      `${fmt(d.pax_per_day)} passengers/day<br><i>Click to show this route on the map</i>`,
    (d) => onSelect({ m1: d.market1, m2: d.market2 })
  );

  // label the two markets most expensive for their distance among highlighted dots
  const labelled = state.selectedAirport
    ? visible.filter((d) => onSet.has(key(d.market1, d.market2))).sort((a, b) => b.resid - a.resid).slice(0, 2)
    : [];
  svg.select('g.labels').selectAll('text').data(labelled, (d) => key(d.market1, d.market2)).join('text')
    .attr('class', 'label strong').attr('x', (d) => x(d.miles) + 7).attr('y', (d) => y(d.fare) - 6)
    .text((d) => `${d.city1.split(',')[0]} ↔ ${d.city2.split(',')[0]}`);

  let msg = '';
  if (state.selectedAirport && !onSet.size) {
    const a = model.airportBy.get(state.selectedAirport);
    msg = `No fare data for ${state.selectedAirport}${a?.city ? ` (${a.city})` : ''}: only the 1,000 largest contiguous-U.S. markets are covered`;
  } else if (state.selectedCarrier && !visible.length) {
    msg = 'No fare markets matched for this airline';
  }
  svg.select('text.msg').text(msg);
  d3.select('#fare-hint').text(
    state.selectedAirport && onSet.size
      ? `${onSet.size} markets from ${model.airportBy.get(state.selectedAirport)?.city ?? state.selectedAirport} (purple). Dots above the dashed line are expensive for their distance. Click one to show it on the map.`
      : 'One dot per city-pair market. Dashed line = national fare-vs-distance fit; dots far above it are expensive for their distance. Click a dot to show that route on the map.'
  );
}
