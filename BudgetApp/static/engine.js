// All of the app's arithmetic. Pure functions, no page access, so it can be tested on its own.
// Money is whole cents once a line is priced, so totals always equal the sum of what is shown.

const VOLUME = { gal: 1, halfgal: 0.5, quart: 0.25, pint: 0.125, floz: 1 / 128, liter: 0.264172, ml: 0.000264172 };
const WEIGHT = { lb: 1, oz: 1 / 16, kg: 2.204623, g: 0.002204623 };
// A dry pint of berries weighs about 12 ounces, the weight BLS uses for its strawberry price.
const DRY = { drypint: 1, pint: 1, quart: 2, lb: 16 / 12, oz: 1 / 12, kg: 2.204623 * (16 / 12) };
const FAMILY = { gal: VOLUME, halfgal: VOLUME, lb: WEIGHT, drypint: DRY, dozen: { dozen: 1 }, kwh: { kwh: 1 } };

export const UNIT_LABEL = { gal: "gal", halfgal: "half gal", lb: "lb", dozen: "dozen", kwh: "kWh", drypint: "pint", each: "each" };

const UNIT_WORDS = {
  gallon: "gal", gal: "gal", quart: "quart", qt: "quart", pint: "pint", pt: "pint",
  liter: "liter", litre: "liter", l: "liter", ml: "ml",
  pound: "lb", lb: "lb", ounce: "oz", oz: "oz", kilogram: "kg", kilo: "kg", kg: "kg", gram: "g", g: "g",
  dozen: "dozen", dz: "dozen", kwh: "kwh", kilowatt: "kwh", kw: "kwh",
  loaf: "loaf", bag: "bag", box: "box", carton: "carton", jug: "jug", can: "can", bunch: "bunch",
  head: "head", stick: "stick", block: "block", tub: "tub", container: "container", pack: "pack", package: "pack", bottle: "bottle",
};
// Words that do not change which average applies. "Organic" is absent on purpose: it costs more.
const FILLER = new Set(["fresh", "large", "medium", "small", "ripe", "raw", "plain", "grade", "a", "of", "the", "some", "my", "for", "car"]);
const IRREGULAR = { loaves: "loaf", tomatoes: "tomato", potatoes: "potato", bunches: "bunch", boxes: "box", strawberries: "strawberry", gas: "gas", lbs: "lb" };

export const singular = (word) => {
  if (IRREGULAR[word]) return IRREGULAR[word];
  if (word.length > 3 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  return word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
};
const words = (text) => text.toLowerCase().replace(/[^a-z0-9%\s]/g, " ").split(/\s+/).filter(Boolean).map(singular);

/** Dollars typed by a person ("1,250.50", "$20") as cents, or null when it is not an amount. */
export const toCents = (text) => {
  const clean = String(text ?? "").replace(/[$,\s]/g, "");
  return /^(\d+\.?\d*|\.\d+)$/.test(clean) ? Math.round(Number(clean) * 100) : null;
};
export const money = (cents) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

/** "1 1/2 lbs of tomatoes" -> { qty: 1.5, unit: "lb", name: "tomatoes" }; "$20 of gas" -> { spend: 2000, name: "gas" }. */
export const parseItem = (text) => {
  let rest = String(text).trim().replace(/½/g, " 1/2").replace(/¼/g, " 1/4").replace(/¾/g, " 3/4").replace(/\s+/g, " ").trim();
  const spend = /^\$\s*(\d[\d,]*(?:\.\d+)?)\s+(?:worth\s+)?(?:of\s+)?(.+)$/i.exec(rest);
  if (spend) return { spend: toCents(spend[1]), qty: null, unit: null, name: spend[2].trim() };

  let qty = null;
  const number = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)(?=\s|$)/.exec(rest) ?? /^(\d+(?:\.\d+)?|\.\d+)(?!%)(?=\s|[a-z]|$)/i.exec(rest);
  if (number) {
    qty = number.length === 4 ? Number(number[1] ?? 0) + Number(number[2]) / Number(number[3]) : Number(number[1]);
    rest = rest.slice(number[0].length).trim();
  } else if (/^(a|an|one)\s/i.test(rest)) {
    qty = 1;
    rest = rest.replace(/^(a|an|one)\s+/i, "");
  }
  if (/^half\b/i.test(rest) && !/^half\s*(and|&)/i.test(rest)) {
    qty = (qty ?? 1) * 0.5;
    rest = rest.replace(/^half[\s-]*(a\s+|an\s+)?/i, "");
  }
  let unit = null;
  const lead = /^(fl(?:uid)?\.?\s*(?:oz|ounces?)|[a-z]+)\.?(?:\s+(?:of\s+)?(.*))?$/i.exec(rest);
  if (lead) {
    const found = /^fl/i.test(lead[1]) && /oz|ounce/i.test(lead[1]) ? "floz" : UNIT_WORDS[singular(lead[1].toLowerCase())];
    if (found && lead[2]) {
      unit = found;
      rest = lead[2];
    }
  }
  return { spend: null, qty: Number.isFinite(qty) ? qty : null, unit, name: rest.trim() };
};

/** The catalog item a name means, or null. Extra words that could change the price ("tomato soup") are not a match. */
export const matchItem = (name, catalog) => {
  const said = words(name);
  let best = null;
  for (const item of catalog.items) {
    for (const alias of item.aliases) {
      const wanted = words(alias);
      const at = said.findIndex((_, i) => wanted.every((word, j) => said[i + j] === word));
      if (at < 0 || (best && wanted.length <= best.length)) continue;
      const extra = said.filter((_, i) => i < at || i >= at + wanted.length);
      if (extra.every((word) => FILLER.has(word))) best = { item, length: wanted.length };
    }
  }
  return best?.item ?? null;
};

const round = (value, places = 2) => Math.round((value + Number.EPSILON) * 10 ** places) / 10 ** places;

/** How many of the item's priced units a request is, with a note when a typical size was assumed. Null: the units do not fit. */
export const toBaseUnits = (item, qty, unit) => {
  const count = qty ?? 1;
  const label = UNIT_LABEL[item.unit];
  const about = (amount, what) => ({ amount: amount * count, note: `1 ${what} counted as about ${round(amount)} ${label}` });
  if (!unit) {
    if (qty === null && item.bare) return item.container ? about(item.bare, item.container) : { amount: item.bare, note: "" };
    if (item.one) return item.unit === "dozen" ? { amount: count / 12, note: "" } : about(item.one.qty, item.one.label);
    if (item.bare) return about(item.bare, item.container ?? "package");
    return { amount: count, note: "" };
  }
  const family = FAMILY[item.unit];
  const known = family === VOLUME && unit === "oz" ? "floz" : unit;
  if (family[known]) return { amount: (count * family[known]) / family[item.unit], note: "" };
  if (unit === "dozen" && item.one) return { ...about(item.one.qty, item.one.label), amount: count * 12 * item.one.qty };
  if (item.packs?.[unit]) return about(item.packs[unit], unit);
  return null;
};

// ---- Places ----

const REGION_OF = {};
for (const [area, states] of Object.entries({
  "0100": "CT ME MA NH RI VT NJ NY PA",
  "0200": "IL IN IA KS MI MN MO NE ND OH SD WI",
  "0300": "AL AR DE DC FL GA KY LA MD MS NC OK SC TN TX VA WV",
  "0400": "AK AZ CA CO HI ID MT NV NM OR UT WA WY",
})) for (const state of states.split(" ")) REGION_OF[state] = area;

const STATE_NAMES = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE",
  "district of columbia": "DC", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA",
  kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
  mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ",
  "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR",
  pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT",
  vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY",
};
// First three digits of a ZIP code -> state, as inclusive ranges. Exceptions come before the range they sit in.
const ZIP_STATES = [
  [5, 5, "NY"], [10, 27, "MA"], [28, 29, "RI"], [30, 38, "NH"], [39, 49, "ME"], [55, 55, "MA"], [50, 59, "VT"], [60, 69, "CT"], [70, 89, "NJ"],
  [100, 149, "NY"], [150, 196, "PA"], [197, 199, "DE"], [201, 201, "VA"], [200, 205, "DC"], [206, 219, "MD"], [220, 246, "VA"], [247, 268, "WV"],
  [270, 289, "NC"], [290, 299, "SC"], [300, 319, "GA"], [320, 339, "FL"], [341, 349, "FL"], [350, 369, "AL"], [370, 385, "TN"], [386, 397, "MS"],
  [398, 399, "GA"], [400, 427, "KY"], [430, 459, "OH"], [460, 479, "IN"], [480, 499, "MI"], [500, 528, "IA"], [530, 549, "WI"], [550, 567, "MN"],
  [569, 569, "DC"], [570, 577, "SD"], [580, 588, "ND"], [590, 599, "MT"], [600, 629, "IL"], [630, 658, "MO"], [660, 679, "KS"], [680, 693, "NE"],
  [700, 714, "LA"], [716, 729, "AR"], [733, 733, "TX"], [730, 749, "OK"], [750, 799, "TX"], [800, 816, "CO"], [820, 831, "WY"], [832, 838, "ID"],
  [840, 847, "UT"], [850, 865, "AZ"], [870, 884, "NM"], [885, 885, "TX"], [889, 898, "NV"], [900, 961, "CA"], [967, 968, "HI"], [970, 979, "OR"],
  [980, 994, "WA"], [995, 999, "AK"],
];
// ZIP prefixes that sit mostly inside a metro area BLS publishes gas prices for.
const ZIP_METROS = [
  [18, 24, "S11A"], [70, 79, "S12A"], [100, 119, "S12A"], [80, 81, "S12B"], [190, 194, "S12B"], [600, 608, "S23A"], [480, 483, "S23B"],
  [550, 551, "S24A"], [553, 555, "S24A"], [630, 631, "S24B"], [633, 633, "S24B"], [200, 205, "S35A"], [208, 209, "S35A"], [220, 223, "S35A"],
  [300, 303, "S35C"], [330, 334, "S35B"], [335, 337, "S35D"], [210, 212, "S35E"], [750, 753, "S37A"], [760, 762, "S37A"], [770, 775, "S37B"],
  [850, 853, "S48A"], [800, 802, "S48B"], [900, 918, "S49A"], [926, 928, "S49A"], [940, 941, "S49B"], [943, 949, "S49B"], [922, 925, "S49C"],
  [980, 984, "S49D"], [919, 921, "S49E"], [967, 968, "S49F"], [995, 999, "S49G"],
];
const CITY_METROS = {
  "boston,MA": "S11A", "new york,NY": "S12A", "new york city,NY": "S12A", "brooklyn,NY": "S12A", "newark,NJ": "S12A", "philadelphia,PA": "S12B",
  "chicago,IL": "S23A", "detroit,MI": "S23B", "minneapolis,MN": "S24A", "st paul,MN": "S24A", "st louis,MO": "S24B", "saint louis,MO": "S24B",
  "washington,DC": "S35A", "atlanta,GA": "S35C", "miami,FL": "S35B", "fort lauderdale,FL": "S35B", "tampa,FL": "S35D", "baltimore,MD": "S35E",
  "dallas,TX": "S37A", "fort worth,TX": "S37A", "houston,TX": "S37B", "phoenix,AZ": "S48A", "denver,CO": "S48B", "los angeles,CA": "S49A",
  "anaheim,CA": "S49A", "long beach,CA": "S49A", "san francisco,CA": "S49B", "oakland,CA": "S49B", "riverside,CA": "S49C",
  "san bernardino,CA": "S49C", "seattle,WA": "S49D", "tacoma,WA": "S49D", "san diego,CA": "S49E",
};
const inRange = (table, prefix) => table.find(([from, to]) => prefix >= from && prefix <= to)?.[2] ?? null;

/** Where a ZIP code or "City, ST" is. Areas run from the closest published average to the national one. */
export const locate = (text) => {
  const said = String(text ?? "").trim();
  const zip = /(?:^|\D)(\d{5})(?:-\d{4})?$/.exec(said)?.[1];
  let state = null;
  let metro = null;
  if (zip) {
    const prefix = Number(zip.slice(0, 3));
    state = inRange(ZIP_STATES, prefix);
    metro = inRange(ZIP_METROS, prefix);
  } else if (said) {
    const parts = said.toLowerCase().replace(/\./g, "").split(",").map((part) => part.trim()).filter(Boolean);
    const last = parts.at(-1) ?? "";
    const code = /(?:^|\s)([a-z]{2})$/.exec(last)?.[1]?.toUpperCase();
    state = STATE_NAMES[last] ?? (REGION_OF[code] && (parts.length > 1 || last.length === 2 || /\s[A-Z]{2}$/.test(said)) ? code : null);
    const city = parts.length > 1 ? parts.at(-2) : last.replace(/\s[a-z]{2}$/, "");
    metro = CITY_METROS[`${city},${state}`] ?? (state === "HI" ? "S49F" : state === "AK" ? "S49G" : null);
  }
  return { found: state !== null, state, areas: [metro, REGION_OF[state], "0000"].filter(Boolean) };
};

/** The published price for an item, from the closest area that has one. */
export const averagePrice = (item, place, prices) => {
  for (const area of place.areas) {
    const entry = prices.items[item.id]?.[area];
    if (entry) return { ...entry, area };
  }
  return null;
};

// ---- Budget ----

/** One line of the list, priced. A price the person entered always wins over an average. */
export const priceLine = (entry, { catalog, prices, place, own = {}, taxPercent = 0 }) => {
  const parsed = parseItem(entry.text);
  const item = matchItem(parsed.name, catalog);
  const key = item?.id ?? `other:${words(parsed.name).join(" ")}`;
  const line = { id: entry.id, text: entry.text, name: item?.name ?? parsed.name, key, unit: item?.unit ?? parsed.unit ?? "each", note: "", cents: null, amount: null };
  const mine = own[item ? key : `${key}|${line.unit}`];
  line.ownKey = item ? key : `${key}|${line.unit}`;
  const average = item ? averagePrice(item, place, prices) : null;
  if (mine) Object.assign(line, { price: mine.price, source: "own", date: mine.date });
  else if (average) Object.assign(line, { price: average.price, source: "average", area: average.area, month: average.month, yearAgo: average.yearAgo ?? null });
  else if (parsed.spend !== null) return { ...line, cents: parsed.spend, source: "spend" };
  else return { ...line, problem: "price" };

  // Pump prices and utility averages already include tax.
  const tax = item?.kind === "fuel" ? 1 : 1 + taxPercent / 100;
  if (parsed.spend !== null) {
    line.cents = parsed.spend;
    line.amount = parsed.spend / 100 / (line.price * tax);
    return line;
  }
  const size = item ? toBaseUnits(item, parsed.qty, parsed.unit) : { amount: parsed.qty ?? 1, note: "" };
  if (!size) return { ...line, problem: "unit" };
  line.amount = size.amount;
  line.note = size.note;
  line.cents = Math.round(line.price * size.amount * tax * 100);
  return line;
};

/** Fuel for a commute, as a line: both ways, every day driven. */
export const commuteLine = ({ miles, days, mpg }, context) => {
  if (!(miles > 0 && days > 0 && mpg > 0)) return null;
  const gallons = (miles * 2 * days) / mpg;
  const line = priceLine({ id: "commute", text: `${gallons} gallons of gas` }, context);
  return { ...line, text: `Commute gas for ${days} ${days === 1 ? "day" : "days"}` };
};

/** Go down the list in order and buy everything that still fits. Without a budget nothing is ruled out. */
export const planBudget = (lines, budgetCents) => {
  let left = budgetCents;
  let total = 0;
  let spent = 0;
  let unknown = 0;
  const planned = lines.map((line) => {
    if (line.cents === null) {
      unknown += 1;
      return { ...line, fits: null };
    }
    total += line.cents;
    const fits = budgetCents === null ? null : line.cents <= left;
    if (fits) {
      left -= line.cents;
      spent += line.cents;
    }
    return { ...line, fits };
  });
  return { lines: planned, total, spent, left, unknown, short: budgetCents === null ? 0 : Math.max(0, total - budgetCents) };
};

/** What the leftover money would buy of one thing: whole packages, or tenths of a gallon at the pump. */
export const couldBuy = (cents, price, step = 1) => {
  const amount = Math.floor((cents / 100 / price / step) + 1e-9) * step;
  return round(amount, 1);
};
