# Hub or Spoke? Exploring the U.S. Domestic Airline Network

Information Visualization final project. Interactive D3 site published on GitHub Pages from the `docs/` folder.

## Run it locally
1. Open this folder in VS Code and right-click `docs/index.html` → **Open with Live Server**
   (same as the assignments; double-clicking the file won't load the data).
2. To rebuild the data: put the raw downloads in `data_raw/` and run `python3 prepare_data.py`
   (needs pandas). It writes the small CSVs in `docs/data/`.

## Publish on GitHub Pages
Push the repo, then go to Settings → Pages → *Deploy from a branch* → `main` / `/docs`.

## ⚠ Before presenting: swap in the real data
The site currently runs on **stand-in data** (T-100 *All Carriers*, Jan–Aug 2026), and a yellow banner
at the top says so. The proposal uses full-year **2025, U.S. carriers**. Put these in `data_raw/` and rerun
`prepare_data.py`. The banner disappears once both files are loaded:
- T-100 Domestic Segment (U.S. Carriers), 2025, all months. **Must include `ORIGIN_CITY_MARKET_ID`
  and `DEST_CITY_MARKET_ID`** (needed to match fares). Leave the file names as BTS gives them
  (`T_T100D_SEGMENT_US_CARRIER...`).
- DOT Consumer Airline Fare Report, Table 1, filtered to 2025, exported as CSV.
- `T_MASTER_CORD.csv` (BTS airport coordinates; already downloaded).

After the swap, recheck the example trips in `index.html` (`data-trip="CMH-PDX"`, `"BOI-BOS"`):
they should be pairs with **no** nonstop in 2025.

## Code structure (matches proposal §4.5)
| File | Job |
|---|---|
| `prepare_data.py` | filter CLASS F with passengers > 0, sum months, ≥52-departure route rule, airport totals, hub share, fares by city market, coordinates |
| `docs/js/main.js` | load data, wire events, re-render all views when state changes, status line |
| `docs/js/state.js` | the one shared state: `selectedAirport`, `selectedCarrier`, `rankMetric`, `selectedMarket`, plus trip fields |
| `docs/js/summaries.js` | filter + re-total (airport totals per airline, route partners, fare markets, **one-stop connections**) |
| `docs/js/map.js` | ① map: circles, route lines, airline network, fare-market route, trip paths |
| `docs/js/ranking.js` | ② top-20 bars, metric toggle, extra row for a selected airport outside the top 20 |
| `docs/js/airlines.js` | ③ hub-dependence bars |
| `docs/js/fares.js` | ④ fare scatter + national reference line |
| `docs/js/connections.js` | ★ **NEW** connection finder |

Linked interactions (proposal §4.4): (a) airport click in ① or ② → highlight in both, routes on ①,
its markets in ④, outline its airline in ③; (b) airline click in ③ → filters ①, ② and ④;
(c) fare dot in ④ → that route on ①. Reset clears everything. All marks are keyboard-focusable
(Tab, then Enter).

## ★ What's new compared with the proposal, and why
**Connection finder (green-bordered panel under the map, labeled "New, not in proposal").**
Pick a From and To airport (or select an airport on the map, then type a To). The panel lists every hub
that connects them with one stop. Bar length = passengers on the thinner leg (the bottleneck). The label
gives the extra distance compared with flying direct and which airline(s) fly each leg. The map draws the
paths through the top 8 hubs; click a hub bar to emphasize its path.

Why we added it:
1. **It answers the question our scenario actually asks.** Maya wonders *why she keeps connecting
   through Charlotte.* The four proposed views show that hubs exist; the finder shows *which* hub serves
   her own trip and how much of a detour it is. Task 2 ("where can I fly from here?") becomes
   "how do I get there if I can't fly nonstop?"
2. **It sets us apart from Assignment 6.** That homework was an airline bar chart → route map →
   city chart. Our core views share that "click a bar, filter the map" pattern. The finder is a different kind
   of interaction: two inputs, a computed result, and a path on the map. Classmates rating the demos haven't
   seen it.
3. **It adds a new linked interaction.** Finder ↔ map (choose a hub → its path is emphasized), and it
   respects the airline filter from ③ (select Delta → only Delta-operated connections).

Known limit: regional airlines (e.g. PSA, SkyWest) are separate operating carriers in T-100, so
"same airline on both legs" can miss trips like PSA→American that are really one American itinerary.
We show the operating carriers on each leg and note this.

Other changes to mention in the final report:
- Coordinates come from the **BTS Master Coordinate table** instead of OpenFlights (better coverage of small airports).
- The minimum-departure rule is applied **per direction** (≥ 52 departures one way).
- Alaska/Hawaii routes are drawn as straight lines because those states are insets on the AlbersUsa map.

## Libraries & sources (acknowledged per project rules)
D3 v7.9.0 (ISC), topojson-client 3.1.0 (ISC), us-atlas 3.0.1 state boundaries (ISC). Licenses in `docs/vendor/`.
Data: U.S. DOT / BTS TranStats; DOT Consumer Airline Fare Report. Code drafted with AI assistance and reviewed by the team (see proposal §4.6).
