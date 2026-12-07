# Hub or Spoke? Exploring the U.S. Domestic Airline Network

An interactive visualization of every U.S. domestic nonstop flight segment in 2025. It shows which airports
act as hubs, where you can fly nonstop from any airport and what those trips cost, which airlines route most
of their traffic through a single airport, and how to connect between two airports with one stop.

Built with D3.js for the Information Visualization final project. The site is static and runs on GitHub Pages
from the `docs/` folder.

## What you can do

| View | What it shows | Interaction |
|---|---|---|
| ① U.S. airport map | Airports as circles sized by passengers; nonstop routes as lines sized by route passengers | Click an airport to draw its routes; hover for details |
| ② Top 20 airports | Airports ranked by passengers or by number of nonstop destinations | Toggle the metric; click a bar to select that airport |
| ③ Hub dependence | Share of each airline's passengers on flights touching its busiest airport | Click an airline to filter the map, ranking and fares to its network |
| ④ Fares vs. distance | Average 2025 fare for each city-pair market, with a national fare-vs-distance trend line | Click a dot to show that route on the map |
| ★ Connection finder | Every hub linking two airports with one stop, ranked by passengers on the thinner leg, with the extra distance compared with flying direct | Enter a From and To airport; click a hub to trace its path on the map |

All views are linked. Selecting an airport highlights it in the map and ranking, loads its fare markets, and
outlines any airline that uses it as its main hub. The status bar at the top shows the current selection; the
× next to an item clears it, and **Reset** clears everything. Every mark can be reached with the keyboard
(Tab, then Enter).

## Running it locally

The page loads its data over HTTP, so it won't work if you double-click `index.html`. Use either:

- **VS Code:** open this folder, right-click `docs/index.html`, and choose **Open with Live Server**
  (install the Live Server extension by Ritwick Dey if the option isn't there).
- **Terminal:**
  ```
  cd docs
  python3 -m http.server 8000
  ```
  then open http://localhost:8000.

## Publishing

In the repository settings, go to **Pages**, choose **Deploy from a branch**, select `main` and `/docs`,
and leave the custom domain empty. The site appears at `https://<username>.github.io/<repo>/`.

## Data

| Source | Used for |
|---|---|
| [BTS TranStats](https://www.transtats.bts.gov/Tables.asp?QO_VQ=EED), T-100 Domestic Segment (U.S. Carriers), Jan–Dec 2025 | Passengers, departures, seats and distance per carrier, route and month |
| [DOT Consumer Airfare Report](https://www.transportation.gov/policy/aviation-policy/domestic-airline-consumer-airfare-report), Table 1, 2025 | Average fares for the 1,000 largest city-pair markets in the contiguous U.S. |
| BTS Master Coordinate table (`T_MASTER_CORD`) | Airport names, cities and coordinates |
| [us-atlas](https://github.com/topojson/us-atlas) | U.S. state boundaries for the map |

### How the data is prepared

`prepare_data.py` turns the raw downloads in `data_raw/` into the small files the site loads from
`docs/data/`. It:

1. keeps scheduled passenger service (`CLASS = F`) with at least one passenger;
2. adds up passengers and departures across months and aircraft types;
3. counts a nonstop route only if it has at least 52 departures in one direction over the year (about weekly
   service), which removes one-off flights such as diversions;
4. totals each airport's departing and arriving passengers and counts its nonstop destinations;
5. finds each airline's busiest airport and the share of its passengers on flights touching it;
6. averages each market's four quarterly fares and links markets to airports by city-market ID;
7. attaches coordinates from the BTS coordinate table.

To rebuild the data, place the raw files in `data_raw/` (see `data_raw/README.md`) and run:

```
pip install pandas
python3 prepare_data.py
```

The script prints a summary and writes `airports.csv`, `routes.csv`, `airlines.csv`, `fares.csv` and
`meta.json` to `docs/data/`. The raw files are not committed to the repository.

### Things to know when reading the charts

- Passengers are counted per flight segment. Someone connecting in Atlanta is counted on both legs, so airport
  totals are not unique travelers.
- T-100 records the airline that operates the flight. Regional carriers such as SkyWest (OO), Envoy (MQ) and
  PSA (OH) appear under their own codes, so the hub-dependence chart shows only the 13 airlines that sell their
  own tickets.
- Fares are averages for city markets (New York includes JFK, LGA and EWR), include connecting itineraries, and
  cover only the largest markets in the 48 contiguous states. Airports outside those markets show no fare dots.
- Airports in Puerto Rico and the U.S. Virgin Islands fall outside the map projection. They still appear in the
  ranking and the connection finder.
- Routes to Alaska and Hawaii are drawn as straight lines because those states sit in insets on the map.
- The connection finder uses any airline on each leg, so it lists possible one-stop paths, not bookable
  itineraries.

## Project structure

```
prepare_data.py        raw downloads → docs/data/
data_raw/              raw BTS and DOT files (not committed)
docs/
  index.html           page layout
  styles.css
  data/                processed CSVs, map boundaries, meta.json
  js/
    main.js            loads data, wires events, re-renders all views on each change
    state.js           the shared selection state
    summaries.js       filtering and totals (airport totals, routes, fare markets, connections)
    map.js             ① map
    ranking.js         ② top-20 ranking
    airlines.js        ③ hub dependence
    fares.js           ④ fares vs. distance
    connections.js     ★ connection finder
    util.js            number formats, tooltip, keyboard access
  vendor/              D3, topojson-client and their licenses
```

## Credits

- [D3.js](https://d3js.org) v7.9.0 (ISC License)
- [topojson-client](https://github.com/topojson/topojson-client) 3.1.0 (ISC License)
- [us-atlas](https://github.com/topojson/us-atlas) 3.0.1 (ISC License)

License files are in `docs/vendor/`. Code was drafted with AI assistance; the team chose the design,
encodings and data rules, checked the processed totals against the raw data, and tested every interaction.
