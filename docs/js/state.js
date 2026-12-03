// One shared state object. Views never talk to each other directly:
// they call set(...) and main.js re-renders everything from the new state.
export const state = {
  selectedAirport: null, // IATA code, e.g. "ATL"
  selectedCarrier: null, // carrier code, e.g. "DL" (null = all airlines)
  rankMetric: 'pax', // 'pax' | 'dest'
  selectedMarket: null, // { m1, m2 } city-market pair clicked in the fare view
  tripFrom: null, // ★ connection finder
  tripTo: null,
  tripHub: null, // hub highlighted in the finder
};

const listeners = [];
export function subscribe(fn) {
  listeners.push(fn);
}
export function set(patch) {
  Object.assign(state, patch);
  listeners.forEach((fn) => fn(state));
}
export function reset() {
  set({
    selectedAirport: null,
    selectedCarrier: null,
    selectedMarket: null,
    tripFrom: null,
    tripTo: null,
    tripHub: null,
  });
}
