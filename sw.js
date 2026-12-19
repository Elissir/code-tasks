// Service worker de Prioridades: recibe los avisos (Web Push) aunque la página esté cerrada,
// muestra la notificación de Windows y pone el contador en el ícono de la app instalada.
// Los manda la función prioridades-push de Supabase cuando otra persona agrega,
// completa o sube algo al puesto #1.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// El contador del ícono = notificaciones que siguen sin abrir ni descartar.
async function actualizarContador() {
  if (!('setAppBadge' in navigator)) return;
  const n = (await self.registration.getNotifications()).length;
  if (n) await navigator.setAppBadge(n);
  else await navigator.clearAppBadge();
}

self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    ventanas.forEach((c) => c.postMessage({ tipo: 'novedad', texto: d.texto }));
    // Si la lista está a la vista, ya se actualizó sola: no hace falta molestar.
    if (ventanas.some((c) => c.visibilityState === 'visible' && c.focused)) return;
    await self.registration.showNotification(d.titulo || 'Prioridades', {
      body: d.texto || 'Hubo un cambio en la lista.',
      icon: 'icono-192.png',
      tag: `prioridades-${Date.now()}`,
    });
    await actualizarContador();
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const propia = ventanas.find((c) => c.url.startsWith(self.registration.scope));
    if (propia) await propia.focus();
    else await self.clients.openWindow(self.registration.scope);
    await actualizarContador();
  })());
});

self.addEventListener('notificationclose', (e) => e.waitUntil(actualizarContador()));

// La página pide limpiar todo cuando la persona la mira.
self.addEventListener('message', (e) => {
  if (e.data?.tipo !== 'visto') return;
  e.waitUntil((async () => {
    (await self.registration.getNotifications()).forEach((n) => n.close());
    await actualizarContador();
  })());
});
