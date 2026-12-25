"""Download the latest U.S. average prices into static/data/prices.json.

Needs only Python and no account: `python scripts/update_prices.py`
The prices are the Bureau of Labor Statistics' Average Price Data, read through FRED (Federal Reserve Bank of
St. Louis), because the bureau's own service allows only a few requests a day per internet address.
"""
import csv
import datetime
import io
import json
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "static" / "data"
SOURCE = "https://fred.stlouisfed.org/graph/fredgraph.csv"
REGIONS = ["0000", "0100", "0200", "0300", "0400"]
MAX_AGE_MONTHS = 6  # Older than this and the series is treated as discontinued.


def fetch(series, first_day):
    """{series: {(year, month): price}} for up to ten series, without the ones that do not exist."""
    url = f"{SOURCE}?id={','.join(series)}&cosd={','.join([first_day] * len(series))}"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=30) as response:
                return read_series(response.read().decode("utf-8"))
        except OSError as error:
            if getattr(error, "code", None) == 404 and len(series) > 1:  # One bad name can fail the whole request.
                half = len(series) // 2
                return fetch(series[:half], first_day) | fetch(series[half:], first_day)
            if getattr(error, "code", None) == 404:
                return {}
            if attempt == 2:
                raise
            time.sleep(3 * (attempt + 1))


def read_series(text):
    """{series: {(year, month): price}} from one CSV; months without a price are skipped."""
    found = {}
    for row in csv.DictReader(io.StringIO(text)):
        year, month = map(int, row.pop("observation_date").split("-")[:2])
        for name, value in row.items():
            try:
                price = float(value)
            except (TypeError, ValueError):
                continue
            if price > 0:
                found.setdefault(name, {})[year, month] = price
    return found


def is_current(year, month, today):
    return (today.year - year) * 12 + today.month - month <= MAX_AGE_MONTHS


def build(catalog, series, today, previous=None):
    """The prices file: the newest price for each item and area, with the same month a year earlier when known."""
    by_code = {item["code"]: item["id"] for item in catalog["items"]}
    items = {}
    for name, history in series.items():
        area, code = name[3:7], name[7:]
        year, month = max(history)
        if not is_current(year, month, today):
            continue
        price = {"price": history[year, month], "month": f"{year}-{month:02}"}
        if (year - 1, month) in history:
            price["yearAgo"] = history[year - 1, month]
        items.setdefault(by_code[code], {})[area] = price
    # A price that could not be fetched this time stays until it is too old.
    for item_id, areas in (previous or {}).get("items", {}).items():
        for area, price in areas.items():
            if item_id in by_code.values() and is_current(*map(int, price["month"].split("-")), today):
                items.setdefault(item_id, {}).setdefault(area, price)
    return {
        "source": "U.S. Bureau of Labor Statistics, Average Price Data, retrieved from FRED, Federal Reserve Bank of St. Louis",
        "updated": today.isoformat(),
        "items": {item["id"]: dict(sorted(items[item["id"]].items())) for item in catalog["items"] if item["id"] in items},
    }


def main():
    catalog = json.loads((DATA / "catalog.json").read_text("utf-8"))
    today = datetime.datetime.now(datetime.timezone.utc).date()
    # Gas is published for metro areas too; everything else only for the nation and its four regions.
    wanted = [
        f"APU{area}{item['code']}"
        for item in catalog["items"]
        for area in (catalog["areas"] if item.get("metro") else REGIONS)
    ]
    batches = [wanted[start:start + 10] for start in range(0, len(wanted), 10)]
    series = {}
    with ThreadPoolExecutor(3) as pool:
        for found in pool.map(lambda batch: fetch(batch, f"{today.year - 2}-01-01"), batches):
            series.update(found)
    target = DATA / "prices.json"
    previous = json.loads(target.read_text("utf-8")) if target.exists() else None
    result = build(catalog, series, today, previous)
    missing = [item["id"] for item in catalog["items"] if "0000" not in result["items"].get(item["id"], {})]
    if missing:
        print(f"No current national average for: {', '.join(missing)}", file=sys.stderr)
    if not series:
        sys.exit("Nothing came back, so prices.json was left as it was.")
    target.write_text(json.dumps(result, indent=1) + "\n", "utf-8")
    print(f"Saved prices for {len(result['items'])} of {len(catalog['items'])} items.")


if __name__ == "__main__":
    main()
