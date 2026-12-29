/* Push-Handler, per workbox.importScripts in den generierten Service Worker eingebunden. */
self.addEventListener('push', (event) => {
  let daten = {}
  try {
    daten = event.data ? event.data.json() : {}
  } catch {
    /* kein JSON: Standardtext */
  }
  // jedes Push muss sichtbar sein (userVisibleOnly), sonst entzieht der Browser das Abo
  event.waitUntil(
    self.registration.showNotification(String(daten.titel || 'BOS Drohnen'), {
      body: String(daten.text || ''),
      icon: new URL('icon.svg', self.registration.scope).href,
      tag: daten.tag ? String(daten.tag) : undefined,
      data: { url: typeof daten.url === 'string' ? daten.url : '' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const scope = self.registration.scope
  let ziel = scope
  try {
    const u = new URL(event.notification.data?.url || '', scope)
    if (u.href.startsWith(scope)) ziel = u.href // nur Adressen der eigenen App
  } catch {
    /* ungültige URL: Startseite */
  }
  event.waitUntil(
    (async () => {
      const fenster = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      // bereits offene Seite nur fokussieren; andere Fenster nicht umlenken (ungespeicherte Eingaben)
      const offen = fenster.find((f) => f.url === ziel)
      if (offen) return offen.focus()
      return self.clients.openWindow(ziel)
    })(),
  )
})
