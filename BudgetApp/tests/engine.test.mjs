import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { averagePrice, commuteLine, couldBuy, locate, matchItem, parseItem, planBudget, priceLine, toBaseUnits, toCents } from "../static/engine.js";

const catalog = JSON.parse(readFileSync(new URL("../static/data/catalog.json", import.meta.url)));
const price = (value, month = "2026-01") => ({ price: value, month });
// Made-up round numbers, so the arithmetic can be checked by hand.
const prices = {
  items: {
    gas: { "0000": price(3), "0200": price(2.8), S23A: price(3.2) },
    milk: { "0000": price(4) }, eggs: { "0000": price(3) }, bread: { "0000": price(2) },
    bananas: { "0000": price(0.6) }, tomatoes: { "0000": price(2), "0300": price(1.8) }, strawberries: { "0000": price(3) },
  },
};
const context = (place = "", extra = {}) => ({ catalog, prices, place: locate(place), ...extra });
const cents = (text, place, extra) => priceLine({ id: 1, text }, context(place, extra)).cents;
const id = (name) => matchItem(name, catalog)?.id ?? null;

test("reads amounts, units and fractions", () => {
  assert.deepEqual(parseItem("12 gallons of Gas"), { spend: null, qty: 12, unit: "gal", name: "Gas" });
  assert.deepEqual(parseItem("5lbs tomatoes"), { spend: null, qty: 5, unit: "lb", name: "tomatoes" });
  assert.equal(parseItem("1 1/2 lb of cheese").qty, 1.5);
  assert.equal(parseItem("1/2 gallon of milk").qty, 0.5);
  assert.equal(parseItem("½ gallon milk").qty, 0.5);
  assert.equal(parseItem("half a gallon of milk").qty, 0.5);
  assert.deepEqual(parseItem("2% milk"), { spend: null, qty: null, unit: null, name: "2% milk" });
  assert.deepEqual(parseItem("a dozen eggs"), { spend: null, qty: 1, unit: "dozen", name: "eggs" });
  assert.deepEqual(parseItem("$20 of gas"), { spend: 2000, qty: null, unit: null, name: "gas" });
  assert.equal(parseItem("half and half").name, "half and half");
  assert.equal(parseItem("").qty, null);
});

test("matches whole words only", () => {
  assert.equal(id("Gas"), "gas");
  assert.equal(id("premium gas"), "gas-premium");
  assert.equal(id("diesel fuel"), "diesel");
  assert.equal(id("chicken breasts"), "chicken-breast");
  assert.equal(id("fresh tomatoes"), "tomatoes");
  assert.equal(id("2% milk"), "milk-lowfat");
  for (const other of ["beverages", "eggplant", "seven up", "tomato soup", "apple juice", "chocolate milk", "organic milk", "paper towels", "ice"]) assert.equal(id(other), null, other);
});

test("no two items claim the same name", () => {
  const seen = new Map();
  for (const item of catalog.items) for (const alias of item.aliases) {
    assert.ok(!seen.has(alias), `${alias}: ${seen.get(alias)} and ${item.id}`);
    seen.set(alias, item.id);
    assert.equal(id(alias), item.id, alias);
  }
});

test("converts to the unit the price is for", () => {
  assert.equal(cents("4 gallons of milk"), 1600);
  assert.equal(cents("1 quart of milk"), 100);
  assert.equal(cents("64 oz milk"), 200);
  assert.equal(cents("6 eggs"), 150);
  assert.equal(cents("eggs"), 300);
  assert.equal(cents("2 dozen eggs"), 600);
  assert.equal(cents("8 oz tomatoes"), 100);
  assert.equal(cents("2 loaves of bread"), 500);
  assert.equal(cents("bread"), 250);
  assert.equal(cents("3 bananas"), 59);
  assert.equal(cents("1 lb strawberries"), 400);
  assert.equal(toBaseUnits(catalog.items.find((i) => i.id === "milk"), 2, "lb"), null);
  assert.equal(priceLine({ id: 1, text: "2 lbs of milk" }, context()).problem, "unit");
});

test("finds places without matching letters inside words", () => {
  assert.deepEqual(locate("Chicago, IL").areas, ["S23A", "0200", "0000"]);
  assert.equal(locate("Memphis, TN").state, "TN");
  assert.equal(locate("Des Moines, Iowa").state, "IA");
  assert.equal(locate("Kansas City, MO").state, "MO");
  assert.equal(locate("Washington, DC").state, "DC");
  assert.equal(locate("Austin TX").state, "TX");
  assert.equal(locate("73301").state, "TX");
  assert.equal(locate("02134").state, "MA");
  assert.equal(locate("60601-1234").areas[0], "S23A");
  assert.equal(locate("1200 Main St, Dallas, TX 75201").areas[0], "S37A");
  for (const unknown of ["", "somewhere", "00000", "123"]) assert.deepEqual(locate(unknown), { found: false, state: null, areas: ["0000"] }, unknown);
});

test("uses the closest published average, then the nation", () => {
  const gas = catalog.items.find((i) => i.id === "gas");
  assert.equal(averagePrice(gas, locate("60601"), prices).price, 3.2);
  assert.equal(averagePrice(gas, locate("62701"), prices).price, 2.8);
  assert.equal(averagePrice(gas, locate("90210"), prices).area, "0000");
});

test("the person's own price wins, and unknown items ask for one", () => {
  const own = { gas: { price: 2.5, date: "2026-01-02" }, "other:paper towel|each": { price: 7, date: "2026-01-02" } };
  assert.equal(cents("10 gallons gas", "60601", { own }), 2500);
  assert.equal(priceLine({ id: 1, text: "paper towels" }, context()).problem, "price");
  assert.equal(cents("2 paper towels", "", { own }), 1400);
});

test("tax is added to groceries, never to fuel", () => {
  assert.equal(cents("1 gallon milk", "", { taxPercent: 5 }), 420);
  assert.equal(cents("1 gallon gas", "", { taxPercent: 5 }), 300);
});

test("spending a set amount works backwards to the quantity", () => {
  const line = priceLine({ id: 1, text: "$20 of gas" }, context("62701"));
  assert.equal(line.cents, 2000);
  assert.ok(Math.abs(line.amount - 20 / 2.8) < 1e-9);
});

test("commute gas counts both directions", () => {
  assert.equal(commuteLine({ miles: 15, days: 5, mpg: 25 }, context()).cents, 1800);
  assert.equal(commuteLine({ miles: 15, days: 5, mpg: 0 }, context()), null);
});

test("budget goes in list order and skips what does not fit", () => {
  const lines = ["4 gallons milk", "10 gallons gas", "1 dozen eggs", "widget"].map((text, i) => priceLine({ id: i, text }, context()));
  const plan = planBudget(lines, 2500);
  assert.deepEqual(plan.lines.map((l) => l.fits), [true, false, true, null]);
  assert.deepEqual([plan.total, plan.spent, plan.left, plan.short, plan.unknown], [4900, 1900, 600, 2400, 1]);
  assert.equal(planBudget(lines, 4900).left, 0);
  assert.equal(planBudget(lines, null).lines[1].fits, null);
});

test("money and leftovers", () => {
  assert.equal(toCents("$1,250.50"), 125050);
  assert.equal(toCents("0.29"), 29);
  assert.equal(toCents("-5"), null);
  assert.equal(toCents(""), null);
  assert.equal(couldBuy(1000, 4), 2);
  assert.equal(couldBuy(1000, 3, 0.1), 3.3);
  assert.equal(couldBuy(30, 0.1), 3);
});
