// FitTrack notification-only service worker (v199).
// Handles push and notification clicks only. It intentionally has no fetch handler and no caches,
// so pages are always loaded from the network and the app's manual update flow is unaffected.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "fittrack.html", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) { if (c.url.split("?")[0].split("#")[0] === url && "focus" in c) return c.focus(); }
    return self.clients.openWindow ? self.clients.openWindow(url) : undefined;
  }));
});
// v199: Web Push from the FitTrack push server (rest timer alert while the app is suspended).
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { try { d = { body: e.data.text() }; } catch (y) { d = {}; } }
  if (!d || typeof d !== "object") d = {};
  const title = String(d.title || "FitTrack AI").slice(0, 100);
  e.waitUntil(self.registration.showNotification(title, {
    body: String(d.body || "").slice(0, 300), tag: String(d.tag || "ft-rest").slice(0, 64), renotify: true,
    vibrate: [200, 100, 200], data: { url: "fittrack.html" },
  }));
});
