// Opens from the saved copy at once, on or offline, and refreshes that copy in the background for next time.
const CACHE = "afford-today-v2";
const FILES = ["./", "app.js", "engine.js", "rain.js", "styles.css", "manifest.json", "data/catalog.json", "data/prices.json", "icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      // Only this app's caches: other apps can share the same address.
      .then((names) => Promise.all(names.filter((name) => /^(budget-app|afford-today)-/.test(name) && name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || !url.href.startsWith(self.registration.scope)) return;
  const key = event.request.mode === "navigate" ? new URL("./", self.registration.scope).href : url.origin + url.pathname;
  const fresh = fetch(key, { cache: "no-cache" }).then(async (response) => {
    if (response.ok) await (await caches.open(CACHE)).put(key, response.clone());
    return response;
  });
  event.waitUntil(fresh.catch(() => {}));
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(key)).then((saved) => saved ?? fresh));
});
