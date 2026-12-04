/* DolceBazar service worker — app-shell caching + offline page + share target.
   Captured receipts are persisted by the page in IndexedDB (never only in memory),
   so a network drop can never lose a document. */
const VERSION = "v2-fr";
const SHELL = `shell-${VERSION}`;
const OFFLINE_URL = "/offline";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png", "/manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== "static").map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Web Share Target: stash files in IDB and redirect to /capture which will queue them.
  if (url.pathname === "/share-target" && req.method === "POST") {
    event.respondWith(
      (async () => {
        const form = await req.formData();
        const files = form.getAll("files").filter((f) => f instanceof File);
        await stashShared(files);
        return Response.redirect("/capture?shared=1", 303);
      })(),
    );
    return;
  }
  if (req.method !== "GET") return;
  if (url.pathname.startsWith("/api/")) return; // never cache authenticated data

  // Immutable build assets: cache-first.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open("static").then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone());
        return res;
      }),
    );
    return;
  }
  // Navigations: network-first, cache the capture page so it opens offline.
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (res.ok && url.pathname === "/capture") (await caches.open(SHELL)).put("/capture", res.clone());
          return res;
        } catch {
          const cache = await caches.open(SHELL);
          return (url.pathname.startsWith("/capture") && (await cache.match("/capture"))) || (await cache.match(OFFLINE_URL));
        }
      })(),
    );
  }
});

function stashShared(files) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("smart-expenses", 1);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains("queue")) db.createObjectStore("queue", { keyPath: "id" });
    };
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("queue", "readwrite");
      for (const f of files) {
        tx.objectStore("queue").put({ id: crypto.randomUUID(), blob: f, name: f.name, type: f.type, source: "UPLOAD", createdAt: Date.now(), attempts: 0, status: "pending" });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
    open.onerror = () => reject(open.error);
  });
}
