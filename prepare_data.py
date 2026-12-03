"""
prepare_data.py: turn raw BTS / DOT downloads into the four small CSVs the site loads.

Usage:   python3 prepare_data.py            (reads data_raw/, writes docs/data/)
         python3 prepare_data.py --year 2025

Inputs in data_raw/ (zips or csvs are both fine):
  T_T100D_SEGMENT_US_CARRIER*   T-100 Domestic Segment (U.S. Carriers), one or many monthly files
                                (falls back to any T_T100D_SEGMENT* file, with a warning)
  T_MASTER_CORD*.csv            BTS master airport coordinates
  any csv with citymarketid_1   DOT Consumer Airline Fare Report, Table 1 (optional)

Outputs in docs/data/:
  airports.csv  code,name,city,state,lat,lon,market,pax,n_dest
  routes.csv    a,b,carrier,pax,deps,miles            (one row per carrier per airport pair, both directions summed)
  airlines.csv  carrier,name,hub,hub_share,pax,n_airports
  fares.csv     market1,market2,city1,city2,miles,fare,pax_per_day
  meta.json     what was loaded, filters and thresholds (shown in the site footer)
"""
import argparse, glob, io, json, os, sys, zipfile
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "data_raw")
OUT = os.path.join(HERE, "docs", "data")

# Carriers that sell their own tickets (Section 4.2 of the proposal). Regional
# operators (SkyWest, Envoy, Endeavor, ...) stay in routes/airports but not here.
TICKET_SELLERS = {
    "DL": "Delta", "AA": "American", "UA": "United", "WN": "Southwest",
    "AS": "Alaska", "B6": "JetBlue", "NK": "Spirit", "F9": "Frontier",
    "G4": "Allegiant", "SY": "Sun Country", "HA": "Hawaiian", "MX": "Breeze",
    "XP": "Avelo",
}


def read_any(path):
    """Read a csv, or every csv inside a zip."""
    if path.lower().endswith(".zip"):
        frames = []
        with zipfile.ZipFile(path) as z:
            for n in z.namelist():
                if n.lower().endswith(".csv") and not n.startswith("__MACOSX") and "/._" not in n:
                    frames.append(pd.read_csv(io.BytesIO(z.read(n)), low_memory=False))
        return pd.concat(frames, ignore_index=True)
    return pd.read_csv(path, low_memory=False)


def load_t100(year):
    files = sorted(glob.glob(os.path.join(RAW, "T_T100D_SEGMENT_US_CARRIER*")))
    source = "T-100 Domestic Segment (U.S. Carriers)"
    if not files:
        files = sorted(glob.glob(os.path.join(RAW, "T_T100D_SEGMENT*")))
        source = "T-100 Domestic Segment (ALL CARRIERS, stand-in)"
        print("WARNING: no U.S.-carrier T-100 file found; using", files, file=sys.stderr)
    if not files:
        sys.exit("No T-100 file in data_raw/")
    # If the same month was downloaded twice, keep it from the first file only.
    # (Row-level de-duplication is unsafe: two aircraft types on one route can
    # produce identical rows when AIRCRAFT_TYPE isn't exported.)
    frames, seen = [], set()
    for f in files:
        part = read_any(f)
        part.columns = [c.strip().upper() for c in part.columns]
        months = set(zip(part["YEAR"], part["MONTH"]))
        dup = months & seen
        if dup:
            print(f"WARNING: {os.path.basename(f)} repeats {sorted(dup)}; skipping those months", file=sys.stderr)
            part = part[~part[["YEAR", "MONTH"]].apply(tuple, axis=1).isin(dup)]
        seen |= months
        frames.append(part)
    df = pd.concat(frames, ignore_index=True)
    if year is None:
        year = int(df["YEAR"].max())
    df = df[df["YEAR"] == year]
    return df, year, source, [os.path.basename(f) for f in files]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--year", type=int, default=None)
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)

    raw, year, source, files = load_t100(args.year)
    n_raw = len(raw)
    months = sorted(raw["MONTH"].unique().tolist())

    # (1) scheduled passenger service with passengers
    df = raw[(raw["CLASS"] == "F") & (raw["PASSENGERS"] > 0)].copy()

    # (3) a nonstop route counts if one direction has >= 52 departures a year
    #     (scaled when fewer than 12 months are loaded)
    min_deps = round(52 * len(months) / 12)

    # (2) sum over months (and aircraft types if present), per direction
    d = (df.groupby(["UNIQUE_CARRIER", "ORIGIN", "DEST"], as_index=False)
           .agg(pax=("PASSENGERS", "sum"), deps=("DEPARTURES_PERFORMED", "sum"),
                miles=("DISTANCE", "mean")))
    d["a"] = d[["ORIGIN", "DEST"]].min(axis=1)
    d["b"] = d[["ORIGIN", "DEST"]].max(axis=1)
    routes = (d.groupby(["a", "b", "UNIQUE_CARRIER"], as_index=False)
                .agg(pax=("pax", "sum"), deps=("deps", "sum"),
                     max_dir_deps=("deps", "max"), miles=("miles", "mean")))
    routes = routes[routes["max_dir_deps"] >= min_deps].drop(columns="max_dir_deps")
    routes = routes.rename(columns={"UNIQUE_CARRIER": "carrier"})
    routes = routes[routes["a"] != routes["b"]]
    routes["pax"] = routes["pax"].round().astype(int)
    routes["deps"] = routes["deps"].round().astype(int)
    routes["miles"] = routes["miles"].round().astype(int)

    # (4) airport totals: departing + arriving passengers on all filtered rows
    dep = df.groupby("ORIGIN")["PASSENGERS"].sum()
    arr = df.groupby("DEST")["PASSENGERS"].sum()
    pax = dep.add(arr, fill_value=0)
    ends = pd.concat([routes[["a", "b"]].rename(columns={"a": "x", "b": "y"}),
                      routes[["b", "a"]].rename(columns={"b": "x", "a": "y"})])
    n_dest = ends.drop_duplicates().groupby("x").size()

    # city-market id per airport (needed for fares)
    market = {}
    if "ORIGIN_CITY_MARKET_ID" in df.columns:
        market.update(df.groupby("ORIGIN")["ORIGIN_CITY_MARKET_ID"].first().to_dict())
        for k, v in df.groupby("DEST")["DEST_CITY_MARKET_ID"].first().items():
            market.setdefault(k, v)

    # (6) coordinates from the BTS master coordinate file
    cord_files = glob.glob(os.path.join(RAW, "T_MASTER_CORD*.csv"))
    cord = pd.read_csv(cord_files[0], low_memory=False)
    cord.columns = [c.upper() for c in cord.columns]
    if "AIRPORT_IS_LATEST" in cord.columns:
        cord = cord[cord["AIRPORT_IS_LATEST"] == 1]
    cord = cord.drop_duplicates("AIRPORT").set_index("AIRPORT")

    airports = pd.DataFrame({"code": pax.index, "pax": pax.values.round().astype(int)})
    airports["n_dest"] = airports["code"].map(n_dest).fillna(0).astype(int)
    airports["name"] = airports["code"].map(cord["DISPLAY_AIRPORT_NAME"])
    full_city = airports["code"].map(cord["DISPLAY_AIRPORT_CITY_NAME_FULL"]).fillna("")
    airports["city"] = full_city.str.rsplit(",", n=1).str[0].str.strip()
    airports["state"] = full_city.str.rsplit(",", n=1).str[-1].str.strip()
    airports["lat"] = airports["code"].map(cord["LATITUDE"]).round(4)
    airports["lon"] = airports["code"].map(cord["LONGITUDE"]).round(4)
    airports["market"] = airports["code"].map(market)
    airports = airports.sort_values("pax", ascending=False)
    no_coord = airports["lat"].isna()
    airports[["code", "name", "city", "state", "lat", "lon", "market", "pax", "n_dest"]] \
        .to_csv(os.path.join(OUT, "airports.csv"), index=False)

    # (4b) hub dependence per ticket-selling airline
    rows = []
    for code, name in TICKET_SELLERS.items():
        c = df[df["UNIQUE_CARRIER"] == code]
        if c.empty:
            continue
        total = c["PASSENGERS"].sum()
        touch = c.groupby("ORIGIN")["PASSENGERS"].sum().add(
            c.groupby("DEST")["PASSENGERS"].sum(), fill_value=0)
        hub = touch.idxmax()
        rows.append({"carrier": code, "name": name, "hub": hub,
                     "hub_share": round(touch[hub] / total, 4),
                     "pax": int(total),
                     "n_airports": int(pd.concat([c["ORIGIN"], c["DEST"]]).nunique())})
    airlines = pd.DataFrame(rows).sort_values("hub_share", ascending=False)
    airlines.to_csv(os.path.join(OUT, "airlines.csv"), index=False)

    # (5) fares: average the year's quarterly fares per city-market pair
    fare_info = {"loaded": False}
    fare_cols = ["market1", "market2", "city1", "city2", "miles", "fare", "pax_per_day"]
    fares = pd.DataFrame(columns=fare_cols)
    for f in glob.glob(os.path.join(RAW, "*.csv")):
        head = pd.read_csv(f, nrows=0)
        if "citymarketid_1" not in [c.lower() for c in head.columns]:
            continue
        fr = pd.read_csv(f, low_memory=False)
        fr.columns = [c.lower() for c in fr.columns]
        # the DataHub export stores numbers as text ("$208.11", "32,467")
        for c in ["year", "citymarketid_1", "citymarketid_2", "nsmiles", "passengers", "fare"]:
            fr[c] = pd.to_numeric(fr[c].astype(str).str.replace(r"[$,]", "", regex=True), errors="coerce")
        for c in ["city1", "city2"]:
            fr[c] = fr[c].astype(str).str.replace(" (Metropolitan Area)", "", regex=False)
        fr = fr[fr["year"] == year].dropna(subset=["citymarketid_1", "citymarketid_2", "fare", "nsmiles"])
        fr[["citymarketid_1", "citymarketid_2"]] = fr[["citymarketid_1", "citymarketid_2"]].astype(int)
        fr["m1"] = fr[["citymarketid_1", "citymarketid_2"]].min(axis=1)
        fr["m2"] = fr[["citymarketid_1", "citymarketid_2"]].max(axis=1)
        swap = fr["citymarketid_1"] > fr["citymarketid_2"]
        fr["c1"] = fr["city1"].where(~swap, fr["city2"])
        fr["c2"] = fr["city2"].where(~swap, fr["city1"])
        fares = (fr.groupby(["m1", "m2"], as_index=False)
                   .agg(city1=("c1", "first"), city2=("c2", "first"),
                        miles=("nsmiles", "mean"), fare=("fare", "mean"),
                        pax_per_day=("passengers", "mean"))
                   .rename(columns={"m1": "market1", "m2": "market2"}))
        fares["miles"] = fares["miles"].round().astype(int)
        fares["fare"] = fares["fare"].round(2)
        fares["pax_per_day"] = fares["pax_per_day"].round().astype(int)
        fare_info = {"loaded": True, "file": os.path.basename(f),
                     "rows": int(len(fr)), "markets": int(len(fares))}
        break
    fares[fare_cols].to_csv(os.path.join(OUT, "fares.csv"), index=False)

    meta = {
        "source": source, "files": files, "year": year, "months": months,
        "raw_rows": n_raw, "kept_rows": int(len(df)),
        "carriers": int(df["UNIQUE_CARRIER"].nunique()),
        "airports": int(len(airports)), "airports_without_coords": int(no_coord.sum()),
        "segment_passengers": int(df["PASSENGERS"].sum()),
        "min_departures": min_deps, "routes": int(len(routes)),
        "has_market_ids": bool(market), "fares": fare_info,
    }
    routes[["a", "b", "carrier", "pax", "deps", "miles"]].to_csv(
        os.path.join(OUT, "routes.csv"), index=False)
    with open(os.path.join(OUT, "meta.json"), "w") as fh:
        json.dump(meta, fh, indent=2)
    print(json.dumps(meta, indent=2))
    print("\nTop airports:\n", airports.head(5)[["code", "pax", "n_dest"]].to_string(index=False))
    print("\nHub share:\n", airlines[["carrier", "hub", "hub_share"]].to_string(index=False))


if __name__ == "__main__":
    main()
