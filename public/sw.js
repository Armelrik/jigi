// Service worker minimal : page de secours hors connexion et ressources statiques versionnées.
// Aucune réponse de l'API ni page privée n'est mise en cache (téléphone partagé, changement de compte).
const CACHE = "jigi-v1";
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/hors-ligne.html", "/icon.svg"]))); self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.startsWith("/_next/static/")) e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; })));
  else if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => caches.match("/hors-ligne.html")));
});
// Notifications. Le contenu arrive chiffré du serveur Jigi ; il n'est jamais conservé ici.
const SAFARI = /AppleWebKit/.test(navigator.userAgent) && !/Chrom/.test(navigator.userAgent);
self.addEventListener("push", (e) => {
  let d; try { d = e.data.json(); } catch { return; }
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // Conversation déjà sous les yeux : inutile d'alerter. Safari exige d'afficher chaque notification.
    if (!SAFARI && d.tag !== "essai" && open.some((c) => c.focused && c.url.includes(d.tag))) return;
    await self.registration.showNotification(d.title, { body: d.body, tag: d.tag, renotify: true, icon: "/icon-192.png", badge: "/icon-192.png", lang: "fr", data: { url: d.url } });
  })());
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, location.origin);
  if (url.origin !== location.origin) return;
  e.waitUntil((async () => {
    // Un onglet en réunion n'est jamais remplacé.
    const tab = (await self.clients.matchAll({ type: "window" })).find((c) => !new URL(c.url).pathname.startsWith("/r/"));
    if (tab) try { await tab.focus(); await tab.navigate(url.href); return; } catch { /* onglet non pilotable */ }
    await self.clients.openWindow(url.href);
  })());
});
