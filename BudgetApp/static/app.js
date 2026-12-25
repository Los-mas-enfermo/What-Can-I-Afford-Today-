import { averagePrice, commuteLine, couldBuy, locate, money, planBudget, priceLine, toCents, UNIT_LABEL } from "./engine.js";
import { setRain } from "./rain.js";

const $ = (id) => document.getElementById(id);
const KEY = "afford-today";
const OLD_HISTORY = "budgetAppHistoryV6";
const FIELDS = ["budget", "place", "place2", "tax", "miles", "days", "mpg"];

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};
let toastTimer;
const toast = (text) => {
  $("toast").textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").textContent = ""), 3500);
};

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const toEntries = (texts) => texts.map((text) => ({ id: newId(), text }));
const splitItems = (text) => text.split(/,(?!\d{3}\b)|\n/).map((part) => part.trim()).filter(Boolean);

/** Searches made with the earlier version become saved lists, once. */
const oldLists = () => {
  const history = read(OLD_HISTORY);
  const seen = new Set();
  return (Array.isArray(history) ? history : [])
    .filter((entry) => typeof entry?.items === "string" && !seen.has(entry.items) && seen.add(entry.items))
    .map((entry) => ({ id: newId(), place: entry.zip === "Commute" ? "" : String(entry.zip ?? ""), items: splitItems(entry.items) }));
};

const saved = read(KEY);
const state = {
  fields: {},
  items: toEntries(["4 gallons of milk", "12 gallons of gas", "5 lbs of tomatoes"]),
  own: {},
  rain: true,
  ...saved,
  saved: saved?.saved ?? oldLists(),
};
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    toast("This browser isn't letting the app save. Your list will be gone when you close it.");
  }
};

const load = async (file) => {
  const response = await fetch(file);
  if (!response.ok) throw new Error(file);
  return response.json();
};
let catalog;
let prices;
try {
  [catalog, prices] = await Promise.all([load("data/catalog.json"), load("data/prices.json")]);
} catch (error) {
  $("headline").textContent = "Prices didn't load. Check your connection and reopen the app.";
  throw error;
}

const amountOf = (id) => {
  const text = $(id).value.replace(/[,\s%]/g, "");
  return /^\d*\.?\d+$|^\d+\.$/.test(text) ? Number(text) : 0;
};
const monthName = (month) => new Date(`${month}-15T12:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" });
const perUnit = (price, unit) => `${price < 1 ? `$${price.toFixed(3).replace(/0$/, "")}` : money(Math.round(price * 100))}${unit === "each" ? " each" : `/${UNIT_LABEL[unit] ?? unit}`}`;
const tidy = (amount) => amount.toLocaleString("en-US", { maximumFractionDigits: amount < 10 ? 2 : 1 });

const plan = (placeText) => {
  const context = { catalog, prices, place: locate(placeText), own: state.own, taxPercent: Math.min(amountOf("tax"), 30) };
  const commute = commuteLine({ miles: amountOf("miles"), days: amountOf("days"), mpg: amountOf("mpg") }, context);
  const lines = state.items.map((entry) => priceLine(entry, context));
  return { ...planBudget(commute ? [commute, ...lines] : lines, toCents($("budget").value)), context };
};

const describe = (line) => {
  if (line.problem === "price") return "No average for this one. Tap to enter its price.";
  if (line.problem === "unit") return `Priced by the ${UNIT_LABEL[line.unit]}. Try writing the amount that way.`;
  if (line.source === "spend") return "Set amount";
  const parts = [`${tidy(line.amount)} ${line.unit === "each" ? "×" : `${UNIT_LABEL[line.unit] ?? line.unit} at`} ${perUnit(line.price, line.unit)}`];
  if (line.source === "own") parts.push("your price");
  else {
    parts.push(catalog.areas[line.area]);
    if (line.yearAgo) {
      const change = Math.round((line.price / line.yearAgo - 1) * 100);
      if (change) parts.push(`${change > 0 ? "up" : "down"} ${Math.abs(change)}% in a year`);
    }
  }
  if (line.note) parts.push(line.note);
  return parts.join(" · ");
};

const change = (update) => {
  update();
  save();
  render();
};

const renderLine = (line, index) => {
  const at = state.items.findIndex((entry) => entry.id === line.id);
  const mark = line.fits === null ? "" : line.fits ? "✓" : "✕";
  const status = line.fits === null ? "" : line.fits ? "Fits. " : "Doesn't fit. ";
  const row = el("li", { className: line.fits === false ? "no" : line.fits ? "yes" : "" },
    el("span", { className: "mark", ariaHidden: "true", textContent: mark }),
    el("div", { className: "what" }, el("span", { className: "hidden", textContent: status }), el("strong", { textContent: line.text }), el("span", { className: "small", textContent: describe(line) })),
  );
  const canPrice = line.problem !== "unit" && line.source !== "spend";
  const priceText = line.cents === null ? (canPrice ? "Add price" : "–") : money(line.cents);
  row.append(canPrice
    ? el("button", { type: "button", className: "price", textContent: priceText, ariaLabel: `${priceText}. Change the price of ${line.name}`, onclick: () => openPrice(line) })
    : el("span", { className: "price", textContent: priceText }));
  if (at >= 0) {
    row.append(el("div", { className: "tools" },
      el("button", { type: "button", textContent: "↑", disabled: at === 0, ariaLabel: `Move ${line.text} up`, onclick: () => change(() => state.items.splice(at - 1, 0, ...state.items.splice(at, 1))) }),
      el("button", { type: "button", textContent: "×", ariaLabel: `Remove ${line.text}`, onclick: () => change(() => state.items.splice(at, 1)) }),
    ));
  }
  row.dataset.index = index;
  return row;
};

const renderIdeas = (result) => {
  const chosen = new Set(result.lines.map((line) => line.key));
  const ideas = [];
  for (const id of ["gas", "eggs", "milk", "chicken-breast", "rice", "bananas", "ground-beef", "potatoes"]) {
    const item = catalog.items.find((entry) => entry.id === id);
    const price = state.own[id]?.price ?? averagePrice(item, result.context.place, prices)?.price;
    if (!price || chosen.has(id)) continue;
    const taxed = item.kind === "fuel" ? price : price * (1 + result.context.taxPercent / 100);
    const amount = couldBuy(result.left, taxed, item.kind === "fuel" ? 0.1 : 1);
    if (amount > 0) ideas.push(el("li", {}, el("strong", { textContent: `${tidy(amount)} ${UNIT_LABEL[item.unit]}` }), ` ${item.name.toLowerCase()}`));
  }
  $("leftover").hidden = !(result.left > 0) || ideas.length === 0;
  $("ideas").replaceChildren(...ideas.slice(0, 5));
};

const render = () => {
  const result = plan($("place").value);
  const budget = toCents($("budget").value);
  const { place } = result.context;
  const skipped = result.lines.filter((line) => line.fits === false).length;
  const missing = result.unknown ? ` ${result.unknown} ${result.unknown === 1 ? "item isn't" : "items aren't"} counted yet.` : "";

  $("answer").dataset.state = budget === null || !result.lines.length ? "" : result.short ? "short" : "ok";
  if (!result.lines.length) $("headline").textContent = "Add something you need.";
  else if (budget === null) $("headline").textContent = `About ${money(result.total)}`;
  else if (result.short) $("headline").textContent = `${money(result.short)} short`;
  else $("headline").textContent = result.unknown ? `${money(result.left)} left so far` : `Yes, with ${money(result.left)} left`;
  $("summary").textContent = !result.lines.length ? "" : (budget === null
    ? "Enter what you have to see what fits."
    : result.short
      ? `The whole list is about ${money(result.total)}. Going in order, you can get ${result.lines.length - skipped - result.unknown} of ${result.lines.length} for ${money(result.spent)}.`
      : `The whole list is about ${money(result.total)}.`) + missing;
  $("bar").style.width = `${budget ? Math.min(100, (result.total / budget) * 100) : 0}%`;
  $("place-note").textContent = place.found
    ? `Using the closest published averages: ${place.areas.slice(0, -1).map((area) => catalog.areas[area].replace(" average", "")).join(", then ")}.`
    : $("place").value.trim() ? "I don't recognize that place, so these are U.S. averages. Try a ZIP code or “City, ST”." : "Showing U.S. averages until you enter a place.";

  $("list").replaceChildren(...result.lines.map(renderLine));
  renderIdeas(result);

  const other = $("place2").value.trim();
  if (!other) $("compare").textContent = "";
  else {
    const second = plan(other);
    const difference = second.total - result.total;
    $("compare").textContent = !second.context.place.found ? "I don't recognize that place."
      : difference === 0 ? `About the same in ${other}: ${money(second.total)}.`
        : `The same list in ${other} is about ${money(second.total)}, ${money(Math.abs(difference))} ${difference > 0 ? "more" : "less"}.`;
  }

  $("saved").hidden = state.saved.length === 0;
  $("saved-list").replaceChildren(...state.saved.map((list) => el("li", {},
    el("button", {
      type: "button", className: "open", textContent: list.items.join(", "),
      onclick: () => {
        const before = state.items;
        change(() => {
          state.items = toEntries(list.items);
          if (list.place) $("place").value = state.fields.place = list.place;
        });
        undo("List opened.", () => (state.items = before));
      },
    }),
    el("button", { type: "button", textContent: "×", ariaLabel: `Delete saved list ${list.items.join(", ")}`, onclick: () => change(() => (state.saved = state.saved.filter((other) => other !== list))) }),
  )));
};

const undo = (text, restore) => {
  toast(text);
  $("toast").append(" ", el("button", { type: "button", textContent: "Undo", onclick: () => { change(restore); toast(""); } }));
};

let editing = null;
const openPrice = (line) => {
  editing = line;
  const mine = state.own[line.ownKey];
  const unit = UNIT_LABEL[line.unit] ?? line.unit;
  $("price-title").textContent = line.name;
  $("price-label").textContent = line.unit === "each" ? "Price for one" : `Price per ${unit}`;
  $("price-input").value = mine?.price ?? "";
  $("price-note").textContent = line.source === "average" ? `The ${catalog.areas[line.area]} was ${perUnit(line.price, line.unit)} in ${monthName(line.month)}.` : mine ? `You entered this on ${mine.date}.` : "";
  $("price-reset").hidden = !mine;
  $("price-reset").textContent = line.ownKey.startsWith("other:") ? "Remove price" : "Use the average";
  $("price-dialog").showModal();
};
$("price-form").addEventListener("submit", (event) => {
  const text = $("price-input").value.replace(/[$,\s]/g, "");
  const price = Number(text);
  if (!text || !(price > 0) || !Number.isFinite(price)) {
    event.preventDefault();
    $("price-note").textContent = "Enter a price above zero, like 3.49.";
    return;
  }
  change(() => (state.own[editing.ownKey] = { price, date: new Date().toLocaleDateString("en-US") }));
});
$("price-reset").onclick = () => {
  change(() => delete state.own[editing.ownKey]);
  $("price-dialog").close();
};
$("price-cancel").onclick = () => $("price-dialog").close();

for (const id of FIELDS) {
  $(id).value = state.fields[id] ?? "";
  $(id).addEventListener("input", () => change(() => (state.fields[id] = $(id).value)));
}
if (amountOf("miles")) $("commute").open = true;

$("add").addEventListener("submit", (event) => {
  event.preventDefault();
  const items = splitItems($("new-item").value);
  if (!items.length) return;
  change(() => state.items.push(...toEntries(items)));
  $("new-item").value = "";
});
$("clear-list").onclick = () => {
  if (!state.items.length) return;
  const before = state.items;
  change(() => (state.items = []));
  undo("List cleared.", () => (state.items = before));
};
$("save-list").onclick = () => {
  const items = state.items.map((entry) => entry.text);
  if (!items.length) return toast("Add something first.");
  const same = (list) => list.items.join("\n") === items.join("\n");
  change(() => (state.saved = [{ id: newId(), place: $("place").value.trim(), items }, ...state.saved.filter((list) => !same(list))].slice(0, 100)));
  toast("List saved on this device.");
};
$("rain-on").checked = state.rain;
$("rain-on").onchange = () => {
  state.rain = $("rain-on").checked;
  setRain(state.rain);
  save();
};
setRain(state.rain);

$("suggestions").replaceChildren(...catalog.items.map((item) => el("option", { value: item.name })));
const newest = Object.values(prices.items).flatMap((areas) => Object.values(areas).map((entry) => entry.month)).sort().at(-1);
$("source").textContent = `Average prices for ${monthName(newest)}, from the U.S. Bureau of Labor Statistics by way of FRED, St. Louis Fed.`;
render();

let installEvent = null;
addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installEvent = event;
  $("install").hidden = false;
});
addEventListener("appinstalled", () => ($("install").hidden = true));
// iPhones have no install prompt a page can open, so say where the button is.
const onIphone = /iPhone|iPad/.test(navigator.userAgent);
if (onIphone && !navigator.standalone) $("install").hidden = false;
$("install").onclick = () => (installEvent ? installEvent.prompt() : toast("In Safari, tap Share, then Add to Home Screen."));

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
