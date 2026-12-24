const cache = "shopping-v1",
  assets = [
    "./",
    "index.html",
    "style.css",
    "app.js",
    "logic.js",
    "icons.js",
    "client.js",
    "manifest.json",
    "basket.svg",
    "icon192.png",
    "icon512.png",
  ].map((x) => new URL(x, self.registration.scope).href);
self.oninstall = (e) =>
  e.waitUntil(caches.open(cache).then((c) => c.addAll(assets)));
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
self.onfetch = (e) => {
  if (e.request.method === "GET" && assets.includes(e.request.url))
    e.respondWith(
      caches
        .open(cache)
        .then((c) => c.match(e.request))
        .then((r) => r || fetch(e.request)),
    );
};
