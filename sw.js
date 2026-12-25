const cache = "shopping-v7",
  assets = [
    "./",
    "index.html",
    "style.css",
    "app.js",
    "logic.js",
    "offline.js",
    "icons.js",
    "client.js",
    "manifest.json",
    "basket.svg",
    "icon192.png",
    "icon512.png",
  ].map((x) => new URL(x, self.registration.scope).href);
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(cache)
      .then((c) =>
        c
          .addAll(assets.map((url) => new Request(url, { cache: "reload" })))
          .then(() => self.skipWaiting()),
      ),
  );
self.onactivate = (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("shopping-v") && k !== cache)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => clients.claim()),
  );
self.onfetch = (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (request.mode === "navigate") url.search = "";
  if (!assets.includes(url.href)) return;
  if (request.mode === "navigate" || request.destination === "manifest") {
    event.respondWith(
      fetch(request, { cache: "no-cache" }).catch(async () => {
        const saved = await (await caches.open(cache)).match(url.href);
        return saved || Response.error();
      }),
    );
    return;
  }
  event.respondWith(
    caches
      .open(cache)
      .then(async (c) => (await c.match(request)) || fetch(request)),
  );
};
