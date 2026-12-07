// Loads data, wires events, and re-renders every view from the shared state.
import { state, set, subscribe, reset } from './state.js';
import { loadAll, airportTotals, partnersOf, connections } from './summaries.js';
import { initMap, updateMap } from './map.js';
import { initRanking, updateRanking } from './ranking.js';
import { initAirlines, updateAirlines } from './airlines.js';
import { initFares, updateFares } from './fares.js';
import { initFinder, updateFinder } from './connections.js';
import { fmt } from './util.js';

const toggle = (cur, v) => (cur === v ? null : v);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

async function main() {
  const model = await loadAll();

  // ---- event handlers: each one only changes state ----
  const onSelectAirport = (code) =>
    set({ selectedAirport: toggle(state.selectedAirport, code), selectedMarket: null,
          tripFrom: null, tripTo: null, tripHub: null });
  const onSelectCarrier = (code) =>
    set({ selectedCarrier: toggle(state.selectedCarrier, code), selectedMarket: null, tripHub: null });
  const onSelectMarket = (m) => {
    const same = state.selectedMarket && state.selectedMarket.m1 === m.m1 && state.selectedMarket.m2 === m.m2;
    set({ selectedMarket: same ? null : m });
  };
  const startTrip = (from, to) =>
    set({ tripFrom: from, tripTo: to, tripHub: null, selectedMarket: null,
          selectedAirport: to ? null : state.selectedAirport });

  initMap(model, onSelectAirport);
  initRanking(onSelectAirport, (metric) => set({ rankMetric: metric }));
  initAirlines(onSelectCarrier);
  initFares(model, onSelectMarket);
  initFinder(model, {
    onFrom: (c) => startTrip(c, state.tripTo),
    // if only "To" is typed, start from the airport already selected on the map
    onTo: (c) => startTrip(state.tripFrom ?? state.selectedAirport, c),
    onSwap: () => startTrip(state.tripTo, state.tripFrom),
    onClear: () => set({ tripFrom: null, tripTo: null, tripHub: null }),
    onTrip: (a, b) => startTrip(a, b),
    onHubClick: (h) => set({ tripHub: toggle(state.tripHub, h) }),
  });
  d3.select('#reset').on('click', reset);

  // ---- data provenance (and a loud warning if the stand-in data is loaded) ----
  const m = model.meta;
  const span = m.months.length === 12 ? `${m.year}` : `${MONTHS[m.months[0] - 1]}–${MONTHS[m.months.at(-1) - 1]} ${m.year}`;
  d3.select('#data-note').text(
    `Data loaded: ${m.source}, ${span}. ${fmt(m.kept_rows)} scheduled-passenger rows, ${m.carriers} carriers, ` +
    `${fmt(m.airports)} airports, ${fmt(m.segment_passengers)} segment passengers. A nonstop route needs ≥ ${m.min_departures} ` +
    `departures in one direction. Fares: ${m.fares.loaded ? `${fmt(m.fares.markets)} markets` : 'not loaded'}.`
  );
  if (/stand-in/.test(m.source) || !m.fares.loaded) {
    d3.select('#standin-banner').attr('hidden', null).text(
      `⚠ Development data: ${m.source}, ${span}${m.fares.loaded ? '' : ', no fare table'}. ` +
      'Put the 2025 U.S.-carrier T-100 files and the DOT fare table in data_raw/ and rerun prepare_data.py before presenting.'
    );
  }

  // ---- render everything from state ----
  function render(s) {
    const totals = airportTotals(model, s.selectedCarrier);
    const trip = s.tripFrom && s.tripTo && s.tripFrom !== s.tripTo
      ? connections(model, s.tripFrom, s.tripTo, s.selectedCarrier) : null;
    updateMap(model, s, totals, trip);
    updateRanking(model, s, totals);
    updateAirlines(model, s);
    updateFares(model, s);
    updateFinder(model, s, trip);

    const parts = [];
    if (s.selectedAirport) {
      const a = model.airportBy.get(s.selectedAirport);
      const n = partnersOf(model, s.selectedAirport, s.selectedCarrier).size;
      parts.push(`Airport: <b>${s.selectedAirport}</b> (${a?.city ?? ''}) · ${n} nonstop destinations`);
    } else parts.push('Airport: <b>none</b>');
    parts.push(`Airline: <b>${s.selectedCarrier ? model.carrierName.get(s.selectedCarrier) : 'all'}</b>`);
    if (s.selectedMarket) {
      const f = model.fares.find((d) => (d.market1 === s.selectedMarket.m1 && d.market2 === s.selectedMarket.m2));
      if (f) parts.push(`Market: <b>${f.city1.split(',')[0]} ↔ ${f.city2.split(',')[0]}</b>`);
    }
    if (trip) parts.push(`Trip: <b>${s.tripFrom} → ${s.tripTo}</b>${s.tripHub ? ` via ${s.tripHub}` : ''}`);
    // a small × after each active selection clears just that one
    const x = (what, label) => ` <button type="button" class="xbtn" data-clear="${what}" aria-label="Clear ${label}" title="Clear ${label}">×</button>`;
    if (s.selectedAirport) parts[0] += x('airport', 'airport');
    if (s.selectedCarrier) parts[1] += x('airline', 'airline');
    parts.forEach((p, i) => {
      if (p.startsWith('Market:')) parts[i] += x('market', 'fare market');
      if (p.startsWith('Trip:')) parts[i] += x('trip', 'trip');
    });
    d3.select('#status').html(parts.join(' · '));
  }

  const CLEAR = {
    airport: { selectedAirport: null },
    airline: { selectedCarrier: null },
    market: { selectedMarket: null },
    trip: { tripFrom: null, tripTo: null, tripHub: null },
  };
  d3.select('#status').on('click', (event) => {
    const what = event.target.closest('[data-clear]')?.dataset.clear;
    if (what) set(CLEAR[what]);
  });
  subscribe(render);
  render(state);
}

main().catch((err) => {
  console.error(err);
  d3.select('#status').text(`Could not load data: ${err.message}. Serve the folder over HTTP (e.g. VS Code Live Server).`);
});
