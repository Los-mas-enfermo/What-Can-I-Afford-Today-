# What can I Afford Today?

Enter what you have, list what you need, and see what fits. It works on phones and computers, can be installed like an app, and opens without a connection.

- **Budget:** your money goes down the list in order, most important first. The app shows what fits, what doesn't, and what you're short or have left.
- **Amounts the way you write them:** `4 gallons of milk`, `1 1/2 lb ground beef`, `6 eggs`, `$20 of gas`.
- **Your own prices:** tap any price to enter the one you see in the store. It replaces the average from then on.
- **Commute:** adds gas for your drive, both ways.
- **Compare:** prices the same list in another place.
- **Private:** no account and no tracking. What you type stays on your device.

## Run it on your computer

You need [Python 3.9 or newer](https://www.python.org/downloads/) and nothing else. On Windows, double-click `BudgetApp/start.bat`. Anywhere else:

```bash
python3 BudgetApp/main.py
```

Then open http://127.0.0.1:8000/.

## Put it on your phone

Phones only install apps from a secure (https) address. GitHub Pages gives you one for free:

1. In this repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Open **Actions → Publish app → Run workflow**. It also runs on every change to `main`.
3. Open the address it shows on your phone. On Android, tap **Install**. On iPhone, open it in Safari, then tap **Share → Add to Home Screen**.

## Where the prices come from

The U.S. Bureau of Labor Statistics' monthly [Average Price Data](https://www.bls.gov/cpi/factsheets/average-prices.htm), retrieved from [FRED](https://fred.stlouisfed.org/), Federal Reserve Bank of St. Louis. The app uses the closest area that has a current price: metro area (gas only), then region, then the whole country. Each line says which one it used.

- They are averages from last month or so, not today's shelf price at a particular store.
- The bureau covers 32 of the app's items. For anything else, the app asks you for the price instead of guessing.
- Some amounts need a typical size, such as a 1.25 lb loaf or a third of a pound for a banana. The app says so when it does this. Those sizes are estimates, set in `BudgetApp/static/data/catalog.json`.

The Publish app workflow fetches new prices every month. GitHub pauses scheduled workflows after 60 days without a change to the repository; run it by hand to start it again. To update your own copy:

```bash
python3 BudgetApp/scripts/update_prices.py
```

## Code

| File in `BudgetApp/` | What it does |
| --- | --- |
| `static/engine.js` | All the math: reading amounts, units, places, prices, budget |
| `static/app.js` | The screen |
| `static/sw.js` | Offline use |
| `static/data/` | Items and prices |
| `scripts/update_prices.py` | Downloads prices |

Run the tests with Node 20 or newer and Python:

```bash
cd BudgetApp && node --test tests/*.mjs && python3 -m unittest discover -s tests
```
